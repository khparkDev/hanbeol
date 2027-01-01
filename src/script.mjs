// Script file -> validated, timed scene list per format.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process';
import { SONGS } from './pick.mjs';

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
  const words = [scene.text, ...(scene.lines || []), ...(scene.items || []).flatMap(i => [i.name, i.desc, i.label, i.value && String(i.value)]), ...(scene.rows || []).map(r => typeof r === 'string' ? r : r.t)].filter(Boolean).join(' ').normalize('NFC');
  const cjk = (words.match(/[\u3131-\uD79D\u3040-\u30ff\u4e00-\u9fff]/g) || []).length, latin = (words.match(/[A-Za-z0-9]/g) || []).length;
  const [base, per, floor] = format === 'tall' ? [1.3, .085, 2.4] : [1.6, .095, 2.8];
  const extra = { compare: 1.4, steps: 1.2, numbers: 1.0, doc: .6, outro: .8 }[scene.type] || 0;
  return Math.round(Math.max(floor, Math.min(12, base + per * cjk + per * .45 * latin + extra)) * 10) / 10;
}

/** Media files are untrusted: ffmpeg may open that one file, as real media. Playlists, which name other files, are refused. */
export const input = file => ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,w64,mp3,aac,flac,ogg,aiff', '-i', file];

function seconds(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', ...input(file)], { encoding: 'utf8', windowsHide: true });
  if (r.error) throw Error('ffprobe is not installed or not on PATH');
  try { const j = JSON.parse(r.stdout); return j.streams?.length && +j.format.duration || 0 } catch { return 0 }
}

const str = v => typeof v === 'string' && v.trim() !== '', opt = v => v === undefined || typeof v === 'string', obj = v => v && typeof v === 'object' && !Array.isArray(v);
const ITEM = {
  numbers: [i => obj(i) && Number.isFinite(i.value) && opt(i.label) && opt(i.unit), 'needs a number in "value" (value must be a number)'],
  steps: [i => obj(i) && str(i.name) && opt(i.desc), 'needs a "name"'],
  compare: [i => obj(i) && str(i.label) && i.image, 'needs a "label" and an "image"'],
};

/** One long thumbnail line leaves the picture empty: break it at the space nearest the middle. */
export function twoLines(lines) {
  const l = lines[0].trim(), at = [...l.matchAll(/\s+/g)].map(m => m.index).sort((a, b) => Math.abs(a - l.length / 2) - Math.abs(b - l.length / 2))[0];
  return lines.length > 1 || !at || l.length < 8 ? lines : [l.slice(0, at), l.slice(at).trim()];
}

/** Reads and checks a script. Files must sit in the script's folder unless `outside` is set: a script may come from a stranger. */
export function load(file, { outside = false } = {}) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), (_, v) => typeof v === 'string' ? v.normalize('NFC') : v) } catch (e) { throw new ScriptError([`${path.basename(file)}: ${e.message}`]) }
  const dir = path.dirname(path.resolve(file)), bad = [];
  if (!obj(raw)) throw new ScriptError(['the file must hold one JSON object']);
  if (!str(raw.title)) bad.push('title: missing');
  if (!Array.isArray(raw.scenes) || !raw.scenes.length) throw new ScriptError([...bad, 'scenes: missing']);
  const locate = (src, at) => { // -> absolute path, or null after naming the problem
    const away = (from, to) => { const rel = path.relative(from, to); return !outside && (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) };
    const no = () => { bad.push(`${at}: ${src} is outside the script folder. If you trust this script, add --allow-outside`); return null };
    let f = path.resolve(dir, src.replaceAll('\\', '/')), real; if (away(dir, f)) return no(); // before touching the disk
    if (!fs.existsSync(f)) f = path.resolve(dir, src.replaceAll('\\', '/').normalize('NFD')); // names copied from a Mac
    try { if (!fs.statSync(f).isFile()) throw 0; real = fs.realpathSync(f) } catch { bad.push(`${at}: file not found: ${src}`); return null }
    return away(fs.realpathSync(dir), real) ? no() : f;
  };
  const media = (m, at) => {
    const o = typeof m === 'string' ? { src: m } : { ...(obj(m) ? m : {}) };
    if (typeof o.src !== 'string' || !(CLIP.test(o.src) || STILL.test(o.src))) { bad.push(`${at}: is not an image or a video file`); return o }
    if (o.start !== undefined && !(Number.isFinite(o.start) && o.start >= 0)) bad.push(`${at}: start must be a number of seconds, 0 or more`);
    if (o.speed !== undefined && !(Number.isFinite(o.speed) && o.speed >= .1 && o.speed <= 20)) bad.push(`${at}: speed must be a number from 0.1 to 20`);
    o.file = locate(o.src, at); o.clip = CLIP.test(o.src); return o;
  };
  const ids = new Set;
  const scenes = raw.scenes.map((s, n) => {
    const at = `scene ${n + 1}${str(s?.id) ? ` (${s.id})` : ''}`, had = bad.length;
    if (!obj(s) || !Object.hasOwn(TYPES, s.type)) { bad.push(`${at}: type must be one of ${Object.keys(TYPES).join(', ')}`); return s }
    for (const k of TYPES[s.type]) if (!s[k] || (Array.isArray(s[k]) && !s[k].length) || (typeof s[k] === 'string' && !s[k].trim())) bad.push(`${at}: needs "${k}"`);
    for (const k of ['lines', 'items', 'rows', 'images']) if (s[k] !== undefined && !Array.isArray(s[k])) bad.push(`${at}: "${k}" must be a list`);
    for (const k of ['id', 'label', 'text', 'who', 'small', 'file', 'chapter']) if (!opt(s[k])) bad.push(`${at}: "${k}" must be text`);
    if (Array.isArray(s.lines) && !s.lines.every(str)) bad.push(`${at}: every entry of "lines" must be text`);
    if (s.lines?.length > 3) bad.push(`${at}: at most 3 lines on screen, split the scene`);
    if (s.items?.length > 5) bad.push(`${at}: at most 5 items`);
    if (s.dur !== undefined && !(typeof s.dur === 'number' && s.dur >= 1 && s.dur <= 60)) bad.push(`${at}: dur must be 1-60 seconds`);
    if (s.in !== undefined && !([].concat(s.in).length && [].concat(s.in).every(f => Object.hasOwn(FORMATS, f)))) bad.push(`${at}: "in" knows only wide and tall`);
    const [fits, need] = ITEM[s.type] || [obj, 'must be an object']; if (Array.isArray(s.items)) s.items.forEach((i, k) => fits(i) || bad.push(`${at}: item ${k + 1} ${need}`));
    if (s.type === 'doc' && Array.isArray(s.rows)) s.rows.forEach((r, k) => typeof r === 'string' || (obj(r) && typeof r.t === 'string') || bad.push(`${at}: row ${k + 1} must be text or { "t": "text" }`));
    const id = s.id || `s${n + 1}`; if (ids.has(id)) bad.push(`${at}: id is used twice`); ids.add(id);
    let voice;
    if (s.voice !== undefined) {
      const f = str(s.voice) ? locate(s.voice, `${at}: voice`) : bad.push(`${at}: voice must be a sound file name`) && null;
      if (f) { voice = { file: f, dur: seconds(f) }; if (!voice.dur) bad.push(`${at}: no sound in ${s.voice}`); else if (s.dur < LEAD + voice.dur) bad.push(`${at}: the voice runs ${voice.dur.toFixed(1)}s, longer than dur ${s.dur}`) }
    }
    if (bad.length > had) { [].concat(Array.isArray(s.images) ? s.images : []).forEach((m, i) => media(m, `${at}: images[${i}]`)); return s }
    return { ...s, id, voice, images: s.images?.map((m, i) => media(m, `${at}: images[${i}]`)), items: s.items?.map((i, k) => i.image ? { ...i, image: media(i.image, `${at}: items[${k}].image`) } : i) };
  });
  if (raw.formats !== undefined && !(Array.isArray(raw.formats) && raw.formats.length && raw.formats.every(f => Object.hasOwn(FORMATS, f)))) bad.push('formats: must be a list of "wide" and "tall"');
  if (!opt(raw.template)) bad.push('template: must be a template name');
  const p = raw.publish;
  if (p !== undefined && !obj(p)) bad.push('publish: must be an object');
  else if (p) { for (const k of ['title', 'shortTitle', 'description', 'shortDescription']) if (!opt(p[k])) bad.push(`publish: "${k}" must be text`); if (p.tags !== undefined && !(Array.isArray(p.tags) && p.tags.every(str))) bad.push('publish: "tags" must be a list of words') }
  let music = raw.music;
  if (typeof music === 'string' && /\.\w{2,4}$/.test(music)) { const f = locate(music, 'music'); if (f && !seconds(f)) bad.push(`music: no sound in ${music}`); music = { file: f } }
  else if (music !== undefined && music !== false && music !== 'auto' && !SONGS.includes(music)) bad.push(`music: must be a sound file, "auto", ${SONGS.map(m => `"${m}"`).join(', ')} or false`);
  const th = raw.thumbnail; let thumb;
  if (th !== undefined && !obj(th)) bad.push('thumbnail: must be an object');
  else if (th) {
    if (th.at !== undefined && !(Number.isFinite(th.at) && th.at >= 0)) bad.push('thumbnail: "at" must be a number of seconds');
    if (!opt(th.label)) bad.push('thumbnail: "label" must be text');
    const fine = Array.isArray(th.lines) && th.lines.length > 0 && th.lines.length < 3 && th.lines.every(str); if (th.lines !== undefined && !fine) bad.push('thumbnail: lines must be 1 or 2 short lines');
    if (th.image !== undefined && th.lines === undefined) bad.push('thumbnail: an "image" needs "lines" to go with it');
    const im = th.image !== undefined ? media(th.image, 'thumbnail: image') : null;
    if (fine) thumb = { id: 'thumbnail', type: 'hook', dur: 4, label: th.label, lines: twoLines(th.lines), images: im ? [im] : undefined };
  }
  if (!bad.length) for (const f of [...new Set(raw.formats || Object.keys(FORMATS))]) {
    const list = scenes.filter(s => !s.in || [].concat(s.in).includes(f));
    const total = list.reduce((t, s) => t + Math.round((s.dur ?? Math.max(readingTime(s, f), s.voice ? LEAD + s.voice.dur + TAIL : 0)) * FPS) / FPS, 0);
    if (total > 3600) bad.push(`${f}: runs ${Math.round(total)}s, over the 1 hour (3600s) limit`);
  }
  if (bad.length) throw new ScriptError(bad);
  return { ...raw, music, thumb, dir, scenes };
}

/** What a template sees (window.VIDEO) plus the media table the server and the clip player use. */
export function compile(script, format) {
  const media = {}, clips = {}, voices = [], outline = []; let at = 0; // frames
  const scenes = script.scenes.filter(s => !s.in || [].concat(s.in).includes(format)).map(s => {
    const n = Math.round((s.dur ?? Math.max(readingTime(s, format), s.voice ? LEAD + s.voice.dur + TAIL : 0)) * FPS), start = at / FPS, dur = n / FPS; at += n; outline.push({ type: s.type, label: s.label, chapter: s.chapter, dur }); if (s.voice) voices.push({ ...s.voice, at: start + LEAD });
    const use = (m, i) => {
      const key = crypto.createHash('sha1').update([m.file, m.start || 0, s.id, i].join('|')).digest('hex').slice(0, 10);
      if (m.clip) { const name = `clip-${key}.jpg`; clips[name] = { file: m.file, from: m.start || 0, speed: m.speed || 1, start, dur }; return m.focus ? { src: name, focus: m.focus } : name }
      const name = `img-${key}${path.extname(m.file).toLowerCase()}`; media[name] = m.file; return m.focus ? { src: name, focus: m.focus } : name;
    };
    const { in: _, chapter, voice, ...rest } = s;
    return { ...rest, dur, images: s.images?.map(use), items: s.items?.map((i, k) => i.image ? { ...i, image: use(i.image, 'i' + k) } : i), rows: s.rows?.map(r => typeof r === 'string' ? { t: r } : r) };
  });
  if (!scenes.length) throw new ScriptError([`no scene is left for "${format}"`]);
  if (at / FPS > 3600) throw new ScriptError([`${format}: runs ${Math.round(at / FPS)}s, over the 1 hour (3600s) limit`]);
  return { video: { id: 'video', title: script.title, theme: script.theme, scenes }, media, clips, voices, outline, format, duration: at / FPS };
}
