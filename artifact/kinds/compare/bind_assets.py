#!/usr/bin/env python3
"""캔버스 보드의 이미지 자리표시(__ASSET__<파일이름>__)를 업로드 결과로 바꾼다.

사용: python3 bind_assets.py <manifest.json> <uploads.json> <캔버스 폴더>
  uploads.json: {"<파일이름>.jpg": "/_blob/<id>", ...}  (Artifact asset 업로드 결과의 url)
"""
import glob, json, os, re, sys


def bind(text, uploads):
    return re.sub(r"__ASSET__([A-Za-z0-9_.-]+?)__", lambda m: uploads[m.group(1)], text)


def main(manifest_path, uploads_path, folder):
    manifest = json.load(open(manifest_path, encoding="utf-8"))
    uploads = json.load(open(uploads_path, encoding="utf-8"))
    missing = sorted(set(manifest) - set(uploads))
    bad = {k: v for k, v in uploads.items() if not re.fullmatch(r"/_blob/[A-Za-z0-9_-]+", str(v))}
    if missing or bad:
        sys.exit(f"업로드 없음: {missing} / 잘못된 url: {bad}")
    for path in sorted(glob.glob(os.path.join(folder, "project", "*.dc.html"))):
        text = open(path, encoding="utf-8").read()
        new = bind(text, uploads)
        left = re.findall(r"__ASSET__[^_\s\"]+__", new)
        if left:
            sys.exit(f"{path}: 남은 자리표시 {left}")
        if new != text:
            open(path, "w", encoding="utf-8").write(new)
            print("바꿈:", path)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--selftest"]:
        assert bind('<img src="__ASSET__a-b.jpg__">', {"a-b.jpg": "/_blob/x1"}) == '<img src="/_blob/x1">'
        print("selftest 통과"); sys.exit(0)
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
