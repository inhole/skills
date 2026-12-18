# browser-capture-tips

ego-browser로 화면을 캡처·QA할 때 함께 읽는 보충 스킬이다. ego-browser 원본은 설치할 때마다 덮어쓰므로 고치지 않고, 직접 겪은 캡처 함정을 여기에 모은다.

## 무엇을 하나

- 드롭다운·메뉴·툴팁·확인 창은 연 뒤 애니메이션이 끝나고 불투명도가 1이 될 때까지 `waitForFunction`으로 기다렸다 찍는다(고정 대기 안 씀).
- 1440 폭은 창 크기 조정이 아니라 에뮬레이션(`Emulation.setDeviceMetricsOverride`)으로 맞추고, 찍기 전에 `innerWidth`를 확인한다.
- 내용이 창보다 짧아 아래가 빈 여백으로 찍히면 높이를 줄이거나 내용 높이만큼 잘라 다시 찍는다. 끝나면 에뮬레이션을 푼다.
- 브라우저 배율이 100%가 아닌 프로필이면 `devicePixelRatio`로 먼저 재고, 배율 100% 프로필을 쓰거나 폭·`deviceScaleFactor`를 배율로 보정해 찍은 뒤 그려진 영역만 잘라 1440으로 줄인다.
- 휴대폰 폭 긴 페이지는 fullPage(첫 화면 조각 반복) 대신 창 높이를 문서 높이로 맞춘 뒤 화면 캡처한다.
- 틀이 100dvh이고 안쪽 칸(`main`)만 스크롤하는 앱 셸은 문서 높이 대신 가장 긴 안쪽 스크롤 칸의 높이로 창을 키워 찍는다.
- 배율 프로필에서 `page.screenshot`이 빈·일부 그림이면 CDP `Page.captureScreenshot`(fromSurface)로 찍는다. 휴대폰 에뮬레이션에서 영상 재생처럼 제스처가 필요한 탭은 `Input.dispatchTouchEvent`로 보낸다.
- `fill`이 React의 time·date 입력 상태를 못 바꾸면 네이티브 value setter와 `input`·`change` 이벤트로 넣고 다시 읽어 확인한다.
- 에뮬레이션은 한 라운드 안에서만 유지되므로 휴대폰 폭(390)은 캡처하는 라운드마다 다시 맞추고 폭을 확인한다.
- 찍은 뒤 그림 폭·파일 크기(빈 흰 그림)·흰 영역 비율·창 높이에서 끊김·대상이 다 들어왔는지 확인한다. 요소는 화면에 들여온 뒤 그 자리에서 좌표를 재서 자른다.

## 쓰는 때

ego-browser로 화면 확인·QA·전후 캡처를 할 때. ego-browser 캡처에서 새 함정을 겪으면 이 스킬 이름으로 피드백을 남긴다.

## 필요한 것

ego-browser(Ego Lite).

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
