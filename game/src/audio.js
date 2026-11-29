// Tumbleyard audio — WebAudio synthesis only. No audio files.
// Thuds, clicks, boings and explosions are all built from oscillators
// and filtered noise, so the game loads with zero network requests.

let ctx = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

/** Unlock on the first user gesture (browsers block audio before that). */
export function unlockAudio() {
  const c = audio();
  if (c && c.state === 'suspended') c.resume();
}

function tone(freq, dur, type, vol, slideTo = null) {
  if (muted) return;
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur, vol, filterFreq) {
  if (muted) return;
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(c.destination);
  src.start(t);
}

export function playThud(power) {
  tone(90 + power * 40, 0.12, 'sine', 0.25 * power, 45);
  noise(0.08, 0.12 * power, 500);
}

export function playClick() {
  tone(660, 0.06, 'square', 0.08, 440);
}

export function playBoing() {
  tone(180, 0.28, 'sine', 0.2, 520);
}

export function playExplosion() {
  noise(0.6, 0.5, 900);
  tone(70, 0.5, 'sine', 0.4, 28);
}

export function playWin() {
  [523, 659, 784, 1047].forEach((f, i) => {
    setTimeout(() => tone(f, 0.22, 'triangle', 0.18), i * 110);
  });
}

export function playPop() {
  tone(300, 0.08, 'sine', 0.15, 900);
}
