# canvas: 더 볼 것

`kinds/canvas/reference.md`에서 필요할 때만 읽는 절차.

## DOM만 고쳐 찍기 (코드 고치기 전 「바뀐 뒤」 판)

코드를 고치기 전(구현 없이 시안만)이면 실제 로컬 화면을 띄워 DOM만 바꿔 찍는다. 뼈대 목업보다 실제 부품·간격이 그대로 남는다.

1. ego-browser로 로컬 화면을 열고 1440 폭을 맞춘 뒤, 데이터가 다 그려질 때까지(목록 줄·불러오는 중 문구 사라짐) 조건 대기한다.
2. 그 상태를 만드는 동작(창 열기·칸 채우기·「다음」 클릭·탭 전환)을 진짜 클릭·입력으로 모두 끝낸다.
3. 그다음 `page.evaluate`로 DOM을 고친다: 뺄 칸·열은 `remove()`, 이름·문구는 텍스트 노드(`TreeWalker`)만 바꾸고, 목록 줄은 가짜 데이터 10행으로 채우고, 개인정보·QA 문구와 개발 환경 안내는 지운다. 메뉴를 더하면 옆 메뉴 링크를 복제해 클래스(켜짐·꺼짐)를 맞춘다.
4. 고친 직후 같은 라운드에서 바로 찍는다(창이면 애니메이션 끝 대기 뒤). 고친 뒤 클릭 같은 React 동작을 이어 하면 창이 멈춘다(`browser-capture-tips` 5절). 창의 두 단계(입력 → 확인)를 다 찍으려면 단계마다 라운드를 새로 열어 다시 동작한 뒤 고친다.
5. 「지금」 판도 같은 화면에서 개인정보·QA 문구만 바꿔 찍어 두 판의 데이터를 맞춘다.

판 메모나 요약에 「코드 수정 없이 화면만 고쳐 찍은 시안」임을 적지 않는다(아티팩트에 작업 이야기를 넣지 않음). 대신 간이 스펙에 적는다.

## ui-ux-polish 결과 옮기기 (손 변환)
| ui-ux-polish | canvas data.json |
|---|---|
| 화면 하나(캡처 1440·390) | 판 하나, `images` 두 개(PC `width` 855, 휴대폰 375, 긴 캡처는 `crop_h`) |
| finding | 그 화면 판의 메모 한 개(`F<n> 심각도 · 문제\n근거\n고칠 방향`) |
| severity 높음·중간·낮음 | `tone` high·mid·low |
| 고친 finding(수정 결과 확인) | `tone` done |
| 여러 화면 공통 finding | `summary.notes`, 각 판에는 `info` 메모 「공통: F1·F2」 |
| marks(번호 상자) | 그 이미지의 `marks`(`metrics.json` `marks[].boxes` 그대로, label = 지적 번호) |
| 고칠 묶음·추천 | `summary.lines` |

## 폴더·배치
- 폴더: `project/canvas.json`, `project/Main.dc.html`(요약), `project/B-<id>.dc.html`(판마다, id만이라 판을 끼우거나 빼도 다른 판 이름은 그대로. id가 정리 뒤 겹치면 `B<N>-<id>`), `assets/<이름>-<내용 해시>.jpg`, `manifest.json`(파일이름 → 로컬 경로).
- 배치는 자동: Main (0,0), 요약 메모는 Main 오른쪽에 3개씩, 판은 2열 격자(줄 사이 120px), 판 메모는 판 오른쪽 40px에 세로로. 겹치면 종료 1.
- 판 형식: Design 타입 지침은 판을 스크립트로 만들지 말라고 하지만, 이 생성기는 지침의 판 형식 그대로(support.js 줄, `x-dc`·`helmet`, 고정 w×h 루트, `$preview` 스크립트) 손으로 고칠 수 있는 정적 HTML을 쓴다. 게시 뒤 작은 수정은 판 파일을 직접 고쳐도 된다.
- 이미지 자리표시: 이미지는 `src="__ASSET__<파일이름>__"` 자리표시로 들어간다. 다시 렌더하면 자리표시가 되살아나므로 같은 `uploads.json`으로 bind를 다시 한다. 출력의 「새로 올릴 것」은 `<폴더>/uploads.json`에 없는 이미지만 센다. 파일 이름에 내용 해시가 붙어 같은 이름으로 다시 찍은 그림도 새로 올릴 것으로 나온다(`uploads.json`의 옛 줄은 그대로 둬도 된다).
- 다시 렌더해 빠진 판이 있으면 `지울 것(MCP는 remove 목록, claude.ai 도구는 files에 null): project/…`가 나온다. 다음 게시에 그 경로를 넘긴다: `publish_files`는 `remove:["project/…"]`, claude.ai 도구는 `files`에 `null`(게시본은 빠진 파일을 남긴다). 바로 전 렌더와만 비교하므로 여러 번 렌더했으면 게시본 파일 목록(MCP `list_files`, claude.ai 도구 `list scope:"files"`)에 있고 `project/`에 없는 판도 같은 방법으로 지운다.
