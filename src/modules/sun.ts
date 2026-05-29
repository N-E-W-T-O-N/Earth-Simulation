// Visual sun mesh + soft halo.  Lighting is the DirectionalLight in scene.ts.

import * as THREE from 'three';
import { SCALE } from '../config';

export function createSun(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(SCALE.SUN_RADIUS, 64, 32);
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false });
  const sun = new THREE.Mesh(geo, mat);
  sun.position.set(
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.x,
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.y,
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.z,
  );

  const haloGeo = new THREE.SphereGeometry(SCALE.SUN_RADIUS * 2.4, 32, 16);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0xffd17a) } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPositionW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      uniform vec3 uColor;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vPositionW);
        float rim = pow(1.0 - max(dot(viewDir, -vNormalW), 0.0), 2.0);
        gl_FragColor = vec4(uColor, rim * 0.55);
      }
    `,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  sun.add(halo);

  return sun;
}
