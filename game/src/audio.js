// SENJA DUEL — synthesized sound effects (WebAudio, no audio files).
//
// Every sound is built from oscillators and filtered noise, so the game
// ships zero audio assets and makes zero network requests. init() must be
// called from a user gesture; if AudioContext is unavailable, every play()
// is a silent no-op and never throws.

/** All sound names the game can play. */
export const SOUND_NAMES = Object.freeze([
  'hit-light',
  'hit-heavy',
  'block',
  'whoosh',
  'jump',
  'ko',
  'super',
  'select',
  'round',
  'win',
  'counter',
]);

/** Fresh audio state (context created lazily on init). */
export function createAudio() {
  return {
    ctx: null,
    master: null,
    enabled: true,
    muted: false,
    _noiseBuffer: null,
  };
}

/** Create the AudioContext + master gain. Call from a user gesture. */
export function initAudio(audio) {
  if (audio.ctx) return true;
  try {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return false;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
    // 1-second white-noise buffer, reused by every noise-based sound.
    const len = audio.ctx.sampleRate;
    audio._noiseBuffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = audio._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return true;
  } catch (err) {
    audio.ctx = null;
    return false;
  }
}

/** Resume a suspended context (browsers start it suspended). */
export function resumeAudio(audio) {
  if (audio.ctx && audio.ctx.state === 'suspended') {
    audio.ctx.resume().catch(() => {});
  }
}

/** Mute / unmute. */
export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}

/** One oscillator blip: frequency glide over `dur` seconds. */
function blip(audio, { type = 'square', from = 200, to = 100, dur = 0.08, vol = 0.4, delay = 0 }) {
  if (!audio.ctx || !audio.master) return;
  const t0 = audio.ctx.currentTime + delay;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Filtered noise burst (whoosh / thud body). */
function noise(audio, { dur = 0.12, vol = 0.3, freq = 1200, q = 1, delay = 0, type = 'bandpass' }) {
  if (!audio.ctx || !audio.master || !audio._noiseBuffer) return;
  const t0 = audio.ctx.currentTime + delay;
  const src = audio.ctx.createBufferSource();
  src.buffer = audio._noiseBuffer;
  src.loop = true;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/** Play a named sound. Silent no-op when audio is not initialised. */
export function playSound(audio, name) {
  if (!audio || !audio.enabled || audio.muted || !audio.ctx) return;
  switch (name) {
    case 'hit-light':
      blip(audio, { type: 'square', from: 190, to: 120, dur: 0.07, vol: 0.35 });
      noise(audio, { dur: 0.06, vol: 0.2, freq: 2400 });
      break;
    case 'hit-heavy':
      blip(audio, { type: 'sine', from: 130, to: 55, dur: 0.16, vol: 0.6 });
      noise(audio, { dur: 0.12, vol: 0.35, freq: 700 });
      break;
    case 'block':
      blip(audio, { type: 'triangle', from: 900, to: 700, dur: 0.05, vol: 0.25 });
      noise(audio, { dur: 0.04, vol: 0.15, freq: 4000, type: 'highpass' });
      break;
    case 'whoosh':
      noise(audio, { dur: 0.18, vol: 0.22, freq: 900, q: 2 });
      break;
    case 'jump':
      blip(audio, { type: 'sine', from: 220, to: 420, dur: 0.12, vol: 0.2 });
      break;
    case 'ko':
      blip(audio, { type: 'sine', from: 200, to: 38, dur: 0.6, vol: 0.7 });
      noise(audio, { dur: 0.5, vol: 0.5, freq: 300, type: 'lowpass' });
      break;
    case 'super':
      [523, 659, 784, 1046].forEach((f, i) => {
        blip(audio, { type: 'sawtooth', from: f, to: f, dur: 0.14, vol: 0.16, delay: i * 0.07 });
      });
      noise(audio, { dur: 0.4, vol: 0.2, freq: 3000, type: 'highpass' });
      break;
    case 'select':
      blip(audio, { type: 'square', from: 660, to: 660, dur: 0.05, vol: 0.2 });
      break;
    case 'round':
      // Gong: detuned sines with a long decay.
      blip(audio, { type: 'sine', from: 220, to: 216, dur: 0.9, vol: 0.4 });
      blip(audio, { type: 'sine', from: 331, to: 327, dur: 0.9, vol: 0.25 });
      blip(audio, { type: 'sine', from: 440, to: 436, dur: 0.7, vol: 0.15 });
      break;
    case 'win':
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        blip(audio, { type: 'triangle', from: f, to: f, dur: 0.16, vol: 0.22, delay: i * 0.09 });
      });
      break;
    case 'counter':
      blip(audio, { type: 'sine', from: 1200, to: 900, dur: 0.12, vol: 0.3 });
      blip(audio, { type: 'sine', from: 1800, to: 1500, dur: 0.1, vol: 0.18, delay: 0.05 });
      break;
    default:
      break;
  }
}
