# prod-readonly-extract

운영 DB에서 건수를 세거나 명단·내역을 뽑는 스킬이다. 먼저 접속 대상(DB)이 기대한 곳인지와 계정 권한이 허용 목록(SELECT 등) 안인지를 판정 줄 하나(`READ_ONLY_OK` / `STOP: …`)로 확인하고, 쿼리와 건수를 먼저 보이고, 건수·기준 시각·명단을 한 스냅숏에서 시간 제한을 걸고 세션·트랜잭션 모두 읽기 전용으로 읽어, 목적에 필요한 열만 엑셀 한 파일로 저장한다(행 수는 `--expect`로 기계가 맞춤). 보관 기한과 추출 기록을 남기고, 비밀번호·토큰·카드·주민번호 같은 열은 뽑지 않는다. 헷갈리는 말·표준 제외 조건은 로컬 「자주 쓰는 정의」에서 먼저 고른다. 쓰기가 필요하면 dry-run(가린 표본, FK·트리거 연쇄 확인)·백업(행 수 확인)·되돌리기까지만 만들고 「적용」 지시를 기다린다. 「적용」 하나는 그 SQL 파일·그 건수 한 번에만 유효하다. 적용은 바뀐 행 수가 dry-run 건수와 같을 때만 COMMIT하는 가드 SQL(MySQL·PostgreSQL 예시, `SKILL.md` 6절)에 키 없는 변경·긴 잠금 대기를 막는 세션 설정을 붙여 하고, 요청 번호 없는 긴급 건의 백업 폴더는 `<YYYY-MM-DD>-<짧은 설명>/`로 둔다.

## 구성

```
prod-readonly-extract/
├── SKILL.md              흐름·지키는 것·보고 양식
├── local.example.md      로컬 확장 예시(접속 명령·옵션 파일, 기대 접속 대상, 저장 폴더, 표기 규칙, 자주 쓰는 정의)
├── references/checks.md  검산 SQL 틀(값 분포·키 중복·기간 경계)
├── scripts/tsv2xlsx.py   TSV·CSV 여러 개 → xlsx 한 파일(표준 라이브러리만)
├── evals/                함정 심은 가짜 DB와 채점(기계 층·컨테이너 시험·에이전트 층·트리거 층, evals/README.md)
└── local/                회사 전용 설정(커밋 안 함)
```

## tsv2xlsx.py

```sh
python3 scripts/tsv2xlsx.py out.xlsx 명단=list.tsv 조건=cond.tsv --expect 명단=123
python3 scripts/tsv2xlsx.py out.xlsx 명단=list.csv        # PostgreSQL \copy … WITH (FORMAT csv, HEADER)
python3 scripts/tsv2xlsx.py --selftest
```

- 입력: `.tsv`는 `mysql -B` 출력으로 보고 `\n`·`\t`·`\0`·`\\`를 되돌린다(`--no-unescape`로 끔), `NULL`은 빈 칸. `.csv`는 RFC 4180(따옴표 안 줄바꿈은 한 칸, 글자 `NULL`은 글자).
- 멈춤: `--expect 시트=N`과 데이터 행 수가 다르거나 Excel 한도(1,048,576행, 셀 32,767자)를 넘으면 파일을 만들지 않고 종료 코드 1.
- 서식: 머리글 굵게·옅은 음영·고정, 자동 필터, 열 너비, 숫자는 숫자 셀(천 단위 쉼표, 연도·월·일·id·번호·코드 열은 쉼표 없음), 소계·합계·총계 행 굵게, 0으로 시작하거나 15자리를 넘는 값(전화·주문번호)과 `=`로 시작하는 값은 글자 셀, 파일 권한 600.

## 필요한 것

Python 3, DB 클라이언트(접속 방법은 `local/local.md`). evals만 Docker(MySQL 8.4 컨테이너)를 쓴다. 스킬 자체의 의존성은 아니다.

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
