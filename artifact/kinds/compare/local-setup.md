# compare: 로컬 준비

`local/local.md`(회사 전용)가 없을 때 읽는다. 칸 설명은 `reference.md`의 screens.json 절.

- 「지금」은 기준 커밋 워크트리, 「바뀐 뒤」는 작업 브랜치를 포트를 나눠 띄운다. 일회용 DB에 가짜 데이터(seed)를 넣어 두 쪽이 같은 값을 보게 하고(실제 계정·개인정보 금지), 남는 차이는 `mask`·`text`·`routes`로 맞춘다.
- 새 DB는 첫 로그인 뒤 온보딩(약관 동의 등)이 막는다. 넘기는 화면을 맨 앞에 두면 같은 창(같은 쪽·앱·로그인·폭)의 뒤 화면은 넘긴 상태로 찍힌다(이미 넘긴 계정이면 `click`이 실패하니 뺀다): `{"id": "onboarding", "url": "/", "login": "admin", "actions": [{"click": "input[name=terms]"}, {"click": "button:has-text('동의')"}], "wait": "nav"}`
