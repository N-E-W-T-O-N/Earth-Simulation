// Physics state machine.  See the original physics.js for the full design
// notes; this is the typed version.

import * as THREE from 'three';
import { PHYS } from '../config';
import type {
  AtmosphereParticles,
  DebrisSystem,
  PhysicsSystem,
  Scenario,
  ScenarioOptions,
  Telemetry,
} from '../types';

export const SCENARIO = Object.freeze({
  IDLE:             'idle',
  STOP_ROTATION:    'stop-rotation',
  STOP_REVOLUTION:  'stop-revolution',
  STOP_BOTH:        'stop-both',
  MOMENTUM_CHANGE:  'momentum-change',
}) as Readonly<{
  IDLE:            'idle';
  STOP_ROTATION:   'stop-rotation';
  STOP_REVOLUTION: 'stop-revolution';
  STOP_BOTH:       'stop-both';
  MOMENTUM_CHANGE: 'momentum-change';
}>;

const VISUAL_OMEGA = 0.12;
const VISUAL_ORBITAL_OMEGA = 0.012;

interface CreatePhysicsArgs {
  earthPivot: THREE.Group;
  cloudPivot: THREE.Group;
  sunMesh: THREE.Mesh;
}

export function createPhysics(
  { earthPivot, cloudPivot, sunMesh }: CreatePhysicsArgs,
): PhysicsSystem {
  const rotationAxis = new THREE.Vector3(0, 1, 0)
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(23.44))
    .normalize();
  const angularVelocity      = rotationAxis.clone().multiplyScalar(VISUAL_OMEGA);
  const cloudAngularVelocity = rotationAxis.clone().multiplyScalar(VISUAL_OMEGA * 1.05);

  const earthOrbit = {
    angle: Math.PI,
    radius: sunMesh.position.length(),
    speed: VISUAL_ORBITAL_OMEGA,
    fallVelocity: new THREE.Vector3(),
    falling: false,
  };

  const state = {
    scenario: SCENARIO.IDLE as Scenario,
    simTime: 0,
    decelProgress: 0,
    decelTime: 4,
    initialAngular: angularVelocity.clone(),
    initialOrbital: earthOrbit.speed,
    momentumFactor: 1,
    particlesReleased: false,
  };

  let atmosphereSys: AtmosphereParticles | null = null;
  let debrisSys: DebrisSystem | null = null;

  function wireParticles(refs: {
    atmosphere: AtmosphereParticles | null;
    debris: DebrisSystem | null;
  }): void {
    atmosphereSys = refs.atmosphere;
    debrisSys = refs.debris;
  }

  function detachParticles(): void {
    atmosphereSys = null;
    debrisSys = null;
  }

  function trigger(scenario: Scenario, opts: ScenarioOptions = {}): void {
    state.scenario = scenario;
    state.simTime = 0;
    state.decelProgress = 0;
    state.decelTime = opts.decelTime ?? 4;
    state.initialAngular.copy(angularVelocity);
    state.initialOrbital = earthOrbit.speed;
    state.momentumFactor = opts.momentumFactor ?? 1;
    state.particlesReleased = false;
    earthOrbit.falling = false;
    earthOrbit.fallVelocity.set(0, 0, 0);

    if (scenario === SCENARIO.MOMENTUM_CHANGE) {
      angularVelocity.multiplyScalar(state.momentumFactor);
      cloudAngularVelocity.multiplyScalar(state.momentumFactor);
      if (Math.abs(state.momentumFactor - 1) > 0.1 && atmosphereSys) {
        const deltaω = angularVelocity.clone().multiplyScalar(state.momentumFactor - 1);
        atmosphereSys.release(deltaω, 0.5);
        debrisSys?.release(deltaω);
        state.particlesReleased = true;
      }
    }
  }

  function reset(): void {
    angularVelocity.copy(rotationAxis).multiplyScalar(VISUAL_OMEGA);
    cloudAngularVelocity.copy(rotationAxis).multiplyScalar(VISUAL_OMEGA * 1.05);
    earthOrbit.angle = Math.PI;
    earthOrbit.speed = VISUAL_ORBITAL_OMEGA;
    earthOrbit.fallVelocity.set(0, 0, 0);
    earthOrbit.falling = false;
    state.scenario = SCENARIO.IDLE;
    state.simTime = 0;
    state.decelProgress = 0;
    state.particlesReleased = false;
    earthPivot.position.set(0, 0, 0);
    atmosphereSys?.reset();
    debrisSys?.reset();
  }

  function update(dt: number): void {
    state.simTime += dt;

    const stoppingRot = state.scenario === SCENARIO.STOP_ROTATION
                     || state.scenario === SCENARIO.STOP_BOTH;
    if (stoppingRot) {
      const k = Math.min(1, state.simTime / state.decelTime);
      const ease = 1 - Math.pow(1 - k, 3);
      angularVelocity.copy(state.initialAngular).multiplyScalar(1 - ease);

      if (!state.particlesReleased && k > 0.25 && atmosphereSys) {
        atmosphereSys.release(state.initialAngular.clone(), 1.0);
        debrisSys?.release(state.initialAngular.clone());
        state.particlesReleased = true;
      }
    }

    if (angularVelocity.lengthSq() > 1e-12) {
      const axis = angularVelocity.clone().normalize();
      const angle = angularVelocity.length() * dt;
      earthPivot.rotateOnAxis(axis, angle);
    }

    if (stoppingRot) {
      const k = Math.min(1, state.simTime / (state.decelTime * 2.5));
      const ease = 1 - Math.pow(1 - k, 3);
      cloudAngularVelocity.copy(state.initialAngular).multiplyScalar(1 - ease).multiplyScalar(1.05);
    }
    if (cloudAngularVelocity.lengthSq() > 1e-12) {
      const axis = cloudAngularVelocity.clone().normalize();
      const angle = cloudAngularVelocity.length() * dt;
      cloudPivot.rotateOnAxis(axis, angle);
    }

    const stoppingOrb = state.scenario === SCENARIO.STOP_REVOLUTION
                     || state.scenario === SCENARIO.STOP_BOTH;

    if (stoppingOrb && !earthOrbit.falling) {
      const k = Math.min(1, state.simTime / state.decelTime);
      const ease = 1 - Math.pow(1 - k, 3);
      earthOrbit.speed = state.initialOrbital * (1 - ease);
      if (k >= 1) earthOrbit.falling = true;
    }

    if (!earthOrbit.falling) {
      earthOrbit.angle += earthOrbit.speed * dt;
    } else {
      const toSun = sunMesh.position.clone().sub(earthPivot.position);
      const r2 = toSun.lengthSq();
      toSun.multiplyScalar(1 / Math.sqrt(r2));
      const visualGM = 6_000_000;
      const a = visualGM / Math.max(r2, 1);
      earthOrbit.fallVelocity.addScaledVector(toSun, a * dt);
      earthPivot.position.addScaledVector(earthOrbit.fallVelocity, dt);
    }

    if (atmosphereSys) atmosphereSys.update(dt, angularVelocity);
    if (debrisSys) debrisSys.update(dt);
  }

  function getTelemetry(): Telemetry {
    const omegaFraction = state.initialAngular.lengthSq() > 0
      ? angularVelocity.length() / state.initialAngular.length()
      : 0;
    const orbitalFraction = state.initialOrbital > 0
      ? earthOrbit.speed / state.initialOrbital
      : 0;

    const realω = PHYS.EARTH_ANGULAR_SPEED * (state.scenario === SCENARIO.IDLE ? 1 : omegaFraction);
    const realOrbV = PHYS.EARTH_ORBITAL_SPEED_MS * (state.scenario === SCENARIO.IDLE ? 1 : orbitalFraction);
    const realVtanEquator = realω * PHYS.EARTH_RADIUS_M;

    const keRot = 0.5 * PHYS.EARTH_MOMENT_OF_INERTIA * realω * realω;
    const keOrb = 0.5 * PHYS.EARTH_MASS_KG * realOrbV * realOrbV;

    let shear = 0;
    if (state.scenario === SCENARIO.STOP_ROTATION || state.scenario === SCENARIO.STOP_BOTH) {
      shear = PHYS.EARTH_ANGULAR_SPEED * PHYS.EARTH_RADIUS_M * (1 - omegaFraction);
    } else if (state.scenario === SCENARIO.MOMENTUM_CHANGE) {
      shear = Math.abs(PHYS.EARTH_ANGULAR_SPEED * PHYS.EARTH_RADIUS_M * (state.momentumFactor - 1));
    }

    return {
      scenario: state.scenario,
      simTime: state.simTime,
      omega: realω,
      orbitalSpeed: realOrbV,
      vTanEquator: realVtanEquator,
      keRot,
      keOrb,
      atmosphericShear: shear,
      falling: earthOrbit.falling,
    };
  }

  return { update, trigger, reset, wireParticles, detachParticles, getTelemetry, state };
}
