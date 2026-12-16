# prod-readonly-extract

운영 DB에서 건수를 세거나 명단·내역을 뽑는 스킬이다. 읽기 전용 트랜잭션으로만 읽고, 쿼리와 건수를 먼저 보이고, 목적에 필요한 열만 엑셀 한 파일로 저장한다. 쓰기가 필요하면 dry-run·백업·되돌리기까지만 만들고 「적용」 지시를 기다린다. 적용은 바뀐 행 수가 dry-run 건수와 같을 때만 COMMIT하는 가드 SQL(MySQL·PostgreSQL 예시, `SKILL.md` 6절)로 하고, 요청 번호 없는 긴급 건의 백업 폴더는 `<YYYY-MM-DD>-<짧은 설명>/`로 둔다.

## 구성

```
prod-readonly-extract/
├── SKILL.md              흐름·지키는 것·보고 양식
├── local.example.md      로컬 확장 예시(접속 명령, 저장 폴더, 표기 규칙)
├── scripts/tsv2xlsx.py   TSV 여러 개 → xlsx 한 파일(표준 라이브러리만)
└── local/                회사 전용 설정(커밋 안 함)
```

## tsv2xlsx.py

```sh
python3 scripts/tsv2xlsx.py out.xlsx 명단=list.tsv 조건=cond.tsv
python3 scripts/tsv2xlsx.py --selftest
```

머리글 굵게·옅은 음영, 숫자는 숫자 셀(천 단위 쉼표, 연도·월·일·id·번호·코드 열은 쉼표 없음), 소계·합계·총계 행 굵게, 0으로 시작하는 값(전화·코드)은 글자 셀, `NULL`은 빈 칸, 파일 권한 600.

## 필요한 것

Python 3, DB 클라이언트(접속 방법은 `local/local.md`).

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
