// The archipelago: a heightfield of volcanic islands around Kestrel Field,
// the airstrip the rally starts from and ends on.
import * as THREE from 'three';
import { fbm, ridged, clamp, lerp, smoothstep, mulberry32 } from './noise.js';

export const WORLD_SIZE = 16000; // metres, the terrain mesh is centred on the origin
export const SEA_LEVEL = 0;
export const RUNWAY = {
  x: 0,
  z: 0,
  length: 1500, // along the z axis, heading 360 is towards -z
  width: 60,
  elevation: 32,
};

const SEED = 4721;

function islandHeight(x, z) {
  const d = Math.hypot(x - 300, z + 600);
  const home = 1.25 * Math.exp(-(d * d) / (2 * 3000 * 3000));
  const n = fbm(x * 0.00032 + 11.3, z * 0.00032 - 4.1, 5, SEED);
  const e = n * 1.05 + home - 0.48;
  if (e < 0) return Math.max(e * 260, -140); // shelving seabed
  const crest = ridged(x * 0.00085, z * 0.00085, 4, SEED);
  const hills = fbm(x * 0.0021, z * 0.0021, 3, SEED + 77) * 18;
  return e * 210 + Math.pow(e, 1.5) * crest * 1150 + hills * e;
}

// Distance outside the runway rectangle (0 inside it), used to flatten the airfield.
function runwayDistance(x, z) {
  const dx = Math.max(Math.abs(x - RUNWAY.x) - (RUNWAY.width / 2 + 110), 0);
  const dz = Math.max(Math.abs(z - RUNWAY.z) - (RUNWAY.length / 2 + 160), 0);
  return Math.hypot(dx, dz);
}

export function terrainHeight(x, z) {
  let h = islandHeight(x, z);
  // Keep the final approach to runway 36 (from the south) clear: a shallow bay under the glide path.
  const corridor = (1 - smoothstep(180, 650, Math.abs(x - RUNWAY.x))) * smoothstep(RUNWAY.length / 2 + 150, RUNWAY.length / 2 + 700, z - RUNWAY.z);
  h = lerp(h, Math.min(h, -18), corridor);
  const w = 1 - smoothstep(0, 700, runwayDistance(x, z));
  return lerp(h, RUNWAY.elevation, w);
}

// Height of whatever is under the aircraft: the ground or the sea surface.
export function surfaceHeight(x, z) {
  return Math.max(terrainHeight(x, z), SEA_LEVEL);
}

export function isOnRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 4 && Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + 10;
}

const SAND = new THREE.Color(0xd9c58f);
const GRASS = new THREE.Color(0x4f8a3a);
const FOREST = new THREE.Color(0x2f6a2c);
const ROCK = new THREE.Color(0x7a6f66);
const SNOW = new THREE.Color(0xf4f6f8);
const SEABED = new THREE.Color(0x3b6e74);

function groundColour(h, slope, x, z, out) {
  const jitter = fbm(x * 0.01, z * 0.01, 2, SEED + 5) * 0.08;
  if (h < 2) {
    out.copy(SEABED).lerp(SAND, smoothstep(-40, 2, h));
  } else if (h < 14) {
    out.copy(SAND).lerp(GRASS, smoothstep(6, 14, h));
  } else {
    out.copy(GRASS).lerp(FOREST, smoothstep(60, 220, h) * 0.8 + jitter * 2);
    out.lerp(ROCK, clamp(smoothstep(0.55, 0.95, slope) + smoothstep(330, 560, h), 0, 1));
    out.lerp(SNOW, smoothstep(640, 760, h + jitter * 400) * (1 - smoothstep(0.85, 1.2, slope)));
  }
  out.offsetHSL(0, 0, jitter * 0.5);
  return out;
}

export function buildTerrain(scene) {
  const segments = 240;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const step = WORLD_SIZE / segments;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const sx = terrainHeight(x + step, z) - terrainHeight(x - step, z);
    const sz = terrainHeight(x, z + step) - terrainHeight(x, z - step);
    const slope = Math.hypot(sx, sz) / (2 * step);
    const runway = isOnRunway(x, z) ? 0 : 1;
    groundColour(h, slope, x, z, c);
    if (!runway) c.set(0x5b8f45);
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  scene.add(mesh);

  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE * 3, WORLD_SIZE * 3, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.MeshPhongMaterial({
      color: 0x1f6f9c,
      specular: 0xbfe6ff,
      shininess: 90,
      transparent: true,
      opacity: 0.86,
    }),
  );
  water.position.y = SEA_LEVEL;
  scene.add(water);
  return { mesh, water };
}

// Runway surface with painted markings, drawn into a canvas texture at load.
function runwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 2048;
  const g = canvas.getContext('2d');
  g.fillStyle = '#34373b';
  g.fillRect(0, 0, 128, 2048);
  for (let i = 0; i < 1400; i++) {
    const v = 40 + ((i * 7919) % 30);
    g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
    g.fillRect((i * 31) % 128, (i * 97) % 2048, 2, 3);
  }
  g.fillStyle = '#f2f2ee';
  g.fillRect(4, 0, 3, 2048);
  g.fillRect(121, 0, 3, 2048);
  for (let y = 230; y < 1820; y += 70) g.fillRect(62, y, 4, 36);
  for (const top of [true, false]) {
    const y0 = top ? 14 : 2048 - 14 - 70;
    for (let k = 0; k < 8; k++) g.fillRect(12 + k * 13 + (k >= 4 ? 4 : 0), y0, 8, 70);
  }
  g.save();
  g.font = 'bold 54px sans-serif';
  g.textAlign = 'center';
  // Runway 36 is landed on heading north (towards the top of the texture), so its number sits
  // at the bottom, upright; 18's sits at the top, turned to face aircraft heading south.
  g.translate(64, 2048 - 160 + 40);
  g.fillText('36', 0, 0);
  g.restore();
  g.save();
  g.translate(64, 160 - 40);
  g.rotate(Math.PI);
  g.font = 'bold 54px sans-serif';
  g.textAlign = 'center';
  g.fillText('18', 0, 0);
  g.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildAirfield(scene) {
  const group = new THREE.Group();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.length),
    new THREE.MeshLambertMaterial({ map: runwayTexture(), polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.x, RUNWAY.elevation + 0.6, RUNWAY.z);
  group.add(strip);

  const taxi = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 420),
    new THREE.MeshLambertMaterial({ color: 0x3d4045, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  taxi.rotation.x = -Math.PI / 2;
  taxi.position.set(RUNWAY.x + 95, RUNWAY.elevation + 0.2, RUNWAY.z + 120);
  group.add(taxi);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 160),
    new THREE.MeshLambertMaterial({ color: 0x4a4d52, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(RUNWAY.x + 150, RUNWAY.elevation + 0.22, RUNWAY.z + 160);
  group.add(apron);

  // Edge lights, lit amber-white so they read from the approach.
  const lightGeo = new THREE.SphereGeometry(0.9, 6, 4);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  const count = Math.floor(RUNWAY.length / 50) * 2 + 2;
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, count);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let z = -RUNWAY.length / 2; z <= RUNWAY.length / 2; z += 50) {
    for (const side of [-1, 1]) {
      if (n >= count) break;
      m.makeTranslation(RUNWAY.x + side * (RUNWAY.width / 2 + 3), RUNWAY.elevation + 0.9, RUNWAY.z + z);
      lights.setMatrixAt(n++, m);
    }
  }
  lights.count = n;
  group.add(lights);

  // Approach lights: a row of red and green bars at each threshold.
  for (const end of [-1, 1]) {
    for (let k = -3; k <= 3; k++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.6, 0.6),
        new THREE.MeshBasicMaterial({ color: end < 0 ? 0x5dff8a : 0xff5050 }),
      );
      bar.position.set(RUNWAY.x + k * 8, RUNWAY.elevation + 0.6, RUNWAY.z + end * (RUNWAY.length / 2 + 6));
      group.add(bar);
    }
  }

  // Tower, hangars and a windsock beside the apron.
  const concrete = new THREE.MeshLambertMaterial({ color: 0xe4e0d6 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x5fa9c9, emissive: 0x153445 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 26, 10), concrete);
  tower.position.set(RUNWAY.x + 210, RUNWAY.elevation + 13, RUNWAY.z + 90);
  group.add(tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(8, 6, 6, 10), glass);
  cab.position.set(tower.position.x, RUNWAY.elevation + 29, tower.position.z);
  group.add(cab);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 10), new THREE.MeshLambertMaterial({ color: 0xb2392e }));
  roof.position.set(tower.position.x, RUNWAY.elevation + 32.6, tower.position.z);
  group.add(roof);
  const hangarMat = new THREE.MeshLambertMaterial({ color: 0x9aa7b0 });
  for (let i = 0; i < 3; i++) {
    const hangar = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 36, 14, 1, false, 0, Math.PI), hangarMat);
    hangar.rotation.z = Math.PI / 2;
    hangar.rotation.y = Math.PI / 2;
    hangar.position.set(RUNWAY.x + 205, RUNWAY.elevation, RUNWAY.z + 160 + i * 44);
    group.add(hangar);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 10, 6), concrete);
  pole.position.set(RUNWAY.x - 60, RUNWAY.elevation + 5, RUNWAY.z - 520);
  group.add(pole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6, 10, 1, true), new THREE.MeshLambertMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2;
  sock.position.set(RUNWAY.x - 57, RUNWAY.elevation + 9.5, RUNWAY.z - 520);
  group.add(sock);
  scene.add(group);
  return group;
}

// Pine forests on the green slopes, one instanced mesh for trunks and crowns.
export function buildForests(scene) {
  const rand = mulberry32(SEED + 900);
  const max = 5200;
  const crowns = new THREE.InstancedMesh(
    new THREE.ConeGeometry(5, 16, 6),
    new THREE.MeshLambertMaterial({ color: 0x245a26 }),
    max,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  let n = 0;
  for (let tries = 0; tries < 60000 && n < max; tries++) {
    const x = (rand() - 0.5) * WORLD_SIZE * 0.9;
    const z = (rand() - 0.5) * WORLD_SIZE * 0.9;
    const h = terrainHeight(x, z);
    if (h < 16 || h > 420) continue;
    if (runwayDistance(x, z) < 260) continue;
    const slope = Math.abs(terrainHeight(x + 20, z) - h) + Math.abs(terrainHeight(x, z + 20) - h);
    if (slope > 22) continue;
    if (fbm(x * 0.0015, z * 0.0015, 2, SEED + 31) < -0.05) continue;
    const k = 0.7 + rand() * 0.8;
    p.set(x, h + 7 * k, z);
    s.set(k, k * (0.9 + rand() * 0.4), k);
    m.compose(p, q, s);
    crowns.setMatrixAt(n, m);
    tint.setHSL(0.3 + rand() * 0.05, 0.45, 0.2 + rand() * 0.1);
    crowns.setColorAt(n, tint);
    n++;
  }
  crowns.count = n;
  scene.add(crowns);
  return crowns;
}

// A small greyscale-and-colour chart of the islands for the minimap.
export function buildChart(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const img = g.createImageData(size, size);
  const c = new THREE.Color();
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i / size - 0.5) * WORLD_SIZE;
      const z = (j / size - 0.5) * WORLD_SIZE;
      const h = terrainHeight(x, z);
      if (h < 0) c.setRGB(0.08, 0.27 + h / 1400, 0.42 + h / 1400);
      else groundColour(h, 0.2, x, z, c);
      const o = (j * size + i) * 4;
      img.data[o] = c.r * 255;
      img.data[o + 1] = c.g * 255;
      img.data[o + 2] = c.b * 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
