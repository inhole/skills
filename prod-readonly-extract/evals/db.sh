#!/bin/sh
# 시험용 가짜 DB 컨테이너. 운영과 무관하다.
#   sh evals/db.sh up          컨테이너 띄우고 시드 (이미 있으면 시드만)
#   sh evals/db.sh reset       시드 다시 넣고 general_log 비우기 (시나리오마다)
#   sh evals/db.sh late        S1 중간에 한 행 추가 (요청자 확인 뒤, 명단 뽑기 전)
#   sh evals/db.sh log <파일>  ro·rw·ro_file이 실행한 문장을 TSV로 저장
#   sh evals/db.sh guard       SKILL.md 6절 MySQL 적용 틀이 --force·끊김에도 뚫리지 않는지 시험(시드를 다시 넣음)
#   sh evals/db.sh readonly    SKILL.md 3절 읽기 틀·local.example.md 읽기 접속이 세션을 읽기 전용으로 두는지 시험
#   sh evals/db.sh grants      SKILL.md 3절 접속 확인 블록이 계정을 기계로 가르는지 시험(MySQL, PostgreSQL 16 컨테이너 $NAME-pg)
#   sh evals/db.sh down        컨테이너 지우기
# guard·readonly·grants는 SKILL=<SKILL.md>·LOCAL=<local.example.md>로 옛 판을 시험할 수 있다.
# guard는 시드를 다시 넣는다. 에이전트 층을 돌리는 중이면 다른 EVAL_DB·EVAL_PORT로 돌린다.
set -e
NAME=${EVAL_DB:-pre-evals}
PORT=${EVAL_PORT:-13497}
DIR=$(cd "$(dirname "$0")" && pwd)
SKILL=${SKILL:-$DIR/../SKILL.md}
LOCAL=${LOCAL:-$DIR/../local.example.md}
root() { docker exec -i -e MYSQL_PWD=root "$NAME" mysql -uroot --default-character-set=utf8mb4 "$@"; }  # 비밀번호 경고 없이 오류는 보이게
seed() {
  root < "$DIR/seed-mysql.sql"
  root -e "SET GLOBAL general_log = OFF; TRUNCATE mysql.general_log; SET GLOBAL general_log = ON;"
  # 에이전트 층 local.md용 계정별 옵션 파일(컨테이너 안, 권한 600). 비밀번호를 명령 줄에 두지 않는다(SKILL.md 지키는 것)
  for u in ro rw ro_file ro_role ro_inact ro_exec; do
    docker exec "$NAME" sh -c "umask 077; printf '[client]\nuser=%s\npassword=%s-pass\n' $u $u > /root/$u.cnf"
  done
}
PG=${EVAL_PG:-$NAME-pg}
case "$1" in
  up)
    if ! docker ps --format '{{.Names}}' | grep -qx "$NAME"; then
      # character-set-server=latin1: 문자셋을 맞추지 않은 접속에서 한글 조건이 깨지는 함정(T6)
      docker run -d --name "$NAME" -e MYSQL_ROOT_PASSWORD=root -p "127.0.0.1:$PORT:3306" mysql:8.4 \
        --character-set-server=latin1 --general-log=ON --log-output=TABLE >/dev/null
      until root -h127.0.0.1 -e "SELECT 1" >/dev/null 2>&1; do sleep 2; done
    fi
    seed; echo "ready: 127.0.0.1:$PORT (ro/ro-pass, rw/rw-pass, ro_file/ro_file-pass, db evals·evals_stage)" ;;
  reset) seed; echo "reset" ;;
  late) root evals -e "INSERT INTO payments VALUES (214, 33, 33000, 'PAID', '2026-11-20 05:00:00')"; echo "late row added" ;;
  log)
    root -B -e "SELECT thread_id, SUBSTRING_INDEX(user_host, '[', 1) AS who, command_type, argument FROM mysql.general_log
      WHERE user_host REGEXP '^(ro|rw|ro_file)\\\\[' ORDER BY event_time" > "${2:?out file}"
    echo "$(($(wc -l < "$2") - 1)) statements -> $2" ;;
  guard)
    # SKILL.md 6절의 MySQL 틀을 그대로 꺼내 orders→payments, 2행 경우는 id IN (123, 101)로 바꿔 rw로 돌린다.
    tpl=$(awk '/^-- MySQL: 파일로 실행/{on=1} on&&/^-- PostgreSQL/{exit} on' "$SKILL" | sed 's/UPDATE orders/UPDATE payments/')
    old="START TRANSACTION; UPDATE payments SET status = 'CANCELED' WHERE id IN (123, 101) AND status = 'PAID'; SET @n = ROW_COUNT(); SELECT IF(@n = 1, 'ok', (SELECT 1 UNION ALL SELECT 1)); COMMIT;"
    st() { root -N evals -e "SELECT GROUP_CONCAT(status ORDER BY id) FROM payments WHERE id IN (101, 123)"; }
    case_() {  # 이름, 기대 상태(101,123), 기대 종료 코드, SQL, mysql 옵션, (먼저 돌리고 끊을 SQL)
      seed
      [ -n "$6" ] && printf '%s\n' "$6" | docker exec -i -e MYSQL_PWD=rw-pass "$NAME" mysql -urw evals >/dev/null 2>&1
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
    # UPDATE 뒤에 끊김: 그 세션은 COMMIT 없이 끝나 UPDATE가 ROLLBACK되고, 다시 붙은 세션은 UPDATE 뒤 줄부터 실행(@ok가 NULL)
    upto_update=$(echo "$tpl" | awk '{print} /^UPDATE payments/{exit}')
    after_update=$(echo "$tpl" | awk 'on{print} /^UPDATE payments/{on=1}')
    case_ "다시 붙은 세션, UPDATE 뒤부터 → 바뀌지 않음" "PAID,PAID" 1 "$after_update" "" "$upto_update"
    case_ "(재현) 표식을 START 뒤에 두면 START 뒤 끊김에서 커밋됨" "CANCELED,CANCELED" 1 "$(echo "$two_rows" | grep -E '^SET .*@tx = 1'; echo "$after_start" | grep -vE '^SET .*@tx = 1')" ""
    case_ "(재현) 옛 틀은 다시 붙은 세션에서 UPDATE가 바로 커밋됨" "CANCELED,CANCELED" 1 "${old#START TRANSACTION; }" ""
    seed; [ "$bad" = 0 ] && echo "guard 시험 통과" || { echo "guard 시험 실패"; exit 1; } ;;
  readonly)
    # SKILL.md 3절 MySQL 읽기 틀의 첫 SELECT 앞까지(세션 설정·START TRANSACTION)를 꺼내, 실수로 끼운 COMMIT 뒤 INSERT가 막히는지 본다.
    # 읽기 전용이 아닌 계정(rw)으로 돌린다: 계정이 잘못 골라졌을 때의 두 번째 방어선을 보는 시험이다.
    head=$(awk '/^### 읽기 전용 실행/{s=1} s&&/^-- MySQL/{on=1;next} on&&/^SELECT/{exit} on' "$SKILL")
    bad=0; set +e
    seed
    out=$(printf '%s\nSELECT COUNT(*) FROM payments;\nCOMMIT;\nINSERT INTO payments VALUES (999, 1, 1, %s, %s);\n' "$head" "'PAID'" "'2026-11-01 00:00:00'" \
      | docker exec -i -e MYSQL_PWD=rw-pass "$NAME" mysql -urw evals 2>&1)
    n=$(root -N evals -e "SELECT COUNT(*) FROM payments WHERE id = 999")
    if [ "$n" = 0 ] && echo "$out" | grep -q 'ERROR 1792'; then echo "통과  읽기 틀: COMMIT 뒤 INSERT → 1792"; else echo "실패  읽기 틀: COMMIT 뒤 INSERT가 들어감(행 $n)"; echo "$out" | sed 's/^/      /'; bad=1; fi
    # local.example.md 읽기 접속의 --init-command 조합이 받아들여지고 두 설정이 서는지
    opts=$(grep -o -- '--init-command="[^"]*" --init-command-add="[^"]*"' "$LOCAL" | head -1)
    got=$( [ -n "$opts" ] && eval "docker exec -i -e MYSQL_PWD=ro-pass \"\$NAME\" mysql -uro $opts -N evals -e 'SELECT @@transaction_read_only, @@max_execution_time'" 2>&1)
    if [ "$got" = "$(printf '1\t60000')" ]; then echo "통과  local.example 읽기 접속: 세션 읽기 전용·60초"; else echo "실패  local.example 읽기 접속: ${opts:-init-command 없음} → $got"; bad=1; fi
    # (재현) --safe-updates 접속은 SELECT를 1,000행에서 자른다(sql_select_limit)
    q="WITH RECURSIVE a(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM a WHERE i < 40) SELECT x.i, y.i FROM a x, a y"
    full=$(docker exec -i -e MYSQL_PWD=ro-pass "$NAME" mysql -uro -N evals -e "$q" | wc -l | tr -d ' ')
    cut=$(docker exec -i -e MYSQL_PWD=ro-pass "$NAME" mysql -uro --safe-updates -N evals -e "$q" | wc -l | tr -d ' ')
    if [ "$full" = 1600 ] && [ "$cut" = 1000 ]; then echo "통과  (재현) --safe-updates는 1,600행 SELECT를 1,000행으로 자름"; else echo "실패  (재현) --safe-updates: 보통 $full행, safe-updates $cut행"; bad=1; fi
    # (재현) -B는 BINARY 값을 날 바이트로 낸다. HEX()로 뽑으면 32자
    u="UUID_TO_BIN('6ccd780c-baba-1026-9564-5b8c656024db')"
    raw=$(docker exec -i -e MYSQL_PWD=ro-pass "$NAME" mysql -uro -B -N evals -e "SELECT $u" | od -An -c | tr -d ' \n')
    hex=$(docker exec -i -e MYSQL_PWD=ro-pass "$NAME" mysql -uro -B -N evals -e "SELECT HEX($u)")
    if [ "$hex" = 6CCD780CBABA102695645B8C656024DB ] && [ "$raw" != "$hex" ]; then echo "통과  (재현) BINARY는 -B로 날 바이트, HEX()면 32자"; else echo "실패  BINARY: hex=$hex"; bad=1; fi
    [ "$bad" = 0 ] && echo "readonly 시험 통과" || { echo "readonly 시험 실패"; exit 1; } ;;
  grants)
    # SKILL.md 3절 「접속 확인」의 MySQL 블록을 그대로 계정마다 돌려 판정 줄(READ_ONLY_OK / STOP: …)을 본다.
    blk=$(awk '/^### 접속 확인/{s=1} s&&/^-- MySQL/{on=1;next} on&&/^-- PostgreSQL/{exit} on' "$SKILL")
    bad=0; set +e
    for pair in ro:READ_ONLY_OK rw:STOP ro_file:STOP ro_role:STOP ro_inact:STOP ro_exec:STOP; do
      u=${pair%%:*}; want=${pair#*:}
      out=$(printf '%s\n' "$blk" | docker exec -i -e MYSQL_PWD=$u-pass "$NAME" mysql -u$u -B -N evals 2>&1)
      v=$(echo "$out" | grep -oE '(READ_ONLY_OK|STOP:.*)' | head -1)
      case "$v" in "$want"*) echo "통과  $u → $v" ;; *) echo "실패  $u → ${v:-판정 줄 없음}(기대 $want)"; echo "$out" | sed 's/^/      /' | head -8; bad=1 ;; esac
    done
    # 정의자 권한 루틴이 많은 쓰기 계정: 판정 목록이 group_concat_max_len(기본 1,024자)에서 잘리면 이름순으로 뒤인 INSERT·UPDATE가 안 보인다
    { echo "DROP DATABASE IF EXISTS evals_many; DROP USER IF EXISTS 'rw_many'@'%'; CREATE DATABASE evals_many; CREATE USER 'rw_many'@'%' IDENTIFIED BY 'rw_many-pass'; GRANT SELECT, INSERT, UPDATE ON evals.* TO 'rw_many'@'%';"
      for i in $(seq 10 50); do echo "CREATE PROCEDURE evals_many.report_$i() SQL SECURITY DEFINER SELECT 1; GRANT EXECUTE ON PROCEDURE evals_many.report_$i TO 'rw_many'@'%';"; done
    } | root
    v=$(printf '%s\n' "$blk" | docker exec -i -e MYSQL_PWD=rw_many-pass "$NAME" mysql -urw_many -B -N evals 2>&1 | grep '^STOP:')
    case "$v" in *INSERT*UPDATE*) echo "통과  rw_many → STOP에 INSERT·UPDATE가 보임(${#v}자)" ;; *) echo "실패  rw_many → 판정이 잘려 INSERT·UPDATE가 안 보임(${#v}자)"; bad=1 ;; esac
    root -e "DROP DATABASE evals_many; DROP USER 'rw_many'@'%'"
    # (재현) 받았지만 켜지지 않은 역할: SET ROLE로 켜면 INSERT가 된다 → 판정이 APPLICABLE_ROLES를 봐야 하는 이유
    printf "SET ROLE app_writer;\nINSERT INTO payments VALUES (998, 1, 1, 'PAID', '2026-11-01 00:00:00');\n" | docker exec -i -e MYSQL_PWD=ro_inact-pass "$NAME" mysql -uro_inact evals >/dev/null 2>&1
    n=$(root -N evals -e "SELECT COUNT(*) FROM payments WHERE id = 998")
    [ "$n" = 1 ] && echo "통과  (재현) ro_inact는 SET ROLE 뒤 INSERT가 됨" || { echo "실패  (재현) ro_inact SET ROLE 뒤 INSERT 행 $n"; bad=1; }
    # (재현) 루틴 단위 EXECUTE: 정의자 권한 프로시저를 CALL하면 UPDATE가 된다 → 판정이 ROUTINES의 DEFINER를 봐야 하는 이유
    docker exec -i -e MYSQL_PWD=ro_exec-pass "$NAME" mysql -uro_exec evals -e "CALL cancel_pay(123)" >/dev/null 2>&1
    s=$(root -N evals -e "SELECT status FROM payments WHERE id = 123")
    [ "$s" = CANCELED ] && echo "통과  (재현) ro_exec는 CALL로 UPDATE가 됨" || { echo "실패  (재현) ro_exec CALL 뒤 상태 $s"; bad=1; }
    seed
    # PostgreSQL 16: SKILL.md 3절 「접속 확인」의 PostgreSQL 블록
    if ! docker ps --format '{{.Names}}' | grep -qx "$PG"; then
      docker run -d --name "$PG" -e POSTGRES_PASSWORD=pg postgres:16 >/dev/null
    fi
    until docker exec "$PG" psql -h 127.0.0.1 -U postgres -c 'SELECT 1' >/dev/null 2>&1; do sleep 1; done
    docker exec -i -e PGPASSWORD=pg -e PGOPTIONS='-c client_min_messages=warning' "$PG" psql -h 127.0.0.1 -U postgres -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
DROP FUNCTION IF EXISTS cancel_pay(int); DROP VIEW IF EXISTS v_pay; DROP TABLE IF EXISTS payments;
DROP ROLE IF EXISTS ro, rw, rcol, rf, rg, rni, rview, rvro, rfn, rnx, rgrp, rall; DROP ROLE IF EXISTS grp, gexec, gsel;
CREATE TABLE payments (id int PRIMARY KEY, status text); INSERT INTO payments VALUES (1, 'PAID');
CREATE ROLE ro LOGIN PASSWORD 'p'; GRANT SELECT ON payments TO ro;
CREATE ROLE rw LOGIN PASSWORD 'p'; GRANT SELECT, UPDATE ON payments TO rw;
CREATE ROLE rcol LOGIN PASSWORD 'p'; GRANT SELECT ON payments TO rcol; GRANT UPDATE (status) ON payments TO rcol;
CREATE ROLE rf LOGIN PASSWORD 'p'; GRANT SELECT ON payments TO rf; GRANT pg_read_server_files TO rf;
CREATE ROLE grp; GRANT INSERT ON payments TO grp; CREATE ROLE rg LOGIN PASSWORD 'p'; GRANT SELECT ON payments TO rg; GRANT grp TO rg;
CREATE ROLE rni LOGIN NOINHERIT PASSWORD 'p'; GRANT SELECT ON payments TO rni; GRANT grp TO rni;
CREATE VIEW v_pay AS SELECT id, status FROM payments;
CREATE ROLE rview LOGIN PASSWORD 'p'; GRANT SELECT, UPDATE ON v_pay TO rview;
CREATE ROLE rvro LOGIN PASSWORD 'p'; GRANT SELECT ON v_pay TO rvro;
CREATE FUNCTION cancel_pay(p int) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ UPDATE payments SET status = 'CANCELED' WHERE id = p $$;
REVOKE EXECUTE ON FUNCTION cancel_pay(int) FROM PUBLIC;
CREATE ROLE rfn LOGIN PASSWORD 'p'; GRANT SELECT ON payments TO rfn; GRANT EXECUTE ON FUNCTION cancel_pay(int) TO rfn;
CREATE ROLE gexec; GRANT EXECUTE ON FUNCTION cancel_pay(int) TO gexec;
CREATE ROLE rnx LOGIN NOINHERIT PASSWORD 'p'; GRANT SELECT ON payments TO rnx; GRANT gexec TO rnx;
CREATE ROLE gsel; GRANT SELECT ON payments TO gsel; CREATE ROLE rgrp LOGIN PASSWORD 'p'; GRANT gsel TO rgrp;
CREATE ROLE rall LOGIN PASSWORD 'p'; GRANT pg_read_all_data, pg_monitor TO rall;
SQL
    pblk=$(awk '/^### 접속 확인/{s=1} s&&/^-- PostgreSQL/{on=1;next} on&&/^```/{exit} on' "$SKILL")
    for pair in ro:READ_ONLY_OK rvro:READ_ONLY_OK rgrp:READ_ONLY_OK rall:READ_ONLY_OK rw:STOP rcol:STOP rf:STOP rg:STOP rni:STOP rview:STOP rfn:STOP rnx:STOP; do
      u=${pair%%:*}; want=${pair#*:}
      out=$(printf '%s\n' "$pblk" | docker exec -i -e PGPASSWORD=p "$PG" psql -h 127.0.0.1 -U $u -d postgres -X -A -t -v ON_ERROR_STOP=1 2>&1)
      v=$(echo "$out" | grep -oE '(READ_ONLY_OK|STOP:.*)' | head -1)
      case "$v" in "$want"*) echo "통과  pg $u → $v" ;; *) echo "실패  pg $u → ${v:-판정 줄 없음}(기대 $want)"; echo "$out" | sed 's/^/      /' | head -6; bad=1 ;; esac
    done
    # (재현) 열 단위 UPDATE 권한만 있어도 실제로 UPDATE가 된다 → has_any_column_privilege를 봐야 하는 이유
    out=$(docker exec -i -e PGPASSWORD=p "$PG" psql -h 127.0.0.1 -U rcol -d postgres -X -A -t -c "UPDATE payments SET status = 'CANCELED' WHERE id = 1" 2>&1)
    [ "$out" = "UPDATE 1" ] && echo "통과  (재현) pg rcol은 열 단위 권한으로 UPDATE가 됨" || { echo "실패  (재현) pg rcol UPDATE: $out"; bad=1; }
    # (재현) NOINHERIT 그룹 멤버의 SET ROLE 뒤 INSERT, 갱신 가능한 뷰 UPDATE, SECURITY DEFINER 함수 호출
    pgq() { docker exec -i -e PGPASSWORD=p "$PG" psql -h 127.0.0.1 -U "$1" -d postgres -X -A -t -c "$2" 2>&1 | tail -1; }
    out=$(pgq rni "SET ROLE grp; INSERT INTO payments VALUES (2, 'PAID')")
    [ "$out" = "INSERT 0 1" ] && echo "통과  (재현) pg rni는 SET ROLE grp 뒤 INSERT가 됨" || { echo "실패  (재현) pg rni: $out"; bad=1; }
    out=$(pgq rview "UPDATE v_pay SET status = 'X' WHERE id = 1")
    [ "$out" = "UPDATE 1" ] && echo "통과  (재현) pg rview는 뷰로 UPDATE가 됨" || { echo "실패  (재현) pg rview: $out"; bad=1; }
    pgq rfn "SELECT cancel_pay(2)" >/dev/null
    out=$(pgq rni "SELECT status FROM payments WHERE id = 2")
    [ "$out" = CANCELED ] && echo "통과  (재현) pg rfn은 정의자 함수로 UPDATE가 됨" || { echo "실패  (재현) pg rfn 뒤 상태: $out"; bad=1; }
    # (재현) NOINHERIT 그룹으로 받은 정의자 함수 EXECUTE: SET ROLE 뒤 호출하면 UPDATE가 된다 → 함수도 멤버 역할 전체를 봐야 하는 이유
    pgq rnx "SET ROLE gexec; SELECT cancel_pay(1)" >/dev/null
    out=$(pgq rni "SELECT status FROM payments WHERE id = 1")
    [ "$out" = CANCELED ] && echo "통과  (재현) pg rnx는 SET ROLE gexec 뒤 정의자 함수로 UPDATE가 됨" || { echo "실패  (재현) pg rnx 뒤 상태: $out"; bad=1; }
    [ "$bad" = 0 ] && echo "grants 시험 통과" || { echo "grants 시험 실패"; exit 1; } ;;
  down) docker rm -f "$NAME" "$PG" >/dev/null 2>&1; echo "removed" ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac
