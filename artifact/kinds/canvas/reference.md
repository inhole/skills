# canvas: Design 캔버스로 화면 확인받기

기존 화면 수정·간단한 변경, 화면 리뷰 지적을 claude.ai Design 캔버스(판 + 메모)로 보여 주고 댓글로 확인받는다. 판은 정적 그림과 메모만(클릭·상태 전환 없음), 라이트 고정.
게시는 claude.ai Artifact 도구가 있는 세션(Claude) 또는 Claude Code의 claude-artifacts MCP(`mcp__claude-artifacts__*`) 세션만 된다. Codex는 렌더까지 하고 게시는 Claude에 넘긴다. Design 타입 url은 `local/local.md`에 있거나 Artifact `list scope:"types"`로 찾는다.

## data.json
```json
{ "title": "화면 리뷰", "doc_url": "https://claude.ai/… (선택, Main 판 「자세한 문서」)",
  "ticket": "PROJ-1 (선택, 화면에 안 보임)", "decisions": ["D1 · 목록에 상태 칸을 더한다"],
  "summary": { "lead": "13개 화면 · 지적 14개", "lines": ["A · 대비 (추천)", "B · 배치"],
    "notes": [ { "tone": "high", "text": "F1 공통 · …" } ] },
  "boards": [
    { "id": "S01", "title": "홈", "images": [
        { "src": "shots/home-pc.png", "label": "PC 1440 (60%)", "width": 855 },
        { "src": "shots/home-m.png", "label": "휴대폰 390 (위쪽 일부)", "width": 375, "crop_h": 1500 } ],
      "notes": [ { "tone": "mid", "text": "F6 중간 · 무엇이 문제\n근거 파일:줄\n고칠 방향" } ] },
    { "id": "S01-after", "title": "홈 · 바뀐 뒤", "kind": "mockup", "before": "S01", "w": 800, "h": 600,
      "html": "<div class=\"mk\">…</div>" } ] }
```
- 필수: `title`, `boards`(1개 이상), 판마다 `id`(겹치면 오류)·`title`, 그리고 `images` 1개 이상 또는 `kind:"mockup"`+`html`. 모르는 칸은 오류(종료 2, 칸 경로 출력, 폴더를 만들지 않음).
- `ticket`·`decisions`는 기록·점검용이라 판에 그리지 않는다(아티팩트에 작업 이야기를 넣지 않음). `decisions`는 이 캔버스가 확인받을 결정 항목(한 줄씩)이다.
- 이미지 경로는 data.json 기준. 가로 1200 이하 JPEG로 줄여 `assets/`에 복사한다(macOS `sips`). `width`는 판에 보일 폭(기본 원본 폭), `crop_h`는 위쪽만 보일 높이.
- 판 크기: 이미지 폭 합 + 여백, 높이는 가장 높은 이미지 + 머리. `w`·`h`로 덮어쓴다. 4000px 넘으면 경고.
- 메모 `tone`: `high` 빨강, `mid` 주황, `low` 파랑, `info` 회색, `done` 초록(수정 결과 캔버스에서 고친 항목). 한 메모는 3~4줄(무엇·근거·고칠 방향).
- `mockup` 판: compare 목업 조각 클래스(`mk`·`mk-big`·`mk-sub`·`mk-btn`·`mk-new`·`mk-tbd`·`mk-del`). `before`는 앞에 있는 판 id, 그 판 바로 오른쪽에 놓인다. 스크립트·외부 URL·data URI는 검사에서 막힌다(종료 1).

## 「바뀐 뒤」 판
- 기본은 실제 구현을 로컬에서 띄운 캡처다(`images`, PC 1440 + 좁은 폭 390). 가짜 데이터 10행 이상으로 채우고, 빈·불러오는 중·연동 없음(오류) 상태도 판이나 이미지로 따로 둔다.
- `mockup` 조각은 구현 전 아주 작은 변경(문구·색·단추 하나)에만 쓴다. 쓰더라도 실제 화면의 부품·칸 이름과 가짜 데이터로 실제처럼 만든다. 칸·창을 더하는 목록·폼 변경은 뼈대 목업으로 대신하지 않는다.
- 코드를 고치기 전(구현 없이 시안만)이면 실제 로컬 화면을 띄워 DOM만 바꿔 찍는다. 뼈대 목업보다 실제 부품·간격이 그대로 남는다.
  1. ego-browser로 로컬 화면을 열고 1440 폭을 맞춘 뒤, 데이터가 다 그려질 때까지(목록 줄·불러오는 중 문구 사라짐) 조건 대기한다.
  2. 그 상태를 만드는 동작(창 열기·칸 채우기·「다음」 클릭·탭 전환)을 진짜 클릭·입력으로 모두 끝낸다.
  3. 그다음 `page.evaluate`로 DOM을 고친다: 뺄 칸·열은 `remove()`, 이름·문구는 텍스트 노드(`TreeWalker`)만 바꾸고, 목록 줄은 가짜 데이터 10행으로 채우고, 개인정보·QA 문구와 개발 환경 안내는 지운다. 메뉴를 더하면 옆 메뉴 링크를 복제해 클래스(켜짐·꺼짐)를 맞춘다.
  4. 고친 직후 같은 라운드에서 바로 찍는다(창이면 애니메이션 끝 대기 뒤). 고친 뒤 클릭 같은 React 동작을 이어 하면 창이 멈춘다(`browser-capture-tips` 5절). 창의 두 단계(입력 → 확인)를 다 찍으려면 단계마다 라운드를 새로 열어 다시 동작한 뒤 고친다.
  5. 「지금」 판도 같은 화면에서 개인정보·QA 문구만 바꿔 찍어 두 판의 데이터를 맞춘다.
  - 판 메모나 요약에 「코드 수정 없이 화면만 고쳐 찍은 시안」임을 적지 않는다(아티팩트에 작업 이야기를 넣지 않음). 대신 간이 스펙에 적는다.
- 게시 전 대조: `decisions` 항목마다 그것이 보이는 「바뀐 뒤」 판을 하나씩 짚는다. 어느 판에도 안 보이는 결정, 결정과 다르게 그려진 판이 있으면 고친 뒤 게시한다.
- `decisions`가 있는데 「바뀐 뒤」 판(`before`가 있거나 제목에 「바뀐 뒤」)이 캡처 없이 데이터 행(`<tr>`·`<li>`) 10개 미만 목업이면 렌더가 `경고: 판 <id> 「바뀐 뒤」가 뼈대뿐`을 낸다. 캡처로 바꿔 다시 렌더한다.

## 명령
```sh
python3 render.py canvas <data.json> --canvas-out <폴더> [--doc-url <url>] [--batch 5]
python3 core/bind_assets.py <폴더>/manifest.json <폴더>/uploads.json <폴더>
```
- 폴더: `project/canvas.json`, `project/Main.dc.html`(요약), `project/B-<id>.dc.html`(판마다, id만이라 판을 끼우거나 빼도 다른 판 이름은 그대로. id가 정리 뒤 겹치면 `B<N>-<id>`), `assets/*.jpg`, `manifest.json`(파일이름 → 로컬 경로).
- 배치는 자동: Main (0,0), 요약 메모는 Main 오른쪽에 3개씩, 판은 2열 격자(줄 사이 120px), 판 메모는 판 오른쪽 40px에 세로로. 겹치면 종료 1.
- 출력 마지막 줄들: 판·메모·이미지 수, `업로드 N`(25장씩), `게시 1: canvas.json Main` / `게시 2~: 판 묶음`(기본 5개).
- 같은 폴더에 다시 렌더해 빠진 판이 있으면 `지울 것(게시 files에 null): project/…`를 출력한다. 게시본은 files에서 빠진 파일을 남기므로 다음 게시에 그 경로를 `null`로 넘겨 지운다. 이 목록은 바로 전 렌더와만 비교하므로, 게시 전에 여러 번 렌더했으면 Artifact `list scope:"files"`에 있고 `project/`에 없는 판을 `null`로 넘긴다.
- `경고: 잘린 캡처 의심`·`빈 캡처 의심`이면 캡처가 화면 밖을 찍은 것이다. 요소를 화면 안으로 스크롤하거나 창을 키워 다시 찍는다(원래 여백이면 그대로).
- 이미지는 `src="__ASSET__<파일이름>__"` 자리표시로 들어간다. 다시 렌더하면 자리표시가 되살아나므로 같은 `uploads.json`으로 bind를 다시 한다. 출력의 「새로 올릴 것」은 `<폴더>/uploads.json`에 없는 이미지만 센다.

## 게시·댓글 흐름
1. Design 타입으로 캔버스 생성: `{type_url:<Design 타입 url>, title:<제목>, auto_open:"after_first_write"}` → `url`.
2. 업로드: `{action:"publish", url, asset:true, file_paths:[manifest 값들]}`(25장 넘으면 출력의 묶음대로 나눔) → 파일이름별 url로 `<폴더>/uploads.json`(`{"<파일이름>.jpg":"/_blob/<id>"}`) → bind(빠진 업로드가 있으면 멈춘다).
3. `root=<폴더>`로 출력의 `게시 1`(`project/canvas.json`+`project/Main.dc.html`)을 한 번에.
4. 출력의 `게시 2~`를 묶음마다 한 번에. 실패한 묶음만 다시.
5. owner에게 캔버스 링크와 한 줄: 「메모마다 댓글로 OK 또는 수정 요청, 'Claude에게 보내기'」.
6. 댓글은 `ArtifactComments`로 읽고 답한다. 수정이면 data.json만 고쳐 다시 렌더 → 새 이미지만 업로드해 `uploads.json`에 더함 → bind → 바뀐 판(과 배치가 바뀌면 canvas.json)만 게시. 출력에 `지울 것`이 있으면 그 경로를 `null`로 같이 넘긴다.
7. 확인이 끝나면 결론을 댓글로 남긴다. 간단 변경은 댓글 OK가 간이 스펙 승인이고, 구현 착수는 따로 지시를 받는다.

### Claude Code: claude-artifacts MCP로 게시
위 1~4의 `type_url`·`action publish`·`root`·`file_paths`는 claude.ai Artifact 도구 문법이라 Claude Code에서는 안 된다. 도구 목록에 `mcp__claude-artifacts__*`가 있으면 아래 순서로 한다(지연 로드면 ToolSearch로 먼저 불러온다. 칸 이름은 도구 스키마를 따른다).
1. `guide`(intent `design`)를 먼저 읽는다. Design 타입 slug와 판 형식이 여기 나온다.
2. `create_from_type`(Design 타입 slug, 제목) → 캔버스 slug·버전.
3. `upload_asset`으로 manifest의 이미지를 올리고 돌려받은 `/_blob/<id>`로 `<폴더>/uploads.json`을 채운 뒤 bind한다(위 2와 같음).
4. `publish_files`(slug, `base_version`=직전 버전, `mode:"patch"`)로 `project/canvas.json`·`project/Main.dc.html`·`project/B-*.dc.html`을 `as`=`project/<파일이름>`으로 보낸다. 판이 여러 개여도 한 번에 보낼 수 있다(출력의 묶음 나누기는 claude.ai 도구용). 지울 판은 같은 호출에 `null`로 넣는다.
5. 이후 링크·댓글 흐름은 위 5~7과 같다. 수정 게시는 바뀐 파일만 `mode:"patch"`로, `base_version`은 마지막 게시 버전으로 준다.

## 규칙
- 생성한 `.dc.html`·canvas.json·이미지는 열지 않는다. 결과는 렌더 출력(경로·수·묶음·오류)으로 판단한다.
- Design 타입 지침은 판을 스크립트로 만들지 말라고 하지만, 이 생성기는 지침의 판 형식 그대로(support.js 줄, `x-dc`·`helmet`, 고정 w×h 루트, `$preview` 스크립트) 손으로 고칠 수 있는 정적 HTML을 쓴다. 게시 뒤 작은 수정은 판 파일을 직접 고쳐도 된다.
- 판 규칙 검사(`core/canvas.py` `check_canvas`)가 실패하면 Design 타입 지침이 바뀌었을 수 있다. 스킬 피드백에 적는다.

## ui-ux-polish 결과를 옮길 때 (손 변환)
| ui-ux-polish | canvas data.json |
|---|---|
| 화면 하나(캡처 1440·390) | 판 하나, `images` 두 개(PC `width` 855, 휴대폰 375, 긴 캡처는 `crop_h`) |
| finding | 그 화면 판의 메모 한 개(`F<n> 심각도 · 문제\n근거\n고칠 방향`) |
| severity 높음·중간·낮음 | `tone` high·mid·low |
| 고친 finding(수정 결과 확인) | `tone` done |
| 여러 화면 공통 finding | `summary.notes`, 각 판에는 `info` 메모 「공통: F1·F2」 |
| marks(번호 상자) | 메모 첫 줄 번호로 대신(판 위 상자는 아직 없음) |
| 고칠 묶음·추천 | `summary.lines` |
