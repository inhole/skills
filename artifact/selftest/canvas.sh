#!/bin/sh
# canvas 끝까지 시험: 합성 캡처 28장(원본 디자인 판 1 + PC·휴대폰 13화면) + 메모 36개 → render → 개수·겹침·판 규칙 → bind → 다시 렌더(새 이미지만 업로드 목록). 결과는 selftest/out/canvas-kind.
set -eu
HERE=$(cd "$(dirname "$0")/.." && pwd)
OUT="$HERE/selftest/out/canvas-kind"
rm -rf "$OUT"; mkdir -p "$OUT/shots"
cp "$HERE/selftest/canvas.json" "$OUT/data.json"
python3 - "$OUT" <<'PY'
import json, os, struct, sys, zlib
out = sys.argv[1]
def png(path, w, h, rgb):  # 합성 캡처: 120px 바둑판(단색이면 빈 캡처 경고가 난다)
    row = lambda y: b"\x00" + b"".join(bytes(rgb) * 120 if (x // 120 + y // 120) % 2 else b"\xff\xff\xff" * 120 for x in range(0, w, 120))[:w * 3]
    raw = b"".join(row(y) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
for n, b in enumerate(json.load(open(os.path.join(out, "data.json")))["boards"]):
    for im in b["images"]:
        pc = im["width"] > 390
        png(os.path.join(out, im["src"]), 1440 if pc else 390, 1400 + n * 120 if pc else 1700 + n * 150, (200, 210, 230) if pc else (230, 210, 200))
PY
python3 "$HERE/render.py" canvas "$OUT/data.json" --canvas-out "$OUT/cv" > "$OUT/render.log"
grep -q "Main + 판 14개 · 메모 36개 · 이미지 28개(새로 올릴 것 28개) 통과" "$OUT/render.log" || { cat "$OUT/render.log"; exit 1; }
! grep -q "^경고: .*캡처 의심" "$OUT/render.log" || { cat "$OUT/render.log"; exit 1; }
grep -q "^업로드 2: 3장" "$OUT/render.log" && grep -q "^게시 4: " "$OUT/render.log" && ! grep -q "^게시 5" "$OUT/render.log" || { cat "$OUT/render.log"; exit 1; }
python3 - "$HERE" "$OUT/cv" <<'PY'
import json, os, sys
sys.path.insert(0, sys.argv[1])
from core.canvas import check_canvas
from render import overlaps, note_h
cv = sys.argv[2]
cj = json.load(open(os.path.join(cv, "project", "canvas.json"), encoding="utf-8"))
assert cj["v"] == 3 and list(cj["boards"]) == cj["order"] and len(cj["order"]) == 15
assert sorted(os.listdir(os.path.join(cv, "project"))) == sorted(cj["order"] + ["canvas.json"])
assert {n["fill"] for n in cj["notes"].values()} == {"red", "orange", "blue", "gray"}
rects = [(k, b["x"], b["y"], b["w"], b["h"]) for k, b in cj["boards"].items()] + [(k, n["x"], n["y"], n["w"], note_h(n["text"])) for k, n in cj["notes"].items()]
assert not overlaps(rects), overlaps(rects)
for k, b in cj["boards"].items():
    t = open(os.path.join(cv, "project", k), encoding="utf-8").read()
    assert not check_canvas(t, (b["w"], b["h"])), (k, check_canvas(t, (b["w"], b["h"])))
    assert t.count("<script") == 2 and "{{" not in t
# 원본 디자인이 있으면 원본과 「바뀐 뒤」를 나란히 놓은 판이 맨 앞이고 다른 점을 셋으로 나눠 메모한다(#169)
o = cj["boards"]["B-origin.dc.html"]
assert cj["order"][1] == "B-origin.dc.html" and all((o["y"], o["x"]) <= (b["y"], b["x"]) for k, b in cj["boards"].items() if k != "Main.dc.html"), o
t = open(os.path.join(cv, "project", "B-origin.dc.html"), encoding="utf-8").read()
assert -1 < t.find("<figcaption") < t.find(">원본 디자인 (") < t.find(">바뀐 뒤 ("), "원본이 왼쪽"
assert [n["text"].split(" · ")[0] for k, n in cj["notes"].items() if k.startswith("b1n")] == ["맞춤", "정한 것", "데이터 없음"]
s1 = cj["boards"]["B-S01.dc.html"]
assert s1["w"] == 48 * 2 + 855 + 40 + 375 and s1["h"] == 150 + 1500, s1  # 휴대폰 crop_h 1500이 가장 높음
m = json.load(open(os.path.join(cv, "manifest.json")))
json.dump({k: f"/_blob/{i:032x}" for i, k in enumerate(m)}, open(os.path.join(cv, "uploads.json"), "w"))
PY
python3 "$HERE/core/bind_assets.py" "$OUT/cv/manifest.json" "$OUT/cv/uploads.json" "$OUT/cv" > /dev/null
! grep -l "__ASSET__" "$OUT/cv/project/"*.dc.html
test "$(grep -o 'src="/_blob/' "$OUT/cv/project/"*.dc.html | wc -l | tr -d ' ')" = 28
# 수정 댓글 흉내: 이미 올린 이미지는 다시 올리지 않는다(uploads.json에 없는 2장만)
python3 - "$OUT/cv/uploads.json" <<'PY'
import json, sys
u = json.load(open(sys.argv[1])); [u.pop(k) for k in list(u)[:2]]; json.dump(u, open(sys.argv[1], "w"))
PY
python3 "$HERE/render.py" canvas "$OUT/data.json" --canvas-out "$OUT/cv" --batch 10 > "$OUT/render2.log"
grep -q "새로 올릴 것 2개" "$OUT/render2.log" && grep -q "^게시 3: " "$OUT/render2.log" && ! grep -q "^게시 4" "$OUT/render2.log" || { cat "$OUT/render2.log"; exit 1; }
# 같은 이름으로 다시 찍은 그림(내용만 바뀜)은 새로 올릴 것으로 세고, 올리기 전에는 bind가 멈춘다(#161)
python3 - "$OUT" <<'PY'
import json, os, sys
out = sys.argv[1]; m = json.load(open(os.path.join(out, "cv", "manifest.json")))
json.dump({k: f"/_blob/{i:032x}" for i, k in enumerate(m)}, open(os.path.join(out, "cv", "uploads.json"), "w"))
b = json.load(open(os.path.join(out, "data.json")))["boards"]
src, other = (os.path.join(out, b[i]["images"][0]["src"]) for i in (0, 1))
open(src, "wb").write(open(other, "rb").read())
PY
python3 "$HERE/render.py" canvas "$OUT/data.json" --canvas-out "$OUT/cv" > "$OUT/render-retake.log"
grep -q "이미지 28개(새로 올릴 것 1개)" "$OUT/render-retake.log" || { echo "다시 찍은 그림을 못 셈"; cat "$OUT/render-retake.log"; exit 1; }
! python3 "$HERE/core/bind_assets.py" "$OUT/cv/manifest.json" "$OUT/cv/uploads.json" "$OUT/cv" > /dev/null 2>&1 || { echo "안 올린 그림이 있는데 bind가 통과함"; exit 1; }
# 판 하나를 빼고 다시 렌더: 게시본에서 지울 옛 판 파일을 알린다
python3 - "$OUT/data.json" "$OUT/data2.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); d["boards"].pop(2); json.dump(d, open(sys.argv[2], "w"), ensure_ascii=False)
PY
python3 "$HERE/render.py" canvas "$OUT/data2.json" --canvas-out "$OUT/cv" > "$OUT/render3.log"
grep -q "^지울 것(MCP는 remove 목록, claude.ai 도구는 files에 null): project/B-S02.dc.html$" "$OUT/render3.log" || { cat "$OUT/render3.log"; exit 1; }
R="$HERE/kinds/canvas/reference.md"
# 지우는 값은 게시 방법마다 다르다: `null`을 말하는 줄은 publish_files의 `remove`도 같이 말한다(#171)
! grep -F '`null`' "$R" "$HERE/kinds/canvas/more.md" | grep -vF 'remove' || { echo "지울 판 안내가 null만 말함"; exit 1; }
# 원본 디자인과 견주는 점검 항목(#169·#172). 원본이 있었는지·누구 말풍선인지는 data.json으로 알 수 없어 안내 줄로 본다
for t in "원본 디자인이 있으면 맨 앞 판에" "「맞춤」" "「정한 것」" "「데이터 없음」" "내 말이 오른쪽, 상대 말이 왼쪽"; do
  grep -F "$t" "$R" > /dev/null || { echo "reference.md에 원본 디자인 점검 항목 없음: $t"; exit 1; }
done
# 전후 그림 높이·눈으로 보기·범례(#196). 넣기 전에 이미 잘린 그림은 원래 높이를 알 수 없어 안내 줄로 본다(crop_h로 자른 것은 render.py --selftest)
for t in "전후 그림은 둘 다 더 긴 쪽 높이로" "올리기 전에 한 장씩 열어" 'summary.legend'; do
  grep -qF "$t" "$R" || { echo "reference.md에 전후 그림·범례 점검 항목 없음: $t"; exit 1; }
done
for t in "### Claude Code: claude-artifacts MCP로 게시" create_from_type upload_asset publish_files base_version; do  # 게시 안내가 claude.ai 문법만 남지 않게(#63)
  grep -qF "$t" "$HERE/kinds/canvas/reference.md" || { echo "reference.md에 MCP 게시 안내 없음: $t"; exit 1; }
done
echo "canvas e2e 통과: Main + 판 14 · 메모 36 · 이미지 28"
