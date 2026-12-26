# 요소만 찍기

짧은 화면의 내용 높이(`SKILL.md` 1절): 내용이 절대 위치면 `body` 높이가 0이므로 요소 아래 끝의 최댓값으로 재서 `clip` 높이로 쓴다.

```js
const h = await page.evaluate(() => Math.ceil([...document.body.querySelectorAll("*")].reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom + scrollY), 0)) || innerHeight);
```

`SKILL.md` 4절에서 이어진다. ego-browser에는 요소 캡처(`locator().screenshot()`)가 없다. 화면 밖 요소를 `clip`(페이지 좌표)으로 찍으면 오류 없이 흰 그림(300×120에 약 0.7KB)이 나온다(2026-12-16 재현).

요소만 찍을 때는 ego-browser에 요소 캡처가 없으므로 찍는 라운드에서 화면에 들여온 뒤 그 자리에서 좌표를 재서 바로 자른다(다른 라운드 좌표나 화면 밖 `clip`은 흰 그림). 여러 요소는 감싸는 사각형으로, 여백(`PAD`)을 둔다.

```js
const SELS = ["#target"], PAD = 16;                     // 여러 요소면 선택자를 더 넣는다
await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: "center" }), SELS[0]);
const clip = await page.evaluate(([sels, pad]) => {
  const bs = sels.map((s) => document.querySelector(s).getBoundingClientRect());
  const x = Math.max(0, Math.min(...bs.map((b) => b.left)) - pad), y = Math.max(0, Math.min(...bs.map((b) => b.top)) - pad);
  const r = Math.max(...bs.map((b) => b.right)) + pad, btm = Math.max(...bs.map((b) => b.bottom)) + pad;
  return { x: x + scrollX, y: y + scrollY, width: r - x, height: btm - y };   // 페이지 좌표
}, [SELS, PAD]);
await page.screenshot({ path: "/abs/target.png", clip });
```

**`clip`을 준 캡처가 멈추면 `clip` 없이 창 전체를 찍고 라운드 밖에서 자른다.** 정적인 화면에서 새 프레임이 안 나와 멈추는 것이고(`long-capture.md` 「캡처가 멈추거나 시간 초과일 때」와 같은 원인), 그 문서의 `tick` 점은 왼쪽 위 구석이라 `clip` 밖이면 켜도 풀리지 않는다. 2026-12-26 실측(정적인 화면, 1440, 1.5초 제한): 점이 `clip` 밖이면 이어 찍기 두 번이 둘째·다섯째 장부터 멈췄고, 점을 켜고 창 전체를 찍으면 8장 모두 찍혔다. 숫자가 계속 바뀌는 화면은 `clip`으로 이어 찍은 16장이 모두 찍혔다. 창보다 큰 요소면 창 높이부터 키운다.

```js
fs.writeFileSync("/abs/window.png", Buffer.from(await shoot({ format: "png" }, refit), "base64"));   // shoot·refit: long-capture.md
const [sx, sy] = await page.evaluate(() => [scrollX, scrollY]);                                      // 그림은 창 기준, clip은 페이지 기준
console.log(`magick /abs/window.png -crop ${Math.round(clip.width)}x${Math.round(clip.height)}+${Math.round(clip.x - sx)}+${Math.round(clip.y - sy)} +repage /abs/target.png`);   // 셸에서 돌린다
```

배율이 걸린 프로필에서는 `clip`이 어긋나므로 `zoom-profile.md` 「clip 좌표 단위」대로 그림에서 잰 픽셀로 자른다.
