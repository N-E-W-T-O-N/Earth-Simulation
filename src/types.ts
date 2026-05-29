// Shared types used across the simulation.

import type * as THREE from 'three';

/** GPU complexity tier name. Keys of the `TIERS` constant. */
export type TierName = 'low' | 'medium' | 'high' | 'ultra';

/** A fully-populated tier definition. */
export interface Tier {
  label: string;
  pixelRatio: number;
  earthSegments: number;
  cloudSegments: number;
  atmosphereSegments: number;
  particleCount: number;
  debrisCount: number;
  enableBloom: boolean;
  enableAtmosphereShader: boolean;
  enableNightLights: boolean;
  starCount: number;
  shadowMapSize: number;
}

/** Available scenario identifiers. */
export type Scenario =
  | 'idle'
  | 'stop-rotation'
  | 'stop-revolution'
  | 'stop-both'
  | 'momentum-change';

/** Earth visual style (controls ground material). */
export type EarthStyle = 'textured' | 'wireframe' | 'solid';

/** Snapshot returned by `physics.getTelemetry()`. */
export interface Telemetry {
  scenario: Scenario;
  simTime: number;
  omega: number;
  orbitalSpeed: number;
  vTanEquator: number;
  keRot: number;
  keOrb: number;
  atmosphericShear: number;
  falling: boolean;
}

/** Boolean predicate: `(nx,ny,nz)` is a unit-vector point on the sphere. */
export type LandSampler = (nx: number, ny: number, nz: number) => boolean;

/** Options passed to `physics.trigger()`. */
export interface ScenarioOptions {
  decelTime?: number;
  momentumFactor?: number;
}

/** Bundle returned by `createEarth()`. */
export interface EarthBundle {
  earthPivot: THREE.Group;
  cloudPivot: THREE.Group;
  // `Material` (not the default `Material | Material[]`) so the ground's
  // material can be swapped between textured / wireframe / solid variants
  // without TS2740 generic-mismatch.
  ground: THREE.Mesh<THREE.SphereGeometry, THREE.Material>;
  clouds: THREE.Mesh;
  atmosphere: THREE.Mesh | null;
  specImage: HTMLImageElement | null;
  dayImage: HTMLImageElement | null;
  update(sunWorldPos: THREE.Vector3): void;
  setStyle(style: EarthStyle): void;
  dispose(): void;
}

/** Bundle returned by `createAtmosphereParticles()`. */
export interface AtmosphereParticles {
  points: THREE.Points;
  release(worldAngularVelocity: THREE.Vector3, releaseFraction?: number): void;
  update(dt: number, earthAngularVelocity: THREE.Vector3): void;
  reset(): void;
  state: unknown;
}

/** Bundle returned by `createDebris()` (the surface-objects system). */
export interface DebrisSystem {
  points: THREE.InstancedMesh;
  release(worldAngularVelocity: THREE.Vector3): void;
  update(dt: number): void;
  reset(): void;
  setColor(color: THREE.ColorRepresentation): void;
  setSize(size: number): void;
}

/** Bundle returned by `createPhysics()`. */
export interface PhysicsSystem {
  update(dt: number): void;
  trigger(scenario: Scenario, opts?: ScenarioOptions): void;
  reset(): void;
  wireParticles(refs: {
    atmosphere: AtmosphereParticles | null;
    debris: DebrisSystem | null;
  }): void;
  detachParticles(): void;
  getTelemetry(): Telemetry;
  readonly state: {
    scenario: Scenario;
    simTime: number;
    decelProgress: number;
    decelTime: number;
    momentumFactor: number;
    particlesReleased: boolean;
    initialAngular: THREE.Vector3;
    initialOrbital: number;
  };
}

/** Live params bag the UI maintains. */
export interface UIParams {
  tier: TierName;
  decelTime: number;
  momentumFactor: number;
  autoRotate: boolean;
  showHUD: boolean;
  showExplainer: boolean;
  earthStyle: EarthStyle;
  debrisColor: string;
  debrisSize: number;
}

/** Callbacks `createUI()` invokes back into main.ts. */
export interface UICallbacks {
  initialTierName: TierName;
  onTierChange: (tier: TierName) => void;
  onScenario: (scenario: Scenario, opts: ScenarioOptions) => void;
  onReset: () => void;
  onParamsChange: (params: UIParams) => void;
  onEarthStyle?: (style: EarthStyle) => void;
  onDebrisColor?: (color: string) => void;
  onDebrisSize?: (size: number) => void;
}
