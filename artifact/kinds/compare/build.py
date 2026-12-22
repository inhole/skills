#!/usr/bin/env python3
"""비교 시안: data.json + 캡처 → 한 파일 HTML 문서 페이지 (+ Design 캔버스 파일).

사용: python3 build.py <data.json> -o <out.html> [--canvas-url URL]
                       [--canvas-out <폴더>] [--doc-url URL]
      python3 build.py --check <out.html>   (문서 페이지 검사만)
      python3 build.py --selftest
표준 라이브러리만 쓴다. 이미지 줄이기는 macOS sips.
"""
import argparse, html, json, os, re, sys, tempfile
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", ".."))
from core.check import LINK_OK, MAX_BYTES, check, report, search_text  # 문서 검사는 공통(core/check.py)
from core.canvas import Images, c, check_canvas, dc_page, placeholder, prepare, write_canvas  # 캔버스 판은 공통(core/canvas.py)
from core.content import content_warnings  # 내용 경고는 report와 공통
SHELL = os.path.join(HERE, "..", "..", "core", "shell.html")  # report와 같은 틀·색
SEVERITY_CLASS = {"높음": "high", "중간": "mid", "변경": "change", "새 기능": "change"}
MAIN = (880, 560)
ITEM = (1600, 640)

e = lambda s: html.escape(str(s or ""), quote=True)


def highlights(block):
    hls = block.get("highlight") or []
    return [hls] if isinstance(hls, dict) else hls


VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
COLOR = re.compile(r"#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(|(?<![\w-])color\s*:")


class Tags(HTMLParser):
    """목업 조각: 안 닫힌·짝 안 맞는 태그, 인라인 style 안의 색."""

    def __init__(self):
        super().__init__()
        self.stack, self.bad = [], []

    def handle_starttag(self, tag, attrs):
        if tag not in VOID:
            self.stack.append(tag)
        if COLOR.search(dict(attrs).get("style") or ""):
            self.bad.append(f"<{tag}> 인라인 style에 색 → 색은 클래스(mk-*)로만")

    def handle_endtag(self, tag):
        if tag not in self.stack:
            self.bad.append(f"짝 없는 </{tag}>")
            return
        while (x := self.stack.pop()) != tag:
            self.bad.append(f"안 닫힌 <{x}>")


def fragment_warnings(data):
    """items[].asis·tobe.html 조각마다 경고 줄(렌더는 계속)."""
    out = []
    for i, it in enumerate(data.get("items", [])):
        for side in ("asis", "tobe"):
            frag = (it.get(side) or {}).get("html")
            if frag:
                t = Tags()
                t.feed(frag)
                t.close()
                out += [f"목업 items[{i}].{side}.html: {x}" for x in t.bad + [f"안 닫힌 <{x}>" for x in t.stack]]
    return out


# ---------- 자동 캡처 비교 합치기 ----------

def merge_compare(data, out):
    """compare.json의 바뀜·새로·없어짐 화면을 items로. 글(제목·이유·수용 기준)은 data.json의 같은 id 항목이 이긴다."""
    out = os.path.abspath(out)
    with open(os.path.join(out, "compare.json"), encoding="utf-8") as f:
        cmp = json.load(f)
    shot_of = lambda side, i, **kw: {"image": os.path.join(out, side, f"{i}.png"), **kw}
    auto = {}
    for c_ in cmp["changed"]:
        hl = {"highlight": c_["bbox"]} if c_.get("bbox") else {}
        auto[c_["id"]] = {"severity": "변경",
                          "asis": shot_of("before", c_["id"], caption="main", **hl),
                          "tobe": shot_of("after", c_["id"], caption=f"PR 브랜치 · 바뀐 픽셀 {c_.get('diffRate', 0)}%", **hl)}
    for i in cmp["new"]:
        auto[i] = {"severity": "새 기능", "asis": {"caption": "main에 없는 화면"}, "tobe": shot_of("after", i, caption="PR 브랜치")}
    for i in cmp["deleted"]:
        auto[i] = {"severity": "변경", "asis": shot_of("before", i, caption="main"), "tobe": {"caption": "PR 브랜치에서 없어진 화면"}}
    passed = set(cmp["passed"])
    items, seen = [], set()
    for it in data.get("items", []):
        i = str(it.get("id"))
        if i in auto:
            items.append({**auto[i], **{k: v for k, v in it.items() if v not in (None, {}, [])}})
            seen.add(i)
        elif i in passed:
            print(f"알림: {i} 화면은 바뀌지 않아 항목에서 뺐어요", file=sys.stderr)
        else:
            items.append(it)  # 캡처와 무관한 수동 항목
    for i, a in auto.items():
        if i not in seen:
            items.append({"id": i, "title": "(제목 없음)", "why": "(설명 없음: data.json items에 같은 id로 적으세요)", **a})
    diffs = [(c_["id"], os.path.join(out, "diff", f"{c_['id']}.png")) for c_ in cmp["changed"]]
    return {**data, "items": items,
            "_compare": {"counts": {k: len(cmp[k]) for k in ("changed", "new", "deleted", "passed")},
                         "diffs": [d for d in diffs if os.path.isfile(d[1])],
                         "report": os.path.isfile(os.path.join(out, "report", "index.html"))}}


def appendix(data, imgs):
    """「겹쳐 보기 리포트」 부록: 개수, reg-cli 리포트 링크, 바뀐 화면의 diff 이미지. 결과 폴더에 report/index.html이 있을 때만(compare.mjs --report)."""
    cmp = data.get("_compare")
    if not cmp or not cmp.get("report"):
        return ""
    n = cmp["counts"]
    diffs = "".join(
        f'<div><div class="col-label">{e(i)}</div><div class="shot"><img src="{imgs.data_uri(p)}" alt="{e(i)} diff"></div></div>'
        for i, p in cmp["diffs"])
    link = '<a href="report/index.html">reg-cli 리포트 열기</a> (문서와 함께 게시한 경우, 빨간 부분이 달라진 픽셀)'
    return ('<section class="sec"><h2>겹쳐 보기 리포트</h2>'
            f'<p>바뀜 {n["changed"]} · 새로 {n["new"]} · 없어짐 {n["deleted"]} · 같음 {n["passed"]}. {link}</p>'
            f'<div class="cols">{diffs}</div></section>')


# ---------- 문서 페이지 ----------

def shot(block, imgs):
    """asis/tobe 블록 하나: image(+highlight) | html | none."""
    cap = f'<div class="cap">{e(block.get("caption"))}</div>' if block.get("caption") else ""
    if block.get("html"):
        return f'<div class="mk-wrap">{block["html"]}</div>{cap}'
    if block.get("image"):
        boxes = "".join(
            f'<i class="hl" style="left:{h["x"]}%;top:{h["y"]}%;width:{h["w"]}%;height:{h["h"]}%"></i>'
            for h in highlights(block))
        return f'<div class="shot"><img src="{imgs.data_uri(block["image"])}" alt="{e(block.get("caption"))}">{boxes}</div>{cap}'
    return f'<div class="none">캡처 없음</div>{cap}'


def render(data, imgs, canvas_url=None):
    """report와 같은 틀(core/shell.html): 머리(제목·요점) → 정해 주실 것 → 바뀌는 곳(탭) → 범례 → 부록 → 접힌 참고."""
    s = data.get("summary", {})
    points = [f"<li><b>{k}</b> {e(s[f])}</li>" for k, f in (("범위", "scope"), ("PR", "prs"), ("일정", "schedule")) if s.get(f)]
    points += [f"<li><b>주의</b> {e(n)}</li>" for n in s.get("notes", [])]
    toplink = f'<a class="toplink" href="{e(canvas_url)}">캔버스로 보기 →</a>' if canvas_url else ""
    parts = [f'{toplink}<header class="hero"><h1>{e(data.get("title"))}</h1>'
             + (f'<ul class="points">{"".join(points)}</ul>' if points else "") + "</header>"]

    if data.get("decisions"):  # report의 결정 카드와 같은 모양
        rows = []
        for d in data["decisions"]:
            opts = "".join(f'<li class="rec"><span class="badge">추천</span>{e(o)}</li>' if o == d.get("recommend") else f"<li>{e(o)}</li>"
                           for o in d.get("options", []))
            rows.append(f'<article class="decision" id="{e(d.get("id"))}"><div class="q">{e(d.get("question"))}</div><ul class="opts">{opts}</ul></article>')
        parts.append('<section class="decide" id="to-decide"><h2>정해 주실 것</h2>' + "".join(rows) + "</section>")

    tabs, panels = [], []
    for i, it in enumerate(data.get("items", [])):
        pid = f"p{i}"
        tabs.append(f'<button type="button" role="tab" id="t{i}" aria-controls="{pid}" aria-selected="{str(i == 0).lower()}" tabindex="{0 if i == 0 else -1}">'
                    f'{e(it.get("id"))} {e(it.get("title"))}</button>')
        sev = it.get("severity", "")
        acc = "".join(f"<li>{e(a)}</li>" for a in it.get("acceptance", []))
        panels.append(
            f'<div class="panel" role="tabpanel" id="{pid}" aria-labelledby="t{i}" tabindex="0"{"" if i == 0 else " hidden"}>'
            f'<div class="item-head"><span class="sev {SEVERITY_CLASS.get(sev, "")}">{e(sev)}</span>'
            f'<span class="sev">{e(it.get("id"))}</span><h3>{e(it.get("title"))}</h3></div>'
            f'<p class="sec-lead">{e(it.get("why"))}</p>'
            f'<div class="cols"><div><div class="col-label">지금</div>{shot(it.get("asis") or {}, imgs)}</div>'
            f'<div><div class="col-label">바뀐 뒤</div>{shot(it.get("tobe") or {}, imgs)}</div></div>'
            + (f'<div class="acc"><div class="col-label">수용 기준</div><ul>{acc}</ul></div>' if acc else "")
            + "</div>")
    parts.append(f'<section class="sec" id="items"><h2>바뀌는 곳</h2><div class="tabs" role="tablist" aria-label="바뀌는 곳">{"".join(tabs)}</div>{"".join(panels)}</section>')
    parts.append('<section class="sec"><h2>범례</h2><div class="legend">'
                 '<span><i class="sw" style="border:3px solid var(--red)"></i>지금 화면에서 바뀌는 곳</span>'
                 '<span><i class="sw" style="outline:2px dashed var(--blue);outline-offset:-2px"></i>새로 생김</span>'
                 '<span><i class="sw" style="outline:2px dashed var(--yellow);outline-offset:-2px"></i>문구 미정</span>'
                 '<span><span class="mk-del">취소선</span> 빠짐</span></div></section>')
    parts.append(appendix(data, imgs))

    spec = e(data.get("spec"))
    if data.get("spec_href"):
        spec = f'<a href="{e(data["spec_href"])}">{spec}</a>'
    meta = "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in (("티켓", e(data.get("ticket"))), ("날짜", e(data.get("date"))), ("스펙", spec if data.get("spec") else "")) if v)
    if meta:
        parts.append(f'<details class="more refs"><summary>참고</summary><div class="in"><dl>{meta}</dl></div></details>')
    # 탭(WAI-ARIA APG 탭 패턴, 자동 활성): ←/→(끝에서 돌기)·Home·End로 옮기면 바로 선택, 선택 탭만 Tab으로 들어온다
    parts.append("""<script>
var tabs=[].slice.call(document.querySelectorAll('.tabs [role=tab]'));
function pick(t){tabs.forEach(function(x){var on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on})}
tabs.forEach(function(t,i){t.onclick=function(){pick(t)};t.onkeydown=function(ev){
  var n={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[ev.key];if(n===undefined)return;
  ev.preventDefault();var x=tabs[(n+tabs.length)%tabs.length];pick(x);x.focus();
}});
</script>""")
    with open(SHELL, encoding="utf-8") as f:
        out = f.read()
    search = search_text([f"{data.get('title')} 화면 전후 비교 시안", s.get("scope"), *s.get("notes", [])])
    for k, v in {"LANG": "ko", "TITLE": e(data.get("title")), "SEARCH": e(search), "FOOTER": "비교 시안", "TOC": "", "BODY": "\n".join(parts)}.items():
        out = out.replace("{{" + k + "}}", v)
    return out


# ---------- Design 캔버스 ----------

def dc_shot(block, imgs, box_w, box_h):
    cap = (f'<div style="font-size: 12px; color: #6b7280; margin-top: 6px">{c(block.get("caption"))}</div>'
           if block.get("caption") else "")
    if block.get("html"):
        return f'<div style="height: {box_h}px; overflow: hidden">{block["html"]}</div>{cap}'
    if block.get("image"):
        name, _, iw, ih = imgs.get(block["image"])
        scale = min(box_w / iw, box_h / ih)
        w, h = round(iw * scale), round(ih * scale)
        boxes = "".join(
            f'<span style="position: absolute; left: {x["x"]}%; top: {x["y"]}%; width: {x["w"]}%; height: {x["h"]}%; '
            'border: 3px solid #e5484d; border-radius: 4px; box-sizing: border-box"></span>'
            for x in highlights(block))
        return (f'<div style="position: relative; width: {w}px; height: {h}px; border: 1px solid #e3e5e8; border-radius: 6px; overflow: hidden">'
                f'<img src="{placeholder(name)}" alt="{c(block.get("caption"))}" style="display: block; width: {w}px; height: {h}px">{boxes}</div>{cap}')
    return (f'<div style="height: {box_h}px; display: flex; align-items: center; justify-content: center; '
            f'background: #eceef1; color: #9aa0a6; border: 1px dashed #e3e5e8; border-radius: 6px">캡처 없음</div>{cap}')


def dc_main(data, doc_url):
    s = data.get("summary", {})
    label = "font-size: 12px; color: #9aa0a6"
    cell = lambda k, v: f'<div style="flex: 1; min-width: 0"><div style="{label}">{k}</div><div>{c(v)}</div></div>'
    notes = "".join(f"<li>{c(n)}</li>" for n in s.get("notes", []))
    decisions = ""
    if data.get("decisions"):
        decisions = '<div style="background: #fff8e1; border-radius: 6px; padding: 10px 14px"><div style="font-weight: 700">결정 필요</div>' + "".join(
            f'<div>{c(d.get("question"))}: '
            + " / ".join(c(o) + (" (추천)" if o == d.get("recommend") else "") for o in d.get("options", []))
            + "</div>" for d in data["decisions"]) + "</div>"
    link = f'<a href="{e(doc_url)}" style="font-weight: 600">문서로 보기 →</a>' if doc_url else ""
    body = (
        '<div style="padding: 40px; display: flex; flex-direction: column; gap: 16px; height: 100%; box-sizing: border-box">'
        f'<div><h1 style="margin: 0; font-size: 26px; line-height: 1.3">{c(data.get("title"))}</h1></div>'
        '<div style="background: #fff; border: 1px solid #e3e5e8; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 12px">'
        f'<div style="display: flex; gap: 16px">{cell("범위", s.get("scope"))}{cell("PR", s.get("prs"))}{cell("일정", s.get("schedule"))}</div>'
        + (f'<div><div style="{label}">주의</div><ul style="margin: 0; padding-left: 18px">{notes}</ul></div>' if notes else "")
        + f"</div>{decisions}{link}</div>")
    return dc_page(data.get("title"), *MAIN, body)


def dc_item(it, imgs):
    w, h = ITEM
    col_w, box_h = (w - 64 - 24) // 2, 360
    acc = "".join(f"<li>{c(a)}</li>" for a in it.get("acceptance", []))
    col = lambda k, b: (f'<div style="width: {col_w}px"><div style="font-size: 12px; font-weight: 700; color: #9aa0a6; margin-bottom: 6px">{k}</div>'
                        f"{dc_shot(b or {}, imgs, col_w, box_h)}</div>")
    body = (
        '<div style="padding: 28px 32px; display: flex; flex-direction: column; gap: 14px">'
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'<span style="font-size: 12px; font-weight: 600; padding: 1px 8px; border-radius: 4px; background: #eff4ff; color: #2563eb">{c(it.get("severity"))}</span>'
        f'<span style="font-size: 12px; font-weight: 600; padding: 1px 8px; border-radius: 4px; background: #f1f3f5; color: #6b7280">{c(it.get("id"))}</span>'
        f'<h2 style="margin: 0; font-size: 20px">{c(it.get("title"))}</h2></div>'
        f'<div style="color: #6b7280">{c(it.get("why"))}</div>'
        f'<div style="display: flex; gap: 24px">{col("지금", it.get("asis"))}{col("바뀐 뒤", it.get("tobe"))}</div>'
        + (f'<div><div style="font-size: 12px; font-weight: 700; color: #9aa0a6">수용 기준</div><ul style="margin: 0; padding-left: 18px">{acc}</ul></div>' if acc else "")
        + "</div>")
    return dc_page(it.get("title"), w, h, body)


def build_canvas(data, base, folder, doc_url):
    imgs = prepare(folder, base)
    files = {"Main.dc.html": dc_main(data, doc_url)}
    boards = {"Main.dc.html": {"x": 0, "y": 0, "w": MAIN[0], "h": MAIN[1], "title": "요약"}}
    for n, it in enumerate(data.get("items", []), 1):
        path = f"Item{n}.dc.html"
        files[path] = dc_item(it, imgs)
        boards[path] = {"x": 0, "y": 680 + (n - 1) * 760, "w": ITEM[0], "h": ITEM[1],
                        "title": f'{it.get("id")} {it.get("title")}'}
    write_canvas(folder, f'{data.get("title")} ({data.get("ticket")})', boards, files, imgs)
    return files


def selftest():
    ok = lambda t: check(t, 10)
    assert ok('<img src="https://x.com/a.png">')[0]
    assert ok('<a href="//cdn.x/a">')[0]
    assert ok("<script src='a.js'></script>")[0]
    assert ok("a{background:url(https://x/y.png)}")[0]
    assert not ok('<a href="obsidian://open?vault=notes">')[0]
    assert not ok('<a href="https://claude.ai/artifact/abc">')[0]
    assert ok('<img src="https://claude.ai/a.png">')[0]
    assert not ok('<img src="data:image/jpeg;base64,aHR0cHM6Ly8=">')[0]
    assert check("", MAX_BYTES + 1)[0]
    assert ok("010-1234-5678")[1] and not ok("010-0000-0000")[1]
    assert ok("kim@mail.test")[1] and not ok("user@example.com")[1]
    data = {"title": "T<x>{{a}}", "ticket": "E-1", "summary": {"notes": ["n"]},
            "items": [{"id": "1", "title": "a", "asis": {}, "tobe": {"html": '<b class="mk">n</b>'}}]}
    with tempfile.TemporaryDirectory() as tmp:
        out = render(data, Images(HERE, tmp), canvas_url="https://claude.ai/artifact/x")
        assert "T&lt;x&gt;" in out and "캡처 없음" in out and '<b class="mk">n</b>' in out
        assert "{{" not in out.replace("{{a}}", "") and "결정 필요" not in out and "캔버스로 보기" in out
        assert "캔버스로 보기" not in render(data, Images(HERE, tmp))
        files = build_canvas(data, HERE, tmp, "https://claude.ai/artifact/doc")
        cj = json.load(open(os.path.join(tmp, "project", "canvas.json")))
        assert cj["order"] == ["Main.dc.html", "Item1.dc.html"] and cj["boards"]["Item1.dc.html"]["y"] == 680
        assert cj["createdOnFiles"]["v"] == 1 and all("title" in b for b in cj["boards"].values())
        for t in files.values():
            assert not check_canvas(t), check_canvas(t)
            assert "{{" not in t and '"$preview": {"width"' in t
        assert "문서로 보기" in files["Main.dc.html"]
    assert check_canvas('<script src="./support.js"></script><img src="data:image/png;base64,AA">')
    assert check_canvas('<script src="./support.js"></script><img src="https://x/a.png">')
    assert check_canvas('<script src="./support.js"></script><iframe src="/_blob/a"></iframe>')
    assert check_canvas('<script src="./support.js"></script><div class=a></div>')
    with tempfile.TemporaryDirectory() as tmp:
        for d in ("before", "after", "diff"):
            os.makedirs(os.path.join(tmp, d))
        json.dump({"changed": [{"id": "a", "bbox": {"x": 1, "y": 2, "w": 3, "h": 4}, "diffRate": 1.5}], "new": ["b"],
                   "deleted": ["c"], "passed": ["d"]}, open(os.path.join(tmp, "compare.json"), "w"))
        m = merge_compare({"items": [{"id": "a", "title": "사람 제목", "acceptance": ["AC1"]}, {"id": "d", "title": "안 바뀜"},
                                     {"id": "m", "title": "수동"}]}, tmp)
        ids = [it["id"] for it in m["items"]]
        assert ids == ["a", "m", "b", "c"], ids
        a0 = m["items"][0]
        assert a0["title"] == "사람 제목" and a0["acceptance"] == ["AC1"] and a0["asis"]["highlight"]["w"] == 3
        assert a0["asis"]["image"].endswith("before/a.png") and a0["tobe"]["image"].endswith("after/a.png")
        assert "image" not in m["items"][2]["asis"] and "image" not in m["items"][3]["tobe"]
        assert m["_compare"]["counts"]["passed"] == 1
    fw = fragment_warnings({"items": [{"tobe": {"html": '<div class="mk"><b>n</b><br><img src="x"></div>'}},
                                      {"asis": {"html": '<div class="mk"><span>열림</div>'}, "tobe": {"html": '<p style="color: #f00; width: 10px">x</p></i>'}}]})
    assert fw == ["목업 items[1].asis.html: 안 닫힌 <span>", "목업 items[1].tobe.html: <p> 인라인 style에 색 → 색은 클래스(mk-*)로만",
                  "목업 items[1].tobe.html: 짝 없는 </i>"], fw
    print("selftest 통과")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data", nargs="?")
    ap.add_argument("-o", "--out")
    ap.add_argument("--canvas-url", help="문서 맨 위 「캔버스로 보기」 링크(https://claude.ai/…)")
    ap.add_argument("--canvas-out", help="캔버스 파일을 만들 폴더")
    ap.add_argument("--doc-url", help="캔버스 Main 보드의 「문서로 보기」 링크(https://claude.ai/…)")
    ap.add_argument("--from-compare", help="capture·compare 결과 폴더(compare.json)를 items에 합친다")
    ap.add_argument("--check")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        selftest(); sys.exit(0)
    if a.check:
        sys.exit(report(a.check))
    if not (a.data and (a.out or a.canvas_out)):
        ap.error("data.json 과 -o out.html 또는 --canvas-out 폴더가 필요해요")
    for u in (a.canvas_url, a.doc_url):
        if u and not LINK_OK.match(u):
            ap.error(f"링크는 https://claude.ai/ 만: {u}")
    with open(a.data, encoding="utf-8") as f:
        data = json.load(f)
    base = os.path.dirname(os.path.abspath(a.data))
    if a.from_compare:
        data = merge_compare(data, a.from_compare)
    for w in content_warnings(data, "compare") + fragment_warnings(data):
        print("경고:", w)
    rc = 0
    if a.out:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            text = render(data, Images(base, tmp), a.canvas_url)
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text)
        rc |= report(a.out)
    if a.canvas_out:
        files = build_canvas(data, base, a.canvas_out, a.doc_url)
        for path, text in files.items():
            errs = check_canvas(text)
            for x in errs:
                print(f"오류({path}):", x)
            rc |= 1 if errs else 0
        print(f"{os.path.abspath(a.canvas_out)} 캔버스 Main + 판 {len(files) - 1}개 {'실패' if rc else '통과'}, "
              f"manifest {os.path.join(os.path.abspath(a.canvas_out), 'manifest.json')}")
    sys.exit(rc)
