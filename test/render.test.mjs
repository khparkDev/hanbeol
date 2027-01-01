// The real pipeline on a tiny template: a clip whose brightness is its frame number must come out frame for frame.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { load, compile } from '../src/script.mjs'; import { render } from '../src/render.mjs'; import { check } from '../src/check.mjs';
const ff = (args, o = {}) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1e9, ...o }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout };
test('clip frames are exact across chunk borders, and sound is as long as the picture', { timeout: 100000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-r-')), clip = path.join(dir, 'count.mp4'), tdir = path.join(dir, 'tpl'); fs.mkdirSync(tdir);
  ff(['-f', 'lavfi', '-i', 'color=black:s=320x320:r=30:d=6,format=gray,geq=lum=mod(N\\,20)*10+25', '-c:v', 'libx264', '-qp', '4', '-g', '250', '-pix_fmt', 'yuv420p', clip]);
  fs.writeFileSync(path.join(tdir, 'template.html'), `<body style="margin:0;background:#000"><script src="data/video.js"></script><img id=i style="position:absolute;left:0;top:0;width:100vw;height:100vh"><script>
    i.src='media/'+VIDEO.scenes[0].images[0];const d=VIDEO.scenes.reduce((a,s)=>a+s.dur,0);window.STAGE={width:innerWidth,height:innerHeight,duration:d,scenes:[],ready:i.decode(),seek(){},texts(){return[]}}</script>`);
  const file = path.join(dir, 's.json'); fs.writeFileSync(file, JSON.stringify({ title: 't', scenes: [{ type: 'say', lines: ['a'], dur: 4, images: [{ src: 'count.mp4', start: 1 }] }] }));
  const script = load(file), out = path.join(dir, 'o.mp4'), comp = compile(script, 'wide'); let calls = 0;
  const go = () => render({ template: { dir: tdir }, comp, format: 'wide', script, out, cache: path.join(dir, 'c'), workers: 2, chunk: 50, onProgress: () => calls++ });
  const r = await go(); assert.deepEqual(r.problems, []);
  const px = ff(['-i', out, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-']), want = ff(['-ss', '1', '-i', clip, '-frames:v', '120', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-']);
  assert.equal(px.length, 120); assert.ok(Math.abs(want[1] - want[0]) >= 8, 'neighbours must differ clearly'); const off = [...px].map((v, k) => Math.abs(v - want[k])).filter(d => d > 4); assert.equal(off.length, 0, `${off.length} frames differ`);
  const probe = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out]).stdout).streams; assert.ok(Math.abs(probe[0].duration - probe[1].duration) < .1); assert.equal(probe[0].color_space, 'bt709');
  const first = calls; await go(); assert.equal(calls, first, 'finished chunks must be reused');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a recorded voice sets the scene length, starts on its scene, and pushes the music down', { timeout: 100000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-v-')), tdir = path.join(dir, 'tpl'); fs.mkdirSync(tdir);
  ff(['-f', 'lavfi', '-i', 'sine=1000:d=4', path.join(dir, 'voice.wav')]); ff(['-f', 'lavfi', '-i', 'sine=200:d=3', path.join(dir, 'song.wav')]); fs.writeFileSync(path.join(dir, 'empty.wav'), 'x');
  fs.writeFileSync(path.join(tdir, 'template.html'), `<body><script src="data/video.js"></script><script>window.STAGE={ready:1,seek(){},texts(){return[]}}</script>`);
  const put = (o, n) => { const f = path.join(dir, n); fs.writeFileSync(f, JSON.stringify(o)); return f }, say = { type: 'say', lines: ['a'] };
  assert.throws(() => load(put({ title: 't', scenes: [{ ...say, voice: 'empty.wav' }] }, 'a.json')), /no sound in/); assert.throws(() => load(put({ title: 't', scenes: [{ ...say, voice: 'voice.wav', dur: 2 }] }, 'b.json')), /longer than dur/);
  const script = load(put({ title: 't', music: 'song.wav', scenes: [{ ...say, dur: 3 }, { ...say, voice: 'voice.wav' }] }, 's.json')), comp = compile(script, 'tall'), out = path.join(dir, 'o.mp4');
  assert.ok(Math.abs(comp.video.scenes[1].dur - 4.7) < .04); assert.equal(comp.video.scenes[1].voice, undefined);
  await render({ template: { dir: tdir, sound: { cut: 'none' } }, comp, format: 'tall', script, out, cache: path.join(dir, 'c'), workers: 2 });
  const raw = ff(['-i', out, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-']), a = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const tone = (hz, from, to) => { let x = 0, y = 0; for (let i = from * 8000 | 0; i < to * 8000; i++) { x += a[i] * Math.cos(i * hz * Math.PI / 4000); y += a[i] * Math.sin(i * hz * Math.PI / 4000) } return 2 * Math.hypot(x, y) / ((to - from) * 8000) };
  assert.ok(tone(1000, 4, 7) > .05, 'voice is heard'); assert.ok(tone(1000, 1, 3) < .003, 'voice waits for its scene'); assert.ok(tone(1000, 3.3, 3.6) > .03, 'voice starts on time');
  assert.ok(tone(200, 4, 7) < tone(1000, 4, 7) / 4, `music ${tone(200, 4, 7)} against voice ${tone(1000, 4, 7)}`); assert.ok(tone(200, 1, 2.8) > 2 * tone(200, 4, 7), 'music was louder before');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('check names a scene that depends on the frame before it, and passes one that does not', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-c-')), f = path.join(dir, 's.json'); fs.writeFileSync(f, JSON.stringify({ title: 't', scenes: [{ type: 'say', lines: ['a'], dur: 3 }, { type: 'say', lines: ['b'], dur: 3 }] }));
  const comp = compile(load(f), 'wide'), out = {};
  await Promise.all(['clean', 'kept'].map(async k => {
    const d = path.join(dir, k); fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'template.html'), `<body style="margin:0;background:#fff"><script src="data/video.js"></script><div id=h style="position:absolute;top:300px;width:600px;height:400px;background:#000"></div><script>
      let last=0,s=0;window.STAGE={width:innerWidth,height:innerHeight,duration:6,ready:1,scenes:VIDEO.scenes.map(q=>({id:q.id,start:s,end:s+=q.dur})),
      seek(t){h.style.left=(${k === 'kept' ? 't<last?60:0' : 0})+100+t*60+'px';last=t},texts(){const r=h.getBoundingClientRect();return[{text:'text',x:r.x,y:r.y,w:r.width,h:r.height}]}}</script>`);
    out[k] = (await check({ template: { dir: d }, comp, format: 'wide', cache: path.join(dir, 'c') })).bad;
  }));
  assert.deepEqual(out.clean, []); assert.match(out.kept.join(), /drawn differently/);
  fs.rmSync(dir, { recursive: true, force: true });
});
