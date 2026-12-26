#!/usr/bin/env python3
"""data.json → 검증 → 한 파일 HTML → 검사. 표준 라이브러리만.

  python3 render.py report  <data.json> [-o <out.html>]
  python3 render.py compare <data.json> [-o <out.html>] [--from-compare <결과>] [--canvas-out <폴더>] [--canvas-url U] [--doc-url U]
  python3 render.py canvas  <data.json> --canvas-out <폴더> [--doc-url U] [--batch 5]
  python3 render.py compare --screens <screens.json>     (screens.json 검증만)
  python3 render.py --check <out.html>                   (이미 만든 파일 검사)
  python3 render.py --outline <data.json>                (첫 화면·절 제목만 글로: 자기 비평·독자 시험용)
  python3 render.py --selftest
-o를 빼면 ./<kind>-<slug>-<YYYYMMDD-HHmm>/index.html. 종료 코드: 0 통과, 1 검사 실패, 2 데이터 오류(렌더하지 않음).
"""
import argparse, base64, contextlib, datetime, html, io, json, mimetypes, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from core.check import check, contract, search_text  # noqa: E402
from core.validate import validate  # noqa: E402
from core.check import LINK_OK  # noqa: E402
from core.canvas import blank_edges, c, check_canvas, dc_page, placeholder, prepare, warn_blank, write_canvas  # noqa: E402
from core.content import canvas_warnings, content_warnings  # noqa: E402

KINDS = ("report", "compare", "canvas")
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
    warn_blank(path)
    with open(path, "rb") as f:
        return f"data:{mime};base64," + base64.b64encode(f.read()).decode()


def img_size(src, base):
    """(가로, 세로) 픽셀. PNG·JPEG만 읽고, 그 밖의 형식이나 읽을 수 없으면 None(marks 좌표 비율에 쓴다)."""
    try:
        with open(src if os.path.isabs(src) else os.path.join(base, src), "rb") as f:
            b = f.read()
    except OSError:
        return None
    if b[12:16] == b"IHDR":
        return int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")
    i = 2 if b[:2] == b"\xff\xd8" else len(b)
    while i + 9 < len(b):  # JPEG: SOF 마커(C0~CF, C4·C8·CC 제외)에 높이·너비
        if b[i] != 0xFF:
            return None
        m, n = b[i + 1], int.from_bytes(b[i + 2:i + 4], "big")
        if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
            return int.from_bytes(b[i + 7:i + 9], "big"), int.from_bytes(b[i + 5:i + 7], "big")
        i += 2 + n
    return None


def marks_errors(data, base):
    """marks를 준 이미지가 PNG·JPEG인지(좌표를 크기 비율로 바꾼다). 렌더 전에 데이터 오류로 알린다. 없는 파일은 렌더가 따로 알린다."""
    imgs = [(f"boards[{i}].images[{j}]", im) for i, b in enumerate(data.get("boards", [])) for j, im in enumerate(b.get("images", []))]
    for i, s in enumerate(data.get("sections", [])):
        for k, b in enumerate(s["blocks"]):
            p = f"sections[{i}].blocks[{k}]"
            imgs += [(p, b)] + [(f"{p}.{side}", b[side]) for side in ("before", "after") if isinstance(b.get(side), dict)]
    return [f"{p}.marks: PNG·JPEG 이미지만(좌표를 이미지 크기로 바꾼다), 지금 {im['src']}" for p, im in imgs
            if im.get("marks") and os.path.isfile(os.path.join(base, im["src"])) and not img_size(im["src"], base)]


def stat_cards(items):
    return '<div class="stats">' + "".join(
        f'<div class="stat {e(i.get("tone", ""))}"><div class="v">{inline(i["value"])}</div><div class="l">{inline(i["title"])}</div>'
        + (f'<div class="n">{inline(i["text"])}</div>' if i.get("text") else "") + "</div>" for i in items) + "</div>"


def paras(text):
    return "".join(f"<p>{inline(p)}</p>" for p in re.split(r"\n\s*\n", text) if p.strip())


def block(b, base):
    t = b["type"]
    if t == "text":
        return paras(b["text"])
    if t == "table":
        head = "".join(f"<th>{inline(c)}</th>" for c in b["columns"])
        cols = [e(re.sub(r"[`*]", "", c)) for c in b["columns"]]  # 좁은 화면 카드의 칸 이름
        rows = "".join("<tr>" + "".join(f'<td data-label="{cols[k] if k < len(cols) else ""}">{inline(c)}</td>' for k, c in enumerate(r)) + "</tr>" for r in b["rows"])
        cap = f'<figcaption>{inline(b["caption"])}</figcaption>' if b.get("caption") else ""
        return f'<figure><div class="tbl"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div>{cap}</figure>'
    if t == "list":
        tag = "ol" if b.get("ordered") else "ul"
        items = "".join(f"<li>{inline(i if isinstance(i, str) else i['title'])}</li>" for i in b["items"])
        return f'<{tag} class="list">{items}</{tag}>'
    if t == "callout":
        title = f'<b>{inline(b["title"])}</b>' if b.get("title") else ""
        return f'<div class="callout {e(b.get("tone", "info"))}">{title}{inline(b["text"])}</div>'
    if t == "stats":
        return stat_cards(b["items"])
    if t == "details":
        items = "".join(f"<li>{inline(i if isinstance(i, str) else i['title'])}</li>" for i in b.get("items", []))
        return (f'<details class="more"><summary>{inline(b["title"])}</summary><div class="in">{paras(b.get("text", ""))}'
                + (f'<ul class="list">{items}</ul>' if items else "") + "</div></details>")
    if t == "image":
        cap = f'<figcaption>{inline(b["caption"])}</figcaption>' if b.get("caption") else ""
        img = f'<img src="{image_uri(b["src"], base)}" alt="{e(b["alt"])}">'
        if b.get("marks"):  # 지적 위치 상자(이미지 픽셀 좌표) → 크기에 따라 같이 줄도록 %로 둔다
            w, h = img_size(b["src"], base)
            pct = lambda v, d: f"{v / d * 100:.3f}%"
            img = '<div class="pins">' + img + "".join(
                f'<span class="pin {e(m.get("tone", "danger"))}" style="left:{pct(m["x"], w)};top:{pct(m["y"], h)};width:{pct(m["w"], w)};height:{pct(m["h"], h)}">'
                f'<b>{e(m["label"])}</b></span>' for m in b["marks"]) + "</div>"
        if b.get("src_phone"):  # 휴대폰 모드면 이 이미지, 아니면 src(marks는 src 좌표라 src에만)
            img = (f'<div class="pc-only">{img}</div>'
                   f'<img class="phone-only" src="{image_uri(b["src_phone"], base)}" alt="{e(b["alt"])}">')
        return f'<figure>{img}{cap}</figure>'
    if t == "pair":  # 전후 캡처 짝: 넓으면 2열, 좁은 화면·휴대폰 전환이면 1열(틀의 .cols)
        col = lambda k, label: (f'<div><div class="col-label">{e(b[k].get("label") or label)}</div>'
                                f'{block(dict(b[k], type="image"), base)}</div>')
        return f'<div class="cols">{col("before", "지금")}{col("after", "바뀐 뒤")}</div>'
    if t == "steps":
        items = "".join(
            f'<li><span class="t">{inline(i if isinstance(i, str) else i["title"])}</span>'
            + (f'<span class="d">{inline(i["text"])}</span>' if isinstance(i, dict) and i.get("text") else "") + "</li>"
            for i in b["items"])
        return f'<ol class="steps">{items}</ol>'
    raise ValueError(t)


def report_errors(data):
    """스키마로 못 거르는 규칙: stats 블록 항목은 value·title 필수."""
    return [f"sections[{i}].blocks[{k}].items[{n}].value: 필수(stats 항목은 value·title)"
            for i, s in enumerate(data["sections"]) for k, b in enumerate(s["blocks"]) if b["type"] == "stats"
            for n, x in enumerate(b["items"]) if not (isinstance(x, dict) and "value" in x)]


GUIDE_MAX = {"절": 3, "단계": 5, "표": 1, "안내 상자": 1}
MENU_RX = re.compile(r"「([^」]+)」\s*(?:메뉴|화면|탭)|(\S+(?:\s*>\s*[^\s>.,]+)+)")  # 「쿠폰」 메뉴 · 관리자 > 쿠폰


def guide_counts(sections):
    blocks = [b for s in sections for b in s["blocks"]]
    steps = [i for b in blocks if b["type"] == "steps" for i in b["items"]]
    return steps, {"절": len(sections), "단계": len(steps),
                   "표": sum(b["type"] == "table" for b in blocks), "안내 상자": sum(b["type"] == "callout" for b in blocks)}


def guide_warnings(data):
    """guide(비개발자용 따라 하기 안내)면 분량 기준을 넘은 것마다 경고 한 줄. 세부·예외는 details로 접으라고 알린다.
    여러 메뉴에 걸친 안내는 메뉴별 절(`menu`)로 쓰고, 기준은 메뉴 절마다 따로 센다(#151)."""
    if not data.get("guide"):
        return []
    menus = [s for s in data["sections"] if s.get("menu")]
    plain = [s for s in data["sections"] if not s.get("menu")]
    out = []
    for label, secs in [("", plain)] + [(f"메뉴 절 「{s['title']}」 ", [s]) for s in menus]:
        steps, n = guide_counts(secs)
        out += [f"따라 하기 안내 분량: {label}{k} {n[k]}개(기준 {v}개 이하)" for k, v in GUIDE_MAX.items() if n[k] > v and not (label and k == "절")]
        for k, i in enumerate(steps):
            text = i.get("text", "") if isinstance(i, dict) else ""
            if len(re.findall(r"[.!?](?:\s|$)", text)) > 2:
                out.append(f"따라 하기 안내 분량: {label}단계 {k + 1} 설명이 세 문장 이상(한두 문장, 나머지는 details)")
    for s in plain:  # 메뉴 절 없이 한 흐름의 단계가 여러 메뉴를 오가면 메뉴별 절을 권한다
        steps = [i if isinstance(i, str) else f"{i['title']} {i.get('text', '')}" for b in s["blocks"] if b["type"] == "steps" for i in b["items"]]
        found = list(dict.fromkeys(m.group(1) or re.sub(r"\s*>\s*", " > ", m.group(2)) for x in steps for m in MENU_RX.finditer(x)))
        if len(found) >= 2:
            out.append(f"따라 하기 안내: 절 「{s['title']}」 단계가 여러 메뉴({', '.join(found)})에 걸침. 메뉴마다 절을 나눠 `menu`(들어가는 곳)를 적으세요")
    return out


def render_report(data, base):
    """순서: 첫 화면(제목·한 줄 결론·숫자·요점) → 정해 줄 것 → 절 → 맨 아래 접힌 참고(meta·refs). 목차(절 4개 이상)는 위 막대에 넣고, 넓은 창에서는 틀이 본문 왼쪽에 펼친다."""
    hero = f'<h1>{e(data["title"])}</h1>'
    if data.get("lead"):
        hero += f'<p class="lead">{inline(data["lead"])}</p>'
    if data.get("stats"):
        hero += stat_cards(data["stats"])
    if data.get("summary"):
        hero += '<ul class="points">' + "".join(f"<li>{inline(s)}</li>" for s in data["summary"]) + "</ul>"
    parts = [f'<header class="hero">{hero}</header>']
    if data.get("decisions"):
        rows = []
        for d in data["decisions"]:
            rec = d.get("recommend")
            opts = "".join(f'<li class="rec"><span class="badge">추천</span>{inline(o)}</li>' if o == rec else f"<li>{inline(o)}</li>" for o in d["options"])
            why = ""
            if rec and rec not in d["options"]:
                why = f'<p class="why"><b>추천</b> {inline(rec)}</p>' + (f'<p class="why">{inline(d["why"])}</p>' if d.get("why") else "")
            elif d.get("why"):
                why = f'<p class="why">{inline(d["why"])}</p>'
            rows.append(f'<article class="decision" id="{e(d["id"])}"><div class="q">{inline(d["question"])}</div><ul class="opts">{opts}</ul>{why}</article>')
        parts.append('<section class="decide" id="to-decide"><h2>정해 주실 것</h2>' + "".join(rows) + "</section>")
    toc = ""
    sids = [e(s.get("id") or f"s{i + 1}") for i, s in enumerate(data["sections"])]
    if len(data["sections"]) >= 4:
        links = [("to-decide", "정해 주실 것")] * bool(data.get("decisions")) + [(sid, e(s["title"])) for sid, s in zip(sids, data["sections"])]
        toc = ('<nav class="toc" aria-label="목차"><button type="button" class="toc-btn" popovertarget="toc-list"><b>목차</b><span class="now"></span></button>'
               '<ol class="toc-list" id="toc-list" popover>' + "".join(f'<li><a href="#{i}">{t}</a></li>' for i, t in links) + "</ol></nav>")
    for sid, s in zip(sids, data["sections"]):
        lead = f'<p class="sec-lead"><b>들어가는 곳</b> {inline(s["menu"])}</p>' if s.get("menu") else ""
        lead += f'<p class="sec-lead">{inline(s["lead"])}</p>' if s.get("lead") else ""
        blocks = "".join(f'<div class="block">{block(b, base)}</div>' for b in s["blocks"])
        parts.append(f'<section class="sec" id="{sid}"><h2>{e(s["title"])}</h2>{lead}{blocks}</section>')
    if data.get("meta") or data.get("refs"):  # 날짜·기준·경로 같은 작업 정보는 본문에서 빼고 맨 아래에 접어 둔다
        dl = "".join(f"<dt>{e(m['label'])}</dt><dd>{inline(m['value'])}</dd>" for m in data.get("meta", []))
        refs = "".join(f"<li>{inline(r)}</li>" for r in data.get("refs", []))
        parts.append('<details class="more refs"><summary>참고</summary><div class="in">'
                     + (f"<dl>{dl}</dl>" if dl else "") + (f"<ul>{refs}</ul>" if refs else "") + "</div></details>")
    with open(os.path.join(HERE, "core", "shell.html"), encoding="utf-8") as f:
        out = f.read()
    for k, v in {"LANG": e(data.get("lang", "ko")), "TITLE": e(data["title"]),
                 "SEARCH": e(search_text([data["lead"], *data.get("summary", [])])), "FOOTER": e(data.get("footer", "")), "TOC": toc,
                 "BODY": "\n".join(parts)}.items():
        out = out.replace("{{" + k + "}}", v)
    return out


# ---------- canvas ----------

TONE_FILL = {"high": "red", "mid": "orange", "low": "blue", "info": "gray", "done": "green"}
TONE_SWATCH = {"high": "#f4c7c3", "mid": "#fbd9b0", "low": "#c8dcf8", "info": "#e3e3e3", "done": "#c9e7cf"}
LEGEND = {"high": "높음", "mid": "중간", "low": "낮음", "info": "안내"}  # summary.legend가 없을 때
NOTE_W, NOTE_GAP, COL_GAP, ROW_GAP, FRAME_GAP = 380, 40, 200, 120, 80
MAIN_W, MAIN_H = 880, 560


def note_h(text, w=NOTE_W):
    """메모 높이 추정(최소 3/4 w: 손 캔버스의 메모 간격, 최대 4/3 w: Design 메모 상한).
    shortcut: 글자 폭 어림(한글 15px·그 밖 8px)이라 실제와 다를 수 있음, 실제 게시에서 겹치면 최소값을 키운다."""
    lines = sum(max(1, -(-sum(15 if ord(ch) > 127 else 8 for ch in ln) // (w - 32))) for ln in text.split("\n"))
    return min(round(w * 4 / 3), max(round(w * 3 / 4), 40 + lines * 22))


def canvas_errors(data):
    """스키마로 못 거르는 규칙: 판마다 images 1개 이상 또는 mockup+html, before는 앞의 판, 링크는 claude.ai만."""
    errs, seen = [], set()
    for i, b in enumerate(data["boards"]):
        p = f"boards[{i}]"
        if b.get("kind") == "mockup":
            if not b.get("html"):
                errs.append(f"{p}.html: mockup 판은 필수")
        elif not b.get("images"):
            errs.append(f"{p}.images: 1개 이상 필요(목업이면 kind:\"mockup\"+html)")
        if b.get("before") and b["before"] not in seen:
            errs.append(f"{p}.before: 앞에 있는 판 id여야 함 ({b['before']!r})")
        seen.add(b["id"])
    if data.get("doc_url") and not LINK_OK.match(data["doc_url"]):
        errs.append("doc_url: https://claude.ai/ 만")
    return errs


def thin_after(data):
    """결정 항목이 있는데 「바뀐 뒤」 판(before가 있거나 제목에 「바뀐 뒤」)이 캡처 없이 데이터 행 10개 미만 목업이면 그 판 id 목록."""
    if not data.get("decisions"):
        return []
    after = [b for b in data["boards"] if b.get("before") or "바뀐 뒤" in b["title"]]
    return [b["id"] for b in after if not b.get("images") and "@keyframes" not in b.get("html", "")  # 움직임 목업은 행 수로 못 잰다(#148)
            and len(re.findall(r"<(?:tr|li)[\s>]", b.get("html", ""))) < 10]


def cut_after(data, imgs):
    """「지금」 그림은 끝까지 보이는데 짝인 「바뀐 뒤」 그림은 crop_h에 내용이 잘리면 경고 글 목록(#196).
    짝: before 판의 그림 ↔ 이 판의 그림, before가 없으면 한 판 안에서 label에 「바뀐 뒤」가 없는 것 ↔ 있는 것. 보일 폭이 같은 것끼리 순서대로.
    shortcut: crop_h로 자른 것만 안다. 넣기 전에 이미 잘린 그림은 원래 높이를 알 수 없어 올리기 전에 눈으로 본다."""
    width = lambda im: im.get("width", imgs.get(im["src"])[2])

    def cut(im):
        _, _, iw, ih = imgs.get(im["src"])
        full = ih * width(im) / iw
        if im.get("crop_h", full) >= full:
            return False
        blank = blank_edges(os.path.join(imgs.base, im["src"]))  # 잘라 낸 곳이 빈 여백뿐이면 잘린 것이 아니다
        return full * (1 - (blank[0] if blank else 0)) > im["crop_h"] + 8  # 8px: 줄여서 재는 오차

    out, by_id = [], {b["id"]: b for b in data["boards"]}
    for i, b in enumerate(data["boards"]):
        ims = list(enumerate(b.get("images", [])))
        is_after = lambda im: "바뀐 뒤" in im.get("label", "")
        now = by_id[b["before"]].get("images", []) if b.get("before") else [im for _, im in ims if not is_after(im)]
        after = ims if b.get("before") else [(k, im) for k, im in ims if is_after(im)]
        for w in {width(im) for im in now}:
            for old, (k, new) in zip([im for im in now if width(im) == w], [x for x in after if width(x[1]) == w]):
                if cut(new) and not cut(old):
                    out.append(f"내용(잘린 바뀐 뒤) boards[{i}].images[{k}]: 「지금」 그림은 끝까지 보이는데 「바뀐 뒤」는 아래가 잘림 → 두 그림의 crop_h를 더 긴 쪽 높이로")
    return out


MOCK_PAD_W, MOCK_PAD_H = 96, 95  # mockup 판 틀 여백: 좌우 padding 48×2, 위 padding 32 + 제목 28px×1.55 + 간격 20


def mockup_overflow(b):
    """mockup 판 html 안의 가장 큰 고정 폭·높이(px)가 판 w·h에서 틀 여백을 뺀 내용 칸보다 크면 경고 글. 아니면 None.
    shortcut: style의 width·height px만 본다(글 줄 수로 늘어나는 높이는 못 잼), 그런 판이 잘리면 브라우저로 재는 검사로 바꾼다."""
    html = b.get("html", "")
    dims = {k: max([float(x) for x in re.findall(rf"(?<![\w-])(?:min-)?{k}\s*:\s*([\d.]+)px", html)] or [0]) for k in ("width", "height")}
    w, h = b.get("w", 800), b.get("h", 600)
    over = [f"{name} {round(dims[k])}px > {room}px" for k, name, room in (("width", "폭", w - MOCK_PAD_W), ("height", "높이", h - MOCK_PAD_H)) if dims[k] > room]
    if over:
        return (f"판 {b['id']} 목업 내용이 틀 안 칸보다 큼({', '.join(over)}): 잘려 보인다. "
                f"w·h는 내용 크기 + 틀 여백(가로 {MOCK_PAD_W}, 세로 {MOCK_PAD_H} 이상)으로 주세요")
    return None


MARK_COLOR = {"danger": "#cf272f", "warn": "#9a6700", "info": "#2065e2", "ok": "#14804a"}


def canvas_board(b, imgs, base="."):
    """판 하나 → (w, h, body). 이미지 판은 PC·휴대폰 캡처를 가로로, 목업 판은 html 조각 그대로."""
    head = f'<h1 style="margin: 0; font-size: 28px">{c(b["title"])}</h1>'
    if b.get("kind") == "mockup":
        w, h = b.get("w", 800), b.get("h", 600)
        return w, h, f'<div style="padding: 32px 48px; display: flex; flex-direction: column; gap: 20px">{head}<div>{b["html"]}</div></div>'
    figs, ws, hs = [], [], []
    for im in b["images"]:
        name, _, iw, ih = imgs.get(im["src"])
        dw = im.get("width", iw)
        full = round(ih * dw / iw)
        dh = min(full, im.get("crop_h", full))
        imgs.check_blank(im["src"], dh / (full or 1))
        alt = c(im.get("alt") or im.get("label") or b["title"])
        img = f'<img src="{placeholder(name)}" alt="{alt}" style="width: {dw}px; height: {full}px; display: block">'
        if im.get("marks"):  # 번호 상자: 원본 PNG 픽셀 좌표 × 판에 보일 폭 비율(Design 판은 스크립트 금지라 정적 상자)
            k = dw / img_size(im["src"], base)[0]
            img += "".join(
                f'<span style="position: absolute; left: {round(m["x"] * k)}px; top: {round(m["y"] * k)}px; width: {round(m["w"] * k)}px; '
                f'height: {round(m["h"] * k)}px; border: 2px solid {MARK_COLOR[m.get("tone", "danger")]}; box-sizing: border-box">'
                f'<b style="position: absolute; left: 0; top: 0; background: {MARK_COLOR[m.get("tone", "danger")]}; color: #ffffff; '
                f'font-size: 11px; line-height: 1; padding: 3px 5px">{c(m["label"])}</b></span>' for m in im["marks"])
        rel = "position: relative; " if im.get("marks") else ""
        figs.append('<figure style="margin: 0; display: flex; flex-direction: column; gap: 8px">'
                    f'<figcaption style="font-size: 14px; color: #444444">{c(im.get("label"))}</figcaption>'
                    f'<div style="{rel}width: {dw}px; height: {dh}px; overflow: hidden; border: 1px solid #d0d0d6">{img}</div></figure>')
        ws.append(dw)
        hs.append(dh)
    w = b.get("w", 96 + sum(ws) + 40 * (len(ws) - 1))
    h = b.get("h", 150 + max(hs))
    body = (f'<div style="padding: 32px 48px 48px; display: flex; flex-direction: column; gap: 20px">{head}'
            f'<div style="display: flex; gap: 40px; align-items: flex-start">{"".join(figs)}</div></div>')
    return w, h, body


def canvas_main(data, h):
    s = data.get("summary", {})
    lines = "".join(f'<p style="margin: 0">{c(x)}</p>' for x in s.get("lines", []))
    legend = "".join(f'<span style="display: flex; gap: 6px; align-items: center"><span style="width: 14px; height: 14px; background: {TONE_SWATCH[tone]}; display: inline-block"></span>{c(text)}</span>'
                     for tone, text in (s.get("legend") or LEGEND).items())
    link = f'<a href="{e(data["doc_url"])}">{c(data.get("doc_label") or "자세한 문서")}</a>' if data.get("doc_url") else ""
    body = ('<div style="padding: 48px; display: flex; flex-direction: column; gap: 20px; background: #ffffff; height: 100%; box-sizing: border-box">'
            f'<h1 style="margin: 0; font-size: 40px; line-height: 1.2">{c(data["title"])}</h1>'
            + (f'<p style="margin: 0; font-size: 18px; color: #444444">{c(s["lead"])}</p>' if s.get("lead") else "")
            + (f'<div style="display: flex; flex-direction: column; gap: 10px; font-size: 16px">{lines}</div>' if lines else "")
            + f'<div style="display: flex; gap: 16px; align-items: center; font-size: 14px; color: #444444">{legend}{link}</div></div>')
    return dc_page(data["title"], MAIN_W, h, body)


def overlaps(rects):
    """겹치는 (이름, 이름) 목록. rect = (이름, x, y, w, h)."""
    out = []
    for i, a in enumerate(rects):
        for b in rects[i + 1:]:
            if a[1] < b[1] + b[3] and b[1] < a[1] + a[3] and a[2] < b[2] + b[4] and b[2] < a[2] + a[4]:
                out.append((a[0], b[0]))
    return out


def render_canvas(data, base, folder):
    """캔버스 폴더를 만든다 → (canvas, files, sizes, rects). 배치: 2열 격자, 판 오른쪽에 메모 세로로, before 목업은 그 판 오른쪽."""
    imgs = prepare(folder, base)
    s = data.get("summary", {})
    main_h = MAIN_H + 30 * max(0, len(s.get("lines", [])) - 6)
    files, boards, notes, sizes = {}, {}, {}, {}
    rects = [("Main.dc.html", 0, 0, MAIN_W, main_h)]
    files["Main.dc.html"] = canvas_main(data, main_h)
    boards["Main.dc.html"] = {"x": 0, "y": 0, "w": MAIN_W, "h": main_h, "title": "요약"}
    sizes["Main.dc.html"] = (MAIN_W, main_h)
    top = main_h
    for i, n in enumerate(s.get("notes", [])):  # 요약 메모: Main 오른쪽에 3개씩 가로로
        row = i // 3
        y = sum(max(note_h(x["text"]) for x in s["notes"][r * 3:r * 3 + 3]) + NOTE_GAP for r in range(row))
        x = MAIN_W + 60 + (i % 3) * (NOTE_W + NOTE_GAP)
        notes[f"s{i + 1}"] = {"x": x, "y": y, "w": NOTE_W, "fill": TONE_FILL[n["tone"]], "text": n["text"]}
        rects.append((f"s{i + 1}", x, y, NOTE_W, note_h(n["text"])))
        top = max(top, y + note_h(n["text"]))
    # 판 묶음(unit): before가 있는 목업은 그 판 묶음 오른쪽에 붙는다
    units, unit_of, note_key = [], {}, {}
    for n, b in enumerate(data["boards"], 1):
        # 판 파일 이름은 id만(판을 끼우거나 빼도 다른 판 이름이 밀리지 않게). 비거나 겹치면 순번을 붙인다
        path = f"B-{re.sub(r'[^A-Za-z0-9-]+', '-', b['id']).strip('-')}.dc.html"
        if path == "B-.dc.html":
            path = f"B{n}.dc.html"
        elif path.lower() in {p.lower() for p in files}:  # macOS 파일 시스템은 대소문자를 가리지 않는다
            path = f"B{n}-{path[2:]}"
        note_key[path] = f"b{n}"
        w, h, body = canvas_board(b, imgs, base)
        files[path], sizes[path] = dc_page(b["title"], w, h, body), (w, h)
        boards[path] = {"x": 0, "y": 0, "w": w, "h": h, "title": b["title"]}
        if h > 4000:
            print(f"경고: {path} 높이 {h}px(4000 넘음). crop_h나 h로 줄이세요")
        item = (path, b)
        if b.get("before"):
            unit_of[b["id"]] = unit_of[b["before"]]
            units[unit_of[b["id"]]].append(item)
        else:
            unit_of[b["id"]] = len(units)
            units.append([item])
    note_col = lambda b: NOTE_GAP + NOTE_W if b.get("notes") else 0
    unit_w = lambda u: sum(sizes[p][0] + note_col(b) for p, b in u) + FRAME_GAP * (len(u) - 1)
    col_x = max(unit_w(u) for u in units) + COL_GAP
    y = top + ROW_GAP
    for r in range(0, len(units), 2):
        row_h = 0
        for k, u in enumerate(units[r:r + 2]):
            x = k * col_x
            for path, b in u:
                w, h = sizes[path]
                boards[path].update(x=x, y=y)
                rects.append((path, x, y, w, h))
                ny = y
                for j, n in enumerate(b.get("notes", []), 1):
                    nid, nh = f"{note_key[path]}n{j}", note_h(n["text"])
                    notes[nid] = {"x": x + w + NOTE_GAP, "y": ny, "w": NOTE_W, "fill": TONE_FILL[n["tone"]], "text": n["text"]}
                    rects.append((nid, x + w + NOTE_GAP, ny, NOTE_W, nh))
                    ny += nh + 20
                row_h = max(row_h, h, ny - 20 - y)
                x += w + note_col(b) + FRAME_GAP
        y += row_h + ROW_GAP
    for msg in cut_after(data, imgs):
        print("경고:", msg)
    canvas = write_canvas(folder, data["title"], boards, files, imgs, notes)
    return canvas, files, sizes, rects


def canvas_cli(data, path, rest):
    ap = argparse.ArgumentParser(prog="render.py canvas")
    ap.add_argument("--canvas-out", required=True, help="캔버스 폴더")
    ap.add_argument("--doc-url", help="Main 판 링크(https://claude.ai/…), data.json의 doc_url보다 우선. 링크 글은 data.json의 doc_label(없으면 「자세한 문서」)")
    ap.add_argument("--batch", type=int, default=5, help="판 게시 묶음 크기(기본 5)")
    a = ap.parse_args(rest)
    if a.doc_url:
        data["doc_url"] = a.doc_url
    errs = canvas_errors(data)
    if errs:
        for x in errs:
            print("데이터 오류:", x)
        print(f"렌더하지 않음: {path} 오류 {len(errs)}개")
        return 2
    for w in canvas_warnings(data):
        print("경고:", w)
    for i in thin_after(data):
        print(f"경고: 판 {i} 「바뀐 뒤」가 뼈대뿐(데이터 행 10개 미만 목업). 실제 구현 로컬 캡처(가짜 데이터 10행 이상, 빈·불러오는 중·연동 없음, 1440·좁은 폭)로 바꾸고 decisions와 하나씩 대조하세요")
    for b in data["boards"]:
        msg = b.get("kind") == "mockup" and mockup_overflow(b)
        if msg:
            print("경고:", msg)
    folder = os.path.abspath(a.canvas_out)
    canvas, files, sizes, rects = render_canvas(data, os.path.dirname(os.path.abspath(path)), folder)
    rc = 0
    for p, text in files.items():
        for x in check_canvas(text, sizes[p]):
            print(f"오류({p}):", x)
            rc = 1
    for pair in overlaps(rects):
        print("오류: 겹침", *pair)
        rc = 1
    with open(os.path.join(folder, "manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    up_path = os.path.join(folder, "uploads.json")
    done = json.load(open(up_path, encoding="utf-8")) if os.path.isfile(up_path) else {}
    new = [v for k, v in manifest.items() if k not in done]
    print(f"{folder} Main + 판 {len(files) - 1}개 · 메모 {len(canvas['notes'])}개 · 이미지 {len(manifest)}개(새로 올릴 것 {len(new)}개) {'실패' if rc else '통과'}")
    for i in range(0, len(new), 25):
        print(f"업로드 {i // 25 + 1}: {len(new[i:i + 25])}장 (manifest.json 값, 25장씩)")
    rest_files = [p for p in files if p != "Main.dc.html"]
    print("게시 1: project/canvas.json project/Main.dc.html")
    for i in range(0, len(rest_files), a.batch):
        print(f"게시 {i // a.batch + 2}: " + " ".join(f"project/{p}" for p in rest_files[i:i + a.batch]))
    return rc


# ---------- 공통 ----------

def default_out(kind, data):
    slug = re.sub(r"[^\w-]+", "-", str(data.get("slug") or data.get("title") or kind)).strip("-")[:40] or kind
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
    return os.path.join(os.getcwd(), f"{kind}-{slug}-{stamp}", "index.html")


def outline(data):
    """첫 화면(제목·결론·숫자·요점·정해 줄 것)과 절 제목을 일반 글로. HTML을 읽지 않고 4절 비평·독자 시험을 한다."""
    p = lambda x: re.sub(r"`|\*\*", "", str(x))
    out = [f"제목: {p(data['title'])}"]
    if data.get("lead"):
        out.append(f"결론: {p(data['lead'])}")
    out += [f"숫자: {p(x['value'])} {p(x['title'])}" + (f" ({p(x['text'])})" if x.get("text") else "") for x in data.get("stats", [])]
    s = data.get("summary") or []
    if isinstance(s, dict):  # compare summary(빈 값·「-」은 뺀다)
        s = {k: v for k, v in s.items() if v not in ("", "-")}
        s = [f"{k} {s[f]}" for k, f in (("범위", "scope"), ("PR", "prs"), ("일정", "schedule")) if s.get(f)] + [f"주의 {n}" for n in s.get("notes", [])]
    out += [f"요점: {p(x)}" for x in s]
    for d in data.get("decisions", []):
        opts = " / ".join(p(o) + (" (추천)" if o == d.get("recommend") else "") for o in d.get("options", []))
        rec = f". 추천: {p(d['recommend'])}" if d.get("recommend") and d["recommend"] not in d.get("options", []) else ""
        out.append(f"정할 것: {p(d['question'])} → {opts}{rec}" + (f". 이유: {p(d['why'])}" if d.get("why") else ""))
    out += [f"절: {p(x['title'])}" + (f" — {p(x['lead'])}" if x.get("lead") else "") for x in data.get("sections", [])]
    out += [f"항목: {p(x['id'])} {p(x['title'])}" for x in data.get("items", [])]
    return "\n".join(out)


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
    ap.add_argument("--outline", metavar="DATA", help="첫 화면·절 제목만 글로 출력(검증 뒤)")
    ap.add_argument("--selftest", action="store_true")
    a, rest = ap.parse_known_args(argv)
    if a.selftest:
        return selftest()
    if a.check:
        return check_file(a.check)
    if a.outline:
        with open(a.outline, encoding="utf-8") as f:
            d = json.load(f)
        if "boards" in d:
            print("--outline은 report·compare만(canvas는 판 그림이 첫 화면)")
            return 2
        kind = "compare" if "items" in d else "report"
        errs = validate(d, load_schema(kind))
        for x in errs:
            print("데이터 오류:", x)
        if not errs:
            print(outline(d))
        return 2 if errs else 0
    if a.kind == "compare" and a.screens:
        _, errs = validate_file(a.screens, load_schema("compare", "screens.schema.json"))
        for x in errs:
            print("데이터 오류:", x)
        print(f"{a.screens} {'실패' if errs else '통과'}")
        return 2 if errs else 0
    if not (a.kind and a.data):
        ap.error("kind와 data.json이 필요해요")
    if rest and a.kind not in ("compare", "canvas"):
        ap.error(f"모르는 옵션: {rest}")
    data, errs = validate_file(a.data, load_schema(a.kind))
    if errs:
        for x in errs:
            print("데이터 오류:", x)
        print(f"렌더하지 않음: {a.data} 오류 {len(errs)}개")
        return 2
    errs = (report_errors(data) if a.kind == "report" else []) + marks_errors(data, os.path.dirname(os.path.abspath(a.data)))
    if errs:
        for x in errs:
            print("데이터 오류:", x)
        print(f"렌더하지 않음: {a.data} 오류")
        return 2
    if a.kind == "canvas":
        return canvas_cli(data, a.data, rest + (["-o", a.out] if a.out else []))
    canvas_only = a.kind == "compare" and "--canvas-out" in rest
    out = a.out or (None if canvas_only else default_out(a.kind, data))
    if a.kind == "compare":  # 기존 build.py CLI 그대로
        cmd = [sys.executable, os.path.join(HERE, "kinds", "compare", "build.py"), a.data] + (["-o", out] if out else []) + rest
        rc = subprocess.run(cmd).returncode
        return rc or (check_file(out, quiet=True) if out else 0)
    for w in guide_warnings(data) + content_warnings(data):
        print("경고:", w)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    text = render_report(data, os.path.dirname(os.path.abspath(a.data)))
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    return check_file(out)


# ---------- 자체 시험 ----------

TEXT_PAIRS = [("text", "bg"), ("text", "card"), ("sub", "card"), ("sub", "bg"), ("sub", "chip"), ("muted", "card"), ("muted", "bg"), ("muted", "chip"),
              ("blue", "card"), ("blue", "bg"), ("blue", "blue-bg"), ("red", "red-bg"), ("yellow", "yellow-bg"), ("red", "card"), ("yellow", "card"),
              ("green", "card"), ("on-accent", "blue"), ("on-accent", "red"), ("on-accent", "yellow"), ("on-accent", "green")]  # 틀에서 작은 글자로 쓰는 (글자, 배경)


def contrast(a, b):
    """WCAG 대비(상대 휘도)."""
    def lum(h):
        h = h.lstrip("#")
        h = "".join(ch * 2 for ch in h) if len(h) == 3 else h
        c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    hi, lo = sorted((lum(a), lum(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


PNG_1PX = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


def png(path, w, h, color):
    """시험용 RGB PNG. color(x, y) → (r, g, b)."""
    import struct, zlib
    raw = b"".join(b"\x00" + b"".join(bytes(color(x, y)) for x in range(w)) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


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
        with open(os.path.join(tmp, "m.png"), "wb") as f:
            f.write(PNG_1PX + b"m")  # 다른 바이트 → 다른 data URI
        ex["sections"][-1]["blocks"].append({"type": "image", "src": "p.png", "src_phone": "m.png", "alt": "PC·휴대폰 짝"})
        # 전후 짝(pair): .cols 안에 라벨과 figure 두 개, after에 label을 주면 그 라벨
        ex["sections"][-1]["blocks"].append({"type": "pair", "before": {"src": "p.png", "alt": "전"}, "after": {"src": "m.png", "alt": "후", "label": "고친 뒤", "caption": "c"}})
        ex["title"] = "시험 <b>&"
        out = os.path.join(tmp, "r.html")
        r = run("report", j("ex.json", ex), "-o", out)
        assert r.returncode == 0, r.stdout + r.stderr
        doc = open(out, encoding="utf-8").read()
        assert "<title>시험 &lt;b&gt;&amp;</title>" in doc and "{{" not in doc
        # claude:search 메타(#150): <title> 바로 뒤, lead·summary로, 600자 미만. 없으면 틀 계약 오류
        meta = re.search(r'</title>\n<meta name="claude:search" content="([^"]+)">', doc)
        assert meta and meta.group(1).startswith(html.escape(ex["lead"].replace("**", "").replace("`", ""))[:20]) and len(html.unescape(meta.group(1))) < 600, doc[:600]
        assert "claude:search" in " ".join(contract(doc.replace('<meta name="claude:search"', "<meta x")))
        assert len(search_text(["가" * 300, "나" * 290, "다" * 10])) < 600 and search_text(["**a**"]) == "a."
        assert 'class="pin danger" style="left:0.000%;top:0.000%;width:100.000%;height:100.000%"><b>F1</b>' in doc
        for cls in ('class="tbl"', 'class="list"', 'class="callout', 'class="steps"', "data:image/png;base64,", "<code>",
                    'class="lead"', 'class="stat danger"', '<details class="more">', 'td data-label="느릴 때"'):
            assert cls in doc, cls
        assert '<li class="rec"><span class="badge">추천</span>각 서버 메모리</li>' in doc
        with contextlib.redirect_stdout(io.StringIO()):  # 1px 단색이라 나오는 빈 캡처 경고는 숨긴다
            pc, phone = [image_uri(n, tmp) for n in ("p.png", "m.png")]  # src_phone: PC 이미지는 pc-only, 휴대폰 이미지는 phone-only
        assert f'<div class="pc-only"><img src="{pc}" alt="PC·휴대폰 짝"></div><img class="phone-only" src="{phone}"' in doc
        assert doc.count('class="phone-only"') == 1  # src만 있는 이미지는 그대로 한 장
        assert (f'<div class="cols"><div><div class="col-label">지금</div><figure><img src="{pc}" alt="전"></figure></div>'
                f'<div><div class="col-label">고친 뒤</div><figure><img src="{phone}" alt="후"><figcaption>c</figcaption></figure></div></div>') in doc
        r = run("report", j("pb.json", {"title": "t", "sections": [{"title": "s", "blocks": [{"type": "pair", "before": {"src": "p.png", "alt": "a", "x": 1}}]}]}), "-o", os.path.join(tmp, "pb.html"))
        assert r.returncode == 2 and "blocks[0].after: 필수" in r.stdout and "before.x: 모르는 칸" in r.stdout, r.stdout
        assert '<article class="decision" id="D1"><div class="q">결과를' in doc and ">D1<" not in doc  # 결정 번호표는 화면에 찍지 않는다
        # 작업 정보(meta·refs)는 첫 화면이 아니라 맨 아래 접힌 「참고」에만
        assert doc.index("<dt>날짜</dt>") > doc.index('id="plan"') and '<details class="more refs">' in doc
        # 따라 하기 안내(guide, #60): 기준 안이면 경고 없음, 절·단계·표·안내 상자·긴 단계 설명이 넘치면 하나씩 경고(렌더는 통과)
        step = lambda t: {"title": "버튼을 누릅니다", "text": t}
        g = {"title": "설치 안내", "lead": "끝나면 예약할 수 있다.", "guide": True, "sections": [{"title": "따라 하기", "blocks": [
            {"type": "steps", "items": [step("화면 오른쪽 위에 있습니다.")] * 5},
            {"type": "callout", "tone": "warn", "text": "도중에 창을 닫지 마세요."},
            {"type": "details", "title": "잘 안 될 때", "items": ["다시 시작합니다"]}]}]}
        r = run("report", j("g.json", g), "-o", os.path.join(tmp, "g.html"))
        assert r.returncode == 0 and "따라 하기 안내" not in r.stdout, r.stdout
        g["sections"][0]["blocks"][0]["items"] = [step("하나. 둘. 셋.")] + [step("한 문장.")] * 5
        g["sections"][0]["blocks"] += [{"type": "table", "columns": ["a"], "rows": [["1"]]}] * 2 + [{"type": "callout", "text": "또"}]
        g["sections"] += [{"title": f"절 {k}", "blocks": [{"type": "text", "text": "x"}]} for k in range(3)]
        r = run("report", j("g2.json", g), "-o", os.path.join(tmp, "g2.html"))
        assert r.returncode == 0, r.stdout + r.stderr
        for msg in ("절 4개(기준 3개", "단계 6개(기준 5개", "표 2개(기준 1개", "안내 상자 2개(기준 1개", "단계 1 설명이 세 문장"):
            assert msg in r.stdout, (msg, r.stdout)
        # 여러 메뉴에 걸친 안내(#151): 한 흐름이면 메뉴별 절을 권하고, 메뉴별 절(menu)이면 절마다 기준을 따로 세어 경고 없음
        flow = {"title": "운영 입력 안내", "lead": "끝나면 새 강의가 판매된다.", "guide": True, "sections": [{"title": "따라 하기", "blocks": [
            {"type": "steps", "items": [{"title": "「강의」 메뉴에서 새 강의를 만듭니다"}, {"title": "관리자 > 쿠폰 으로 갑니다"}, "저장합니다"]}]}]}
        r = run("report", j("mf.json", flow), "-o", os.path.join(tmp, "mf.html"))
        assert r.returncode == 0 and "여러 메뉴(강의, 관리자 > 쿠폰)에 걸침" in r.stdout, r.stdout
        menu = lambda name: {"title": f"{name} 입력", "menu": f"관리자 > {name}", "blocks": [
            {"type": "steps", "items": [step("한 문장.")] * 5}, {"type": "callout", "tone": "warn", "text": "꼭 저장합니다."},
            {"type": "list", "items": ["다른 칸은 고치지 않습니다"]}, {"type": "image", "src": "p.png", "alt": "캡처"}]}
        flow["sections"] = [menu(n) for n in ("강의", "쿠폰", "배너", "공지")] + [{"title": "잘 안 될 때", "blocks": [{"type": "details", "title": "문의", "text": "x"}]}]
        r = run("report", j("mm.json", flow), "-o", os.path.join(tmp, "mm.html"))
        assert r.returncode == 0 and "따라 하기 안내" not in r.stdout, r.stdout
        assert "<b>들어가는 곳</b> 관리자 &gt; 쿠폰" in open(os.path.join(tmp, "mm.html"), encoding="utf-8").read()
        flow["sections"][0]["blocks"][0]["items"] = [step("한 문장.")] * 6
        r = run("report", j("mm2.json", flow), "-o", os.path.join(tmp, "mm2.html"))
        assert "메뉴 절 「강의 입력」 단계 6개(기준 5개" in r.stdout and "절 " not in r.stdout.replace("메뉴 절 ", ""), r.stdout
        g["guide"] = False
        assert "따라 하기 안내" not in run("report", j("g3.json", g), "-o", os.path.join(tmp, "g3.html")).stdout  # guide가 아니면 분량 경고 없음
        r = run("report", j("nl.json", {"title": "t", "sections": [{"title": "s", "blocks": [{"type": "text", "text": "x"}]}]}), "-o", os.path.join(tmp, "nl.html"))
        assert r.returncode == 2 and "lead: 필수" in r.stdout, r.stdout  # 한 줄 결론은 스키마 필수(guide도)
        r = run("report", j("el.json", {"title": "t", "lead": "", "sections": [{"title": "s", "blocks": [{"type": "text", "text": "x"}]}]}), "-o", os.path.join(tmp, "el.html"))
        assert r.returncode == 2 and "lead" in r.stdout, r.stdout  # 빈 lead도 오류
        r = run("report", j("wl.json", {"title": "t", "lead": "  ", "sections": [{"title": "s", "blocks": [{"type": "text", "text": "x"}]}]}), "-o", os.path.join(tmp, "wl.html"))
        assert "내용(첫 화면) lead: 공백뿐" in r.stdout, r.stdout
        r = run("report", j("st.json", {"title": "t", "lead": "l", "sections": [{"title": "s", "blocks": [{"type": "stats", "items": [{"title": "값 없음"}]}]}]}), "-o", os.path.join(tmp, "st.html"))
        assert r.returncode == 2 and "items[0].value: 필수" in r.stdout, r.stdout
        assert not contract(doc) and not check(doc, len(doc))[0]
        # 빈·잘린 캡처 경고(렌더는 통과): 전부 한 색, 아래 40% 흰색, 오른쪽 60% 흰색 → 경고 / 끝까지 무늬 → 경고 없음
        if blank_edges(os.path.join(tmp, "p.png")) is not None:  # sips 없는 환경은 검사를 건너뛴다
            tile = lambda x, y: (40, 90, 200) if (x // 30 + y // 30) % 2 else (230, 230, 230)
            png(os.path.join(tmp, "ok.png"), 300, 400, tile)
            png(os.path.join(tmp, "flat.png"), 300, 400, lambda x, y: (255, 255, 255))
            png(os.path.join(tmp, "cut_b.png"), 300, 400, lambda x, y: tile(x, y) if y < 240 else (255, 255, 255))
            png(os.path.join(tmp, "cut_r.png"), 300, 400, lambda x, y: tile(x, y) if x < 120 else (255, 255, 255))
            blocks = [{"type": "image", "src": n + ".png", "alt": n} for n in ("ok", "flat", "cut_b", "cut_r")]
            r = run("report", j("bl.json", {"title": "t", "lead": "l", "sections": [{"title": "s", "blocks": blocks}]}), "-o", os.path.join(tmp, "bl.html"))
            assert r.returncode == 0, r.stdout + r.stderr
            assert "ok.png" not in r.stdout and "flat.png: 전부 한 색" in r.stdout, r.stdout
            assert re.search(r"cut_b\.png: 아래 4\d%가", r.stdout) and re.search(r"cut_r\.png: 오른쪽 [56]\d%가", r.stdout), r.stdout
            r = run("canvas", j("cvb.json", {"title": "t", "boards": [{"id": "a", "title": "a", "images": [{"src": "flat.png"}, {"src": "ok.png"}]}]}), "--canvas-out", os.path.join(tmp, "cvb"))
            assert r.returncode == 0 and "flat.png: 전부 한 색" in r.stdout and "ok.png" not in r.stdout, r.stdout
            # crop_h를 주면 판에 보이는 위쪽만 본다(#177): 잘라 낸 아래 여백은 경고 없음, 보이는 부분이 비었거나 잘렸으면 경고. 같은 그림을 자르지 않고 또 쓰면 그쪽은 경고
            png(os.path.join(tmp, "top.png"), 300, 400, lambda x, y: tile(x, y) if y >= 240 else (255, 255, 255))
            def crop(*ims):
                r = run("canvas", j("crop.json", {"title": "t", "boards": [{"id": "a", "title": "a", "images": [dict(im, src=im["src"] + ".png") for im in ims]}]}), "--canvas-out", os.path.join(tmp, "crop"))
                assert r.returncode == 0, r.stdout + r.stderr
                return re.findall(r"경고: (\S+) 캡처 의심 \S*/(\w+)\.png", r.stdout)
            assert crop({"src": "cut_b", "crop_h": 240}) == [] and crop({"src": "cut_b", "width": 150, "crop_h": 120}) == []
            assert crop({"src": "top", "crop_h": 200}) == [("빈", "top")] and crop({"src": "flat", "crop_h": 100}) == [("빈", "flat")]
            assert crop({"src": "cut_b", "crop_h": 390}) == [("잘린", "cut_b")] and crop({"src": "cut_r", "crop_h": 240}) == [("잘린", "cut_r")]
            assert crop({"src": "cut_b", "crop_h": 240}, {"src": "cut_b"}, {"src": "cut_b"}) == [("잘린", "cut_b")]
            # 전후 그림(#196): 「지금」은 끝까지 보이는데 「바뀐 뒤」만 잘리면 경고. 더 긴 쪽 높이로 자르거나, 둘 다 위쪽만 보이거나, 잘라 낸 곳이 빈 여백이면 없음
            png(os.path.join(tmp, "long.png"), 300, 600, tile)
            png(os.path.join(tmp, "other.png"), 200, 300, tile)
            def pair(now, after, split=True):
                ims = lambda xs, label: [dict(x, src=x["src"] + ".png", label=label) for x in xs]
                boards = [{"id": "a", "title": "a", "images": ims(now, "지금")}, {"id": "b", "title": "b", "before": "a", "images": ims(after, "PC")}]
                if not split:
                    boards = [{"id": "a", "title": "a", "images": ims(now, "지금") + ims(after, "바뀐 뒤")}]
                r = run("canvas", j("pair.json", {"title": "t", "boards": boards}), "--canvas-out", os.path.join(tmp, "pair"))
                assert r.returncode == 0, r.stdout + r.stderr
                return re.findall(r"경고: 내용\(잘린 바뀐 뒤\) (\S+):", r.stdout)
            ok, long, other = {"src": "ok"}, {"src": "long"}, {"src": "other"}
            assert pair([ok], [dict(long, crop_h=400)]) == ["boards[1].images[0]"] and pair([ok], [dict(long, crop_h=400)], False) == ["boards[0].images[1]"]
            assert pair([ok, other], [other, dict(long, crop_h=400)]) == ["boards[1].images[1]"]  # 폭이 같은 것끼리 짝
            for now, after in ((dict(ok, crop_h=600), dict(long, crop_h=600)), (dict(long, crop_h=300), dict(long, crop_h=300)), (ok, long), ({"src": "cut_b"}, {"src": "cut_b", "crop_h": 250})):
                assert pair([now], [after]) == pair([now], [after], False) == [], (now, after)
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
        r = run("compare", j("c.json", {"title": "c", "ticket": "T-1", "summary": {"scope": "범위 글"}, "decisions": [{"id": "D1", "question": "q", "options": ["a", "b"], "recommend": "a"}],
                                        "items": [{"id": "1", "title": "a", "tobe": {"html": "<b class=\"mk\">n</b>"}}]}), "-o", o)
        assert r.returncode == 0, r.stdout + r.stderr
        assert run("--check", o).returncode == 0
        # 두 kind는 같은 틀: 같은 스타일 시트, PC/휴대폰 전환, 머리·요점, 결정 카드, 접힌 참고
        cdoc = open(o, encoding="utf-8").read()
        style = lambda t: re.search(r"<style>.*?</style>", t, re.S).group(0)
        assert style(cdoc) == style(doc)
        for common in ('data-w="phone"', '<header class="hero"><h1>', '<ul class="points">', '<section class="decide" id="to-decide"><h2>정해 주실 것</h2>',
                       '<li class="rec"><span class="badge">추천</span>', '<details class="more refs">', "<footer>"):
            assert common in doc and common in cdoc, common
        assert '<li><b>범위</b> 범위 글</li>' in cdoc
        # 검사는 계약 위반을 잡는다
        assert contract("<title>x</title><style>:root{--a:#000}@media (prefers-color-scheme: dark){:root{--a:#fff}}</style>")
        r = run("compare", j("old.json", {"title": "t", "old_key": "X-1", "items": []}), "-o", os.path.join(tmp, "old.html"))
        assert r.returncode == 2 and "old_key: 모르는 칸" in r.stdout, r.stdout  # 옛·틀린 칸 이름을 조용히 무시하지 않는다
        # canvas: 예시(목업 2판, before 배치) 렌더 → 판 검사·겹침 없음, before 판은 같은 줄 오른쪽
        cv = os.path.join(tmp, "cv")
        r = run("canvas", os.path.join(HERE, "kinds", "canvas", "example.json"), "--canvas-out", cv)
        assert r.returncode == 0 and "Main + 판 2개 · 메모 3개" in r.stdout and "게시 2: project/B-list.dc.html project/B-list-after.dc.html" in r.stdout, r.stdout
        assert "지울 것" not in r.stdout
        cj = json.load(open(os.path.join(cv, "project", "canvas.json"), encoding="utf-8"))
        b1, b2 = cj["boards"]["B-list.dc.html"], cj["boards"]["B-list-after.dc.html"]
        assert b1["y"] == b2["y"] and b2["x"] == b1["x"] + 520 + 40 + 380 + 80, (b1, b2)
        assert cj["notes"]["b1n1"]["fill"] == "orange" and "kind" not in cj["notes"]["b1n1"] and cj["v"] == 3
        assert "뼈대뿐" not in r.stdout  # 결정 항목이 없으면 경고 없음
        # ticket 칸은 받되 화면에는 안 보인다(#52). decisions가 있는데 바뀐 뒤 판이 뼈대뿐이면 경고, 10행 이상이면 경고 없음(#53)
        cex = json.load(open(os.path.join(HERE, "kinds", "canvas", "example.json"), encoding="utf-8"))
        cex.update(ticket="TK-9", decisions=["D1 · 총액 줄을 빼고 과정 길이를 적는다"])
        r = run("canvas", j("ctk.json", cex), "--canvas-out", os.path.join(tmp, "ctk"))
        assert r.returncode == 0 and "경고: 판 list-after 「바뀐 뒤」가 뼈대뿐" in r.stdout and "판 list " not in r.stdout, r.stdout
        assert not any("TK-9" in open(os.path.join(tmp, "ctk", "project", f), encoding="utf-8").read() for f in os.listdir(os.path.join(tmp, "ctk", "project")))
        cex["boards"][1]["html"] = "<table class=\"mk\">" + "<tr><td>행</td></tr>" * 10 + "</table>"
        r = run("canvas", j("ctk2.json", cex), "--canvas-out", os.path.join(tmp, "ctk2"))
        assert r.returncode == 0 and "뼈대뿐" not in r.stdout, r.stdout
        # 움직임 목업(@keyframes)은 뼈대 경고에서 빠지고, 내용 폭·높이가 틀 안 칸(w-96 × h-95)을 넘으면 잘림 경고(#148)
        cex["boards"][1].update(w=600, h=400, html='<style>@keyframes up{from{opacity:0}to{opacity:1}}</style><div class="mk" style="width: 600px; height: 400px; animation: up 1s">새 알림</div>')
        r = run("canvas", j("ctk3.json", cex), "--canvas-out", os.path.join(tmp, "ctk3"))
        assert r.returncode == 0 and "뼈대뿐" not in r.stdout and "판 list-after 목업 내용이 틀 안 칸보다 큼(폭 600px > 504px, 높이 400px > 305px)" in r.stdout, r.stdout
        cex["boards"][1].update(w=696, h=495)
        r = run("canvas", j("ctk4.json", cex), "--canvas-out", os.path.join(tmp, "ctk4"))
        assert r.returncode == 0 and "틀 안 칸보다 큼" not in r.stdout, r.stdout
        # 판을 빼고 같은 폴더에 다시 렌더 → 게시본에서 지울 옛 판을 알린다. 남은 판 이름은 그대로
        cex = json.load(open(os.path.join(HERE, "kinds", "canvas", "example.json"), encoding="utf-8"))
        cex["boards"] = [b for b in cex["boards"] if b["id"] != "list-after"]
        r = run("canvas", j("cex.json", cex), "--canvas-out", cv)
        assert r.returncode == 0 and "지울 것(MCP는 remove 목록, claude.ai 도구는 files에 null): project/B-list-after.dc.html" in r.stdout and "project/B-list.dc.html" in r.stdout, r.stdout
        # id가 정리 뒤 겹치면(「a b」·「a-b」) 순번을 붙여 덮어쓰지 않는다
        mk = lambda i: {"id": i, "title": i, "kind": "mockup", "w": 300, "h": 200, "html": "<b>n</b>"}
        r = run("canvas", j("dup.json", {"title": "t", "boards": [mk("a b"), mk("a-b"), mk("A-B")]}), "--canvas-out", os.path.join(tmp, "dup"))
        assert r.returncode == 0 and "project/B-a-b.dc.html project/B2-a-b.dc.html project/B3-A-B.dc.html" in r.stdout, r.stdout
        # 메모 tone done(고친 항목)은 초록 메모
        r = run("canvas", j("cdone.json", {"title": "t", "boards": [{"id": "a", "title": "x", "kind": "mockup", "w": 400, "h": 300, "html": "<b class=\"mk\">n</b>", "notes": [{"tone": "done", "text": "F1 고침"}]}]}), "--canvas-out", os.path.join(tmp, "cdone"))
        assert r.returncode == 0, r.stdout + r.stderr
        assert json.load(open(os.path.join(tmp, "cdone", "project", "canvas.json"), encoding="utf-8"))["notes"]["b1n1"]["fill"] == "green"
        # 요약 판 범례(#196): summary.legend를 주면 그 글만, 안 주면 높음·중간·낮음·안내
        def legend(**summary):
            o = os.path.join(tmp, "leg")
            r = run("canvas", j("leg.json", {"title": "t", "summary": summary, "boards": [mk("a")]}), "--canvas-out", o)
            assert r.returncode == 0, r.stdout + r.stderr
            return re.findall(r'background: (#\w+); display: inline-block"></span>([^<]*)</span>', open(os.path.join(o, "project", "Main.dc.html"), encoding="utf-8").read())
        assert legend() == [("#f4c7c3", "높음"), ("#fbd9b0", "중간"), ("#c8dcf8", "낮음"), ("#e3e3e3", "안내")]
        assert legend(legend={"info": "설명", "mid": "고를 것", "done": "정한 것"}) == [("#e3e3e3", "설명"), ("#fbd9b0", "고를 것"), ("#c9e7cf", "정한 것")]
        # canvas 데이터 오류 4가지: 종료 2, 칸 경로, 폴더를 만들지 않음
        img = {"src": "p.png"}
        bad = [({"title": "t", "boards": [{"id": "a", "title": "x", "images": [img]}, {"id": "a", "title": "y", "images": [img]}]}, "boards[1].id: 중복"),
               ({"title": "t", "boards": [{"id": "a", "title": "x"}]}, "boards[0].images: 1개 이상"),
               ({"title": "t", "boards": [{"id": "a", "title": "x", "images": [img], "color": "red"}]}, "boards[0].color: 모르는 칸"),
               ({"title": "t", "boards": [{"id": "a", "title": "x", "images": [img], "notes": [{"tone": "hihg", "text": "n"}]}]}, "boards[0].notes[0].tone:"),
               ({"title": "t", "boards": [{"id": "a", "title": "x", "kind": "mockup", "html": "<b>n</b>", "before": "z"}]}, "boards[0].before:")]
        for n, (data, msg) in enumerate(bad):
            o = os.path.join(tmp, f"cbad{n}")
            r = run("canvas", j(f"cbad{n}.json", data), "--canvas-out", o)
            assert r.returncode == 2 and msg in r.stdout and not os.path.exists(o), (n, r.returncode, r.stdout)
        # canvas 목업에 외부 URL·data URI·스크립트: 종료 1, 판 이름과 오류
        for n, h in enumerate(['<img src="https://x.test/a.png">', '<img src="data:image/png;base64,AA">', "<script>alert(1)</script>"]):
            r = run("canvas", j(f"cx{n}.json", {"title": "t", "boards": [{"id": "m", "title": "m", "kind": "mockup", "html": h}]}), "--canvas-out", os.path.join(tmp, f"cx{n}"))
            assert r.returncode == 1 and "오류(B-m.dc.html)" in r.stdout, (n, r.stdout)
        r = run("canvas", j("cl.json", {"title": "t", "doc_url": "https://x.test/", "boards": [{"id": "m", "title": "m", "kind": "mockup", "html": "<b>n</b>"}]}), "--canvas-out", os.path.join(tmp, "cl"))
        assert r.returncode == 2 and "doc_url:" in r.stdout, r.stdout
        # Main 판 링크 글: doc_label, 없으면 「자세한 문서」. 다른 글처럼 HTML·중괄호를 막는다(#178)
        for n, (k, want) in enumerate([({}, "자세한 문서"), ({"doc_label": "움직이는 시안 <b>{{x}}</b>"}, "움직이는 시안 &lt;b&gt;&#123;&#123;x&#125;&#125;&lt;/b&gt;")]):
            r = run("canvas", j(f"lb{n}.json", {"title": "t", "boards": [mk("m")], **k}), "--canvas-out", os.path.join(tmp, f"lb{n}"), "--doc-url", "https://claude.ai/x")
            assert r.returncode == 0, r.stdout + r.stderr
            assert f'<a href="https://claude.ai/x">{want}</a>' in open(os.path.join(tmp, f"lb{n}", "project", "Main.dc.html"), encoding="utf-8").read(), want
        r = run("compare", "--screens", j("s.json", {"screens": [{"id": "a"}, {"id": "a"}]}))
        assert r.returncode == 2 and "screens[1].id: 중복" in r.stdout, r.stdout
        # compare·screens 안쪽 오타 칸도 오류(M3): 조용히 버리지 않는다
        r = run("compare", j("ct.json", {"title": "t", "summary": {"note": []}, "items": [{"id": "a", "title": "x", "acceptence": ["y"], "asis": {"higlight": {}}}]}), "-o", os.path.join(tmp, "ct.html"))
        assert r.returncode == 2 and all(m in r.stdout for m in ("items[0].acceptence: 모르는 칸", "items[0].asis.higlight: 모르는 칸", "summary.note: 모르는 칸")), r.stdout
        r = run("compare", "--screens", j("s2.json", {"screens": [{"id": "a", "fullpage": True, "actions": [{"click": "#a"}, {"fil": ["#q", "x"]}]}]}))
        assert r.returncode == 2 and "screens[0].fullpage: 모르는 칸" in r.stdout and "screens[0].actions[1]: fill·click·text·wait 중 정확히 하나" in r.stdout, r.stdout
        # 내용 경고(4절 「쓰기 전 점검」): 규칙별 걸림은 core/content.py selftest, 예시 보고서 둘은 경고 0
        from core import content
        content.selftest()
        for name in ("example.json", "example-update.json"):
            r = run("report", os.path.join(HERE, "kinds", "report", name), "-o", os.path.join(tmp, name + ".html"))
            assert r.returncode == 0 and "경고:" not in r.stdout, (name, r.stdout)
        r = run("compare", j("cw.json", {"title": "t", "items": [{"id": "a", "title": "x", "why": "`src/a/b.ts:3` 때문", "tobe": {"html": "<div class=\"mk\"><span>열림</div>"}}]}), "-o", os.path.join(tmp, "cw.html"))
        assert r.returncode == 0 and "경고: 내용(작업 정보) items[0].why:" in r.stdout and "경고: 목업 items[0].tobe.html: 안 닫힌 <span>" in r.stdout, r.stdout
        # --outline: HTML을 읽지 않고 첫 화면(결론·추천)과 절 제목을 본다(M1)
        r = run("--outline", os.path.join(HERE, "kinds", "report", "example.json"))
        assert r.returncode == 0 and "결론: 같은 조회" in r.stdout and "각 서버 메모리 (추천)" in r.stdout and "절: 어떻게 바꾸나" in r.stdout, r.stdout
        # 틀 접근성(H3): 작은 글자로 쓰는 글자/배경 쌍이 라이트·다크 모두 4.5:1 이상, compare 탭은 이름·키·인쇄 규칙을 갖춘다(동작은 selftest/render-view.mjs)
        shell = open(os.path.join(HERE, "core", "shell.html"), encoding="utf-8").read()
        toks = lambda rx: dict(re.findall(r"--([\w-]+):(#[0-9a-fA-F]{3,6})", re.search(rx, shell, re.S).group(1)))
        light, dark = toks(r":root\{(.*?)\}"), toks(r':root\[data-theme="dark"\]\{(.*?)\}')
        assert dark == toks(r':root:not\(\[data-theme="light"\]\)\{(.*?)\}')  # 두 다크 블록은 같아야 한다
        for name, t in (("라이트", light), ("다크", dark)):
            for fg, bg in TEXT_PAIRS:
                assert contrast(t[fg], t[bg]) >= 4.5, (name, fg, bg, round(contrast(t[fg], t[bg]), 2))
        assert 'aria-labelledby="t0" tabindex="0"' in cdoc and ".panel[hidden]{display:block}" in cdoc and "ArrowRight" in cdoc and "[id]{scroll-margin-top:" in cdoc
        # reference 예시가 스키마와 어긋나지 않는다(M4). 「a | b」 같은 자리표시 때문에 enum만 건너뛴다
        for kind in KINDS:
            ref = open(os.path.join(HERE, "kinds", kind, "reference.md"), encoding="utf-8").read()
            blocks = re.findall(r"```json\n(.*?)\n```", ref, re.S)
            assert blocks, kind
            for blk in blocks:
                d = json.loads(blk)
                errs = validate(d, load_schema(kind, "screens.schema.json" if "screens" in d else "schema.json"), enums=False)
                assert not errs, (kind, errs)
        # canvas 이미지 번호 상자(M5): 원본 픽셀 좌표 × 판에 보일 폭 비율, 판 검사 통과
        if blank_edges(os.path.join(tmp, "p.png")) is not None:
            png(os.path.join(tmp, "wide.png"), 1440, 300, tile)
            mb = {"id": "a", "title": "a", "images": [{"src": "wide.png", "width": 855, "marks": [{"x": 144, "y": 30, "w": 288, "h": 60, "label": "F1"}, {"x": 0, "y": 0, "w": 10, "h": 10, "label": "F2", "tone": "info"}]}]}
            r = run("canvas", j("cm.json", {"title": "t", "boards": [mb]}), "--canvas-out", os.path.join(tmp, "cm"))
            assert r.returncode == 0, r.stdout
            t = open(os.path.join(tmp, "cm", "project", "B-a.dc.html"), encoding="utf-8").read()
            assert "left: 86px; top: 18px; width: 171px; height: 36px; border: 2px solid #cf272f" in t and ">F1</b>" in t and "border: 2px solid #2065e2" in t, t
    print("selftest 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
