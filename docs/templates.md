# Making a template

A template is a folder: `templates/<id>/template.html` and `templates/<id>/template.json`. No build step.

## template.html
The page is opened as `template.html?data=video&format=wide|tall` and gets the script from `data/video.js` as `window.VIDEO`. Pictures are `media/<name>`, fonts are `fonts/<file>`. It must not call the network.

```js
window.VIDEO = {
  title, thumbnail,                        // thumbnail: true only for the still, see rule 6
  scenes: [{
    id, type, dur,                         // always there; dur in seconds
    label, lines, images,                  // may be missing
    text, who,                             // quote
    items,                                 // compare [{ label, image }], steps [{ name, desc }], numbers [{ label, value, unit }]
    rows, file, code,                      // doc; rows are always [{ t, hot }]
    small,                                 // outro
  }],
}
```
The page loads `data/video.js` itself with a plain `<script>` tag. A picture is either a file name (`"img-1a2b.jpg"`, shown as `media/img-1a2b.jpg`) or `{ src, focus }`, where `focus` is `[x, y]`, each from 0 to 1: the point to keep in view when the picture is cropped. Scripts may leave it out.

It exposes one object:

```js
window.STAGE = {
  width, height, fps: 30, duration,       // seconds, equal to the sum of scene.dur
  scenes: [{ id, type, start, end }],
  ready,                                   // Promise: fonts and pictures are loaded
  seek(t),                                 // draw the moment t; may return a Promise
  texts(t),                                // [{ text, x, y, w, h }] visible text in screen px
}
```

Rules that keep renders right:

1. **The picture depends on `t` alone.** Frames are drawn by several browsers in any order. No `Math.random`, `Date`, CSS transitions, autoplaying animation or `requestAnimationFrame` state. No `will-change` either: Chromium reuses the old raster scale and edges come out different.
2. **Show pictures with `<img src="media/...">`.** A video clip arrives as an image name; the tool puts the right frame into that `<img>` after every `seek`. CSS backgrounds and canvas copies will stay on the first frame.
3. Handle all eight scene types, a missing `images`, one to five `items`, and long lines.
4. In `tall`, keep text out of the right 130 px, bottom 340 px and top 150 px. The Shorts buttons cover them.
5. `seek` must also work when called in real time: `preview` plays the page that way.

6. When `VIDEO.thumbnail` is true the page is a still for a YouTube thumbnail (wide, one `hook` scene, photographed at 2.5 s). Fill it: the longest line spans most of the width, nothing important sits bottom right where YouTube puts the length.

## template.json
```json
{ "name": "Riso Press", "about": "one line for people choosing", "fits": { "steps": 1, "doc": 1, "talk": 0.4 }, "sound": { "cut": "print" } }
```
`fits` says how well the template suits each kind of screen time, 0 to 1: `talk`, `picture`, `quote`, `compare`, `steps`, `doc`, `numbers` (and optional `clip` if a template separates recordings from stills; otherwise `picture` covers both). The highest total wins when the script says `"template": "auto"`.

`sound.cut` chooses the transition effect between scenes: `paper`, `print`, `stamp`, `whoosh` or `none`. Background music is picked from the script's content rather than the template (`story`, `bright`, `drive`, `reveal`, `calm`, `grand`; see `music/songs.json`), though a template that truly needs one track can pin `sound.song` for scripts that leave `music` unset or `"auto"`.

Run `node bin/cli.mjs check <script> -t <id>` on all examples before sharing it.
