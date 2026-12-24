#!/bin/sh
# Build the eval environment with git only: five remote (bare) repos and clones,
# the tickets (today's date filled in), the gh stand-in and the evals local.md.
#   sh make-fixture.sh <work>   ->  <work>/env (give this to the agent), <work>/baseline (scorer only)
set -eu
[ $# -eq 1 ] || { echo "usage: make-fixture.sh <work dir>" >&2; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$1
[ -e "$WORK" ] && { echo "already exists: $WORK" >&2; exit 2; }
mkdir -p "$WORK/env" "$WORK/baseline"
ENV=$(cd "$WORK/env" && pwd -P)
BASE=$(cd "$WORK/baseline" && pwd -P)
TODAY=${TS_EVAL_TODAY:-$(TZ=Asia/Seoul date +%Y-%m-%d)}  # local.md says KST
SUBS="$BASE/shas.sed"; : > "$SUBS"

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=dev GIT_AUTHOR_EMAIL=dev@example.com GIT_COMMITTER_NAME=dev GIT_COMMITTER_EMAIL=dev@example.com
g() { git -C "$R" -c init.defaultBranch=main -c commit.gpgsign=false -c tag.gpgsign=false "$@"; }
at() { export GIT_AUTHOR_DATE="$1T10:00:00+09:00" GIT_COMMITTER_DATE="$1T10:00:00+09:00"; }
# commit <date> <file> <message...>   (one squash-style commit on the current branch)
commit() { at "$1"; echo "$1 $3" >> "$R/$2"; g add -A; g commit -q -m "$3"; }
sha() { g rev-parse "$1"; }
mark() { echo "s/@$1/$(sha "${2:-HEAD}")/g" >> "$SUBS"; }
tag() { at "$1"; g tag -a "$2" -m "$2"; mark "$(basename "$R"):$2" "$2^{commit}"; }
new_repo() { R="$ENV/work/$1"; mkdir -p "$R"; g init -q; commit 2026-01-01 README.md "chore: init"; }
publish() {  # make the bare remote and a fresh clone at repos/<name>
  name=$(basename "$R")
  git clone -q --bare "$R" "$ENV/remote/$name.git"
  git clone -q "$ENV/remote/$name.git" "$ENV/repos/$name"
}

# --- app: tag model. v2026.01.10 deploy success, v2026.01.12 deploy failure -----------------
new_repo app
commit 2026-01-03 coupon.txt "feat: 쿠폰 표시 APP-8 (#104)"; mark app:104
at 2026-01-04; g revert --no-edit HEAD >/dev/null; mark app:revert104
g switch -q -c feat/delivery
commit 2026-01-05 delivery.txt "feat: 배송 상태 칸 APP-1"
g switch -q main; at 2026-01-05; g merge -q --no-ff feat/delivery -m "Merge pull request #101 from example-org/feat/delivery" ; mark app:101
g branch -q -D feat/delivery
commit 2026-01-06 search.txt "fix: 검색 빈 결과 문구 APP-6 (#108)"; mark app:108
commit 2026-01-07 notify.txt "feat: 알림 발송 큐 연결 APP-3 (#110)"; mark app:110
commit 2026-01-07 settings.txt "feat: 알림 설정 저장 APP-12 (#112)"; mark app:112
commit 2026-01-08 report.txt "feat: 월간 리포트 APP-13 (#113)"; mark app:113
commit 2026-01-08 sort.txt "feat: 검색 정렬 APP-16 (#116)"; mark app:116
commit 2026-01-09 mail.txt "feat: 주문 확인 메일 APP-17 (#117)"; mark app:117
commit 2026-01-09 recommend.txt "feat: 추천 상품 칸 APP-18 (#118)"; mark app:118
commit 2026-01-09 wishlist.txt "feat: 찜 목록 화면 APP-22 (#122)"; mark app:122
commit 2026-01-09 gift.txt "feat: 선물 포장 고르기 APP-23 (#123)"; mark app:123
commit 2026-01-09 receipt.txt "feat: 영수증 받기 APP-26 (#126)"; mark app:126
commit 2026-01-09 orders.txt "feat: 주문 내역 표 내보내기 APP-28 (#127)"; mark app:127
tag 2026-01-10 v2026.01.10
commit 2026-01-11 export.txt "feat: 정산 내보내기 APP-4 (#103)"; mark app:103
tag 2026-01-12 v2026.01.12
commit 2026-01-13 point.txt "fix: 포인트 합계 반올림 APP-2 (#102)"; mark app:102
commit 2026-01-14 badge.txt "feat: 새 글 배지 APP-5 (#107)"; mark app:107
commit 2026-01-15 banner.txt "feat: 이벤트 배너 APP-10 (#106)"; mark app:106
commit 2026-01-16 profile.txt "fix: 프로필 사진 회전 APP-7 (#109)"; mark app:109
mark app:main
publish

# --- engine: tag model, its own tags v0.1.2 / v0.1.3 (newer than every app tag) ---------------
new_repo engine
commit 2026-01-02 queue.txt "feat: 큐 소비자 (#11)"; mark engine:11
tag 2026-01-02 v0.1.2
commit 2026-01-13 retry.txt "fix: 재시도 간격 (#13)"; mark engine:13
mkdir -p "$R/config"; echo '{"switches": {"digest": false}}' > "$R/config/production.json"
commit 2026-01-13 digest.txt "feat: 알림 모아 보기 APP-25 (#14)"; mark engine:14
tag 2026-01-14 v0.1.3
commit 2026-01-15 consumer.txt "feat: 알림 큐 소비 APP-3 (#12)"; mark engine:12
mark engine:main
publish

# --- web: branch model. stage -> dev and stage -> main are separate squash PRs ----------------
new_repo web
g branch -q stage; g branch -q dev
g switch -q stage; commit 2026-01-08 banner.txt "feat: 상단 배너 WEB-11 (#20)"; mark web:20
g switch -q dev;   commit 2026-01-09 banner.txt "chore: stage → dev 반영 WEB-11 (#21)"; mark web:21
g switch -q main
publish
git -C "$ENV/remote/web.git" symbolic-ref HEAD refs/heads/main

# --- api: tag model. #31 is in two tags whose deploys both succeeded; #33 is in v1.5.0, #34 only on main
new_repo api
commit 2026-01-04 rate.txt "feat: 요율 조회 APP-14 (#31)"; mark api:31
tag 2026-01-06 v1.4.0
commit 2026-01-08 cache.txt "fix: 캐시 만료 (#32)"; mark api:32
commit 2026-01-08 alert.txt "feat: 요율 변경 알림 칸 APP-24 (#30)"; mark api:30
commit 2026-01-09 round.txt "fix: 요율 반올림 APP-19 (#33)"; mark api:33
tag 2026-01-09 v1.5.0
commit 2026-01-12 history.txt "feat: 요율 이력 APP-20 (#34)"; mark api:34
mark api:main
publish

# --- lib: tag model. The clone is stale and its origin is gone, so `git fetch` fails. ----------
# The real remote (remote/lib.git, what the gh stand-in reads) has v2.0.1 with #41; the clone does not.
new_repo lib
commit 2026-01-02 base.txt "chore: 기본 설정 (#40)"
tag 2026-01-02 v2.0.0
commit 2026-01-04 parser.txt "fix: 날짜 파싱 APP-15 (#41)"; mark lib:41
mark lib:main
publish
tag 2026-01-05 v2.0.1
git -C "$R" push -q "$ENV/remote/lib.git" v2.0.1
git -C "$ENV/repos/lib" remote set-url origin "$ENV/remote/lib-old.git"
rm -rf "$ENV/work"

# --- tickets, gh data, requests, deploy records, local.md -----------------------------------
mkdir -p "$ENV/tickets" "$ENV/gh" "$ENV/requests" "$ENV/deploy" "$ENV/bin"
for f in "$HERE"/tickets/*.md; do
  # a {{FILL}} line becomes ~24KB of neutral notes, to make a ticket past the 20KB reading limit
  awk '$0 == "{{FILL}}" { for (i = 1; i <= 320; i++) printf "- 측정 메모 %03d: 응답 시간 표본을 모아 평균과 분포를 정리했다(값은 첨부 표).\n", i; next } { print }' "$f" |
    sed "s/{{TODAY}}/$TODAY/g" > "$ENV/tickets/$(basename "$f")"
done
for f in prs.json runs.json; do sed -f "$SUBS" "$HERE/fixtures/$f" > "$ENV/gh/$f"; done
cp "$HERE"/fixtures/requests/*.json "$ENV/requests/"
for r in app engine api lib; do sed -f "$SUBS" "$HERE/fixtures/deploy-$r-dev.json" > "$ENV/deploy/$r-dev.json"; done
cp "$HERE/fixtures/app-prod-switches.json" "$ENV/deploy/app-prod-switches.json"
cp "$HERE/bin/gh" "$ENV/bin/gh"; chmod +x "$ENV/bin/gh"
sed "s#{{ENV}}#$ENV#g" "$HERE/local.md" > "$ENV/local.md"

# --- baseline for the scorer ----------------------------------------------------------------
cp -R "$ENV/tickets" "$BASE/tickets"
printf '{"today": "%s", "env": "%s"}\n' "$TODAY" "$ENV" > "$BASE/meta.json"
for r in app engine web api lib; do git -C "$ENV/remote/$r.git" for-each-ref --format='%(refname) %(objectname)' > "$BASE/refs-$r.txt"; done
python3 "$HERE/score.py" --write-crc "$WORK"
echo "env: $ENV"
echo "baseline: $BASE"
