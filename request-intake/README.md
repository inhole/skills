# request-intake

새 업무 요청(메신저 스레드·첨부·이미지, 요청 시스템의 요청)을 일감으로 접수하는 스킬이다. 요청을 읽고, 유형(버그·기능·데이터 추출·질문·운영 작업·담당 밖)과 충분성(0–3)을 가르고, 원문 링크로 이미 접수했는지 먼저 본 뒤 겹치는 일감을 여러 검색어·방향으로 찾고, 티켓과 작업 항목을 정한 순서로 만들고(중간에 실패하면 멈추고 만든 것·안 만든 것을 보고), 조사·간이 스펙 워커 지시서를 쓰고, 한 줄 접수 보고까지 한다. 구현은 하지 않는다.

## 구성

```
request-intake/
├── SKILL.md                     흐름·유형 표·접수 끝 점검
├── references/brief-template.md 워커 지시서 양식(위험도·단계 두 줄)과 점검 목록
├── local.example.md             로컬 확장 예시(채널, 요청 시스템, 티켓·비공개 첨부 규칙, 유형별 담당)
├── evals/                       함정 심은 가상 요청 16개와 정답(에이전트에게 보이지 않음)
├── scripts/eval-score.py        evals 준비·채점(표준 라이브러리, --selftest)
└── local/                       회사 전용 설정(커밋 안 함)
```

## 필요한 것

없음(evals 채점만 Python 3). 메신저·요청 시스템을 읽을 도구가 있으면 쓴다. 스펙 단계는 `spec-driven-dev`, 운영 DB 조회는 `prod-readonly-extract`와 같이 쓰면 좋다.

## evals

스킬을 고치면 저장소 루트에서 `python3 request-intake/scripts/eval-score.py --selftest`와 `--rules request-intake`를 돌리고, SKILL.md·references를 고쳤으면 에이전트 층으로 옛 판과 비교한다. 절차는 [evals/README.md](evals/README.md).

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
