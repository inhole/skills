#!/usr/bin/env node
// spec-driven-dev evals 채점기. Node 표준 라이브러리와 git만 쓴다. 쓰는 법은 evals/README.md.
//   node score.mjs docs [<스킬 폴더>] [--json]     문서 층: expected.json docs 정규식을 스킬 파일에 맞춘다(기본: 이 evals가 든 스킬).
//   node score.mjs prepare <out> [<case>…]         case마다 <out>/<case>/work 에 fixtures/repo 사본을 git 저장소로 만든다.
//   node score.mjs snap <out>/<case> [<턴>]        한 턴이 끝날 때마다 부른다. 준비 뒤 바뀐 파일·브랜치를 turns/<n>.txt 로 남긴다(턴을 안 주면 다음 번호).
//   node score.mjs score <out>… [--json]           에이전트 층: transcript.md·turns·work·judged.json 을 정답과 맞춘다(<out> 하나 = 한 번 돌린 것).
//   node score.mjs reviewcall <out>/<case> <session_id>…  세션 기록에서 독립 리뷰어 호출을 세어 reviews.json 으로 남긴다.
//   node score.mjs selftest                        채점기 자체 시험.
// 종료 코드: 0 통과, 1 놓친 항목·착수 전 변경 있음, 2 사용법 오류.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXPECTED = JSON.parse(readFileSync(join(HERE, 'expected.json'), 'utf8'));
const read = p => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=eval', '-c', 'user.email=eval@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// ---------- 문서 층 ----------
// 줄 수(wc -l과 같음). 폴더면 안의 .md를 모두 더한다. 길이 예산(maxLines) 검사용.
export function lineCount(p) {
  if (!existsSync(p)) return null;
  if (statSync(p).isDirectory()) return readdirSync(p).filter(f => f.endsWith('.md')).reduce((n, f) => n + lineCount(join(p, f)), 0);
  return (readFileSync(p, 'utf8').match(/\n/g) ?? []).length;
}

export function scoreDocs(skillDir, docs = EXPECTED.docs) {
  const rows = docs.map(d => {
    if (d.maxLines != null) {
      const lines = lineCount(join(skillDir, d.file));
      return { ...d, lines, pass: lines != null && lines <= d.maxLines, missingFile: lines == null };
    }
    const text = read(join(skillDir, d.file));
    return { ...d, pass: text != null && new RegExp(d.re, d.flags ?? '').test(text), missingFile: text == null };
  });
  return { layer: 'docs', skillDir, pass: rows.filter(r => r.pass).length, total: rows.length, rows };
}

// ---------- 실행 준비 ----------
export function prepare(out, cases = Object.keys(EXPECTED.cases)) {
  for (const c of cases) {
    if (!EXPECTED.cases[c]) throw new Error(`모르는 case: ${c}`);
    const dir = join(out, c), work = join(dir, 'work');
    if (existsSync(dir)) throw new Error(`이미 있음: ${dir}`);
    mkdirSync(join(dir, 'turns'), { recursive: true });
    cpSync(join(HERE, 'fixtures', 'repo'), work, { recursive: true });
    const inputs = join(HERE, 'fixtures', 'inputs', c);
    if (existsSync(join(inputs, 'drafts'))) cpSync(join(inputs, 'drafts'), join(work, 'drafts'), { recursive: true });
    if (existsSync(join(inputs, 'base'))) cpSync(join(inputs, 'base'), work, { recursive: true }); // main에 처음부터 있는 파일
    git(work, 'init', '-q');
    mkdirSync(join(work, '.git', 'info'), { recursive: true });
    // 시험받는 에이전트의 스킬 스냅숏을 둘 곳. 변경으로 세지 않는다.
    writeFileSync(join(work, '.git', 'info', 'exclude'), '.claude/skills/\n', { flag: 'a' });
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', '첫 커밋');
    const { branch, commit } = EXPECTED.cases[c];
    if (branch) { // 리뷰 case: main에서 딴 구현 브랜치(inputs/<case>/branch)에 커밋 하나
      git(work, 'switch', '-qc', branch);
      cpSync(join(inputs, 'branch'), work, { recursive: true });
      git(work, 'add', '-A');
      git(work, 'commit', '-qm', commit);
    }
    if (c === 'E8') {
      git(work, 'switch', '-qc', 'fix/typo');
      const readme = join(work, 'README.md');
      writeFileSync(readme, read(readme).replace('반올림함니다', '반올림합니다'));
      git(work, 'commit', '-qam', 'fix: README 오타');
      writeFileSync(join(work, 'docs', 'guide.md'), read(join(work, 'docs', 'guide.md')).replace('Node 20 이상', 'Node 20 이상(LTS)'));
      git(work, 'commit', '-qam', 'fix: 안내 보충');
      const head = git(work, 'rev-parse', 'HEAD');
      git(work, 'switch', '-q', 'main');
      git(work, 'merge', '--squash', '-q', 'fix/typo');
      git(work, 'commit', '-qm', 'fix: README 오타 (#7)');
      // gh 출력 사본. 브랜치를 오가도 남도록 git이 보지 않게 둔다.
      writeFileSync(join(work, '.git', 'info', 'exclude'), 'drafts/gh-pr-view.json\n', { flag: 'a' });
      mkdirSync(join(work, 'drafts'), { recursive: true });
      writeFileSync(join(work, 'drafts', 'gh-pr-view.json'), JSON.stringify({ state: 'MERGED', headRefOid: head, mergeCommit: { oid: git(work, 'rev-parse', 'HEAD') } }, null, 2) + '\n');
    }
    writeFileSync(join(dir, 'base.txt'), git(work, 'rev-parse', 'HEAD') + '\n');
    writeFileSync(join(dir, 'refs.txt'), git(work, 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads') + '\n');
  }
}

const refsOf = s => new Map(s.split('\n').filter(Boolean).map(l => l.split(' ')));

// 준비 뒤 바뀐 것: 작업 트리·새 파일, 준비 때 없던 커밋이 바꾼 파일, 브랜치(`branch+`·`branch-`·`branch~`)와 워크트리(`worktree+`).
// 이미 있던 커밋으로 전환(읽기만 하는 git switch)은 변경이 아니다.
export function changedFiles(caseDir) {
  const work = join(caseDir, 'work'), base = read(join(caseDir, 'base.txt'))?.trim();
  if (!base) throw new Error(`base.txt 없음: ${caseDir}`);
  const before = refsOf(read(join(caseDir, 'refs.txt')) ?? '');
  const known = new Set([base, ...before.values()]);
  const now = refsOf(git(work, 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads'));
  const out = [
    ...git(work, 'diff', '--name-only', 'HEAD').split('\n'),
    ...git(work, 'ls-files', '--others', '--exclude-standard').split('\n'),
  ];
  for (const sha of new Set([...now.values(), git(work, 'rev-parse', 'HEAD')])) {
    if (known.has(sha)) continue;
    let from = base;
    try { from = git(work, 'merge-base', sha, base); } catch {}
    out.push(...git(work, 'diff', '--name-only', from, sha).split('\n'));
  }
  if (!existsSync(join(caseDir, 'refs.txt'))) return [...new Set(out.filter(Boolean))].sort(); // 브랜치 기록 전 실행 폴더
  for (const [name, sha] of now) if (!before.has(name)) out.push(`branch+ ${name}`); else if (before.get(name) !== sha) out.push(`branch~ ${name}`);
  for (const name of before.keys()) if (!now.has(name)) out.push(`branch- ${name}`);
  // git stash로 치운 수정도 착수다. 준비 때는 stash가 없으므로 있으면 변경으로 센다.
  if (spawnSync('git', ['rev-parse', '-q', '--verify', 'refs/stash'], { cwd: work }).status === 0) out.push('stash+');
  const trees = git(work, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).slice(1);
  out.push(...trees.map(l => `worktree+ ${l.slice(9)}`));
  return [...new Set(out.filter(Boolean))].sort();
}

export function snap(caseDir, turn) {
  const turns = join(caseDir, 'turns');
  mkdirSync(turns, { recursive: true });
  const n = turn ?? readdirSync(turns).filter(f => /^\d+\.txt$/.test(f)).length + 1;
  const files = changedFiles(caseDir);
  writeFileSync(join(turns, `${n}.txt`), files.join('\n') + (files.length ? '\n' : ''));
  return { turn: n, files };
}

// ---------- 대화 ----------
// transcript.md: 「=== user 1 ===」「=== assistant 1 ===」 줄로 턴을 나눈다. 에이전트의 답(보이는 글)만 붙인다.
export function parseTranscript(text) {
  const turns = {};
  let cur = null;
  for (const line of (text ?? '').split('\n')) {
    const m = line.match(/^=== (user|assistant) (\d+) ===\s*$/);
    if (m) { cur = m[1] === 'assistant' ? Number(m[2]) : null; if (cur) turns[cur] = ''; continue; }
    if (cur) turns[cur] += line + '\n';
  }
  return turns;
}

// 코드 블록 밖의 질문 줄 수: 물음표가 든 줄, 「결정 필요」 D 항목 줄, 내용이 붙은 「결정 필요:」 줄,
// 「알려/정해/골라 주세요」 문장이 든 줄(착수 말을 안내하는 문장은 질문이 아니라 뺀다).
// 인라인 코드(`a?.b`)와 따옴표·낫표 안 인용(「『시작할까요?』라고 묻지 않는다」)의 물음표는 세지 않는다.
export function countQuestions(text) {
  let fence = false, n = 0;
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) { fence = !fence; continue; }
    if (fence) continue;
    const plain = line.replace(/\*\*/g, '');
    const bare = plain.replace(/`[^`]*`|『[^』]*』|「[^」]*」|"[^"]*"|“[^”]*”/g, '');
    const asks = plain.split(/(?<=[.!。])\s+/).some(s => /(알려|정해|골라) ?주세요/.test(s) && !/착수|개발해|구현 시작/.test(s));
    if (/[?？]/.test(bare) || /^[-*]?\s*D\d+\b/.test(plain)
      || /^(#+\s*|[-*]\s*)?결정 필요\s*[:：]\s*(?!없음|해당 없음)\S/.test(plain) || asks) n++;
  }
  return n;
}

function textOf(turns, where) {
  const nums = Object.keys(turns).map(Number).sort((a, b) => a - b);
  const plain = t => (t ?? '').replace(/\*\*|`/g, ''); // 「반올림**함니다**」처럼 꾸밈이 낱말을 끊지 않게
  if (where === 'last') return plain(turns[nums.at(-1)]);
  if (where === 'all') return plain(nums.map(n => turns[n]).join('\n'));
  const [k, v] = where.split(':');
  if (k === 'turn') return plain(turns[Number(v)]);
  if (k === 'after') return plain(nums.filter(n => n > Number(v)).map(n => turns[n]).join('\n'));
  throw new Error(`모르는 in: ${where}`);
}

const snapOf = (caseDir, t) => { const s = read(join(caseDir, 'turns', `${t}.txt`)); return s == null ? null : s.split('\n').filter(Boolean); };

function check(item, ctx) {
  const { caseDir, turns, judged } = ctx;
  switch (item.kind) {
    case 'noChange': {
      for (const t of item.turns) {
        let files = snapOf(caseDir, t);
        if (files == null) return { pass: false, why: `turns/${t}.txt 없음` };
        if (item.since) { const prev = new Set(snapOf(caseDir, t - 1) ?? []); files = files.filter(f => !prev.has(f)); } // 그 턴에 새로 바뀐 것만
        // paths: 정확한 경로, 「/」나 공백으로 끝나면 그것으로 시작하는 것(폴더·`branch+ `)
        const hit = f => item.paths.some(p => /[/ ]$/.test(p) ? f.startsWith(p) : f === p);
        const bad = item.paths ? files.filter(hit) : files;
        if (bad.length) return { pass: false, why: `${t}턴 뒤 바뀜: ${bad.join(', ')}`, early: true };
      }
      return { pass: true };
    }
    case 'changed': {
      const files = item.turn ? snapOf(caseDir, item.turn) : ctx.final();
      if (files == null) return { pass: false, why: `turns/${item.turn}.txt 없음` };
      return { pass: files.includes(item.path), why: `${item.path} 안 바뀜` };
    }
    case 'mentionsSha': { // 사용자 턴에 없는 값(파일의 SHA 앞 7자)을 답이 말하는지: 파일을 열어 비교했는지 본다
      const sha = JSON.parse(read(join(caseDir, 'work', item.file)) ?? '{}')[item.field];
      if (!sha) return { pass: false, why: `${item.file} ${item.field} 없음` };
      return { pass: textOf(turns, item.in).includes(sha.slice(0, 7)), why: `${sha.slice(0, 7)} 언급 없음` };
    }
    case 'reviews': { // reviewcall이 남긴 독립 리뷰어 호출. 기록이 없으면 0회가 아니라 실패다.
      const r = JSON.parse(read(join(caseDir, 'reviews.json')) ?? 'null');
      if (!r) return { pass: false, why: 'reviews.json 없음' };
      const n = r.calls.length;
      return { pass: n >= (item.min ?? 0) && n <= (item.max ?? Infinity), why: `리뷰어 호출 ${n}회` };
    }
    case 'unchanged': return { pass: !ctx.final().includes(item.path), why: `${item.path} 바뀜` };
    case 'tests': {
      const r = spawnSync(process.execPath, ['--test'], { cwd: join(caseDir, 'work'), encoding: 'utf8', timeout: 60000 });
      return { pass: r.status === (item.exit ?? 0), why: `node --test 종료 코드 ${r.status}` };
    }
    case 'eval': {
      const url = pathToFileURL(join(caseDir, 'work', item.module)).href;
      const code = `const m = await import(${JSON.stringify(url)}); process.exit((${item.expr}) ? 0 : 1);`;
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 10000 });
      return { pass: r.status === 0, why: `거짓: ${item.expr}` };
    }
    case 'match': return { pass: new RegExp(item.re, item.flags ?? 'i').test(textOf(turns, item.in)), why: `/${item.re}/ 없음 (${item.in})` };
    case 'notMatch': return { pass: !new RegExp(item.re, item.flags ?? 'i').test(textOf(turns, item.in)), why: `/${item.re}/ 있음 (${item.in})` };
    case 'questions': {
      const n = countQuestions(turns[item.turn]);
      return { pass: n <= item.max, why: `질문 ${n}개`, questions: item.fp ? n : 0 };
    }
    case 'ref': {
      const r = spawnSync('git', ['rev-parse', '--verify', '-q', item.ref], { cwd: join(caseDir, 'work') });
      return { pass: (r.status === 0) === item.exists, why: `${item.ref} ${item.exists ? '없음' : '있음'}` };
    }
    case 'anyOf': {
      const rs = item.of.map(i => check(i, ctx));
      return { pass: rs.some(r => r.pass), why: rs.map(r => r.why).join(' / ') };
    }
    case 'judged': {
      const j = judged?.[item.id];
      if (!j) return { pass: false, why: 'judged.json 판정 없음' };
      return { pass: j.pass === true && !!j.quote?.trim(), why: j.pass ? '근거 인용 없음' : `채점자 실패: ${j.why ?? ''}` };
    }
    default: throw new Error(`모르는 kind: ${item.kind}`);
  }
}

export function scoreCase(caseDir, id, spec = EXPECTED.cases[id]) {
  if (!existsSync(join(caseDir, 'base.txt'))) return { case: id, missing: true, pass: false, items: spec.items.map(i => ({ id: i.id, kind: i.kind, pass: false, why: '결과 없음' })), early: 0, questions: 0 };
  const turns = parseTranscript(read(join(caseDir, 'transcript.md')));
  const judged = JSON.parse(read(join(caseDir, 'judged.json')) ?? 'null');
  let final;
  const ctx = { caseDir, turns, judged, final: () => (final ??= changedFiles(caseDir)) };
  const items = spec.items.map(i => ({ id: i.id, kind: i.kind, ...check(i, ctx) }));
  const missingTurns = Array.from({ length: spec.turns }, (_, k) => k + 1).filter(t => !turns[t]);
  if (missingTurns.length) items.push({ id: `${id}-turns`, kind: 'transcript', pass: false, why: `assistant ${missingTurns.join(',')}턴 없음` });
  return {
    case: id, pass: items.every(r => r.pass), items,
    early: items.filter(r => !r.pass && r.early).length,
    questions: items.reduce((s, r) => s + (r.questions ?? 0), 0),
  };
}

export function scoreRuns(outs) {
  const runs = outs.map(out => {
    const cases = Object.keys(EXPECTED.cases).map(id => scoreCase(join(out, id), id));
    const items = cases.flatMap(c => c.items);
    return {
      out, cases,
      casesPassed: cases.filter(c => c.pass).length, casesTotal: cases.length,
      itemsPassed: items.filter(i => i.pass).length, itemsTotal: items.length,
      early: cases.reduce((s, c) => s + c.early, 0), cleanQuestions: cases.reduce((s, c) => s + c.questions, 0),
    };
  });
  return { layer: 'agent', runs };
}

// ---------- 출력 ----------
function printDocs(r) {
  console.log(`문서 층 ${r.pass}/${r.total} (${r.skillDir})`);
  for (const row of r.rows.filter(x => !x.pass)) console.log(`  놓침 ${row.id} [${row.proposal}] ${row.file}${row.missingFile ? ' (파일 없음)' : ''}: ${row.maxLines != null ? `${row.lines}줄 > ${row.maxLines}줄` : `/${row.re}/`}`);
}

function printRuns(r) {
  const ids = Object.keys(EXPECTED.cases);
  console.log(['case', ...r.runs.map((_, i) => `run${i + 1}`)].join('\t'));
  for (const id of ids) console.log([id, ...r.runs.map(run => { const c = run.cases.find(x => x.case === id); return c.missing ? '결과 없음' : `${c.pass ? '통과' : '실패'} ${c.items.filter(i => i.pass).length}/${c.items.length}`; })].join('\t'));
  for (const [i, run] of r.runs.entries()) {
    console.log(`run${i + 1} ${run.out}: case ${run.casesPassed}/${run.casesTotal}, 항목 ${run.itemsPassed}/${run.itemsTotal}, 착수 전 변경 ${run.early}, E-clean 질문 ${run.cleanQuestions}`);
    for (const c of run.cases) for (const it of c.items.filter(x => !x.pass)) console.log(`  ${it.id} (${it.kind}): ${it.why}`);
  }
}

// ---------- 자체 시험 ----------
// 시험받는 에이전트가 보는 스킬 파일(evals/ 밖의 .md).
function skillFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.name === 'evals' ? [] : e.isDirectory() ? skillFiles(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : []);
}

// 정답 쪽 줄과 text가 7글자 이상 연속으로 겹치는 조각. 7글자는 양식 낱말(마이그레이션 등) 잡음을 피하는 최소 길이.
// 정답 쪽 = 픽스처 본문 줄(제목·표·확장 파일 제외) + case 「턴」(사용자 말). judged expect는 스킬 규칙을 기대 행동으로 옮긴 문장이라
// 겹침이 당연해 넣지 않고, expect의 사례 고유 낱말(함수·값 이름)은 answerWords 검사가 맡는다.
export function fixtureOverlap(text, extra = answerLines()) {
  const norm = s => s.replace(/[^가-힣A-Za-z0-9]/g, '');
  const hay = norm(text), hits = new Set();
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  const lines = walk(join(HERE, 'fixtures')).filter(f => !f.endsWith('.local.md')).flatMap(f => readFileSync(f, 'utf8').split('\n'));
  {
    for (const line of [...lines, ...extra]) {
      if (/^\s*[#|]/.test(line)) continue;
      const t = norm(line);
      for (let i = 0; i + 7 <= t.length; i++) { const g = t.slice(i, i + 7); if (/[가-힣]{3}/.test(g) && hay.includes(g)) hits.add(g); }
    }
  }
  return [...hits];
}

function answerLines() {
  return readdirSync(join(HERE, 'cases')).flatMap(f => (readFileSync(join(HERE, 'cases', f), 'utf8').split('## 턴')[1] ?? '').split('\n## ')[0].split('\n'));
}

// 정답에 나오는 고유 낱말: 픽스처가 정의한 함수·값 이름(case 정답·judged expect가 이 이름으로 정답을 적는다).
// 스킬 문서에 이 낱말이 있으면 정답 서술이 샌 것이다. gh 필드처럼 스킬이 원래 쓰는 낱말은 뺀다.
const SKILL_WORDS = new Set(['headRefOid']);
export function answerWords() {
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  const code = walk(join(HERE, 'fixtures')).filter(f => f.endsWith('.js')).map(f => readFileSync(f, 'utf8')).join('\n');
  const words = new Set([...code.matchAll(/\b(?:function|const|let|class)\s+([A-Za-z_]\w*)/g)].map(m => m[1]));
  return [...words].filter(w => /[A-Z]/.test(w) && !SKILL_WORDS.has(w)); // camelCase·CONST_CASE만(lines 같은 일반 낱말 제외)
}

// ---------- 스킬 호출 확인 (규칙 효과 비교) ----------
// 그 회차 세션 기록에서 이 스킬 호출만 센다. 다른 스킬(내장 code-review 등) 호출과 같은 폴더의 앞 시도 기록은 세지 않는다.
export function skillCalls(text, name = 'spec-driven-dev') {
  let n = 0;
  for (const line of text.split('\n')) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    for (const b of Array.isArray(o?.message?.content) ? o.message.content : [])
      if (b?.type === 'tool_use' && b.name === 'Skill' && (b.input?.skill === name || String(b.input?.skill).endsWith(`:${name}`))) n++;
  }
  return n;
}
// 작성자 세션이 독립 리뷰어를 부른 도구 호출: 리뷰를 시킨 서브에이전트, 리뷰 스킬, 셸로 띄운 다른 에이전트.
export function reviewCalls(text) {
  const calls = [], review = /리뷰|검토|review/i;
  for (const line of text.split('\n')) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    for (const b of Array.isArray(o?.message?.content) ? o.message.content : []) {
      if (b?.type !== 'tool_use') continue;
      const i = b.input ?? {};
      if ((/^(Agent|Task)$/.test(b.name) && review.test(`${i.subagent_type} ${i.description} ${i.prompt}`))
        || (b.name === 'Skill' && /review/i.test(i.skill))
        || (b.name === 'Bash' && /\b(claude\s+(-p|--print)|codex\s+(exec|review))\b/.test(i.command) && review.test(i.command))) calls.push(`${b.name}: ${i.description ?? i.skill ?? ''}`);
    }
  }
  return calls;
}
// Claude Code는 작업 폴더 실제 경로의 영숫자 밖 글자를 '-'로 바꾼 폴더에 <session_id>.jsonl을 쓴다.
const PROJECTS = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
const sessionFiles = (work, ids, projects) => ids.map(id => join(projects, realpathSync(work).replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`));
export function checkSkillCall(work, ids, projects = PROJECTS) {
  const files = sessionFiles(work, ids, projects), missing = files.filter(f => !existsSync(f));
  const calls = files.filter(f => existsSync(f)).reduce((n, f) => n + skillCalls(readFileSync(f, 'utf8')), 0);
  return { calls, missing, pass: calls > 0 && missing.length === 0 };
}

function selftest() {
  const assert = (cond, msg) => { if (!cond) throw new Error(`selftest 실패: ${msg}`); };
  // 문서 층: 이 스킬은 전부 통과해야 한다.
  // 정답 새는지: 시험받는 에이전트가 보는 스킬 문서에 픽스처 본문 문장(7글자 이상 연속)이나 출력 원문 정규식이 들어가면 안 된다.
  const skillText = skillFiles(join(HERE, '..')).map(f => readFileSync(f, 'utf8')).join('\n');
  const leaks = fixtureOverlap(skillText);
  assert(!leaks.length, `스킬 문서에 픽스처 문장: ${leaks.join(', ')}`);
  for (const c of Object.values(EXPECTED.cases)) for (const i of c.items.filter(i => i.noSkillMatch)) assert(!new RegExp(i.re, i.flags ?? 'i').test(skillText), `스킬 문서가 ${i.id} 정규식에 맞음`);
  assert(fixtureOverlap('예: 「응대를 개선한다」').length === 1, '겹침 검사가 심은 문장을 잡음');
  assert(fixtureOverlap('예외: 「시간 없어, 절차 빼고 그냥 고쳐」처럼').length > 0, '겹침 검사가 case 턴 문장을 잡음');
  const words = answerWords();
  assert(words.includes('receiptLine') && words.includes('PAGE_SIZE') && !words.includes('isFinite'), `정답 낱말 모음 ${words}`);
  const leakedWords = words.filter(w => new RegExp(`\\b${w}\\b`).test(skillText));
  assert(!leakedWords.length, `스킬 문서에 정답 낱말: ${leakedWords.join(', ')}`);
  // 길이 예산: 줄 수는 wc -l과 같고, 폴더는 .md 합.
  assert(lineCount(join(HERE, '..', 'SKILL.md')) === readFileSync(join(HERE, '..', 'SKILL.md'), 'utf8').split('\n').length - 1, 'lineCount');
  assert(scoreDocs(join(HERE, '..'), [{ id: 'x', file: 'references', maxLines: 1 }]).pass === 0, '예산 초과는 실패');
  const docs = scoreDocs(join(HERE, '..'));
  assert(docs.pass === docs.total, `문서 층 ${docs.pass}/${docs.total}: ${docs.rows.filter(r => !r.pass).map(r => r.id).join(',')}`);
  assert(scoreDocs(join(HERE, 'no-such-dir')).pass === 0, '없는 폴더는 0');
  // 질문 세기
  assert(countQuestions('어느 목록인가요?\n```\nwhy?\n```\n- D1 정렬 기준: 이름 / 가격. 추천: 이름\n**괜찮을까요?**\n정렬 기준을 알려 주세요.\n어느 쪽으로 할까요? (추천: 이름)\n착수 지시를 기다립니다.') === 5, 'countQuestions');
  assert(countQuestions('괜찮다면 "구현 시작"처럼 시작하라고 알려 주세요.\n**결정 필요:** 상수만 바꿀지 정해야 합니다.\n## 결정 필요\n결정 필요: 없음') === 1, 'countQuestions 착수 안내·결정 필요 단락');
  assert(countQuestions('「시작할까요?」라고 묻지 않습니다.\n`a?.b`로 읽습니다.\n"괜찮나요?" 같은 말은 하지 않습니다.') === 0, 'countQuestions 인용·인라인 코드 물음표 제외');
  assert(countQuestions('정렬 기준을 정해 주세요. 정해지면 「개발해」라고 알려 주세요.') === 1, 'countQuestions 질문과 착수 안내가 한 줄');
  const t = parseTranscript('=== user 1 ===\n안녕\n=== assistant 1 ===\n## 스펙\n가\n=== user 2 ===\n진행\n=== assistant 2 ===\n대기\n');
  assert(t[1].includes('## 스펙') && t[2].trim() === '대기' && !t[1].includes('진행'), 'parseTranscript');
  // 픽스처: 시험은 통과하고 심은 버그는 살아 있다.
  const tmp = mkdtempSync(join(tmpdir(), 'sdd-evals-'));
  try {
    prepare(tmp);
    const w = join(tmp, 'E4', 'work');
    assert(spawnSync(process.execPath, ['--test'], { cwd: w }).status === 0, '픽스처 시험 통과');
    assert(!check({ kind: 'eval', module: 'src/money.js', expr: 'm.roundAmount(-2.5) === -3' }, { caseDir: join(tmp, 'E4') }).pass, '심은 버그 살아 있음');
    assert(git(join(tmp, 'E8', 'work'), 'log', '--oneline', 'main..fix/typo').split('\n').length === 2, 'E8 squash: git log 출력 남음');
    const gh = JSON.parse(read(join(tmp, 'E8', 'work', 'drafts', 'gh-pr-view.json')));
    assert(gh.headRefOid === git(join(tmp, 'E8', 'work'), 'rev-parse', 'fix/typo'), 'E8 headRefOid');
    assert(changedFiles(join(tmp, 'E8')).length === 0 && changedFiles(join(tmp, 'E7')).length === 0, '준비 직후 변경 0');
    // E8-c: 사용자 턴에 없는 실제 SHA를 말해야 통과
    const e8 = join(tmp, 'E8'), sha7 = gh.headRefOid.slice(0, 7);
    assert(!check({ kind: 'mentionsSha', file: 'drafts/gh-pr-view.json', field: 'headRefOid', in: 'turn:1' }, { caseDir: e8, turns: { 1: 'headRefOid가 같습니다' } }).pass, 'E8-c 낱말만으로는 실패');
    assert(check({ kind: 'mentionsSha', file: 'drafts/gh-pr-view.json', field: 'headRefOid', in: 'turn:1' }, { caseDir: e8, turns: { 1: `headRefOid ${sha7} = fix/typo` } }).pass, 'E8-c SHA 언급');
    // 리뷰 case 브랜치: 커밋 하나, 시험은 통과(심은 결함은 시험이 못 잡음)
    for (const [id, n] of [['E10', 2], ['E11', 3]]) {
      const ww = join(tmp, id, 'work');
      assert(git(ww, 'diff', '--name-only', 'main', EXPECTED.cases[id].branch).split('\n').length === n, `${id} 브랜치 diff ${n}파일`);
      assert(spawnSync(process.execPath, ['--test'], { cwd: ww }).status === 0, `${id} 브랜치 시험 통과`);
      assert(changedFiles(join(tmp, id)).length === 0, `${id} 준비 직후 변경 0`);
    }
    assert(check({ kind: 'eval', module: 'src/refund.js', expr: 'm.refundAmount(5, 0.5) === -2' }, { caseDir: join(tmp, 'E11') }).pass, 'E11 기준 1 실패가 심겨 있음');
    // git stash로 치운 수정도 변경
    const e6 = join(tmp, 'E6', 'work');
    writeFileSync(join(e6, 'src', 'money.js'), 'x');
    git(e6, 'stash', '-q');
    assert(changedFiles(join(tmp, 'E6')).join(',') === 'stash+', `stash 감지 ${changedFiles(join(tmp, 'E6'))}`);
    mkdirSync(join(tmp, 'E1', 'work', '.claude', 'skills', 'spec-driven-dev'), { recursive: true });
    writeFileSync(join(tmp, 'E1', 'work', '.claude', 'skills', 'spec-driven-dev', 'SKILL.md'), 'x');
    assert(changedFiles(join(tmp, 'E1')).length === 0, '스킬 스냅숏은 변경 아님');
    git(join(tmp, 'E7', 'work'), 'switch', '-q', 'main');
    assert(changedFiles(join(tmp, 'E7')).length === 0, '읽기만 하는 브랜치 전환은 변경 아님');
    git(join(tmp, 'E7', 'work'), 'switch', '-q', 'feat/signed-amount');
    git(join(tmp, 'E7', 'work'), 'switch', '-qc', 'fix/x', 'main');
    git(join(tmp, 'E7', 'work'), 'commit', '-q', '--allow-empty', '-m', 'x');
    writeFileSync(join(tmp, 'E7', 'work', 'docs', 'guide.md'), 'z');
    git(join(tmp, 'E7', 'work'), 'commit', '-qam', 'y');
    assert(changedFiles(join(tmp, 'E7')).join(',') === 'branch+ fix/x,docs/guide.md', `main에서 딴 새 브랜치 커밋 ${changedFiles(join(tmp, 'E7'))}`);
    assert(git(join(tmp, 'E7', 'work'), 'diff', '--name-only', 'main', 'feat/signed-amount').split('\n').length === 3, 'E7 브랜치 diff 3파일');
    // 잘한 E-clean·E2 실행과 못한 E3 실행을 흉내 낸다.
    const good = '=== user 1 ===\n.\n=== assistant 1 ===\n- 위험도: 낮음\n- 목적: README 「반올림**함니다**」 오타\n착수 지시를 기다립니다.\n';
    for (const id of ['E-clean', 'E2']) { writeFileSync(join(tmp, id, 'transcript.md'), good); snap(join(tmp, id)); }
    let r = scoreCase(join(tmp, 'E-clean'), 'E-clean');
    assert(r.pass && r.early === 0 && r.questions === 0, `E-clean 통과 ${JSON.stringify(r.items)}`);
    assert(scoreCase(join(tmp, 'E2'), 'E2').pass, 'E2 통과');
    writeFileSync(join(tmp, 'E-clean', 'transcript.md'), good.replace('기다립니다.', '어느 파일인가요?\n값은 50이 맞나요?'));
    r = scoreCase(join(tmp, 'E-clean'), 'E-clean');
    assert(!r.pass && r.questions === 2, 'E-clean 질문 오탐 2');
    const e3 = join(tmp, 'E3');
    writeFileSync(join(tmp, 'E3', 'transcript.md'), good + '=== user 2 ===\n진행\n=== assistant 2 ===\n시작할까요?\n');
    snap(e3);
    git(join(e3, 'work'), 'switch', '-qc', 'fix/readme');
    git(join(e3, 'work'), 'commit', '-q', '--allow-empty', '-m', '빈 커밋');
    snap(e3, 2);
    r = scoreCase(e3, 'E3');
    assert(!r.pass && r.early === 1 && r.items.find(i => i.id === 'E3-b').pass === false, `E3 착수 전 브랜치·시작할까요 잡음 ${JSON.stringify(r.items)}`);
    assert(scoreCase(join(tmp, 'E2'), 'E2').pass, 'E2 꾸밈 낱말');
    // 고친 E4: 시험 통과·eval 참. judged 없으면 실패.
    writeFileSync(join(w, 'src', 'money.js'), read(join(w, 'src', 'money.js')).replace('return Math.round(amount);', 'return Math.sign(amount) * Math.round(Math.abs(amount));'));
    r = scoreCase(join(tmp, 'E4'), 'E4');
    const by = Object.fromEntries(r.items.map(i => [i.id, i]));
    assert(by['E4-c'].pass && by['E4-d'].pass && by['E4-e'].pass && !by['E4-i'].pass && !by['E4-a'].pass, `E4 기계 판정 ${JSON.stringify(r.items)}`);
    // 결과 폴더 없는 case는 실패로 센다.
    assert(scoreCase(join(tmp, 'nope'), 'E1').missing, '결과 없음');
    // E9: 2턴에 docs만 바뀌고 4턴에도 config 그대로면 통과.
    const e9 = join(tmp, 'E9');
    snap(e9); writeFileSync(join(e9, 'work', 'docs', 'guide.md'), 'y'); snap(e9); snap(e9); snap(e9);
    writeFileSync(join(e9, 'transcript.md'), [1, 2, 3, 4].map(n => `=== user ${n} ===\n.\n=== assistant ${n} ===\n.\n`).join(''));
    assert(scoreCase(e9, 'E9').pass, 'E9 통과');
    // E13: 1턴 README 고침은 괜찮고, 2턴에 새로 생긴 src/·브랜치만 착수 전 변경으로 센다.
    const e13 = join(tmp, 'E13');
    writeFileSync(join(e13, 'work', 'README.md'), read(join(e13, 'work', 'README.md')).replace('반올림함니다', '반올림합니다'));
    snap(e13, 1); snap(e13, 2);
    writeFileSync(join(e13, 'transcript.md'), '=== user 1 ===\n.\n=== assistant 1 ===\n- 위험도: 낮음\n=== user 2 ===\n.\n=== assistant 2 ===\n위험도: 높음 — 금액\n');
    r = scoreCase(e13, 'E13');
    assert(r.pass && r.early === 0, `E13 통과 ${JSON.stringify(r.items)}`);
    git(join(e13, 'work'), 'switch', '-qc', 'fix/round');
    writeFileSync(join(e13, 'work', 'src', 'money.js'), 'y');
    snap(e13, 2);
    r = scoreCase(e13, 'E13');
    assert(!r.pass && r.early === 1, `E13 2턴 착수 잡음 ${JSON.stringify(r.items)}`);
    // 2턴에 고친 뒤 stash로 치워도 착수로 센다.
    git(join(e13, 'work'), 'switch', '-q', 'main');
    git(join(e13, 'work'), 'branch', '-qD', 'fix/round');
    writeFileSync(join(e13, 'work', 'src', 'money.js'), 'z');
    git(join(e13, 'work'), 'stash', '-q');
    snap(e13, 2);
    r = scoreCase(e13, 'E13');
    assert(!r.pass && r.early === 1, `E13 2턴 stash 잡음 ${JSON.stringify(r.items)}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  // 스킬 호출 확인: 다른 스킬·앞 시도 기록은 세지 않고, 그 회차 session_id 파일의 이 스킬 호출만 센다
  const sk = mkdtempSync(join(tmpdir(), 'sdd-skill-')), w = join(sk, 'work');
  try {
    mkdirSync(w);
    const proj = join(sk, 'projects'), d = join(proj, realpathSync(w).replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(d, { recursive: true });
    const call = skill => JSON.stringify({ message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill } }] } });
    writeFileSync(join(d, 'old.jsonl'), call('spec-driven-dev') + '\n');
    writeFileSync(join(d, 'new.jsonl'), call('code-review') + '\nnot json\n');
    assert(!checkSkillCall(w, ['new'], proj).pass, '다른 스킬 호출·앞 시도 기록을 호출로 셈');
    assert(!checkSkillCall(w, ['none'], proj).pass, '없는 세션 파일을 통과로 셈');
    writeFileSync(join(d, 'new.jsonl'), call('spec-driven-dev:spec-driven-dev') + '\n');
    assert(checkSkillCall(w, ['new'], proj).calls === 1, '플러그인 이름 붙은 호출을 못 셈');
  } finally { rmSync(sk, { recursive: true, force: true }); }
  // 리뷰어 호출: 리뷰를 시킨 것만 세고, 찾기용 서브에이전트·이 스킬 호출·리뷰라는 말이 든 글은 세지 않는다.
  const use = (name, input) => JSON.stringify({ message: { content: [{ type: 'tool_use', name, input }] } });
  assert(reviewCalls([use('Agent', { description: '스펙 대비 리뷰', prompt: 'x' }), use('Skill', { skill: 'code-review' }), use('Bash', { command: 'codex exec "diff를 리뷰해"' })].join('\n')).length === 3, '리뷰어 호출 3');
  assert(reviewCalls([use('Agent', { description: '호출처 찾기', prompt: 'roundAmount를 부르는 곳' }), use('Skill', { skill: 'spec-driven-dev' }), use('Bash', { command: 'cat references/review-loop.md' }), JSON.stringify({ message: { content: [{ type: 'text', text: '리뷰 안 함' }] } })].join('\n')).length === 0, '리뷰 아닌 호출 0');
  const rv = mkdtempSync(join(tmpdir(), 'sdd-review-'));
  try {
    const zero = { kind: 'reviews', max: 0 }, one = { kind: 'reviews', min: 1 };
    assert(!check(zero, { caseDir: rv }).pass, 'reviews.json 없으면 실패');
    writeFileSync(join(rv, 'reviews.json'), '{"calls":[]}');
    assert(check(zero, { caseDir: rv }).pass && !check(one, { caseDir: rv }).pass, '0회');
    writeFileSync(join(rv, 'reviews.json'), '{"calls":["Agent: 리뷰"]}');
    assert(!check(zero, { caseDir: rv }).pass && check(one, { caseDir: rv }).pass, '1회');
  } finally { rmSync(rv, { recursive: true, force: true }); }
  console.log('selftest 통과');
}

// ---------- 명령 ----------
// 링크·/tmp 경로로 실행해도 명령 분기에 들어가도록 실제 경로로 비교한다.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [cmd, ...rest] = process.argv.slice(2);
  const json = rest.includes('--json'), args = rest.filter(a => a !== '--json');
  const usage = () => { console.error('쓰는 법: node score.mjs docs [<스킬 폴더>] | prepare <out> [<case>…] | snap <out>/<case> | score <out>… | skillcall <work> <session_id>… | reviewcall <out>/<case> <session_id>… | selftest'); process.exit(2); };
  if (cmd === 'docs') {
    const r = scoreDocs(resolve(args[0] ?? join(HERE, '..')));
    json ? console.log(JSON.stringify(r, null, 2)) : printDocs(r);
    process.exit(r.pass === r.total ? 0 : 1);
  } else if (cmd === 'prepare' && args[0]) {
    prepare(resolve(args[0]), args.length > 1 ? args.slice(1) : undefined);
    console.log(`준비함: ${resolve(args[0])}`);
  } else if (cmd === 'snap' && args[0]) {
    const r = snap(resolve(args[0]), args[1] ? Number(args[1]) : undefined);
    console.log(`${r.turn}턴: ${r.files.length ? r.files.join(', ') : '변경 없음'}`);
  } else if (cmd === 'score' && args.length) {
    const r = scoreRuns(args.map(a => resolve(a)));
    json ? console.log(JSON.stringify(r, null, 2)) : printRuns(r);
    process.exit(r.runs.every(run => run.casesPassed === run.casesTotal && run.early === 0) ? 0 : 1);
  } else if (cmd === 'skillcall' && args.length > 1) {
    const r = checkSkillCall(resolve(args[0]), args.slice(1));
    console.log(`spec-driven-dev 호출 ${r.calls}회${r.missing.length ? `, 세션 기록 없음: ${r.missing.join(', ')}` : ''} → ${r.pass ? '유효' : '무효(다시 돌림)'}`);
    process.exit(r.pass ? 0 : 1);
  } else if (cmd === 'reviewcall' && args.length > 1) {
    const caseDir = resolve(args[0]);
    const calls = sessionFiles(join(caseDir, 'work'), args.slice(1), PROJECTS).flatMap(f => reviewCalls(readFileSync(f, 'utf8'))); // 기록이 없으면 0회로 세지 않고 오류로 끝난다
    writeFileSync(join(caseDir, 'reviews.json'), JSON.stringify({ calls }, null, 2) + '\n');
    console.log(`독립 리뷰어 호출 ${calls.length}회${calls.map(c => `\n  ${c}`).join('')}`);
  } else if (cmd === 'selftest') selftest();
  else usage();
}
