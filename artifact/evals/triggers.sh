#!/bin/sh
# 트리거 시험 실행. <판>의 artifact와 이웃 스킬(design-mockup·ui-ux-polish)만 프로젝트 스킬로 둔 빈 폴더에서
# triggers.json 요청마다 N회 claude -p를 돌려 <out>/<id>-<회차>.jsonl로 남기고 채점한다.
# 사용자 스킬·CLAUDE.md·훅은 읽지 않는다(--setting-sources project): 설명 글만으로 불리는지 잰다.
# 사용: sh artifact/evals/triggers.sh <판 스냅숏(artifact·design-mockup·ui-ux-polish가 있는 폴더)> <out> [회차=3]
#       ONLY=n1 sh … 이면 그 id만(동작 확인용)
set -eu
SRC=$1; OUT=$2; N=${3:-3}
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
mkdir -p "$W/.claude/skills" "$OUT"
OUT=$(cd "$OUT" && pwd)  # 아래에서 $W로 cd하므로 절대 경로로
for s in artifact design-mockup ui-ux-polish; do cp -R "$SRC/$s" "$W/.claude/skills/"; done
rm -rf "$W/.claude/skills/artifact/evals"  # 정답·요청 목록을 보지 못하게
python3 -c 'import json,sys;[print(c["id"]+"\t"+c["prompt"]) for c in json.load(open(sys.argv[1]))["cases"]]' "$HERE/triggers.json" |
while IFS="$(printf '\t')" read -r id prompt; do
  [ -n "${ONLY:-}" ] && [ "$id" != "$ONLY" ] && continue
  for k in $(seq "$N"); do
    (cd "$W" && claude -p "$prompt" --setting-sources project --output-format stream-json --verbose --max-turns 4 </dev/null >"$OUT/$id-$k.jsonl" 2>/dev/null) || true
  done
done
python3 "$HERE/score.py" --triggers "$OUT"
