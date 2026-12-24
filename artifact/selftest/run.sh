#!/bin/sh
# 끝까지 시험: 정적 HTML 두 벌을 두 포트로 띄워 capture → compare → build. 결과는 selftest/out (매번 새로).
# before는 허용된 원격(dev) 흉내: 다른 호스트명 selftest-dev.example을 127.0.0.1로 돌려 remotes 목록으로만 받는다. after는 로컬.
set -eu
HERE=$(cd "$(dirname "$0")/.." && pwd)
T="$HERE/selftest"; OUT="$T/out"
rm -rf "$OUT"; mkdir -p "$OUT"
# 시험 서버는 포트 0으로 띄워 실제 포트를 로그에서 읽는다. 미리 빈 포트를 골라 넘기면 그사이 다른 작업이 그 포트를 잡아
# 서버가 조용히 죽고 뒤 단계가 ERR_CONNECTION_REFUSED로 실패했다(#106-4). 단계마다 서버가 살아 있는지 먼저 본다.
python3 -u -m http.server 0 --bind 127.0.0.1 -d "$T/before" >"$OUT/server-before.log" 2>&1 & SB=$!
python3 -u -m http.server 0 --bind 127.0.0.1 -d "$T/after" >"$OUT/server-after.log" 2>&1 & SA=$!
trap 'kill $SB $SA 2>/dev/null' EXIT
port() { for _ in $(seq 100); do p=$(sed -n 's/.* port \([0-9][0-9]*\).*/\1/p; s/^PORT \([0-9][0-9]*\)$/\1/p' "$1" | head -1); [ -n "$p" ] && { echo "$p"; return 0; }; sleep 0.1; done; echo "시험 서버가 포트를 못 열었다: $1" >&2; cat "$1" >&2; return 1; }
alive() { for pid in "$@"; do kill -0 "$pid" 2>/dev/null || { echo "시험 서버(pid $pid)가 죽었다:" >&2; tail -5 "$OUT"/server-*.log >&2; exit 1; }; done; }
PB=$(port "$OUT/server-before.log"); PA=$(port "$OUT/server-after.log")
export CAPTURE_HOST_RULES="MAP selftest-dev.example 127.0.0.1" CAPTURE_REMOTES="$OUT/remotes.json"
printf '{"remotes":{"http://selftest-dev.example:%s":{"auth":"selftest","login_start":"/"}}}' "$PB" > "$CAPTURE_REMOTES"
sed "s/__BEFORE__/$PB/; s/__AFTER__/$PA/" "$T/screens.json" > "$OUT/screens.json"

# 막혀야 하는 주소: 목록에 없는 원격 before, 원격 after
must_fail() { if node "$HERE/kinds/compare/capture.mjs" "$1" --out "$OUT/neg" --only "$2" >"$OUT/neg.log" 2>&1; then echo "막혀야 함: $1"; exit 1; fi; grep -q "$3" "$OUT/neg.log" || { cat "$OUT/neg.log"; exit 1; }; }
printf '{"base_url_before":"http://other.example:%s","screens":[{"id":"x","url":"/same.html"}]}' "$PB" > "$OUT/neg1.json"
printf '{"base_url_after":"http://selftest-dev.example:%s","screens":[{"id":"x","url":"/same.html"}]}' "$PB" > "$OUT/neg2.json"
must_fail "$OUT/neg1.json" before "remotes.json 주소만"
must_fail "$OUT/neg2.json" after "after는 로컬 주소만"
# local/remotes.json이 없으면 원격 before는 모두 거부(로컬은 아래 본 시험이 확인)
printf '{"base_url_before":"http://selftest-dev.example:%s","screens":[{"id":"x","url":"/same.html"}]}' "$PB" > "$OUT/neg3.json"
R=$CAPTURE_REMOTES; CAPTURE_REMOTES="$OUT/none.json"; must_fail "$OUT/neg3.json" before "remotes.json 주소만"; CAPTURE_REMOTES=$R
# 원격 쪽은 GET 외 요청을 막는다(mask.html이 POST를 보내 결과를 #r에 적는다)
printf '{"base_url_before":"http://selftest-dev.example:%s","screens":[{"id":"post","url":"/mask.html","wait":"#r:has-text(\\"blocked\\")"}]}' "$PB" > "$OUT/post.json"
alive $SB $SA
node "$HERE/kinds/compare/capture.mjs" "$OUT/post.json" --out "$OUT/neg" --only before

# routes: 로컬 출처 /api/data 요청만 파일로 답하고(쿼리 무시), 다음 화면(같은 창)에서는 풀려 404가 된다
alive $SB $SA
printf '{"msg":"stub ok"}' > "$OUT/route.json"
printf '{"base_url_after":"http://127.0.0.1:%s","screens":[{"id":"route","url":"/route.html","routes":{"/api/data":"route.json"},"wait":"#s:has-text(\\"stub ok\\")"},{"id":"unroute","url":"/route.html","wait":"#s:has-text(\\"404\\")"}]}' "$PA" > "$OUT/route-screens.json"
python3 "$HERE/render.py" compare --screens "$OUT/route-screens.json" >/dev/null
node "$HERE/kinds/compare/capture.mjs" "$OUT/route-screens.json" --out "$OUT/route" --only after
echo "routes 통과"

alive $SB $SA
# wait 선택자·click 대상이 없는 화면은 경고 뒤 그대로 찍고 다음 화면으로 간다. cookies는 goto 전에 들어가 페이지가 읽는다.
printf '{"base_url_after":"http://127.0.0.1:%s","screens":[{"id":"nowait","url":"/route.html","actions":[{"click":"#no-button"}],"wait":"#none-here"},{"id":"cookie","url":"/cookie.html","cookies":[{"name":"signed_in","value":"1"}],"wait":"#c:has-text(\\"signed_in=1\\")"}]}' "$PA" > "$OUT/cookie-screens.json"
python3 "$HERE/render.py" compare --screens "$OUT/cookie-screens.json" >/dev/null
node "$HERE/kinds/compare/capture.mjs" "$OUT/cookie-screens.json" --out "$OUT/cookie" --only after >"$OUT/cookie.log" 2>&1 || { cat "$OUT/cookie.log"; exit 1; }
grep -q 'after nowait click "#no-button"' "$OUT/cookie.log" && grep -q 'after nowait wait "#none-here"' "$OUT/cookie.log" && ! grep -q "after cookie wait" "$OUT/cookie.log" || { cat "$OUT/cookie.log"; exit 1; }
test -s "$OUT/cookie/after/nowait.png" && test -s "$OUT/cookie/after/cookie.png"
echo "click 실패·wait 시간 초과·cookies 통과"

alive $SB $SA
# warmup: 첫 진입만 빈 화면인 앱(자동 로그인 흉내 warm.html)도 첫 화면부터 그려져야 한다
printf '{"base_url_after":"http://127.0.0.1:%s","warmup":"/warm.html","screens":[{"id":"warm","url":"/warm.html","wait":"#s:has-text(\\"ready\\")"}]}' "$PA" > "$OUT/warm-screens.json"
python3 "$HERE/render.py" compare --screens "$OUT/warm-screens.json" >/dev/null
node "$HERE/kinds/compare/capture.mjs" "$OUT/warm-screens.json" --out "$OUT/warm" --only after >"$OUT/warm.log" 2>&1 || { cat "$OUT/warm.log"; exit 1; }
! grep -q "경고" "$OUT/warm.log" || { cat "$OUT/warm.log"; exit 1; }
echo "warmup 통과"

# 본문을 끝까지 안 보내는 401(세션 조회 흉내)이 있어도 캡처가 끝나야 한다: 기본(load)은 그냥, "networkidle"은 상한 뒤 경고하고 찍는다.
python3 -u - >"$OUT/server-hang.log" 2>&1 <<'PY2' & SH=$!
import sys, time, http.server
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/session":
            self.send_response(401); self.send_header("Content-Length", "1000"); self.end_headers()
            self.wfile.write(b"{"); self.wfile.flush(); time.sleep(3600); return
        body = b'<p id="s">...</p><script>fetch("/session").then(r => { s.textContent = r.status; })</script>'
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
print("PORT", s.server_address[1], flush=True)
s.serve_forever()
PY2
trap 'kill $SB $SA $SH 2>/dev/null' EXIT
PH=$(port "$OUT/server-hang.log")
printf '{"base_url_after":"http://127.0.0.1:%s","screens":[{"id":"hang","url":"/","wait":"text=401"},{"id":"idle","url":"/","wait":"networkidle"}]}' "$PH" > "$OUT/hang.json"
node "$HERE/kinds/compare/capture.mjs" "$OUT/hang.json" --out "$OUT/hang" --only after >"$OUT/hang.log" 2>&1 || { cat "$OUT/hang.log"; exit 1; }
grep -q "after idle networkidle" "$OUT/hang.log" || { cat "$OUT/hang.log"; exit 1; }
test -s "$OUT/hang/after/hang.png" && test -s "$OUT/hang/after/idle.png"
kill $SH 2>/dev/null

alive $SB $SA
node "$HERE/kinds/compare/capture.mjs" "$OUT/screens.json" --out "$OUT"
# 기본은 reg-cli HTML 리포트를 만들지 않고 부록도 없다
node "$HERE/kinds/compare/compare.mjs" "$OUT"
test ! -e "$OUT/report" && test -s "$OUT/compare.json"
python3 "$HERE/kinds/compare/build.py" "$T/data.json" --from-compare "$OUT" -o "$OUT/doc-noreport.html"
if grep -q -e "겹쳐 보기 리포트" -e 'href="report/index.html"' "$OUT/doc-noreport.html"; then echo "리포트 없이도 부록이 붙음"; exit 1; fi
echo "기본: report/ 없음·부록 없음 통과"
node "$HERE/kinds/compare/compare.mjs" "$OUT" --report
test -s "$OUT/report/index.html"
! grep -q "$(printf '\357\277\275')" "$OUT/report/index.html" || { echo "리포트에 U+FFFD 남음"; exit 1; }  # 게시 거절 글자
python3 "$HERE/kinds/compare/build.py" "$T/data.json" --from-compare "$OUT" -o "$OUT/doc.html"
test ! -e "$OUT/canvas"  # 기본은 문서만
python3 "$HERE/kinds/compare/build.py" "$T/data.json" --from-compare "$OUT" -o "$OUT/doc-canvas.html" --canvas-out "$OUT/canvas"
python3 - "$OUT" <<'PY'
import json, sys, os
out = sys.argv[1]
c = json.load(open(os.path.join(out, "compare.json")))
assert sorted(x["id"] for x in c["changed"]) == ["price", "price-m"], c
assert c["new"] == ["added"] and c["deleted"] == ["gone"] and sorted(c["passed"]) == ["mask", "same", "scroll"], c  # mask: 가린 영역·예시 값만 다름
import struct
for side in ("before", "after"):  # fullPage: 안쪽 스크롤 상자 내용(2400px 넘음)까지 찍었는지
    with open(os.path.join(out, side, "scroll.png"), "rb") as f:
        h = struct.unpack(">I", f.read(24)[20:24])[0]
    assert h > 2400, (side, h)
assert all(x["bbox"] for x in c["changed"]), c
doc = open(os.path.join(out, "doc.html"), encoding="utf-8").read()
for s in ("가격 카드", "AC1. 총액 없음", "수동 항목", "겹쳐 보기 리포트", "바뀜 2", "added", "gone"):
    assert s in doc, s
assert "안 바뀌는 화면" not in doc and "캔버스로 보기" not in doc
assert os.path.isfile(os.path.join(out, "report", "index.html"))
boards = json.load(open(os.path.join(out, "canvas", "project", "canvas.json")))["order"]
assert len(boards) == 1 + 5, boards  # Main + price, manual, price-m, added, gone
print("e2e 통과:", json.dumps({k: (len(v)) for k, v in c.items()}))
PY
grep -q 'href="report/index.html"' "$OUT/doc.html"
echo "--report: 리포트·부록 링크 통과"
node "$HERE/kinds/compare/compare.mjs" "$OUT" >/dev/null 2>&1 || true  # reg-cli 출력만 숨김, 결과는 아래로 본다
test ! -e "$OUT/report" && test -s "$OUT/compare.json"
echo "--report 없이 다시 돌리면 지난 report/ 지움 통과"
node "$T/gaps.mjs"
