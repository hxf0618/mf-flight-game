// Head-up display and instrument panel, drawn each frame on a 2D canvas over the 3D view.
import { clamp } from './noise.js';
import { WORLD_SIZE, RUNWAY } from './terrain.js';

const GREEN = '#6dffb0';
const GREEN_DIM = 'rgba(109,255,176,0.55)';
const AMBER = '#ffc861';
const CYAN = '#5ff4ff';
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = '"Consolas", "DejaVu Sans Mono", monospace';

function glow(g, colour, blur) {
  g.shadowColor = colour;
  g.shadowBlur = blur;
}

function panel(g, x, y, w, h, r = 10) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = 'rgba(8,16,24,0.58)';
  g.fill();
  g.strokeStyle = 'rgba(140,220,255,0.35)';
  g.lineWidth = 1.5;
  g.stroke();
}

function headingTape(g, cx, y, heading, bug) {
  const w = 420;
  g.save();
  g.beginPath();
  g.rect(cx - w / 2, y - 4, w, 40);
  g.clip();
  g.fillStyle = 'rgba(8,16,24,0.45)';
  g.fillRect(cx - w / 2, y - 4, w, 40);
  glow(g, GREEN, 6);
  g.strokeStyle = GREEN;
  g.fillStyle = GREEN;
  g.lineWidth = 2;
  g.font = `bold 15px ${MONO}`;
  g.textAlign = 'center';
  const pxPerDeg = 4;
  for (let d = Math.floor(heading - 60); d <= heading + 60; d++) {
    if (d % 5 !== 0) continue;
    const x = cx + (d - heading) * pxPerDeg;
    const n = ((d % 360) + 360) % 360;
    const major = n % 15 === 0;
    g.beginPath();
    g.moveTo(x, y + 32);
    g.lineTo(x, y + (major ? 18 : 25));
    g.stroke();
    if (n % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] ?? String(n / 10).padStart(2, '0');
      g.fillText(label, x, y + 13);
    }
  }
  if (bug !== null) {
    let rel = ((bug - heading + 540) % 360) - 180;
    rel = clamp(rel, -52, 52);
    g.fillStyle = CYAN;
    glow(g, CYAN, 8);
    const x = cx + rel * pxPerDeg;
    g.beginPath();
    g.moveTo(x, y + 34);
    g.lineTo(x - 7, y + 24);
    g.lineTo(x + 7, y + 24);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.save();
  glow(g, GREEN, 6);
  g.fillStyle = 'rgba(8,16,24,0.9)';
  g.strokeStyle = GREEN;
  g.lineWidth = 2;
  g.beginPath();
  g.rect(cx - 30, y + 38, 60, 24);
  g.fill();
  g.stroke();
  g.fillStyle = GREEN;
  g.font = `bold 17px ${MONO}`;
  g.textAlign = 'center';
  g.fillText(String(Math.round(heading) % 360).padStart(3, '0'), cx, y + 56);
  g.restore();
}

function verticalTape(g, x, cy, value, step, label, unit, side, colour = GREEN) {
  const h = 300;
  const w = 86;
  g.save();
  g.beginPath();
  g.rect(x, cy - h / 2, w, h);
  g.clip();
  g.fillStyle = 'rgba(8,16,24,0.45)';
  g.fillRect(x, cy - h / 2, w, h);
  glow(g, colour, 6);
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineWidth = 2;
  g.font = `14px ${MONO}`;
  g.textAlign = side < 0 ? 'right' : 'left';
  const px = 3;
  const minor = step / 5;
  for (let v = Math.floor((value - 60 * minor) / minor) * minor; v < value + 60 * minor; v += minor) {
    const y = cy - ((v - value) / minor) * (px * 5);
    if (y < cy - h / 2 - 20 || y > cy + h / 2 + 20) continue;
    const major = Math.round(v / minor) % 5 === 0;
    const x0 = side < 0 ? x + w : x;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x0 - side * (major ? 16 : 8), y);
    g.stroke();
    if (major && v >= 0) g.fillText(String(Math.round(v)), side < 0 ? x + w - 22 : x + 22, y + 5);
  }
  g.restore();
  g.save();
  glow(g, colour, 8);
  g.fillStyle = 'rgba(8,16,24,0.92)';
  g.strokeStyle = colour;
  g.lineWidth = 2;
  g.beginPath();
  g.rect(x - 4, cy - 15, w + 8, 30);
  g.fill();
  g.stroke();
  g.fillStyle = colour;
  g.font = `bold 20px ${MONO}`;
  g.textAlign = 'center';
  g.fillText(String(Math.round(value)), x + w / 2, cy + 7);
  g.font = `bold 12px ${FONT}`;
  g.fillText(`${label} ${unit}`, x + w / 2, cy - h / 2 - 8);
  g.restore();
}

function pitchLadder(g, cx, cy, pitch, bank, scale) {
  g.save();
  g.translate(cx, cy);
  g.rotate(-bank);
  glow(g, GREEN, 5);
  g.strokeStyle = GREEN_DIM;
  g.fillStyle = GREEN_DIM;
  g.lineWidth = 2;
  g.font = `12px ${MONO}`;
  const deg = pitch * (180 / Math.PI);
  for (let p = -30; p <= 30; p += 10) {
    const y = (deg - p) * scale;
    if (Math.abs(y) > 150) continue;
    const half = p === 0 ? 150 : 60;
    g.setLineDash(p < 0 ? [8, 6] : []);
    g.beginPath();
    g.moveTo(-half, y);
    g.lineTo(-24, y);
    g.moveTo(24, y);
    g.lineTo(half, y);
    g.stroke();
    if (p !== 0) {
      g.textAlign = 'right';
      g.fillText(String(Math.abs(p)), -half - 6, y + 4);
    }
  }
  g.setLineDash([]);
  g.restore();
  // Fixed aircraft symbol.
  g.save();
  glow(g, AMBER, 8);
  g.strokeStyle = AMBER;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - 46, cy);
  g.lineTo(cx - 16, cy);
  g.lineTo(cx - 8, cy + 9);
  g.lineTo(cx, cy);
  g.lineTo(cx + 8, cy + 9);
  g.lineTo(cx + 16, cy);
  g.lineTo(cx + 46, cy);
  g.stroke();
  g.restore();
}

// A round, backlit gauge with a needle.
function dial(g, cx, cy, r, value, min, max, label, unit, ticks, colour = AMBER) {
  g.save();
  const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#1c2a34');
  grad.addColorStop(1, '#070c10');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#8a959e';
  g.lineWidth = 3;
  g.stroke();
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  glow(g, colour, 6);
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineWidth = 2;
  g.font = `bold ${Math.round(r * 0.2)}px ${MONO}`;
  g.textAlign = 'center';
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (a1 - a0) * (i / ticks);
    const major = i % 2 === 0;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    g.lineTo(cx + Math.cos(a) * r * (major ? 0.7 : 0.78), cy + Math.sin(a) * r * (major ? 0.7 : 0.78));
    g.stroke();
    if (major) {
      const v = min + (max - min) * (i / ticks);
      g.fillText(String(Math.round(v)), cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52 + r * 0.07);
    }
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const a = a0 + (a1 - a0) * t;
  g.strokeStyle = '#ffffff';
  glow(g, '#ffffff', 4);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
  g.stroke();
  g.fillStyle = '#d8dde2';
  g.beginPath();
  g.arc(cx, cy, r * 0.08, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = '#b7c3cc';
  g.font = `bold ${Math.round(r * 0.15)}px ${FONT}`;
  g.fillText(label, cx, cy + r * 0.42);
  g.font = `${Math.round(r * 0.13)}px ${FONT}`;
  g.fillText(unit, cx, cy + r * 0.6);
  g.restore();
}

function attitudeDial(g, cx, cy, r, pitch, bank) {
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-bank);
  const off = pitch * (180 / Math.PI) * (r / 40);
  g.fillStyle = '#2f8fd8';
  g.fillRect(-r * 2, -r * 2 + off, r * 4, r * 2);
  g.fillStyle = '#8a5a2c';
  g.fillRect(-r * 2, off, r * 4, r * 2);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-r, off);
  g.lineTo(r, off);
  for (let p = -20; p <= 20; p += 10) {
    if (!p) continue;
    const y = off - p * (r / 40);
    g.moveTo(-r * 0.25, y);
    g.lineTo(r * 0.25, y);
  }
  g.stroke();
  g.restore();
  g.save();
  g.strokeStyle = '#8a959e';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  glow(g, AMBER, 8);
  g.strokeStyle = AMBER;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx - r * 0.6, cy);
  g.lineTo(cx - r * 0.2, cy);
  g.lineTo(cx, cy + r * 0.12);
  g.lineTo(cx + r * 0.2, cy);
  g.lineTo(cx + r * 0.6, cy);
  g.stroke();
  g.fillStyle = AMBER;
  g.beginPath();
  g.moveTo(cx, cy - r * 0.92);
  g.lineTo(cx - 7, cy - r * 0.78);
  g.lineTo(cx + 7, cy - r * 0.78);
  g.fill();
  g.restore();
}

function compassDial(g, cx, cy, r, heading) {
  g.save();
  const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#1c2a34');
  grad.addColorStop(1, '#070c10');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#8a959e';
  g.lineWidth = 3;
  g.stroke();
  g.translate(cx, cy);
  g.rotate((-heading * Math.PI) / 180);
  glow(g, AMBER, 6);
  g.strokeStyle = AMBER;
  g.fillStyle = AMBER;
  g.lineWidth = 2;
  g.textAlign = 'center';
  g.font = `bold ${Math.round(r * 0.22)}px ${MONO}`;
  for (let d = 0; d < 360; d += 10) {
    const a = (d * Math.PI) / 180 - Math.PI / 2;
    const major = d % 30 === 0;
    g.beginPath();
    g.moveTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    g.lineTo(Math.cos(a) * r * (major ? 0.72 : 0.8), Math.sin(a) * r * (major ? 0.72 : 0.8));
    g.stroke();
    if (d % 90 === 0) {
      g.save();
      g.translate(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
      g.rotate((d * Math.PI) / 180);
      g.fillText('NESW'[d / 90], 0, r * 0.08);
      g.restore();
    }
  }
  g.restore();
  g.save();
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(cx, cy - r * 0.3);
  g.lineTo(cx - r * 0.18, cy + r * 0.25);
  g.lineTo(cx, cy + r * 0.12);
  g.lineTo(cx + r * 0.18, cy + r * 0.25);
  g.closePath();
  g.fill();
  g.fillStyle = '#b7c3cc';
  g.font = `bold ${Math.round(r * 0.15)}px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('HDG', cx, cy + r * 0.55);
  g.restore();
}

function minimap(g, x, y, size, chart, flight, heading, rings, next) {
  g.save();
  g.beginPath();
  g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  g.clip();
  const viewMetres = 9000;
  const scale = size / viewMetres;
  const chartScale = chart.width / WORLD_SIZE;
  const cx = x + size / 2;
  const cy = y + size / 2;
  g.fillStyle = '#123c57';
  g.fillRect(x, y, size, size);
  g.translate(cx, cy);
  g.rotate((-heading * Math.PI) / 180);
  const px = flight.position.x;
  const pz = flight.position.z;
  g.globalAlpha = 0.95;
  g.drawImage(
    chart,
    (px - viewMetres / 2 + WORLD_SIZE / 2) * chartScale,
    (pz - viewMetres / 2 + WORLD_SIZE / 2) * chartScale,
    viewMetres * chartScale,
    viewMetres * chartScale,
    -size / 2,
    -size / 2,
    size,
    size,
  );
  g.globalAlpha = 1;
  // Runway.
  g.fillStyle = '#f5f5f5';
  g.fillRect((RUNWAY.x - px) * scale - 2, (RUNWAY.z - RUNWAY.length / 2 - pz) * scale, 4, RUNWAY.length * scale);
  // Course line and gates.
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.setLineDash([4, 4]);
  g.lineWidth = 1.5;
  g.beginPath();
  rings.forEach((r, i) => {
    const rx = (r.mesh.position.x - px) * scale;
    const rz = (r.mesh.position.z - pz) * scale;
    if (i === 0) g.moveTo(rx, rz);
    else g.lineTo(rx, rz);
  });
  g.stroke();
  g.setLineDash([]);
  rings.forEach((r, i) => {
    const rx = (r.mesh.position.x - px) * scale;
    const rz = (r.mesh.position.z - pz) * scale;
    g.fillStyle = r.passed ? '#4cff8f' : i === next ? CYAN : AMBER;
    g.beginPath();
    g.arc(rx, rz, i === next ? 6 : 4, 0, Math.PI * 2);
    g.fill();
  });
  g.restore();
  g.save();
  g.strokeStyle = 'rgba(140,220,255,0.7)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, size / 2, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffffff';
  glow(g, '#ffffff', 6);
  g.beginPath();
  g.moveTo(cx, cy - 10);
  g.lineTo(cx - 7, cy + 8);
  g.lineTo(cx, cy + 4);
  g.lineTo(cx + 7, cy + 8);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = `bold 13px ${FONT}`;
  g.textAlign = 'center';
  const nx = cx + Math.sin((-heading * Math.PI) / 180) * (size / 2 - 12);
  const ny = cy - Math.cos((-heading * Math.PI) / 180) * (size / 2 - 12);
  g.fillText('N', nx, ny + 5);
  g.restore();
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

// The arrow on screen pointing at the next gate, and its distance.
function targetMarker(g, w, h, target) {
  if (!target) return;
  g.save();
  const { x, y, onScreen, distance, label } = target;
  glow(g, CYAN, 10);
  g.strokeStyle = CYAN;
  g.fillStyle = CYAN;
  g.lineWidth = 2.5;
  if (onScreen) {
    g.beginPath();
    g.moveTo(x, y - 26);
    g.lineTo(x + 26, y);
    g.lineTo(x, y + 26);
    g.lineTo(x - 26, y);
    g.closePath();
    g.stroke();
    g.font = `bold 14px ${MONO}`;
    g.textAlign = 'center';
    g.fillText(`${label} ${distance < 1000 ? Math.round(distance) + ' m' : (distance / 1000).toFixed(1) + ' km'}`, x, y + 46);
  } else {
    const cx = w / 2;
    const cy = h / 2;
    const a = Math.atan2(y - cy, x - cx);
    const ex = cx + Math.cos(a) * Math.min(w, h) * 0.36;
    const ey = cy + Math.sin(a) * Math.min(w, h) * 0.36;
    g.translate(ex, ey);
    g.rotate(a);
    g.beginPath();
    g.moveTo(22, 0);
    g.lineTo(-10, -14);
    g.lineTo(-4, 0);
    g.lineTo(-10, 14);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function drawHud(g, w, h, s) {
  g.clearRect(0, 0, w, h);
  const { flight, att, cockpit } = s;
  const cx = w / 2;
  const cy = h * 0.44;
  targetMarker(g, w, h, s.target);

  if (!cockpit) {
    pitchLadder(g, cx, cy, att.pitch, att.bank, 6);
    verticalTape(g, cx - 330, cy, flight.speed * 1.944, 50, 'IAS', 'KT', -1);
    verticalTape(g, cx + 244, cy, flight.position.y * 3.281, 500, 'ALT', 'FT', 1);
  }
  headingTape(g, cx, 14, att.heading, s.bugHeading);

  // Mission panel.
  const mx = cockpit ? 70 : 16;
  panel(g, mx, 14, 238, 118);
  g.save();
  g.fillStyle = '#ffffff';
  g.font = `bold 13px ${FONT}`;
  g.fillText('KESTREL ISLES AIR RALLY', mx + 14, 36);
  g.font = `bold 26px ${MONO}`;
  g.fillStyle = CYAN;
  glow(g, CYAN, 6);
  g.fillText(`GATE ${Math.min(s.next + 1, s.total)}/${s.total}`, mx + 14, 70);
  g.shadowBlur = 0;
  g.fillStyle = '#e8f4ff';
  g.font = `bold 18px ${MONO}`;
  g.fillText(`TIME ${formatTime(s.time)}`, mx + 14, 98);
  g.fillText(`SCORE ${String(s.score).padStart(5, '0')}`, mx + 14, 121);
  g.restore();

  minimap(g, w - 196 - (cockpit ? 54 : 0), 14, 180, s.chart, flight, att.heading, s.rings, s.next);

  // Instrument cluster along the bottom, lit amber.
  const r = Math.min(64, h * 0.09);
  const by = h - r - 18;
  const panelW = r * 2 * 4 + 5 * 22 + 160;
  const px = cx - panelW / 2;
  g.save();
  g.beginPath();
  g.roundRect(px, by - r - 14, panelW, r * 2 + 28, 18);
  const pg = g.createLinearGradient(0, by - r - 14, 0, by + r + 14);
  pg.addColorStop(0, 'rgba(46,52,58,0.92)');
  pg.addColorStop(1, 'rgba(20,23,27,0.95)');
  g.fillStyle = pg;
  g.fill();
  g.strokeStyle = 'rgba(160,170,180,0.6)';
  g.lineWidth = 2;
  g.stroke();
  g.restore();
  let x = px + 22 + r;
  dial(g, x, by, r, flight.speed * 1.944, 0, 240, 'AIRSPEED', 'KNOTS', 12);
  x += r * 2 + 22;
  attitudeDial(g, x, by, r, att.pitch, att.bank);
  x += r * 2 + 22;
  dial(g, x, by, r, flight.position.y * 3.281, 0, 5000, 'ALTITUDE', 'FEET', 10);
  x += r * 2 + 22;
  compassDial(g, x, by, r, att.heading);
  x += r + 22;
  // Throttle, vertical speed and annunciators.
  g.save();
  g.fillStyle = '#0a1014';
  g.fillRect(x, by - r, 26, r * 2);
  const th = flight.throttle;
  const tg = g.createLinearGradient(0, by + r, 0, by - r);
  tg.addColorStop(0, '#3cff9a');
  tg.addColorStop(1, '#ffcf4a');
  g.fillStyle = tg;
  glow(g, '#3cff9a', 8);
  g.fillRect(x + 3, by + r - th * (r * 2 - 6) - 3, 20, th * (r * 2 - 6));
  g.shadowBlur = 0;
  g.fillStyle = '#b7c3cc';
  g.font = `bold 11px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('THR', x + 13, by + r + 12);
  g.fillText(`${Math.round(th * 100)}%`, x + 13, by - r - 4);
  const lx = x + 40;
  const lamps = [
    ['GEAR', flight.onGround || flight.position.y - s.ground < 120, '#3cff9a'],
    ['STALL', flight.stalled, '#ff4040'],
    ['BRAKE', flight.brakes && flight.onGround, '#ffc861'],
    ['PULL UP', s.terrainWarning, '#ff4040'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const ly = by - r + i * (r * 0.5);
    g.fillStyle = on ? colour : '#1b2329';
    if (on) glow(g, colour, 10);
    g.fillRect(lx, ly, 84, r * 0.4);
    g.shadowBlur = 0;
    g.fillStyle = on ? '#081014' : '#56636c';
    g.font = `bold 12px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(label, lx + 42, ly + r * 0.27);
  });
  g.fillStyle = '#b7c3cc';
  g.textAlign = 'left';
  g.font = `bold 12px ${MONO}`;
  g.fillText(`VS ${flight.verticalSpeed >= 0 ? '+' : ''}${Math.round(flight.verticalSpeed * 196.85)} FPM`, lx, by + r + 12);
  g.restore();

  if (s.message) {
    g.save();
    g.font = `bold 28px ${FONT}`;
    g.textAlign = 'center';
    glow(g, '#000000', 12);
    g.fillStyle = s.messageColour ?? '#ffffff';
    g.fillText(s.message, cx, h * 0.22);
    g.restore();
  }
}
