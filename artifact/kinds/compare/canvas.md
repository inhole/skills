# compare: Design 캔버스 (요청 시에만)

사용자가 캔버스를 청할 때만 한다.

- 빌드: `python3 render.py compare <data.json> --from-compare <결과> -o <문서.html> --canvas-out <캔버스 폴더>`. 폴더에 `project/canvas.json`·`project/Main.dc.html`(요약)·`project/Item<N>.dc.html`(항목마다), `assets/*.jpg`, `manifest.json`(파일이름→로컬 경로)이 생긴다.
- 보드 배치 고정: Main 880x560 (0,0), 항목 N 1600x640 (0, 680+(N-1)*760). 줄 사이 120px.
- 캔버스 이미지는 `src="__ASSET__<파일이름>__"` 자리표시로 들어간다. 업로드 뒤 `bind_assets.py`가 `/_blob/<id>`로 바꾼다.
- `--canvas-url <캔버스 url>`: 문서 맨 위 「캔버스로 보기」. `--doc-url <문서 url>`: 캔버스 Main 「문서로 보기」. 둘 다 `https://claude.ai/`만 받는다.
- 보드(.dc.html)는 Design 타입 규칙을 따른다: `support.js` head 줄 그대로, `<x-dc>`·`<helmet>`, 루트 고정 w×h, 모든 요소 닫기·속성 따옴표, 끝에 `data-props='{"$preview":{…}}'` 스크립트. 스크립트·iframe·외부 URL·data: URI 금지(build가 보드마다 검사). 글자 속 `{`·`}`는 자동으로 바꾼다.
- 캔버스는 라이트 고정이다(다크 대응은 문서 페이지만).

## 게시
1. Design 타입으로 캔버스 생성: `{type_url:<Design 타입 url>, title:"<시안 제목>", auto_open:"after_first_write"}` → 캔버스 `url`. 타입 url은 `local/local.md`에 적어 두거나 Artifact `list scope:"types"`로 찾는다.
2. 이미지 업로드: `{action:"publish", url:<캔버스>, asset:true, file_paths:[manifest의 경로들]}` → 파일이름별 url로 `uploads.json`(`{"<파일이름>.jpg":"/_blob/<id>"}`) 작성 → `python3 kinds/compare/bind_assets.py <폴더>/manifest.json uploads.json <폴더>`(빠진 업로드가 있으면 멈춘다).
3. `root=<폴더>`로 `project/canvas.json`+`project/Main.dc.html`을 먼저 한 번에 게시, 그다음 `Item1.dc.html`부터 하나씩(한 번에 한 보드).
4. 문서를 `--canvas-url <캔버스 url>`로 다시 렌더해 게시. 캔버스를 `--doc-url <문서 url>`로 다시 빌드하고(자리표시가 되살아나므로 같은 `uploads.json`으로 `bind_assets.py` 다시 실행) `Main.dc.html`만 다시 게시. 문서 url을 먼저 알면 3에서 바로 `--doc-url`로 빌드한다.
