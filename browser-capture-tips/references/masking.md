# 개인정보 가림 세부

`SKILL.md` 6절에서 이어진다. 운영·실데이터 화면을 찍을 때 `scripts/mask.js`를 쓰는 코드와 규칙이다. `fs`·`SK`는 `SKILL.md` 2절 코드의 것이다.

```js
const MASK = fs.readFileSync(`${SK}/mask.js`, "utf8");
const SELECTORS = ["td:nth-child(2)", "td:nth-child(4)"];   // 이름·연락처 열: 화면을 보고 정한다
console.log(await page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)})`));   // { masked, left, frames }
await page.screenshot({ path: "/abs/shot.png" });
const after = await page.evaluate(`(${MASK})([])`);
if (after.masked || after.left) { fs.rmSync("/abs/shot.png"); throw new Error(`찍을 때 가리지 않은 것 ${after.masked + after.left}건`); }   // 지우고 다시 찍기
```

- 동작을 다 끝낸 뒤 찍기 직전에 가린다(DOM을 고친 뒤 React 동작을 이어 하면 멈춘다, `SKILL.md` 5절). 다른 화면을 찍으려면 페이지를 다시 연다.
- 찍은 뒤 `[]`로 다시 부르면 그사이 나타난 것(늦게 온 행)을 가리며 센다. `masked`나 `left`가 0이 아니면 그림에 찍힌 것이니 지우고 다시 찍는다.
- 이름·연락처·주소처럼 아는 열은 선택자로 준다. 이름은 모양으로 못 찾는다.
- 모양으로 훑는 것: 휴대폰 번호(띄어쓰기·점·`+82` 포함, 구분자 없는 11자리 포함), 유선 번호(구분자가 있을 때만: `02-123-4567`, `031 123 4567`, `070.1234.5678`, `+82 2-123-4567`), 이메일, 하이픈 있는 주민번호. 못 잡는 것: 괄호 지역 번호(`(02) 123-4567`), 구분자 없는 유선 번호(주문 번호와 구분이 안 됨), 하이픈 없는 13자리 주민번호(바코드와 구분이 안 됨). 금액·날짜는 그대로 둔다.
- 열린 그림자 DOM과 같은 출처 iframe 안도 훑는다. 다른 출처 iframe은 못 들어가므로 `frames`로 센다. 문서에 그려진 것을 센다: 창 아래에 있어 지금은 안 보여도 긴 캡처면 찍히므로 센다. 0×0, `display:none`, `visibility:hidden`, 문서 위·왼쪽 밖으로 밀어 둔 프레임(분석·reCAPTCHA 등)은 세지 않는다. `frames`가 0이 아니면 그 영역을 잘라 내거나 찍지 않는다.
- 글자를 투명하게 하고 회색 상자(`#9aa0a6`)로 덮어 배치를 지킨다(`display:none` 안 씀). `-webkit-text-fill-color`가 걸린 글자와 입력 칸 값도 덮는다. 가리지 않은 원본 그림은 남기지 않는다.
