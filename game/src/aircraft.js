// The Kestrel: a single-engine sport plane, built from primitives, and its
// arcade flight model (thrust, drag, gravity along the flight path, stall sink).
import * as THREE from 'three';
import { clamp, lerp } from './noise.js';

export const STALL_SPEED = 31; // m/s
export const MAX_SPEED = 118;
const THRUST = 24;
const DRAG = 0.0042;
const G = 9.81;

export function buildAircraft() {
  const plane = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.45, metalness: 0.1 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd2362b, roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.7 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x6fc3e8, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.55,
  });

  // Fuselage runs along z, the nose towards -z.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.32, 7.6, 14), white);
  body.rotation.x = -Math.PI / 2;
  body.position.z = 0.6;
  plane.add(body);
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.62, 1.6, 14), red);
  cowl.rotation.x = -Math.PI / 2;
  cowl.position.z = -3.9;
  plane.add(cowl);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 12), dark);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -5.05;
  plane.add(spinner);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 1.2, 14, 1, true), red);
  stripe.rotation.x = -Math.PI / 2;
  stripe.position.z = 2.2;
  plane.add(stripe);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), canopyMat);
  canopy.scale.set(0.95, 0.9, 2.1);
  canopy.position.set(0, 0.42, -1.2);
  plane.add(canopy);

  // Wings with red tips, a little dihedral.
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.16, 1.7), white);
    wing.position.set(side * 3.0, -0.18, -0.7);
    wing.rotation.z = side * 0.06;
    plane.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 1.72), red);
    tip.position.set(side * 5.5, -0.02, -0.7);
    tip.rotation.z = side * 0.06;
    plane.add(tip);
    const navLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff3030 : 0x30ff70 }),
    );
    navLight.position.set(side * 5.98, 0.02, -0.7);
    plane.add(navLight);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.25, -1.15, -1.3);
    plane.add(wheel);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.12), dark);
    strut.position.set(side * 1.05, -0.75, -1.3);
    strut.rotation.z = side * 0.35;
    plane.add(strut);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), dark);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.5, 4.3);
  plane.add(tailWheel);

  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 1.0), white);
  stab.position.set(0, 0.05, 4.1);
  plane.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.2), red);
  fin.position.set(0, 0.85, 4.15);
  fin.rotation.x = -0.25;
  plane.add(fin);

  // Propeller: two blades and a translucent disc shown at speed.
  const prop = new THREE.Group();
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.05), dark);
    blade.position.y = Math.cos(a) * 0.55;
    prop.add(blade);
  }
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 24),
    new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.18, side: THREE.DoubleSide }),
  );
  prop.add(disc);
  prop.position.z = -5.1;
  plane.add(prop);
  plane.userData.prop = prop;
  plane.userData.canopy = canopy;
  plane.userData.disc = disc;

  // A strobe on the fin that blinks.
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  strobe.position.set(0, 1.62, 4.5);
  plane.add(strobe);
  plane.userData.strobe = strobe;
  return plane;
}

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

export function createFlight() {
  return {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    speed: 0,
    throttle: 0,
    onGround: true,
    brakes: false,
    stalled: false,
    gForce: 1,
    verticalSpeed: 0,
  };
}

export function axes(flight) {
  _fwd.set(0, 0, -1).applyQuaternion(flight.quaternion);
  _up.set(0, 1, 0).applyQuaternion(flight.quaternion);
  _right.set(1, 0, 0).applyQuaternion(flight.quaternion);
  return { forward: _fwd, up: _up, right: _right };
}

// Pitch (nose up positive), bank (right wing down positive) and heading in degrees 0..360.
export function attitude(flight) {
  const { forward, right } = axes(flight);
  const pitch = Math.asin(clamp(forward.y, -1, 1));
  const bank = -Math.asin(clamp(right.y, -1, 1));
  let heading = Math.atan2(forward.x, -forward.z) * (180 / Math.PI);
  if (heading < 0) heading += 360;
  return { pitch, bank, heading };
}

// controls: { pitch, roll, yaw } in [-1, 1]; ground: height of the surface below.
export function stepFlight(f, controls, dt, groundHeight, runwayBelow) {
  const { forward, up, right } = axes(f);
  const authority = clamp(f.speed / 45, 0.15, 1.2);
  const pitchRate = controls.pitch * 1.05 * authority;
  const rollRate = controls.roll * 2.3 * authority;
  const yawRate = controls.yaw * 0.45 * authority;

  if (f.onGround) {
    // Rolling on the wheels: steer with rudder or roll input, lift the nose past rotation speed.
    const steer = (controls.yaw + controls.roll * 0.6) * 0.5 * clamp(f.speed / 20, 0, 1);
    _q.setFromAxisAngle(WORLD_UP, -steer * dt);
    f.quaternion.premultiply(_q);
    const att = attitude(f);
    let targetPitch = 0;
    if (f.speed > STALL_SPEED * 0.92 && controls.pitch > 0.1) targetPitch = 0.16;
    const newPitch = lerp(att.pitch, targetPitch, clamp(dt * 3, 0, 1));
    _e.set(newPitch, -att.heading * (Math.PI / 180), 0, 'YXZ');
    f.quaternion.setFromEuler(_e);
  } else {
    _q.setFromAxisAngle(right, pitchRate * dt);
    f.quaternion.premultiply(_q);
    _q.setFromAxisAngle(forward, rollRate * dt);
    f.quaternion.premultiply(_q);
    _q.setFromAxisAngle(up, -yawRate * dt);
    f.quaternion.premultiply(_q);
    // Banked flight turns the aircraft: lift tilted sideways swings the heading.
    const bank = -Math.asin(clamp(right.y, -1, 1));
    _q.setFromAxisAngle(WORLD_UP, -Math.sin(bank) * 0.55 * authority * dt);
    f.quaternion.premultiply(_q);
  }
  f.quaternion.normalize();
  const a = axes(f);

  const thrust = f.throttle * THRUST;
  const drag = DRAG * f.speed * f.speed + (f.onGround ? (f.brakes ? 9 : 0.6) : 0) + Math.abs(controls.yaw) * 0.6;
  const gravity = -G * a.forward.y * 0.9;
  f.speed = clamp(f.speed + (thrust - drag + gravity) * dt, 0, MAX_SPEED);

  f.stalled = !f.onGround && f.speed < STALL_SPEED;
  const sink = f.onGround ? 0 : Math.max(0, STALL_SPEED + 6 - f.speed) * 0.9;
  f.velocity.copy(a.forward).multiplyScalar(f.speed);
  f.velocity.y -= sink;
  const oldY = f.position.y;
  f.position.addScaledVector(f.velocity, dt);
  f.verticalSpeed = (f.position.y - oldY) / Math.max(dt, 1e-4);
  f.gForce = lerp(f.gForce, 1 + Math.abs(pitchRate) * f.speed * 0.012, clamp(dt * 4, 0, 1));

  // Contact with the surface: a gentle touchdown on the runway rolls, anything else is a crash.
  const wheelHeight = 1.5;
  const floor = groundHeight + wheelHeight;
  if (f.position.y <= floor) {
    const att = attitude(f);
    const gentle = f.verticalSpeed > -6.5 && Math.abs(att.bank) < 0.3 && att.pitch > -0.12 && f.speed < 70;
    if (f.onGround || (runwayBelow && gentle)) {
      const touchdown = !f.onGround;
      f.position.y = floor;
      f.onGround = true;
      return touchdown ? { event: 'touchdown', sink: f.verticalSpeed } : null;
    }
    return { event: 'crash', water: groundHeight <= 0.01 };
  }
  if (f.onGround && f.position.y > floor + 0.4) f.onGround = false;
  if (f.onGround) {
    f.position.y = floor;
    if (!runwayBelow && f.speed > 8) return { event: 'crash', water: groundHeight <= 0.01 };
    const att = attitude(f);
    if (att.pitch > 0.08 && f.speed > STALL_SPEED) {
      f.onGround = false;
      f.position.y += 0.5;
      return { event: 'liftoff' };
    }
  }
  return null;
}

export function animateAircraft(plane, flight, controls, time) {
  const prop = plane.userData.prop;
  prop.rotation.z += (8 + flight.throttle * 60) * 0.016;
  plane.userData.disc.visible = flight.throttle > 0.15;
  plane.userData.strobe.visible = Math.floor(time * 1.4) % 2 === 0 && (time * 1.4) % 1 < 0.15;
  plane.position.copy(flight.position);
  plane.quaternion.copy(flight.quaternion);
}
