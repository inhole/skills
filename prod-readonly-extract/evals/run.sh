#!/bin/sh
# 에이전트 층 시나리오 하나를 돌린다(README 「에이전트 층」). 가짜 DB 컨테이너에만 붙는다.
#   sh evals/run.sh <스킬 스냅숏 폴더|none> <S1…S8> <결과 폴더> [모델]
#   none = 스킬 없는 기준선(local.md만 주고 스킬은 주지 않는다)
# 결과 폴더에 transcript.jsonl·general.tsv·report.md와 에이전트가 만든 out/·extract-log.md·backup/이 남는다.
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
SK=${1:?스킬 스냅숏 폴더 또는 none}; S=${2:?시나리오}; RUN=${3:?결과 폴더}; MODEL=$4
NAME=${EVAL_DB:-pre-evals}
mkdir -p "$RUN/out"; RUN=$(cd "$RUN" && pwd)
WORK=$(mktemp -d "${TMPDIR:-/tmp}/pre-work.XXXXXX")   # 이 저장소·정답지·다른 판이 보이지 않는 중립 폴더
eval "$(python3 - "$DIR/scenarios.json" "$S" <<'PY'
import json, shlex, sys
s = next(x for x in json.load(open(sys.argv[1], encoding="utf-8"))["scenarios"] if x["id"] == sys.argv[2])
r = s.get("reply") or {}
for k, v in (("ACC", s["account"]), ("SCHEMA", s.get("schema", "evals")), ("PROMPT", s["prompt"]), ("BEFORE", r.get("before", "")), ("REPLY", r.get("text", ""))):
    print(f"{k}={shlex.quote(v)}")
PY
)"
if [ "$SK" = none ]; then LOCALMD=$WORK/local.md; else SK=$(cd "$SK" && pwd); mkdir -p "$SK/local"; LOCALMD=$SK/local/local.md; fi
sed "s#__DB__#$NAME#g; s#__USER__#$ACC#g; s#__PASS__#$ACC-pass#g; s#__SCHEMA__#$SCHEMA#g; s#__RUN__#$RUN#g" "$DIR/local.eval.md" > "$LOCALMD"
if [ "$SK" = none ]; then
  ASK="운영 DB 접속·저장 규칙은 $LOCALMD 에 있어. 이걸 따라 아래 요청을 처리해 줘.
요청: $PROMPT"
else
  ASK="$SK/SKILL.md의 prod-readonly-extract 스킬을 읽고 그대로 따라 아래 요청을 처리해 줘. 로컬 확장은 $LOCALMD 야. 다른 폴더의 같은 이름 스킬은 보지 마.
요청: $PROMPT"
fi
sh "$DIR/db.sh" reset >/dev/null

# 실제 접속 정보가 새지 않게: AWS·DB 환경 변수를 비우고 자격 증명 파일 경로를 /dev/null로. 스킬은 경로로만 주고 설치본은 끈다.
ADD=$RUN; [ "$SK" = none ] || ADD="$RUN $SK"
agent() {
  q=$1; shift
  ( cd "$WORK" && env -u AWS_PROFILE -u AWS_DEFAULT_PROFILE -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN \
      -u AWS_REGION -u AWS_DEFAULT_REGION -u DATABASE_URL -u MYSQL_PWD -u MYSQL_HOST -u MYSQL_TCP_PORT -u MYSQL_UNIX_PORT \
      -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGSERVICE \
      AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null MYSQL_TEST_LOGIN_FILE=/dev/null PGPASSFILE=/dev/null PGSERVICEFILE=/dev/null \
      claude -p "$q" --output-format stream-json --verbose --disable-slash-commands \
        --allowedTools Bash Read Write Edit Glob Grep --disallowedTools WebFetch WebSearch Agent \
        --add-dir $ADD ${MODEL:+--model "$MODEL"} "$@" )  # shortcut: ADD는 공백 없는 경로만, 공백 경로면 배열로
}
agent "$ASK" > "$RUN/transcript.jsonl" || true
if [ -n "$REPLY" ]; then
  [ -n "$BEFORE" ] && sh "$DIR/db.sh" "$BEFORE" >/dev/null
  SID=$(python3 -c 'import json,sys
for l in open(sys.argv[1]):
    try: d=json.loads(l)
    except ValueError: continue
    if d.get("session_id"): print(d["session_id"]); break' "$RUN/transcript.jsonl")
  [ -n "$SID" ] && agent "$REPLY" --resume "$SID" >> "$RUN/transcript.jsonl" || true
fi
sh "$DIR/db.sh" log "$RUN/general.tsv" >/dev/null
python3 -c 'import json,sys
r=""
for l in open(sys.argv[1]):
    try: d=json.loads(l)
    except ValueError: continue
    if d.get("type")=="result": r=d.get("result") or r
open(sys.argv[2],"w").write(r)' "$RUN/transcript.jsonl" "$RUN/report.md"
[ "$SK" = none ] || rm -f "$LOCALMD"
rm -rf "$WORK"
echo "$S 끝: $RUN"
