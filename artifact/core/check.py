"""생성 HTML 검사(모든 kind 공통). 표준 라이브러리만.

check(text, size): 외부 리소스·<script src>·8MB 오류, 전화·이메일 경고. compare build.py가 그대로 쓴다.
contract(text): 아티팩트 틀 계약(<title>, claude:search 메타, :root 토큰, 가드된 다크 모드와 [data-theme="dark"]). render.py --check가 더한다.
"""
import os, re

MAX_BYTES = 8 * 1024 * 1024
LINK_OK = re.compile(r"^https://claude\.ai/")  # 문서↔캔버스 링크만 허용


def check(text, size):
    """(errors, warnings). 오류면 실패, 경고는 보고만."""
    errors, warnings = [], []
    body = re.sub(r"data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+", "data:…", text)
    for m in re.finditer(r'(src|href)\s*=\s*["\']?\s*((?:https?:)?//[^"\'\s>]+)', body, re.I):
        if m.group(1).lower() == "href" and LINK_OK.match(m.group(2)):
            continue
        errors.append(f"외부 리소스: {m.group(0)[:80]}")
    for m in re.finditer(r'url\(\s*["\']?(https?:)?//[^)]+\)', body, re.I):
        errors.append(f"외부 리소스: {m.group(0)[:80]}")
    for m in re.finditer(r"<script[^>]*\bsrc\s*=", body, re.I):
        errors.append(f"<script src>: {m.group(0)}")
    if size > MAX_BYTES:
        errors.append(f"크기 {size / 1048576:.1f}MB > 8MB")
    for m in re.finditer(r"010-(\d{4})-(\d{4})", body):
        if "0000" not in m.groups():
            warnings.append(f"전화번호처럼 보임: {m.group(0)} (예시 값 010-0000-0000 권장)")
    for m in re.finditer(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", body):
        if not re.search(r"@example\.(com|org|net)$", m.group(0)):
            warnings.append(f"이메일처럼 보임: {m.group(0)} (예시 값 user@example.com 권장)")
    return errors, warnings


def report(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    errors, warnings = check(text, os.path.getsize(path))
    for w in warnings:
        print("경고:", w)
    for x in errors:
        print("오류:", x)
    print(f"{path} {os.path.getsize(path) / 1024:.0f}KB {'실패' if errors else '통과'}")
    return 1 if errors else 0


def search_text(parts, limit=600):
    """claude:search 메타 내용(게시 서버가 새 페이지에 요구, #150): 글 조각을 문장으로 이어 600자 미만, 넘으면 문장 단위로 자른다."""
    out = ""
    for x in parts:
        x = re.sub(r"`|\*\*", "", str(x or "")).strip()
        if not x:
            continue
        x = x if x[-1] in ".!?。" else x + "."
        if len(out) + len(x) + 1 >= limit:
            break
        out = f"{out} {x}".strip()
    return out or "보고서."


def contract(text):
    """틀 계약 오류 목록."""
    errors = []
    if not re.search(r"<title>[^<]+</title>", text):
        errors.append("<title> 없음")
    if not re.search(r'<title>[^<]*</title>\s*<meta name="claude:search" content="[^"]+">', text):
        errors.append("<title> 바로 뒤 claude:search 메타 없음")
    if not re.search(r":root\s*\{[^}]*--[\w-]+\s*:", text):
        errors.append(":root 색 토큰 없음")
    if not re.search(r"prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme=\"light\"\]\)", text):
        errors.append('다크 모드 가드 없음(@media dark 안의 :root:not([data-theme="light"]))')
    if ':root[data-theme="dark"]' not in text:
        errors.append(':root[data-theme="dark"] 없음')
    return errors
