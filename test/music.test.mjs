import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { plan, music, SONGS } from '../src/music.mjs'; import { list, pick, pickSong, songFor, profile, MUSIC } from '../src/pick.mjs'; import { load, compile, input, ScriptError } from '../src/script.mjs'; import { run, clipFrames } from '../src/stage.mjs'; import { check } from '../src/check.mjs';

const SR = 48000, trackOf = name => JSON.parse(fs.readFileSync(path.resolve('music', name, 'track.json'), 'utf8'));

test('plan obeys beat-tight cadence, first-round order, even >=2-bar bodies and 1s-1800s range', () => {
  const durs = [];
  for (let t = 1; t < 3; t = Math.round((t + .2) * 10) / 10) durs.push(t);
  for (let t = 3; t <= 60; t = Math.round((t + .1) * 10) / 10) durs.push(t);
  for (let t = 60.5; t <= 200; t += .5) durs.push(t);
  for (let t = 200.7; t < 1800; t = Math.round((t + 1.3) * 10) / 10) durs.push(t);
  durs.push(1800);

  for (const name of SONGS) {
    const track = trackOf(name), B = track.barSeconds, P = track.beatsPerBar, beat = B / P;
    const hasIntro = track.sections.some(s => s.role === 'intro');
    const byId = Object.fromEntries(track.sections.map(s => [s.id, s])), order = track.sections.filter(s => s.role === 'body').map(s => s.id);
    assert.deepEqual(plan(track, 73.4), plan(track, 73.4));
    assert.deepEqual(plan(track, 1800), plan(track, 1800));
    for (const d of durs) {
      const p = plan(track, d);
      assert.ok(p.length >= 1 && p[0].at === 0, `${name} ${d}s must start at 0`);
      const bodies = [];
      for (let i = 0; i < p.length; i++) {
        const it = p[i], sec = byId[it.id];
        assert.ok(sec, `${name} unknown section ${it.id}`);
        assert.ok(it.fromBar >= 0 && it.bars > 0 && it.fromBar + it.bars <= sec.bars + 1e-9, `${name} ${d}s bounds`);
        if (i === 0) {
          assert.ok(Math.abs(it.fromBar * P - Math.round(it.fromBar * P)) < 1e-9, `${name} ${d}s first fromBar=${it.fromBar}`);
          if (d >= 1 + beat) assert.ok(Math.abs(it.bars * P - Math.round(it.bars * P)) < 1e-9, `${name} ${d}s first bars=${it.bars}`);
        } else {
          assert.ok(it.fromBar === 0 && Number.isInteger(it.bars), `${name} ${d}s item ${i} must be whole bars`);
          const off = (it.at - p[0].bars * B) / B;
          assert.ok(Math.abs(off - Math.round(off)) < 1e-9, `${name} ${d}s at=${it.at} not firstLen + bar*k`);
          assert.ok(Math.abs(it.at - (p[i - 1].at + p[i - 1].bars * B)) < 1e-9, `${name} ${d}s seam drift`);
        }
        if (sec.role === 'intro') assert.equal(i, 0);
        if (sec.role === 'end') assert.equal(i, p.length - 1);
        if (sec.role === 'body') {
          assert.ok(i < p.length - 1);
          assert.ok(it.bars >= 2 - 1e-9, `${name} ${d}s body shorter than 2 bars (${it.bars})`);
          if (bodies.length) assert.notEqual(bodies.at(-1).id, it.id, `${name} ${d}s repeated ${it.id}`);
          bodies.push(it);
        }
      }
      if (bodies.length) {
        assert.notEqual(bodies.at(-1).id, 'body4', `${name} ${d}s ended on body4`);
        const n1 = bodies.length === order.length ? order.length - 1 : Math.min(bodies.length, order.length);
        for (let k = 0; k < n1; k++) assert.equal(bodies[k].id, order[k], `${name} ${d}s first-round order at ${k}`);
        for (let k = 0; k < bodies.length - 1; k++) assert.equal(bodies[k].bars, byId[bodies[k].id].bars, `${name} ${d}s cut body not last`);
        if (hasIntro) assert.equal(bodies.at(-1).bars % 2, 0, `${name} ${d}s last body not even (${bodies.at(-1).bars})`);
      }
      const last = p.at(-1), gap = d - (last.at + last.bars * B);
      assert.equal(byId[last.id].role, 'end');
      if (d >= 3) {
        const cap = d >= 1 + B ? beat : B;
        assert.ok(gap >= 1 - 1e-9 && gap <= 1 + cap + 1e-9, `${name} ${d}s end gap ${gap} outside [1, ${1 + cap}]`);
        if (d >= 1 + beat) assert.ok(gap <= 1 + beat + 1e-9, `${name} ${d}s end gap ${gap} > 1 + beat`);
      }
    }
    const longBodies = plan(track, 1800).filter(x => byId[x.id].role === 'body').map(x => x.id);
    assert.deepEqual(longBodies.slice(0, 4), order);
    const patterns = new Set(longBodies.slice(4, -3).map((_, i) => longBodies.slice(4 + i, 8 + i).join(',')));
    assert.ok(patterns.size > 4, `${name} 1800s cycled in fixed order (${patterns.size})`);
  }
});

test('every section file of all six songs matches bars*barSeconds + tail and is not silent', { timeout: 60000 }, async () => {
  for (const name of SONGS) {
    const track = trackOf(name);
    await Promise.all(track.sections.map(async sec => {
      const buf = await run('ffmpeg', ['-v', 'error', ...input(path.join(MUSIC, name, sec.file)), '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-']);
      const pcm = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2);
      const secs = pcm.length / 2 / SR, want = sec.bars * track.barSeconds + (sec.role === 'end' ? 5.6 : 3.4);
      assert.ok(Math.abs(secs - want) < .05, `${name}/${sec.file} runs ${secs.toFixed(3)}s, expected ${want.toFixed(3)}s`);
      let sq = 0, peak = 0;
      for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); sq += v * v; if (v > peak) peak = v }
      assert.ok(peak > .1 && 10 * Math.log10(sq / pcm.length) > -35, `${name}/${sec.file} too quiet`);
    }));
  }
});

test('rendered music is deterministic, continuous above -50 dB, survives 1s-3s, and fills 19.6s within 2.2s', { timeout: 90000 }, async () => {
  await assert.rejects(() => music('chill', 10), e => SONGS.every(s => e.message.includes(s)));
  const a = await music('story', 14), b = await music('story', 14);
  assert.ok(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)));

  for (const [name, d] of [['drive', 1], ['calm', 1.8], ['reveal', 2.5]]) {
    const pcm = await music(name, d);
    assert.equal(pcm.length, Math.round(d * SR) * 2);
    assert.ok(pcm.some(v => Math.abs(v) > .05) && pcm.every(Number.isFinite), `${name} ${d}s invalid audio`);
  }

  for (const name of SONGS) {
    const pcm = await music(name, 19.6), win = Math.round(.05 * SR) * 2;
    let lastOver40 = 0;
    for (let i = 0; i + win <= pcm.length; i += win) {
      let w = 0; for (let k = i; k < i + win; k++) w += pcm[k] * pcm[k];
      if (10 * Math.log10(w / win + 1e-15) > -40) lastOver40 = (i + win) / 2 / SR;
    }
    assert.ok(19.6 - lastOver40 <= 2.2, `${name} 19.6s fell below -40 dB too early (${(19.6 - lastOver40).toFixed(2)}s left)`);
  }

  for (const [name, d] of [['calm', 3], ['drive', 18], ['grand', 19.6], ['story', 31], ['calm', 31], ['reveal', 47.3], ['bright', 60], ['grand', 180]]) {
    const pcm = await music(name, d), track = trackOf(name), p = plan(track, d), endAt = p.at(-1).at + p.at(-1).bars * track.barSeconds;
    assert.equal(pcm.length, Math.round(d * SR) * 2);
    let sq = 0, peak = 0, endPeak = 0;
    for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); sq += v * v; if (v > peak) peak = v }
    for (let i = pcm.length - Math.round(.05 * SR) * 2; i < pcm.length; i++) endPeak = Math.max(endPeak, Math.abs(pcm[i]));
    assert.ok(peak > .1 && 10 * Math.log10(sq / pcm.length) > -35, `${name} ${d}s too quiet`);
    assert.ok(endPeak < 1e-4, `${name} ${d}s end 0.05s peak=${endPeak}`);

    const step = Math.round(.05 * SR) * 2, win = Math.round(.5 * SR) * 2, activeEnd = Math.round(endAt * SR) * 2;
    for (let i = 0; i + win <= activeEnd; i += step) {
      let w = 0; for (let k = i; k < i + win; k++) w += pcm[k] * pcm[k];
      assert.ok(10 * Math.log10(w / win + 1e-15) > -50, `${name} ${d}s dropped below -50 dB at ${(i / 2 / SR).toFixed(2)}s`);
    }
    const slices = [];
    for (let i = 0; i + step <= pcm.length; i += step) { let w = 0; for (let k = i; k < i + step; k++) w += pcm[k] * pcm[k]; slices.push(10 * Math.log10(w / step + 1e-15)) }
    const first = slices.findIndex(v => v > -50), last = slices.findLastIndex(v => v > -50);
    assert.ok(first >= 0);
    let quiet = 0;
    for (let i = first; i <= last; i++) { quiet = slices[i] < -50 ? quiet + 1 : 0; assert.ok(quiet < 10, `${name} ${d}s silent >=0.5s in middle`) }
  }
});

test('music() called on two different songs at once does not mix their caches', { timeout: 60000 }, async () => {
  const sStory = await music('story', 24), sDrive = await music('drive', 24);
  await music('calm', 5); // evict so both decode in parallel next
  const [cStory, cDrive] = await Promise.all([music('story', 24), music('drive', 24)]);
  assert.ok(Buffer.from(cStory.buffer, cStory.byteOffset, cStory.byteLength).equals(Buffer.from(sStory.buffer, sStory.byteOffset, sStory.byteLength)), 'concurrent story corrupted');
  assert.ok(Buffer.from(cDrive.buffer, cDrive.byteOffset, cDrive.byteLength).equals(Buffer.from(sDrive.buffer, sDrive.byteOffset, sDrive.byteLength)), 'concurrent drive corrupted');
});

test('pickSong fits the four examples and every content type, and pick handles mixed fits.clip templates', () => {
  const want = {
    'bird-flock': ['razor-cut', 'drive'],
    'sun-and-wind': ['paper-stage', 'story'],
    'ai-review': ['riso-press', 'bright'],
    'paper-moon': ['woodblock', 'reveal'],
  };
  for (const [ex, [tpl, song]] of Object.entries(want)) {
    const s = load(path.resolve('examples', ex, 'script.json'));
    for (const fmt of ['wide', 'tall']) {
      const c = compile(s, fmt);
      assert.equal(pick(c.video, s.template || 'auto').template.id, tpl, `${ex} ${fmt} template`);
      assert.equal(pickSong(c.video, s.music).song, song, `${ex} ${fmt} song`);
    }
  }
  const flockTall = compile(load(path.resolve('examples/bird-flock/script.json')), 'tall').video;
  assert.equal(pick(flockTall).why, 'picture 72%, compare 28%');
  const withClipTpl = [...list(), { id: 'clip-note', name: 'Clip Note', about: 'x', fits: { clip: .4 } }];
  const pickedMixed = pick(flockTall, 'auto', withClipTpl);
  assert.equal(pickedMixed.template.id, 'razor-cut');
  assert.equal(pickedMixed.why, 'picture 72%, compare 28%');

  const v = (...s) => ({ scenes: s.map(([type, dur, x]) => ({ type, dur, ...x })) });
  assert.deepEqual(profile(v(['say', 5, { images: ['a.mp4'] }], ['say', 5, { images: ['b.jpg'] }])), { clip: .5, picture: .5 });
  assert.equal(pick(v(['hook', 3, { images: ['a.mp4'] }], ['say', 5, { images: ['b.mp4'] }])).template.id, 'razor-cut');
  assert.equal(pickSong(v(['doc', 8], ['say', 4])).song, 'calm');
  assert.equal(pickSong(v(['hook', 4], ['say', 6], ['say', 6])).song, 'grand');

  for (const name of ['calm', 'bright', 'drive', 'story', 'reveal', 'grand']) assert.equal(pickSong(v(['say', 4]), name).song, name);
  assert.equal(pickSong(v(['doc', 6]), 'auto').song, 'calm');
  assert.equal(pickSong(v(['say', 4]), false).song, null);
  assert.equal(pickSong(v(['say', 4]), { file: '/tmp/own.wav' }).song, '/tmp/own.wav');
  assert.throws(() => pickSong(v(['say', 4]), 'chill'), e => SONGS.every(s => e.message.includes(s)));
});

test('sound.song must be a built-in song name in check and songFor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-s-'));
  try {
    const f = path.join(dir, 'bad.json'); fs.writeFileSync(f, JSON.stringify({ title: 't', music: 'chill', scenes: [{ type: 'say', lines: ['a'] }] }));
    assert.throws(() => load(f), e => e instanceof ScriptError && SONGS.every(s => e.message.includes(s)));

    const badTpl = path.join(dir, 'bad-tpl'); fs.mkdirSync(badTpl);
    fs.writeFileSync(path.join(badTpl, 'template.json'), JSON.stringify({ name: 'B', about: 'b', fits: { talk: 1 }, sound: { song: 'bgm.mp3', cut: 'none' } }));
    fs.writeFileSync(path.join(badTpl, 'template.html'), `<body><script src="data/video.js"></script><script>window.STAGE={width:1080,height:1920,duration:3,scenes:[],ready:1,seek(){},texts(){return[{text:'a',x:200,y:400,w:200,h:60}]}}</script>`);
    const ok = path.join(dir, 'ok.json'); fs.writeFileSync(ok, JSON.stringify({ title: 't', music: 'auto', scenes: [{ type: 'say', dur: 3, lines: ['큰 이야기'] }] }));
    const sc = load(ok), comp = compile(sc, 'tall');
    assert.throws(() => songFor(sc, comp.video, { sound: { song: 'bgm.mp3', cut: 'none' } }), e => SONGS.every(s => e.message.includes(s)));
    await assert.rejects(() => check({ template: { dir: badTpl, sound: { song: 'bgm.mp3', cut: 'none' } }, comp, format: 'tall', cache: path.join(dir, 'c0') }), e => SONGS.every(s => e.message.includes(s)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
});

test('load and check reject scripts over 1 hour per format, including spoofed voice length without dur', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-len-'));
  try {
    const many = path.join(dir, 'many.json');
    fs.writeFileSync(many, JSON.stringify({ title: 't', scenes: Array.from({ length: 61 }, () => ({ type: 'say', dur: 60, lines: ['a'] })) }));
    assert.throws(() => load(many), e => e instanceof ScriptError && /3600|1 hour|hour/i.test(e.message));
    const ck = spawnSync(process.execPath, [path.resolve('bin/cli.mjs'), 'check', many], { encoding: 'utf8' });
    assert.notEqual(ck.status, 0); assert.match(ck.stderr, /3600|1 hour|hour/i);

    const ogg = path.join(dir, 'spoof.ogg');
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=440:d=0.2', '-c:a', 'libopus', ogg]).status, 0);
    const ob = fs.readFileSync(ogg), pg = ob.lastIndexOf('OggS');
    ob.writeBigInt64LE(48000n * 3700n, pg + 6); ob.writeUInt32LE(0, pg + 22);
    let crc = 0; for (let k = pg; k < ob.length; k++) { crc ^= ob[k] << 24; for (let bit = 0; bit < 8; bit++) crc = (crc & 0x80000000) ? ((crc << 1) ^ 0x04c11db7) : (crc << 1) }
    ob.writeUInt32LE(crc >>> 0, pg + 22); fs.writeFileSync(ogg, ob);
    const spoof = path.join(dir, 'spoof.json'); fs.writeFileSync(spoof, JSON.stringify({ title: 't', scenes: [{ type: 'say', lines: ['a'], voice: 'spoof.ogg' }] }));
    assert.throws(() => load(spoof), e => e instanceof ScriptError && /3600|1 hour|hour/i.test(e.message));
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
});

test('clipFrames runs at most 4 ffmpeg extractions at once', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-cf-'));
  try {
    const clip = path.join(dir, 'src.mp4');
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=160x160:r=30:d=3', '-pix_fmt', 'yuv420p', clip]).status, 0);
    const clips = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`clip-${i}.jpg`, { file: clip, from: i * .1, speed: 1, start: 0, dur: 1.5 }]));
    const cDir = path.join(dir, 'cache'), clipsCache = path.join(cDir, 'clips');
    let maxRunning = 0;
    const timer = setInterval(() => {
      if (!fs.existsSync(clipsCache)) return;
      const running = fs.readdirSync(clipsCache).filter(n => n.endsWith('.' + process.pid)).length;
      if (running > maxRunning) maxRunning = running;
    }, 5);
    let got;
    try { got = await clipFrames(clips, cDir) } finally { clearInterval(timer) }
    assert.equal(Object.keys(got).length, 8);
    assert.ok(maxRunning >= 1 && maxRunning <= 4, `expected <=4 concurrent ffmpeg, saw ${maxRunning}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
});

test('CLI announces the song in check and make, and uses that one song for both wide and tall', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-cli-'));
  try {
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', path.join(dir, 'p.png')]).status, 0);
    const ok = path.join(dir, 'ok.json'); fs.writeFileSync(ok, JSON.stringify({ title: 't', music: 'auto', scenes: [{ type: 'say', dur: 3, lines: ['큰 이야기'] }] }));
    const ck = spawnSync(process.execPath, [path.resolve('bin/cli.mjs'), 'check', ok, '-f', 'tall'], { encoding: 'utf8' });
    assert.equal(ck.status, 0, ck.stdout + ck.stderr);
    assert.match(ck.stdout, /template\s+\S+ \(.+\)\r?\nmusic\s+grand \(talk 100%\)/);

    const flip = path.join(dir, 'flip.json');
    fs.writeFileSync(flip, JSON.stringify({
      title: '비율 뒤집기',
      scenes: [
        { type: 'compare', items: [{ label: '전', image: 'p.png' }, { label: '후', image: 'p.png' }] },
        { type: 'say', lines: ['가나다라마바사아자차카타파하거너더러'] },
      ],
    }));
    const flipScript = load(flip), wComp = compile(flipScript, 'wide'), tComp = compile(flipScript, 'tall');
    assert.notEqual(pickSong(wComp.video).song, pickSong(tComp.video).song);
    const outDir = path.join(dir, 'out-flip');
    const mk = spawnSync(process.execPath, [path.resolve('bin/cli.mjs'), 'make', flip, '-o', outDir, '-j', '2'], { encoding: 'utf8' });
    assert.equal(mk.status, 0, mk.stdout + mk.stderr);
    const said = (mk.stdout.match(/^music\s+(\S+)/m) || [])[1];
    assert.equal(said, pickSong(wComp.video).song);
    const corr = (a, b) => {
      const n = Math.min(a.length, b.length); let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i < n; i += 8) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i] }
      return ab / Math.sqrt(aa * bb);
    };
    const chunksDir = path.join(outDir, '.cache', 'chunks'), chunkFolders = fs.readdirSync(chunksDir);
    assert.equal(chunkFolders.length, 2);
    for (const cf of chunkFolders) {
      const raw = fs.readFileSync(path.join(chunksDir, cf, 'sound.f32'));
      const bed = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2);
      const dur = bed.length / 2 / SR;
      const wantPcm = await music(said, dur), wrongPcm = await music(pickSong(tComp.video).song, dur);
      assert.ok(corr(bed, wantPcm) > corr(bed, wrongPcm) + .5, `chunk ${cf} did not get CLI song ${said}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
});
