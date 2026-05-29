// Background starfield (Points + Marsaglia uniform-sphere sample).

import * as THREE from 'three';

export function createStars(count = 8_000, radius = 8_000): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    let u: number, v: number, s: number;
    do {
      u = Math.random() * 2 - 1;
      v = Math.random() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1);
    const m = 2 * Math.sqrt(1 - s);
    positions[i * 3 + 0] = u * m * radius;
    positions[i * 3 + 1] = v * m * radius;
    positions[i * 3 + 2] = (1 - 2 * s) * radius;

    const t = Math.random();
    colors[i * 3 + 0] = 0.7 + 0.3 * t;
    colors[i * 3 + 1] = 0.75 + 0.25 * Math.random();
    colors[i * 3 + 2] = 0.85 + 0.15 * (1 - t);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });

  return new THREE.Points(geo, mat);
}
