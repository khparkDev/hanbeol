// Frames -> chunks -> one mp4. Chunks begin where scenes begin, so a seam between two browsers falls on a cut. Finished chunks are kept, so a stopped render continues where it was.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process';
import { FPS, input } from './script.mjs'; import { open, run, serve, clipFrames, track } from './stage.mjs'; import { soundtrack } from './sound.mjs'; import { music } from './music.mjs'; import { songFor } from './pick.mjs';
const COLOR = ['-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

export async function render({ template, comp, format, script, song, out, cache, workers, chunk = 240, onProgress = () => { } }) {
  const frames = await clipFrames(comp.clips, cache), total = Math.round(comp.duration * FPS);
  const fonts = path.resolve(import.meta.dirname, '../fonts'), files = [...Object.values(comp.media), ...Object.values(comp.clips).map(c => c.file), ...fs.readdirSync(fonts).map(f => path.join(fonts, f))].map(f => { const s = fs.statSync(f); return f + s.size + s.mtimeMs });
  const id = crypto.createHash('sha1').update(JSON.stringify([comp.video, comp.clips, files, format, chunk, 'v3'])).update(fs.readFileSync(path.join(template.dir, 'template.html'))).digest('hex').slice(0, 16), dir = path.join(cache, 'chunks', id);
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.dirname(out), { recursive: true });
  const starts = []; let at = 0;
  for (const s of comp.video.scenes) { const from = Math.round(at * FPS), to = Math.round((at += s.dur) * FPS), n = Math.ceil((to - from) / chunk); for (let k = 0; k < n; k++) starts.push(from + Math.round((to - from) * k / n)) }
  const jobs = starts.map((from, i) => ({ i, from, to: starts[i + 1] ?? total, file: path.join(dir, String(i).padStart(4, '0') + '.mp4') })), todo = jobs.filter(j => !fs.existsSync(j.file));
  let done = jobs.filter(j => !todo.includes(j)).reduce((n, j) => n + j.to - j.from, 0); const problems = new Set, tries = {}; let failed = null;
  const work = async () => {
    let s = null;
    try {
      while (todo.length && !failed) {
        const j = todo.shift(), before = done;
        try {
          s ??= await open(srv.url, format, frames);
          const tmp = j.file + '.part', ff = track(spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', ...COLOR, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-threads', '2', '-f', 'mp4', tmp], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }));
          let err = ''; ff.stderr.on('data', d => err += d); ff.stdin.on('error', () => { }); const end = new Promise((ok, no) => { ff.on('error', no); ff.on('close', c => c ? no(Error('ffmpeg: ' + err.slice(-600))) : ok()) }); end.catch(() => { });
          try { for (let f = j.from; f < j.to; f++) { await s.seek(f / FPS); if (!ff.stdin.write(await s.shot())) await Promise.race([new Promise(r => ff.stdin.once('drain', r)), end]); onProgress(++done, total) } ff.stdin.end(); await end } catch (e) { ff.kill(); await end.catch(() => { }); throw e }
          fs.renameSync(tmp, j.file); s.problems.forEach(p => problems.add(p));
        } catch (e) { done = before; await s?.close().catch(() => { }); s = null; tries[j.i] = (tries[j.i] || 0) + 1; if (tries[j.i] > 2) failed = e; else todo.unshift(j) }
      }
    } finally { await s?.close() }
  };
  const srv = await serve(template, comp, frames);
  try { await Promise.all(Array.from({ length: Math.min(workers || Math.max(1, Math.min(4, os.cpus().length >> 1)), todo.length) }, work)) } finally { srv.close() }
  if (failed) throw failed;
  const listFile = path.join(dir, 'list.txt'); fs.writeFileSync(listFile, jobs.map(j => `file '${path.basename(j.file)}'`).join('\n'));
  // sound
  const m = script.music, own = m?.file, cuts = []; let t = 0; for (const s of comp.video.scenes) { if (t) cuts.push(t); t += s.dur }
  const chosen = !own && (song !== undefined ? song : songFor(script, comp.video, template).song);
  const pcm = path.join(dir, 'sound.f32'); fs.writeFileSync(pcm, soundtrack(comp.duration, cuts, { cut: template.sound?.cut, bus: chosen ? await music(chosen, comp.duration) : undefined }));
  const inputs = ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', pcm], level = 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', D = comp.duration, voices = comp.voices || [], graph = [];
  if (own) { inputs.push('-stream_loop', '-1', ...input(own)); graph.push(`[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${D},afade=t=out:st=${Math.max(0, D - 1.5)}:d=1.5[m]`, '[1:a][m]amix=inputs=2:normalize=0[bed]') } else graph.push('[1:a]anull[bed]');
  if (voices.length) { // one voice level, and the music steps back while someone speaks
    voices.forEach((v, i) => { const k = (own ? 3 : 2) + i; inputs.push(...input(v.file)); graph.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(v.at * 1000)}:all=1[v${i}]`) });
    graph.push(`${voices.map((_, i) => `[v${i}]`).join('')}amix=inputs=${voices.length}:normalize=0,apad,atrim=0:${D},loudnorm=I=-16:TP=-2,aresample=48000,asplit[key][voice]`);
    graph.push(`[bed]volume=.6[low]`, '[low][key]sidechaincompress=threshold=.015:ratio=10:attack=30:release=500[duck]', `[duck][voice]amix=inputs=2:normalize=0,${level}[a]`);
  } else graph.push(`[bed]${m === false && (template.sound?.cut === 'none' || !cuts.length) ? 'anull' : level}[a]`);
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, ...inputs, '-filter_complex', graph.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(comp.duration), '-movflags', '+faststart', out]);
  return { frames: total, problems: [...problems], short: Object.values(frames).filter(f => f.short).map(f => `${path.basename(f.file)} runs out ${f.short}s early, its last frame is held`) };
}
/** 1280x720 thumbnail from the wide layout. */
export async function thumbnail({ template, comp, out, cache, at }) {
  const frames = await clipFrames(comp.clips, cache), srv = await serve(template, comp, frames); fs.mkdirSync(path.dirname(out), { recursive: true });
  try { const s = await open(srv.url, 'wide', frames); try { await s.seek(at ?? Math.min(comp.video.scenes[0].dur * .7, 2.5)); await run('ffmpeg', ['-v', 'error', '-y', '-f', 'mjpeg', '-i', '-', '-vf', 'scale=1280:720:flags=lanczos', '-q:v', '2', '-update', '1', out], await s.shot(97)); return { problems: [...new Set(s.problems)] } } finally { await s.close() } } finally { srv.close() }
}
