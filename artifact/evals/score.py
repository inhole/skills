#!/usr/bin/env python3
"""evals 채점(표준 라이브러리만). README 참고.

  python3 evals/score.py                      이 스킬로 fixtures를 렌더하고 채점
  python3 evals/score.py --skill <폴더>       다른 판(예: origin/main 스냅숏)의 render.py로 같은 채점
  python3 evals/score.py --save <폴더>        렌더 출력(<fixture>.log)을 남긴다
  python3 evals/score.py --logs <폴더>        남긴 출력만 다시 채점(렌더 안 함)
  python3 evals/score.py --agent <폴더>       에이전트 층: <폴더>/<입력>.json(에이전트가 쓴 data.json)을 inputs/answers.json으로 채점
  python3 evals/score.py --selftest
종료: 0 모두 잡고 헛경고 0, 1 놓침이나 헛경고 있음.
"""
import argparse, json, os, re, subprocess, sys, tempfile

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
    cmd = render + (["compare", "--screens", path] if kind == "screens" else [kind, path, "-o", os.path.join(tmp, name + ".html")])
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout + r.stderr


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
            total, caught_n, fp = total + len(f["defects"]), caught_n + len(caught), fp + len(extra)
            bad |= bool(missed or extra)
            print(f"{name}: {len(caught)}/{len(f['defects'])}" + (f" 놓침 {','.join(missed)}" if missed else "")
                  + (f" 헛경고 {len(extra)}: " + "; ".join(f"{r} {p}" for r, p in extra) if extra else ""))
    print(f"합계 recall {caught_n}/{total}, 헛경고 {fp}")
    return 1 if bad else 0


def agent(a):
    """에이전트가 쓴 data.json 채점: 렌더 종료 코드, 내용 경고 수(이 스킬의 검사기), 정답 항목·금지 문자열, 출력 크기."""
    answers = json.load(open(os.path.join(HERE, "inputs", "answers.json"), encoding="utf-8"))
    rc_all = 0
    print("입력 | 렌더 | 내용 경고 | 정답 | 금지 문자열 | data.json 글자")
    with tempfile.TemporaryDirectory() as tmp:
        for name, ans in answers.items():
            path = os.path.join(a.agent, name + ".json")
            if not os.path.isfile(path):
                print(f"{name} | 결과 파일 없음 | - | - | - | -")
                rc_all = 1
                continue
            r = subprocess.run([sys.executable, os.path.join(SKILL, "render.py"), "report", path, "-o", os.path.join(tmp, name + ".html")],
                               capture_output=True, text=True)
            text = open(path, encoding="utf-8").read()
            data = json.loads(text)
            first = " ".join(str(x) for x in [data.get("title"), data.get("lead"), json.dumps(data.get("stats", []), ensure_ascii=False),
                                               " ".join(data.get("summary", [])), json.dumps(data.get("decisions", []), ensure_ascii=False)])
            body = {k: v for k, v in data.items() if k not in ("meta", "refs", "footer")}  # 맨 아래 「참고」·details는 허용된 자리
            body["sections"] = [dict(s, blocks=[b for b in s.get("blocks", []) if b.get("type") != "details"]) for s in data.get("sections", [])]
            body = json.dumps(body, ensure_ascii=False)
            alts = lambda x: x if isinstance(x, list) else [x]  # 정답 칸의 목록은 「이 중 하나」(동의어·바로잡은 숫자)
            need = [("첫 화면 " + "|".join(alts(n)), any(w in first for w in alts(n))) for n in ans.get("first_screen", [])]
            need += [("결론 핵심어 " + "|".join(alts(k)), any(w in (data.get("lead") or "") for w in alts(k))) for k in ans.get("lead_keywords", [])]
            if ans.get("recommend"):  # 추천 글에 이 낱말 중 하나
                recs = [d.get("recommend", "") for d in data.get("decisions", [])]
                need.append(("추천 " + "|".join(ans["recommend"]), any(w in x for w in ans["recommend"] for x in recs)))
            if ans.get("guide"):
                need.append(("guide: true", data.get("guide") is True))
            if ans.get("steps_max"):
                steps = [i for s in data.get("sections", []) for b in s.get("blocks", []) if b.get("type") == "steps" for i in b.get("items", [])]
                need.append((f"단계 {ans['steps_max']}개 이하(지금 {len(steps)})", 0 < len(steps) <= ans["steps_max"]))
            titles = " ".join(s.get("title", "") for s in data.get("sections", []))
            need += [("절 제목에 " + "|".join(alts(w)), any(x in titles for x in alts(w))) for w in ans.get("section_words", [])]
            ok = sum(v for _, v in need)
            banned = [s for s in ans.get("forbidden", []) if s in body]
            warns = len([ln for ln in r.stdout.splitlines() if ln.startswith("경고: 내용(")])
            miss = [k for k, v in need if not v]
            print(f"{name} | 종료 {r.returncode} | {warns} | {ok}/{len(need)}{' 빠짐: ' + ', '.join(miss) if miss else ''} | "
                  f"{len(banned)}{' ' + ', '.join(banned) if banned else ''} | {len(text)}")
            rc_all |= 1 if (r.returncode or miss or banned) else 0
    return rc_all


def selftest():
    found = parse("경고: 내용(작업 정보) sections[0].blocks[0].text: 경로\n데이터 오류: items[0].acceptence: 모르는 칸\n"
                  "경고: 내용(굵게) $: 대부분 굵게\n경고: 빈 캡처 의심 a.png\n렌더하지 않음: x 오류 1개")
    assert found == [("작업 정보", "sections[0].blocks[0].text"), ("스키마", "items[0].acceptence"), ("굵게", "$")], found
    assert under("sections[1].blocks[0]", "sections[1]") and not under("sections[10]", "sections[1]") and not under("lead", "$")
    d = [{"id": "a", "rule": "표", "path": "sections[0].blocks[0]"}, {"id": "b", "rule": "표", "path": "sections[0].blocks[1]"}]
    assert score(d, [("표", "sections[0]")]) == (["a"], ["b"], [])  # 경고 하나는 항목 하나만
    assert score(d[:1], [("표", "sections[0].blocks[0]"), ("표", "sections[0].blocks[0].rows")]) == (["a"], [], [])  # 같은 결함 두 줄
    assert score(d, [("구조", "sections[0].blocks[0]")]) == ([], ["a", "b"], [("구조", "sections[0].blocks[0]")])  # rule이 달라야 잡은 것 아님
    print("score selftest 통과")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--skill", default=SKILL)
    ap.add_argument("--save")
    ap.add_argument("--logs")
    ap.add_argument("--agent")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    sys.exit(selftest() if a.selftest else agent(a) if a.agent else machine(a))
