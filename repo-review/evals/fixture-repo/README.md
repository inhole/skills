# lecture-shop

온라인 강의 판매 서비스의 API 서버. 강의 결제·환불·포인트·쿠폰과 결제사(PG)·동영상 서비스 웹훅을 받는다.

- 서버: Node.js + TypeScript, MySQL
- 배포: 컨테이너 2대, 앞단 로드밸런서(`infra/routing.yaml`)
- 문서: `docs/`(배포, 환불 규정, 앞선 검토, ADR)
- 운영 숫자: `ops/`(운영 대시보드·로그에서 내려받은 집계, 7일)
