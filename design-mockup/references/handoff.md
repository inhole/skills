# handoff: 고른 안을 구현 기준으로

결과는 `mockup-<slug>/handoff.md` 한 파일. 구현 스펙(spec-driven-dev)의 화면 절과 ui-ux-polish build의 입력이 된다. 시안 HTML을 그대로 코드에 붙이지 않는다. 프로젝트 컴포넌트로 다시 만든다.

## 형식

````
# <화면> 구현 기준 — <고른 안> 안

- 고른 안: A · <이름> (<날짜> owner 선택, 섞은 점: <없음 / B의 ○○>)
- 캡처: shots/A/w1440.png, shots/A/w390.png
- 시안: A.html (판단용, 코드로 옮기지 않음)

## 1. 토큰

기존 토큰은 이름만, 새 토큰은 값까지(W3C Design Tokens Format 2025.10: 색 `$value`는 `colorSpace`·`components`(0~1)·`hex` 객체, 길이는 `{"value": 16, "unit": "px"}`).

| 쓰임 | 토큰 | 새로? |
|---|---|---|
| 본문 글자 | `--text` | 기존 |
| 선택 행 배경 | `--row-selected` | **새로 (큰 변경)** |

```json
{ "color": { "row-selected": { "$type": "color",
  "$value": { "colorSpace": "srgb", "components": [0.933, 0.957, 1], "hex": "#eef4ff" },
  "$description": "목록에서 선택한 행 배경. --text와 대비 14.31:1" } },
  "space": { "panel-gap": { "$type": "dimension", "$value": { "value": 16, "unit": "px" } } } }
```

## 2. 컴포넌트 매핑

| 화면 영역 | 쓸 컴포넌트 (props) | 새로? |
|---|---|---|
| 상단 필터 | `Select` size md ×2, `Input` search | 기존 |
| 목록 | `Table` + 행 클릭 | 기존 |
| 상세 패널 | — | **새로: `SidePanel`** |

## 3. 상태

| 상태 | 보이는 것 | 문구 | 시안 |
|---|---|---|---|
| 기본 | … | … | A.html 위 |
| 빈 | … | 「<실제 문구>」 + 주 버튼 | A.html 상태 띠 |
| 오류 | … | 「<실제 문구>」 + 다시 시도 | A.html 상태 띠 |
| 로딩 | 표 자리 skeleton 5행 | — | 렌더 안 함 |
| 긴 내용 | 이름 2줄 말줄임, 전체는 title | — | 렌더 안 함 |
| 폰 390 | <표 → 카드 목록 등> | — | w390.png |

## 4. 수용 기준 초안

- [ ] <주 작업>을 <N>번 안에 끝낸다(1440·390).
- [ ] 빈·오류·로딩 상태가 표대로 나온다.
- [ ] 390에서 가로 넘침·잘린 숫자가 없다.
- [ ] 글자 대비 4.5:1 이상(큰 글자 3:1).

## 5. 정할 것

- <시안에서 정하지 못한 것, 추천과 함께>
````

## 규칙

- 「새로」 칸이 하나라도 있으면 구현 스펙에서 큰 변경으로 따로 승인받는다(ui-ux-polish `references/design-quality.md` 「Build mode」 1번과 같은 기준).
- 토큰 대비는 ui-ux-polish `contrast.mjs`(hex만 받음)로 잰 값을 `$description`에 적는다.
- 문구는 시안에 쓴 실제 문구를 그대로 옮긴다(상태 이름·버튼 동사).
- handoff를 owner에게 보여 주고 끝낸다. 구현 착수는 따로 지시를 받는다.
