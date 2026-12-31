# 한벌(hanbeol) — 대본 하나로 유튜브 영상 한 벌

대본 파일 하나를 넣으면 이런 것이 나와요.

- 가로 영상(1920x1080)과 세로 쇼츠(1080x1920). 세로는 가로를 자른 것이 아니라 따로 배치해요.
- 썸네일(1280x720)
- 제목, 설명, 챕터. 유튜브 규칙(챕터 10초 이상, 제목 100자 등)에 맞는지도 봐요.

템플릿은 대본 내용을 보고 골라요. 방법을 알려 주는 대본이면 인쇄 교본, 화면을 보여 주는 대본이면 화면이 꽉 차는 템플릿이에요. 직접 정할 수도 있어요.

## 준비
Node.js 22 이상, `ffmpeg`, 크로미움이 필요해요.

```
npm install
npx playwright-core install chromium-headless-shell
```

## 쓰기
```
node bin/cli.mjs templates                                  # 템플릿 보기
node bin/cli.mjs preview examples/ai-review/script.json     # 브라우저로 미리 보기
node bin/cli.mjs check   examples/ai-review/script.json     # 잘리거나 겹친 글, 멈춘 장면 찾기
node bin/cli.mjs make    examples/ai-review/script.json     # 전부 만들기
```
`-t riso-press`로 템플릿을, `-f tall`로 한 가지 크기만 고를 수 있어요. 만들다 멈춰도 다시 부르면 끝난 데부터 이어서 해요.

## 대본
```json
{
  "title": "퍼즐 게임에 달리는 섬을 붙였어요",
  "template": "auto",
  "thumbnail": { "lines": ["퍼즐 게임인데", "달려요"], "image": { "src": "run.mp4", "start": 4 } },
  "publish": { "description": "설명", "tags": ["게임개발"] },
  "scenes": [
    { "type": "hook", "label": "11월 25일", "lines": ["첫 줄", "둘째 줄"], "images": [{ "src": "run.mp4", "start": 1 }] },
    { "type": "outro", "small": "다음 화", "lines": ["그날 올릴게요"] }
  ]
}
```

| 장면 | 꼭 있어야 하는 것 | 쓰는 곳 |
|---|---|---|
| `hook` | `lines` | 첫 장면 |
| `say` | `lines` | 말 한마디. `images`가 있으면 함께 보여요 |
| `quote` | `text` (`who`) | 누가 한 말 |
| `compare` | `items: [{label, image}]` | 전과 후, 여러 개 견주기 |
| `steps` | `items: [{name, desc}]` | 순서 |
| `doc` | `rows: [{t, hot}]` (`file`, `code`) | 문서나 코드. `hot`인 줄을 짚어요 |
| `numbers` | `items: [{label, value, unit}]` | 숫자 |
| `outro` | `lines` (`small`) | 끝 |

- `dur`(초)를 안 쓰면 글을 읽는 데 걸리는 시간으로 정해요.
- 그림 자리에는 사진과 동영상을 다 넣을 수 있어요. 동영상은 `start`(시작 초)와 `speed`(빠르기)를 받아요.
- `"in": "wide"`를 쓰면 가로 영상에만 나와요.
- `"voice": "말1.wav"`처럼 장면에 녹음 파일을 붙이면 그 길이에 맞춰 장면이 늘어나고, 말하는 동안 음악이 작아져요. 직접 녹음한 것도, 음성 합성으로 만든 것도 돼요.
- `music`은 음악 파일 이름, `"calm"`·`"bright"`·`"drive"`, 또는 `false`예요. 안 쓰면 템플릿에 맞는 곡이 깔려요.
- 그림·녹화·소리 파일은 대본과 같은 폴더(또는 그 안)에 있어야 해요. 믿는 대본이면 `--allow-outside`로 다른 폴더의 파일도 쓸 수 있어요.
- 화면의 글과 영상 속 말이 사실인지는 도구가 보지 않아요.

## 템플릿 만들기
[docs/templates.md](docs/templates.md)를 보세요. HTML 파일 하나면 돼요.

## 라이선스
코드는 Apache-2.0이에요. `fonts/`의 글꼴은 모두 SIL Open Font License예요. 글꼴마다 라이선스 파일이 함께 있어요.
