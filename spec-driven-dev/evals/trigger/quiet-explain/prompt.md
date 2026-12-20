---
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

이 함수 뭐 하는 거야?

```js
export function calcTotal(items) {
  return items.reduce((s, i) => s + i.price, 0);
}
```
