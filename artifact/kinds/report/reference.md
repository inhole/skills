# report: 보고서 한 장

조사 문서, 작업 결과 보고, 설명 페이지. 순서는 틀이 고정한다: 머리(제목·메타) → 요약 → 결정 필요 → 절.
예시: `kinds/report/example.json`(블록 종류를 모두 씀). 스키마: `kinds/report/schema.json`(모르는 칸은 오류).

```json
{
  "title": "캐시 도입 검토",
  "slug": "cache (선택, 결과 폴더 이름)",
  "lang": "ko (선택)",
  "meta": [{"label": "날짜", "value": "2026-01-15"}],
  "summary": ["첫 줄에 결론이나 요청", "둘째 줄"],
  "decisions": [{"id": "D1", "question": "물을 것", "options": ["안 A", "안 B"], "recommend": "안 A"}],
  "sections": [
    {"id": "now", "title": "절 제목", "blocks": [
      {"type": "text", "text": "문단. 빈 줄로 나눔"},
      {"type": "table", "columns": ["항목", "값"], "rows": [["a", "1"]], "caption": "선택"},
      {"type": "list", "items": ["항목"], "ordered": false},
      {"type": "callout", "tone": "info | warn | danger | ok", "title": "선택", "text": "안내"},
      {"type": "image", "src": "data.json 기준 상대 경로.png", "alt": "필수", "caption": "선택"},
      {"type": "steps", "items": [{"title": "단계", "text": "선택"}, "글자만도 됨"]}
    ]}
  ],
  "footer": "선택"
}
```

- 필수: `title`, `sections`(1개 이상), 절마다 `title`·`blocks`(1개 이상). 블록마다 종류별 필수 칸(text: `text`, table: `columns`·`rows`, list·steps: `items`, callout: `text`, image: `src`·`alt`).
- `id`(절·결정)는 겹치면 오류.
- 글 칸은 HTML을 쓰지 않는다(이스케이프됨). `` `코드` ``와 `**굵게**`만 된다.
- `steps`는 가로 화살표 상자, 좁은 화면에서는 세로. 다이어그램이 더 필요하면 이 kind로 하지 않는다.
- `image`에 `marks: [{"x","y","w","h","label","tone"?}]`(PNG 픽셀 좌표, tone 기본 danger)를 주면 번호 상자를 그린다. ui-review `metrics.json`의 `marks[].boxes`를 그대로 옮긴다(label = 지적 번호).
- `image`는 파일 안에 그대로 들어간다(줄이지 않음). 큰 캡처는 미리 줄인다. 링크(http)는 넣지 않는다. 출처 주소는 글자로 적는다.
- `decisions`가 비면 「결정 필요」 절이 빠진다.
- 렌더: `python3 render.py report <data.json> [-o <out.html>]`. 오류(종료 2)면 출력된 칸만 고친다.
