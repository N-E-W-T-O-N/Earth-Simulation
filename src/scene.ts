// Builds the THREE.Scene, camera, lighting rig and OrbitControls.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SCALE } from './config';
import type { AnyRenderer } from './renderer';

export interface SceneBundle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sunLight: THREE.DirectionalLight;
}

export function createScene(renderer: AnyRenderer): SceneBundle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060a);

  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    20_000,
  );
  camera.position.set(0, SCALE.EARTH_RADIUS * 0.5, SCALE.EARTH_RADIUS * 3.2);
  camera.lookAt(0, 0, 0);

  // Directional sunlight.  r155+ uses physical lux-ish units — values ~5-10
  // pair well with ACES tonemapping.  Positioned slightly behind+above-right
  // of the default camera so the visible hemisphere is lit on first open.
  const sun = new THREE.DirectionalLight(0xffffff, 7.5);
  sun.position.set(
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.x,
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.y,
    SCALE.SUN_DISTANCE * SCALE.SUN_DIRECTION.z,
  );
  sun.castShadow = false;
  scene.add(sun);

  // HemisphereLight gives the dark hemisphere honest scattered-sky fill so
  // the night side shows real day textures, just dimmer.
  scene.add(new THREE.HemisphereLight(0x88aaff, 0x223344, 1.2));
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = SCALE.EARTH_RADIUS * 1.1;
  controls.maxDistance = SCALE.EARTH_RADIUS * 30;
  controls.zoomSpeed = 0.9;
  controls.rotateSpeed = 0.45;

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  return { scene, camera, controls, sunLight: sun };
}
