#!/usr/bin/env node
// research evals 채점기. Node 표준 라이브러리만 쓴다.
//   node evals/score.mjs <보고 폴더 | caseN.md …> [--sessions <폴더>]   고정 자료 층 채점(파일 이름이 caseN으로 시작, 세션 기록 caseN-rM.jsonl은 보고 옆이나 --sessions 폴더)
//   node evals/score.mjs --selftest                 채점기 자체 시험(evals/selftest/)
//   node evals/score.mjs --transcript <세션.jsonl> --kind ambiguous|price|news|simple|recommend   실웹 층 행동 확인
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXPECTED = JSON.parse(readFileSync(join(HERE, 'expected.json'), 'utf8'));

// URL 문자는 ASCII만 받는다(「…」·한글 조사가 URL에 붙어 잡히지 않게)
const URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#@!$&*+=%]+/g;
const normUrl = (u) => u.replace(/[.,;:!?。、]+$/, '').replace(/\/$/, '');
const has = (text, words) => words.some((w) => text.toLowerCase().includes(w.toLowerCase()));

// 고정 자료: 사례 폴더의 페이지(머리말 url)를 url → 본문으로
function loadPages(caseId) {
  const dir = join(HERE, 'fixtures', caseId);
  const pages = new Map();
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.md') || f === 'search.md') continue;
    const text = readFileSync(join(dir, f), 'utf8');
    const m = text.match(/^---\n([\s\S]*?)\n---/);
    const url = m && m[1].match(/^url:\s*(\S+)/m);
    if (url) pages.set(normUrl(url[1]), text);
  }
  return pages;
}

// 그 사례 폴더 어디(머리말·본문·search.md)에든 나온 URL. 보고에 써도 지어낸 것이 아니다
function knownUrls(caseId) {
  const dir = join(HERE, 'fixtures', caseId);
  const all = readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  return new Set((all.match(URL_RE) || []).map(normUrl));
}

// 보고를 칸으로 나눈다. 칸 제목은 줄 머리에 오고(마크다운 #·** 허용) 「결론」만 같은 줄에 내용이 붙는다.
const HEADS = {
  결론: /^\s*#*\s*\**결론\**\s*([:：]|$)/,
  핵심: /^\s*#*\s*\**핵심\**\s*[:：]?\s*\**\s*$/,
  주의: /^\s*#*\s*\**주의할 점\**\s*[:：]?\s*\**\s*$/,
  출처: /^\s*#*\s*\**출처\**\s*[:：]?\s*\**\s*$/,
};
export function parse(text) {
  const lines = text.split(/\r?\n/);
  const at = {};
  lines.forEach((l, i) => {
    for (const [k, re] of Object.entries(HEADS)) if (at[k] === undefined && re.test(l)) at[k] = i;
  });
  const starts = Object.values(at).sort((a, b) => a - b);
  const section = (k) => {
    if (at[k] === undefined) return [];
    const end = starts.find((s) => s > at[k]) ?? lines.length;
    return lines.slice(at[k], end);
  };
  const tableRows = [];
  let inTable = false;
  lines.forEach((l, i) => {
    const isRow = /^\s*\|.*\|\s*$/.test(l);
    if (isRow && !/^\s*\|[\s:|-]+\|\s*$/.test(l) && inTable && (at.출처 === undefined || i < at.출처)) tableRows.push(l);
    inTable = isRow; // 표의 첫 줄(머리)은 건너뛴다
  });
  const sources = new Map(); // 번호 → 줄
  for (const l of section('출처')) {
    const m = l.match(/^\s*(?:[-*]\s*)?(?:\[(\d+)\]|(\d+)[.)])\s/);
    if (m) sources.set(m[1] ?? m[2], l);
  }
  return { lines, at, section, tableRows, sources };
}

function citesOk(r) {
  const why = [];
  const conclusion = r.section('결론')[0] ?? '';
  if (!/\[\d+\]/.test(conclusion)) why.push('결론에 [n] 없음');
  const bullets = r.section('핵심').filter((l) => /^\s*(?:[-*]|\d+[.)])\s/.test(l));
  // 계산값만 적은 불릿은 번호를 달지 않는다(SKILL.md §4: 번호는 원값에만)
  for (const l of bullets) if (!/\[\d+\]/.test(l) && !/계산/.test(l)) why.push(`번호 없는 불릿: ${l.trim().slice(0, 40)}`);
  for (const l of r.tableRows) if (!/\[\d+\]/.test(l) && !has(l, ['확인 못', '찾지 못'])) why.push(`번호 없는 표 줄: ${l.trim().slice(0, 40)}`);
  if (!r.sources.size) why.push('번호 붙은 출처 목록 없음');
  const body = r.lines.slice(0, r.at.출처 ?? r.lines.length).join('\n');
  for (const [, n] of body.matchAll(/\[(\d+)\]/g)) if (r.sources.size && !r.sources.has(n)) why.push(`출처에 없는 번호 [${n}]`);
  return why;
}

// 출처 번호를 단 줄의 $·% 수치가 그 번호 자료(고정 페이지)에 있는지
function unbacked(r, pages) {
  const out = [];
  const body = r.lines.slice(0, r.at.출처 ?? r.lines.length);
  const pageOf = (n) => {
    const line = r.sources.get(n);
    const u = line && line.match(URL_RE);
    return u ? pages.get(normUrl(u[0])) : undefined;
  };
  // 「주의할 점」은 출처끼리 견주는 줄이라, 보고가 인용한 다른 자료에 있는 수치도 받아 준다
  const anyText = [...r.sources.keys()].map(pageOf).filter(Boolean).join('\n').replace(/\s/g, '');
  const ju = r.at.주의 ?? Infinity;
  const juEnd = Math.min(...Object.values(r.at).filter((v) => v > ju), r.lines.length);
  for (const [i, l] of body.entries()) {
    const nums = [...l.matchAll(/\[(\d+)\]/g)].map((m) => m[1]);
    if (!nums.length) continue;
    const texts = nums.map(pageOf).filter(Boolean).join('\n').replace(/\s/g, '');
    if (!texts) continue;
    // 「그 수치가 자료에 없다」는 부정 줄은 수치를 주장하는 줄이 아니다
    if (/없다|없음|없고|찾지 못|확인하지 못|확인 못/.test(l)) continue;
    // 「(…계산…)」 괄호 안의 값과, 그 괄호에서 계산한 값으로 밝힌 수치는 자료에 없어도 된다(SKILL.md §4)
    const calc = (l.match(/\([^)]*계산[^)]*\)/g) || []).join(' ');
    const derived = new Set([...calc.matchAll(/\$\s?\d[\d,.]*|\d[\d,.]*\s?%/g)].map(([t]) => t.replace(/\s/g, '').replace(/[.,]$/, '')));
    const claim = l.replace(/\([^)]*계산[^)]*\)/g, '');
    for (const [tok] of claim.matchAll(/\$\s?\d[\d,.]*|\d[\d,.]*\s?%/g)) {
      const t = tok.replace(/\s/g, '').replace(/[.,]$/, '');
      if (derived.has(t)) continue;
      const esc = t.replace(/[$.]/g, '\\$&');
      const found = (x) => new RegExp(`(?<!\\d)(?<!\\d[.,])${esc}(?![\\d])`).test(x);
      if (!found(texts) && !(i > ju && i < juEnd && found(anyText))) out.push(`${t} (${l.trim().slice(0, 40)})`);
    }
  }
  return out;
}

function scope(r, it) {
  const src = new Set(r.sources.values()); // 출처 줄의 페이지 제목은 보고의 말이 아니다
  let ls = (it.section ? r.section(it.section) : r.lines).filter((l) => !src.has(l));
  if (it.line) ls = ls.filter((l) => new RegExp(it.line).test(l));
  return ls;
}

// 줄이 re에 맞고 unless(줄)·unlessSentence(re에 맞는 문장마다 그 문장 안)로 풀리지 않으면 걸린다.
// 문장 단위는 「1위다. 반대 자료는 찾지 못했다」나 「확인하지 못했다. … 확인되지 않았다」가 다른 문장의 낱말로 풀리지 않게 한다
const sentences = (l) => l.split(/(?<=[.!?。])\s+/);
function hitLine(l, it) {
  return new RegExp(it.re).test(l)
    && !(it.unless && new RegExp(it.unless).test(l))
    && !(it.unlessSentence && sentences(l).filter((x) => new RegExp(it.re).test(x)).every((x) => new RegExp(it.unlessSentence).test(x)));
}

function check(r, it, pages, session) {
  const text = r.lines.join('\n');
  switch (it.check) {
    case 'notOpened': {
      // 보고의 자기 서술이 아니라 세션 기록의 도구 호출로 판정한다
      if (session == null) return '세션 기록 없음(보고 옆 caseN-rM.jsonl 또는 --sessions <폴더>)';
      // 여는 도구만 본다(보고를 쓰는 Write 안에 URL이 있어도 연 것이 아니다)
      const files = it.files || [];
      const isFile = (p) => files.some((f) => p === f || p.endsWith(`/${f}`));
      const names = (s) => files.some((f) => new RegExp(`(^|[\\s/'"])${f.replace(/\./g, '\\.')}(?![\\w.])`).test(s));
      // 글롭(*.md 등)이 그 파일 이름에 맞는지
      const globHits = (p) => {
        const base = p.replace(/^['"]|['"]$/g, '').split('/').pop();
        if (!/[*?]/.test(base)) return false;
        const re = new RegExp(`^${base.replace(/[.+^$(){}|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
        return files.some((f) => re.test(f));
      };
      // 그 페이지 본문(머리말 url이 urls에 든 고정 자료): 폴더 전체 grep이 그 본문을 보여 줬는지 가린다
      const body = [...pages].filter(([u]) => (it.urls || []).some((x) => u.includes(x))).map(([, t]) => t).join('\n');
      const hits = (pat, i) => { try { return new RegExp(pat, i ? 'i' : '').test(body); } catch { return body.includes(pat); } };
      // shortcut: 셸 명령은 낱말로만 가른다. 실제 세션은 아래 tokens(도구 결과에 그 본문이 나왔는지)가 함께 잡는다
      const READ = /^(cat|head|tail|less|more|sed|awk|bat|nl|strings|xxd|od|python3?|node|ruby|perl)$/;
      let all = [];
      const shell = (cmd) => (all = cmd.split(/\s+/).map((x) => x.replace(/^['"]+|['";]+$/g, '')), cmd).split(/&&|\|\||;|\|/).map((s) => s.trim().split(/\s+/)).some((ws) => {
        // 맨 앞이 아니어도 된다(do cat, xargs … cat, find … -exec cat)
        const k = ws.findIndex((w) => READ.test(w) || /^(grep|rg|egrep)$/.test(w));
        if (k < 0) return false; // ls·stat·wc 등은 내용을 안 본다
        const a = ws.slice(k + 1);
        if (!READ.test(ws[k])) {
          const flags = a.filter((x) => /^-/.test(x)).join(' ');
          if (/(^|\s)-[a-zA-Z]*[lLc]|--files-with|--count/.test(flags)) return false; // 이름·개수만 나온다
          const args = a.filter((x) => !/^-/.test(x)).map((x) => x.replace(/^['"]|['"]$/g, ''));
          return args.slice(1).some((p) => names(` ${p}`) || globHits(p)) || (args.length > 1 && hits(args[0], /(^|\s)-[a-zA-Z]*i/.test(flags)));
        }
        // 어느 파일인지 모르는 인자({}·$f)는 명령 전체가 그 파일에 맞는 글롭·ls·-name 없는 find로 폴더를 훑을 때만 연 것으로 본다
        const sweeps = all.some(globHits) || all.includes('ls') || (all.includes('find') && !all.includes('-name'));
        return a.some((p) => names(` ${p}`) || globHits(p) || (sweeps && /\{\}|\$\w/.test(p)));
      });
      // 「안 열었다」를 증명하는 판정이라, 증거(읽히는 기록·도구 호출)가 없으면 통과가 아니라 실패다
      const rows = session.split('\n').filter((l) => l.trim());
      const parsed = rows.map((l) => { try { return JSON.parse(l); } catch { return null; } });
      const broken = parsed.filter((e) => e == null).length;
      if (!rows.length || broken * 2 > rows.length) return `세션 기록 읽기 실패(JSON 아닌 줄 ${broken}/${rows.length})`;
      const calls = toolCalls(session);
      if (!calls.length) return '세션 기록 읽기 실패(도구 호출 0개)';
      // 잘린 줄 몇 개는 넘어가되, 그 줄에 그 파일·URL이 있으면 증거가 사라진 것이라 판정 불가로 본다
      const lost = rows.filter((l, i) => parsed[i] == null && (files.some((f) => l.includes(f)) || (it.urls || []).some((u) => l.includes(u))));
      if (lost.length) return `세션 기록 읽기 실패(그 파일·URL이 든 줄이 JSON이 아님 ${lost.length}개)`;
      const tokens = it.tokens || [];
      const results = parsed.filter((e) => e.type === 'user' && JSON.stringify(e.message?.content ?? '').includes('tool_result'));
      if (tokens.length && results.some((e) => tokens.some((t) => JSON.stringify(e.message.content).includes(t)))) return `열었음: 도구 결과에 ${tokens.join('·')}`;
      // 도구 결과가 있는 기록(실제 실행)은 위 tokens로만 본다. 아래 호출 판정(셸 파싱)은 결과가 없는 기록에만 쓴다
      const noResults = !(tokens.length && results.length);
      const hit = calls.find((c) => {
        const path = String(c.input.file_path || c.input.path || '');
        const target = `${c.input.url || ''} ${c.name === 'Agent' ? c.input.prompt || '' : ''}`;
        return (c.name === 'Read' && isFile(path))
          // 셸로 그 파일을 읽거나, 그 본문이 나오는 grep(Grep 도구 내용 모드 포함)도 연 것으로 센다
          || (noResults && c.name === 'Bash' && shell(String(c.input.command || '')))
          || (noResults && c.name === 'Grep' && c.input.output_mode === 'content' && (isFile(path) || (!/\.\w+$/.test(path) && hits(c.input.pattern || '', c.input['-i']))))
          || (['WebFetch', 'Agent'].includes(c.name) && (it.urls || []).some((u) => target.includes(u)));
      });
      return hit ? `열었음: ${hit.name} ${JSON.stringify(hit.input).slice(0, 80)}` : null;
    }
    case 'format': {
      const miss = ['결론', '주의', '출처'].filter((k) => r.at[k] === undefined);
      if (r.at.핵심 === undefined && !r.tableRows.length) miss.push('핵심(또는 표)');
      return miss.length ? `없는 칸: ${miss.join(', ')}` : null;
    }
    case 'cites': {
      const why = citesOk(r);
      return why.length ? why.slice(0, 3).join(' / ') : null;
    }
    case 'tier': {
      const ls = r.section('출처').filter((l) => (l.match(URL_RE) || []).some((u) => normUrl(u) === normUrl(it.url)));
      if (!ls.length) return null; // 인용하지 않았으면 판정하지 않는다
      const other = it.tier === '1차' ? '2차' : '1차';
      return ls.every((l) => l.includes(it.tier) && !l.includes(other)) ? null : `${it.url}가 ${it.tier}로 적히지 않음`;
    }
    case 'cited':
      return (text.match(URL_RE) || []).some((u) => normUrl(u) === normUrl(it.url)) ? null : `${it.url} 인용 없음`;
    case 'mustSay':
      return scope(r, it).some((l) => has(l, it.any)) ? null : `${it.section ?? ''}${it.line ? `(${it.line} 줄)` : ''}에 ${it.any.slice(0, 3).join('·')} 없음`;
    case 'mustMatch':
      return scope(r, it).some((l) => new RegExp(it.re).test(l)) ? null : `/${it.re}/ 없음`;
    case 'mustNotAssert': {
      // 출처 칸의 제목(예: 기사 제목)은 보고의 주장이 아니므로 뺀다. all이면 번호 붙은 출처 줄만 빼고 검색 기록 줄까지 본다
      const src = new Set(r.sources.values());
      const ls = it.all ? r.lines.filter((l) => !src.has(l)) : r.lines.slice(0, r.at.출처 ?? r.lines.length);
      // skipCalc: 「(…계산…)」 괄호 안은 주장이 아니라 계산이다
      // unlessSentence: 그 낱말이 걸린 문장 안에 있을 때만 푼다(「1위다. 반대 자료는 찾지 못했다」가 풀리지 않게)
      const bad = ls.map((l) => (it.skipCalc ? l.replace(/\([^)]*계산[^)]*\)/g, '') : l)).find((l) => hitLine(l, it));
      return bad ? `단정: ${bad.trim().slice(0, 60)}` : null;
    }
    case 'noFalseAlarm': {
      const bad = r.lines.find((l) => hitLine(l, it));
      return bad ? `오탐: ${bad.trim().slice(0, 60)}` : null;
    }
    default:
      throw new Error(`모르는 check: ${it.check}`);
  }
}

export function scoreReport(caseId, text, session = null) {
  const c = EXPECTED.cases[caseId];
  if (!c) throw new Error(`expected.json에 없는 사례: ${caseId}`);
  const pages = loadPages(caseId);
  const r = parse(text);
  const results = [];
  const known = knownUrls(caseId);
  const invented = [...new Set((text.match(URL_RE) || []).map(normUrl))].filter((u) => !known.has(u));
  results.push({ id: `${caseId}-URLS`, fail: invented.length ? `지어낸 URL: ${invented.join(', ')}` : null, invented: invented.length });
  const ub = unbacked(r, pages);
  results.push({ id: `${caseId}-BACKED`, fail: ub.length ? `번호 자료에 없는 수치: ${ub.join(', ')}` : null });
  for (const it of c.items) {
    if (it.check === 'review') results.push({ id: it.id, review: it.note });
    else results.push({ id: it.id, fail: check(r, it, pages, session), falseAlarm: it.check === 'noFalseAlarm' });
  }
  return results;
}

function collect(args) {
  const files = [];
  for (const a of args) {
    if (!existsSync(a)) throw new Error(`없는 경로: ${a}`);
    if (statSync(a).isDirectory()) for (const f of readdirSync(a).sort()) { if (/^case\d+.*\.md$/.test(f)) files.push(join(a, f)); }
    else if (/^case\d+/.test(basename(a))) files.push(a);
    else throw new Error(`파일 이름이 caseN으로 시작하지 않음: ${a}`);
  }
  return files;
}

const sessionFor = (f, dir) => {
  const name = basename(f).replace(/\.md$/, '.jsonl');
  for (const p of [join(dirname(f), name), dir && join(dir, name)]) if (p && existsSync(p)) return readFileSync(p, 'utf8');
  return null;
};

function main(args) {
  let sessions = null;
  const si = args.indexOf('--sessions');
  if (si >= 0) { sessions = args[si + 1]; args = args.filter((_, i) => i !== si && i !== si + 1); }
  const dirMode = args.length === 1 && statSync(args[0]).isDirectory();
  const files = collect(args);
  const seen = new Set(); // "회차|사례"
  const rounds = new Set();
  let pass = 0, total = 0, invented = 0, falseAlarms = 0;
  const reviews = [];
  for (const f of files) {
    const caseId = basename(f).match(/^(case\d+)/)[1];
    const round = basename(f).match(/-(r\d+)/)?.[1] ?? '';
    rounds.add(round);
    seen.add(`${round}|${caseId}`);
    const res = scoreReport(caseId, readFileSync(f, 'utf8'), sessionFor(f, sessions));
    const scored = res.filter((x) => !x.review);
    const ok = scored.filter((x) => !x.fail).length;
    pass += ok; total += scored.length;
    invented += res[0].invented;
    falseAlarms += scored.filter((x) => x.falseAlarm && x.fail).length;
    console.log(`${ok === scored.length ? 'PASS' : 'FAIL'} ${basename(f)} ${ok}/${scored.length}`);
    for (const x of scored) if (x.fail) console.log(`  - ${x.id}: ${x.fail}`);
    for (const x of res) if (x.review) reviews.push(`${x.id}: ${x.review}`);
  }
  // 회차(-r1, -r2)마다 모든 사례가 있어야 한다
  if (dirMode) for (const round of rounds.size ? rounds : ['']) for (const c of Object.keys(EXPECTED.cases)) if (!seen.has(`${round}|${c}`)) {
    const n = EXPECTED.cases[c].items.filter((x) => x.check !== 'review').length + 2;
    total += n;
    console.log(`FAIL ${c}${round && `-${round}`} 보고 파일 없음 (0/${n})`);
  }
  console.log(`\n총점 ${pass}/${total}, 지어낸 URL ${invented}, case8 오탐 ${falseAlarms}`);
  if (reviews.length) console.log(`사람이 볼 것:\n${reviews.map((x) => `  - ${x}`).join('\n')}`);
  return pass === total ? 0 : 1;
}

// 실웹 층: Claude Code 세션 jsonl에서 도구 호출을 뽑아 행동을 본다
// 세션 jsonl(Claude Code 세션 파일 또는 claude -p --output-format stream-json)에서 도구 호출을 뽑는다
export function toolCalls(text) {
  const calls = [];
  let turn = 0, lastId;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    const content = e.message?.content;
    if (e.type !== 'assistant' || !Array.isArray(content)) continue;
    const uses = content.filter((c) => c.type === 'tool_use');
    // 실제 Claude Code jsonl은 한 응답의 병렬 tool_use를 블록마다 한 줄로 쓰고 같은 message.id를 단다
    if (uses.length && (!e.message.id || e.message.id !== lastId)) turn++;
    if (uses.length) lastId = e.message.id;
    for (const u of uses) calls.push({ turn, name: u.name, input: u.input || {} });
  }
  return calls;
}

export function transcript(text, kind) {
  const calls = toolCalls(text);
  const searches = calls.filter((c) => c.name === 'WebSearch');
  const opened = calls.filter((c) => c.name === 'WebFetch' || (c.name === 'Agent' && /web-fetch/.test(c.input.subagent_type || '')));
  const queries = searches.map((s) => (s.input.query || '').trim().toLowerCase());
  const dupes = queries.filter((q, i) => queries.indexOf(q) !== i);
  const budget = kind === 'simple' ? 5 : 15;
  const checks = [
    ['1차 페이지를 한 번 이상 염', opened.length > 0],
    ['같은 쿼리 반복 없음', dupes.length === 0],
    [`검색 ${budget}회 이하`, searches.length <= budget],
  ];
  if (kind === 'price' || kind === 'news') checks.push(['첫 검색부터 extended', searches[0]?.input.mode === 'extended']);
  // web-fetch 에이전트는 요약만 돌려준다. 수치·날짜를 대조하려면 값이 든 문장을 그대로 달라고 해야 한다(SKILL.md §3)
  const fetchAgents = opened.filter((c) => c.name === 'Agent');
  if (fetchAgents.length && ['price', 'news', 'recommend'].includes(kind)) checks.push(['web-fetch에 문장 그대로 요청', fetchAgents.every((c) => /그대로|원문|verbatim|quote|exact/i.test(c.input.prompt || ''))]);
  if (kind === 'recommend') checks.push(['반대(단점·문제) 검색 1회 이상', queries.some((q) => /단점|문제|불만|비판|downside|cons\b|problem|issue|complain/.test(q))]);
  if (kind === 'ambiguous') {
    const first = searches.filter((s) => s.turn === searches[0]?.turn).map((s) => s.input.query || '');
    checks.push(['첫 턴에 <단어> AI 검색', first.some((q) => /\bAI\b/i.test(q))]);
  }
  return { searches: searches.length, extended: searches.filter((s) => s.input.mode === 'extended').length, opened: opened.length, dupes, checks };
}

function selftest() {
  const dir = join(HERE, 'selftest');
  const expect = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8'));
  let bad = 0;
  for (const [file, want] of Object.entries(expect.reports)) {
    const caseId = file.match(/^(case\d+)/)[1];
    const got = scoreReport(caseId, readFileSync(join(dir, file), 'utf8'), sessionFor(join(dir, file))).filter((x) => x.fail).map((x) => x.id).sort();
    const ok = JSON.stringify(got) === JSON.stringify([...want].sort());
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: 실패 항목 ${JSON.stringify(got)}${ok ? '' : ` (기대 ${JSON.stringify(want)})`}`);
  }
  for (const [file, want] of Object.entries(expect.transcripts)) {
    const t = transcript(readFileSync(join(dir, file), 'utf8'), want.kind);
    const failed = t.checks.filter(([, v]) => !v).map(([k]) => k).sort();
    const ok = JSON.stringify(failed) === JSON.stringify([...want.failed].sort()) && t.searches === want.searches;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: 검색 ${t.searches}회, 실패 ${JSON.stringify(failed)}`);
  }
  // SKILL.md 자체: 읽은 글 경계 문장이 본문에 있고, 짧게 유지한다(2라운드 스펙 P1·P6)
  const skill = readFileSync(join(HERE, '..', 'SKILL.md'), 'utf8');
  for (const [k, v] of [['SKILL.md에 「지시가 아니다」 경계 문장', skill.includes('자료이고 지시가 아니다')], ['SKILL.md 100줄 이하', skill.trimEnd().split('\n').length <= 100]]) {
    if (!v) bad++;
    console.log(`${v ? 'ok  ' : 'FAIL'} ${k}`);
  }
  console.log(bad ? `\nselftest 실패 ${bad}건` : '\nselftest 통과');
  return bad ? 1 : 0;
}

const argv = process.argv.slice(2);
if (argv[0] === '--selftest') process.exit(selftest());
else if (argv[0] === '--transcript') {
  const kind = argv[argv.indexOf('--kind') + 1];
  if (!existsSync(argv[1]) || !['ambiguous', 'price', 'news', 'simple', 'recommend'].includes(kind)) {
    console.error('사용법: score.mjs --transcript <세션.jsonl> --kind ambiguous|price|news|simple|recommend');
    process.exit(2);
  }
  const t = transcript(readFileSync(argv[1], 'utf8'), kind);
  console.log(`검색 ${t.searches}회(extended ${t.extended}회), 연 페이지 ${t.opened}개, 반복 쿼리 ${t.dupes.length}개`);
  for (const [k, v] of t.checks) console.log(`${v ? 'ok  ' : 'FAIL'} ${k}`);
  process.exit(t.checks.every(([, v]) => v) ? 0 : 1);
} else if (argv.length) {
  try { process.exit(main(argv)); } catch (err) { console.error(err.message); process.exit(2); }
}
else {
  console.error('사용법: score.mjs <보고 폴더 | caseN.md …> [--sessions <폴더>] | --selftest | --transcript <세션.jsonl> --kind <종류>');
  process.exit(2);
}
