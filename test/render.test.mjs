// The real pipeline on a tiny template: a clip whose brightness is its frame number must come out frame for frame.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { load, compile } from '../src/script.mjs'; import { render } from '../src/render.mjs';
const ff = (args, o = {}) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1e9, ...o }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout };
test('clip frames are exact across chunk borders, and sound is as long as the picture', { timeout: 100000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-r-')), clip = path.join(dir, 'count.mp4'), tdir = path.join(dir, 'tpl'); fs.mkdirSync(tdir);
  ff(['-f', 'lavfi', '-i', 'color=black:s=320x320:r=30:d=6,format=gray,geq=lum=mod(N\\,20)*10+25', '-c:v', 'libx264', '-qp', '4', '-g', '250', '-pix_fmt', 'yuv420p', clip]);
  fs.writeFileSync(path.join(tdir, 'template.html'), `<body style="margin:0;background:#000"><script src="data/video.js"></script><img id=i style="position:absolute;left:0;top:0;width:100vw;height:100vh"><script>
    i.src='media/'+VIDEO.scenes[0].images[0];const d=VIDEO.scenes.reduce((a,s)=>a+s.dur,0);window.STAGE={width:innerWidth,height:innerHeight,duration:d,scenes:[],ready:i.decode(),seek(){},texts(){return[]}}</script>`);
  const file = path.join(dir, 's.json'); fs.writeFileSync(file, JSON.stringify({ title: 't', scenes: [{ type: 'say', lines: ['a'], dur: 4, images: [{ src: 'count.mp4', start: 1 }] }] }));
  const script = load(file), out = path.join(dir, 'o.mp4'), comp = compile(script, 'wide'); let calls = 0;
  const go = () => render({ template: { dir: tdir }, comp, format: 'wide', script, out, cache: path.join(dir, 'c'), workers: 2, onProgress: () => calls++ });
  const r = await go(); assert.deepEqual(r.problems, []);
  const px = ff(['-i', out, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-']), want = ff(['-ss', '1', '-i', clip, '-frames:v', '120', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-']);
  assert.equal(px.length, 120); assert.ok(Math.abs(want[1] - want[0]) >= 8, 'neighbours must differ clearly'); const off = [...px].map((v, k) => Math.abs(v - want[k])).filter(d => d > 4); assert.equal(off.length, 0, `${off.length} frames differ`);
  const probe = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out]).stdout).streams; assert.ok(Math.abs(probe[0].duration - probe[1].duration) < .1); assert.equal(probe[0].color_space, 'bt709');
  const first = calls; await go(); assert.equal(calls, first, 'finished chunks must be reused');
  fs.rmSync(dir, { recursive: true, force: true });
});
