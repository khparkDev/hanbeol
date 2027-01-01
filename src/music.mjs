// Arranges orchestral sections (beat pickup on the first, whole bars after) so the final chord resolves right before the end.
import fs from 'node:fs'; import path from 'node:path';
import { input } from './script.mjs'; import { run } from './stage.mjs'; import { MUSIC, SONGS, songs, pickSong } from './pick.mjs';
export { SONGS, songs, pickSong };
const SR = 48000;
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

function pickBodies(bodies, rem, seed) {
  const prefer = bodies.length > 1 ? bodies.slice(0, -1) : bodies, rand = rng(seed), out = [];
  let round = 0, bag = [], lastId = '', left = rem;
  const next = () => {
    if (!bag.length) {
      bag = [...bodies];
      if (round++ > 0) { // first round stays in composition order; shuffle from the second round on
        for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
        if (bag.length > 1 && bag[0].id === lastId) { const j = 1 + Math.floor(rand() * (bag.length - 1)); [bag[0], bag[j]] = [bag[j], bag[0]] }
      }
    }
    return bag.shift();
  };
  while (left > 0) {
    let b = next();
    if (b.id === lastId && bodies.length > 1) b = bag.shift() || bodies.find(x => x.id !== lastId);
    if (left <= b.bars) {
      if (bodies.length >= 4 && b.id === bodies.at(-1).id) {
        const cand = prefer.filter(x => x.id !== lastId);
        b = cand.find(x => x.bars === left) || cand.find(x => x.bars >= left) || b;
      }
      out.push({ id: b.id, bars: left }); break;
    }
    out.push({ id: b.id, bars: b.bars }); left -= b.bars; lastId = b.id;
  }
  return out;
}

export function plan(track, seconds) {
  const B = track.barSeconds, P = track.beatsPerBar || 4, beat = B / P;
  const intro = track.sections.find(s => s.role === 'intro'), end = track.sections.find(s => s.role === 'end'), bodies = track.sections.filter(s => s.role === 'body');
  const I = intro ? intro.bars : 0, E = end.bars, seed = Math.round(B * 1e6) ^ (P * 0x9E3779B1);
  let Q = Math.floor((seconds - 1) / beat);
  if (seconds - ((Q + 1) / P) * B >= 1) Q++;
  if (seconds - (Q / P) * B < 1) Q--;
  if (Q < P) {
    if (Q >= 1) return [{ id: end.id, at: 0, fromBar: Math.max(0, E - 1), bars: Math.min(E, Q / P) }];
    let bars = Math.max(.25, seconds - 1) / B;
    if (seconds - bars * B < 1 && seconds > 1.25) bars *= 1 - Number.EPSILON;
    return [{ id: end.id, at: 0, fromBar: Math.max(0, E - 1), bars: Math.min(E, bars) }];
  }
  if (Q <= E * P) return [{ id: end.id, at: 0, fromBar: (E * P - Q) / P, bars: Q / P }];
  if (!bodies.length) return [{ id: end.id, at: 0, fromBar: 0, bars: E }];
  if (intro && Q - E * P <= I * P) {
    const ib = Q - E * P;
    return [{ id: intro.id, at: 0, fromBar: (I * P - ib) / P, bars: ib / P }, { id: end.id, at: (ib / P) * B, fromBar: 0, bars: E }];
  }
  const b0Cap = Math.min(4, bodies[0].bars);
  if (!intro && Q <= (E + b0Cap) * P) {
    const bb = Math.max(2 * P, Q - E * P), endBar = Math.max(b0Cap, Math.ceil(bb / P));
    return [{ id: bodies[0].id, at: 0, fromBar: (endBar * P - bb) / P, bars: bb / P }, { id: end.id, at: (bb / P) * B, fromBar: 0, bars: E }];
  }
  const r = Q % P, out = []; let firstBars = 0, wholeAfter = 0;
  const push = (id, fromBar, bars) => {
    if (!out.length) { out.push({ id, at: 0, fromBar, bars }); firstBars = bars }
    else { out.push({ id, at: (firstBars + wholeAfter) * B, fromBar, bars }); wholeAfter += bars }
  };
  let ib = intro ? I * P - ((P - r) % P) : 0;
  let rem = intro ? (Q - ib - E * P) / P : (Q + ((P - r) % P) - E * P) / P;
  let seq = pickBodies(bodies, rem, seed);
  if (intro && ib > P && seq.at(-1).bars % 2 !== 0) { ib -= P; rem += 1; seq = pickBodies(bodies, rem, seed) }
  if (intro && ib - 2 * P >= (I * P) / 2 && seq.at(-1).bars === 2) { ib -= 2 * P; rem += 2; seq = pickBodies(bodies, rem, seed) }
  if (seq.at(-1).bars < 2 && seq.length > 1) { const d = seq.at(-2).bars >= 4 ? 2 : 1; seq.at(-2).bars -= d; seq.at(-1).bars += d }
  if (intro) push(intro.id, (I * P - ib) / P, ib / P);
  seq.forEach((b, i) => !intro && i === 0 && r ? push(b.id, (P - r) / P, b.bars - (P - r) / P) : push(b.id, 0, b.bars));
  push(end.id, 0, E);
  return out;
}

let cached = { name: '', pcm: new Map }; // keep at most one song's section promises in memory
export async function music(name, seconds) {
  if (!SONGS.includes(name)) throw Error(`no song "${name}". There are: ${SONGS.join(', ')}`);
  const dir = path.join(MUSIC, name), track = JSON.parse(fs.readFileSync(path.join(dir, 'track.json'), 'utf8')), byId = Object.fromEntries(track.sections.map(s => [s.id, s]));
  const items = plan(track, seconds);
  if (cached.name !== name) cached = { name, pcm: new Map };
  const map = cached.pcm;
  for (const { id } of items) if (!map.has(id)) map.set(id, run('ffmpeg', ['-v', 'error', ...input(path.join(dir, byId[id].file)), '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-'])
    .then(buf => buf.byteOffset % 4 ? new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) : new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2))
    .catch(e => { map.delete(id); throw e }));
  const decoded = Object.fromEntries(await Promise.all([...new Set(items.map(i => i.id))].map(async id => [id, await map.get(id)])));
  const frames = Math.round(seconds * SR), bus = new Float32Array(frames * 2), B = track.barSeconds, fadeOut = Math.round(.35 * SR);
  for (const { id, at, fromBar, bars } of items) {
    const sec = byId[id], src = decoded[id], srcFrames = src.length >> 1;
    const dst0 = Math.round(at * SR), s0 = Math.round(fromBar * B * SR), mLen = Math.round(bars * B * SR);
    const cutEnd = fromBar + bars < sec.bars - 1e-6, cutIn = fromBar > 0 ? Math.round(.015 * SR) : 0;
    const lim = Math.min(cutEnd ? Math.min(srcFrames - s0, mLen + fadeOut) : srcFrames - s0, frames - dst0);
    for (let i = 0; i < lim; i++) {
      let g = i < cutIn ? i / cutIn : 1;
      if (cutEnd && i >= mLen) g *= 1 - (i - mLen) / fadeOut;
      const d = (dst0 + i) * 2, s = (s0 + i) * 2;
      bus[d] += src[s] * g; bus[d + 1] += src[s + 1] * g;
    }
  }
  const zero = Math.min(frames, Math.round(.05 * SR)), ramp = Math.min(frames - zero, Math.round(.25 * SR));
  for (let i = 0; i < ramp; i++) { const g = 1 - (i + 1) / ramp, k = (frames - zero - ramp + i) * 2; bus[k] *= g; bus[k + 1] *= g }
  for (let k = (frames - zero) * 2; k < bus.length; k++) bus[k] = 0;
  return bus;
}
