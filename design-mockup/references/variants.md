# variants: 렌더 · 점검 · 캡처 · 비교판

## 1. 시안 HTML 규칙

- 안마다 한 파일(`A.html`). 외부 CSS·JS·폰트·이미지·CDN 없이 `<style>` 하나로. 이미지 자리는 토큰 색 상자.
- 머리에 `<meta charset="utf-8">`, `<meta name="viewport" content="width=device-width, initial-scale=1">`.
- 색은 `:root { --… }`에만 hex·rgb를 쓰고 나머지는 `var(--…)`. 그림자 색도 토큰으로.
- 간격·글자 크기는 인벤토리의 단계만 쓴다. 같은 종류 요소는 같은 간격.
- 상태 표시: 기본 화면 바깥 요소에 `data-state="default"`, 그 아래 「상태」 띠에 빈·오류를 작게 나란히(`data-state="empty"`, `data-state="error"`). 로딩·긴 내용 등 추가 상태는 brief의 상태 목록에 있으면 같은 방식으로 더하고 `check.mjs --states default,empty,error,loading`.
- 390 폭에서도 읽히게: 가로 넘침 없음, 표는 카드 목록이나 핵심 열만으로 바꾼다. 칩·탭 줄을 가로 스크롤로 두면 폰에서 스크롤 막대가 숨어 뒤가 잘려 보인다(capture `clipped`의 `scroll-x`). 폰에서는 줄바꿈 격자로 바꾼다.
- 의미 있는 태그(`main`·`nav`·`table`·`button`·`label`)를 쓴다. 구현으로 옮길 때 그대로 컴포넌트가 된다.
- 첫 줄은 `<!doctype html>`(없으면 quirks 모드로 그려진다), 둘째 줄 주석에 안 이름과 축: `<!-- A · 표 + 상세 패널 · 축: 배치 -->`.

## 2. 렌더 순서

1. 추천 안을 먼저 끝까지(기본·빈·오류, 1440·390) 만들고 check·캡처까지 통과시킨다.
2. 둘째 안은 같은 토큰·예시 데이터로 축만 바꿔 만든다. 첫 안을 복사해 색만 바꾸지 않는다.

## 3. 점검과 캡처

`S`는 이 스킬 폴더, `M`은 결과 폴더(`mockup-<slug>`)의 절대 경로. ui-ux-polish·artifact는 이 스킬과 같은 스킬 폴더에 설치돼 있다고 본다(`$S/../ui-ux-polish`). 다른 곳이면 그 경로로 바꾼다.

```sh
S="<이 스킬 폴더>"; M="<결과 폴더 mockup-<slug>>"; UX="$S/../ui-ux-polish/scripts"
node "$S/scripts/check.mjs" "$M"                                        # 종료 0까지 고침
python3 -m http.server 8765 --bind 127.0.0.1 --directory "$M" &         # 캡처용 로컬 서버 (끝나면 끈다)
node "$UX/capture.mjs" http://127.0.0.1:8765/A.html --out "$M/shots/A" --viewports 1440x600,390x600
node "$UX/capture.mjs" http://127.0.0.1:8765/B.html --out "$M/shots/B" --viewports 1440x600,390x600
```

- 창 높이는 600으로 둔다. 캡처는 전체 페이지라 내용만큼 길어지고, 내용이 창보다 짧으면 아래가 빈 여백으로 찍혀 canvas가 「잘린 캡처 의심」을 낸다. 그래서 시안에 `vh` 단위를 쓰지 않는다.
- 통과 기준(capture 출력 한 줄씩): `contrast fails 0`, `page h-scroll false`, `console 0`, `broken img 0`, `clipped`는 `metrics.json`의 `clipped[].kind`가 `ellipsis`·`line-clamp`(의도한 말줄임)인 것만 남아야 한다. `scroll-x`(숨은 가로 스크롤)·`clipped-x`·`clipped-y`·`text-overflows-box`는 고친다. 실패면 시안을 고치고 다시 찍는다.
- 대비 쌍만 따로 볼 때는 `node "$UX/contrast.mjs" <글자색> <배경색>`(hex만 받는다. rgb는 hex로 바꿔서).
- `small targets`는 시안에서는 참고만(구현 때 컴포넌트 크기를 따른다).
- 종료 3(ego-browser 없음)이면 ego-browser 스킬로 같은 주소를 1440·390에서 전체 화면 캡처하고, 대비는 토큰 쌍을 `contrast.mjs`로 확인한다. 보고에 「측정 없이 캡처만」이라고 적는다.
- `shots/*/w1440.png`는 안마다 한 장 직접 본다. 390은 숫자가 이상하거나 표가 있을 때 본다.

## 4. 비교판 (artifact canvas)

artifact 스킬의 `kinds/canvas/reference.md` 흐름(렌더 → 업로드 → bind → 게시)을 그대로 쓴다. data.json은 `$M/canvas/data.json`에 손으로 쓴다(이미지 경로는 data.json 기준이라 `../shots/…`):

```json
{ "title": "<화면> 시안 비교",
  "summary": { "lead": "방향 3개 중 2안 렌더 · 추천 A",
    "lines": ["A · <이름> (추천) — <한 줄 이유>", "B · <이름>", "C · <이름> (카드만)"],
    "notes": [ { "tone": "info", "text": "판마다 메모에 댓글로 고를 안이나 섞을 점을 남겨 주세요" } ] },
  "boards": [
    { "id": "A", "title": "A · <이름> (추천)", "images": [
        { "src": "../shots/A/w1440.png", "label": "PC 1440", "width": 855 },
        { "src": "../shots/A/w390.png", "label": "휴대폰 390", "width": 375, "crop_h": 1600 } ],
      "notes": [ { "tone": "low", "text": "축 · <배치>\n주 작업 <N>번\n<장점 한 줄>" },
                 { "tone": "info", "text": "큰 변경 · 없음" } ] },
    { "id": "B", "title": "B · <이름>", "images": [ … ], "notes": [ … ] },
    { "id": "C", "title": "C · <이름> (카드만)", "kind": "mockup", "w": 520, "h": 360,
      "html": "<div class=\"mk\"><div class=\"mk-big\">C · <이름></div><div class=\"mk-sub\">렌더하지 않음 · <한 줄></div></div>" } ] }
```

```sh
python3 "$S/../artifact/render.py" canvas "$M/canvas/data.json" --canvas-out "$M/canvas/out"
```

- 경고 「잘린·빈 캡처 의심」은 0이어야 한다. 나오면 그 안을 다시 찍는다.
- canvas 산출물(`canvas/out`의 `.dc.html`·이미지)은 열지 않고 렌더 출력으로 판단한다.
- Artifact 도구가 없으면(Codex) 렌더까지 하고, 캡처 경로와 방향 카드 표로 고르게 한다.
- owner가 고르면 그 결론을 canvas 댓글에 남기고 handoff로 넘어간다.
