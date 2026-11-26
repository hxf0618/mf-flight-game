// Kestrel Isles: Air Rally. Game loop, controls, cameras, rally rules and screenshot poses.
import * as THREE from 'three';
import { buildTerrain, buildAirfield, buildForests, buildChart, terrainHeight, surfaceHeight, isOnRunway, RUNWAY } from './terrain.js';
import { buildSky, buildClouds, courseLayout, buildRings, styleRings, crossedRing } from './world.js';
import { buildAircraft, createFlight, stepFlight, animateAircraft, attitude, axes } from './aircraft.js';
import { drawHud } from './hud.js';
import { createAudio } from './audio.js';
import { clamp } from './noise.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const view = document.getElementById('view');
const hudCanvas = document.getElementById('hud');
const hud = hudCanvas.getContext('2d');
const titleScreen = document.getElementById('title');
const finishScreen = document.getElementById('finish');
const pausedBanner = document.getElementById('paused');
const cockpitFrame = document.getElementById('cockpit-frame');

const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: !!SHOT });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 1, 40000);
buildSky(scene);
buildTerrain(scene);
buildAirfield(scene);
buildForests(scene);
const clouds = buildClouds(scene);
const course = courseLayout();
const rings = buildRings(scene, course);
const chart = buildChart(256);
const plane = buildAircraft();
scene.add(plane);
const audio = createAudio();

const flight = createFlight();
const keys = new Set();
const stick = { x: 0, y: 0 };
const game = {
  state: 'title',
  next: 0,
  time: 0,
  score: 0,
  cockpit: false,
  paused: false,
  message: '',
  messageColour: '#ffffff',
  messageUntil: 0,
  landingRating: null,
  landingSink: 0,
  crashes: 0,
  respawnAt: 0,
  warnCooldown: 0,
  clock: 0,
};
const best = Number(sessionStorage.getItem('kestrel-best') || 0);
if (best) document.getElementById('best').textContent = `Best score this session: ${best}`;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  hudCanvas.width = w;
  hudCanvas.height = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// --- Placement helpers -------------------------------------------------------

function placeOnRunway() {
  flight.position.set(RUNWAY.x, RUNWAY.elevation + 1.5, RUNWAY.z + RUNWAY.length / 2 - 60);
  flight.quaternion.setFromEuler(new THREE.Euler(0, 0, 0, 'YXZ'));
  flight.speed = 0;
  flight.throttle = 0;
  flight.onGround = true;
  flight.brakes = false;
}

function headingTowards(from, to) {
  return Math.atan2(to.x - from.x, -(to.z - from.z));
}

function setPose(position, headingRad, pitch = 0, bank = 0) {
  flight.position.copy(position);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, -headingRad, 0, 'YXZ'));
  const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1).applyQuaternion(q), bank);
  flight.quaternion.copy(roll.multiply(q));
}

function respawn() {
  const from = game.next > 0 ? course[game.next - 1] : null;
  if (!from) {
    placeOnRunway();
  } else {
    const to = course[game.next] ?? new THREE.Vector3(RUNWAY.x, RUNWAY.elevation, RUNWAY.z + RUNWAY.length / 2);
    const pos = from.clone();
    pos.y = Math.max(pos.y, surfaceHeight(pos.x, pos.z) + 150);
    setPose(pos, headingTowards(from, to));
    flight.speed = 62;
    flight.throttle = 0.7;
    flight.onGround = false;
  }
  game.state = 'flying';
}

function resetRally() {
  rings.forEach((r) => (r.passed = false));
  game.next = 0;
  game.time = 0;
  game.score = 0;
  game.crashes = 0;
  game.landingRating = null;
  placeOnRunway();
  flash('FULL THROTTLE, PULL BACK AT 60 KT', '#ffffff', 5);
}

function flash(text, colour, seconds) {
  game.message = text;
  game.messageColour = colour;
  game.messageUntil = game.clock + seconds;
}

function startFlying() {
  audio.start();
  titleScreen.classList.add('hidden');
  finishScreen.classList.add('hidden');
  resetRally();
  game.state = 'flying';
}

// --- Input -------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Enter' && (game.state === 'title' || game.state === 'finished')) startFlying();
  if (e.code === 'KeyC') game.cockpit = !game.cockpit;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyP' && game.state === 'flying') {
    game.paused = !game.paused;
    pausedBanner.classList.toggle('hidden', !game.paused);
  }
  if (e.code === 'KeyR' && game.state !== 'title') startFlying();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.getElementById('start').addEventListener('click', startFlying);
document.getElementById('again').addEventListener('click', startFlying);
view.addEventListener('click', () => {
  if (game.state === 'flying' && document.pointerLockElement !== view) view.requestPointerLock?.();
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === view) {
    stick.x = clamp(stick.x + e.movementX * 0.004, -1, 1);
    stick.y = clamp(stick.y + e.movementY * 0.004, -1, 1);
  }
});
window.addEventListener('wheel', (e) => {
  flight.throttle = clamp(flight.throttle - Math.sign(e.deltaY) * 0.05, 0, 1);
}, { passive: true });

function readControls(dt) {
  const k = (a, b) => (keys.has(a) || (b && keys.has(b)) ? 1 : 0);
  const pitchKeys = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
  const rollKeys = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  const yaw = k('KeyE') - k('KeyQ');
  // The mouse stick springs back towards centre.
  const spring = Math.exp(-dt * 2.5);
  stick.x *= spring;
  stick.y *= spring;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) flight.throttle = clamp(flight.throttle + dt * 0.5, 0, 1);
  if (keys.has('ControlLeft') || keys.has('ControlRight')) flight.throttle = clamp(flight.throttle - dt * 0.5, 0, 1);
  flight.brakes = keys.has('KeyB') || keys.has('Space');
  return {
    pitch: clamp(pitchKeys - stick.y, -1, 1),
    roll: clamp(rollKeys + stick.x, -1, 1),
    yaw,
  };
}

// --- Rally rules -------------------------------------------------------------

const prevPos = new THREE.Vector3();

function landingTarget() {
  return new THREE.Vector3(RUNWAY.x, RUNWAY.elevation + 2, RUNWAY.z);
}

function update(dt) {
  game.clock += dt;
  if (game.message && game.clock > game.messageUntil) game.message = '';
  if (game.state === 'title') {
    titleFlyby(game.clock);
    return;
  }
  if (game.state === 'finished') {
    flight.speed = Math.max(0, flight.speed - dt * 10);
    return;
  }
  if (game.paused) return;
  if (game.state === 'crashed') {
    if (game.clock > game.respawnAt) respawn();
    return;
  }

  const controls = readControls(dt);
  game.time += dt;
  prevPos.copy(flight.position);
  const ground = terrainHeight(flight.position.x, flight.position.z);
  const surface = Math.max(ground, 0);
  const result = stepFlight(flight, controls, dt, surface, isOnRunway(flight.position.x, flight.position.z));
  game.lastControls = controls;

  // Gates.
  const ring = rings[game.next];
  if (ring && crossedRing(ring, prevPos, flight.position)) {
    ring.passed = true;
    game.score += 100;
    audio.chime(game.next);
    game.next++;
    flash(game.next === rings.length ? 'ALL GATES! LAND ON RUNWAY 36' : `GATE ${game.next} CLEARED  +100`, '#5ff4ff', 2.5);
  }

  if (result?.event === 'crash') {
    audio.crash();
    game.crashes++;
    game.score = Math.max(0, game.score - 150);
    flash(result.water ? 'SPLASHDOWN! -150' : 'CRASHED! -150', '#ff5a4a', 2.5);
    game.state = 'crashed';
    game.respawnAt = game.clock + 2.2;
    flight.speed = 0;
    flight.throttle = 0;
    return;
  }
  if (result?.event === 'touchdown') {
    audio.thump();
    const fpm = Math.abs(result.sink) * 196.85;
    if (game.next === rings.length && game.landingRating === null) {
      game.landingSink = fpm;
      game.landingRating = fpm < 300 ? 'BUTTER' : fpm < 700 ? 'SMOOTH' : 'FIRM';
      flash(`${game.landingRating} TOUCHDOWN  ${Math.round(fpm)} FPM  BRAKE WITH B`, '#6dffb0', 4);
    }
  }
  if (result?.event === 'liftoff' && game.next === 0) flash('AIRBORNE! FOLLOW THE CYAN GATES', '#ffffff', 3);

  // Finished: all gates, touched down, stopped on the runway.
  if (game.next === rings.length && flight.onGround && flight.speed < 4 && game.landingRating) finish();

  // Ground proximity warning.
  const agl = flight.position.y - surface;
  game.terrainWarning = !flight.onGround && agl < 90 && flight.verticalSpeed < -6;
  game.warnCooldown -= dt;
  if ((game.terrainWarning || flight.stalled) && game.warnCooldown <= 0) {
    audio.warning();
    game.warnCooldown = 0.8;
  }
}

function finish() {
  game.state = 'finished';
  const timeBonus = Math.max(0, Math.round(3000 - game.time * 8));
  const landingBonus = { BUTTER: 1000, SMOOTH: 600, FIRM: 250 }[game.landingRating] ?? 0;
  game.score += timeBonus + landingBonus;
  audio.fanfare();
  showResults(timeBonus, landingBonus);
  const prev = Number(sessionStorage.getItem('kestrel-best') || 0);
  if (game.score > prev) sessionStorage.setItem('kestrel-best', String(game.score));
  if (document.pointerLockElement) document.exitPointerLock();
}

function showResults() {
  document.getElementById('r-gates').textContent = `${game.next}/${rings.length}`;
  document.getElementById('r-time').textContent = formatTime(game.time);
  document.getElementById('r-landing').textContent = `${game.landingRating ?? '-'} ${Math.round(game.landingSink)} FPM`;
  document.getElementById('r-score').textContent = String(game.score);
  const grade = game.score >= 3800 ? 'S' : game.score >= 3000 ? 'A' : game.score >= 2200 ? 'B' : 'C';
  document.getElementById('r-grade').textContent = grade;
  document.getElementById('finish-title').textContent = game.crashes ? 'MADE IT HOME' : 'WELCOME HOME';
  finishScreen.classList.remove('hidden');
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  return `${String(m).padStart(2, '0')}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

// The title screen: the Kestrel circles the island while the camera drifts around it.
function titleFlyby(t) {
  const centre = new THREE.Vector3(-600, 0, -1600);
  const a = t * 0.06;
  const r = 1500;
  const pos = new THREE.Vector3(centre.x + Math.cos(a) * r, 0, centre.z + Math.sin(a) * r);
  pos.y = 980;
  const tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
  setPose(pos, Math.atan2(tangent.x, -tangent.z), 0.02, 0.32);
  flight.throttle = 0.75;
  flight.speed = 70;
}

// --- Cameras -----------------------------------------------------------------

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;

function updateCamera(dt) {
  const { forward, up } = axes(flight);
  cockpitFrame.classList.toggle('hidden', !(game.cockpit && game.state !== 'title'));
  if (game.state === 'title') {
    const t = game.clock;
    // Camera rides behind and outside the turn, framing the plane against the islands below.
    const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const swing = Math.sin(t * 0.17) * 0.5;
    const off = forward.clone().multiplyScalar(-22 + swing * 10).addScaledVector(side, 14 + swing * 6).add(new THREE.Vector3(0, 7, 0));
    camera.up.set(0, 1, 0);
    camera.position.copy(flight.position).add(off);
    camera.lookAt(flight.position.clone().addScaledVector(forward, 30).add(new THREE.Vector3(0, -14, 0)));
    plane.visible = true;
    return;
  }
  if (game.cockpit && game.state !== 'finished') {
    plane.visible = true;
    plane.userData.canopy.visible = false;
    const eye = new THREE.Vector3(0, 1.95, -0.3).applyQuaternion(flight.quaternion).add(flight.position);
    camera.position.copy(eye);
    camera.quaternion.copy(flight.quaternion);
    camera.rotateX(-0.07);
    return;
  }
  plane.visible = true;
  plane.userData.canopy.visible = true;
  const flat = forward.clone();
  if (flight.onGround) flat.y = 0;
  flat.normalize();
  const desired = flight.position.clone().addScaledVector(flat, -26).addScaledVector(up, 4).add(new THREE.Vector3(0, 4.5, 0));
  const look = flight.position.clone().addScaledVector(forward, 30);
  if (!camInit || dt === 0) {
    camPos.copy(desired);
    camLook.copy(look);
    camInit = true;
  } else {
    const k = 1 - Math.exp(-dt * 6);
    camPos.lerp(desired, k);
    camLook.lerp(look, 1 - Math.exp(-dt * 10));
  }
  const floor = surfaceHeight(camPos.x, camPos.z) + 3;
  if (camPos.y < floor) camPos.y = floor;
  camera.position.copy(camPos);
  camera.up.copy(up).lerp(new THREE.Vector3(0, 1, 0), 0.55).normalize();
  camera.lookAt(camLook);
}

// --- HUD target --------------------------------------------------------------

const proj = new THREE.Vector3();
function hudTarget(w, h) {
  let world;
  let label;
  if (game.next < rings.length) {
    world = rings[game.next].mesh.position;
    label = `GATE ${game.next + 1}`;
  } else {
    world = landingTarget();
    label = 'RWY 36';
  }
  const distance = world.distanceTo(flight.position);
  proj.copy(world).project(camera);
  const behind = proj.z > 1;
  let x = (proj.x * 0.5 + 0.5) * w;
  let y = (-proj.y * 0.5 + 0.5) * h;
  if (behind) {
    x = w - x;
    y = h - y;
  }
  const onScreen = !behind && x > 40 && x < w - 40 && y > 80 && y < h - 170;
  const bug = (Math.atan2(world.x - flight.position.x, -(world.z - flight.position.z)) * 180) / Math.PI;
  return { target: { x, y, onScreen, distance, label }, bug: (bug + 360) % 360 };
}

// --- Main loop ---------------------------------------------------------------

let last = performance.now();
function frame() {
  const now = performance.now();
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  render(dt);
  requestAnimationFrame(frame);
}

function render(dt) {
  styleRings(rings, game.next, game.clock);
  animateAircraft(plane, flight, game.lastControls, game.clock);
  clouds.position.x = Math.sin(game.clock * 0.01) * 200;
  updateCamera(dt);
  renderer.render(scene, camera);
  audio.update(flight.throttle, flight.speed, game.state === 'flying' && !game.paused);
  const w = hudCanvas.width;
  const h = hudCanvas.height;
  if (game.state === 'title' || game.state === 'finished') {
    hud.clearRect(0, 0, w, h);
    return;
  }
  const att = attitude(flight);
  const t = hudTarget(w, h);
  drawHud(hud, w, h, {
    flight,
    att,
    cockpit: game.cockpit,
    chart,
    rings,
    next: game.next,
    total: rings.length,
    time: game.time,
    score: game.score,
    target: t.target,
    bugHeading: t.bug,
    ground: surfaceHeight(flight.position.x, flight.position.z),
    terrainWarning: game.terrainWarning,
    message: game.message || (game.state === 'crashed' ? 'RESETTING TO LAST GATE' : flight.stalled ? 'STALL - NOSE DOWN, ADD POWER' : ''),
    messageColour: game.message ? game.messageColour : '#ff5a4a',
  });
}

// --- Screenshot poses (?shot=...) -------------------------------------------
// Each pose sets up one moment of a real rally and renders it with the game's own code.

function shotPose(name) {
  titleScreen.classList.add('hidden');
  game.state = 'flying';
  game.clock = 12;
  if (name === 'title') {
    titleScreen.classList.remove('hidden');
    game.state = 'title';
    game.clock = 7.5;
    titleFlyby(game.clock);
    return;
  }
  if (name === 'chase') {
    const leg = Number(params.get('leg') ?? 10);
    const back = Number(params.get('d') ?? 230);
    for (let i = 0; i < leg; i++) rings[i].passed = true;
    game.next = leg;
    game.time = 61.4 + leg * 21.3;
    game.score = leg * 100;
    const a = course[leg - 1];
    const b = course[leg];
    const dir = b.clone().sub(a).setY(0).normalize();
    const pos = b.clone().addScaledVector(dir, -back);
    pos.y = b.y + 14;
    setPose(pos, headingTowards(pos, b) + Number(params.get('yaw') ?? -0.1), -0.03, Number(params.get('bank') ?? 0.4));
    flight.speed = 66;
    flight.throttle = 0.82;
    flight.onGround = false;
    flight.verticalSpeed = -2.1;
    flash(`GATE ${leg} CLEARED  +100`, '#5ff4ff', 3);
    return;
  }
  if (name === 'cockpit') {
    const leg = Number(params.get('leg') ?? 7);
    const back = Number(params.get('d') ?? 420);
    for (let i = 0; i < leg; i++) rings[i].passed = true;
    game.next = leg;
    game.time = 61.4 + leg * 21.3;
    game.score = leg * 100;
    game.cockpit = true;
    const a = course[leg - 1];
    const b = course[leg];
    const dir = b.clone().sub(a).setY(0).normalize();
    const pos = b.clone().addScaledVector(dir, -back);
    pos.y = b.y + 10;
    setPose(pos, headingTowards(pos, b) + Number(params.get('yaw') ?? 0.05), -0.02, Number(params.get('bank') ?? -0.12));
    flight.speed = 61;
    flight.throttle = 0.64;
    flight.onGround = false;
    flight.verticalSpeed = -1.2;
    flash(`GATE ${leg} CLEARED  +100`, '#5ff4ff', 3);
    return;
  }
  if (name === 'finish') {
    rings.forEach((r) => (r.passed = true));
    game.next = rings.length;
    game.time = 251.3;
    game.score = 1100;
    game.landingRating = 'BUTTER';
    game.landingSink = 212;
    placeOnRunway();
    flight.position.z = RUNWAY.z - 180;
    flight.throttle = 0.1;
    finish();
    camInit = false;
  }
}

function shotCamera(name) {
  if (name === 'finish') {
    camera.position.set(flight.position.x - 22, flight.position.y + 6, flight.position.z - 30);
    camera.lookAt(flight.position.clone().add(new THREE.Vector3(0, 2, 0)));
  }
}

if (SHOT) {
  shotPose(SHOT);
  game.lastControls = { pitch: 0, roll: 0, yaw: 0 };
  styleRings(rings, game.next, game.clock);
  animateAircraft(plane, flight, game.lastControls, game.clock);
  camInit = false;
  updateCamera(0);
  shotCamera(SHOT);
  renderer.render(scene, camera);
  if (game.state !== 'title' && game.state !== 'finished') {
    const att = attitude(flight);
    const t = hudTarget(hudCanvas.width, hudCanvas.height);
    drawHud(hud, hudCanvas.width, hudCanvas.height, {
      flight, att, cockpit: game.cockpit, chart, rings, next: game.next, total: rings.length, time: game.time,
      score: game.score, target: t.target, bugHeading: t.bug,
      ground: surfaceHeight(flight.position.x, flight.position.z), terrainWarning: false,
      message: game.message, messageColour: game.messageColour,
    });
  } else {
    hud.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  }
  document.title = 'ready';
  window.__shotReady = true;
} else {
  placeOnRunway();
  requestAnimationFrame(frame);
}

