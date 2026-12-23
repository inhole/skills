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
- 이미지 경로는 data.json 기준. 렌더가 가로 1200 이하 JPEG로 줄여 `assets/`에 복사한다(macOS `sips`). `width`는 판에 보일 폭(기본 원본 폭), `crop_h`는 위쪽만 보일 높이. `marks`(report `image.marks`와 같음, PNG·JPEG 원본 좌표)는 `width` 비율로 줄여 번호 상자로 그린다.
- 판 크기: 이미지 폭 합 + 여백, 높이는 가장 높은 이미지 + 머리. `w`·`h`로 덮어쓴다. 4000px 넘으면 경고.
- `mockup` 판의 `w`·`h`는 틀 포함 크기다. 틀(판 제목 28px, 여백 위 32·좌우 48, 제목 아래 20)이 `overflow: hidden`이라 내용이 들어갈 칸은 `w - 96` × `h - 95`(아래 여백까지 보이려면 `h - 127`). 목업 html의 `width`·`height`(px)가 이 칸보다 크면 렌더가 `경고: 판 <id> 목업 내용이 틀 안 칸보다 큼`을 낸다.
- 메모 `tone`: `high` 빨강, `mid` 주황, `low` 파랑, `info` 회색, `done` 초록(수정 결과 캔버스에서 고친 항목). 한 메모는 3~4줄(무엇·근거·고칠 방향).
- `mockup` 판: compare 목업 조각 클래스(`mk`·`mk-big`·`mk-sub`·`mk-btn`·`mk-new`·`mk-tbd`·`mk-del`). `before`는 앞에 있는 판 id, 그 판 바로 오른쪽에 놓인다. 스크립트·외부 URL·data URI는 검사에서 막힌다(종료 1).

## 「바뀐 뒤」 판
- 기본은 실제 구현의 로컬 캡처다(`images`, 1440 + 390). 가짜 데이터 10행 이상, 빈·불러오는 중·오류 상태도 따로 둔다.
- `mockup` 조각은 구현 전 아주 작은 변경(문구·색·단추 하나)에만, 실제 부품·칸 이름으로 쓴다. 칸·창을 더하는 목록·폼 변경은 뼈대 목업으로 하지 않는다.
- 코드를 고치기 전(구현 없이 시안만)이면 로컬 화면의 DOM만 바꿔 찍는다(`kinds/canvas/more.md` 「DOM만 고쳐 찍기」).
- 쓰기가 막히는 화면(권한 없음·읽기 전용)은 누르기 전에 막힌 것과 갈 곳이 뚜렷한지 본다. 쓰기 버튼은 없애거나 눌렀을 때 실패를 알린다. 목업은 제목에 「권한 없음」을 적으면 안내만 검사한다(버튼·캡처는 눈으로).
- 게시 전 대조: `decisions` 항목마다 보이는 「바뀐 뒤」 판을 하나씩 짚는다. 없거나 다르면 고친 뒤 게시한다.
- `decisions`가 있는데 「바뀐 뒤」 판(`before`가 있거나 제목에 「바뀐 뒤」)이 캡처 없이 데이터 행(`<tr>`·`<li>`) 10개 미만 목업이면 렌더가 `경고: 판 <id> 「바뀐 뒤」가 뼈대뿐`을 낸다. 캡처로 바꾼다(움직임 목업 `@keyframes`는 빠짐).

## 명령
```sh
python3 render.py canvas <data.json> --canvas-out <폴더> [--doc-url <url>] [--batch 5]
python3 core/bind_assets.py <폴더>/manifest.json <폴더>/uploads.json <폴더>
```
- 폴더: `project/canvas.json`·`Main.dc.html`·`B-<id>.dc.html`(판마다), `assets/*.jpg`, `manifest.json`. 배치는 자동이고 겹치면 종료 1. 다시 렌더했을 때(`지울 것`·bind 다시)는 `kinds/canvas/more.md` 「폴더·배치」.
- 출력 마지막 줄들: 판·메모·이미지 수, `업로드 N`(25장씩), `게시 1: canvas.json Main` / `게시 2~: 판 묶음`(기본 5개).
- `경고: 잘린 캡처 의심`·`빈 캡처 의심`이면 요소를 화면 안으로 스크롤하거나 창을 키워 다시 찍는다(원래 여백이면 그대로).

## 게시·댓글 흐름
1. Design 타입으로 캔버스 생성: `{type_url:<Design 타입 url>, title:<제목>, auto_open:"after_first_write"}` → `url`.
2. 업로드: `{action:"publish", url, asset:true, file_paths:[manifest 값들]}`(25장 넘으면 출력의 묶음대로 나눔) → 파일이름별 url로 `<폴더>/uploads.json`(`{"<파일이름>.jpg":"/_blob/<id>"}`) → bind(빠진 업로드가 있으면 멈춘다).
3. `root=<폴더>`로 출력의 `게시 1`(`project/canvas.json`+`project/Main.dc.html`)을 한 번에.
4. 출력의 `게시 2~`를 묶음마다 한 번에. 실패한 묶음만 다시.
5. owner에게 캔버스 링크와 한 줄: 「메모마다 댓글로 OK 또는 수정 요청, 'Claude에게 보내기'」.
6. 댓글은 `ArtifactComments`로 읽고 답한다. 수정이면 data.json만 고쳐 다시 렌더 → 새 이미지만 업로드해 `uploads.json`에 더함 → bind → 바뀐 판(과 배치가 바뀌면 canvas.json)만 게시. 출력에 `지울 것`이 있으면 그 경로를 `null`로 같이 넘긴다.
7. 확인이 끝나면 결론을 댓글로 남긴다. 간단 변경은 댓글 OK가 간이 스펙 승인이고, 구현 착수는 따로 지시를 받는다.

### Claude Code: claude-artifacts MCP로 게시
위 1~4는 claude.ai Artifact 도구 문법이다. Claude Code에서 `mcp__claude-artifacts__*`가 있으면 아래 순서로 한다(지연 로드면 ToolSearch로 먼저, 칸 이름은 도구 스키마대로).
1. `guide`(intent `design`)를 먼저 읽는다(Design 타입 slug·판 형식).
2. `create_from_type`(Design 타입 slug, 제목) → 캔버스 slug·버전.
3. `upload_asset`으로 manifest의 이미지를 올리고 돌려받은 `/_blob/<id>`로 `<폴더>/uploads.json`을 채운 뒤 bind한다.
4. `publish_files`(slug, `base_version`=직전 버전, `mode:"patch"`)로 `project/`의 `canvas.json`·`Main.dc.html`·`B-*.dc.html`을 `as`=`project/<파일이름>`으로 보낸다. 판은 나누지 않고 한 번에 보낸다. 지울 판은 `null` 대신 `remove` 목록에 넣는다.
5. 이후는 위 5~7과 같다. 댓글은 `read_comments`·`reply_comment`(공유했으면 `reply_shared_comment`). 공유한 캔버스는 게시·업로드에 `shared_live`(`get_artifact`의 `read` 값)를 준다. 수정은 바뀐 파일만 4번처럼 보낸다.

## 규칙
- 생성한 `.dc.html`·canvas.json·이미지는 열지 않고 렌더 출력으로 판단한다.
- 판은 Design 타입 지침의 판 형식 그대로인 정적 HTML이다. 게시 뒤 작은 수정은 판 파일을 직접 고쳐도 된다.
- 판 규칙 검사(`check_canvas`)가 실패하면 Design 타입 지침이 바뀐 것일 수 있다(스킬 피드백).
- ui-ux-polish 결과(화면·finding·marks)를 data.json으로 옮길 때는 `kinds/canvas/more.md` 「ui-ux-polish 결과 옮기기」.
