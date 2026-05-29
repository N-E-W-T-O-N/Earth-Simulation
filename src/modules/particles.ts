// Particle systems used by the inertia scenarios.
//
//   * createAtmosphereParticles — cheap point sprites for the air-mass shear.
//     Lives in Earth's local frame (parented to earthPivot).
//   * createDebris               — InstancedMesh of cubes representing surface
//     objects.  Lives in world space (parented to the scene) so released
//     cubes fly ballistic trajectories independent of Earth's continued
//     motion, with surface collision + sticky re-attachment.

import * as THREE from 'three';
import { SCALE } from '../config';
import type {
  AtmosphereParticles,
  DebrisSystem,
  LandSampler,
} from '../types';

// ---------------------------------------------------------------------------
// Atmosphere
// ---------------------------------------------------------------------------

interface AtmosphereState {
  positions: Float32Array;
  velocities: Float32Array;
  initial: Float32Array;
  released: Float32Array;
  lifetime: Float32Array;
  count: number;
}

export function createAtmosphereParticles(count: number): AtmosphereParticles {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const initial = new Float32Array(count * 3);
  const released = new Float32Array(count);
  const lifetime = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let u: number, v: number, s: number;
    do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v; } while (s >= 1);
    const m = 2 * Math.sqrt(1 - s);
    const x = u * m;
    const y = v * m;
    const z = 1 - 2 * s;

    const equatorBias = 0.4;
    const yBiased = y * (1 - equatorBias) + (Math.random() * 2 - 1) * equatorBias * 0.3;
    const norm = Math.hypot(x, yBiased, z) || 1;
    const nx = x / norm, ny = yBiased / norm, nz = z / norm;

    const r = SCALE.EARTH_RADIUS * (1.0 + 0.005 + Math.random() * 0.02);
    positions[i * 3 + 0] = nx * r;
    positions[i * 3 + 1] = ny * r;
    positions[i * 3 + 2] = nz * r;

    initial[i * 3 + 0] = positions[i * 3 + 0];
    initial[i * 3 + 1] = positions[i * 3 + 1];
    initial[i * 3 + 2] = positions[i * 3 + 2];

    sizes[i] = 0.6 + Math.random() * 1.4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize',    new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aReleased',new THREE.BufferAttribute(released, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aReleased;
      varying float vReleased;
      void main() {
        vReleased = aReleased;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * (300.0 / -mvPosition.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vReleased;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.0, d);
        vec3 col = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.65, 0.35), vReleased);
        gl_FragColor = vec4(col, alpha * (vReleased * 0.6 + 0.4));
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const state: AtmosphereState = { positions, velocities, initial, released, lifetime, count };

  function release(worldAngularVelocity: THREE.Vector3, releaseFraction = 1.0): void {
    const axis = worldAngularVelocity.clone();
    const omega = axis.length();
    if (omega < 1e-8) return;
    axis.normalize();

    const pos = state.positions;
    const vel = state.velocities;
    const rel = state.released;

    const want = Math.floor(count * releaseFraction);
    let releasedCount = 0;
    const exaggeration = 8.0;

    for (let i = 0; i < count && releasedCount < want; i++) {
      if (rel[i] > 0.5) continue;
      const rx = pos[i * 3 + 0];
      const ry = pos[i * 3 + 1];
      const rz = pos[i * 3 + 2];
      vel[i * 3 + 0] = (axis.y * rz - axis.z * ry) * omega * exaggeration;
      vel[i * 3 + 1] = (axis.z * rx - axis.x * rz) * omega * exaggeration;
      vel[i * 3 + 2] = (axis.x * ry - axis.y * rx) * omega * exaggeration;
      rel[i] = 1;
      releasedCount++;
    }
    geo.attributes.aReleased.needsUpdate = true;
  }

  function update(dt: number, earthAngularVelocity: THREE.Vector3): void {
    const pos = state.positions;
    const vel = state.velocities;
    const rel = state.released;

    const drag = Math.exp(-0.18 * dt);

    const ωx = earthAngularVelocity.x * dt;
    const ωy = earthAngularVelocity.y * dt;
    const ωz = earthAngularVelocity.z * dt;
    const ωMag = Math.hypot(ωx, ωy, ωz);
    let cos = 1, sin = 0, ax = 0, ay = 1, az = 0;
    if (ωMag > 1e-12) {
      cos = Math.cos(ωMag);
      sin = Math.sin(ωMag);
      ax = ωx / ωMag;
      ay = ωy / ωMag;
      az = ωz / ωMag;
    }

    for (let i = 0; i < state.count; i++) {
      if (rel[i] > 0.5) {
        pos[i * 3 + 0] += vel[i * 3 + 0] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 0] *= drag;
        vel[i * 3 + 1] *= drag;
        vel[i * 3 + 2] *= drag;
      } else if (ωMag > 1e-12) {
        const px = pos[i * 3 + 0];
        const py = pos[i * 3 + 1];
        const pz = pos[i * 3 + 2];
        const kx = ay * pz - az * py;
        const ky = az * px - ax * pz;
        const kz = ax * py - ay * px;
        const kdotp = ax * px + ay * py + az * pz;
        pos[i * 3 + 0] = px * cos + kx * sin + ax * kdotp * (1 - cos);
        pos[i * 3 + 1] = py * cos + ky * sin + ay * kdotp * (1 - cos);
        pos[i * 3 + 2] = pz * cos + kz * sin + az * kdotp * (1 - cos);
      }
    }
    geo.attributes.position.needsUpdate = true;
  }

  function reset(): void {
    state.positions.set(state.initial);
    state.velocities.fill(0);
    state.released.fill(0);
    state.lifetime.fill(0);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aReleased.needsUpdate = true;
  }

  return { points, release, update, reset, state };
}

// ---------------------------------------------------------------------------
// Debris / surface objects (InstancedMesh of cubes)
// ---------------------------------------------------------------------------

export function createDebris(
  count: number,
  isLand: LandSampler | null,
  earthPivot: THREE.Object3D,
): DebrisSystem {
  const localBase    = new Float32Array(count * 3);
  const upDir        = new Float32Array(count * 3);
  const positions    = new Float32Array(count * 3);
  const velocities   = new Float32Array(count * 3);
  const released     = new Uint8Array(count);
  const scales       = new Float32Array(count);
  const releasedQuat = new Float32Array(count * 4);

  const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const cubeMat = new THREE.MeshStandardMaterial({
    color:    new THREE.Color(0xffaa3a),
    roughness: 0.65,
    metalness: 0.15,
    emissive: new THREE.Color(0xffaa3a),
    emissiveIntensity: 0.18,
  });

  const mesh = new THREE.InstancedMesh(cubeGeo, cubeMat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const SEA_KEEP_PROB = 0.15;
  const SURFACE_GRAV  = 0.55;
  // ~2× orbital velocity at our scaled gravity; ensures cubes actually fly
  // before the surface-collision check catches them.
  const EXAGGERATION  = 5.0;
  const BASE_CUBE_SIZE = 0.05;
  let sizeScalar = 6.0;

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _yAxis = new THREE.Vector3(0, 1, 0);

  function generatePositions(): void {
    let placed = 0;
    let attempts = 0;
    const maxAttempts = count * 30;

    while (placed < count && attempts < maxAttempts) {
      attempts++;
      let u: number, v: number, s: number;
      do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v; } while (s >= 1);
      const m = 2 * Math.sqrt(1 - s);
      const nx = u * m, ny = v * m, nz = 1 - 2 * s;

      const land = isLand ? isLand(nx, ny, nz) : true;
      if (!land && Math.random() > SEA_KEEP_PROB) continue;

      const halfSize = (BASE_CUBE_SIZE * sizeScalar / 6.0) * 0.5;
      const r = SCALE.EARTH_RADIUS + halfSize;
      localBase[placed * 3 + 0] = nx * r;
      localBase[placed * 3 + 1] = ny * r;
      localBase[placed * 3 + 2] = nz * r;
      upDir[placed * 3 + 0] = nx;
      upDir[placed * 3 + 1] = ny;
      upDir[placed * 3 + 2] = nz;
      positions[placed * 3 + 0] = nx * r;
      positions[placed * 3 + 1] = ny * r;
      positions[placed * 3 + 2] = nz * r;
      scales[placed] = 0.7 + Math.random() * 0.6;
      placed++;
    }
    while (placed < count) {
      let u: number, v: number, s: number;
      do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v; } while (s >= 1);
      const m = 2 * Math.sqrt(1 - s);
      const nx = u * m, ny = v * m, nz = 1 - 2 * s;
      const halfSize = (BASE_CUBE_SIZE * sizeScalar / 6.0) * 0.5;
      const r = SCALE.EARTH_RADIUS + halfSize;
      localBase[placed * 3 + 0] = nx * r;
      localBase[placed * 3 + 1] = ny * r;
      localBase[placed * 3 + 2] = nz * r;
      upDir[placed * 3 + 0] = nx;
      upDir[placed * 3 + 1] = ny;
      upDir[placed * 3 + 2] = nz;
      positions[placed * 3 + 0] = nx * r;
      positions[placed * 3 + 1] = ny * r;
      positions[placed * 3 + 2] = nz * r;
      scales[placed] = 0.7 + Math.random() * 0.6;
      placed++;
    }
    velocities.fill(0);
    released.fill(0);
  }

  generatePositions();

  function release(worldAngularVelocity: THREE.Vector3): void {
    const ω = worldAngularVelocity;
    if (ω.lengthSq() < 1e-16) return;
    earthPivot.updateMatrixWorld();
    const e = earthPivot.matrixWorld.elements;
    const ex = e[12], ey = e[13], ez = e[14];
    for (let i = 0; i < count; i++) {
      const rx = positions[i * 3 + 0] - ex;
      const ry = positions[i * 3 + 1] - ey;
      const rz = positions[i * 3 + 2] - ez;
      velocities[i * 3 + 0] = (ω.y * rz - ω.z * ry) * EXAGGERATION;
      velocities[i * 3 + 1] = (ω.z * rx - ω.x * rz) * EXAGGERATION;
      velocities[i * 3 + 2] = (ω.x * ry - ω.y * rx) * EXAGGERATION;
      const ux = upDir[i * 3 + 0];
      const uy = upDir[i * 3 + 1];
      const uz = upDir[i * 3 + 2];
      const wupx = e[0] * ux + e[4] * uy + e[8]  * uz;
      const wupy = e[1] * ux + e[5] * uy + e[9]  * uz;
      const wupz = e[2] * ux + e[6] * uy + e[10] * uz;
      _up.set(wupx, wupy, wupz).normalize();
      _q.setFromUnitVectors(_yAxis, _up);
      releasedQuat[i * 4 + 0] = _q.x;
      releasedQuat[i * 4 + 1] = _q.y;
      releasedQuat[i * 4 + 2] = _q.z;
      releasedQuat[i * 4 + 3] = _q.w;
      released[i] = 1;
    }
  }

  function update(dt: number): void {
    earthPivot.updateMatrixWorld();
    const m = earthPivot.matrixWorld.elements;
    const ex = m[12], ey = m[13], ez = m[14];
    const size = BASE_CUBE_SIZE * (sizeScalar / 6.0);

    for (let i = 0; i < count; i++) {
      let wx: number, wy: number, wz: number;
      let upX = 0, upY = 0, upZ = 0;

      if (released[i] === 0) {
        const lx = localBase[i * 3 + 0];
        const ly = localBase[i * 3 + 1];
        const lz = localBase[i * 3 + 2];
        wx = m[0] * lx + m[4] * ly + m[8]  * lz + m[12];
        wy = m[1] * lx + m[5] * ly + m[9]  * lz + m[13];
        wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
        const ux = upDir[i * 3 + 0];
        const uy = upDir[i * 3 + 1];
        const uz = upDir[i * 3 + 2];
        upX = m[0] * ux + m[4] * uy + m[8]  * uz;
        upY = m[1] * ux + m[5] * uy + m[9]  * uz;
        upZ = m[2] * ux + m[6] * uy + m[10] * uz;
        positions[i * 3 + 0] = wx;
        positions[i * 3 + 1] = wy;
        positions[i * 3 + 2] = wz;
      } else {
        const px = positions[i * 3 + 0];
        const py = positions[i * 3 + 1];
        const pz = positions[i * 3 + 2];
        const dx = ex - px, dy = ey - py, dz = ez - pz;
        const r = Math.hypot(dx, dy, dz) || 1;
        velocities[i * 3 + 0] += (dx / r) * SURFACE_GRAV * dt;
        velocities[i * 3 + 1] += (dy / r) * SURFACE_GRAV * dt;
        velocities[i * 3 + 2] += (dz / r) * SURFACE_GRAV * dt;
        wx = px + velocities[i * 3 + 0] * dt;
        wy = py + velocities[i * 3 + 1] * dt;
        wz = pz + velocities[i * 3 + 2] * dt;

        // Surface collision check.
        const halfSz   = size * scales[i] * 0.5;
        const surfaceR = SCALE.EARTH_RADIUS + halfSz;
        const rcx = wx - ex;
        const rcy = wy - ey;
        const rcz = wz - ez;
        const r2  = rcx * rcx + rcy * rcy + rcz * rcz;

        if (r2 < surfaceR * surfaceR) {
          const rlen = Math.sqrt(r2) || 1;
          const nx = rcx / rlen;
          const ny = rcy / rlen;
          const nz = rcz / rlen;
          wx = ex + nx * surfaceR;
          wy = ey + ny * surfaceR;
          wz = ez + nz * surfaceR;

          // Re-attach to earth's local frame.
          _p.set(wx, wy, wz);
          earthPivot.worldToLocal(_p);
          localBase[i * 3 + 0] = _p.x;
          localBase[i * 3 + 1] = _p.y;
          localBase[i * 3 + 2] = _p.z;
          const lpLen = _p.length() || 1;
          upDir[i * 3 + 0] = _p.x / lpLen;
          upDir[i * 3 + 1] = _p.y / lpLen;
          upDir[i * 3 + 2] = _p.z / lpLen;

          velocities[i * 3 + 0] = 0;
          velocities[i * 3 + 1] = 0;
          velocities[i * 3 + 2] = 0;
          released[i] = 0;

          upX = nx; upY = ny; upZ = nz;
        }

        positions[i * 3 + 0] = wx;
        positions[i * 3 + 1] = wy;
        positions[i * 3 + 2] = wz;
      }

      _p.set(wx, wy, wz);
      if (released[i] === 0) {
        _up.set(upX, upY, upZ);
        _q.setFromUnitVectors(_yAxis, _up);
      } else {
        _q.set(
          releasedQuat[i * 4 + 0],
          releasedQuat[i * 4 + 1],
          releasedQuat[i * 4 + 2],
          releasedQuat[i * 4 + 3],
        );
      }
      const sz = size * scales[i];
      _s.set(sz, sz, sz);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function reset(): void {
    generatePositions();
  }

  function setColor(color: THREE.ColorRepresentation): void {
    cubeMat.color.set(color);
    cubeMat.emissive.set(color);
  }

  function setSize(size: number): void {
    sizeScalar = size;
    const halfSize = (BASE_CUBE_SIZE * sizeScalar / 6.0) * 0.5;
    for (let i = 0; i < count; i++) {
      const ux = upDir[i * 3 + 0];
      const uy = upDir[i * 3 + 1];
      const uz = upDir[i * 3 + 2];
      const r  = SCALE.EARTH_RADIUS + halfSize;
      localBase[i * 3 + 0] = ux * r;
      localBase[i * 3 + 1] = uy * r;
      localBase[i * 3 + 2] = uz * r;
    }
  }

  return { points: mesh, release, update, reset, setColor, setSize };
}
