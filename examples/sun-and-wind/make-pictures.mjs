// Draws the four pictures of this example as layers of cut paper. node examples/sun-and-wind/make-pictures.mjs
import { chromium } from 'playwright-core'; import path from 'node:path'; import { findBrowser } from '../../src/stage.mjs';
const W = 1600, H = 1200, far = 'M0 760 Q260 640 540 740 T1080 700 T1600 760 V1200 H0Z', mid = 'M0 900 Q380 760 800 880 T1600 840 V1200 H0Z', near = 'M0 1050 Q420 940 860 1030 T1600 1000 V1200 H0Z';
const tree = (x, y, k, lean, leaf) => `<g transform="translate(${x} ${y}) scale(${k})" filter="url(#s)"><path d="M-9 0 Q${lean * .2} -90 ${lean * .6} -170 L${lean * .6 + 12} -168 Q${lean * .2 + 16} -80 11 0Z" fill="#6b4a3a"/><path d="M${lean * .5 - 70} -130 Q${lean - 95} -250 ${lean * 1.3} -300 Q${lean * 1.5 + 90} -250 ${lean * .8 + 80} -130 Q${lean * .6} -95 ${lean * .5 - 70} -130Z" fill="${leaf}"/></g>`;
const sun = (x, y, r, rays) => `<g transform="translate(${x} ${y})" filter="url(#s)">${rays ? Array.from({ length: 16 }, (_, i) => `<path transform="rotate(${i * 22.5})" d="M-26 ${-r - 26} L0 ${-r - (i % 2 ? 90 : 140)} L26 ${-r - 26}Z" fill="#e8903a"/>`).join('') : ''}<circle r="${r}" fill="#f4b740"/></g>`;
const cloud = (x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" filter="url(#s)" d="M0 60 Q-10 10 50 10 Q70 -50 140 -30 Q190 -70 240 -10 Q310 -10 300 60Z" fill="${c}"/>`;
const gust = (x, y, w) => `<path filter="url(#s)" d="M${x} ${y} H${x + w} q70 0 70 -52 q0 -46 -46 -46 q-38 0 -38 34" fill="none" stroke="#f3efe4" stroke-width="17" stroke-linecap="round"/>`;
// the traveller, seen from the side on the road; lean < 0 walks into the wind
const man = (x, y, lean, coat) => `<g transform="translate(${x} ${y}) rotate(${lean})" filter="url(#s)"><path d="M-20 -60 L-34 0 H-14 L2 -52 L20 0 H40 L22 -60Z" fill="#3c3a44"/>${coat ? '<path d="M-30 -190 Q0 -212 30 -190 L46 -44 Q0 -28 -52 -44Z" fill="#a8432f"/>' : '<path d="M-26 -190 Q0 -206 26 -190 L28 -58 H-28Z" fill="#f0e6d0"/><path d="M14 -150 L70 -118 L60 -40 Q40 -30 26 -44 L34 -104Z" fill="#a8432f"/>'}<circle cy="-222" r="27" fill="#e8bd94"/><path d="M-48 -236 H48 L28 -246 Q24 -280 0 -280 Q-24 -280 -28 -246Z" fill="#54402f"/></g>`;
const ground = (a, b, c) => `<path d="${far}" fill="${a}" filter="url(#s)"/><path d="${mid}" fill="${b}" filter="url(#s)"/>`, front = c => `<path d="${near}" fill="${c}" filter="url(#s)"/>`;
const PICTURES = {
  road: ['#bcd6d3', sun(900, 250, 88) + cloud(560, 400, .8, '#f6f0e2') + ground('#8fb08c', '#6d9670') + tree(330, 900, 1.15, 0, '#3f6b4f') + tree(1330, 870, .95, 0, '#4b7a57') + front('#d8b47c') + man(800, 1060, 0, 1)],
  wind: ['#7d93a3', cloud(120, 190, 1.5, '#dfe3df') + cloud(900, 120, 1.2, '#c5cfd1') + gust(180, 470, 520) + gust(820, 400, 430) + gust(520, 610, 380) + ground('#6d8a7c', '#557463') + tree(330, 900, 1.15, 120, '#35594a') + tree(1330, 870, .95, 110, '#3d6653') + front('#b3966c') + man(800, 1060, -14, 1)],
  warm: ['#f6dca6', sun(800, 380, 165, 1) + ground('#a9b76f', '#87a35c') + tree(330, 900, 1.15, 0, '#527a45') + tree(1330, 870, .95, 0, '#5f8a4d') + front('#e6bd78') + man(800, 1060, 0, 1)],
  sun: ['#f6dca6', sun(800, 380, 165, 1) + ground('#a9b76f', '#87a35c') + tree(330, 900, 1.15, 0, '#527a45') + tree(1330, 870, .95, 0, '#5f8a4d') + front('#e6bd78') + man(800, 1060, 0, 0)],
};
const browser = await chromium.launch({ executablePath: findBrowser() }), page = await browser.newPage({ viewport: { width: W, height: H } });
for (const [name, [sky, body]] of Object.entries(PICTURES)) {
  await page.setContent(`<body style="margin:0"><svg width="${W}" height="${H}" style="display:block"><defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#2b2018" flood-opacity=".38"/></filter></defs><rect width="100%" height="100%" fill="${sky}"/>${body}</svg>`);
  await page.screenshot({ path: path.join(import.meta.dirname, name + '.jpg'), type: 'jpeg', quality: 88 });
}
await browser.close();
