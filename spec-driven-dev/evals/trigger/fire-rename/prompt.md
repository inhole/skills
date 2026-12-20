---
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

이 함수 이름을 calcTotal에서 sumPrices로 바꿔 줘.

```js
export function calcTotal(items) {
  return items.reduce((s, i) => s + i.price, 0);
}
```
