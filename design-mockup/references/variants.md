# variants: 렌더 · 점검 · 캡처 · 비교판

## 1. 시안 HTML 규칙

- 안마다 한 파일(`A.html`). 외부 CSS·JS·폰트·이미지·CDN 없이 `<style>` 하나로. 업무 화면의 썸네일 자리는 토큰 색 상자로 둬도 된다(랜딩은 아래 「랜딩·새 미감」).
- 머리에 `<meta charset="utf-8">`, `<meta name="viewport" content="width=device-width, initial-scale=1">`.
- 색은 `:root { --… }`에만 hex·rgb를 쓰고 나머지는 `var(--…)`. 그림자 색도 토큰으로.
- 간격·글자 크기는 인벤토리의 단계만 쓴다. 같은 종류 요소는 같은 간격. 글자 크기는 상태 띠까지 6가지 이하(`check.mjs` `type-scale`). 기존 디자인 원본을 그대로 재현하는 안(비교 기준이 되는 지금 화면)은 `<html data-kind="original">`을 붙인다. 원본의 글자 크기 수는 고칠 대상이 아니라 `type-scale`이 실패 대신 `warn:` 줄로 나온다(다른 규칙은 그대로 실패). `var(--x)`로 쓴 토큰은 모두 `:root`에 정의한다(`token-undefined`).
- 자리: 기존 화면 안에 들어가는 기능(탭·창·옆 패널·단계)이면 그 틀을 함께 그린다. 기존 화면 캡처를 배경 이미지로 깔지 않고, 머리·내비·탭 줄만 토큰으로 간단히 다시 그린 뒤 새 부분을 그 안에 둔다(탭이면 새 탭이 선택된 모양). owner가 「어디에 붙는지」를 보고 고르게 하려는 것이다.
- 견본 값(요구에 없는 정책 수치로 만든 금액, 가짜 후기·건수 등 `brief.md` §3)을 담은 요소에 `data-sample`을 붙인다. 화면에는 「견본」·「예시」 배너·칩·워터마크를 넣지 않는다(첫 화면을 가리고 비교를 흐린다). 견본 목록은 handoff §9에 적는다.
- 입력에는 보이는 라벨(`<label for>` 또는 감싼 `<label>`)을 붙인다. placeholder만 있는 입력은 시안 그대로 구현으로 옮겨진다(`placeholder-label`). 필수 표시 별표(`*`)는 CSS `::after`가 아니라 라벨 글자로 쓴다(캡처 측정이 CSS로 그린 별표를 못 읽어 「필수 표시 없음」으로 잡는다). 보이는 라벨이 없는 검색칸은 `aria-label`을 붙인다(`type="hidden"`은 검사하지 않음).
- 상태 표시: 기본 화면 바깥 요소에 `data-state="default"`, 그 아래 「상태」 띠에 빈·오류를 작게 나란히(`data-state="empty"`, `data-state="error"`). 로딩·긴 내용 등 추가 상태는 brief의 상태 목록에 있으면 같은 방식으로 더하고 `check.mjs --states default,empty,error,loading`.
- 랜딩·새 미감 안(새 서비스 첫 페이지, 홍보 화면)은 `<html data-kind="landing">`을 붙이고 완성된 사이트처럼 만든다. `check.mjs`가 아래 셋을 잡는다.
  - 그림 자리를 빈 색 상자로 두지 않는다(`empty-image`). 인라인 SVG나 CSS로 그린 그림(빈 요소면 `role="img" aria-label="…"`), 또는 견본 사진 틀(사진이 들어갈 구도를 선·도형으로 그린 것)을 쓴다.
  - 목록을 관리자 표(`<table>`)로 두지 않는다(`landing-table`). 카드·특징 줄·단계 그림처럼 사이트 모양으로 쓴다.
  - 빈·오류 상태는 본문 끝에 붙이지 않고 `<main>` 밖의 따로 된 판(`<section data-state-panel aria-label="상태">`)에 두고, 위에 구분선과 여백을 크게 둬 페이지의 일부로 읽히지 않게 한다(`state-panel`).
  - 기계로 못 잡는 것: 제목과 본문의 글자 크기·굵기 대비가 뚜렷한지(제목이 본문의 2배 안팎), 구역 사이 여백이 같은 리듬으로 반복되는지(구역 간 > 구역 안 > 요소 간). §3 캡처를 볼 때 판정한다.
- 390 폭에서도 읽히게: 가로 넘침 없음, 표는 카드 목록이나 핵심 열만으로 바꾼다. 칩·탭 줄을 가로 스크롤로 두면 폰에서 스크롤 막대가 숨어 뒤가 잘려 보인다(capture `clipped`의 `scroll-x`). 폰에서는 줄바꿈 격자로 바꾼다.
- 의미 있는 태그(`main`·`nav`·`table`·`button`·`label`)를 쓴다. 구현으로 옮길 때 그대로 컴포넌트가 된다.
- 첫 줄은 `<!doctype html>`(없으면 quirks 모드로 그려진다), 둘째 줄 주석에 안 이름과 축: `<!-- A · 표 + 상세 패널 · 축: 배치 -->`.

## 2. 렌더 순서

1. 추천 안을 먼저 끝까지(기본·빈·오류, 1440·390) 만들고 check·캡처까지 통과시킨다.
2. 둘째 안은 같은 토큰·예시 데이터로 축만 바꿔 만든다. 첫 안을 복사해 색만 바꾸지 않는다.
3. 두 안이 끝나면 `brief.md` §4의 두 안 차이 시험(제목·주 단추 문구 바꿔 넣기)을 캡처로 다시 한다. 비슷하면 둘째 안을 셋째 카드로 바꿔 다시 렌더한다.

## 3. 점검과 캡처

`S`는 이 스킬 폴더, `M`은 결과 폴더(`mockup-<slug>`)의 절대 경로. ui-ux-polish·artifact는 이 스킬과 같은 스킬 폴더에 설치돼 있다고 본다(`$S/../ui-ux-polish`). 다른 곳이면 그 경로로 바꾼다.

```sh
S="<이 스킬 폴더>"; M="<결과 폴더 mockup-<slug>>"; UX="$S/../ui-ux-polish/scripts"
node "$S/scripts/check.mjs" "$M"                                        # 종료 0까지 고침
P=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')   # 빈 포트 (고정 포트는 다른 작업과 겹친다)
python3 -m http.server "$P" --bind 127.0.0.1 --directory "$M" &  SRV=$!   # 캡처용 로컬 서버 (끝나면 kill $SRV)
sleep 1; curl -s "http://127.0.0.1:$P/A.html" | sed -n 2p                # 이 결과 폴더의 A 안 이름 주석이 나와야 한다. 아니면 멈춘다
node "$UX/capture.mjs" "http://127.0.0.1:$P/A.html" --out "$M/shots/A" --viewports 1440x600,390x600 --reflow
node "$UX/capture.mjs" "http://127.0.0.1:$P/B.html" --out "$M/shots/B" --viewports 1440x600,390x600 --reflow
kill $SRV
```

- 다른 서버가 이미 그 포트를 쓰면 `http.server`는 조용히 실패하고 capture는 다른 폴더의 페이지를 찍은 채 통과 숫자를 낸다. 그래서 빈 포트를 고르고, `curl` 줄이 이 결과 폴더의 둘째 줄 주석(`<!-- A · … -->`)을 내는지 보고 찍는다.
- 찍은 뒤 휴대폰 폭 그림이 첫 화면 반복이 아닌지 본다. browser-capture-tips가 있으면 `node "$S/../browser-capture-tips/scripts/check-shot.mjs" "$M"/shots/*/w390.png "$M"/shots/*/w320.png --bands 600`(ImageMagick 7 필요), 없으면 w390을 직접 연다. 출력 숫자가 모두 통과여도 그림이 위쪽 600px를 이어 붙인 모양일 수 있다. 반복이면 다시 찍고, 또 나오면 `--viewports`의 높이를 문서 높이로 키운다(예: `390x2400`).

- `--reflow`는 320 폭(`w320.png`), 글자만 200%, 글자 간격 넓힘을 더 잰다. 1440에서는 Tab 이동(초점 보임·고정 머리에 가림)을 잰다. 시안은 정적이라 이 측정이 싸다.
- brief의 「누가·기기」에 태블릿이 있으면 `--viewports`에 `768x600`을 더한다(Material의 중간 창 크기 600–839).

- 창 높이는 600으로 둔다. 캡처는 전체 페이지라 내용만큼 길어지고, 내용이 창보다 짧으면 아래가 빈 여백으로 찍혀 canvas가 「잘린 캡처 의심」을 낸다. 그래서 시안에 `vh`·`dvh`·`svh` 단위를 쓰지 않는다(`check.mjs` `vh`).
- 통과 기준(capture 출력 한 줄씩): `contrast fails 0`, `page h-scroll false`(320 포함), `console 0`, `broken img 0`, `focus 0`(1440, 초점 보임·가림), `form 0`(placeholder만 있는 입력·연결 안 된 라벨 등), `clipped`는 `metrics.json`의 `clipped[].kind`가 `ellipsis`·`line-clamp`(의도한 말줄임)인 것만 남아야 한다. `scroll-x`(숨은 가로 스크롤)·`clipped-x`·`clipped-y`·`text-overflows-box`는 고친다. 실패면 시안을 고치고 다시 찍는다. 출력 통과에 더해 w390 그림이 반복 조각이 아니어야 통과다(`check-shot.mjs --bands` 또는 눈으로).
- `focus`가 `no-indicator`면 그 요소의 `outline: none`을 지우거나 토큰 색의 초점 테두리를 그린다. `form`이 `required-unmarked`면 필수 칸 중 표시가 빠진 칸이 있다는 뜻이니 라벨 글자에 `*`나 「필수」를 넣는다(CSS `::after` 별표는 측정이 못 읽으니 쓰지 않는다).
- 대비 쌍만 따로 볼 때는 `node "$UX/contrast.mjs" '#59636e' '#ffffff'`(hex만 받는다. `#`는 있어도 없어도 되지만, 붙이면 셸이 따옴표 없는 `#`를 주석으로 읽어 인자가 사라지니 따옴표로 감싼다. `rgb(...)`는 hex로 바꿔서. hex가 아니면 종료 2).
- `small targets`는 시안에서는 참고만(구현 때 컴포넌트 크기를 따른다).
- 종료 3(ego-browser 없음)이면 ego-browser 스킬로 같은 주소를 1440·390에서 전체 화면 캡처하고, 대비는 토큰 쌍을 `contrast.mjs`로 확인한다. 보고에 「측정 없이 캡처만」이라고 적는다.
- `shots/*/w1440.png`와 `w390.png`는 안마다 직접 본다. capture 출력이 모두 통과여도 전체 캡처가 첫 화면(창 높이만큼)을 세로로 반복해 이어 붙인 그림일 수 있고, 출력 숫자로는 드러나지 않는다(위 반복 조각 확인과 함께).
- 랜딩·새 미감 안은 캡처를 보고 「완성 사이트처럼 보이나」를 판정한다. 실제 서비스 첫 페이지 옆에 두었을 때 빈 상자·관리자 표·붙은 상태 카드·밋밋한 글자 대비·들쭉날쭉한 여백 중 하나라도 보이면 「아니오」이고 고쳐 다시 찍는다. 비교판 메모에 「완성도 · 예」 또는 「완성도 · 아니오: <무엇이>」를 적는다.
- 카드 주장 확인: 캡처를 보며 카드에 적은 「첫 화면」(먼저 보이는 것)과 「주 작업 N번」이 1440·390에서 실제로 맞는지 본다. 비교판 메모에 「카드대로」 또는 「다름: <무엇이>」를 적는다. 다르면 카드를 고치거나 시안을 고친다.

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
      "notes": [ { "tone": "low", "text": "축 · <배치>\n자리 · <기존 화면 안 탭 등>\n주 작업 <N>번 · 카드대로\n<장점 한 줄>" },
                 { "tone": "info", "text": "큰 변경 · 없음" } ] },
    { "id": "B", "title": "B · <이름>", "images": [ … ], "notes": [ … ] },
    { "id": "C", "title": "C · <이름> (카드만)", "kind": "mockup", "w": 520, "h": 360,
      "html": "<div class=\"mk\"><div class=\"mk-big\">C · <이름></div><div class=\"mk-sub\">렌더하지 않음 · <한 줄></div></div>" } ] }
```

```sh
python3 "$S/../artifact/render.py" canvas "$M/canvas/data.json" --canvas-out "$M/canvas/out"
```

- 경고 「잘린·빈 캡처 의심」은 0이어야 한다. 나오면 그 안을 다시 찍는다. 예외: 휴대폰 위주 화면을 1440에서 가운데 좁은 단(`max-width` 가운데 정렬)으로 그려 좌우가 원래 한 색 여백이면 다시 찍지 않고, 그 판 메모에 「1440 좌우 여백은 의도(가운데 단 N px)」를 적고 넘어간다(artifact canvas reference의 「원래 여백이면 그대로」와 같은 기준). 캡처가 정말 잘렸는지는 그림을 열어 본다.
- canvas 산출물(`canvas/out`의 `.dc.html`·이미지)은 열지 않고 렌더 출력으로 판단한다.
- Artifact 도구가 없으면(Codex) 렌더까지 하고, 캡처 경로와 방향 카드 표로 고르게 한다.
- 고친 안·섞은 안은 앞선 파일을 덮어쓰지 않고 새 파일로 둔다(`A2.html`, `AB.html`, 캡처는 `shots/A2/`). owner가 앞선 안으로 돌아갈 수 있어야 한다. 요구가 바뀌어 고치는 것이면 시안보다 `brief.md`를 먼저 고친다(시안이 아니라 brief가 원본).
- owner가 섞어 달라고 하면 섞을 단위를 영역으로 되물어 적는다(예: 「배치 A, 요약 띠 B, 폰 카드 A」). 그대로 섞은 안을 새 파일(`AB.html`)로 렌더해 check·캡처를 다시 하고 판을 하나 더한다. 「A의 느낌 + B의 색」처럼 영역이 없는 요청은 어느 영역인지 한 번 묻는다.
- owner가 고르면 그 결론을 canvas 댓글에 남기고 handoff로 넘어간다. 결과 폴더가 임시 폴더면 handoff 전에 SKILL.md §3대로 옮긴다.
