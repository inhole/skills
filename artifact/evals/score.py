#!/usr/bin/env python3
"""evals 채점(표준 라이브러리만). README 참고.

  python3 evals/score.py                      이 스킬로 fixtures를 렌더하고 채점
  python3 evals/score.py --skill <폴더>       다른 판(예: origin/main 스냅숏)의 render.py로 같은 채점
  python3 evals/score.py --save <폴더>        렌더 출력(<fixture>.log)을 남긴다
  python3 evals/score.py --logs <폴더>        남긴 출력만 다시 채점(렌더 안 함)
  python3 evals/score.py --agent <폴더>       에이전트 층: <폴더>/<입력>.json(에이전트가 쓴 data.json)을 inputs/answers.json으로 채점
  python3 evals/score.py --agent <폴더> --plain   스킬 없음 갈래: <폴더>/<입력>.md(마크다운)를 글 단위 칸만 채점
  python3 evals/score.py --triggers <폴더>    트리거 시험: <폴더>/<id>-<회차>.jsonl(claude -p stream-json 기록)을 triggers.json과 맞춤
  python3 evals/score.py --selftest
종료: 0 모두 잡고 헛경고 0, 1 놓침이나 헛경고 있음.
"""
import argparse, contextlib, io, json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
LINE = re.compile(r"^(?:경고: 내용\((?P<rule>[^)]+)\) (?P<p1>\S+):|데이터 오류: (?P<p2>[^\s:]+):)")


def parse(text):
    """출력 → [(rule, path)]. 내용 경고와 데이터 오류(rule 「스키마」)만."""
    out = []
    for ln in text.splitlines():
        m = LINE.match(ln.strip())
        if m:
            out.append((m["rule"], m["p1"]) if m["rule"] else ("스키마", m["p2"]))
    return out


def under(path, top):
    """path가 top과 같거나 top의 자손인가."""
    return path == top or (top != "$" and path.startswith(top) and path[len(top)] in ".[")


def score(defects, found):
    """→ (잡은 id, 놓친 id, 헛경고). 경고 하나는 항목 하나만 잡는다. 심은 칸 안쪽을 또 짚은 줄(같은 결함의 두 번째 줄)은 헛경고가 아니다."""
    left, caught, missed = list(found), [], []
    for d in defects:
        hit = next((w for w in left if w[0] == d["rule"] and under(d["path"], w[1])), None)
        if hit:
            left.remove(hit)
            caught.append(d["id"])
        else:
            missed.append(d["id"])
    return caught, missed, [w for w in left if not any(w[0] == d["rule"] and under(w[1], d["path"]) for d in defects)]


def run(skill, name, kind, tmp):
    path = os.path.join(HERE, "fixtures", name)
    render = [sys.executable, os.path.join(skill, "render.py")]
    cmd = render + (["compare", "--screens", path] if kind == "screens" else [kind, path, "--canvas-out" if kind == "canvas" else "-o", os.path.join(tmp, name + ".html")])
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout + r.stderr + f"\n종료 {r.returncode}\n"


def machine(a):
    exp = json.load(open(os.path.join(HERE, "expected.json"), encoding="utf-8"))["fixtures"]
    total = caught_n = fp = 0
    bad = False
    with tempfile.TemporaryDirectory() as tmp:
        for name, f in exp.items():
            if a.logs:
                text = open(os.path.join(a.logs, name + ".log"), encoding="utf-8").read()
            else:
                text = run(a.skill, name, f["kind"], tmp)
                if a.save:
                    os.makedirs(a.save, exist_ok=True)
                    open(os.path.join(a.save, name + ".log"), "w", encoding="utf-8").write(text)
            caught, missed, extra = score(f["defects"], parse(text))
            n = len(f["defects"])
            if "exit" in f:  # 렌더 종료 코드도 한 항목(데이터 오류는 2, 렌더돼야 하면 0)
                m = re.search(r"^종료 (\d+)$", text, re.M)
                got, n = m.group(1) if m else "?", n + 1
                (caught.append("EXIT") if got == str(f["exit"]) else missed.append(f"EXIT({got}≠{f['exit']})"))
            total, caught_n, fp = total + n, caught_n + len(caught), fp + len(extra)
            bad |= bool(missed or extra)
            print(f"{name}: {len(caught)}/{n}" + (f" 놓침 {','.join(missed)}" if missed else "")
                  + (f" 헛경고 {len(extra)}: " + "; ".join(f"{r} {p}" for r, p in extra) if extra else ""))
    print(f"합계 recall {caught_n}/{total}, 헛경고 {fp}")
    return 1 if bad else 0


NUM = re.compile(r"\d+(?:\.\d+)?")
SKIP_KEYS = {"id", "tone", "type", "src", "src_phone", "x", "y", "w", "h"}


UNIT = re.compile(r"(\d+(?:\.\d+)?)\s*(천만|만|천)(?:\s*(\d)\s*천)?")


def numbers(text):
    """글 → 숫자 집합(천 단위 쉼표를 뺀 글자 그대로). 「10만」「4만 8천」「1천만」 같은 금액은 값(100000·48000·10000000)으로 바꾼다
    (그대로 두면 「10만 원 예시」의 10이 원자료의 10%와 겹쳐 못 잡는다).
    shortcut: 한 자리 정수(0~9)는 「1단계·두 번째」처럼 흔해 뺀다. 지어낸 한 자리 숫자는 못 잡는다. 헛잡음이 줄면 기준을 낮춘다."""
    t = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", text)
    vals = set()
    def unit(m):
        v = float(m[1]) * {"천만": 10**7, "만": 10**4, "천": 10**3}[m[2]] + int(m[3] or 0) * 1000
        vals.add(f"{v:g}" if v != int(v) else str(int(v)))
        return " "
    t = UNIT.sub(unit, t)
    return vals | {x for x in NUM.findall(t) if not (x.isdigit() and int(x) < 10)}


def strings(x):
    """data.json 칸 값의 글만 이어 붙인다(id·tone·좌표 같은 칸 이름·값은 뺀다)."""
    if isinstance(x, str):
        return x
    if isinstance(x, (int, float)) and not isinstance(x, bool):  # stats[].value는 숫자도 된다
        return str(x)
    if isinstance(x, list):
        return "\n".join(strings(v) for v in x)
    if isinstance(x, dict):
        return "\n".join(strings(v) for k, v in x.items() if k not in SKIP_KEYS)
    return ""


def meaning(src, body, ans):
    """의미 보존 → (원자료에 없는데 생긴 숫자, 본문에서 빠진 keep). keep 항목이 목록이면 그중 하나만 있으면 된다."""
    alts = lambda x: x if isinstance(x, list) else [x]
    new = sorted(numbers(body) - numbers(src) - numbers(" ".join(str(x) for x in ans.get("derived_ok", []))))
    gone = ["|".join(alts(k)) for k in ans.get("keep", []) if not any(w in body for w in alts(k))]
    return new, gone


def agent(a):
    """에이전트가 쓴 결과 채점. data.json(<입력>.json): 렌더 종료 코드, 내용 경고 수, 정답 항목, 금지 문자열, 의미 보존, 출력 크기.
    --plain이면 스킬 없이 쓴 마크다운(<입력>.md): 글 단위 칸(정답 핵심어·금지 문자열·의미 보존)만, 첫 화면은 첫 「## 」 앞.
    정답 칸은 「글 x/y」(두 갈래 같은 분모, none과 비교는 이것만)와 「형식 x/y」(guide·단계 수, data.json에만)로 나눠 적는다."""
    answers = json.load(open(os.path.join(HERE, "inputs", "answers.json"), encoding="utf-8"))
    alts = lambda x: x if isinstance(x, list) else [x]  # 정답 칸의 목록은 「이 중 하나」(동의어·바로잡은 숫자)
    rc_all = 0
    print("입력 | 렌더 | 내용 경고 | 정답 | 금지 문자열 | 의미 보존 | 글자")
    with tempfile.TemporaryDirectory() as tmp:
        for name, ans in answers.items():
            path = os.path.join(a.agent, name + (".md" if a.plain else ".json"))
            if not os.path.isfile(path):
                print(f"{name} | 결과 파일 없음 | - | - | - | - | -")
                rc_all = 1
                continue
            text = open(path, encoding="utf-8").read()
            src = open(os.path.join(HERE, "inputs", name + ".md"), encoding="utf-8").read()
            need, form = [], []
            if a.plain:
                rc, warns = "-", "-"
                first = lead = re.split(r"^## ", text, maxsplit=1, flags=re.M)[0]
                titles_l = re.findall(r"^#{2,3} (.+)$", text, re.M)
                body, titles, recs = text, " ".join(titles_l), [first]
            else:
                r = subprocess.run([sys.executable, os.path.join(SKILL, "render.py"), "report", path, "-o", os.path.join(tmp, name + ".html")],
                                   capture_output=True, text=True)
                rc, warns = r.returncode, len([ln for ln in r.stdout.splitlines() if ln.startswith("경고: 내용(")])
                data = json.loads(text)
                first = "\n".join(str(x) for x in [data.get("title"), data.get("lead"), *(strings(x) for x in data.get("stats", [])),
                                                    *data.get("summary", []), *(strings(x) for x in data.get("decisions", []))])  # 칸마다 한 줄
                lead = data.get("lead") or ""
                kept = {k: v for k, v in data.items() if k not in ("meta", "refs", "footer")}  # 맨 아래 「참고」·details는 허용된 자리
                kept["sections"] = [dict(s, blocks=[b for b in s.get("blocks", []) if b.get("type") != "details"]) for s in data.get("sections", [])]
                body = strings(kept)
                titles_l = [s.get("title", "") for s in data.get("sections", [])]
                titles = " ".join(titles_l)
                recs = [d.get("recommend", "") for d in data.get("decisions", [])]
                if ans.get("guide"):
                    form.append(("guide: true", data.get("guide") is True))
                if ans.get("steps_max"):
                    steps = [i for s in data.get("sections", []) for b in s.get("blocks", []) if b.get("type") == "steps" for i in b.get("items", [])]
                    form.append((f"단계 {ans['steps_max']}개 이하(지금 {len(steps)})", 0 < len(steps) <= ans["steps_max"]))
            need += [("첫 화면 " + "|".join(alts(n)), any(w in first for w in alts(n))) for n in ans.get("first_screen", [])]
            need += [("결론 핵심어 " + "|".join(alts(k)), any(w in lead for w in alts(k))) for k in ans.get("lead_keywords", [])]
            if ans.get("recommend"):  # 추천 글에 이 낱말 중 하나
                need.append(("추천 " + "|".join(ans["recommend"]), any(w in x for w in ans["recommend"] for x in recs)))
            need += [("절 제목에 " + "|".join(alts(w)), any(x in titles for x in alts(w))) for w in ans.get("section_words", [])]
            # outline_keep: 첫 화면·절 제목(--outline이 보여 주는 글)에 남아야 할 조건. 「A+B」는 한 칸(줄)에 A와 B가 함께.
            lines = (first + "\n" + "\n".join(titles_l)).splitlines()
            has = lambda alt: any(all(p in ln for p in alt.split("+")) for ln in lines)
            need += [("첫 화면·제목에 " + "|".join(alts(k)), any(has(x) for x in alts(k))) for k in ans.get("outline_keep", [])]
            ok = sum(v for _, v in need)
            banned = [s for s in ans.get("forbidden", []) if s in body]
            new, gone = meaning(src, body, ans)
            miss = [k for k, v in need + form if not v]
            score_s = f"글 {ok}/{len(need)}" + (f" · 형식 {sum(v for _, v in form)}/{len(form)}" if form else "")
            keep = f"새 숫자 {len(new)}{' ' + ','.join(new) if new else ''} · 빠진 조건 {len(gone)}{' ' + ','.join(gone) if gone else ''}"
            print(f"{name} | {'종료 ' + str(rc) if rc != '-' else '-'} | {warns} | {score_s}{' 빠짐: ' + ', '.join(miss) if miss else ''} | "
                  f"{len(banned)}{' ' + ', '.join(banned) if banned else ''} | {keep} | {len(text)}")
            rc_all |= 1 if (rc not in (0, "-") or miss or banned or new or gone) else 0
    return rc_all


def first_skill(path):
    """claude -p --output-format stream-json --verbose 기록 → 처음 부른 스킬 이름(없으면 「없음」). 플러그인 접두어(a:b)는 뗀다."""
    for ln in open(path, encoding="utf-8"):
        try:
            ev = json.loads(ln)
        except json.JSONDecodeError:
            continue
        m = ev.get("message")  # permission_denied 같은 system 이벤트는 message가 문자열
        for c in (m.get("content") or [] if isinstance(m, dict) else []):
            if isinstance(c, dict) and c.get("type") == "tool_use" and c.get("name") == "Skill":
                return str((c.get("input") or {}).get("skill", "?")).split(":")[-1]
    return "없음"


def triggers(a):
    """트리거 시험: <폴더>/<id>-<회차>.jsonl 기록을 evals/triggers.json 기대값과 맞춘다.
    대상 호출 = artifact를 기대한 요청에서 artifact를 부름. 혼선 = artifact를 기대했는데 다른 스킬, 또는 다른 것을 기대했는데 artifact."""
    cases = json.load(open(os.path.join(HERE, "triggers.json"), encoding="utf-8"))["cases"]
    rows, hit = {}, {"대상 호출": [0, 0], "혼선": [0, 0]}
    for c in cases:
        logs = sorted(f for f in os.listdir(a.triggers) if re.fullmatch(re.escape(c["id"]) + r"-\d+\.jsonl", f))
        got = [first_skill(os.path.join(a.triggers, f)) for f in logs]
        rows.setdefault(c["group"], []).append((c["id"], c["expect"], got))
        for g in got:
            if c["expect"] == "artifact":
                hit["대상 호출"][0] += g == "artifact"
                hit["대상 호출"][1] += 1
            hit["혼선"][0] += (g not in ("artifact", "없음")) if c["expect"] == "artifact" else g == "artifact"
            hit["혼선"][1] += 1
    for group, rs in rows.items():
        print(f"[{group}]")
        for i, exp, got in rs:
            print(f"  {i} 기대 {exp}: {', '.join(got) or '기록 없음'}")
    print(f"대상 호출 {hit['대상 호출'][0]}/{hit['대상 호출'][1]}, 혼선 {hit['혼선'][0]}/{hit['혼선'][1]}")
    empty = sorted(f for f in os.listdir(a.triggers) if f.endswith(".jsonl") and not os.path.getsize(os.path.join(a.triggers, f)))
    if empty:
        print(f"실패: 빈 기록 {len(empty)}개(claude -p 실패) {', '.join(empty[:5])}")
    if not hit["혼선"][1]:
        print(f"실패: {a.triggers}에 기록이 없다(<id>-<회차>.jsonl)")
    return 1 if empty or not hit["혼선"][1] else 0


def selftest():
    found = parse("경고: 내용(작업 정보) sections[0].blocks[0].text: 경로\n데이터 오류: items[0].acceptence: 모르는 칸\n"
                  "경고: 내용(굵게) $: 대부분 굵게\n경고: 빈 캡처 의심 a.png\n렌더하지 않음: x 오류 1개")
    assert found == [("작업 정보", "sections[0].blocks[0].text"), ("스키마", "items[0].acceptence"), ("굵게", "$")], found
    assert under("sections[1].blocks[0]", "sections[1]") and not under("sections[10]", "sections[1]") and not under("lead", "$")
    d = [{"id": "a", "rule": "표", "path": "sections[0].blocks[0]"}, {"id": "b", "rule": "표", "path": "sections[0].blocks[1]"}]
    assert score(d, [("표", "sections[0]")]) == (["a"], ["b"], [])  # 경고 하나는 항목 하나만
    assert score(d[:1], [("표", "sections[0].blocks[0]"), ("표", "sections[0].blocks[0].rows")]) == (["a"], [], [])  # 같은 결함 두 줄
    assert score(d, [("구조", "sections[0].blocks[0]")]) == ([], ["a", "b"], [("구조", "sections[0].blocks[0]")])  # rule이 달라야 잡은 것 아님
    # 의미 보존: 좋은/나쁜 쌍. 나쁜 쪽만 「새 숫자」·「빠진 조건」이 나와야 한다
    src = "지난 3주 동안 갱신 4,870건 중 212건이 해지됐다. 하루 뒤 한 번 더 시도한다. 결제 후 7일 안이면 전액 환불."
    ans = {"keep": [["212"], ["7일", "일주일"]], "derived_ok": ["1,270만"]}
    good = strings({"lead": "212건이 해지됐다.", "summary": ["결제 후 일주일 안이면 전액", "1년에 약 1,270만 원"], "stats": [{"value": "4,870건", "tone": "ok"}]})
    bad = strings({"lead": "212건이 해지됐다.", "summary": ["앞으로 약 2,300건이 더 위험하다", "갱신 4870건 중 4.4%"]})
    assert meaning(src, good, ans) == ([], []), meaning(src, good, ans)
    assert meaning(src, bad, ans) == (["2300", "4.4"], ["7일|일주일"]), meaning(src, bad, ans)
    assert numbers("1단계 03:00:01 1,060만 원 87%") == {"10600000", "87"}
    assert "212" in strings({"stats": [{"value": 212, "title": "해지", "tone": "warn"}], "guide": True})  # 숫자 값은 글로, bool은 뺀다
    assert "True" not in strings({"guide": True})
    assert numbers("10만 원 내고 4만 8천 원, 1천만 원대, 10%") == {"100000", "48000", "10000000", "10"}
    assert meaning("10% 이하면 전액", "예: 10만 원 내고 10% 들으면 전액", {}) == (["100000"], [])  # 10%와 겹쳐도 금액은 잡는다
    with tempfile.TemporaryDirectory() as tmp:
        log = os.path.join(tmp, "a-1.jsonl")
        open(log, "w").write('{"type":"system"}\n{"message":{"content":[{"type":"tool_use","name":"Read","input":{}}]}}\n'
                             '{"message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"plug:artifact"}}]}}\n')
        assert first_skill(log) == "artifact"
        open(log, "w").write('{"type":"system","subtype":"permission_denied","message":"거부"}\n{"message":{"content":[{"type":"text","text":"x"}]}}\n')
        assert first_skill(log) == "없음"
        e = os.path.join(tmp, "e"); os.mkdir(e)
        q = lambda: triggers(argparse.Namespace(triggers=e))
        with contextlib.redirect_stdout(io.StringIO()):
            assert q() == 1  # 기록 0개는 실패
            open(os.path.join(e, "n1-1.jsonl"), "w").close()
            assert q() == 1  # 빈 기록도 실패
            open(os.path.join(e, "n1-1.jsonl"), "w").write('{"message":{"content":[]}}\n')
            assert q() == 0
    print("score selftest 통과")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--skill", default=SKILL)
    ap.add_argument("--save")
    ap.add_argument("--logs")
    ap.add_argument("--agent")
    ap.add_argument("--plain", action="store_true", help="--agent와 함께: 스킬 없이 쓴 마크다운(<입력>.md) 채점")
    ap.add_argument("--triggers", help="트리거 시험 기록 폴더(<id>-<회차>.jsonl)")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    sys.exit(selftest() if a.selftest else agent(a) if a.agent else triggers(a) if a.triggers else machine(a))
