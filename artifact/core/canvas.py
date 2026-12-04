"""Design 캔버스 공통(compare·canvas kind가 함께 쓴다). 표준 라이브러리만, 이미지 줄이기는 macOS sips.

판(.dc.html) 틀 dc_page, 글자 이스케이프 c, 이미지 자리표시 placeholder, 판 검사 check_canvas,
이미지 축소·복사 Images, 폴더 준비 prepare, canvas.json·판·manifest 쓰기 write_canvas.
Design 타입 판 형식이 바뀌면 이 파일 한 곳만 고친다.
"""
import base64, datetime, html, json, os, re, shutil, subprocess, sys

from core.check import LINK_OK

e = lambda s: html.escape(str(s or ""), quote=True)


def c(s):
    """캔버스 글자: html 이스케이프 + 중괄호(hole 문법) 막기."""
    return e(s).replace("{", "&#123;").replace("}", "&#125;")


def resize(path, base, out):
    """sips로 가로 1200 이하·JPEG q70. (out, 너비, 높이)"""
    path = path if os.path.isabs(path) else os.path.join(base, path)
    if not os.path.isfile(path):
        sys.exit(f"이미지 없음: {path}")
    size = lambda p: [int(x) for x in re.findall(r"pixel(?:Width|Height): (\d+)", subprocess.run(
        ["sips", "-g", "pixelWidth", "-g", "pixelHeight", p], capture_output=True, text=True, check=True).stdout)]
    cmd = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "70"]
    if size(path)[0] > 1200:
        cmd += ["--resampleWidth", "1200"]
    subprocess.run(cmd + [path, "--out", out], capture_output=True, check=True)
    w, h = size(out)
    return out, w, h


class Images:
    """원본 경로 → 줄인 jpg. 같은 원본은 한 번만 줄인다."""

    def __init__(self, base, folder):
        self.base, self.folder, self.done = base, folder, {}

    def get(self, src):
        if src not in self.done:
            stem = re.sub(r"[^A-Za-z0-9_.-]", "-", os.path.splitext(os.path.basename(src))[0])
            name, n = stem + ".jpg", 2
            while name in {v[0] for v in self.done.values()}:
                name, n = f"{stem}-{n}.jpg", n + 1
            out, w, h = resize(src, self.base, os.path.join(self.folder, name))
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
    """project/·assets/를 비우고 만든다 → Images."""
    proj, assets = os.path.join(folder, "project"), os.path.join(folder, "assets")
    for d in (proj, assets):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
    return Images(base, assets)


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
