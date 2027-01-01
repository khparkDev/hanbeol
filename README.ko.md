# 한벌(hanbeol) — 대본 하나로 유튜브 영상 한 벌

대본 파일 하나를 넣으면 이런 것이 나와요.

- 가로 영상(1920x1080)과 세로 쇼츠(1080x1920). 세로는 가로를 자른 것이 아니라 따로 배치해요.
- 썸네일(1280x720)
- 제목, 설명, 챕터. 유튜브 규칙(챕터 10초 이상, 제목 100자 등)에 맞는지도 봐요.

<table>
<tr><td><img src="docs/media/bird-flock.webp" alt="규칙을 하나씩 더해 가는 새 떼 시뮬레이션 녹화"><br><a href="examples/bird-flock">bird-flock</a> · <code>razor-cut</code><br>규칙을 하나씩 더해 가는 새 떼 시뮬레이션 녹화</td>
<td><img src="docs/media/sun-and-wind.webp" alt="그림 네 장으로 만든 이솝 우화"><br><a href="examples/sun-and-wind">sun-and-wind</a> · <code>paper-stage</code><br>그림 네 장으로 만든 이솝 우화</td></tr>
<tr><td><img src="docs/media/ai-review.webp" alt="AI가 만든 걸 다른 AI한테 검수시키는 법"><br><a href="examples/ai-review">ai-review</a> · <code>riso-press</code><br>AI가 만든 걸 다른 AI한테 검수시키는 법</td>
<td><img src="docs/media/paper-moon.webp" alt="종이를 42번 접으면 달을 지나가요"><br><a href="examples/paper-moon">paper-moon</a> · <code>woodblock</code><br>종이를 42번 접으면 달을 지나가요</td></tr>
</table>

그림마다 같은 대본에서 나온 가로 영상과 쇼츠가 나란히 있어요. 템플릿은 우화만 대본에 적어서 정했고, 나머지 셋은 도구가 내용을 보고 골랐어요.

템플릿은 대본 내용을 보고 골라요. 방법을 알려 주는 대본이면 인쇄 교본, 화면을 보여 주는 대본이면 화면이 꽉 차는 템플릿이에요. 직접 정할 수도 있어요. 한글 글꼴 열 가지가 들어 있어요.

## 준비
Node.js 22 이상, `ffmpeg`, 크로미움이 필요해요.

```
npm install
npx playwright-core install chromium-headless-shell
```
새로 깐 리눅스라면 `install` 뒤에 `--with-deps`를 붙이세요. 크로미움에 필요한 시스템 라이브러리까지 함께 깔려요.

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
  "title": "규칙 세 개면 새 떼가 돼요",
  "template": "auto",
  "thumbnail": { "lines": ["규칙 세 개로", "새 떼 만들기"], "image": { "src": "flock.mp4", "start": 3 } },
  "publish": { "description": "설명", "tags": ["코딩"] },
  "scenes": [
    { "type": "hook", "label": "230마리", "lines": ["규칙 세 개면", "새 떼가 돼요"], "images": [{ "src": "flock.mp4", "start": 1 }] },
    { "type": "outro", "small": "다음 영상", "lines": ["물고기 떼도", "만들어 볼게요"] }
  ]
}
```

| 장면 | 꼭 있어야 하는 것 (괄호는 없어도 돼요) | 쓰는 곳 |
|---|---|---|
| `hook` | `lines` | 첫 장면 |
| `say` | `lines` | 말 한마디. `images`가 있으면 함께 보여요 |
| `quote` | `text` (`who`) | 누가 한 말 |
| `compare` | `items: [{label, image}]` | 전과 후, 여러 개 견주기 |
| `steps` | `items: [{name}]` (`desc`) | 순서 |
| `doc` | `rows: ["글"]` 또는 `[{t}]` (`hot`, `file`, `code`) | 문서나 코드. `hot`인 줄을 짚어요 |
| `numbers` | `items: [{value}]` (`label`, `unit`) | 숫자 |
| `outro` | `lines` (`small`) | 끝 |

- `dur`(초)를 안 쓰면 글을 읽는 데 걸리는 시간으로 정해요.
- 그림 자리에는 사진과 동영상을 다 넣을 수 있어요. 동영상은 `start`(시작 초)와 `speed`(빠르기)를 받아요.
- `"in": "wide"`를 쓰면 가로 영상에만 나와요.
- 한 영상의 전체 길이는 포맷마다 1시간(3600초)까지예요.
- `"voice": "말1.wav"`처럼 장면에 녹음 파일을 붙이면 그 길이에 맞춰 장면이 늘어나고, 말하는 동안 음악이 작아져요. 직접 녹음한 것도, 음성 합성으로 만든 것도 돼요.
- `music`을 안 쓰거나 `"auto"`로 두면 대본 내용을 보고 여섯 곡 가운데 어울리는 것을 골라요. 곡 이름, 소리 파일 이름, `false`(음악 없음)를 직접 적어도 돼요.
- 그림·녹화·소리 파일은 대본과 같은 폴더(또는 그 안)에 있어야 해요. 믿는 대본이면 `--allow-outside`로 다른 폴더의 파일도 쓸 수 있어요.
- 화면의 글과 영상 속 말이 사실인지는 도구가 보지 않아요.

## 배경음
화면 시간 비율(동영상 `clip`, 멈춘 그림 `picture`, `quote`, `compare`, `steps`, `doc`, `numbers`, `talk`)을 `music/songs.json`에 대조해 곡을 골라요. 첫 구간은 못갖춘마디처럼 박에 맞춰 들어가고 그 뒤는 온마디로 이어서, 마지막 음(`end`)이 영상이 끝나기 직전에 또렷이 맺어요.

| 곡 | 박자·빠르기 | 어울리는 내용 |
|---|---|---|
| `story` | 3/4, 108 BPM | 겪은 일·옛이야기 (`picture`, `quote`) |
| `bright` | 4/4, 124 BPM | 방법·순서 (`steps`) |
| `drive` | 4/4, 138 BPM | 게임·앱 시연 (`clip`, `compare`) |
| `reveal` | 5/4, 116 BPM | 숫자·주장 (`numbers`) |
| `calm` | 4/4, 74 BPM | 차분한 설명·문서 (`doc`) |
| `grand` | 4/4, 88 BPM | 큰 이야기·소개 (`talk` 위주) |

## 템플릿 만들기
[docs/templates.md](docs/templates.md)를 보세요. `template.html`과, 이름과 쓰임새를 적는 `template.json` 두 파일이면 돼요.

## 라이선스
코드는 Apache-2.0이에요. `fonts/`의 글꼴은 모두 SIL Open Font License이고 글꼴마다 라이선스 파일이 함께 있어요. `music/`의 여섯 곡은 CC0예요([music/README.md](music/README.md)).
