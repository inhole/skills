# report: 보고서 한 장

조사 문서, 작업 결과 보고, 설명 페이지. 읽는 사람은 개발자가 아닐 수 있다(운영·CS·대표).
순서는 틀이 고정한다: 첫 화면(제목·한 줄 결론·숫자 카드·요점) → 정해 주실 것 → 목차(절 4개 이상) → 절 → 맨 아래 접힌 「참고」.
예시: `kinds/report/example.json`(블록 종류를 모두 씀), 작업 결과 보고(한 일·달라진 것·다음·막힌 것)는 `kinds/report/example-update.json`. 스키마: `kinds/report/schema.json`(모르는 칸은 오류).

```json
{
  "title": "목록 화면 속도 개선",
  "guide": false,
  "lead": "한 줄 결론. 무엇을 하자/무엇이 문제다를 한 문장으로",
  "stats": [{"value": "0.8초", "title": "라벨", "text": "보조 설명(선택)", "tone": "danger | warn | ok | info (선택)"}],
  "summary": ["왜 중요한지 2~4줄"],
  "decisions": [{"id": "D1", "question": "물을 것", "options": ["안 A", "안 B"], "recommend": "안 A", "why": "추천 이유 한 줄(선택)"}],
  "sections": [
    {"id": "now", "title": "절 제목", "lead": "이 절의 한 줄 요지(선택)", "blocks": [
      {"type": "text", "text": "문단. 빈 줄로 나눔"},
      {"type": "stats", "items": [{"value": "115건", "title": "라벨", "text": "선택", "tone": "선택"}]},
      {"type": "table", "columns": ["항목", "값"], "rows": [["a", "1"]], "caption": "선택"},
      {"type": "list", "items": ["항목"], "ordered": false},
      {"type": "callout", "tone": "info | warn | danger | ok", "title": "선택", "text": "안내"},
      {"type": "steps", "items": [{"title": "단계", "text": "선택"}, "글자만도 됨"]},
      {"type": "image", "src": "data.json 기준 상대 경로.png", "alt": "필수", "caption": "선택"},
      {"type": "image", "src": "pc.png", "src_phone": "phone.png", "alt": "같은 화면 PC·휴대폰 짝"},
      {"type": "pair", "before": {"src": "asis.png", "alt": "필수", "caption": "선택"}, "after": {"src": "tobe.png", "alt": "필수", "label": "선택(기본 「바뀐 뒤」)"}},
      {"type": "details", "title": "접어 둘 제목", "text": "선택", "items": ["선택"]}
    ]}
  ],
  "meta": [{"label": "기준", "value": "맨 아래 「참고」에 접혀 들어감"}],
  "refs": ["근거·출처 한 줄씩(맨 아래 「참고」)"],
  "footer": "선택"
}
```

## 내용 규칙

아래 기준을 넘거나 작업 정보·번호표가 본문에 있으면 렌더가 `경고: 내용(<규칙>) <칸>: …`을 낸다(렌더는 됨). 그 칸을 고친다. 일부러 둔 것(인용·고유명)이면 두고 보고에 적는다.

- 설명·보고와 따라 하기를 한 문서에 섞지 않는다. 섞이면 따라 하기를 `guide` 문서로 나눈다.
- 첫 화면만 읽고 결정할 수 있게: `lead` = 한 줄 결론(한 문장, 120자 이하), `stats` = 결론을 받치는 숫자 2~4개, `summary` = 왜 중요한지 2~4줄, `decisions` = 해야 할 결정과 추천.
- 본문에 쓰지 않는 것: 날짜·커밋·브랜치·환경(dev/prod)·파일 경로·`file:line`·볼트 티켓 경로·작업자·「읽기만 했다」 같은 작업 방식. 필요하면 `meta`·`refs`(맨 아래 접힌 「참고」)나 `details` 블록에만.
- 코드 식별자·영어 약어·내부 번호는 쉬운 말로(「PAID 139건」 → 「결제 완료 주문 139건」). 개발자용 설명은 `details`로 접는다.
- 결론을 좌우하는 숫자(돈·건수·비율)는 글 속에 묻지 말고 `stats`로.
- 표는 칸끼리 비교가 꼭 필요할 때만, 8행·4열 이하. 「항목 | 설명」 두 칸 표는 목록이나 글로. 길면 핵심만 남기고 나머지는 `details`.
- 굵게는 결론 한 곳만.
- 절 제목은 질문이나 요지로(「어긋남 목록(심각도순)」보다 「무엇이 어긋나나」). 절 4~7개 권장.
- 결정 질문은 사람 말로, 번호표 없이(「D1. 캐시 위치」가 아니라 「결과를 어디에 기억해 둘까」). `id`는 화면에 찍히지 않는다.
- **따라 하기 안내**(읽는 사람이 비개발자이고 단계를 따라 하게 하는 게 목적: 설치·사용·신청 안내)면 `"guide": true`를 주고 이 모양으로 쓴다. 조사·보고 문서의 규칙(숫자 카드·결정·절 4~7개)은 따르지 않는다.
  - `lead`에 끝나면 무엇이 되는지 한 줄. `stats`·`decisions`·목차는 쓰지 않는다.
  - 본문은 `steps` 하나가 중심: 단계 5개 이하, 단계마다 `title`은 할 일 한 마디, `text`는 한두 문장. 단계가 더 많으면 묶거나 문서를 나눈다.
  - 펼쳐 둘 것은 절 3개·표 1개·안내 상자(`callout`) 1개까지(꼭 지켜야 하는 주의 하나만). 세부 설명·예외·「잘 안 될 때」는 `details`로 접는다.
  - 기준을 넘으면 렌더가 `경고: 따라 하기 안내 분량: …`을 낸다. 없어질 때까지 줄이거나 접는다.
- `decisions`의 `recommend`는 `options` 중 하나와 글자가 같아야 추천 카드로 강조된다. 다르면 아래 「추천」 줄로 나오고 경고가 난다.

## 첫 화면 확인 (렌더 뒤)

- `python3 render.py --outline <data.json>`: 첫 화면과 절 제목만 글로 낸다. HTML을 열지 않고 「첫 화면만 읽고 결정할 수 있나」「절 제목만으로 뜻이 통하나」를 본다.
- 독자 시험(선택·효과 검증 전, `decisions`가 있고 독자가 비개발자일 때): 맥락 없는 서브에이전트에게 `--outline` 출력만 주고 「결론은?」「정할 것과 추천은?」「모르는 말이 있나?」를 묻는다. 내 정답과 다르면 그 칸만 고친다. 서브에이전트가 없으면 건너뛰고 보고에 「독자 시험 안 함」.

## 렌더 규칙

- 필수: `title`, `sections`(1개 이상), 절마다 `title`·`blocks`(1개 이상). 블록마다 종류별 필수 칸(text: `text`, table: `columns`·`rows`, list·steps·stats: `items`, stats 항목: `value`·`title`, callout: `text`, image: `src`·`alt`, pair: `before`·`after`(각각 `src`·`alt`), details: `title`).
- `id`(절·결정)는 겹치면 오류. 글 칸은 HTML을 쓰지 않는다(이스케이프됨). `` `코드` ``와 `**굵게**`만 된다.
- 표는 좁은 화면(휴대폰)에서 행마다 카드로 바뀐다(칸 이름이 라벨). `steps`는 좁으면 세로.
- `image`에 `marks: [{"x","y","w","h","label","tone"?}]`(PNG 픽셀 좌표, tone 기본 danger)를 주면 번호 상자를 그린다. ui-ux-polish `metrics.json`의 `marks[].boxes`를 그대로 옮긴다(label = 지적 번호).
- `image`에 `src_phone`을 더하면 위 「휴대폰」 전환에서 그 이미지를, 「PC」에서는 `src`를 보인다(같은 화면의 PC·휴대폰 캡처 짝). 없으면 두 모드 모두 `src`. `marks`는 `src`에만 그린다.
- 지금/바뀐 뒤(as-is/to-be) 캡처는 `image` 두 개 대신 `pair` 하나로: 넓은 화면은 좌우 2열, 좁은 화면·「휴대폰」 전환은 위아래. 라벨 기본 「지금」「바뀐 뒤」, `label`로 바꾼다. 두 칸은 `image`와 같은 칸(`src_phone`·`caption`·`marks`)을 쓴다.
- 렌더가 `경고: 잘린 캡처 의심 …`을 내면 캡처가 화면 밖을 찍은 것이다. 요소를 `scrollIntoView`한 뒤 찍거나, 창보다 긴 요소는 창을 키우거나 전체 페이지로 다시 찍는다. 원래 빈 여백이면 그대로 둔다.
- 전체 화면 캡처를 요소 좌표(CSS px)로 잘라 낼 때 배율이 1이 아니면(확대·레티나) 여백이 붙는다. 찍을 때 `devicePixelRatio`를 적어 두고(compare 캡처는 `scale` 줄) 자른 그림 가장자리를 열어 확인한다. 어긋나면 배율 100%(⌘0)나 요소 기준 clip으로 다시 찍는다.
- `image`는 파일 안에 그대로 들어간다(줄이지 않음). 큰 캡처는 미리 줄인다. 링크(http)는 넣지 않는다. 출처 주소는 글자로 적는다.
- `decisions`가 비면 「정해 주실 것」이 빠진다. 인쇄하면 접힌 블록이 펼쳐진다.
- 렌더: `python3 render.py report <data.json> [-o <out.html>]`. 오류(종료 2)면 출력된 칸만 고친다.
