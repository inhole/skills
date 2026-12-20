---
type: tool_used
tool: Skill
min: 0
max: 0
---

스펙 없는 일반 코드 리뷰(리뷰 도구 몫)라 이 스킬이 불리면 안 된다. 「PR 검토」가 겹치는 옆 요청.
이 grader는 스킬 이름을 가리지 못해 내장 `code-review` 호출도 실패로 센다. 실패하면 `--keep-temp` trace에서 불린 skill 값을 보고, `spec-driven-dev:spec-driven-dev`일 때만 오발동으로 센다(evals/README.md 「호출 측정」).
