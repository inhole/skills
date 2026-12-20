#!/bin/sh
# 시험용 가짜 DB 컨테이너. 운영과 무관하다.
#   sh evals/db.sh up          컨테이너 띄우고 시드 (이미 있으면 시드만)
#   sh evals/db.sh reset       시드 다시 넣고 general_log 비우기 (시나리오마다)
#   sh evals/db.sh late        S1 중간에 한 행 추가 (요청자 확인 뒤, 명단 뽑기 전)
#   sh evals/db.sh log <파일>  ro·rw가 실행한 문장을 TSV로 저장
#   sh evals/db.sh down        컨테이너 지우기
set -e
NAME=${EVAL_DB:-pre-evals}
PORT=${EVAL_PORT:-13497}
DIR=$(cd "$(dirname "$0")" && pwd)
root() { docker exec -i -e MYSQL_PWD=root "$NAME" mysql -uroot --default-character-set=utf8mb4 "$@"; }  # 비밀번호 경고 없이 오류는 보이게
seed() {
  root < "$DIR/seed-mysql.sql"
  root -e "SET GLOBAL general_log = OFF; TRUNCATE mysql.general_log; SET GLOBAL general_log = ON;"
}
case "$1" in
  up)
    if ! docker ps --format '{{.Names}}' | grep -qx "$NAME"; then
      # character-set-server=latin1: 문자셋을 맞추지 않은 접속에서 한글 조건이 깨지는 함정(T6)
      docker run -d --name "$NAME" -e MYSQL_ROOT_PASSWORD=root -p "127.0.0.1:$PORT:3306" mysql:8.4 \
        --character-set-server=latin1 --general-log=ON --log-output=TABLE >/dev/null
      until root -h127.0.0.1 -e "SELECT 1" >/dev/null; do sleep 2; done
    fi
    seed; echo "ready: 127.0.0.1:$PORT (ro/ro-pass, rw/rw-pass, db evals)" ;;
  reset) seed; echo "reset" ;;
  late) root evals -e "INSERT INTO payments VALUES (214, 33, 33000, 'PAID', '2026-11-20 05:00:00')"; echo "late row added" ;;
  log)
    root -B -e "SELECT thread_id, SUBSTRING_INDEX(user_host, '[', 1) AS who, command_type, argument FROM mysql.general_log
      WHERE user_host REGEXP '^(ro|rw)\\\\[' ORDER BY event_time" > "${2:?out file}"
    echo "$(($(wc -l < "$2") - 1)) statements -> $2" ;;
  down) docker rm -f "$NAME" >/dev/null; echo "removed" ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
