// Built-in soundtrack: a small synth band and one soft effect per cut. Used when the script names no music file.
const SR = 48000, TAU = Math.PI * 2;
const CHORDS = {
  bright: [[130.81, [329.63, 392, 493.88]], [110, [329.63, 392, 523.25]], [146.83, [349.23, 440, 523.25]], [98, [349.23, 440, 493.88]]],
  calm: [[87.31, [329.63, 440, 523.25]], [98, [349.23, 392, 493.88]], [82.41, [293.66, 392, 493.88]], [110, [329.63, 392, 523.25]]],
  drive: [[110, [329.63, 392, 523.25]], [87.31, [329.63, 440, 523.25]], [130.81, [329.63, 392, 493.88]], [98, [293.66, 392, 493.88]]],
};
export const MOODS = Object.keys(CHORDS);
const TUNE = {
  bright: [659.25, 0, 587.33, 523.25, 0, 493.88, 523.25, 0, 698.46, 0, 659.25, 587.33, 0, 523.25, 493.88, 0],
  calm: [523.25, 0, 0, 659.25, 0, 587.33, 0, 493.88, 392, 0, 493.88, 0, 523.25, 0, 0, 0],
  drive: [783.99, 0, 659.25, 0, 0, 587.33, 659.25, 0, 523.25, 0, 0, 587.33, 493.88, 0, 0, 0],
};
const BPM = { bright: 96, calm: 78, drive: 116 };
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

/** Interleaved stereo float32 at 48 kHz. Same input, same samples. */
export function soundtrack(seconds, cuts, { mood = 'bright', cut = 'paper', music = true } = {}) {
  if (!CHORDS[mood]) throw Error(`music mood must be one of ${Object.keys(CHORDS).join(', ')}`);
  const n = Math.round(seconds * SR), bus = new Float32Array(n * 2), rand = rng(7);
  const put = (at, dur, gain, pan, fn) => { const i0 = Math.round(at * SR), len = Math.round(dur * SR), l = gain * (1 - Math.max(0, pan)), r = gain * (1 + Math.min(0, pan)); for (let i = 0; i < len; i++) { const k = i0 + i; if (k < 0) continue; if (k >= n) break; const v = fn(i / SR, dur); bus[k * 2] += v * l; bus[k * 2 + 1] += v * r } };
  const key = f => (t, d) => (Math.sin(TAU * f * t + 1.1 * Math.exp(-t * 5) * Math.sin(TAU * f * 2 * t)) + .18 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 9)) * Math.exp(-t * 2.4) * Math.min(1, t * 250) * Math.min(1, (d - t) * 12);
  const bass = f => (t, d) => (Math.sin(TAU * f * t) + .35 * Math.sin(2 * TAU * f * t)) * Math.exp(-t * 2.2) * Math.min(1, t * 90) * Math.min(1, (d - t) * 25);
  const noise = (decay, soft) => { let y = 0; return t => { const x = rand() * 2 - 1; y += (x - y) * soft; return (soft < .5 ? y * 2.4 : x - y) * Math.exp(-t * decay) * Math.min(1, t * 400) } };
  const FX = {
    paper: at => { put(at, .16, .16, -.1, noise(26, .7)); put(at + .09, .1, .1, .1, noise(48, .8)) },
    print: at => { put(at, .2, .26, 0, t => Math.sin(TAU * 78 * t) * Math.exp(-t * 26)); put(at + .015, .1, .1, 0, noise(55, .6)) },
    stamp: at => { put(at, .3, .38, 0, t => Math.sin(TAU * (58 + 40 * Math.exp(-t * 40)) * t) * Math.exp(-t * 18)); put(at, .05, .14, 0, noise(90, .5)) },
    whoosh: at => { let y = 0; put(at - .12, .36, .3, 0, (t, d) => { const s = Math.sin(Math.PI * t / d); y += ((rand() * 2 - 1) - y) * (.05 + .25 * s); return y * s * s }) },
  };
  if (music) {
    const beat = 60 / BPM[mood], stop = seconds - 1.6;
    for (let k = 0; k * beat < stop; k++) {
      const at = k * beat, bar = k >> 2, [root, notes] = CHORDS[mood][bar % 4], thin = bar % 16 >= 12;
      if (k % 2 === 0) put(at, beat * 1.6, .2, 0, bass(root * (k % 4 ? 1.5 : 1)));
      for (const off of k % 4 === 0 ? [0, 1.5] : k % 4 === 2 && !thin ? [.5] : []) notes.forEach((f, q) => put(at + off * beat, beat * 1.4, .05, .25 * (q - 1), key(f)));
      if (mood !== 'calm' && !thin) { put(at + beat / 2, .09, .045, .2, noise(38, .8)); if (k % 2) put(at, .14, .06, -.15, noise(26, .8)) }
      const f = TUNE[mood][k % 16]; if (f && bar % 8 > 1 && !thin) put(at, beat * 1.8, .085, .1, key(f));
    }
  }
  if (cut !== 'none') for (const c of cuts) FX[cut]?.(c);
  const fade = Math.min(n, SR); for (let i = 0; i < fade; i++) { const g = i / fade, k = n - 1 - i; bus[k * 2] *= g; bus[k * 2 + 1] *= g }
  return Buffer.from(bus.buffer);
}
