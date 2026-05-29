// Entry point.  Orchestrates renderer + scene + Earth + physics + UI and
// owns the requestAnimationFrame loop.

import './styles.css';
import * as THREE from 'three';
import Stats from 'stats.js';

import { TIERS } from './config';
import { createRenderer, type AnyRenderer } from './renderer';
import { createScene } from './scene';
import { createEarth } from './modules/earth';
import { createSun } from './modules/sun';
import { createStars } from './modules/stars';
import { createAtmosphereParticles, createDebris } from './modules/particles';
import { createPhysics, SCENARIO } from './modules/physics';
import { createUI } from './modules/ui';
import { buildLandSampler } from './utils/landMask';
import type {
  AtmosphereParticles,
  DebrisSystem,
  EarthBundle,
  PhysicsSystem,
  TierName,
} from './types';

const canvas = document.getElementById('stage') as HTMLCanvasElement;

function pickDefaultTier(): TierName {
  const cores = navigator.hardwareConcurrency || 4;
  // `deviceMemory` is non-standard so it's not on Navigator's type — cast
  // through `unknown` to add the optional field without TS2352.
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  if (cores >= 12 && mem >= 8) return 'high';
  if (cores >= 6) return 'medium';
  return 'low';
}

const ui = createUI({
  initialTierName: pickDefaultTier(),
  onTierChange: (tierName) => { void rebuildScene(tierName); },
  onScenario: (scenario, opts) => physics?.trigger(scenario, opts),
  onReset: () => physics?.reset(),
  onParamsChange: () => { /* params consumed when scenarios trigger */ },
  onEarthStyle:  (style) => earth?.setStyle(style),
  onDebrisColor: (hex)   => debris?.setColor(hex),
  onDebrisSize:  (size)  => debris?.setSize(size),
});

ui.setBoot('Probing GPU…', 0.05);

// Definite-assignment assertions (`!`) suppress the "used before assigned"
// error: these variables are initialised inside `boot()` and only read after
// boot() has resolved (the RAF loop is started at the end of boot()).
let renderer!: AnyRenderer;
let isWebGPU = false;
let scene!: THREE.Scene;
let camera!: THREE.PerspectiveCamera;
let controls!: import('three/addons/controls/OrbitControls.js').OrbitControls;
let sunLight!: THREE.DirectionalLight;
let sunMesh!: THREE.Mesh;
let starField: THREE.Points | null = null;
let earth: EarthBundle | null = null;
let atmosphere: AtmosphereParticles | null = null;
let debris: DebrisSystem | null = null;
let physics: PhysicsSystem | null = null;
let currentTierName: TierName = ui.params.tier;

const stats = new Stats();
stats.dom.style.display = 'none';
document.body.appendChild(stats.dom);

let lastFpsSample = 0;
let smoothedFps = 60;

async function boot(): Promise<void> {
  try {
    const tier = TIERS[currentTierName];
    ui.setBoot(`Initialising renderer (${tier.label})…`, 0.15);
    const r = await createRenderer(canvas, { pixelRatio: tier.pixelRatio });
    renderer = r.renderer;
    isWebGPU = r.isWebGPU;

    ui.setBoot('Building scene…', 0.3);
    const sb = createScene(renderer);
    scene = sb.scene;
    camera = sb.camera;
    controls = sb.controls;
    sunLight = sb.sunLight;

    sunMesh = createSun();
    scene.add(sunMesh);
    sunLight.position.copy(sunMesh.position);

    starField = createStars(tier.starCount);
    scene.add(starField);

    await buildEarthForTier(tier);

    ui.setBoot('Ready.', 1.0);
    setTimeout(() => ui.hideBoot(), 350);

    ui.setExplainer(SCENARIO.IDLE);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    ui.setBoot(`Init failed: ${(err as Error).message ?? String(err)}`, 1.0);
  }
}

async function buildEarthForTier(tier: typeof TIERS[TierName]): Promise<void> {
  physics?.detachParticles();

  if (earth) {
    scene.remove(earth.earthPivot);
    earth.dispose();
    earth = null;
  }
  if (atmosphere) {
    scene.remove(atmosphere.points);
    atmosphere.points.geometry.dispose();
    (atmosphere.points.material as THREE.Material).dispose();
    atmosphere = null;
  }
  if (debris) {
    scene.remove(debris.points);
    debris.points.geometry.dispose();
    (debris.points.material as THREE.Material).dispose();
    debris.points.dispose?.();
    debris = null;
  }

  ui.setBoot('Loading textures…', 0.4);
  earth = await createEarth(tier, (msg, p) => ui.setBoot(msg, 0.4 + p * 0.4));
  scene.add(earth.earthPivot);

  ui.setBoot('Spawning particles…', 0.85);
  atmosphere = createAtmosphereParticles(tier.particleCount);
  earth.earthPivot.add(atmosphere.points);

  const isLand = buildLandSampler(earth.specImage);
  debris = createDebris(tier.debrisCount, isLand, earth.earthPivot);
  scene.add(debris.points);

  physics = createPhysics({
    earthPivot: earth.earthPivot,
    cloudPivot: earth.cloudPivot,
    sunMesh,
  });
  physics.wireParticles({ atmosphere, debris });
  physics.reset();

  earth.setStyle(ui.params.earthStyle);
  debris.setColor(ui.params.debrisColor);
  debris.setSize(ui.params.debrisSize);
}

async function rebuildScene(newTierName: TierName): Promise<void> {
  if (newTierName === currentTierName) return;
  currentTierName = newTierName;
  const tier = TIERS[newTierName];
  renderer.setPixelRatio(tier.pixelRatio);

  if (starField) {
    scene.remove(starField);
    starField.geometry.dispose();
    (starField.material as THREE.Material).dispose();
  }
  starField = createStars(tier.starCount);
  scene.add(starField);

  await buildEarthForTier(tier);
}

const clock = new THREE.Clock();
const _sunPos = new THREE.Vector3();

function loop(now: number): void {
  stats.begin();
  const dt = Math.min(0.05, clock.getDelta());

  if (now - lastFpsSample > 250) {
    const fps = 1 / Math.max(1e-3, dt);
    smoothedFps = smoothedFps * 0.7 + fps * 0.3;
    lastFpsSample = now;
  }

  if (physics) {
    const effectiveDt = (ui.params.autoRotate || physics.state.scenario !== SCENARIO.IDLE) ? dt : 0;
    physics.update(effectiveDt);
  }

  earth?.update(sunMesh.getWorldPosition(_sunPos));

  controls.update();

  // WebGPURenderer has `renderAsync`; WebGLRenderer has only `render`.
  // Both expose `render` synchronously, so the WebGL branch is the safe
  // common path.  We probe for renderAsync via a structural narrow.
  const r = renderer as unknown as {
    renderAsync?: (s: THREE.Scene, c: THREE.Camera) => Promise<void>;
    render: (s: THREE.Scene, c: THREE.Camera) => void;
  };
  if (isWebGPU && r.renderAsync) {
    void r.renderAsync(scene, camera);
  } else {
    r.render(scene, camera);
  }

  if (physics) {
    const telemetry = physics.getTelemetry();
    ui.updateHUD(telemetry, smoothedFps, currentTierName, isWebGPU);
  }

  stats.end();
  requestAnimationFrame(loop);
}

void boot();
