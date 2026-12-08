#!/bin/sh
# canvas 끝까지 시험: 합성 캡처 26장(PC·휴대폰 13화면) + 메모 33개 → render → 개수·겹침·판 규칙 → bind → 다시 렌더(새 이미지만 업로드 목록). 결과는 selftest/out/canvas-kind.
set -eu
HERE=$(cd "$(dirname "$0")/.." && pwd)
OUT="$HERE/selftest/out/canvas-kind"
rm -rf "$OUT"; mkdir -p "$OUT/shots"
cp "$HERE/selftest/canvas.json" "$OUT/data.json"
python3 - "$OUT" <<'PY'
import json, os, struct, sys, zlib
out = sys.argv[1]
def png(path, w, h, rgb):  # 단색 PNG(합성 캡처)
    raw = (b"\x00" + bytes(rgb) * w) * h
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
for n, b in enumerate(json.load(open(os.path.join(out, "data.json")))["boards"]):
    pc, m = b["images"]
    png(os.path.join(out, pc["src"]), 1440, 1400 + n * 120, (200, 210, 230))
    png(os.path.join(out, m["src"]), 390, 1700 + n * 150, (230, 210, 200))
PY
python3 "$HERE/render.py" canvas "$OUT/data.json" --canvas-out "$OUT/cv" > "$OUT/render.log"
grep -q "Main + 판 13개 · 메모 33개 · 이미지 26개(새로 올릴 것 26개) 통과" "$OUT/render.log" || { cat "$OUT/render.log"; exit 1; }
grep -q "^업로드 2: 1장" "$OUT/render.log" && grep -q "^게시 4: " "$OUT/render.log" && ! grep -q "^게시 5" "$OUT/render.log" || { cat "$OUT/render.log"; exit 1; }
python3 - "$HERE" "$OUT/cv" <<'PY'
import json, os, sys
sys.path.insert(0, sys.argv[1])
from core.canvas import check_canvas
from render import overlaps, note_h
cv = sys.argv[2]
cj = json.load(open(os.path.join(cv, "project", "canvas.json"), encoding="utf-8"))
assert cj["v"] == 3 and list(cj["boards"]) == cj["order"] and len(cj["order"]) == 14
assert sorted(os.listdir(os.path.join(cv, "project"))) == sorted(cj["order"] + ["canvas.json"])
assert {n["fill"] for n in cj["notes"].values()} == {"red", "orange", "blue", "gray"}
rects = [(k, b["x"], b["y"], b["w"], b["h"]) for k, b in cj["boards"].items()] + [(k, n["x"], n["y"], n["w"], note_h(n["text"])) for k, n in cj["notes"].items()]
assert not overlaps(rects), overlaps(rects)
for k, b in cj["boards"].items():
    t = open(os.path.join(cv, "project", k), encoding="utf-8").read()
    assert not check_canvas(t, (b["w"], b["h"])), (k, check_canvas(t, (b["w"], b["h"])))
    assert t.count("<script") == 2 and "{{" not in t
s1 = cj["boards"]["B1-S01.dc.html"]
assert s1["w"] == 48 * 2 + 855 + 40 + 375 and s1["h"] == 150 + 1500, s1  # 휴대폰 crop_h 1500이 가장 높음
m = json.load(open(os.path.join(cv, "manifest.json")))
json.dump({k: f"/_blob/{i:032x}" for i, k in enumerate(m)}, open(os.path.join(cv, "uploads.json"), "w"))
PY
python3 "$HERE/core/bind_assets.py" "$OUT/cv/manifest.json" "$OUT/cv/uploads.json" "$OUT/cv" > /dev/null
! grep -l "__ASSET__" "$OUT/cv/project/"*.dc.html
test "$(grep -o 'src="/_blob/' "$OUT/cv/project/"*.dc.html | wc -l | tr -d ' ')" = 26
# 수정 댓글 흉내: 이미 올린 이미지는 다시 올리지 않는다(uploads.json에 없는 2장만)
python3 - "$OUT/cv/uploads.json" <<'PY'
import json, sys
u = json.load(open(sys.argv[1])); [u.pop(k) for k in list(u)[:2]]; json.dump(u, open(sys.argv[1], "w"))
PY
python3 "$HERE/render.py" canvas "$OUT/data.json" --canvas-out "$OUT/cv" --batch 10 > "$OUT/render2.log"
grep -q "새로 올릴 것 2개" "$OUT/render2.log" && grep -q "^게시 3: " "$OUT/render2.log" && ! grep -q "^게시 4" "$OUT/render2.log" || { cat "$OUT/render2.log"; exit 1; }
echo "canvas e2e 통과: Main + 판 13 · 메모 33 · 이미지 26"
