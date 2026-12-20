"""작은 JSON Schema 부분집합 검사기(표준 라이브러리만).

지원: $ref(최상위 definitions의 이름), type(문자열 또는 목록), required, enum, properties, additionalProperties(false만), items, minItems, minLength,
x-unique(배열 원소의 그 칸 값이 겹치면 오류), x-one-of-keys(이 칸들 중 정확히 하나만 있어야 함), x-variants({"key": 칸, "schemas": {값: 스키마}}: 그 칸 값으로 고른 스키마를 더 적용).
오류는 "items[2].title: 필수"처럼 고칠 칸 경로와 함께 돌려준다.
"""
TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None)}


def _is(v, t):
    if t in ("number", "integer"):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and (t == "number" or float(v).is_integer())
    return isinstance(v, TYPES[t])


def validate(v, s, path="$", defs=None, enums=True):
    """enums=False: enum 검사만 건너뛴다(reference 예시의 「a | b」 같은 자리표시를 볼 때)."""
    if defs is None:
        defs = s.get("definitions", {})
    if "$ref" in s:
        s = defs[s["$ref"]]
    errs = []
    types = s.get("type")
    if types:
        types = [types] if isinstance(types, str) else types
        if not any(_is(v, t) for t in types):
            return [f"{path}: {'/'.join(types)} 이어야 함"]
    if enums and "enum" in s and v not in s["enum"]:
        errs.append(f"{path}: {' | '.join(map(str, s['enum']))} 중 하나여야 함 (지금 {v!r})")
    if isinstance(v, str) and len(v) < s.get("minLength", 0):
        errs.append(f"{path}: 비어 있음")
    if isinstance(v, dict):
        for k in s.get("required", []):
            if k not in v:
                errs.append(f"{path}.{k}: 필수")
        props = s.get("properties", {})
        for k, x in v.items():
            if k in props:
                errs += validate(x, props[k], f"{path}.{k}", defs, enums)
            elif s.get("additionalProperties") is False:
                errs.append(f"{path}.{k}: 모르는 칸")
        one = s.get("x-one-of-keys")
        if one and sum(k in v for k in one) != 1:
            errs.append(f"{path}: {'·'.join(one)} 중 정확히 하나여야 함 (지금 {', '.join(v) or '빈 칸'})")
        var = s.get("x-variants")
        if var and v.get(var["key"]) in var["schemas"]:
            errs += validate(v, var["schemas"][v[var["key"]]], path, defs, enums)
    if isinstance(v, list):
        if len(v) < s.get("minItems", 0):
            errs.append(f"{path}: {s['minItems']}개 이상 필요")
        if "items" in s:
            for i, x in enumerate(v):
                errs += validate(x, s["items"], f"{path}[{i}]", defs, enums)
        key = s.get("x-unique")
        if key:
            seen = {}
            for i, x in enumerate(v):
                if isinstance(x, dict) and key in x:
                    if x[key] in seen:
                        errs.append(f"{path}[{i}].{key}: 중복 ({x[key]!r}, {path}[{seen[x[key]]}]와 같음)")
                    seen.setdefault(x[key], i)
    return [e.replace("$.", "", 1) if e.startswith("$.") else e for e in errs]


def selftest():
    s = {"type": "object", "required": ["items"], "properties": {"items": {"type": "array", "x-unique": "id", "items": {
        "type": "object", "required": ["id", "title"], "properties": {"id": {"type": "string"}, "n": {"type": "integer"},
                                                                     "sev": {"enum": ["a", "b"]}}}}}}
    assert validate({"items": [{"id": "1", "title": "t", "n": 2}]}, s) == []
    e = validate({"items": [{"id": "1"}, {"id": "1", "title": "t", "sev": "c", "n": 1.5}]}, s)
    assert "items[0].title: 필수" in e, e
    assert any(x.startswith("items[1].id: 중복") for x in e), e
    assert any(x.startswith("items[1].sev:") for x in e) and any(x.startswith("items[1].n:") for x in e), e
    assert validate({}, s) == ["items: 필수"]
    v = {"type": "object", "x-variants": {"key": "type", "schemas": {"t": {"required": ["text"]}}}, "additionalProperties": False,
         "properties": {"type": {"enum": ["t"]}, "text": {"type": "string"}}}
    assert validate({"type": "t"}, v, "b[0]") == ["b[0].text: 필수"], validate({"type": "t"}, v, "b[0]")
    assert validate({"type": "t", "text": "x", "z": 1}, v) == ["z: 모르는 칸"]
    o = {"type": "object", "x-one-of-keys": ["a", "b"]}
    assert validate({"a": 1}, o) == [] and validate({"c": 1}, o, "x") == ["x: a·b 중 정확히 하나여야 함 (지금 c)"] and validate({"a": 1, "b": 2}, o)
    r = {"type": "array", "items": {"$ref": "b"}, "definitions": {"b": {"type": "string"}}}
    assert validate(["a", 1], r) == ["$[1]: string 이어야 함"], validate(["a", 1], r)
