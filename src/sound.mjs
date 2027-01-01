// One soft transition effect per scene cut, levelled against the -18 LUFS orchestra tracks.
const SR = 48000, TAU = Math.PI * 2, GAIN = 1.42; // +3 dB over the old -21 LUFS synth bed
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

/** Interleaved stereo float32 at 48 kHz. Same input, same samples. */
export function soundtrack(seconds, cuts, { cut = 'paper', bus } = {}) {
  const n = bus ? bus.length >> 1 : Math.round(seconds * SR), out = bus || new Float32Array(n * 2), rand = rng(7);
  const put = (at, dur, gain, pan, fn) => { const i0 = Math.round(at * SR), len = Math.round(dur * SR), g = gain * GAIN, l = g * (1 - Math.max(0, pan)), r = g * (1 + Math.min(0, pan)); for (let i = 0; i < len; i++) { const k = i0 + i; if (k < 0) continue; if (k >= n) break; const v = fn(i / SR, dur); out[k * 2] += v * l; out[k * 2 + 1] += v * r } };
  const noise = (decay, soft) => { let y = 0; return t => { const x = rand() * 2 - 1; y += (x - y) * soft; return (soft < .5 ? y * 2.4 : x - y) * Math.exp(-t * decay) * Math.min(1, t * 400) } };
  const FX = {
    paper: at => { put(at, .16, .16, -.1, noise(26, .7)); put(at + .09, .1, .1, .1, noise(48, .8)) },
    print: at => { put(at, .2, .26, 0, t => Math.sin(TAU * 78 * t) * Math.exp(-t * 26)); put(at + .015, .1, .1, 0, noise(55, .6)) },
    stamp: at => { put(at, .3, .38, 0, t => Math.sin(TAU * (58 + 40 * Math.exp(-t * 40)) * t) * Math.exp(-t * 18)); put(at, .05, .14, 0, noise(90, .5)) },
    whoosh: at => { let y = 0; put(at - .12, .36, .3, 0, (t, d) => { const s = Math.sin(Math.PI * t / d); y += ((rand() * 2 - 1) - y) * (.05 + .25 * s); return y * s * s }) },
  };
  if (cut !== 'none') for (const c of cuts) FX[cut]?.(c);
  if (!bus) { const fade = Math.min(n, SR); for (let i = 0; i < fade; i++) { const g = i / fade, k = n - 1 - i; out[k * 2] *= g; out[k * 2 + 1] *= g } }
  return bus ? out : Buffer.from(out.buffer);
}
