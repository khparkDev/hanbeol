# hanbeol

One script file in, a full set of YouTube material out. ([한국어](README.ko.md))

- a wide video (1920x1080) and a Short (1080x1920), each laid out for its own shape
- a thumbnail (1280x720)
- title, description and chapters, checked against YouTube's limits

<table>
<tr><td><img src="docs/media/bird-flock.webp" alt="Recordings of a flocking simulation, one rule added at a time"><br><a href="examples/bird-flock">bird-flock</a> · <code>razor-cut</code><br>Recordings of a flocking simulation, one rule added at a time</td>
<td><img src="docs/media/sun-and-wind.webp" alt="The Aesop fable, with four pictures"><br><a href="examples/sun-and-wind">sun-and-wind</a> · <code>paper-stage</code><br>The Aesop fable, with four pictures</td></tr>
<tr><td><img src="docs/media/ai-review.webp" alt="How to have one AI check the work of another"><br><a href="examples/ai-review">ai-review</a> · <code>riso-press</code><br>How to have one AI check the work of another</td>
<td><img src="docs/media/paper-moon.webp" alt="Fold a sheet of paper 42 times and it passes the moon"><br><a href="examples/paper-moon">paper-moon</a> · <code>woodblock</code><br>Fold a sheet of paper 42 times and it passes the moon</td></tr>
</table>

Each picture shows the wide video and the Short made from the same script. The fable names its template; the tool picked the other three from the content.

The template is chosen from what the script contains: steps and documents get a printed manual, scenes built on pictures or recordings get a full-frame cut. You can also name one yourself. Korean type is a first-class citizen, and ten Korean font families are included.

## Setup
You need Node.js 22 or newer, `ffmpeg`, and Chromium.

```
npm install
npx playwright-core install chromium-headless-shell
```
On a bare Linux machine add `--with-deps` after `install`, which also installs the system libraries Chromium needs.

## Use
```
node bin/cli.mjs templates                                  # list the templates
node bin/cli.mjs preview examples/ai-review/script.json     # play it in your browser
node bin/cli.mjs check   examples/ai-review/script.json     # find cut or overlapping text and frozen scenes
node bin/cli.mjs make    examples/ai-review/script.json     # make everything
```
`-t riso-press` picks a template and `-f tall` makes one format only. A stopped run continues where it left off.

## Script
`examples/` has the four complete scripts shown above. Their recordings and pictures are drawn by the code in the same folders.

```json
{
  "title": "Three rules make a flock",
  "template": "auto",
  "thumbnail": { "lines": ["Three rules", "make a flock"], "image": { "src": "flock.mp4", "start": 3 } },
  "publish": { "description": "For the description box", "tags": ["coding"] },
  "scenes": [
    { "type": "hook", "label": "230 birds", "lines": ["Three rules", "make a flock"], "images": [{ "src": "flock.mp4", "start": 1 }] },
    { "type": "outro", "small": "Next time", "lines": ["A school of fish"] }
  ]
}
```

| Scene | Needs (optional in brackets) | Use |
|---|---|---|
| `hook` | `lines` (`images`) | the opening |
| `say` | `lines` (`images`) | one thing said |
| `quote` | `text` (`who`) | someone's words |
| `compare` | `items: [{label, image}]` | before and after, or several side by side |
| `steps` | `items: [{name}]` (`desc`) | an order of work |
| `doc` | `rows: ["text"]` or `[{t}]` (`hot`, `file`, `code`) | a document or code; `hot: true` points at a row |
| `numbers` | `items: [{value}]` (`label`, `unit`) | figures |
| `outro` | `lines` (`small`) | the end |

Every scene also takes `id`, `label` (a small tag), `lines` (up to 3) and `chapter` (a YouTube chapter name).

- Leave out `dur` and the scene lasts as long as its text takes to read.
- Pictures can be stills or recordings; recordings take `start` and `speed`.
- `"voice": "line1.wav"` on a scene plays a recorded or synthesised voice. The scene stretches to fit it and the music steps back.
- `music` is `"auto"` (or left out), one of the six song names below, a sound file, or `false`.
- `"in": "wide"` keeps a scene out of the Short.
- A video can run up to one hour (3600 seconds) per format.

The tool does not check whether what the script says is true.

Files must sit in the script's folder; `--allow-outside` lifts that for scripts you trust.

## Music
When `music` is left out or `"auto"`, the tool scores screen time (`clip`, `picture`, `quote`, `compare`, `steps`, `doc`, `numbers`, `talk`) against `music/songs.json` and picks one of six orchestral tracks. The opening section can enter on a pickup beat and the rest join on whole bars, so the `end` cadence resolves right before the video ends.

| Song | Meter & tempo | Picked for |
|---|---|---|
| `story` | 3/4, 108 BPM | fables and things that happened (`picture`, `quote`) |
| `bright` | 4/4, 124 BPM | how-to guides and ordered work (`steps`) |
| `drive` | 4/4, 138 BPM | app or game recordings and comparisons (`clip`, `compare`) |
| `reveal` | 5/4, 116 BPM | figures and claims (`numbers`) |
| `calm` | 4/4, 74 BPM | quiet explanation and documents (`doc`) |
| `grand` | 4/4, 88 BPM | big introductions and spoken pieces (`talk` alone) |

To make a template, see [docs/templates.md](docs/templates.md).

## License
Code: Apache-2.0. Fonts in `fonts/`: SIL Open Font License, each with its license file. Music in `music/`: CC0 (see [music/README.md](music/README.md)).
