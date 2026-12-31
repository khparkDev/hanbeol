// Chooses the template that fits what the script is made of, and can say why.
import fs from 'node:fs'; import path from 'node:path';
export const TEMPLATES = path.resolve(import.meta.dirname, '../templates');
export function list() {
  return fs.readdirSync(TEMPLATES, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(TEMPLATES, d.name, 'template.json')))
    .map(d => ({ id: d.name, dir: path.join(TEMPLATES, d.name), ...JSON.parse(fs.readFileSync(path.join(TEMPLATES, d.name, 'template.json'), 'utf8')) }));
}
/** Share of screen time by what is on it. */
export function profile(video) {
  const p = {}; let all = 0; const add = (k, d) => p[k] = (p[k] || 0) + d;
  for (const s of video.scenes) {
    if (s.type === 'outro') continue; all += s.dur;
    const pics = (s.images?.length || 0) + (s.items || []).filter(i => i.image).length;
    if (['steps', 'doc', 'numbers', 'quote', 'compare'].includes(s.type)) add(s.type, s.dur); else add(pics ? 'picture' : 'talk', s.dur);
  }
  for (const k in p) p[k] = Math.round(p[k] / all * 100) / 100;
  return p;
}
export function pick(video, wanted = 'auto', all = list()) {
  if (wanted !== 'auto') { const t = all.find(t => t.id === wanted); if (!t) throw Error(`no template "${wanted}". There are: ${all.map(t => t.id).join(', ')}`); return { template: t, why: 'asked for in the script' } }
  const p = profile(video);
  const rank = all.map(t => ({ t, score: Object.entries(p).reduce((n, [k, v]) => n + v * (t.fits?.[k] || 0), 0) })).sort((a, b) => b.score - a.score || a.t.id.localeCompare(b.t.id));
  const top = Object.entries(p).sort((a, b) => b[1] * (rank[0].t.fits?.[b[0]] || 0) - a[1] * (rank[0].t.fits?.[a[0]] || 0)).slice(0, 2).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
  return { template: rank[0].t, why: top, rank: rank.map(r => [r.t.id, Math.round(r.score * 100) / 100]) };
}
