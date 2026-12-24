"""Design 캔버스 공통(compare·canvas kind가 함께 쓴다). 표준 라이브러리만, 이미지 줄이기는 macOS sips.

판(.dc.html) 틀 dc_page, 글자 이스케이프 c, 이미지 자리표시 placeholder, 판 검사 check_canvas,
이미지 축소·복사 Images, 폴더 준비 prepare, canvas.json·판·manifest 쓰기 write_canvas.
Design 타입 판 형식이 바뀌면 이 파일 한 곳만 고친다.
"""
import base64, datetime, hashlib, html, json, os, re, shutil, subprocess, sys, tempfile

from core.check import LINK_OK

e = lambda s: html.escape(str(s or ""), quote=True)


def c(s):
    """캔버스 글자: html 이스케이프 + 중괄호(hole 문법) 막기."""
    return e(s).replace("{", "&#123;").replace("}", "&#125;")


def resize(path, out):
    """sips로 가로 1200 이하·JPEG q70. (out, 너비, 높이)"""
    size = lambda p: [int(x) for x in re.findall(r"pixel(?:Width|Height): (\d+)", subprocess.run(
        ["sips", "-g", "pixelWidth", "-g", "pixelHeight", p], capture_output=True, text=True, check=True).stdout)]
    cmd = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "70"]
    if size(path)[0] > 1200:
        cmd += ["--resampleWidth", "1200"]
    subprocess.run(cmd + [path, "--out", out], capture_output=True, check=True)
    w, h = size(out)
    return out, w, h


def blank_edges(path, width=240, tol=12, show=1):
    """캡처 아래·오른쪽 끝에서 오른쪽 아래 픽셀과 같은 색(±tol)인 줄·열 비율 (아래, 오른쪽). 1.0이면 전부 한 색. show는 위에서부터 볼 높이 비율.
    sips로 줄인 BMP를 읽는다. sips가 없거나 못 읽는 형식이면 None."""
    with tempfile.TemporaryDirectory() as tmp:
        bmp = os.path.join(tmp, "s.bmp")
        try:
            r = subprocess.run(["sips", "-s", "format", "bmp", "--resampleWidth", str(width), path, "--out", bmp], capture_output=True)
        except OSError:
            return None
        if r.returncode or not os.path.isfile(bmp):
            return None
        with open(bmp, "rb") as f:
            b = f.read()
    le = lambda i, n, s=False: int.from_bytes(b[i:i + n], "little", signed=s)
    off, w, h, step = le(10, 4), le(18, 4, True), le(22, 4, True), le(28, 2) // 8
    if step < 3 or w <= 0 or h == 0:
        return None
    stride = (w * step + 3) // 4 * 4
    rows = [b[off + y * stride: off + y * stride + w * step] for y in range(abs(h))]
    if h > 0:  # BMP는 보통 아래 줄부터
        rows.reverse()
    rows = rows[:max(1, round(len(rows) * show))]
    h = len(rows)
    px = lambda x, y: rows[y][x * step: x * step + 3]
    bg = px(w - 1, h - 1)
    near = lambda p: max(abs(p[i] - bg[i]) for i in range(3)) <= tol
    bottom = next((k for k in range(h) if not all(near(px(x, h - 1 - k)) for x in range(w))), h)
    right = next((k for k in range(w) if not all(near(px(w - 1 - k, y)) for y in range(h))), w)
    return bottom / h, right / w


def warn_blank(path, limit=0.25, show=1):
    """빈 캡처·화면 밖 캡처 의심이면 경고 한 줄(렌더는 계속). ego clip이 창 밖 영역을 흰색으로 찍는 경우를 잡는다."""
    r = blank_edges(path, show=show)
    if not r:
        return
    bottom, right = r
    if bottom >= 1:
        print(f"경고: 빈 캡처 의심 {path}: 전부 한 색")
    elif bottom > limit or right > limit:
        where = " · ".join(f"{k} {v:.0%}" for k, v in (("아래", bottom), ("오른쪽", right)) if v > limit)
        print(f"경고: 잘린 캡처 의심 {path}: {where}가 한 색(화면 밖을 찍었거나 빈 여백). 요소를 화면 안으로 스크롤하거나 창을 키워 다시 찍으세요")


class Images:
    """원본 경로 → 줄인 jpg. 같은 원본은 한 번만 줄인다.
    파일 이름에 원본 내용 해시를 붙인다: 같은 이름으로 다시 찍으면 이름이 바뀌어 uploads.json에 없는 새 그림이 된다(#161)."""

    def __init__(self, base, folder):
        self.base, self.folder, self.done, self.old, self.checked = base, folder, {}, [], set()

    def check_blank(self, src, show):
        """판에 보이는 위쪽(show 비율)만 빈 캡처 검사, 같은 그림·비율은 한 번(#177).
        손으로 찍은 캡처(canvas kind)만 부른다. compare 자동 캡처는 요소를 스크롤해 찍고 짧은 화면의 여백이 오탐이라 뺀다"""
        if (src, show) not in self.checked:
            self.checked.add((src, show))
            warn_blank(os.path.join(self.base, src), show=show)

    def get(self, src):
        if src not in self.done:
            path = src if os.path.isabs(src) else os.path.join(self.base, src)
            if not os.path.isfile(path):
                sys.exit(f"이미지 없음: {path}")
            with open(path, "rb") as f:
                digest = hashlib.sha256(f.read()).hexdigest()[:8]
            stem = re.sub(r"[^A-Za-z0-9_.-]", "-", os.path.splitext(os.path.basename(src))[0]) + "-" + digest
            name, n = stem + ".jpg", 2
            while name in {v[0] for v in self.done.values()}:
                name, n = f"{stem}-{n}.jpg", n + 1
            out, w, h = resize(path, os.path.join(self.folder, name))
            self.done[src] = (name, out, w, h)
        return self.done[src]

    def data_uri(self, src):
        with open(self.get(src)[1], "rb") as f:
            return "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()


# 목업 조각용 클래스(compare 문서 페이지와 같은 이름). 캔버스는 라이트 고정.
DC_STYLE = (
    "body{margin:0}a{color:#2563eb}a:hover{color:#1d4ed8}"
    ":root{--card:#fff;--line:#e3e5e8;--text:#1f2329;--sub:#6b7280;--blue:#2563eb;--yellow:#d4a106;--red:#e5484d}"
    ".mk{background:#fff;border:1px solid #e3e5e8;border-radius:8px;padding:14px;color:#1f2329}"
    ".mk-new{outline:2px dashed #2563eb;outline-offset:2px;border-radius:4px}"
    ".mk-tbd{outline:2px dashed #d4a106;outline-offset:2px;border-radius:4px}"
    ".mk-del{text-decoration:line-through;color:#e5484d}"
    ".mk-sub{color:#6b7280;font-size:12px}.mk-big{font-size:24px;font-weight:800}"
    ".mk-btn{display:block;text-align:center;background:#1f2329;color:#fff;border-radius:6px;padding:10px;font-weight:600;margin-top:10px}"
)
FONT = "font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', sans-serif"


def dc_page(title, w, h, body):
    props = json.dumps({"$preview": {"width": w, "height": h}})
    return (
        '<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n'
        f"<title>{c(title)}</title>\n<script src=\"./support.js\"></script>\n</head>\n<body>\n<x-dc>\n"
        f"<helmet>\n<style>\n{DC_STYLE}\n</style>\n</helmet>\n"
        f'<div style="width: {w}px; height: {h}px; box-sizing: border-box; overflow: hidden; background: #f4f5f7; color: #1f2329; {FONT}; font-size: 14px; line-height: 1.55">\n'
        f"{body}\n</div>\n</x-dc>\n"
        f"<script type=\"text/x-dc\" data-dc-script data-props='{props}'>\n"
        "class Component extends DCLogic {\nrenderVals() {\nreturn {};\n}\n}\n</script>\n</body>\n</html>\n")


def placeholder(name):
    return f"__ASSET__{name}__"


def prepare(folder, base):
    """project/·assets/를 비우고 만든다 → Images. 지우기 전 판 목록은 imgs.old(다시 렌더 때 게시본에서 지울 판 안내용)."""
    proj, assets = os.path.join(folder, "project"), os.path.join(folder, "assets")
    try:
        with open(os.path.join(proj, "canvas.json"), encoding="utf-8") as f:
            old = json.load(f).get("order", [])
    except (OSError, ValueError):
        old = []
    for d in (proj, assets):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
    imgs = Images(base, assets)
    imgs.old = old
    return imgs


def write_canvas(folder, title, boards, files, imgs, notes=None):
    """project/canvas.json(v3) + 판 파일 + manifest.json(파일이름 → 로컬 경로)."""
    proj = os.path.join(folder, "project")
    canvas = {"v": 3,
              "createdOnFiles": {"v": 1, "at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
              "title": title, "launch": {"view": "canvas"}, "pages": [],
              "boards": boards, "order": list(boards), "notes": notes or {}, "designSystems": []}
    with open(os.path.join(proj, "canvas.json"), "w", encoding="utf-8") as f:
        json.dump(canvas, f, ensure_ascii=False, indent=2)
    for path, text in files.items():
        with open(os.path.join(proj, path), "w", encoding="utf-8") as f:
            f.write(text)
    stale = [p for p in imgs.old if p not in files]
    if stale:  # 게시본은 files에서 빠진 파일을 그대로 두므로 따로 지워야 옛 판이 남지 않는다
        print("지울 것(MCP는 remove 목록, claude.ai 도구는 files에 null): " + " ".join(f"project/{p}" for p in stale))
    manifest = {v[0]: os.path.abspath(v[1]) for v in imgs.done.values()}
    with open(os.path.join(folder, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    return canvas


def check_canvas(text, size=None):
    """캔버스 판 하나의 오류 목록. 자리표시는 bind 전이라 허용. size=(w, h)면 루트·$preview 크기도 본다."""
    errors = []
    if '<script src="./support.js"></script>' not in text:
        errors.append("support.js head 줄 없음")
    scripts = re.findall(r"<script\b[^>]*>", text, re.I)
    if [s for s in scripts if s != '<script src="./support.js">' and "data-dc-script" not in s]:
        errors.append(f"허용 밖 script: {scripts}")
    if re.search(r"<(iframe|object|embed)\b", text, re.I):
        errors.append("iframe/object/embed")
    if re.search(r"data:[\w/+.-]+;base64", text):
        errors.append("data: URI")
    for m in re.finditer(r'(src|href)\s*=\s*"([^"]*)"', text):
        attr, v = m.groups()
        if v == "./support.js" or v.startswith("__ASSET__") or v.startswith("/_blob/"):
            continue
        if attr == "href" and LINK_OK.match(v):
            continue
        if re.match(r"(https?:)?//", v):
            errors.append(f"외부 URL: {v[:80]}")
    if re.search(r"\b\w+(-\w+)*=[^\"'\s>]", re.sub(r"<script.*?</script>", "", text, flags=re.S)):
        errors.append("따옴표 없는 속성")
    if size:
        w, h = size
        if text.count("<x-dc>") != 1 or text.count("<helmet>") != 1:
            errors.append("x-dc·helmet 하나씩이어야 함")
        if f'<div style="width: {w}px; height: {h}px;' not in text:
            errors.append(f"루트 크기 {w}x{h} 아님")
        if text.count("data-dc-script") != 1 or json.dumps({"$preview": {"width": w, "height": h}}) not in text:
            errors.append(f"$preview 크기 {w}x{h} 아님")
    return errors
