import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { load, compile, readingTime, ScriptError } from '../src/script.mjs'; import { pick, profile, list } from '../src/pick.mjs'; import { chapters, publish } from '../src/publish.mjs'; import { soundtrack } from '../src/sound.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-')), put = o => { const f = path.join(dir, Math.random().toString(36).slice(2) + '.json'); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); return f };
const errors = o => { try { load(put(o)); return [] } catch (e) { assert.ok(e instanceof ScriptError, e.stack); return e.list } };
test('every mistake in a script is named at once', () => {
  const e = errors({ scenes: [{ type: 'hok' }, { type: 'say' }, { type: 'numbers', items: [{ value: '10' }] }, { type: 'say', lines: ['a'], images: ['nope.mp4'] }, { type: 'say', lines: ['a'], dur: 0 }] }).join('\n');
  for (const s of ['title: missing', 'scene 1: type must', 'scene 2: needs "lines"', 'value must be a number', 'file not found: nope.mp4', 'dur must be']) assert.match(e, new RegExp(s));
});
test('broken input is a script error, not a crash', () => { for (const s of ['{', '[]', 'null', '"x"', '{"title":"a"}', '{"title":"a","scenes":[null]}']) assert.ok(errors(s).length) });
test('scenes meant for one format stay out of the other', () => { const s = load(put({ title: 't', thumbnail: { lines: ['큰 글'] }, scenes: [{ type: 'say', lines: ['a'] }, { type: 'say', lines: ['b'], in: 'wide' }] })); assert.equal(compile(s, 'wide').video.scenes.length, 2); assert.equal(compile(s, 'tall').video.scenes.length, 1); assert.equal(s.thumb.type, 'hook') });
test('longer text stays longer', () => { const a = readingTime({ type: 'say', lines: ['짧은 말'] }, 'tall'), b = readingTime({ type: 'say', lines: ['이 문장은 앞의 것보다 훨씬 길어서', '읽는 데 시간이 더 걸려요'] }, 'tall'); assert.ok(b > a) });
test('the template follows the content', () => {
  const v = (...s) => ({ scenes: s.map(([type, dur, x]) => ({ type, dur, ...x })) }), pic = { images: ['a.jpg'] };
  assert.equal(pick(v(['steps', 8], ['doc', 6], ['say', 3])).template.id, 'riso-press'); assert.equal(pick(v(['hook', 3, pic], ['say', 4, pic], ['say', 4, pic])).template.id, 'razor-cut');
  assert.equal(pick(v(['quote', 4], ['say', 4], ['say', 4, pic])).template.id, 'paper-stage'); assert.equal(pick(v(['numbers', 5], ['numbers', 5], ['say', 4])).template.id, 'woodblock');
  assert.throws(() => pick(v(['say', 3]), 'nope'), /There are: /); assert.equal(Object.values(profile(v(['say', 3], ['quote', 1], ['outro', 9]))).reduce((a, b) => a + b), 1); assert.equal(list().length, 4);
});
test('chapters keep YouTube rules', () => {
  const s = [['가', 4], ['나', 12], ['다', 5], ['라', 15], ['마', 12]].map(([label, dur]) => ({ type: 'say', label, dur })), c = chapters(s, 48);
  assert.equal(c[0].stamp, '0:00'); assert.ok(c.length >= 3); c.forEach((q, i) => assert.ok((c[i + 1]?.t ?? 48) - q.t >= 10, JSON.stringify(c)));
  assert.deepEqual(chapters(s.slice(0, 2), 16), []);
});
test('publish warns about what YouTube refuses', () => { const w = publish({ title: 'a'.repeat(101) + '<b>', publish: {} }, 'wide', [], 0).warn.join(); assert.match(w, /cuts at 100/); assert.match(w, /refuses/) });
test('sound is repeatable, not silent and never clips badly', () => { const a = soundtrack(6, [2, 4]), b = soundtrack(6, [2, 4]); assert.ok(a.equals(b)); assert.equal(a.length, 6 * 48000 * 8); const f = new Float32Array(a.buffer, a.byteOffset, a.length / 4); const m = f.reduce((n, v) => Math.max(n, Math.abs(v)), 0); assert.ok(m > .1 && m < 2, String(m)) });
