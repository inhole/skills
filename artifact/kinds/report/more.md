# report: 이미지·캡처 세부

`kinds/report/reference.md` 「렌더 규칙」에서 넘어온 것. 이미지 블록을 쓸 때만 읽는다.

- `image`에 `marks: [{"x","y","w","h","label","tone"?}]`(그 이미지의 픽셀 좌표, tone 기본 danger)를 주면 번호 상자를 그린다. ui-ux-polish `metrics.json`의 `marks[].boxes`를 그대로 옮긴다(label = 지적 번호). PNG·JPEG만 된다(크기를 읽어 비율로 바꾼다). 다른 형식이면 렌더 전에 `데이터 오류: ….marks`(종료 2). 캡처를 미리 줄였으면 좌표도 같은 비율로 줄인다.
- `image`에 `src_phone`을 더하면 위 「휴대폰」 전환에서 그 이미지를, 「PC」에서는 `src`를 보인다(같은 화면의 PC·휴대폰 캡처 짝): `{"type": "image", "src": "pc.png", "src_phone": "phone.png", "alt": "…"}`. 없으면 두 모드 모두 `src`. `marks`는 `src`에만 그린다.
- 지금/바뀐 뒤(as-is/to-be) 캡처는 `image` 두 개 대신 `pair` 하나로: 넓은 화면은 좌우 2열, 좁은 화면·「휴대폰」 전환은 위아래. 라벨 기본 「지금」「바뀐 뒤」, `label`로 바꾼다. 두 칸은 `image`와 같은 칸(`src_phone`·`caption`·`marks`)을 쓴다.
- 렌더가 `경고: 잘린 캡처 의심 …`을 내면 캡처가 화면 밖을 찍은 것이다. 요소를 `scrollIntoView`한 뒤 찍거나, 창보다 긴 요소는 창을 키우거나 전체 페이지로 다시 찍는다. 원래 빈 여백이면 그대로 둔다.
- 전체 화면 캡처를 요소 좌표(CSS px)로 잘라 낼 때 배율이 1이 아니면(확대·레티나) 여백이 붙는다. 찍을 때 `devicePixelRatio`를 적어 두고(compare 캡처는 `scale` 줄) 자른 그림 가장자리를 열어 확인한다. 어긋나면 배율 100%(⌘0)나 요소 기준 clip으로 다시 찍는다.
