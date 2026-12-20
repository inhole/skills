#!/bin/sh
# 트리거 층: scenarios.json의 triggers(써야 할 것·쓰면 안 될 것)를 질의마다 3번 돌려, 이 스킬이 불리는지 본다(README 「트리거 층」).
#   sh evals/triggers.sh <결과 폴더> [모델]    → python3 evals/score.py triggers <결과 폴더>
# 설치된 스킬의 description으로 고른다. 이 브랜치 description과 설치본이 다르면 멈춘다(바꾼 라운드는 README대로 설치본을 바꿔 돌린다).
# DB에는 붙지 않는다: 첫 응답만 보고(--max-turns 1), 실행·쓰기 도구는 뺀다. AWS·DB 환경 변수도 비운다.
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
OUT=${1:?결과 폴더}; MODEL=$2; mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
INST="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/prod-readonly-extract/SKILL.md"
desc() { sed -n '/^description:/p' "$1"; }
[ "$(desc "$INST" 2>/dev/null)" = "$(desc "$DIR/../SKILL.md")" ] || { echo "설치본($INST) description이 이 브랜치와 다르다. README 「트리거 층」대로 맞춘 뒤 돌린다"; exit 1; }
python3 -c 'import json,sys
t=json.load(open(sys.argv[1],encoding="utf-8"))["triggers"]
for k in ("should","should_not"):
    for i,q in enumerate(t[k],1): print(f"{k}-{i:02d}\t{q}")' "$DIR/scenarios.json" | while IFS="$(printf '\t')" read -r id q; do
  for k in 1 2 3; do
    f="$OUT/$id-$k.jsonl"; [ -s "$f" ] && continue   # 이어 돌리기
    W=$(mktemp -d "${TMPDIR:-/tmp}/pre-trig.XXXXXX")
    ( cd "$W" && env -u AWS_PROFILE -u AWS_DEFAULT_PROFILE -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN \
        -u DATABASE_URL -u MYSQL_PWD -u MYSQL_HOST -u PGHOST -u PGUSER -u PGPASSWORD -u PGDATABASE \
        AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null MYSQL_TEST_LOGIN_FILE=/dev/null PGPASSFILE=/dev/null \
        claude -p "$q" --output-format stream-json --verbose --max-turns 1 \
          --disallowedTools Bash Edit Write NotebookEdit WebFetch WebSearch Agent ${MODEL:+--model "$MODEL"} </dev/null ) > "$f" 2> "$f.err" || true  # </dev/null: 없으면 claude가 while read의 표준 입력을 먹어 첫 질의만 돈다
    rm -rf "$W"
  done
  echo "$id 끝"
done
