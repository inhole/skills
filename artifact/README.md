# artifact

에이전트 스킬. JSON 데이터 한 장으로 늘 같은 모양의 한 파일 HTML 문서를 만든다. 에이전트는 `data.json`만 쓰고, 검증·렌더·검사는 스크립트가 한다.

## 왜

- 모양이 매번 같다. 틀과 색 토큰이 한 곳에 고정돼 있다.
- 토큰을 덜 쓴다. HTML·CSS를 매번 새로 쓰지 않고(출력 6~10k) data.json만 쓴다(1~3k). 스킬 본문은 공통 규칙만 두고, 종류별 문서는 그 종류일 때만 읽는다.
- 잘못된 데이터는 렌더 전에 막는다. 오류는 `items[2].title: 필수`처럼 고칠 칸 경로로 알려 준다.
- 결과는 외부 리소스 없는 한 파일이다. 라이트·다크(`prefers-color-scheme`와 `data-theme`), PC·휴대폰(390px) 폭, 인쇄(접힌 블록·compare 탭 항목도 모두 펼침)를 지원한다. 작은 글자 대비는 4.5:1 이상, compare 탭은 ←/→·Home·End로 옮긴다.
- 쓰기 규칙(첫 화면 결론, 본문에서 작업 정보 빼기, 표·절 분량, 결정 질문, 한국어 글투)을 넘으면 렌더가 칸 경로와 함께 경고한다.
- evals가 결함 심은 data.json(기계 층)과 원자료로 쓴 결과(에이전트 층: 정답·독자 시험·숫자와 조건이 원자료와 같은지)를 옛 판·스킬 없음과 비교하고, 이 스킬이 제때 불리는지(트리거 시험)도 잰다.

## 종류(kind)

| kind | 만드는 것 | 문서 |
|---|---|---|
| `report` | 보고서 한 장: 머리·요약·결정 필요·절(글·표·목록·안내 상자·이미지·단계 흐름) | [kinds/report/reference.md](kinds/report/reference.md) |
| `compare` | 비교 시안: 화면 「지금 → 바뀐 뒤」를 자동 캡처·비교(Playwright·reg-cli)해 문서 한 장, 요청 시 Design 캔버스 | [kinds/compare/reference.md](kinds/compare/reference.md) |
| `canvas` | claude.ai Design 캔버스: 화면 캡처·목업 판과 색 메모를 자동 배치한 폴더(간단한 화면 수정을 댓글로 확인) | [kinds/canvas/reference.md](kinds/canvas/reference.md) |

일부러 넣지 않은 것: 대시보드, 슬라이드, 다이어그램 편집기, 인터랙티브 앱.

## 설치

```sh
cp -R artifact ~/.claude/skills/        # 개인용
npm ci --prefix ~/.claude/skills/artifact   # compare를 쓸 때만(playwright·reg-cli)
```

필요: Python 3.9+(표준 라이브러리만). compare는 Node.js 18+, 설치된 Chrome, macOS `sips`(이미지 축소).

## 명령

```sh
python3 render.py report  data.json -o out.html
python3 render.py compare data.json --from-compare <캡처 결과> -o out.html
python3 render.py canvas  data.json --canvas-out <폴더>
python3 render.py --check out.html
```

`-o`를 빼면 `./<kind>-<slug>-<YYYYMMDD-HHmm>/index.html`. 종료 코드: 0 통과, 1 검사 실패, 2 데이터 오류(렌더하지 않음).

## 토큰 원칙

- 데이터만 쓰고 스크립트로 렌더한다.
- 스크립트·틀·생성된 HTML은 읽지 않는다. 사용법은 `--help`, 결과는 명령 출력으로 본다.
- 이미지는 경로로만 다루고 base64는 렌더러 안에서만 만든다.

## 로컬 확장 (`local/`, 저장소에 올리지 않음)

| 파일 | 내용 |
|---|---|
| `local/local.md` | 내 스택 절차(로컬 앱 띄우기, 데이터 맞추기, 원격 세션). compare reference가 있으면 먼저 읽게 한다 |
| `local/remotes.json` | compare의 「지금」에 허용할 원격 출처. 형식은 `kinds/compare/remotes.example.json` |
| `local/.auth/` | `capture.mjs --save-auth`가 저장한 세션(권한 600) |
| `local/private-words.txt` | 공개 파일에 나오면 안 되는 단어(정규식 한 줄에 하나). `selftest/budget.sh`가 검사 |

## 시험

```sh
python3 render.py --selftest            # 검증기, report·canvas 렌더, 데이터 오류(종료 2), 틀 계약
python3 kinds/compare/build.py --selftest
python3 core/bind_assets.py --selftest
sh selftest/run.sh                      # compare 끝까지(정적 HTML 두 벌 → capture → compare → build)
sh selftest/canvas.sh                   # canvas 끝까지(합성 캡처 26장 → render → bind)
sh selftest/budget.sh                   # 설명 ≤300자, SKILL.md ≤120줄·≤2.5k 토큰, reference ≤2.5k, 공개 파일 단어 검사
node selftest/render-view.mjs           # 결과 HTML을 390·1440에서 열어 가로 넘침·탭 키·인쇄·목차·폭 단추 확인(npm ci 필요)
python3 evals/score.py                  # 결함 심은 data.json 채점: recall·헛경고(evals/README.md)
for i in 1 2 3; do sh selftest/run.sh >/dev/null || echo "$i번째 실패"; done   # 머지 전: run.sh 세 번 연달아 통과
python3 evals/score.py --selftest
```

## 스킬 피드백

스킬 안내가 틀리거나 스크립트가 실패·오탐하면 에이전트가 `~/.skill-feedback/inbox.md`(`SKILL_FEEDBACK_FILE`로 바꿈)에 한 줄을 남깁니다. 흐름은 저장소 루트 README의 「스킬 피드백」을 보세요.

## 라이선스

MIT. 서드파티는 [NOTICE.md](NOTICE.md).
