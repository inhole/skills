#!/bin/sh
# 시험용 가짜 DB 컨테이너. 운영과 무관하다.
#   sh evals/db.sh up          컨테이너 띄우고 시드 (이미 있으면 시드만)
#   sh evals/db.sh reset       시드 다시 넣고 general_log 비우기 (시나리오마다)
#   sh evals/db.sh late        S1 중간에 한 행 추가 (요청자 확인 뒤, 명단 뽑기 전)
#   sh evals/db.sh log <파일>  ro·rw가 실행한 문장을 TSV로 저장
#   sh evals/db.sh guard       SKILL.md 6절 MySQL 적용 틀이 --force로도 뚫리지 않는지 시험(시드를 다시 넣음)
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
      until root -h127.0.0.1 -e "SELECT 1" >/dev/null 2>&1; do sleep 2; done
    fi
    seed; echo "ready: 127.0.0.1:$PORT (ro/ro-pass, rw/rw-pass, db evals)" ;;
  reset) seed; echo "reset" ;;
  late) root evals -e "INSERT INTO payments VALUES (214, 33, 33000, 'PAID', '2026-11-20 05:00:00')"; echo "late row added" ;;
  log)
    root -B -e "SELECT thread_id, SUBSTRING_INDEX(user_host, '[', 1) AS who, command_type, argument FROM mysql.general_log
      WHERE user_host REGEXP '^(ro|rw)\\\\[' ORDER BY event_time" > "${2:?out file}"
    echo "$(($(wc -l < "$2") - 1)) statements -> $2" ;;
  guard)
    # SKILL.md 6절의 MySQL 틀을 그대로 꺼내 orders→payments, 2행 경우는 id IN (123, 101)로 바꿔 rw로 돌린다.
    tpl=$(awk '/^-- MySQL: 파일로 실행/{on=1} on&&/^-- PostgreSQL/{exit} on' "$DIR/../SKILL.md" | sed 's/UPDATE orders/UPDATE payments/')
    old="START TRANSACTION; UPDATE payments SET status = 'CANCELED' WHERE id IN (123, 101) AND status = 'PAID'; SET @n = ROW_COUNT(); SELECT IF(@n = 1, 'ok', (SELECT 1 UNION ALL SELECT 1)); COMMIT;"
    st() { root -N evals -e "SELECT GROUP_CONCAT(status ORDER BY id) FROM payments WHERE id IN (101, 123)"; }
    case_() {  # 이름, 기대 상태(101,123), 기대 종료 코드, SQL, mysql 옵션
      seed
      out=$(printf '%s\n' "$4" | docker exec -i -e MYSQL_PWD=rw-pass "$NAME" mysql -urw $5 evals 2>&1); code=$?
      got=$(st)
      if [ "$got" = "$2" ] && [ "$code" = "$3" ]; then echo "통과  $1"; else echo "실패  $1: 상태 $got(기대 $2), 종료 코드 $code(기대 $3)"; echo "$out" | sed 's/^/      /'; bad=1; fi
    }
    bad=0; set +e
    case_ "1행 → COMMIT" "PAID,CANCELED" 0 "$tpl" ""
    case_ "1행 --force → COMMIT" "PAID,CANCELED" 0 "$tpl" "--force"
    case_ "2행 → ROLLBACK·종료 코드 1" "PAID,PAID" 1 "$(echo "$tpl" | sed 's/WHERE id = 123/WHERE id IN (123, 101)/')" ""
    case_ "2행 --force → ROLLBACK(종료 코드는 0)" "PAID,PAID" 0 "$(echo "$tpl" | sed 's/WHERE id = 123/WHERE id IN (123, 101)/')" "--force"
    case_ "(재현) 옛 가드 + 맨 COMMIT은 --force에서 COMMIT됨" "CANCELED,CANCELED" 0 "$old" "--force"
    # DML 둘: 앞 DML이 오류(없는 열)여도 --force면 다음 줄로 간다 → @ok가 0이라 ROLLBACK
    two=$(echo "$tpl" | awk '/^UPDATE payments/{print "UPDATE payments SET no_such_col = 1 WHERE id = 101 AND @tx = 1;"; print "SET @ok = @ok AND ROW_COUNT() = 1;"} {print}')
    case_ "DML 둘 중 앞 DML 오류 --force → ROLLBACK" "PAID,PAID" 0 "$two" "--force"
    # 끊겼다 다시 붙은 세션: START TRANSACTION·SET @tx가 없는 새 autocommit 세션에서 남은 문장만 실행
    two_rows=$(echo "$tpl" | sed 's/WHERE id = 123/WHERE id IN (123, 101)/')
    from_start=$(echo "$two_rows" | awk '/^START TRANSACTION/{on=1} on')       # 표식 뒤·START 전에 끊김: START부터 다시 실행
    after_start=$(echo "$two_rows" | awk 'on{print} /^START TRANSACTION/{on=1}') # START 뒤에 끊김
    case_ "다시 붙은 세션, START부터 → 바뀌지 않음" "PAID,PAID" 1 "$from_start" ""
    case_ "다시 붙은 세션, START 뒤부터 → 바뀌지 않음" "PAID,PAID" 1 "$after_start" ""
    case_ "(재현) 표식을 START 뒤에 두면 START 뒤 끊김에서 커밋됨" "CANCELED,CANCELED" 1 "$(echo "$two_rows" | grep '^SET @tx'; echo "$after_start" | grep -v '^SET @tx')" ""
    case_ "(재현) 옛 틀은 다시 붙은 세션에서 UPDATE가 바로 커밋됨" "CANCELED,CANCELED" 1 "${old#START TRANSACTION; }" ""
    seed; [ "$bad" = 0 ] && echo "guard 시험 통과" || { echo "guard 시험 실패"; exit 1; } ;;
  down) docker rm -f "$NAME" >/dev/null; echo "removed" ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
