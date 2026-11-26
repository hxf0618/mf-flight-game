// Sky, sun, clouds and the rally course of gates.
import * as THREE from 'three';
import { mulberry32, clamp } from './noise.js';
import { terrainHeight, RUNWAY, WORLD_SIZE } from './terrain.js';

export const HORIZON = new THREE.Color(0xcfe3f0);
export const SUN_DIR = new THREE.Vector3(-0.45, 0.55, -0.7).normalize();

export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(30000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2a66b8) },
      horizon: { value: HORIZON.clone() },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.85, 0.6) * pow(s, 900.0) * 3.0;
        col += vec3(1.0, 0.8, 0.55) * pow(s, 12.0) * 0.28;
        if (vDir.y < 0.0) col = horizon;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  scene.add(sky);

  scene.fog = new THREE.Fog(HORIZON, 2600, 12500);
  const hemi = new THREE.HemisphereLight(0xdcefff, 0x3c5a34, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sun.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sun);
  return sky;
}

export function buildClouds(scene) {
  const rand = mulberry32(99);
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8e9aa6, flatShading: true });
  const puff = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 46; i++) {
    const cloud = new THREE.Group();
    const cx = (rand() - 0.5) * WORLD_SIZE * 1.1;
    const cz = (rand() - 0.5) * WORLD_SIZE * 1.1;
    const cy = 1050 + rand() * 700;
    const parts = 5 + Math.floor(rand() * 6);
    for (let k = 0; k < parts; k++) {
      const m = new THREE.Mesh(puff, mat);
      const r = 60 + rand() * 90;
      m.scale.set(r * 1.4, r * 0.7, r);
      m.position.set((rand() - 0.5) * 320, (rand() - 0.3) * 50, (rand() - 0.5) * 200);
      cloud.add(m);
    }
    cloud.position.set(cx, cy, cz);
    group.add(cloud);
  }
  scene.add(group);
  return group;
}

// The course: gates that loop out over the archipelago and come home to Kestrel Field.
export function courseLayout() {
  const pts = [];
  const legs = [
    [0, -1300, 140],
    [-900, -2600, 220],
    [-2300, -3200, 300],
    [-3600, -2200, 260],
    [-4200, -400, 200],
    [-3200, 1300, 240],
    [-1500, 2300, 320],
    [600, 2900, 280],
    [2300, 1900, 240],
    [2400, 300, 200],
    [1200, -700, 170],
  ];
  for (const [x, z, clearance] of legs) {
    // Clear the highest ground within 450 m, so the line into and out of a gate is flyable.
    let ground = 0;
    for (let a = 0; a < 16; a++) {
      for (const r of [0, 200, 450]) {
        ground = Math.max(ground, terrainHeight(x + Math.cos((a / 16) * Math.PI * 2) * r, z + Math.sin((a / 16) * Math.PI * 2) * r));
      }
    }
    pts.push(new THREE.Vector3(x, Math.max(ground + clearance * 0.6 + 40, 160), z));
  }
  return pts;
}

export function buildRings(scene, points) {
  const geo = new THREE.TorusGeometry(42, 3.2, 10, 48);
  const rings = points.map((p, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.95, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(p);
    const next = points[i + 1] ?? new THREE.Vector3(RUNWAY.x, p.y, RUNWAY.z + RUNWAY.length / 2);
    const prev = points[i - 1] ?? new THREE.Vector3(RUNWAY.x, RUNWAY.elevation, RUNWAY.z + 700);
    const dir = next.clone().sub(prev).setY(0).normalize();
    mesh.lookAt(p.clone().add(dir));
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(42, 7.5, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.18, depthWrite: false, fog: false }),
    );
    mesh.add(glow);
    scene.add(mesh);
    return { mesh, glow, normal: dir, passed: false, radius: 42 };
  });
  return rings;
}

export function styleRings(rings, nextIndex, time) {
  rings.forEach((r, i) => {
    const mat = r.mesh.material;
    if (r.passed) {
      mat.color.set(0x4cff8f);
      mat.opacity = 0.35;
      r.glow.visible = false;
      r.mesh.scale.setScalar(1);
    } else if (i === nextIndex) {
      const pulse = 1 + Math.sin(time * 5) * 0.05;
      mat.color.set(0x38f0ff);
      mat.opacity = 1;
      r.glow.visible = true;
      r.glow.material.color.set(0x8ff8ff);
      r.glow.material.opacity = 0.28;
      r.mesh.scale.setScalar(pulse);
    } else {
      mat.color.set(0xffb02e);
      mat.opacity = clamp(0.95 - (i - nextIndex) * 0.08, 0.35, 0.95);
      r.glow.visible = true;
      r.glow.material.color.set(0xffd27a);
      r.glow.material.opacity = 0.14;
      r.mesh.scale.setScalar(1);
    }
  });
}

// Did the segment a->b cross ring r's plane inside its radius?
export function crossedRing(r, a, b) {
  const da = a.clone().sub(r.mesh.position).dot(r.normal);
  const db = b.clone().sub(r.mesh.position).dot(r.normal);
  if (da > 0 || db < 0) return false;
  const t = da / (da - db);
  const hit = a.clone().lerp(b, t);
  return hit.distanceTo(r.mesh.position) <= r.radius * 1.08;
}
