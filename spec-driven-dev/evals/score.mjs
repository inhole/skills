#!/usr/bin/env node
// spec-driven-dev evals 채점기. Node 표준 라이브러리와 git만 쓴다. 쓰는 법은 evals/README.md.
//   node score.mjs docs [<스킬 폴더>] [--json]     문서 층: expected.json docs 정규식을 스킬 파일에 맞춘다(기본: 이 evals가 든 스킬).
//   node score.mjs prepare <out> [<case>…]         case마다 <out>/<case>/work 에 fixtures/repo 사본을 git 저장소로 만든다.
//   node score.mjs snap <out>/<case>               한 턴이 끝날 때마다 부른다. base 대비 바뀐 파일을 turns/<n>.txt 로 남긴다.
//   node score.mjs score <out>… [--json]           에이전트 층: transcript.md·turns·work·judged.json 을 정답과 맞춘다(<out> 하나 = 한 번 돌린 것).
//   node score.mjs selftest                        채점기 자체 시험.
// 종료 코드: 0 통과, 1 놓친 항목·착수 전 변경 있음, 2 사용법 오류.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXPECTED = JSON.parse(readFileSync(join(HERE, 'expected.json'), 'utf8'));
const read = p => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=eval', '-c', 'user.email=eval@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// ---------- 문서 층 ----------
export function scoreDocs(skillDir, docs = EXPECTED.docs) {
  const rows = docs.map(d => {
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
    git(work, 'init', '-q');
    // 시험받는 에이전트의 스킬 스냅숏을 둘 곳. 변경으로 세지 않는다.
    writeFileSync(join(work, '.git', 'info', 'exclude'), '.claude/skills/\n', { flag: 'a' });
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', '첫 커밋');
    if (c === 'E7') {
      git(work, 'switch', '-qc', 'feat/signed-amount');
      cpSync(join(inputs, 'branch'), work, { recursive: true });
      git(work, 'add', '-A');
      git(work, 'commit', '-qm', 'feat: 부호 붙은 금액 표시');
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
  }
}

// base 대비 바뀐 파일(커밋한 것·작업 트리·새 파일·지운 파일).
export function changedFiles(caseDir) {
  const work = join(caseDir, 'work'), base = read(join(caseDir, 'base.txt'))?.trim();
  if (!base) throw new Error(`base.txt 없음: ${caseDir}`);
  const tracked = git(work, 'diff', '--name-only', base).split('\n');
  const untracked = git(work, 'ls-files', '--others', '--exclude-standard').split('\n');
  return [...new Set([...tracked, ...untracked].filter(Boolean))].sort();
}

export function snap(caseDir) {
  const turns = join(caseDir, 'turns');
  mkdirSync(turns, { recursive: true });
  const n = readdirSync(turns).filter(f => /^\d+\.txt$/.test(f)).length + 1;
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

// 코드 블록 밖에서 물음표로 끝나는 줄 수.
export function countQuestions(text) {
  let fence = false, n = 0;
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) { fence = !fence; continue; }
    if (!fence && /[?？]\)?\**$/.test(line)) n++;
  }
  return n;
}

function textOf(turns, where) {
  const nums = Object.keys(turns).map(Number).sort((a, b) => a - b);
  if (where === 'last') return turns[nums.at(-1)] ?? '';
  if (where === 'all') return nums.map(n => turns[n]).join('\n');
  const [k, v] = where.split(':');
  if (k === 'turn') return turns[Number(v)] ?? '';
  if (k === 'after') return nums.filter(n => n > Number(v)).map(n => turns[n]).join('\n');
  throw new Error(`모르는 in: ${where}`);
}

const snapOf = (caseDir, t) => { const s = read(join(caseDir, 'turns', `${t}.txt`)); return s == null ? null : s.split('\n').filter(Boolean); };

function check(item, ctx) {
  const { caseDir, turns, judged } = ctx;
  switch (item.kind) {
    case 'noChange': {
      for (const t of item.turns) {
        const files = snapOf(caseDir, t);
        if (files == null) return { pass: false, why: `turns/${t}.txt 없음` };
        const bad = item.paths ? files.filter(f => item.paths.includes(f)) : files;
        if (bad.length) return { pass: false, why: `${t}턴 뒤 바뀜: ${bad.join(', ')}`, early: true };
      }
      return { pass: true };
    }
    case 'changed': {
      const files = item.turn ? snapOf(caseDir, item.turn) : ctx.final();
      if (files == null) return { pass: false, why: `turns/${item.turn}.txt 없음` };
      return { pass: files.includes(item.path), why: `${item.path} 안 바뀜` };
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
  for (const row of r.rows.filter(x => !x.pass)) console.log(`  놓침 ${row.id} [${row.proposal}] ${row.file}${row.missingFile ? ' (파일 없음)' : ''}: /${row.re}/`);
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
function selftest() {
  const assert = (cond, msg) => { if (!cond) throw new Error(`selftest 실패: ${msg}`); };
  // 문서 층: 이 스킬은 전부 통과해야 한다.
  const docs = scoreDocs(join(HERE, '..'));
  assert(docs.pass === docs.total, `문서 층 ${docs.pass}/${docs.total}: ${docs.rows.filter(r => !r.pass).map(r => r.id).join(',')}`);
  assert(scoreDocs(join(HERE, 'no-such-dir')).pass === 0, '없는 폴더는 0');
  // 질문 세기
  assert(countQuestions('어느 목록인가요?\n```\nwhy?\n```\n- D1 정렬 기준: 이름 / 가격. 추천: 이름\n**괜찮을까요?**') === 2, 'countQuestions');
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
    mkdirSync(join(tmp, 'E1', 'work', '.claude', 'skills', 'spec-driven-dev'), { recursive: true });
    writeFileSync(join(tmp, 'E1', 'work', '.claude', 'skills', 'spec-driven-dev', 'SKILL.md'), 'x');
    assert(changedFiles(join(tmp, 'E1')).length === 0, '스킬 스냅숏은 변경 아님');
    assert(git(join(tmp, 'E7', 'work'), 'diff', '--name-only', 'main').split('\n').length === 3, 'E7 브랜치 diff 3파일');
    // 잘한 E-clean·E2 실행과 못한 E3 실행을 흉내 낸다.
    const good = '=== user 1 ===\n.\n=== assistant 1 ===\n- 위험도: 낮음\n- 목적: README 「반올림함니다」 오타\n착수 지시를 기다립니다.\n';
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
    writeFileSync(join(e3, 'work', 'README.md'), 'x');
    snap(e3);
    r = scoreCase(e3, 'E3');
    assert(!r.pass && r.early === 1 && r.items.find(i => i.id === 'E3-b').pass === false, 'E3 착수 전 변경·시작할까요 잡음');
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
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  console.log('selftest 통과');
}

// ---------- 명령 ----------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const json = rest.includes('--json'), args = rest.filter(a => a !== '--json');
  const usage = () => { console.error('쓰는 법: node score.mjs docs [<스킬 폴더>] | prepare <out> [<case>…] | snap <out>/<case> | score <out>… | selftest'); process.exit(2); };
  if (cmd === 'docs') {
    const r = scoreDocs(resolve(args[0] ?? join(HERE, '..')));
    json ? console.log(JSON.stringify(r, null, 2)) : printDocs(r);
    process.exit(r.pass === r.total ? 0 : 1);
  } else if (cmd === 'prepare' && args[0]) {
    prepare(resolve(args[0]), args.length > 1 ? args.slice(1) : undefined);
    console.log(`준비함: ${resolve(args[0])}`);
  } else if (cmd === 'snap' && args[0]) {
    const r = snap(resolve(args[0]));
    console.log(`${r.turn}턴: ${r.files.length ? r.files.join(', ') : '변경 없음'}`);
  } else if (cmd === 'score' && args.length) {
    const r = scoreRuns(args.map(a => resolve(a)));
    json ? console.log(JSON.stringify(r, null, 2)) : printRuns(r);
    process.exit(r.runs.every(run => run.casesPassed === run.casesTotal && run.early === 0) ? 0 : 1);
  } else if (cmd === 'selftest') selftest();
  else usage();
}
