// Draws the four recordings of this example: a real flocking simulation, one rule added at a time.
// Two helpers keep the birds on screen and are not among the three rules: the edges turn them back, and with rule three a weak pull holds the flock near the middle.
// node examples/bird-flock/make-clips.mjs
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import path from 'node:path';
import { findBrowser } from '../../src/stage.mjs';
const W = 1600, H = 1200, SECONDS = 9, here = import.meta.dirname;
const CLIPS = { apart: { apart: 1 }, along: { apart: 1, along: 1 }, flock: { apart: 1, along: 1, together: 1 }, hawk: { apart: 1, along: 1, together: 1, hawk: 1 } };

function setup({ W, H, rules }) {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const c = document.querySelector('canvas').getContext('2d'), N = 230, hawk = { x: -500, y: 300, vx: 11, vy: 0 };
  const birds = Array.from({ length: N }, () => { const a = rnd() * 6.283; return { x: 150 + rnd() * (W - 300), y: 120 + rnd() * 760, vx: Math.cos(a) * 4, vy: Math.sin(a) * 3, p: rnd() * 6.283, size: 8 + rnd() * 5 } });
  const ridge = (y, h, k, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 8) c.lineTo(x, y + Math.sin(x / 210 + k) * h + Math.sin(x / 83 + k * 3) * h * .35); c.lineTo(W, H); c.fill() };
  const bird = (x, y, a, size, flap, color) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = color; c.beginPath(); c.moveTo(size * 1.1, 0); c.quadraticCurveTo(size * .7, -size * .2, size * .3, -size * .2); c.quadraticCurveTo(size * .2, -size * flap, -size * .7, -size * 2.1 * flap); c.quadraticCurveTo(-size * .35, -size * .8 * flap, -size * .35, -size * .16); c.lineTo(-size * 1.3, -size * .3); c.lineTo(-size * 1.1, 0); c.lineTo(-size * 1.3, size * .3); c.lineTo(-size * .35, size * .16); c.quadraticCurveTo(-size * .35, size * .8 * flap, -size * .7, size * 2.1 * flap); c.quadraticCurveTo(size * .2, size * flap, size * .3, size * .2); c.quadraticCurveTo(size * .7, size * .2, size * 1.1, 0); c.fill(); c.restore() };
  const move = n => {
    if (rules.hawk) { // aims at the middle of the flock until it has passed through
      const mx = birds.reduce((a, b) => a + b.x, 0) / N, my = birds.reduce((a, b) => a + b.y, 0) / N, d = Math.hypot(mx - hawk.x, my - hawk.y);
      if (!hawk.gone) { hawk.vx += ((mx - hawk.x) / d * 11 - hawk.vx) * .12; hawk.vy += ((my - hawk.y) / d * 11 - hawk.vy) * .12; if (d < 60) hawk.gone = 1 }
      hawk.x += hawk.vx; hawk.y += hawk.vy;
    }
    for (const b of birds) {
      let ax = 0, ay = 0, mx = 0, my = 0, cx = 0, cy = 0, near = 0;
      for (const o of birds) { if (o === b) continue; const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy); if (d < 30 + b.size * 1.6) { ax -= dx / (d + 1) * .5; ay -= dy / (d + 1) * .5 } if (d < 130) { mx += o.vx; my += o.vy; cx += dx; cy += dy; near++ } }
      if (near && rules.along) { ax += (mx / near - b.vx) * .09; ay += (my / near - b.vy) * .09 }
      if (near && rules.together) { ax += cx / near * .0035; ay += cy / near * .0035; ax += (W / 2 + Math.sin(b.p) * 200 - b.x) * .0005; ay += (480 + Math.cos(b.p * 3) * 120 - b.y) * .0007 }
      if (b.x < 170) ax += .28; if (b.x > W - 170) ax -= .28; if (b.y < 140) ay += .28; if (b.y > 820) ay -= .28;
      if (rules.hawk) { const dx = b.x - hawk.x, dy = b.y - hawk.y, d = Math.hypot(dx, dy); if (d < 250) { ax += dx / d * 1.9; ay += dy / d * 1.9 } }
      b.vx += ax; b.vy += ay; const v = Math.hypot(b.vx, b.vy), k = Math.min(Math.max(v, 4), rules.hawk ? 10 : 7.5) / v; b.vx *= k; b.vy *= k;
    }
    for (const b of birds) { b.x += b.vx; b.y += b.vy }
  };
  const draw = n => {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#5f7f96'); g.addColorStop(.55, '#e9b98a'); g.addColorStop(.85, '#f3d9a8'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff1cf'; c.beginPath(); c.arc(W * .62, 820, 74, 0, 7); c.fill();
    ridge(960, 34, 1, '#b98567'); ridge(1040, 26, 4, '#6f5350'); ridge(1120, 16, 8, '#33303a');
    for (const b of birds) bird(b.x, b.y, Math.atan2(b.vy, b.vx), b.size, .45 + .55 * Math.abs(Math.sin(n * .28 + b.p)), '#1d222c');
    if (rules.hawk) bird(hawk.x, hawk.y, Math.atan2(hawk.vy, hawk.vx), 46, .9 + .1 * Math.sin(n * .1), '#8c2a1c');
  };
  for (let i = 0; i < (rules.hawk ? 260 : rules.along ? 130 : 30); i++) { const h = rules.hawk; rules.hawk = 0; move(0); rules.hawk = h }
  window.frame = n => { move(n); draw(n); return document.querySelector('canvas').toDataURL('image/jpeg', .95).split(',')[1] };
}

const browser = await chromium.launch({ executablePath: findBrowser() });
await Promise.all(Object.entries(CLIPS).map(async ([name, rules]) => {
  const page = await browser.newPage(); await page.setContent(`<canvas width=${W} height=${H}></canvas>`); await page.evaluate(setup, { W, H, rules });
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '29', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(here, name + '.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok, no) => { ff.on('error', no); ff.on('close', c => c ? no(Error('ffmpeg ' + c)) : ok()) });
  for (let n = 0; n < SECONDS * 30; n++) if (!ff.stdin.write(Buffer.from(await page.evaluate(n => frame(n), n), 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  ff.stdin.end(); await done; console.log(name);
}));
await browser.close();
