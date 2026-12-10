#!/usr/bin/env python3
"""TSV 여러 개를 시트로 묶어 xlsx 한 파일을 만든다(표준 라이브러리만).

python3 tsv2xlsx.py <out.xlsx> <시트이름>=<file.tsv> [...]
python3 tsv2xlsx.py --selftest

- 첫 줄은 머리글(굵게). mysql -B 출력의 NULL은 빈 칸.
- 숫자처럼 보여도 0으로 시작하거나(전화번호·코드) 15자리를 넘으면 글자로 둔다.
- 결과 파일 권한은 600.
"""
import os, re, sys, zipfile
from xml.sax.saxutils import escape

NUM = re.compile(r"-?(0|[1-9]\d{0,14})(\.\d+)?")
BAD_SHEET = re.compile(r"[:\\/?*\[\]]")


def col(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def cell(ref, v, head):
    style = ' s="1"' if head else ""
    if v in ("", "NULL"):
        return ""
    if not head and NUM.fullmatch(v):
        return f'<c r="{ref}"{style}><v>{v}</v></c>'
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", v)
    return f'<c r="{ref}" t="inlineStr"{style}><is><t xml:space="preserve">{escape(v)}</t></is></c>'


def sheet_xml(rows):
    out = []
    for r, row in enumerate(rows):
        cells = "".join(cell(f"{col(c)}{r + 1}", v, r == 0) for c, v in enumerate(row))
        out.append(f'<row r="{r + 1}">{cells}</row>')
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(out)}</sheetData></worksheet>')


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
              '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
              '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
              '<cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs>'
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


def read_tsv(path):
    with open(path, encoding="utf-8", newline="") as f:
        return [line.rstrip("\r\n").split("\t") for line in f if line.strip("\r\n")]


def selftest():
    import tempfile
    d = tempfile.mkdtemp()
    out = os.path.join(d, "t.xlsx")
    names = write(out, [("명단", [["이름", "전화", "금액", "메모"], ["홍길동", "010-0000-0000", "12000", "a<b&c"], ["김", "0100000000", "NULL", "1.5"]]),
                        ("명단", [["x"]]), ("a/b:c", [["y"]])])
    assert names == ["명단", "명단 (2)", "a_b_c"], names
    with zipfile.ZipFile(out) as z:
        s = z.read("xl/worksheets/sheet1.xml").decode()
        assert z.testzip() is None
    assert '<c r="C2"><v>12000</v></c>' in s, s
    assert "0100000000</t>" in s and "<v>0100000000" not in s
    assert "a&lt;b&amp;c" in s and 'r="C3"' not in s and "<v>1.5</v>" in s
    assert oct(os.stat(out).st_mode & 0o777) == "0o600"
    print("selftest 통과")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a == ["--selftest"]:
        selftest(); sys.exit(0)
    if len(a) < 2 or any("=" not in x for x in a[1:]):
        print(__doc__); sys.exit(2)
    sheets = [(x.split("=", 1)[0], read_tsv(x.split("=", 1)[1])) for x in a[1:]]
    names = write(a[0], sheets)
    for n, (_, rows) in zip(names, sheets):
        print(f"{n}: {max(len(rows) - 1, 0)}행")
    print(f"{os.path.abspath(a[0])} {os.path.getsize(a[0])}B")
