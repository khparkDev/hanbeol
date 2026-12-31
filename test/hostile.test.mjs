// Scripts written by someone else, or written wrong: named errors, no surprises.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { load, compile, twoLines, readingTime, ScriptError } from '../src/script.mjs'; import { serve, open, clipFrames } from '../src/stage.mjs'; import { publish } from '../src/publish.mjs'; import { render } from '../src/render.mjs';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-h-')), dir = path.join(root, "100% 완성 'a'"); fs.mkdirSync(dir); process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
const ff = a => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]); assert.equal(r.status, 0, String(r.stderr)) };
ff(['-f', 'lavfi', '-i', 'testsrc2=s=160x160:r=30:d=4', '-pix_fmt', 'yuv420p', path.join(dir, 'c.mp4')]); ff(['-f', 'lavfi', '-i', 'color=red:s=16x16', '-frames:v', '1', path.join(dir, 'p.png')]); fs.copyFileSync(path.join(dir, 'p.png'), path.join(root, 'private.png'));
const put = o => { const f = path.join(dir, Math.random().toString(36).slice(2) + '.json'); fs.writeFileSync(f, JSON.stringify(o)); return f }, say = { type: 'say', lines: ['a'] };
const bad = (o, re) => assert.throws(() => load(put({ title: 't', scenes: [say], ...o })), e => e instanceof ScriptError && re.test(e.message) || assert.fail(`${JSON.stringify(o)} gave ${e.stack}`));
test('values that would reach ffmpeg or the timeline must be numbers', () => {
  for (const x of [{ speed: "1,movie='http\\://x/y'" }, { speed: -1 }, { speed: 'fast' }, { speed: 0 }]) bad({ scenes: [{ ...say, images: [{ src: 'c.mp4', ...x }] }] }, /speed must be/);
  bad({ scenes: [{ ...say, images: [{ src: 'c.mp4', start: 'abc' }] }] }, /start must be/); for (const dur of ['5', true, [5], null]) bad({ scenes: [{ ...say, dur }] }, /dur must be/);
  bad({ thumbnail: { lines: ['a'], image: { src: 'c.mp4', speed: 'x' } } }, /speed must be/);
});
test('files outside the script folder need permission', () => {
  for (const src of ['../private.png', path.join(root, 'private.png')]) { const o = { scenes: [{ ...say, images: [src] }] }; bad(o, /outside the script folder/); load(put({ title: 't', ...o }), { outside: true }) }
  bad({ scenes: [{ ...say, voice: '../x.wav' }] }, /outside|not found/); bad({ thumbnail: { lines: ['a'], image: '.' } }, /not an image/); bad({ thumbnail: { lines: ['a'], image: 'passwd' } }, /not an image/);
});
test('wrong shapes are named', () => {
  bad({ scenes: [{ type: 'numbers', items: [null] }] }, /item 1/); bad({ scenes: [{ type: 'steps', items: ['one'] }] }, /item 1/); bad({ scenes: [{ type: 'compare', items: [{ label: 'a' }] }] }, /item 1/); bad({ scenes: [{ type: 'doc', rows: [null] }] }, /row 1/); bad({ scenes: [{ type: 'doc', rows: [{}] }] }, /row 1/);
  bad({ scenes: [{ type: 'quote', text: ['a'] }] }, /text/); bad({ scenes: [{ type: 'say', lines: [3] }] }, /lines/); bad({ formats: [] }, /formats/); bad({ formats: ['square'] }, /formats/); bad({ publish: { tags: 'a' } }, /tags/); bad({ publish: { title: 1 } }, /publish/);
  bad({ thumbnail: { image: 'p.png' } }, /thumbnail.*lines/); bad({ thumbnail: { at: 'x' } }, /thumbnail.*at/); for (const music of ['chill', 'missing.mp3', 123, true, 'c.mp4']) bad({ music }, /music/);
});
test('chapter names win over labels', () => { const c = compile(load(put({ title: 't', scenes: [1, 2, 3].map(i => ({ ...say, label: 'x', chapter: `${i}장`, dur: 12 })) })), 'wide'); assert.deepEqual(publish({ title: 't' }, 'wide', c.outline, c.duration).chapters.map(q => q.name), ['1장', '2장', '3장']) });
test('decomposed Hangul takes as long to read', () => { const s = '이 문장은 읽는 데 시간이 꽤 걸리는 길고 긴 문장이에요'; assert.equal(readingTime({ type: 'say', lines: [s.normalize('NFD')] }, 'tall'), readingTime({ type: 'say', lines: [s] }, 'tall')) });
test('scenes start on whole frames', () => { const c = compile(load(put({ title: 't', scenes: [{ ...say, dur: 1.033 }, { ...say, dur: 2.87, images: ['c.mp4'] }, { ...say, images: ['c.mp4'] }] })), 'wide'); for (const k of Object.values(c.clips)) assert.ok(Math.abs(k.start * 30 - Math.round(k.start * 30)) < 1e-6, String(k.start)) });
const tpl = (name, body) => { const d = path.join(root, name); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'template.html'), `<body><script src="data/video.js"></script>${body}`); return { dir: d } };
test('one <img> reused by several scenes shows each clip on the right frame', { timeout: 60000 }, async () => {
  const t = tpl('reuse', `<img id=i><script>let a=0;const S=VIDEO.scenes.map(s=>({...s,start:a,end:a+=s.dur}));window.STAGE={ready:1,seek(t){const s=S.findLast(s=>t>=s.start-1e-6);const u='media/'+(s.images||['none.png'])[0];if(i.dataset.u!==u){i.dataset.u=u;i.src=u}},texts(){return[]}}</script>`);
  const comp = compile(load(put({ title: 't', scenes: [{ ...say, dur: 1.033, images: ['p.png'] }, { ...say, dur: 1, images: ['c.mp4'] }, { ...say, dur: 1, images: [{ src: 'c.mp4', start: 2 }] }, { ...say, dur: 1, images: ['p.png'] }] })), 'wide'), fr = await clipFrames(comp.clips, path.join(dir, 'cache')), srv = await serve(t, comp, fr), s = await open(srv.url, 'wide', fr);
  try { const at = async f => { await s.seek(f / 30); return s.page.evaluate(() => i.src.replace(/^.*?\/(media|clips)\//, '$1/')) }, [a, b] = Object.keys(comp.clips);
    assert.match(await at(0), /^media\/img/); assert.equal(await at(31), `clips/${a}/000001.jpg`); assert.equal(await at(32), `clips/${a}/000002.jpg`); assert.equal(await at(60), `clips/${a}/000030.jpg`); assert.equal(await at(61), `clips/${b}/000001.jpg`); assert.equal(await at(70), `clips/${b}/000010.jpg`); assert.match(await at(95), /^media\/img/) } finally { await s.close(); srv.close() }
});
test('the page cannot reach the internet and odd addresses do not stop the server', { timeout: 60000 }, async () => {
  const t = tpl('net', `<script>window.STAGE={ready:1,seek(){},texts(){return[]}}</script>`), comp = compile(load(put({ title: 't', scenes: [say] })), 'wide'), srv = await serve(t, comp, {});
  try {
    for (const p of ['/%ZZ', '/media/toString', '/clips/constructor/000001.jpg', '/media/..%2f..%2fx', '/fonts/']) { const r = await fetch(srv.url + p); assert.ok([400, 404].includes(r.status), p + r.status) }
    assert.match((await fetch(srv.url + '/template.html')).headers.get('content-security-policy'), /default-src 'self'/); assert.equal((await fetch(srv.url + '/')).status, 200);
    const s = await open(srv.url, 'wide', {}); try { assert.equal(await s.page.evaluate(() => fetch('http://example.com/').then(() => 'reached', () => 'blocked')), 'blocked'); assert.equal(await s.page.evaluate(() => new Promise(r => { const i = new Image; i.onload = () => r('reached'); i.onerror = () => r('blocked'); i.src = 'https://www.google.com/favicon.ico' })), 'blocked') } finally { await s.close() }
  } finally { srv.close() }
});
test('two formats asking for the same clip at once share one extraction', async () => { const comp = compile(load(put({ title: 't', scenes: [{ ...say, dur: 2, images: ['c.mp4'] }] })), 'wide'), c = path.join(dir, 'cache2'), r = await Promise.all([1, 2, 3].map(() => clipFrames(comp.clips, c))); for (const x of r) assert.equal(Object.values(x)[0].n, 66); assert.equal(fs.readdirSync(path.join(c, 'clips')).length, 1) });
test('a render that fails early leaves nothing open', async () => { const comp = compile(load(put({ title: 't', scenes: [say] })), 'wide'); const n = process.getActiveResourcesInfo().filter(x => /TCP/.test(x)).length; await assert.rejects(render({ template: { dir: path.join(root, 'nope') }, comp, format: 'wide', script: { dir }, out: path.join(dir, 'x.mp4'), cache: path.join(dir, 'c3') })); await new Promise(r => setTimeout(r, 100)); assert.equal(process.getActiveResourcesInfo().filter(x => /TCP/.test(x)).length, n) });
test('a script for the Short only still gets a thumbnail, from odd paths too', { timeout: 60000 }, () => {
  const f = put({ title: 't', music: false, scenes: [{ ...say, in: 'tall', dur: 1, images: ['c.mp4'] }] }), r = spawnSync(process.execPath, [path.resolve('bin/cli.mjs'), 'make', f, '-f', 'tall', '-t', 'razor-cut', '-j', '1'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.ok(fs.existsSync(path.join(dir, 'out', path.basename(f, '.json') + '-thumbnail.jpg')));
});
test('a single long thumbnail line becomes two', () => { assert.equal(twoLines(['혼자서 게임 만들기']).length, 2); assert.equal(twoLines(['혼자서 게임 만들기']).join(' '), '혼자서 게임 만들기'); assert.deepEqual(twoLines(['달려요']), ['달려요']); assert.deepEqual(twoLines(['띄어쓰기없는긴제목이에요']), ['띄어쓰기없는긴제목이에요']); assert.deepEqual(twoLines(['a b c d e f', 'g']), ['a b c d e f', 'g']) });
