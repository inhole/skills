#!/usr/bin/env python3
"""data.json → 검증 → 한 파일 HTML → 검사. 표준 라이브러리만.

  python3 render.py report  <data.json> [-o <out.html>]
  python3 render.py compare <data.json> [-o <out.html>] [--from-compare <결과>] [--canvas-out <폴더>] [--canvas-url U] [--doc-url U]
  python3 render.py compare --screens <screens.json>     (screens.json 검증만)
  python3 render.py --check <out.html>                   (이미 만든 파일 검사)
  python3 render.py --selftest
-o를 빼면 ./<kind>-<slug>-<YYYYMMDD-HHmm>/index.html. 종료 코드: 0 통과, 1 검사 실패, 2 데이터 오류(렌더하지 않음).
"""
import argparse, base64, datetime, html, json, mimetypes, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from core.check import check, contract  # noqa: E402
from core.validate import validate  # noqa: E402

KINDS = ("report", "compare")
e = lambda s: html.escape(str(s if s is not None else ""), quote=True)


def inline(s):
    """글 칸: 이스케이프 뒤 `코드`·**굵게**만 살린다."""
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", e(s))
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)


def load_schema(kind, name="schema.json"):
    with open(os.path.join(HERE, "kinds", kind, name), encoding="utf-8") as f:
        return json.load(f)


def validate_file(path, schema):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as x:
        return None, [f"{path}: 읽을 수 없음 ({x})"]
    return data, validate(data, schema)


# ---------- report ----------

def image_uri(src, base):
    path = src if os.path.isabs(src) else os.path.join(base, src)
    if not os.path.isfile(path):
        raise SystemExit(f"이미지 없음: {path}")
    mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
    if not mime.startswith("image/"):
        raise SystemExit(f"이미지가 아님: {path}")
    with open(path, "rb") as f:
        return f"data:{mime};base64," + base64.b64encode(f.read()).decode()


def png_size(src, base):
    with open(src if os.path.isabs(src) else os.path.join(base, src), "rb") as f:
        head = f.read(24)
    if head[12:16] != b"IHDR":
        raise SystemExit(f"marks는 PNG 이미지만: {src}")
    return int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")


def block(b, base):
    t = b["type"]
    if t == "text":
        return "".join(f"<p>{inline(p)}</p>" for p in re.split(r"\n\s*\n", b["text"]) if p.strip())
    if t == "table":
        head = "".join(f"<th>{inline(c)}</th>" for c in b["columns"])
        rows = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in b["rows"])
        cap = f'<figcaption>{inline(b["caption"])}</figcaption>' if b.get("caption") else ""
        return f'<figure><div class="tbl"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div>{cap}</figure>'
    if t == "list":
        tag = "ol" if b.get("ordered") else "ul"
        items = "".join(f"<li>{inline(i if isinstance(i, str) else i['title'])}</li>" for i in b["items"])
        return f'<{tag} class="list">{items}</{tag}>'
    if t == "callout":
        title = f'<b>{inline(b["title"])}</b>' if b.get("title") else ""
        return f'<div class="callout {e(b.get("tone", "info"))}">{title}{inline(b["text"])}</div>'
    if t == "image":
        cap = f'<figcaption>{inline(b["caption"])}</figcaption>' if b.get("caption") else ""
        img = f'<img src="{image_uri(b["src"], base)}" alt="{e(b["alt"])}">'
        if b.get("marks"):  # 지적 위치 상자(이미지 픽셀 좌표) → 크기에 따라 같이 줄도록 %로 둔다
            w, h = png_size(b["src"], base)
            pct = lambda v, d: f"{v / d * 100:.3f}%"
            img = '<div class="pins">' + img + "".join(
                f'<span class="pin {e(m.get("tone", "danger"))}" style="left:{pct(m["x"], w)};top:{pct(m["y"], h)};width:{pct(m["w"], w)};height:{pct(m["h"], h)}">'
                f'<b>{e(m["label"])}</b></span>' for m in b["marks"]) + "</div>"
        return f'<figure>{img}{cap}</figure>'
    if t == "steps":
        items = "".join(
            f'<li><span class="t">{inline(i if isinstance(i, str) else i["title"])}</span>'
            + (f'<span class="d">{inline(i["text"])}</span>' if isinstance(i, dict) and i.get("text") else "") + "</li>"
            for i in b["items"])
        return f'<ol class="steps">{items}</ol>'
    raise ValueError(t)


def render_report(data, base):
    parts = [f'<section><h1>{e(data["title"])}</h1>']
    if data.get("meta"):
        parts.append('<div class="meta">' + "".join(f'<span><b>{e(m["label"])}</b> {inline(m["value"])}</span>' for m in data["meta"]) + "</div>")
    parts.append("</section>")
    if data.get("summary"):
        parts.append('<section><h2>요약</h2><div class="card"><ul class="summary">'
                     + "".join(f"<li>{inline(s)}</li>" for s in data["summary"]) + "</ul></div></section>")
    if data.get("decisions"):
        rows = []
        for d in data["decisions"]:
            opts = "".join(f'<li>{inline(o)}{" <span class=rec>(추천)</span>" if o == d.get("recommend") else ""}</li>' for o in d["options"])
            rows.append(f'<div class="decision"><b>{e(d["id"])}. {inline(d["question"])}</b><ul>{opts}</ul></div>')
        parts.append("<section><h2>결정 필요</h2>" + "".join(rows) + "</section>")
    for i, s in enumerate(data["sections"]):
        sid = e(s.get("id") or f"s{i + 1}")
        blocks = "".join(f'<div class="block">{block(b, base)}</div>' for b in s["blocks"])
        parts.append(f'<section id="{sid}"><h2>{e(s["title"])}</h2><div class="card">{blocks}</div></section>')
    with open(os.path.join(HERE, "core", "shell.html"), encoding="utf-8") as f:
        out = f.read()
    for k, v in {"LANG": e(data.get("lang", "ko")), "TITLE": e(data["title"]), "FOOTER": e(data.get("footer", "")),
                 "BODY": "\n".join(parts)}.items():
        out = out.replace("{{" + k + "}}", v)
    return out


# ---------- 공통 ----------

def default_out(kind, data):
    slug = re.sub(r"[^\w-]+", "-", str(data.get("slug") or data.get("title") or kind)).strip("-")[:40] or kind
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
    return os.path.join(os.getcwd(), f"{kind}-{slug}-{stamp}", "index.html")


def check_file(path, quiet=False):
    """경로·크기·오류만 짧게 출력. 0 통과, 1 실패."""
    with open(path, encoding="utf-8") as f:
        text = f.read()
    size = os.path.getsize(path)
    errors, warnings = check(text, size)
    errors += contract(text)
    for w in warnings:
        print("경고:", w)
    for x in errors:
        print("오류:", x)
    if not quiet or errors:
        print(f"{os.path.abspath(path)} {size / 1024:.0f}KB {'실패' if errors else '통과'}")
    return 1 if errors else 0


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kind", nargs="?", choices=KINDS)
    ap.add_argument("data", nargs="?")
    ap.add_argument("-o", "--out")
    ap.add_argument("--screens", help="compare: screens.json 검증만")
    ap.add_argument("--check")
    ap.add_argument("--selftest", action="store_true")
    a, rest = ap.parse_known_args(argv)
    if a.selftest:
        return selftest()
    if a.check:
        return check_file(a.check)
    if a.kind == "compare" and a.screens:
        _, errs = validate_file(a.screens, load_schema("compare", "screens.schema.json"))
        for x in errs:
            print("데이터 오류:", x)
        print(f"{a.screens} {'실패' if errs else '통과'}")
        return 2 if errs else 0
    if not (a.kind and a.data):
        ap.error("kind와 data.json이 필요해요")
    if rest and a.kind != "compare":
        ap.error(f"모르는 옵션: {rest}")
    data, errs = validate_file(a.data, load_schema(a.kind))
    if errs:
        for x in errs:
            print("데이터 오류:", x)
        print(f"렌더하지 않음: {a.data} 오류 {len(errs)}개")
        return 2
    canvas_only = a.kind == "compare" and "--canvas-out" in rest
    out = a.out or (None if canvas_only else default_out(a.kind, data))
    if a.kind == "compare":  # 기존 build.py CLI 그대로
        cmd = [sys.executable, os.path.join(HERE, "kinds", "compare", "build.py"), a.data] + (["-o", out] if out else []) + rest
        rc = subprocess.run(cmd).returncode
        return rc or (check_file(out, quiet=True) if out else 0)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    text = render_report(data, os.path.dirname(os.path.abspath(a.data)))
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    return check_file(out)


# ---------- 자체 시험 ----------

PNG_1PX = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


def selftest():
    from core import validate as v
    v.selftest()
    run = lambda *args: subprocess.run([sys.executable, __file__, *args], capture_output=True, text=True)
    with tempfile.TemporaryDirectory() as tmp:
        j = lambda name, obj: (open(os.path.join(tmp, name), "w", encoding="utf-8").write(json.dumps(obj, ensure_ascii=False)), os.path.join(tmp, name))[1]
        # 예시 보고서: 렌더 → 검사 통과, 블록 6종
        with open(os.path.join(HERE, "kinds", "report", "example.json"), encoding="utf-8") as f:
            ex = json.load(f)
        with open(os.path.join(tmp, "p.png"), "wb") as f:
            f.write(PNG_1PX)
        ex["sections"][-1]["blocks"].append({"type": "image", "src": "p.png", "alt": "점 하나", "caption": "이미지 블록"})
        ex["sections"][-1]["blocks"].append({"type": "image", "src": "p.png", "alt": "번호 표시", "marks": [{"x": 0, "y": 0, "w": 1, "h": 1, "label": "F1"}]})
        ex["title"] = "시험 <b>&"
        out = os.path.join(tmp, "r.html")
        r = run("report", j("ex.json", ex), "-o", out)
        assert r.returncode == 0, r.stdout + r.stderr
        doc = open(out, encoding="utf-8").read()
        assert "<title>시험 &lt;b&gt;&amp;</title>" in doc and "{{" not in doc
        assert 'class="pin danger" style="left:0.000%;top:0.000%;width:100.000%;height:100.000%"><b>F1</b>' in doc
        for cls in ('class="tbl"', 'class="list"', 'class="callout', 'class="steps"', "data:image/png;base64,", "<code>"):
            assert cls in doc, cls
        assert not contract(doc) and not check(doc, len(doc))[0]
        # 데이터 오류 3가지: 렌더하지 않고 종료 2, 칸 경로를 출력
        bad = [("report", {"title": "t", "sections": [{"blocks": [{"type": "text", "text": "x"}]}]}, "sections[0].title: 필수"),
               ("compare", {"title": "t", "items": [{"id": "a", "title": "x"}, {"id": "a", "title": "y"}]}, "items[1].id: 중복"),
               ("compare", {"title": "t", "items": [{"id": "a", "title": "x", "severity": "아주 높음"}]}, "items[0].severity:")]
        for n, (kind, data, msg) in enumerate(bad):
            o = os.path.join(tmp, f"bad{n}.html")
            r = run(kind, j(f"bad{n}.json", data), "-o", o)
            assert r.returncode == 2 and msg in r.stdout and not os.path.exists(o), (kind, r.returncode, r.stdout)
        # compare도 같은 계약(가드된 다크 모드·토큰·title)을 지킨다
        o = os.path.join(tmp, "c.html")
        r = run("compare", j("c.json", {"title": "c", "items": [{"id": "1", "title": "a", "tobe": {"html": "<b class=\"mk\">n</b>"}}]}), "-o", o)
        assert r.returncode == 0, r.stdout + r.stderr
        assert run("--check", o).returncode == 0
        # 검사는 계약 위반을 잡는다
        assert contract("<title>x</title><style>:root{--a:#000}@media (prefers-color-scheme: dark){:root{--a:#fff}}</style>")
        r = run("compare", j("old.json", {"title": "t", "old_key": "X-1", "items": []}), "-o", os.path.join(tmp, "old.html"))
        assert r.returncode == 2 and "old_key: 모르는 칸" in r.stdout, r.stdout  # 옛·틀린 칸 이름을 조용히 무시하지 않는다
        r = run("compare", "--screens", j("s.json", {"screens": [{"id": "a"}, {"id": "a"}]}))
        assert r.returncode == 2 and "screens[1].id: 중복" in r.stdout, r.stdout
    print("selftest 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
