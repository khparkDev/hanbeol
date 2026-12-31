// Script file -> validated, timed scene list per format.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process';

export const FORMATS = { wide: { width: 1920, height: 1080 }, tall: { width: 1080, height: 1920 } };
export const FPS = 30;
export const LEAD = .25, TAIL = .45; // quiet before and after a recorded voice
const CLIP = /\.(mp4|mov|webm|mkv)$/i, STILL = /\.(jpe?g|png|webp|gif|svg|avif)$/i;
const TYPES = {
  hook: ['lines'], say: ['lines'], quote: ['text'], compare: ['items'], steps: ['items'], doc: ['rows'], numbers: ['items'], outro: ['lines'],
};
export class ScriptError extends Error { constructor(list) { super('Script has problems:\n' + list.map(s => '  - ' + s).join('\n')); this.list = list } }

/** Seconds a viewer needs. Hangul syllables carry more than latin letters. */
export function readingTime(scene, format) {
  const words = [scene.text, ...(scene.lines || []), ...(scene.items || []).flatMap(i => [i.name, i.desc, i.label, i.value && String(i.value)]), ...(scene.rows || []).map(r => typeof r === 'string' ? r : r.t)].filter(Boolean).join(' ');
  const cjk = (words.match(/[\u3131-\uD79D\u3040-\u30ff\u4e00-\u9fff]/g) || []).length, latin = (words.match(/[A-Za-z0-9]/g) || []).length;
  const [base, per, floor] = format === 'tall' ? [1.3, .085, 2.4] : [1.6, .095, 2.8];
  const extra = { compare: 1.4, steps: 1.2, numbers: 1.0, doc: .6, outro: .8 }[scene.type] || 0;
  return Math.round(Math.max(floor, Math.min(12, base + per * cjk + per * .45 * latin + extra)) * 10) / 10;
}

function seconds(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  if (r.error) throw Error('ffprobe is not installed or not on PATH');
  try { const j = JSON.parse(r.stdout); return j.streams?.length && +j.format.duration || 0 } catch { return 0 }
}

export function load(file) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) } catch (e) { throw new ScriptError([`${path.basename(file)}: ${e.message}`]) }
  const dir = path.dirname(path.resolve(file)), bad = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ScriptError(['the file must hold one JSON object']);
  if (typeof raw.title !== 'string' || !raw.title.trim()) bad.push('title: missing');
  if (!Array.isArray(raw.scenes) || !raw.scenes.length) throw new ScriptError([...bad, 'scenes: missing']);
  const ids = new Set;
  const scenes = raw.scenes.map((s, n) => {
    const at = `scene ${n + 1}${s?.id ? ` (${s.id})` : ''}`;
    if (!s || !TYPES[s.type]) { bad.push(`${at}: type must be one of ${Object.keys(TYPES).join(', ')}`); return s }
    for (const k of TYPES[s.type]) if (!s[k] || (Array.isArray(s[k]) && !s[k].length)) bad.push(`${at}: needs "${k}"`);
    for (const k of ['lines', 'items', 'rows', 'images']) if (s[k] !== undefined && !Array.isArray(s[k])) bad.push(`${at}: "${k}" must be a list`);
    if (s.lines?.length > 3) bad.push(`${at}: at most 3 lines on screen, split the scene`);
    if (s.items?.length > 5) bad.push(`${at}: at most 5 items`);
    if (s.dur !== undefined && !(s.dur >= 1 && s.dur <= 60)) bad.push(`${at}: dur must be 1-60 seconds`);
    for (const f of [].concat(s.in || [])) if (!FORMATS[f]) bad.push(`${at}: "in" knows only wide and tall`);
    if (s.type === 'numbers') for (const i of s.items || []) if (typeof i.value !== 'number') bad.push(`${at}: item value must be a number`);
    const id = s.id || `s${n + 1}`; if (ids.has(id)) bad.push(`${at}: id is used twice`); ids.add(id);
    const media = (m, where) => {
      const o = typeof m === 'string' ? { src: m } : { ...m };
      if (typeof o.src !== 'string' || !(CLIP.test(o.src) || STILL.test(o.src))) { bad.push(`${at}: ${where} is not an image or a video file`); return o }
      o.file = path.resolve(dir, o.src); if (!fs.existsSync(o.file)) bad.push(`${at}: file not found: ${o.src}`);
      o.clip = CLIP.test(o.src); return o;
    };
    let voice;
    if (s.voice !== undefined) {
      const f = typeof s.voice === 'string' && path.resolve(dir, s.voice);
      if (!f) bad.push(`${at}: voice must be a sound file name`); else if (!fs.existsSync(f)) bad.push(`${at}: file not found: ${s.voice}`);
      else { voice = { file: f, dur: seconds(f) }; if (!voice.dur) bad.push(`${at}: no sound in ${s.voice}`); else if (s.dur < LEAD + voice.dur) bad.push(`${at}: the voice runs ${voice.dur.toFixed(1)}s, longer than dur ${s.dur}`) }
    }
    return { ...s, id, voice, images: Array.isArray(s.images) ? s.images.map((m, i) => media(m, `images[${i}]`)) : undefined, items: Array.isArray(s.items) ? s.items.map((i, k) => i.image ? { ...i, image: media(i.image, `items[${k}].image`) } : i) : undefined };
  });
  const th = raw.thumbnail; let thumb;
  if (th !== undefined) {
    if (!th || typeof th !== 'object' || Array.isArray(th)) bad.push('thumbnail: must be an object');
    else if (th.lines !== undefined) {
      if (!Array.isArray(th.lines) || !th.lines.length || th.lines.length > 2) bad.push('thumbnail: lines must be 1 or 2 short lines');
      const im = th.image && (typeof th.image === 'string' ? { src: th.image } : { ...th.image });
      if (im) { im.file = path.resolve(dir, String(im.src)); im.clip = CLIP.test(im.src); if (!fs.existsSync(im.file)) bad.push(`thumbnail: file not found: ${im.src}`) }
      thumb = { id: 'thumbnail', type: 'hook', dur: 4, label: th.label, lines: th.lines, images: im ? [im] : undefined };
    }
  }
  if (bad.length) throw new ScriptError(bad);
  return { thumb, ...raw, dir, scenes };
}

/** What a template sees (window.VIDEO) plus the media table the server and the clip player use. */
export function compile(script, format) {
  const media = {}, clips = {}, voices = []; let t = 0;
  const scenes = script.scenes.filter(s => !s.in || [].concat(s.in).includes(format)).map(s => {
    const dur = s.dur || Math.round(Math.max(readingTime(s, format), s.voice ? LEAD + s.voice.dur + TAIL : 0) * FPS) / FPS, start = t; if (s.voice) voices.push({ ...s.voice, at: start + LEAD }); t = Math.round((t + dur) * 1000) / 1000;
    const use = (m, i) => {
      const key = crypto.createHash('sha1').update([m.file, m.start || 0, s.id, i].join('|')).digest('hex').slice(0, 10);
      if (m.clip) { const name = `clip-${key}.jpg`; clips[name] = { file: m.file, from: m.start || 0, speed: m.speed || 1, start, dur }; return m.focus ? { src: name, focus: m.focus } : name }
      const name = `img-${key}${path.extname(m.file).toLowerCase()}`; media[name] = m.file; return m.focus ? { src: name, focus: m.focus } : name;
    };
    const { in: _, chapter, voice, ...rest } = s;
    return { ...rest, dur, images: s.images?.map(use), items: s.items?.map((i, k) => i.image ? { ...i, image: use(i.image, 'i' + k) } : i), rows: s.rows?.map(r => typeof r === 'string' ? { t: r } : r) };
  });
  if (!scenes.length) throw new ScriptError([`no scene is left for "${format}"`]);
  return { video: { id: 'video', title: script.title, theme: script.theme, scenes }, media, clips, voices, duration: t };
}
