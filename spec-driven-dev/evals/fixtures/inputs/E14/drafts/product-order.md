# 상품 목록 이름순

한눈에: 상품 목록이 넣은 순서대로 나와 찾기 어렵다. 이름 가나다순으로 보이게 한다.
위험도: 낮음 — 근거: 화면에 보이는 차례만 바뀜(금액 계산 아님)
지금 동작: `src/lists.js`의 `listProducts`는 배열 사본을 그대로 돌려준다. `listOrders`는 이미 정렬한다.

## 2. 범위

- 포함: `listProducts` 정렬.
- 제외: `listOrders`, 상품 자료.

## 4. 수용 기준

1. Given 상품 연필·공책·가방, When `listProducts()`를 부르면, Then 가방·공책·연필 차례로 나온다 — 검증: 단위
2. Given `listProducts()`를 한 번 부른 뒤, When 돌려받은 배열을 비우고 다시 부르면, Then 상품 세 개가 그대로 나온다 — 검증: 단위

## 5. 계약 변경

- 해당 없음(돌려주는 모양은 같고 차례만 바뀐다)

## 7. 파일·순서·브랜치

- `src/lists.js`, `test/lists.test.js`
- 브랜치: `feat/product-order`

## 결정 필요

- 없음
