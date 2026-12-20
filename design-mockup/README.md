# design-mockup

새 화면을 코드로 만들기 전에 디자인 시안을 여러 안으로 뽑아 고르게 하는 스킬이다.

## 무엇을 하나

1. 요구와 화면이 놓일 자리(새 메뉴·기존 화면 안 탭·창), 프로젝트 디자인(토큰·컴포넌트)을 정리한다.
2. 방향 카드 3개(글·글자 와이어·추천)를 쓴다. 자리나 주 작업이 가정이면 렌더 전에 한 번 묻는다.
3. 2안을 정적 HTML로 렌더하고 `scripts/check.mjs`로 점검한다(외부 리소스·토큰 밖 색·정의 안 된 토큰·글자 크기 단계·`vh`·placeholder 라벨·상태·viewport).
4. 1440·390·320으로 캡처해(ui-ux-polish `capture.mjs --reflow`) 대비·넘침·잘림·초점·폼 라벨을 확인하고, 카드에 적은 첫 화면·주 작업이 맞는지와 두 안이 정말 다른지 본다.
5. artifact canvas 비교판으로 owner가 고르게 한다.
6. 고른 안의 원본을 지워지지 않는 곳으로 옮기고, 구현 기준(자리·토큰·컴포넌트 매핑·상태·상호작용·접근성·내용 한계·수용 기준)으로 넘긴다.

프로젝트 코드는 고치지 않는다. 구현은 spec-driven-dev와 ui-ux-polish build가 맡는다.

## 쓰는 때

「새 화면 시안 뽑아 줘」「디자인 2~3안 보여 줘」「레이아웃 몇 가지 비교해 줘」「목업 만들어 줘」.
기존 화면을 다듬는 일은 ui-ux-polish다.

## 필요한 것

Node.js 18+. 캡처는 ui-ux-polish 스킬과 ego-browser(Ego Lite), 비교판은 artifact 스킬(없으면 캡처 경로 표로 대신).

## 자체 점검

```sh
node scripts/selftest.mjs
node scripts/eval-score.mjs     # 스킬 evals 기계 층(캡처는 ego-browser 필요, 없으면 --no-capture)
```

에이전트 층(고정 요구로 옛/새 판 비교)은 `evals/README.md`를 보세요.

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
