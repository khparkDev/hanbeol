#!/usr/bin/env node
import fs from 'node:fs'; import path from 'node:path'; import { parseArgs } from 'node:util';
import { load, compile, FORMATS, ScriptError } from '../src/script.mjs'; import { list, pick, songFor } from '../src/pick.mjs'; import { publish } from '../src/publish.mjs';
import { render, thumbnail } from '../src/render.mjs'; import { check } from '../src/check.mjs'; import { serve, clipFrames } from '../src/stage.mjs';
const HELP = `Usage: hanbeol <command> [script.json] [options]

  make <script>       wide + tall video, thumbnail, title/description/chapters
  check <script>      look for cut, hidden, tiny text and scenes that stand still
  preview <script>    play it in your browser
  templates           list the templates

  -t, --template ID   use this template instead of the best fit
  -f, --format F      wide or tall (default: both)
  -o, --out DIR       where to write (default: out/ next to the script)
  -j, --workers N     browsers at once
  --allow-outside     let the script use files outside its folder`;
const { values: o, positionals: [cmd, file] } = parseArgs({ allowPositionals: true, options: { template: { type: 'string', short: 't' }, format: { type: 'string', short: 'f' }, out: { type: 'string', short: 'o' }, workers: { type: 'string', short: 'j' }, 'allow-outside': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
async function main() {
  if (cmd === 'templates') return list().forEach(t => console.log(`${t.id.padEnd(12)} ${t.about}`));
  if (o.help || !['make', 'check', 'preview'].includes(cmd) || !file) { console.log(HELP); if (!o.help) process.exitCode = 2; return }
  if (o.format && !FORMATS[o.format]) throw Error('--format is wide or tall');
  const script = load(file, { outside: o['allow-outside'] }), formats = o.format ? [o.format] : [].concat(script.formats || ['wide', 'tall']), out = path.resolve(o.out || path.join(script.dir, 'out')), cache = path.join(out, '.cache');
  const comps = Object.fromEntries(formats.map(f => [f, compile(script, f)])), { template, why } = pick(comps[formats[0]].video, o.template || script.template || 'auto');
  const ms = songFor(script, comps[formats[0]].video, template);
  console.log(`template  ${template.id} (${why})`);
  console.log(`music     ${!ms.song ? 'none' : script.music?.file ? path.basename(ms.song) : ms.song} (${ms.why})`);
  if (cmd === 'preview') { for (const f of formats) console.log(`${f}      ${(await serve(template, comps[f], await clipFrames(comps[f].clips, cache))).url}/`); console.log('Ctrl+C to stop'); return }
  if (cmd === 'check') { const r = await Promise.all(formats.map(f => check({ template, comp: comps[f], format: f, cache }))); r.forEach(({ bad }, i) => { console.log(`${formats[i]}      ${bad.length ? bad.length + ' to look at' : 'ok'}`); bad.forEach(b => console.log('  - ' + b)) }); if (r.some(q => q.bad.length)) process.exitCode = 1; return }
  const t0 = Date.now(), name = path.basename(file).replace(/\.json$/i, '');
  for (const f of formats) {
    const c = comps[f], mp4 = path.join(out, `${name}-${f}.mp4`); let last = 0;
    const r = await render({ template, comp: c, format: f, script, song: ms.song, out: mp4, cache, workers: +o.workers || 0, onProgress: (n, all) => { if (process.stdout.isTTY || n - last > all / 4) { last = n; process.stdout.write(process.stdout.isTTY ? `\r${f}      ${Math.floor(n / all * 100)}%` : '') } } });
    const p = publish(script, f, c.outline, c.duration); fs.writeFileSync(path.join(out, `${name}-${f}.txt`), p.title + '\n\n' + p.description + '\n');
    console.log(`${process.stdout.isTTY ? '\r' : ''}${f}      ${mp4} (${c.duration.toFixed(1)}s${p.chapters.length ? `, ${p.chapters.length} chapters` : ''})`); [...r.short, ...p.warn, ...r.problems].forEach(w => console.log('  - ' + w));
  }
  const tc = script.thumb ? compile({ ...script, scenes: [script.thumb] }, 'wide') : comps.wide || compile(script.scenes.some(s => !s.in || [].concat(s.in).includes('wide')) ? script : { ...script, scenes: script.scenes.map(s => ({ ...s, in: undefined })) }, 'wide'), th = path.join(out, `${name}-thumbnail.jpg`); tc.video.thumbnail = !!script.thumb; const tr = await thumbnail({ template, comp: tc, out: th, cache, at: script.thumbnail?.at }); console.log(`thumb     ${th}`); tr.problems.forEach(w => console.log('  - ' + w)); console.log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
}
main().catch(e => { console.error(e instanceof ScriptError ? e.message : 'Failed: ' + e.message); process.exitCode = 1 });
