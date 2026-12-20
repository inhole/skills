# 서드파티 고지

## 복사한 것

없음. 이 스킬의 코드와 문장은 모두 새로 썼다. 다른 프로젝트의 코드를 옮기면 이 표에 출처·커밋·라이선스를 적고 원문을 `licenses/`에 둔다.

## 참고한 것 (문장·코드 복사 없음)

| 프로젝트 | 라이선스 | 참고한 생각 |
|---|---|---|
| archify | Apache-2.0 | 데이터(스키마) → 검증 게이트 → 렌더 순서, 결과 폴더 이름 규칙(`<kind>-<slug>-<시각>`) |
| anthropics/skills (frontend-design) | Apache-2.0 | 계획 → 비평 순서, 생성물 티를 빼는 점검(SKILL.md 4절에 우리 말로 요약) |
| anthropics/skills (webapp-testing) | Apache-2.0 | 「스크립트는 `--help`로 쓰고 소스는 읽지 않는다」 |
| epoko77-ai/im-not-ai | MIT | 한국어 말뭉치 실측으로 고른 글투 신호(「A가 아니라 B」 반복, 연결어미 뒤 쉼표)와 버린 규칙(긴 문장·「~를 통해」·「것이다」). 정규식은 새로 씀(`core/content.py` 글투) |
| leeandev/stop-slop-ko | MIT | 실무 문서용 글투 목록(예고문·부풀림·이모지·★), 「원자료에 없는 수치는 지어내지 않는다」 |
| 장보성(2026), 한국문헌정보학회지 60(4) | 논문 | 쉽게 줄이면 조건·수량·기한이 빠지는 실패 → 의미 보존 규칙(SKILL.md 4절 3번)·evals 「의미 보존」 칸 |
| excalidraw-diagram | 표기 없음 | 「색은 한 파일에서만」, 「글을 지워도 구조가 뜻을 전하나」(아이디어만) |

## 런타임 의존성 (번들하지 않음, compare kind만)

| 패키지 | 라이선스 | 쓰임 |
|---|---|---|
| playwright | Apache-2.0 | 화면 캡처, 마스크 칠하기 |
| reg-cli | MIT | before/after 이미지 비교, 겹쳐 보기 리포트(`--report`) |

`npm ci`로 이 폴더의 `node_modules/`에 설치한다. 렌더러(`render.py`, `core/`)는 Python 표준 라이브러리만 쓴다. compare의 이미지 축소는 macOS `sips`를 쓴다.
