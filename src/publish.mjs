// Title, description and chapters, checked against what YouTube accepts.
const stamp = t => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}` };
/** YouTube wants 3+ chapters, the first at 0:00, each 10 s or longer. Short ones join the one before. */
export function chapters(scenes, total) {
  const out = []; let t = 1e-6; // sums of thirtieths fall a hair short of whole seconds
  for (const s of scenes) { const name = s.chapter ?? (s.type === 'outro' ? null : s.label); if (name && out.at(-1)?.name !== name) out.push({ t: Math.floor(t), name }); t += s.dur }
  if (!out.length) return []; out[0].t = 0;
  for (let i = out.length - 1; i > 0; i--) { const end = out[i + 1]?.t ?? total; if (end - out[i].t < 10) out.splice(i, 1) }
  if (out.length > 1 && out[1].t < 10) out.splice(1, 1);
  return out.length >= 3 ? out.map(c => ({ ...c, stamp: stamp(c.t) })) : [];
}
export function publish(script, format, scenes, total) {
  const p = script.publish || {}, tags = (p.tags || []).map(t => '#' + String(t).replace(/^#|\s/g, '')).join(' ');
  const title = (format === 'tall' && p.shortTitle) || p.title || script.title, ch = format === 'wide' ? chapters(scenes, total) : [];
  const body = [format === 'tall' ? p.shortDescription ?? p.description : p.description, ch.map(c => `${c.stamp} ${c.name}`).join('\n'), tags].filter(Boolean).join('\n\n'), warn = [];
  if ([...title].length > 100) warn.push(`title is ${[...title].length} characters, YouTube cuts at 100`);
  if ([...body].length > 5000) warn.push(`description is ${[...body].length} characters, YouTube allows 5000`);
  if (/[<>]/.test(title + body)) warn.push('YouTube refuses < and > in titles and descriptions');
  if (format === 'tall' && total > 180) warn.push('longer than 3 minutes, YouTube will not treat it as a Short');
  return { title, description: body, chapters: ch, warn };
}
