// Procedural sound: engine drone, wind, gate chimes, touchdown and crash, all synthesised with Web Audio.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineGain = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineFilter = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.5;
    }
    return buf;
  }

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 600;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 4;
    lfo.connect(lfoGain);
    lfoGain.connect(engineOsc.frequency);
    engineOsc.connect(engineFilter);
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    engineOsc2.connect(g2);
    g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();
    lfo.start();

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(3);
    wind.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();
  }

  function update(throttle, speed, active) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = 38 + throttle * 52 + speed * 0.15;
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.15);
    engineOsc2.frequency.setTargetAtTime(rpm * 2.01, t, 0.15);
    engineFilter.frequency.setTargetAtTime(300 + throttle * 1400, t, 0.2);
    engineGain.gain.setTargetAtTime(active ? 0.1 + throttle * 0.22 : 0, t, 0.25);
    windGain.gain.setTargetAtTime(active ? Math.min(speed / 120, 1) * 0.18 : 0, t, 0.3);
    windFilter.frequency.setTargetAtTime(400 + speed * 9, t, 0.3);
  }

  function tone(freq, when, dur, type = 'sine', vol = 0.25) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o.connect(g);
    g.connect(master);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  function chime(index) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = 523.25 * Math.pow(2, (index % 5) / 12);
    tone(base, t, 0.35, 'triangle', 0.22);
    tone(base * 1.25, t + 0.08, 0.35, 'triangle', 0.2);
    tone(base * 1.5, t + 0.16, 0.55, 'triangle', 0.2);
  }

  function fanfare() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.13, 0.5, 'square', 0.08));
  }

  function warning() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(880, t, 0.12, 'square', 0.07);
    tone(880, t + 0.18, 0.12, 'square', 0.07);
  }

  function thump() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(90, t, 0.25, 'sine', 0.4);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(g);
    g.connect(master);
    src.start(t);
  }

  function crash() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(1.6);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
    tone(60, t, 0.8, 'sine', 0.5);
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  return { start, update, chime, fanfare, warning, thump, crash, toggleMute };
}
