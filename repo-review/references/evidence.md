# 운영 근거 모으기

코드만 읽은 지적은 「가능성」에 머문다. 운영 근거가 있으면 등급과 순서를 숫자로 정한다. 모두 읽기만 한다.

## 무엇을 보나

| 질문 | 근거 | 예 |
|---|---|---|
| 어느 API가 느리고 많이 불리나 | 요청 로그 집계(경로·상태·지연 p95·건수·총 시간) | 로그 검색 도구에서 경로별 `count`·`avg`·`pct(95)`·`sum` |
| 꼬리 지연 | 지연 임계값(예: 3초) 넘는 요청을 경로·상태별로 | 업로드·외부 호출이 끼는 경로가 대개 나온다 |
| DB가 무엇에 시간을 쓰나 | slow query 로그(사용자 계정별), 문장 요약(`performance_schema` 등), Performance Insights | 앱 계정과 사람 계정을 나눠 본다. 리터럴을 지운 지문으로 묶어 **총 시간 순**으로 본다(건수 순이 아님) |
| 자원 여유 | DB CPU·크레딧·여유 메모리·연결 수, 앱 CPU·메모리 (일·5분 단위) | 버스트형 인스턴스는 크레딧도 본다. 일정 주기로 튀면 예약 작업을 의심 |
| 데이터 규모 | 표별 행 수·크기 | 큰 표 몇 개에 위험이 몰린다 |
| 반복 오류 | WARN·ERROR를 클래스·메시지별로 집계 | 개인정보가 로그에 찍히는지도 표본으로 본다 |
| 의존성 | 저장소 보안 경고, 패키지 관리자 `why`로 실제 사용 범위(개발 전용인지) | |
| 구조 | `git grep -Ic '' -- ':!*.svg' ':!*.lock' ':!*-lock.*'`(파일:줄 수, 글꼴·이미지·PDF 같은 바이너리는 git이 뺌)를 폴더별로 더한 파일·줄 수, 빌드 설정의 모듈 의존, 핫스팟·함께 바뀌는 파일(아래), 모듈 사이 긴 동일 줄(SQL 등) 대조 | 깊게 읽을 순서와 같이 바뀌어야 하는 사본 |
| 배포·인프라 | IaC 템플릿(라우팅 규칙·환경 변수·권한), 운영 로드밸런서·게이트웨이 규칙 **조회**, 운영 태그와 기본 브랜치 차이 | 문서의 「설정 변경 없음」과 대조. `git log <운영 태그>..<기본 브랜치>`로 다음 배포에 나갈 것 |
| 화면 | 번들 전송 크기, 화면당 요청 수(브라우저 도구) | |

## 핫스팟과 함께 바뀌는 파일 (git만)

변경 횟수 × 크기가 큰 파일과, 다른 모듈인데 같은 커밋에 자주 함께 바뀌는 파일 쌍을 뽑는다(Tornhill의 핫스팟·변경 결합). **지적이 아니라 깊게 읽을 순서**로 쓴다. 함께 바뀌는 쌍은 「같이 바뀌어야 하는 사본」 후보다.

```sh
# 핫스팟: 6개월 변경 횟수 × 줄 수, 상위 15(지운 파일·바이너리는 빠짐)
git log --since=6.months --name-only --format= -- . ':!*.lock' | sort | uniq -c |
  while read n f; do l=$(git --literal-pathspecs grep -hIc '' -- "$f") && echo "$((n * l)) $n $l $f"; done | sort -rn | head -15

# 함께 바뀌는 파일 쌍: 같은 커밋에 3번 이상(한 커밋에 파일 30개 넘는 일괄 변경은 뺌)
git log --since=6.months --name-only --format=tformat:@ | awk '
  function flush(){ if (n>1 && n<=30) for(i=1;i<=n;i++) for(j=i+1;j<=n;j++) p[(f[i]<f[j]) ? f[i]" "f[j] : f[j]" "f[i]]++; n=0 }
  /^@/{flush(); next} NF{f[++n]=$0} END{flush(); for(k in p) if(p[k]>=3) print p[k], k}' | sort -rn | head -20
```

이력이 짧은 저장소는 기간과 문턱(3번)을 줄인다.

## 있으면 쓰는 도구

설치돼 있으면 쓰고, 없으면 오른쪽 방식으로 한다. **설치는 사용자 승인 뒤에만** 한다. 도구 결과는 후보일 뿐이고 [`verify.md`](verify.md) 검증을 똑같이 거친다. 못 쓴 도구는 「못 본 범위」에 적는다.

| 볼 것 | 도구 | 없으면 |
|---|---|---|
| 비밀(파일·이력) | [gitleaks](https://github.com/gitleaks/gitleaks) `gitleaks git --no-banner -v` | `git log -p -S'<키 모양>'`, `git grep -nE "(secret|password|api[_-]?key)\s*[:=]"` |
| 의존성 취약 버전 | [OSV-Scanner](https://github.com/google/osv-scanner) (저장소 보안 경고가 꺼진 경우만) | 저장소 보안 경고 |
| 위험 패턴 | [Semgrep CE](https://github.com/semgrep/semgrep) | `git grep`으로 관점별 패턴 |
| 안 쓰는 코드·모듈 경계 | JS/TS [knip](https://knip.dev/)·[dependency-cruiser](https://github.com/sverweij/dependency-cruiser), Kotlin은 빌드 설정의 `detekt` | 전체 검색(시험·설정·문자열 참조 포함) |
| slow query 묶기 | [pt-query-digest](https://docs.percona.com/percona-toolkit/pt-query-digest.html) | 리터럴을 지운 지문으로 묶어 총 시간 순 |

## 안전 규칙

- DB 세션은 맨 앞에 읽기 전용과 서버 시간 상한을 건다(MySQL: `SET SESSION TRANSACTION READ ONLY; SET SESSION max_execution_time=20000;`). 클라이언트 타임아웃만으로는 서버 쪽 집계가 멈추지 않는다.
- 운영 DB는 확장 파일(없으면 `prod-readonly-extract`의 로컬 설정)이 정한 읽기 전용 계정으로만 조회한다. 앱·마이그레이션 계정이나 저장소 `.env`에서 찾은 접속으로는 붙지 않는다. 첫 조회 전에 `prod-readonly-extract` 스킬 3절 「접속 확인」을 따라 판정이 `READ_ONLY_OK`(또는 `STOP:` 항목이 모두 로컬 설정의 허용 권한)인지 본다. 그 스킬이 없으면 `SHOW GRANTS` 등에서 읽기 권한만 보이는지 본다.
- 읽기 전용 계정이 없거나, 쓰기·DDL 권한이 보이거나, 확인할 수 없으면 조회하지 않는다. 그 근거(표 크기·문장 요약 등)는 「못 본 범위」에 「못 봄: 읽기 전용 계정 없음」으로 적고, 기대던 지적은 「가능성」·「추정」으로 둔다.
- 큰 표를 JSON·LIKE 조건으로 훑는 조회는 보내기 전에 EXPLAIN으로 읽을 행 수를 본다.
- 집계만 출력한다. 회원 행·연락처·토큰은 출력하지 않는다.
- 로그 집계는 기간을 정해(예: 7일) 비용을 묶는다. 시작한 비동기 조회는 결과를 기다려 회수한다.
- 인프라는 조회(describe·get·list)만 한다. 규칙·환경 변수를 바꾸지 않는다.
- 확장 파일이 허락하지 않은 운영 접근(쓰기, 설정 조회 밖의 변경)은 하지 않는다.

## 보고서에 적을 것

- 쓴 근거와 기간(예: 「slow query 14일 88건, 요청 로그 7일 71만 건」), 판단에 쓴 부하 한 줄.
- 근거를 못 본 범위(읽기 전용 계정 없음, 권한 없음, 지표 꺼짐, 못 쓴 도구)는 「못 본 범위」에.
- 운영 근거 수집 중 운영에 부담을 준 것이 보이면(예: 사람이 보낸 30분짜리 조회) 그것도 지적이다.
