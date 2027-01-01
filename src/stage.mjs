// Serves one template + one compiled script on localhost and opens it in headless Chromium.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto';
import { spawn } from 'node:child_process'; import { chromium } from 'playwright-core';
import { FORMATS, FPS, input } from './script.mjs';
const FONTS = path.resolve(import.meta.dirname, '../fonts');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

const children = new Set, half = new Set; process.on('exit', () => { for (const p of children) p.kill(); for (const d of half) try { fs.rmSync(d, { recursive: true, force: true }) } catch { } });
for (const g of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(g, () => process.exit(1));
/** Remember a child process so that it never outlives this one. */
export const track = p => { children.add(p); p.on('close', () => children.delete(p)); return p };

export function run(cmd, args, feed) {
  return new Promise((ok, no) => {
    const p = track(spawn(cmd, args, { stdio: [feed ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true })); const out = []; let err = '';
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => err = (err + d).slice(-4000));
    p.on('error', e => no(e.code === 'ENOENT' ? Error(`${cmd} is not installed or not on PATH`) : e)); p.on('close', c => c ? no(Error(`${cmd} failed (${c}): ${err.trim()}`)) : ok(Buffer.concat(out)));
    if (feed) { p.stdin.on('error', () => { }); p.stdin.end(feed) }
  });
}

/** Recorded clips become numbered stills: exact frames, any order, no <video> seeking. Cached by content. */
const making = new Map, waiting = []; let running = 0;
const gate = async fn => { if (running >= 4) await new Promise(r => waiting.push(r)); running++; try { return await fn() } finally { running--; waiting.shift()?.() } };
export async function clipFrames(clips, cache) {
  const got = await Promise.allSettled(Object.entries(clips).map(async ([name, c]) => {
    const st = fs.statSync(c.file), key = crypto.createHash('sha1').update([c.file, st.size, st.mtimeMs, c.from, c.speed, c.dur, FPS].join('|')).digest('hex').slice(0, 16), dir = path.join(cache, 'clips', key);
    if (!fs.existsSync(dir)) {
      if (!making.has(dir)) making.set(dir, gate(async () => { // written aside, then renamed: a folder that exists is complete
        if (fs.existsSync(dir)) return;
        const tmp = `${dir}.${process.pid}`; fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); half.add(tmp);
        try {
          await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.from), '-t', String(c.dur * c.speed + .2), ...input(c.file), '-an', '-vf', `setpts=(PTS-STARTPTS)/${c.speed},fps=${FPS},scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease`, '-q:v', '2', path.join(tmp.replaceAll('%', '%%'), '%06d.jpg')]);
          if (!fs.readdirSync(tmp).length) throw Error(`${c.file}: no picture at ${c.from}s, is the start past the end?`);
          try { fs.renameSync(tmp, dir) } catch (e) { if (!fs.existsSync(dir)) throw e }
        } finally { fs.rmSync(tmp, { recursive: true, force: true }); half.delete(tmp) }
      }).finally(() => making.delete(dir)));
      await making.get(dir);
    }
    const n = fs.readdirSync(dir).length;
    return [name, { dir, n, start: c.start, short: n < c.dur * FPS - 3 ? Math.round((c.dur - n / FPS) * 10) / 10 : 0, file: c.file }];
  }));
  for (const r of got) if (r.status === 'rejected') throw r.reason; // only after every ffmpeg has finished
  return Object.fromEntries(got.map(r => r.value));
}

/** Runs in the page: __go(t) draws the moment t and puts the right clip frame into every <img>. */
const player = frames => `window.__clips = ${JSON.stringify(Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, { n: f.n, start: f.start }])))};
window.__go = async t => {
  await STAGE.seek(t + 1e-6); const wait = []; // a hair later: a scene's first frame is never the scene before
  for (const im of document.images) {
    const name = (im.src.match(/\\/(?:media|clips)\\/(clip-[0-9a-f]+\\.jpg)/) || [])[1], c = name && __clips[name]; if (!c) continue;
    const k = Math.max(1, Math.min(c.n, Math.floor((t - c.start) * ${FPS} + 1.001))), src = '/clips/' + name + '/' + String(k).padStart(6, '0') + '.jpg';
    if (!im.src.endsWith(src)) { im.src = src; wait.push(im.decode()) }
  }
  await Promise.all(wait);
};`;
const PREVIEW = `<!doctype html><meta charset=utf-8><title>preview</title><style>body{margin:0;background:#191816;color:#eee;font:15px system-ui;height:100vh;display:flex;flex-direction:column}#box{flex:1;position:relative;overflow:hidden}iframe{border:0;position:absolute;transform-origin:0 0}#bar{display:flex;gap:12px;align-items:center;padding:10px 16px}#at{flex:1}button{font:inherit;padding:6px 14px}</style>
<div id=box><iframe id=f title="video"></iframe></div><div id=bar><button id=go disabled>Play</button><input id=at type=range min=0 step=any value=0 disabled aria-label="time"><output id=o>0.0</output></div><script>
const fmt='%FORMAT%',W=fmt==='tall'?1080:1920,H=fmt==='tall'?1920:1080;let t=0,on=false,last=0,busy=false,again=false;
f.width=W;f.height=H;f.src='/template.html?data=video&format='+fmt;
const fit=()=>{const k=Math.min(box.clientWidth/W,box.clientHeight/H);f.style.transform='scale('+k+')';f.style.left=(box.clientWidth-W*k)/2+'px';f.style.top=(box.clientHeight-H*k)/2+'px'};onresize=fit;fit();
const draw=async()=>{if(busy){again=true;return}busy=true;try{do{again=false;await f.contentWindow.__go(t)}while(again&&!on)}finally{busy=false}at.value=t;o.value=t.toFixed(1)};
f.onload=async()=>{const w=f.contentWindow,s=f.contentDocument.createElement('script');s.src='/clip.js';s.onload=async()=>{await w.STAGE.ready;at.max=w.STAGE.duration;go.disabled=at.disabled=false;draw()};f.contentDocument.body.append(s)};
const tick=n=>{if(!on)return;t+=(n-last)/1000;last=n;if(t>=+at.max){t=0}draw();requestAnimationFrame(tick)};
go.onclick=()=>{on=!on;go.textContent=on?'Pause':'Play';if(on){last=performance.now();requestAnimationFrame(tick)}};at.oninput=()=>{if(at.disabled)return;t=Math.min(Math.round(at.value*30),Math.ceil(at.max*30)-1)/30;draw()};
</script>`;

export async function serve(template, comp, frames) {
  const js = 'window.VIDEO = ' + JSON.stringify(comp.video).replace(/</g, '\\u003c') + ';\n';
  const has = (o, k) => Object.hasOwn(o, k) ? o[k] : null, HEAD = { 'content-security-policy': "default-src 'self' data: blob: 'unsafe-inline'; frame-ancestors 'self'", 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff' };
  const srv = http.createServer((q, r) => {
    const end = (code, type, body) => { r.writeHead(code, { ...HEAD, 'content-type': type || 'text/plain' }); r.end(body) }; let p;
    if (!['127.0.0.1', 'localhost'].some(h => q.headers.host === `${h}:${srv.address().port}`)) return end(403);
    try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname) } catch { return end(400) }
    const [, sub, name, k] = p.split('/'), base = path.basename(p); let file;
    if (p === '/') return end(200, MIME['.html'], PREVIEW.replace('%FORMAT%', comp.format)); if (p === '/clip.js') return end(200, MIME['.js'], player(frames)); if (sub === 'data') return end(200, MIME['.js'], js);
    if (p === '/template.html') file = path.join(template.dir, 'template.html');
    else if (sub === 'fonts' && /^[\w.-]+\.(ttf|woff2)$/.test(base)) file = path.join(FONTS, base);
    else if (sub === 'media') { const c = has(frames, base); file = has(comp.media, base) || (c && path.join(c.dir, '000001.jpg')) }
    else if (sub === 'clips' && /^\d{6}\.jpg$/.test(k || '')) { const c = has(frames, name); file = c && path.join(c.dir, k) }
    if (!file) return end(404);
    const st = fs.createReadStream(file); st.on('error', () => r.headersSent ? r.destroy() : end(404));
    st.on('open', () => { r.writeHead(200, { ...HEAD, ...(sub === 'media' && { 'content-security-policy': "sandbox; default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'" }), 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'max-age=3600' }); st.pipe(r) }); r.on('close', () => st.destroy());
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => { srv.close(); srv.closeAllConnections() } };
}

export function findBrowser() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try { if (fs.existsSync(chromium.executablePath())) return chromium.executablePath() } catch { }
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/ms-playwright') : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'ms-playwright'));
  const hunt = (d, n = 0) => n > 5 || !fs.existsSync(d) ? [] : fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? hunt(path.join(d, e.name), n + 1) : /^(chrome-headless-shell|headless_shell)(\.exe)?$/.test(e.name) ? [path.join(d, e.name)] : []);
  const got = hunt(root).sort().at(-1); if (got) return got;
  const usual = { win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'], darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'], linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'] }[process.platform] || [];
  const c = usual.find(f => fs.existsSync(f)); if (c) return c;
  throw Error('No Chromium found. Run: npx playwright-core install chromium-headless-shell   (or set CHROME_PATH)');
}

/** One browser process with the template ready. It can reach this server and nothing else. */
export async function open(url, format, frames = {}) {
  const { width, height } = FORMATS[format], browser = await chromium.launch({ executablePath: findBrowser(), args: ['--mute-audio', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-checker-imaging', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
  const problems = []; let page, cdp;
  try {
    page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => problems.push('error: ' + e.message.slice(0, 200))); page.on('console', m => m.type() === 'error' && problems.push('console: ' + m.text().slice(0, 200)));
    page.on('request', q => { if (!q.url().startsWith(url) && !/^(data|blob):/.test(q.url())) problems.push('outside request: ' + q.url().slice(0, 120)) });
    await page.goto(`${url}/template.html?data=video&format=${format}`);
    await page.addScriptTag({ url: '/clip.js' });
    await page.evaluate(async () => {
      if (!window.STAGE) throw Error('template has no window.STAGE');
      await Promise.race([STAGE.ready, new Promise((_, no) => setTimeout(() => no(Error('STAGE.ready took over 25 s')), 25000))]);
      await window.__go(0);
    });
    cdp = await page.context().newCDPSession(page);
  } catch (e) { await browser.close(); throw Error([e.message, ...problems].join('\n')) }
  return {
    page, problems, seek: t => page.evaluate(t => window.__go(t), t),
    shot: async (quality = 93) => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true })).data, 'base64'), close: () => browser.close(),
  };
}
