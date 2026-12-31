# hanbeol

One script file in, a full set of YouTube material out. ([한국어](README.ko.md))

- a wide video (1920x1080) and a Short (1080x1920), each laid out for its own shape
- a thumbnail (1280x720)
- title, description and chapters, checked against YouTube's limits

The template is chosen from what the script contains: steps and documents get a printed manual, screen recordings get a full-frame cut. You can also name one yourself. Korean type is a first-class citizen, and ten Korean font families are included.

## Setup
You need Node.js 22 or newer, `ffmpeg`, and Chromium.

```
npm install
npx playwright-core install chromium-headless-shell
```

## Use
```
node bin/cli.mjs templates                                  # list the templates
node bin/cli.mjs preview examples/ai-review/script.json     # play it in your browser
node bin/cli.mjs check   examples/ai-review/script.json     # find cut or overlapping text and frozen scenes
node bin/cli.mjs make    examples/ai-review/script.json     # make everything
```
`-t riso-press` picks a template and `-f tall` makes one format only. A stopped run continues where it left off.

## Script
`examples/` has three complete scripts. Scene types are `hook`, `say`, `quote`, `compare`, `steps`, `doc`, `numbers` and `outro`.

- Leave out `dur` and the scene lasts as long as its text takes to read.
- Pictures can be stills or recordings; recordings take `start` and `speed`.
- `"voice": "line1.wav"` on a scene plays a recorded or synthesised voice. The scene stretches to fit it and the music steps back.
- `music` is a sound file, `"calm"`, `"bright"`, `"drive"`, or `false`.
- `"in": "wide"` keeps a scene out of the Short.

Files must sit in the script's folder; `--allow-outside` lifts that for scripts you trust.

To make a template, see [docs/templates.md](docs/templates.md).

## License
Code: Apache-2.0. Fonts in `fonts/`: SIL Open Font License, each with its license file.
