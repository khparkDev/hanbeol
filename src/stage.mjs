// Serves one template + one compiled script on localhost and opens it in headless Chromium.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
import { spawn } from 'node:child_process'; import { chromium } from 'playwright-core';
import { FORMATS, FPS } from './script.mjs';
const FONTS = path.resolve(import.meta.dirname, '../fonts');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

export function run(cmd, args, input) {
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true }); let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err = (err + d).slice(-4000));
    p.on('error', e => no(e.code === 'ENOENT' ? Error(`${cmd} is not installed or not on PATH`) : e)); p.on('close', c => c ? no(Error(`${cmd} failed (${c}): ${err.trim()}`)) : ok(out));
    if (input) { p.stdin.on('error', () => { }); p.stdin.end(input) }
  });
}

/** Recorded clips become numbered stills: exact frames, any order, no <video> seeking. Cached by content. */
export async function clipFrames(clips, cache) {
  const table = {};
  await Promise.all(Object.entries(clips).map(async ([name, c]) => {
    const st = fs.statSync(c.file), key = crypto.createHash('sha1').update([c.file, st.size, st.mtimeMs, c.from, c.speed, c.dur, FPS].join('|')).digest('hex').slice(0, 16), dir = path.join(cache, 'clips', key);
    if (!fs.existsSync(path.join(dir, 'done'))) {
      fs.mkdirSync(dir, { recursive: true });
      await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.from), '-t', String(c.dur * c.speed + .2), '-i', c.file, '-an', '-vf', `setpts=(PTS-STARTPTS)/${c.speed},fps=${FPS},scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease`, '-q:v', '2', path.join(dir, '%06d.jpg')]);
      fs.writeFileSync(path.join(dir, 'done'), '');
    }
    const n = fs.readdirSync(dir).length - 1; if (n < 1) throw Error(`${c.file}: no picture at ${c.from}s, is the start past the end?`);
    table[name] = { dir, n, start: c.start, short: n < c.dur * FPS - 3 ? Math.round((c.dur - n / FPS) * 10) / 10 : 0, file: c.file };
  }));
  return table;
}

export async function serve(template, comp, frames) {
  const js = 'window.VIDEO = ' + JSON.stringify(comp.video).replace(/</g, '\\u003c') + ';\n';
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), base = path.basename(p), sub = p.split('/')[1]; let file, body;
    if (p === '/template.html') file = path.join(template.dir, 'template.html');
    else if (sub === 'data') body = js;
    else if (sub === 'fonts') file = path.join(FONTS, base);
    else if (sub === 'media') file = comp.media[base] || (frames[base] && path.join(frames[base].dir, '000001.jpg'));
    else if (sub === 'clips') { const [, , name, k] = p.split('/'); if (frames[name] && /^\d{6}\.jpg$/.test(k)) file = path.join(frames[name].dir, k) }
    if (body) { r.writeHead(200, { 'content-type': MIME['.js'] }); return r.end(body) }
    if (!file || !fs.existsSync(file)) { r.writeHead(404); return r.end() }
    r.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'max-age=3600' }); fs.createReadStream(file).pipe(r);
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => { srv.close(); srv.closeAllConnections() } };
}

export function findBrowser() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try { if (fs.existsSync(chromium.executablePath())) return chromium.executablePath() } catch { }
  const root = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/ms-playwright') : path.join(os.homedir(), '.cache/ms-playwright');
  const hunt = (d, n = 0) => n > 5 || !fs.existsSync(d) ? [] : fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? hunt(path.join(d, e.name), n + 1) : /^(chrome-headless-shell|headless_shell)(\.exe)?$/.test(e.name) ? [path.join(d, e.name)] : []);
  const got = hunt(root).sort().at(-1); if (got) return got;
  const usual = { win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'], darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'], linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'] }[process.platform] || [];
  const c = usual.find(f => fs.existsSync(f)); if (c) return c;
  throw Error('No Chromium found. Run: npx playwright-core install chromium-headless-shell   (or set CHROME_PATH)');
}

/** One browser process with the template ready. seek() also puts the right clip frame into every <img>. */
export async function open(url, format, frames = {}) {
  const { width, height } = FORMATS[format], browser = await chromium.launch({ executablePath: findBrowser(), args: ['--mute-audio', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-checker-imaging'] });
  const page = await browser.newPage({ viewport: { width, height } }), problems = [];
  page.on('pageerror', e => problems.push('error: ' + e.message.slice(0, 200))); page.on('console', m => m.type() === 'error' && problems.push('console: ' + m.text().slice(0, 200)));
  page.on('request', q => { if (!q.url().startsWith(url) && !/^(data|blob):/.test(q.url())) problems.push('outside request: ' + q.url().slice(0, 120)) });
  try {
    await page.goto(`${url}/template.html?data=video&format=${format}`);
    const table = Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, { n: f.n, start: f.start }]));
    await page.evaluate(async ([table, FPS]) => {
      if (!window.STAGE) throw Error('template has no window.STAGE');
      await Promise.race([STAGE.ready, new Promise((_, no) => setTimeout(() => no(Error('STAGE.ready took over 25 s')), 25000))]);
      window.__go = async t => {
        await STAGE.seek(t); const wait = [];
        for (const im of document.images) {
          const name = im.dataset.clip || (im.dataset.clip = (im.src.match(/\/media\/(clip-[0-9a-f]+\.jpg)$/) || [])[1] || '-'); const c = table[name]; if (!c) continue;
          const k = Math.max(1, Math.min(c.n, Math.floor((t - c.start) * FPS + 1.001))), src = `/clips/${name}/${String(k).padStart(6, '0')}.jpg`;
          if (!im.src.endsWith(src)) { im.src = src; wait.push(im.decode()) }
        }
        await Promise.all(wait);
      };
      await window.__go(0);
    }, [table, FPS]);
  } catch (e) { await browser.close(); throw Error([e.message, ...problems].join('\n')) }
  const cdp = await page.context().newCDPSession(page);
  return {
    page, problems, seek: t => page.evaluate(t => window.__go(t), t),
    shot: async (quality = 93) => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true })).data, 'base64'), close: () => browser.close(),
  };
}
