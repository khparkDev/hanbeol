// Looks at the finished picture the way a viewer would: text that is cut, hidden, tiny, or a frame that stands still.
import { FORMATS } from './script.mjs'; import { open, serve, clipFrames } from './stage.mjs';
export async function check({ template, comp, format, cache }) {
  const { width: W, height: H } = FORMATS[format], tall = format === 'tall', frames = await clipFrames(comp.clips, cache), srv = await serve(template, comp, frames), bad = [];
  let s;
  try {
    s = await open(srv.url, format, frames);
    const st = await s.page.evaluate(() => ({ w: STAGE.width, h: STAGE.height, d: STAGE.duration, scenes: STAGE.scenes.map(({ id, start, end }) => ({ id, start, end })) }));
    if (st.w !== W || st.h !== H) bad.push(`size is ${st.w}x${st.h}`); if (Math.abs(st.d - comp.duration) > .05) bad.push(`runs ${st.d}s, the script asks ${comp.duration}s`);
    const rows = await s.page.evaluate(async d => { const o = []; for (let t = 0; t < d; t += .1) { await STAGE.seek(t); o.push([t, STAGE.texts(t)]) } return o }, comp.duration);
    const seen = new Map, note = (k, t) => seen.set(k, [...(seen.get(k) || []), t]); let gap = 0, worst = [0, 0];
    for (const [t, all] of rows) {
      const tx = all.filter(q => String(q.text || '').trim()); gap = tx.length ? 0 : gap + .1; if (gap > worst[0]) worst = [gap, t];
      tx.forEach((q, i) => {
        const n = `"${String(q.text).slice(0, 18)}"`; if (q.x < -2 || q.y < -2 || q.x + q.w > W + 2 || q.y + q.h > H + 2) note(`off screen: ${n}`, t);
        else if (tall && (q.x + q.w > W - 128 || q.y + q.h > H - 338 || q.y < 148)) note(`under the Shorts buttons: ${n}`, t); if (q.h < (tall ? 34 : 26)) note(`too small: ${n}`, t);
        for (const o of tx.slice(i + 1)) { const x = Math.min(q.x + q.w, o.x + o.w) - Math.max(q.x, o.x), y = Math.min(q.y + q.h, o.y + o.h) - Math.max(q.y, o.y); if (x > 8 && y > .3 * Math.min(q.h, o.h)) note(`overlap: ${n} and "${String(o.text).slice(0, 18)}"`, t) }
      });
    }
    if (worst[0] > .35) bad.push(`no text for ${worst[0].toFixed(1)}s around ${worst[1].toFixed(1)}s`);
    for (const [k, v] of seen) if (v.length >= 6) bad.push(`${k} (${v[0].toFixed(1)}-${v.at(-1).toFixed(1)}s)`);
    for (const c of st.scenes) { // does the middle of the scene move?
      const mid = (c.start + c.end) / 2, a = [mid - .5, mid + .5], shots = []; for (const t of a) { await s.seek(t); shots.push((await s.shot(70)).toString('base64')) }
      const moved = await s.page.evaluate(async ([a, b]) => { const px = await Promise.all([a, b].map(async q => { const i = new Image; i.src = 'data:image/jpeg;base64,' + q; await i.decode(); const c = new OffscreenCanvas(180, 180), x = c.getContext('2d'); x.drawImage(i, 0, 0, 180, 180); return x.getImageData(0, 0, 180, 180).data })); let n = 0; for (let k = 0; k < px[0].length; k += 4) if (Math.abs(px[0][k] - px[1][k]) + Math.abs(px[0][k + 1] - px[1][k + 1]) + Math.abs(px[0][k + 2] - px[1][k + 2]) > 18) n++; return n / 32400 }, shots);
      if (moved < .005) bad.push(`"${c.id}" stands still (${(moved * 100).toFixed(1)}% of the picture moves in a second)`);
    }
    return { bad: [...new Set([...s.problems, ...bad])] };
  } finally { await s?.close(); srv.close() }
}
