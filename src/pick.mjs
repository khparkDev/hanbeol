// Chooses the template and orchestral song that fit what the script is made of, and can say why.
import fs from 'node:fs'; import path from 'node:path';
export const TEMPLATES = path.resolve(import.meta.dirname, '../templates');
export const MUSIC = path.resolve(import.meta.dirname, '../music');
export function list() {
  return fs.readdirSync(TEMPLATES, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(TEMPLATES, d.name, 'template.json')))
    .map(d => ({ id: d.name, dir: path.join(TEMPLATES, d.name), ...JSON.parse(fs.readFileSync(path.join(TEMPLATES, d.name, 'template.json'), 'utf8')) }));
}
export const songs = () => JSON.parse(fs.readFileSync(path.join(MUSIC, 'songs.json'), 'utf8'));
export const SONGS = songs().map(s => s.name);

const isClip = m => Boolean(m?.clip || /^clip-[0-9a-f]{10}\.jpg$|\.(mp4|mov|webm|mkv)$/i.test(typeof m === 'string' ? m : m?.src || ''));
/** Share of screen time by what is on it. */
export function profile(video) {
  const p = {}; let all = 0; const add = (k, d) => p[k] = (p[k] || 0) + d;
  for (const s of video.scenes) {
    if (s.type === 'outro') continue; all += s.dur;
    const media = [...(s.images || []), ...(s.items || []).map(i => i.image).filter(Boolean)];
    if (['steps', 'doc', 'numbers', 'quote', 'compare'].includes(s.type)) add(s.type, s.dur);
    else add(media.some(isClip) ? 'clip' : media.length ? 'picture' : 'talk', s.dur);
  }
  for (const k in p) p[k] = Math.round(p[k] / all * 100) / 100;
  return p;
}

export function pick(video, wanted = 'auto', all = list()) {
  if (wanted !== 'auto') { const t = all.find(t => t.id === wanted); if (!t) throw Error(`no template "${wanted}". There are: ${all.map(t => t.id).join(', ')}`); return { template: t, why: 'asked for in the script' } }
  const p = profile(video), fit = (t, k) => (k === 'clip' ? t.fits?.clip ?? t.fits?.picture : t.fits?.[k]) || 0;
  const rank = all.map(t => ({ t, score: Object.entries(p).reduce((n, [k, v]) => n + v * fit(t, k), 0) })).sort((a, b) => b.score - a.score || a.t.id.localeCompare(b.t.id));
  const w = rank[0].t, wp = { ...p }; if (w.fits?.clip == null && wp.clip) { wp.picture = Math.round(((wp.picture || 0) + wp.clip) * 100) / 100; delete wp.clip }
  const top = Object.entries(wp).sort((a, b) => b[1] * fit(w, b[0]) - a[1] * fit(w, a[0])).slice(0, 2).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
  return { template: w, why: top, rank: rank.map(r => [r.t.id, Math.round(r.score * 100) / 100]) };
}

/** The script decides, then a template that insists, then what is on screen. */
export function songFor(script, video, template) {
  const pin = template?.sound?.song;
  if (pin !== undefined && !SONGS.includes(pin)) throw Error(`no song "${pin}". There are: ${SONGS.join(', ')}`);
  const open = script.music === undefined || script.music === 'auto', own = open && pin, r = pickSong(video, own || script.music);
  return own ? { ...r, why: 'asked for in the template' } : r;
}
export function pickSong(video, wanted = 'auto', all = songs()) {
  if (wanted === false) return { song: null, why: 'turned off in the script' };
  if (wanted?.file) return { song: wanted.file, why: 'asked for in the script' };
  if (typeof wanted === 'string' && /\.\w{2,4}$/.test(wanted)) return { song: wanted, why: 'asked for in the script' };
  if (wanted && wanted !== 'auto') { const s = all.find(s => s.name === wanted); if (!s) throw Error(`no song "${wanted}". There are: ${all.map(s => s.name).join(', ')}`); return { song: s.name, why: 'asked for in the script' } }
  const p = profile(video);
  const rank = all.map(s => ({ s, score: Object.entries(p).reduce((n, [k, v]) => n + v * (s.fits?.[k] || 0), 0) })).sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name));
  const top = Object.entries(p).sort((a, b) => b[1] * (rank[0].s.fits?.[b[0]] || 0) - a[1] * (rank[0].s.fits?.[a[0]] || 0)).slice(0, 2).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
  return { song: rank[0].s.name, why: top || 'default', rank: rank.map(r => [r.s.name, Math.round(r.score * 100) / 100]) };
}
