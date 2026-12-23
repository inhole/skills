"""내용 경고: SKILL.md 4절 「쓰기 전 점검」의 기계 검사(report·compare·canvas). 표준 라이브러리만.

content_warnings(data, kind) → ["내용(<규칙>) <칸 경로>: <무엇> → <어떻게>"]. 경고만 내고 렌더는 막지 않는다(약어 수 같은 기준은 근거가 약하고 인용·고유명 예외가 있다).
본문만 본다: meta·refs·footer·details 블록(작업 정보를 둘 수 있는 자리)과 compare ticket·date·spec은 빼고 본다.
"""
import html, re

# 기준값은 kinds/report/reference.md 「내용 규칙」 숫자와 같게 둔다
CONTENT_MAX = {"lead 글자": 120, "lead 문장": 1, "숫자 카드": (2, 4), "요점": 4, "절": (4, 7), "표 행": 8, "표 열": 4,
               "굵게 비율": 0.5, "약어·코드": 6, "대비 문형": 3, "어미 뒤 쉼표": 6, "뼈대 제목": 2}
# 「긴 문장 = 생성물 티」 규칙은 넣지 않는다: 한국어 말뭉치 실측(im-not-ai)에서 AI 글은 오히려 긴 문장이 드물었다
# 대문자로 시작하는 X.js(Next.js·Vue.js·Node.js)는 고유명이라 파일 이름으로 보지 않는다. 백틱 안이거나 앞에 폴더가 붙으면 파일 이름이다
EXT = r"\.(?:py|ts|tsx|js|kt|java|md|json)(?![A-Za-z0-9])"
WORK = [("파일 경로", r"(?<![\w./-])(?:[A-Za-z0-9_.-]+/){2,}[A-Za-z0-9_.-]+|(?<![A-Za-z0-9_-])(?![A-Z][A-Za-z]*\.js(?![A-Za-z0-9]))[A-Za-z0-9_-]+" + EXT
         + r"|(?<![\w./-])(?:[A-Za-z0-9_.-]+/)+[A-Za-z0-9_-]+" + EXT + r"|`[A-Za-z0-9_-]+\.js`"),
        ("file:line", r"(?<![A-Za-z0-9_])(?![A-Z][A-Za-z]*\.js:)[A-Za-z_][\w-]*\.[A-Za-z][A-Za-z0-9]*:\d+"),
        ("커밋", r"`(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}`"),
        ("브랜치", r"(?<![A-Za-z])(?:feat|fix|hotfix|refactor|chore|test|origin)/[\w.-]+"),
        ("볼트 경로", r"(?<![A-Za-z])tickets/"),
        ("날짜", r"(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)")]
ABBR = r"(?<![A-Za-z])[A-Z]{2,}(?![A-Za-z])|`[^`]+`"
ABBR_OK = {"PC", "OK"}
KEY_DESC = {"설명", "내용", "비고", "뜻", "의미"}
# 한국어 글투(im-not-ai 한국어 말뭉치 실측·stop-slop-ko에서 실측이나 두 출처가 맞는 것만). 대비·쉼표는 문서 전체 횟수, 나머지는 칸마다
CONTRAST = r"(?:이|가)\s*아니라|라기보다"
COMMA = r"[가-힣](?:고|며|지만|는데|면서),"
SKELETON = {"개요", "배경", "본론", "결론", "서론"}
TONE = [("예고", r"이 절에서는|다음과 같다|다음과 같습니다|살펴보겠|알아보겠"),
        ("부풀림", r"시사하는 바가 크|매우 중요|혁신적|획기적|핵심적인 역할"),
        ("기호", "[\u2600-\u27BF\U0001F300-\U0001FAFF]")]


# 막힌 화면(canvas 목업): 막혔다고 말하는 제목·메모, 화면 글의 막힌 이유, 갈 곳
BLOCKED = r"권한(?:이|은)?\s*없(?!이|으면)|(?:읽기|보기|조회) 전용"
NO_AUTH = r"권한(?:이|은)?\s*없(?:습니다|어)"  # 화면 글은 문장만 본다(표 칸 「권한 없음」·칸 하나의 「읽기 전용」은 막힌 화면이 아니다)
NOTICE = BLOCKED + r"|권한이 필요|할 수 없|볼 수만|보기만|만 [^.\n]{0,20}할 수 있"
WAY_OUT = r"(?:에게|권한|관리자|담당자?)[^.\n]{0,20}(?:요청|문의|신청|연락)|(?:요청|문의|신청|연락)(?:하|해)"


def is_path(h):
    """「A/B/C 안」「PDF/PNG/JPG」「iOS/Android/Web」 같은 나열은 경로가 아니다: 확장자나 소문자 폴더 조각이 있어야 경로."""
    segs = h.split("/")
    return len(segs) < 3 or bool(re.search(r"\.[A-Za-z0-9]+$", segs[-1])) or any(re.fullmatch(r"[a-z0-9_.-]*[a-z][a-z0-9_.-]*", s) for s in segs)


def sentences(t):
    return [x for x in re.split(r"(?<=[.!?])\s+", re.sub(r"\*\*", "", t).strip()) if x]


def fields(data, kind):
    """본문 글 칸 → [(경로, 글, 줄인가)]. 줄 = 굵게·문장 검사에 쓰는 글(표 칸·제목 제외), 절 경로는 sections[i]."""
    out = []
    add = lambda p, t, prose=True: out.append((p, str(t), prose)) if t not in (None, "") else None
    for i, d in enumerate(data.get("decisions", [])):
        add(f"decisions[{i}].question", d.get("question"), False)
        for j, o in enumerate(d.get("options", [])):
            add(f"decisions[{i}].options[{j}]", o, False)
        add(f"decisions[{i}].why", d.get("why"))
    if kind == "compare":
        s = data.get("summary", {})
        add("summary.scope", s.get("scope"))
        for i, n in enumerate(s.get("notes", [])):
            add(f"summary.notes[{i}]", n)
        for i, it in enumerate(data.get("items", [])):
            add(f"items[{i}].title", it.get("title"), False)
            add(f"items[{i}].why", it.get("why"))
            for j, x in enumerate(it.get("acceptance", [])):
                add(f"items[{i}].acceptance[{j}]", x)
            for side in ("asis", "tobe"):
                add(f"items[{i}].{side}.caption", (it.get(side) or {}).get("caption"), False)
        return out
    add("lead", data.get("lead"))
    for i, s in enumerate(data.get("stats", [])):
        add(f"stats[{i}].title", s.get("title"), False)
        add(f"stats[{i}].text", s.get("text"), False)
    for i, x in enumerate(data.get("summary", [])):
        add(f"summary[{i}]", x)
    for i, s in enumerate(data.get("sections", [])):
        p = f"sections[{i}]"
        add(f"{p}.title", s.get("title"), False)
        add(f"{p}.lead", s.get("lead"))
        for k, b in enumerate(s.get("blocks", [])):
            q = f"{p}.blocks[{k}]"
            if b.get("type") == "details":
                continue
            for f in ("text", "title", "caption"):
                for n, para in enumerate(re.split(r"\n\s*\n", str(b.get(f) or ""))):
                    add(f"{q}.{f}", para, f == "text")
            for n, it in enumerate(b.get("items", [])):
                if isinstance(it, str):
                    add(f"{q}.items[{n}]", it)
                else:
                    add(f"{q}.items[{n}].title", it.get("title"), b["type"] != "steps")
                    add(f"{q}.items[{n}].text", it.get("text"))
            for n, col in enumerate(b.get("columns", [])):
                add(f"{q}.columns[{n}]", col, False)
            for r, row in enumerate(b.get("rows", [])):
                for n, cell in enumerate(row):
                    add(f"{q}.rows[{r}][{n}]", cell, False)
            for side in ("before", "after"):
                add(f"{q}.{side}.caption", (b.get(side) or {}).get("caption"), False)
    return out


def canvas_warnings(data):
    """권한이 없어 쓰기가 막힌 목업 판: 누르기 전에 막힌 것과 갈 곳이 화면 글에 보이는가(#162).
    shortcut: 제목·메모의 낱말이나 화면의 「권한이 없습니다」로만 막힌 판을 안다. 캡처 판(images)과 남긴 쓰기 버튼의 실패 안내는 못 보므로 canvas reference 점검 항목으로 사람이 본다."""
    w, before = [], {b.get("before") for b in data["boards"]}
    for i, b in enumerate(data["boards"]):
        now = b["title"].startswith("지금") or b["id"] in before and not b.get("before")
        if b.get("kind") != "mockup" or now:  # 「지금」 판은 고치기 전 모습이라 뺀다
            continue
        text = html.unescape(re.sub(r"<style.*?</style>|<[^>]+>", " ", b.get("html", ""), flags=re.S))
        if not re.search(BLOCKED, "\n".join([b["title"], *(n["text"] for n in b.get("notes", []))])) and not re.search(NO_AUTH, text):
            continue
        lack = [name for name, rx in (("막힌 것", NOTICE), ("갈 곳", WAY_OUT)) if not re.search(rx, text)]
        if lack:
            w.append(f"내용(막힌 화면) boards[{i}]: 화면에 {'·'.join(lack)} 안내가 없음 → 누르기 전에 보이게 「등록 권한이 없습니다. 관리자에게 요청하세요」처럼, 쓰기 버튼은 없애거나 눌렀을 때 실패를 알리기")
    return w


def content_warnings(data, kind="report"):
    M, w = CONTENT_MAX, []
    say = lambda rule, path, msg: w.append(f"내용({rule}) {path}: {msg}")
    fs = fields(data, kind)
    # 1. 작업 정보는 본문에서 뺀다(4절 2번). 칸마다 한 줄.
    seen = {}
    for p, t, _ in fs:
        spans = sorted((m.start(), m.end()) for name, rx in WORK for m in re.finditer(rx, t) if name != "파일 경로" or is_path(m.group(0).strip("`")))
        merged = []
        for s, e in spans:  # 겹치는 것(「src/a.kt」와 「a.kt:3」)은 하나로
            if merged and s < merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], e)
            else:
                merged.append([s, e])
        hits = [t[s:e].strip("`") for s, e in merged]
        if hits:
            seen.setdefault(p, []).extend(hits)
    for p, hits in seen.items():
        say("작업 정보", p, f"{', '.join(dict.fromkeys(hits))} → 본문에서 빼고 맨 아래 meta·refs나 details로")
    # 2. 첫 화면(report)
    guide = data.get("guide")
    if kind == "report" and "lead" in data and not data["lead"].strip():  # 빈 문자열은 스키마(minLength)가, 공백만은 여기서
        say("첫 화면", "lead", "공백뿐 → 결론 한 문장")
    if kind == "report" and not guide:
        lead = data.get("lead") or ""  # 없으면 스키마 오류(필수)
        if len(sentences(lead)) > M["lead 문장"] or len(lead) > M["lead 글자"]:
            say("첫 화면", "lead", f"{len(sentences(lead))}문장 {len(lead)}자 → 한 문장 {M['lead 글자']}자 이하로, 나머지는 summary로")
        n = len(data.get("stats", []))
        lo, hi = M["숫자 카드"]
        if n and not lo <= n <= hi:
            say("첫 화면", "stats", f"숫자 카드 {n}개 → 결론을 받치는 숫자 {lo}~{hi}개만(나머지는 본문 stats 블록이나 표)")
        if len(data.get("summary", [])) > M["요점"]:
            say("첫 화면", "summary", f"요점 {len(data['summary'])}줄 → {M['요점']}줄 이하로, 나머지는 본문 절로")
    # 3. 구조·표(report)
    if kind == "report":
        lo, hi = M["절"]
        n = len(data.get("sections", []))
        if not guide and not lo <= n <= hi:
            say("구조", "sections", f"절 {n}개 → {lo}~{hi}개로({'합치거나 details로 접기' if n > hi else '절 제목만 읽어도 뜻이 전해지게 나누기'})")
        for i, s in enumerate(data.get("sections", [])):
            for k, b in enumerate(s.get("blocks", [])):
                if b.get("type") != "table":
                    continue
                cols, rows = b.get("columns", []), b.get("rows", [])
                why = [f"{len(rows)}행" for _ in [0] if len(rows) > M["표 행"]] + [f"{len(cols)}열" for _ in [0] if len(cols) > M["표 열"]]
                if why:
                    say("표", f"sections[{i}].blocks[{k}]", f"{'·'.join(why)} → {M['표 행']}행·{M['표 열']}열 이하로 핵심만, 나머지는 details")
                elif len(cols) == 2 and (re.sub(r"[`*]", "", str(cols[1])).strip() in KEY_DESC
                                         or rows and sum(len(str(r[-1])) for r in rows) / len(rows) > 25):
                    say("표", f"sections[{i}].blocks[{k}]", "「항목 | 설명」 두 칸 표 → 목록이나 글로")
    if guide:  # 캡처 일부에만 번호 표시(한 항목만 다시 찍은 흔적, #163)
        caps = [(f"sections[{i}].blocks[{k}]", bool(im.get("marks"))) for i, s in enumerate(data.get("sections", [])) for k, b in enumerate(s.get("blocks", []))
                for im in ([b] if b.get("type") == "image" else [b["before"], b["after"]] if b.get("type") == "pair" else [])]
        bare = list(dict.fromkeys(p for p, marked in caps if not marked))
        if bare and any(marked for _, marked in caps):
            say("캡처 번호", "sections", f"번호 표시(marks)가 없는 캡처가 섞임({', '.join(bare)}) → 모든 캡처의 번호 표시·크기·순서를 같게(누를 곳이 없는 결과 화면은 그대로)")
    # 4. 결정
    for i, d in enumerate(data.get("decisions", [])):
        if re.match(r"\s*(?:[A-Za-z]{1,3}\d+[.):]|\d+[.)])\s", d.get("question", "")):
            say("결정", f"decisions[{i}].question", "번호표로 시작 → 사람 말로 묻기(id는 화면에 안 보임)")
        if d.get("recommend") and d["recommend"] not in d.get("options", []):
            say("결정", f"decisions[{i}].recommend", f"{d['recommend']!r}가 options에 없음 → 추천 카드로 강조하려면 options와 같은 글자로")
    # 5. 생성물 티
    lines = [t for p, t, prose in fs if prose and p != "lead"]
    bold = sum(t.lstrip().startswith("**") for t in lines)
    if len(lines) >= 4 and bold / len(lines) > M["굵게 비율"]:
        say("굵게", "$", f"본문 줄 {len(lines)}개 중 {bold}개가 **굵게**로 시작 → 결론 한 곳만 굵게")
    groups = {}
    for p, t, _ in fs:
        m = re.match(r"(sections|items)\[\d+\]", p)
        if m:
            groups.setdefault(m.group(0), set()).update(x for x in re.findall(ABBR, t) if x not in ABBR_OK)
    for g, toks in groups.items():
        if len(toks) > M["약어·코드"]:
            say("쉬운 말", g, f"영어 약어·코드 {len(toks)}종({', '.join(sorted(toks)[:4])}…) → 쉬운 말로, 개발자용 설명은 details로")
    # 6. 한국어 글투(경고만). 긴 문장·「~를 통해」·「것이다」는 사람 글에 더 많아 보지 않는다
    text = "\n".join(t for _, t, _ in fs)
    n = len(re.findall(CONTRAST, text))
    if n >= M["대비 문형"]:
        say("글투·대비", "$", f"「A가 아니라 B」「A라기보다 B」 {n}번 → B만 바로 말하기")
    n = len(re.findall(COMMA, text))
    if n >= M["어미 뒤 쉼표"]:
        say("글투·쉼표", "$", f"「-고,」「-며,」「-지만,」 쉼표 {n}번 → 문장을 나누거나 쉼표를 빼기")
    sk = [s.get("title", "") for s in data.get("sections", []) if s.get("title", "").strip() in SKELETON]
    if len(sk) >= M["뼈대 제목"]:
        say("글투·뼈대", "sections", f"절 제목 {'·'.join(sk)} → 그 절의 결론을 제목으로")
    for p, t, _ in fs:
        for rule, rx in TONE:
            m = re.search(rx, t)
            if m:
                say(f"글투·{rule}", p, f"「{m.group(0)}」 → {'바로 내용으로' if rule == '예고' else '근거 숫자나 사실로' if rule == '부풀림' else '기호 빼고 글로'}")
    return w


def selftest():
    ok = {"title": "t", "lead": "한 문장 결론.", "stats": [{"value": "1", "title": "a"}, {"value": "2", "title": "b"}],
          "sections": [{"title": f"절 {i}", "blocks": [{"type": "text", "text": "글."}]} for i in range(4)]}
    assert content_warnings(ok) == [], content_warnings(ok)
    bad = dict(ok, lead="두 문장. 결론.", sections=ok["sections"][:1])
    w = content_warnings(bad)
    assert any(x.startswith("내용(첫 화면) lead:") for x in w) and any(x.startswith("내용(구조) sections:") for x in w), w
    assert content_warnings(dict(bad, guide=True)) == []  # 따라 하기 안내는 첫 화면·절 수 규칙을 따르지 않는다
    t = lambda s: content_warnings(dict(ok, summary=[s]))
    for s in ("`a/b/c.py`", "`Foo.kt:247`", "`abc1234`", "`feat/x` 브랜치", "`tickets/x.md`", "2026-01-15에", "`OrderList.js`", "src/OrderList.js", "src/main/Foo"):
        assert any("내용(작업 정보) summary[0]:" in x for x in t(s)), s
    for s in ("0.8초에서 0.1초로", "`ListController`", "1/2 정도", "PC·휴대폰", "읽기/쓰기/지우기 권한", "Vue.js와 Next.js", "Node.js:18 이상",
              "A/B/C 안", "PDF/PNG/JPG 파일만", "iOS/Android/Web 모두", "TCP/IP/UDP"):
        assert t(s) == [], (s, t(s))
    d = dict(ok, decisions=[{"id": "D1", "question": "D1. 위치", "options": ["a"], "recommend": "b"}])
    assert [x.split(":")[0] for x in content_warnings(d)] == ["내용(결정) decisions[0].question", "내용(결정) decisions[0].recommend"]
    assert [x for x in t("`src/a.kt:3`") if "a.kt, " in x] == []  # 같은 파일을 두 번 찍지 않는다
    assert [x.split(":")[0] for x in content_warnings(dict(ok, decisions=[{"id": "D1", "question": "D1: 위치", "options": ["a"]}]))] == ["내용(결정) decisions[0].question"]
    for q in ("3·4월 중 언제 할까", "10:00에 배포할까", "3: 2 비율로 나눌까"):
        assert content_warnings(dict(ok, decisions=[{"id": "D1", "question": q, "options": ["a"]}])) == [], q
    w = lambda **k: [x.split(":")[0] for x in content_warnings(dict(ok, **k))]
    assert w(stats=ok["stats"] * 3) == ["내용(첫 화면) stats"] and w(summary=["가."] * 5) == ["내용(첫 화면) summary"]
    tbl = lambda cols, rows: dict(ok, sections=ok["sections"][:3] + [{"title": "표", "blocks": [{"type": "table", "columns": cols, "rows": rows}]}])
    assert w(**tbl(["a"], [["1"]] * 9)) == w(**tbl(list("abcde"), [list("12345")])) == w(**tbl(["항목", "설명"], [["a", "b"]])) == ["내용(표) sections[3].blocks[0]"]
    assert w(**tbl(list("abcd"), [list("1234")] * 8)) == []
    assert w(sections=[dict(s, blocks=[{"type": "text", "text": "**글.**"}]) for s in ok["sections"]]) == ["내용(굵게) $"]
    assert w(sections=[dict(s, blocks=[{"type": "text", "text": "API DB SQS TTL CSV `a` `b`"}]) for s in ok["sections"]]) == [f"내용(쉬운 말) sections[{i}]" for i in range(4)]
    c = {"title": "t", "items": [{"id": "1", "title": "a", "why": "`x/y/z.ts` 때문"}], "decisions": []}
    assert content_warnings(c, "compare") == ["내용(작업 정보) items[0].why: x/y/z.ts → 본문에서 빼고 맨 아래 meta·refs나 details로"]
    # 한국어 글투: 걸리는 것과 정상(대비 2번, 어미 뒤 쉼표 5번, 「~를 통해」「것이다」, 뼈대 제목 하나)
    txt = lambda *s: dict(ok, sections=[dict(ok["sections"][i], blocks=[{"type": "text", "text": x}]) for i, x in enumerate(s)] + ok["sections"][len(s):])
    assert w(**txt("내용이 아니라 횟수다.", "귀찮음이라기보다 피로다.", "기능이 아니라 묶음이다.")) == ["내용(글투·대비) $"]
    assert w(**txt("많고, 겹치며, 다르지만, 받고, 읽으며, 그리고 끈다.", "보고, 끈다.")) == ["내용(글투·쉼표) $"]
    assert w(**txt("이 절에서는 원인을 본다.", "매우 중요한 변화다.", "✅ 끝냈다.")) == ["내용(글투·예고) sections[0].blocks[0].text", "내용(글투·부풀림) sections[1].blocks[0].text", "내용(글투·기호) sections[2].blocks[0].text"]
    assert w(sections=[dict(s, title=x) for s, x in zip(ok["sections"], ["개요", "배경", "무엇을 바꾸나", "언제"])]) == ["내용(글투·뼈대) sections"]
    fine = txt("화면이 아니라 조회다. 길이가 아니라 시점이다.", "지표를 통해 볼 것이다.", "많고, 겹치며, 다르지만, 받고, 읽으며 끈다.")
    assert w(sections=[dict(s, title=x) for s, x in zip(fine["sections"], ["결론", "왜", "어떻게", "언제"])]) == []
    # 막힌 화면(canvas, #162): 막힌 것·갈 곳이 둘 다 보이면 없음, 막힌 화면이 아니면 없음
    m = lambda h, t="바뀐 뒤 · 권한 없음", **k: dict({"id": "b", "title": t, "kind": "mockup", "html": h}, **k)
    cw = lambda *b: [x.split(" 안내가")[0].split("화면에 ")[1] for x in canvas_warnings({"boards": list(b)})]
    for s in ("등록 권한이 필요합니다. 관리자에게 요청하세요", "관리자만 등록할 수 있습니다. 관리자에게 요청하세요", "권한이&nbsp;없습니다. 운영팀으로 연락해 주세요"):
        assert cw(m(s)) == [], s
    assert cw(m("<button>등록</button>")) == ["막힌 것·갈 곳"] and cw(m("권한이 없습니다. 고객에게 보낸 쿠폰", "쿠폰")) == ["갈 곳"]
    for x in (m("주문번호 (읽기 전용) <button>저장</button>", "주문"), m("<td>권한 없음</td>", "직원 목록"), m("<b>목록</b>", "목록", notes=[{"tone": "info", "text": "권한 없이도 볼 수 있다. 권한이 없으면 메뉴를 숨긴다"}]), m("<b>목록</b>", "지금 · 권한 없음")):
        assert cw(x) == [], x
    chain = [m("x", "목록", id="a"), m("<button>등록</button>", id="b", before="a"), m("권한이 없습니다. 관리자에게 요청하세요", id="c", before="b")]
    assert cw(*chain) == ["막힌 것·갈 곳"]  # 가운데 판도 「바뀐 뒤」다
