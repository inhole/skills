---
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

이 코드에서 타임아웃을 5000으로 한 줄만 바꿔줘.

```js
const TIMEOUT_MS = 3000;
export const fetchWithTimeout = url => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
```
