// HUD + lil-gui panel + scenario buttons.

import GUI from 'lil-gui';
import { TIERS } from '../config';
import { SCENARIO } from './physics';
import type {
  Scenario,
  Telemetry,
  TierName,
  UICallbacks,
  UIParams,
} from '../types';

const EXPLAINER_COPY: Record<Scenario, { title: string; body: string }> = {
  [SCENARIO.IDLE]: {
    title: 'Idle — Earth as we know it',
    body:  'Earth is spinning once per sidereal day (≈ 23h 56m) and orbiting the Sun at ~29.8 km/s. Pick a scenario below to break the system.',
  },
  [SCENARIO.STOP_ROTATION]: {
    title: 'Rotation halted',
    body:  'The crust is decelerating to zero spin, but anything not bonded to bedrock — buildings, vehicles, the atmosphere, the oceans, and the markers on the surface — keeps its tangential velocity. At the equator that\'s ~465 m/s eastward. The surface markers fly off ballistically along the planet\'s rotation axis to demonstrate Newton\'s first law.',
  },
  [SCENARIO.STOP_REVOLUTION]: {
    title: 'Revolution halted',
    body:  'With orbital velocity gone, the only force left is the Sun\'s gravity. Earth begins a roughly 65-day free-fall toward the Sun. Day/night still cycles normally — rotation is unaffected.',
  },
  [SCENARIO.STOP_BOTH]: {
    title: 'Spin + orbit halted',
    body:  'Both the surface inertia release and the orbital collapse play out together. The Sun side of the planet starts to heat dramatically as Earth falls inward and rotation no longer redistributes the heat.',
  },
  [SCENARIO.MOMENTUM_CHANGE]: {
    title: 'Momentum kick',
    body:  'An impulsive change to angular velocity. A factor of 2 doubles the day length (slower spin → longer day); 0.5 halves it. Either way the atmosphere has to catch up, with violent winds proportional to the discrepancy.',
  },
};

interface UIBundle {
  setBoot(message: string | null, progress?: number): void;
  hideBoot(): void;
  setExplainer(scenarioId: Scenario): void;
  updateHUD(telemetry: Telemetry, fps: number, tierName: TierName, isWebGPU: boolean): void;
  params: UIParams;
  gui: GUI;
}

export function createUI({
  initialTierName,
  onTierChange,
  onScenario,
  onReset,
  onParamsChange,
  onEarthStyle,
  onDebrisColor,
  onDebrisSize,
}: UICallbacks): UIBundle {
  const bootEl    = document.getElementById('boot') as HTMLElement;
  const bootStat  = document.getElementById('boot-status') as HTMLElement;
  const bootBar   = document.getElementById('boot-bar') as HTMLElement;
  const hudEl     = document.getElementById('hud') as HTMLElement;
  const controlsEl= document.getElementById('controls') as HTMLElement;
  const explainEl = document.getElementById('explainer') as HTMLElement;
  const explainT  = document.getElementById('explain-title') as HTMLElement;
  const explainB  = document.getElementById('explain-body') as HTMLElement;

  const hudFields = {
    scenario: document.getElementById('hud-scenario') as HTMLElement,
    time:     document.getElementById('hud-time') as HTMLElement,
    omega:    document.getElementById('hud-omega') as HTMLElement,
    orbital:  document.getElementById('hud-orbital') as HTMLElement,
    vtan:     document.getElementById('hud-vtan') as HTMLElement,
    keRot:    document.getElementById('hud-ke-rot') as HTMLElement,
    keOrb:    document.getElementById('hud-ke-orb') as HTMLElement,
    shear:    document.getElementById('hud-shear') as HTMLElement,
    fps:      document.getElementById('hud-fps') as HTMLElement,
    tier:     document.getElementById('hud-tier') as HTMLElement,
  };

  function setBoot(message: string | null, progress?: number): void {
    if (message) bootStat.textContent = message;
    if (typeof progress === 'number') bootBar.style.width = `${Math.round(progress * 100)}%`;
  }
  function hideBoot(): void {
    bootEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    controlsEl.classList.remove('hidden');
    explainEl.classList.remove('hidden');
  }

  const params: UIParams = {
    tier: initialTierName,
    decelTime: 4.0,
    momentumFactor: 2.0,
    autoRotate: true,
    showHUD: true,
    showExplainer: true,
    earthStyle: 'textured',
    debrisColor: '#ffaa3a',
    debrisSize: 6.0,
  };

  const gui = new GUI({ title: 'Simulation controls' });

  const simFolder = gui.addFolder('Simulation');
  simFolder.add(params, 'tier', Object.keys(TIERS) as TierName[])
    .name('GPU complexity')
    .onChange((v: TierName) => onTierChange(v));
  simFolder.add(params, 'decelTime', 0.1, 15, 0.1).name('Decel time (s)')
    .onChange(() => onParamsChange(params));
  simFolder.add(params, 'momentumFactor', 0.1, 4.0, 0.05).name('Momentum factor');
  simFolder.add(params, 'autoRotate').name('Auto-rotate when idle');

  const styleFolder = gui.addFolder('Appearance');
  styleFolder.add(params, 'earthStyle', ['textured', 'wireframe', 'solid'])
    .name('Earth style')
    .onChange((v: 'textured' | 'wireframe' | 'solid') => onEarthStyle?.(v));
  styleFolder.addColor(params, 'debrisColor').name('Object color')
    .onChange((v: string) => onDebrisColor?.(v));
  styleFolder.add(params, 'debrisSize', 1, 20, 0.5).name('Object size')
    .onChange((v: number) => onDebrisSize?.(v));

  const hudFolder = gui.addFolder('HUD');
  hudFolder.add(params, 'showHUD').name('Show HUD').onChange((v: boolean) =>
    hudEl.classList.toggle('hidden', !v));
  hudFolder.add(params, 'showExplainer').name('Show explainer').onChange((v: boolean) =>
    explainEl.classList.toggle('hidden', !v));
  hudFolder.close();

  controlsEl.querySelectorAll<HTMLButtonElement>('button[data-scenario]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-scenario');
      if (id === 'reset') {
        onReset();
        setExplainer(SCENARIO.IDLE);
        return;
      }
      const scenarioMap: Record<string, Scenario> = {
        'stop-rotation':   SCENARIO.STOP_ROTATION,
        'stop-revolution': SCENARIO.STOP_REVOLUTION,
        'stop-both':       SCENARIO.STOP_BOTH,
        'momentum-change': SCENARIO.MOMENTUM_CHANGE,
      };
      const scenario = scenarioMap[id ?? ''];
      if (!scenario) return;
      onScenario(scenario, {
        decelTime: params.decelTime,
        momentumFactor: params.momentumFactor,
      });
      setExplainer(scenario);
    });
  });

  function setExplainer(scenarioId: Scenario): void {
    const copy = EXPLAINER_COPY[scenarioId] ?? EXPLAINER_COPY[SCENARIO.IDLE];
    explainT.textContent = copy.title;
    explainB.textContent = copy.body;
  }

  function fmtNumber(n: number, digits = 2): string {
    if (!Number.isFinite(n)) return '—';
    if (Math.abs(n) >= 1e6 || (Math.abs(n) > 0 && Math.abs(n) < 1e-2)) {
      return n.toExponential(digits);
    }
    return n.toFixed(digits);
  }

  function fmtEnergy(j: number): string {
    if (!Number.isFinite(j)) return '—';
    if (j === 0) return '0 J';
    const exp = Math.floor(Math.log10(Math.abs(j)));
    return `${(j / Math.pow(10, exp)).toFixed(2)}e${exp} J`;
  }

  function updateHUD(telemetry: Telemetry, fps: number, tierName: TierName, isWebGPU: boolean): void {
    hudFields.scenario.textContent = telemetry.scenario;
    hudFields.time.textContent     = `${telemetry.simTime.toFixed(2)} s`;
    hudFields.omega.textContent    = `${telemetry.omega.toExponential(3)} rad/s`;
    hudFields.orbital.textContent  = `${(telemetry.orbitalSpeed / 1000).toFixed(2)} km/s`;
    hudFields.vtan.textContent     = `${fmtNumber(telemetry.vTanEquator, 0)} m/s`;
    hudFields.keRot.textContent    = fmtEnergy(telemetry.keRot);
    hudFields.keOrb.textContent    = fmtEnergy(telemetry.keOrb);
    hudFields.shear.textContent    = `${fmtNumber(telemetry.atmosphericShear, 0)} m/s`;
    hudFields.fps.textContent      = `${fps.toFixed(0)}`;
    hudFields.tier.textContent     = `${TIERS[tierName].label} · ${isWebGPU ? 'WebGPU' : 'WebGL2'}`;
  }

  return { setBoot, hideBoot, setExplainer, updateHUD, params, gui };
}
