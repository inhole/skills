# browser-capture-tips

ego-browser로 화면을 캡처·QA할 때 함께 읽는 보충 스킬이다. ego-browser 원본은 설치할 때마다 덮어쓰므로 고치지 않고, 직접 겪은 캡처 함정을 여기에 모은다.

## 무엇을 하나

- 드롭다운·메뉴·툴팁은 연 뒤 약 700ms 기다렸다 찍는다.
- 1440 폭은 창 크기 조정이 아니라 에뮬레이션(`Emulation.setDeviceMetricsOverride`)으로 맞추고, 찍기 전에 `innerWidth`를 확인한다.
- 내용이 창보다 짧아 아래가 빈 여백으로 찍히면 높이를 줄이거나 내용 높이만큼 잘라 다시 찍는다. 끝나면 에뮬레이션을 푼다.

## 쓰는 때

ego-browser로 화면 확인·QA·전후 캡처를 할 때. ego-browser 캡처에서 새 함정을 겪으면 이 스킬 이름으로 피드백을 남긴다.

## 필요한 것

ego-browser(Ego Lite).

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
