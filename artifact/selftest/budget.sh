#!/bin/sh
# 토큰 예산과 공개 파일 검사. 실패하면 종료 1.
# 추정식(실제 토크나이저 아님): 하한 = 한글/1.75 + 그 밖/4, 상한 = 한글×1 + 그 밖/3.5. 예산은 상한으로 본다.
set -eu
HERE=$(cd "$(dirname "$0")/.." && pwd)
python3 - "$HERE" <<'PY'
import glob, os, re, sys
root = sys.argv[1]
fail = []
def est(text):
    ko = len(re.findall(r"[가-힣ㄱ-ㆎ]", text)); other = len(text) - ko
    return round(ko / 1.75 + other / 4), round(ko + other / 3.5)
skill = open(os.path.join(root, "SKILL.md"), encoding="utf-8").read()
fm, body = re.match(r"---\n(.*?)\n---\n(.*)", skill, re.S).groups()
desc = re.search(r"^description: (.*)$", fm, re.M).group(1)
lo, hi = est(desc)
print(f"설명 {len(desc)}자 ({len(desc.encode())}B) 토큰 {lo}~{hi}")
if len(desc) > 300: fail.append("설명 300자 넘음")
lines = body.count("\n")
lo, hi = est(body)
print(f"SKILL.md 본문 {lines}줄 {len(body)}자 토큰 {lo}~{hi}")
if lines > 120: fail.append("SKILL.md 120줄 넘음")
if hi > 2500: fail.append("SKILL.md 2.5k 토큰 넘음")
for p in sorted(glob.glob(os.path.join(root, "kinds", "*", "reference.md"))):
    t = open(p, encoding="utf-8").read(); lo, hi = est(t)
    print(f"{os.path.relpath(p, root)} {t.count(chr(10))}줄 토큰 {lo}~{hi}")
    if hi > 2500: fail.append(f"{os.path.relpath(p, root)} 2.5k 토큰 넘음")
for x in fail: print("실패:", x)
sys.exit(1 if fail else 0)
PY
# 공개 파일에 회사·개인 단어가 없는지(단어 목록은 local/private-words.txt, 한 줄에 하나의 정규식)
WORDS="$HERE/local/private-words.txt"
if [ ! -f "$WORDS" ]; then echo "단어 검사 건너뜀: local/private-words.txt 없음"; exit 0; fi
HITS=$(cd "$HERE" && find . -type f -not -path './local/*' -not -path './node_modules/*' -not -path './selftest/out/*' -not -path './.browsers/*' -print0 \
  | xargs -0 grep -riEl -f "$WORDS" || true)
if [ -n "$HITS" ]; then echo "공개 파일에 비공개 단어:"; echo "$HITS"; exit 1; fi
echo "공개 파일 단어 검사 0건"
