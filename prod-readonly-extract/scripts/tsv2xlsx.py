#!/usr/bin/env python3
r"""TSV·CSV 여러 개를 시트로 묶어 xlsx 한 파일을 만든다(표준 라이브러리만).

python3 tsv2xlsx.py <out.xlsx> <시트이름>=<file.tsv|file.csv> [...] [--expect <시트이름>=<행 수> ...] [--no-unescape]
python3 tsv2xlsx.py --selftest

- .tsv는 mysql -B 출력으로 본다: \n·\t·\0·\\를 줄바꿈·탭·NUL·\로 되돌리고(--no-unescape면 그대로), NULL은 빈 칸.
- .csv는 RFC 4180(PostgreSQL \copy ... WITH (FORMAT csv, HEADER))으로 읽는다. 따옴표 안 줄바꿈은 한 칸, 빈 칸이 NULL이고 글자 NULL은 글자.
- --expect 명단=N: 그 시트의 데이터 행(머리글 뺀) 수가 N이 아니면 파일을 만들지 않고 종료 코드 1.
- 시트가 1,048,576행(머리글 포함)을 넘거나 셀이 32,767자를 넘으면(Excel 한도) 파일을 만들지 않고 종료 코드 1.
- 첫 줄은 머리글(굵게·옅은 회색 음영), 머리글 고정·자동 필터·열 너비.
- 숫자처럼 보여도 0으로 시작하거나(전화번호·코드) 15자리를 넘으면 글자로 둔다.
- 숫자 셀은 천 단위 쉼표(정수 #,##0, 소수 #,##0.00). 머리글이 연도·년·월·일·year·month·id·번호·코드로 끝나는 열은 쉼표 없이 그대로.
- 어느 칸이 소계·합계·총계·total로 시작하는 행은 통째로 굵게.
- 결과 파일 권한은 600.
"""
import argparse, csv, os, re, sys, zipfile
from xml.sax.saxutils import escape

NUM = re.compile(r"-?(0|[1-9]\d{0,14})(\.\d+)?")
BAD_SHEET = re.compile(r"[:\\/?*\[\]]")
PLAIN_COL = re.compile(r"(연도|년도|년|월|일|year|month|id|번호|코드)$", re.I)  # 쉼표를 붙이지 않는 열
TOTAL = re.compile(r"\s*(소계|합계|총계|total|subtotal)", re.I)
# 스타일 번호(styles.xml cellXfs 순서): 0 기본, 1 머리글, 2 정수, 3 소수, 4 굵게, 5 굵은 정수, 6 굵은 소수
HEAD, INT, DEC, BOLD = 1, 2, 3, 4
MAX_ROWS, MAX_CELL = 1048576, 32767  # Excel 시트 행 수(머리글 포함)·셀 글자 수 한도
UNESC = {"n": "\n", "t": "\t", "0": "\0", "\\": "\\"}


def col(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def cell(ref, v, head, plain=False, bold=False):
    if v == "":
        return ""
    num = not head and NUM.fullmatch(v)
    s = HEAD if head else (DEC if "." in v else INT) + (3 if bold else 0) if num and not plain else BOLD if bold else 0
    style = f' s="{s}"' if s else ""
    if num:
        return f'<c r="{ref}"{style}><v>{v}</v></c>'
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", v)
    return f'<c r="{ref}" t="inlineStr"{style}><is><t xml:space="preserve">{escape(v)}</t></is></c>'


def sheet_xml(rows):
    out = []
    plain = [bool(PLAIN_COL.search(h.strip())) for h in rows[0]] if rows else []
    for r, row in enumerate(rows):
        bold = r > 0 and any(TOTAL.match(v) for v in row)
        cells = "".join(cell(f"{col(c)}{r + 1}", v, r == 0, c < len(plain) and plain[c], bold) for c, v in enumerate(row))
        out.append(f'<row r="{r + 1}">{cells}</row>')
    ncol = max((len(r) for r in rows), default=0)
    view = cols = filt = ""
    if len(rows) > 1 and ncol:  # 머리글 고정·자동 필터·열 너비(긴 줄 기준, 8–50자)
        view = ('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
                '</sheetView></sheetViews>')
        widths = [max((max(map(len, (r[c] if c < len(r) else "").split("\n"))) for r in rows[:200]), default=0) for c in range(ncol)]
        cols = "<cols>" + "".join(f'<col min="{c + 1}" max="{c + 1}" width="{min(max(w * 1.6 + 2, 8), 50):.0f}" customWidth="1"/>'
                                  for c, w in enumerate(widths)) + "</cols>"
        filt = f'<autoFilter ref="A1:{col(ncol - 1)}{len(rows)}"/>'
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'{view}{cols}<sheetData>{"".join(out)}</sheetData>{filt}</worksheet>')


def write(out, sheets):
    names = []
    for name, _ in sheets:
        n = BAD_SHEET.sub("_", name)[:31] or "Sheet"
        base, k = n, 2
        while n in names:
            n = f"{base[:27]} ({k})"; k += 1
        names.append(n)
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rel = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    pkg = "http://schemas.openxmlformats.org/package/2006/relationships"
    doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
    ct += [f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
           for i in range(len(sheets))]
    ct.append("</Types>")
    wb = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook {ns} {rel}><sheets>'
          + "".join(f'<sheet name="{escape(n, {chr(34): "&quot;"})}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(names))
          + "</sheets></workbook>")
    wbrels = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{pkg}">'
              + "".join(f'<Relationship Id="rId{i + 1}" Type="{doc}/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(sheets)))
              + f'<Relationship Id="rId{len(sheets) + 1}" Type="{doc}/styles" Target="styles.xml"/></Relationships>')
    styles = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet {ns}>'
              '<fonts count="2"><font><sz val="11"/></font><font><b/><sz val="11"/></font></fonts>'
              '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
              '<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>'
              '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
              '<cellXfs count="7"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/>'
              '<xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/>'
              '<xf numFmtId="3" fontId="1" applyNumberFormat="1" applyFont="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs>'
              '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "".join(ct))
        z.writestr("_rels/.rels", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{pkg}">'
                   f'<Relationship Id="rId1" Type="{doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", wb)
        z.writestr("xl/_rels/workbook.xml.rels", wbrels)
        z.writestr("xl/styles.xml", styles)
        for i, (_, rows) in enumerate(sheets):
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", sheet_xml(rows))
    os.chmod(out, 0o600)
    return names


def read_tsv(path, unescape=True):
    """mysql -B 출력: 값 안 줄바꿈·탭·\\는 \\n·\\t·\\\\로 오므로 한 줄 = 한 행. NULL은 빈 칸."""
    def val(v):
        if v == "NULL":
            return ""
        return re.sub(r"\\([nt0\\])", lambda m: UNESC[m.group(1)], v) if unescape else v
    with open(path, encoding="utf-8", newline="") as f:
        lines = f.read().split("\n")  # \n에서만 나눈다: -B는 \r을 이스케이프하지 않아 값 안 CRLF가 그대로 온다
    if lines[-1] == "":
        lines.pop()
    return [[val(v) for v in line.split("\t")] for line in lines]


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return [row or [""] for row in csv.reader(f)]  # 한 열의 빈 값(NULL)도 한 행


def read(path, unescape=True):
    return read_csv(path) if path.lower().endswith(".csv") else read_tsv(path, unescape)


def problems(sheets, expect):
    """만들기 전에 멈출 이유 목록: 행 수 기대값 불일치, Excel 한도 초과."""
    out = []
    for name, n in expect.items():
        rows = dict(sheets).get(name)
        if rows is None:
            out.append(f"{name}: --expect에 쓴 시트가 없음")
        elif not rows:
            out.append(f"{name}: 머리글도 없음(빈 결과, mysql -B는 0건이면 머리글을 찍지 않음) → 0건이면 엑셀 없이 건수만 보고")
        elif len(rows) - 1 != n:
            out.append(f"{name}: 기대 {n}행, 실제 {max(len(rows) - 1, 0)}행")
    for name, rows in sheets:
        if len(rows) > MAX_ROWS:
            out.append(f"{name}: {len(rows)}행(머리글 포함)이 Excel 한도 {MAX_ROWS:,}행을 넘음 → 기간·구분으로 시트를 나눈다")
        for r, row in enumerate(rows):
            for c, v in enumerate(row):
                n = len(v.encode("utf-16-le")) // 2  # Excel 한도는 UTF-16 단위(이모지는 2)
                if n > MAX_CELL:
                    out.append(f"{name}!{col(c)}{r + 1}: {n:,}자가 셀 한도 {MAX_CELL:,}자를 넘음")
    return out


def selftest():
    import contextlib, io, tempfile
    d = tempfile.mkdtemp()
    out = os.path.join(d, "t.xlsx")
    names = write(out, [("명단", [["이름", "전화", "금액", "메모"], ["홍길동", "010-0000-0000", "12000", "a<b&c"], ["김", "0100000000", "", "1.5"]]),
                        ("명단", [["x"]]), ("a/b:c", [["y"]])])
    assert names == ["명단", "명단 (2)", "a_b_c"], names
    with zipfile.ZipFile(out) as z:
        s = z.read("xl/worksheets/sheet1.xml").decode()
        assert z.testzip() is None
    assert '<c r="C2" s="2"><v>12000</v></c>' in s, s
    assert "0100000000</t>" in s and "<v>0100000000" not in s
    assert "a&lt;b&amp;c" in s and 'r="C3"' not in s and "<v>1.5</v>" in s
    # 집계표: 연도·월 열은 쉼표 없음, 금액·건수는 #,##0, 머리글 음영·굵게, 소계·합계 행 굵게
    agg = os.path.join(d, "agg.xlsx")
    write(agg, [("집계", [["연도", "월", "구분", "금액", "건수"], ["2026", "11", "카드", "1234567", "12"], ["2026", "11", "소계", "1234567", "12"],
                          ["2026", "12", "카드", "2500.5", "3"], ["합계", "", "", "3735067.5", "15"]])])
    with zipfile.ZipFile(agg) as z:
        s, st = z.read("xl/worksheets/sheet1.xml").decode(), z.read("xl/styles.xml").decode()
    assert '<c r="A2"><v>2026</v></c><c r="B2"><v>11</v></c>' in s, s
    assert '<c r="D2" s="2"><v>1234567</v></c><c r="E2" s="2"><v>12</v></c>' in s and '<c r="D4" s="3"><v>2500.5</v></c>' in s, s
    assert '<c r="A1" t="inlineStr" s="1">' in s and '<c r="C3" t="inlineStr" s="4">' in s and '<c r="D3" s="5">' in s and '<c r="A3" s="4"><v>2026</v>' in s, s
    assert '<c r="A5" t="inlineStr" s="4">' in s and '<c r="D5" s="6">' in s and '<c r="A4"><v>2026</v>' in s, s
    xfs = re.findall(r"<xf[ />][^>]*>", st.split("<cellXfs")[1])
    assert 'fillId="2"' in xfs[HEAD] and 'fontId="1"' in xfs[HEAD] and 'numFmtId="3"' in xfs[INT] and 'numFmtId="3" fontId="1"' in xfs[INT + 3], xfs
    assert oct(os.stat(out).st_mode & 0o777) == "0o600"
    # mysql -B 이스케이프 되돌리기·NULL, --no-unescape
    tsv = os.path.join(d, "a.tsv")
    with open(tsv, "w", encoding="utf-8") as f:
        f.write("메모\t비고\na\\nb\tNULL\nx\\ty\tc:\\\\dir\n")
    assert read(tsv) == [["메모", "비고"], ["a\nb", ""], ["x\ty", "c:\\dir"]], read(tsv)
    crlf = os.path.join(d, "crlf.tsv")  # 값 안 CR(웹 textarea CRLF)과 한 열의 빈 값도 행을 쪼개거나 건너뛰지 않음
    with open(crlf, "w", encoding="utf-8", newline="") as f:
        f.write("메모\n첫 줄\r\\n둘째 줄\n\nx\n")
    assert read(crlf) == [["메모"], ["첫 줄\r\n둘째 줄"], [""], ["x"]], read(crlf)
    assert read(tsv, unescape=False)[1][0] == "a\\nb"
    # CSV: 따옴표 안 줄바꿈은 한 칸, 글자 NULL은 글자
    csvp = os.path.join(d, "a.csv")
    with open(csvp, "w", encoding="utf-8", newline="") as f:
        f.write('메모,비고\r\n"한 줄\n두 줄",NULL\r\n')
    assert read(csvp) == [["메모", "비고"], ["한 줄\n두 줄", "NULL"]], read(csvp)
    with open(csvp, "w", encoding="utf-8", newline="") as f:
        f.write('메모\r\n\r\nx\r\n')
    assert read(csvp) == [["메모"], [""], ["x"]], read(csvp)
    # 수식 주입 회귀: = 로 시작하는 값은 글자 셀, <f> 없음. 머리글 고정·자동 필터
    s = sheet_xml([["메모"], ["=SUM(A1)"]])
    assert '<c r="A2" t="inlineStr"><is><t xml:space="preserve">=SUM(A1)</t>' in s and "<f>" not in s, s
    assert 'state="frozen"' in s and '<autoFilter ref="A1:A2"/>' in s, s
    # --expect 불일치·셀 한도 → 종료 코드 1, 파일 없음 / 일치 → 0
    bad = os.path.join(d, "bad.xlsx")
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        assert main([bad, f"명단={tsv}", "--expect", "명단=3"]) == 1 and not os.path.exists(bad)
        assert main([bad, f"명단={tsv}", "--expect", "명단=2"]) == 0 and os.path.exists(bad)
    assert problems([("a", [["h"], ["x" * (MAX_CELL + 1)]])], {}) == ["a!A2: 32,768자가 셀 한도 32,767자를 넘음"]
    assert problems([("a", [["h"], ["😀" * 16384]])], {}) == ["a!A2: 32,768자가 셀 한도 32,767자를 넘음"]
    assert problems([("a", [["h"]] * (MAX_ROWS + 1))], {})[0].startswith("a: 1048577행")
    print("selftest 통과")


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", nargs="?")
    ap.add_argument("sheets", nargs="*", metavar="시트이름=파일")
    ap.add_argument("--expect", action="append", default=[], metavar="시트이름=행수")
    ap.add_argument("--no-unescape", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args(argv)
    if a.selftest:
        selftest(); return 0
    if not a.out or not a.sheets or any("=" not in x for x in a.sheets + a.expect):
        ap.print_help(); return 2
    sheets = [(x.split("=", 1)[0], read(x.split("=", 1)[1], not a.no_unescape)) for x in a.sheets]
    try:
        expect = {k: int(v) for k, v in (x.split("=", 1) for x in a.expect)}
    except ValueError:
        ap.print_help(); return 2
    bad = problems(sheets, expect)
    if bad:
        print("파일을 만들지 않음:\n" + "\n".join(f"- {b}" for b in bad), file=sys.stderr)
        return 1
    names = write(a.out, sheets)
    for n, (_, rows) in zip(names, sheets):
        print(f"{n}: {max(len(rows) - 1, 0)}행")
    print(f"{os.path.abspath(a.out)} {os.path.getsize(a.out)}B")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
