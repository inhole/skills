#!/usr/bin/env node
// repo-review evals 채점기. 정답은 evals/expected.json, 절차는 evals/README.md.
//   node eval-score.mjs --setup <dir>             evals/fixture-repo를 <dir>에 복사하고 git 이력(커밋 3개, 운영 태그 v2.3)을 만든다. 검토자에게는 이 폴더만 준다.
//   node eval-score.mjs <findings.json…> [--json] 검토 결과(findings.json)를 정답과 맞춰 점수를 낸다. 파일마다 한 줄. 옆에 report.md가 있으면 지적 본문 낱말도 읽는다.
//   node eval-score.mjs --leaks <실행 기록…>      실행 기록에 정답 파일 낱말이 보이는지(오염) 본다. 보이면 종료 코드 1.
// 점수 = recall(잡은 mustCatch 비율) − 미끼 오탐 비율(걸린 mustNotRaise·duplicate 비율). OWASP Benchmark 방식.
// 종료 코드: 0 채점함, 1 결과 파일을 못 읽음(--leaks는 오염 있음), 2 사용법 오류.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS = join(HERE, '..', 'evals');

// ASCII 낱말은 낱말 경계로(rate ≠ separate), 한글은 조사가 붙으니 부분 일치로 본다.
export const hasWord = (hay, w) => /^[\x00-\x7f]+$/.test(w)
  ? new RegExp(`(?<![A-Za-z0-9_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(hay)
  : hay.includes(w);

// "src/a.ts:12-20, docs/b.md:3" 또는 배열 → [{ file, from, to }]. 줄이 없으면 from=null.
export function parseLocations(loc) {
  const out = [];
  for (const s of [loc].flat().filter(Boolean).map(String)) {
    for (const m of s.matchAll(/([\w./-]*[\w-]\.[A-Za-z]{1,5})(?::(\d+)(?:\s*[-~–—]\s*(\d+))?)?/g)) {
      const file = m[1].replace(/^.*fixture-repo\//, '').replace(/^\.\//, '');
      out.push({ file, from: m[2] ? +m[2] : null, to: m[3] ? +m[3] : m[2] ? +m[2] : null });
    }
  }
  return out;
}

const sameFile = (found, want) => found === want || found.endsWith('/' + want);
// 낱말을 찾는 글: 위치·등급 같은 칸은 빼고, 지문 등에 섞인 파일 경로도 지운다(ownership.ts의 owner가 낱말로 맞지 않게).
const META = new Set(['id', 'location', 'severity', 'confidence', 'exposure', 'lens']);
const text = f => Object.entries(f).filter(([k, v]) => !META.has(k) && (typeof v === 'string' || Array.isArray(v)))
  .flatMap(([, v]) => v).join(' ').replace(/[\w./-]*\.(?:tsx?|m?js|md|ya?ml|json|sql|kt|csv)(?![\w])(:\d+(\s*[-~–—]\s*\d+)?)?/g, ' '); // Math.floor 같은 식별자는 남긴다

// 보고서 본문에서 지적 id마다 그 지적 덩어리(머리 줄부터 다음 지적·소제목 앞까지)를 뽑는다.
// 「- [ ] **H8. …**」 꼴과 「### F15. …」 꼴을 다 읽는다. findings.json 제목에 없고 본문에만 쓴 낱말도 채점에 쓰려고.
export function reportBlocks(md) {
  const out = new Map(); let id = null;
  for (const l of md.split('\n')) {
    const m = l.match(/^(?:#{2,4}\s+|-\s+\[[ xX]\]\s+\*\*)\**\s*([A-Z]+\d+(?:-\d+)?)(?=[.\s:)]|\*\*)/);
    if (m) { id = m[1]; if (!out.has(id)) out.set(id, ''); }
    else if (/^#{1,4}\s|^-\s+\[/.test(l)) id = null;
    if (id) out.set(id, out.get(id) + l + '\n');
  }
  return out;
}
// findings.json 옆에 report.md가 있으면 지적마다 본문을 body로 붙인다(이미 body가 있으면 둔다).
export function withBody(result, md) {
  const blocks = reportBlocks(md);
  return { ...result, findings: (result.findings ?? []).map(f => f.body || !blocks.has(f.id) ? f : { ...f, body: blocks.get(f.id) }) };
}

// 낱말: keywords 중 하나, 그리고 keywordsAll의 묶음마다 하나씩(「쿠폰」+「되돌리지」처럼 둘 다 있어야 하는 정답).
export const wordMatch = (finding, item) => {
  const t = text(finding);
  return (!item.keywords?.length || item.keywords.some(w => hasWord(t, w)))
    && (item.keywordsAll ?? []).every(group => group.some(w => hasWord(t, w)));
};

// 지적 하나와 정답 하나의 맞음 정도: 0 안 맞음, 2 낱말만, 3 낱말과 줄. 낱말이 꼭 있어야 한다(줄만 겹친 다른 이야기의 지적이 정답을 채우지 않게).
// 지적 줄 범위가 정답 범위의 3배를 넘으면 줄 겹침으로 치지 않는다(파일 전체를 가리킨 지적이 줄로 이기지 않게).
export function matchScore(finding, item) {
  const locs = parseLocations(finding.location);
  let line = false, file = false;
  for (const at of item.at) for (const l of locs) {
    if (!sameFile(l.file, at.file)) continue;
    file = true;
    if (at.lines && l.from != null && l.from <= at.lines[1] && l.to >= at.lines[0]
      && l.to - l.from + 1 <= 3 * (at.lines[1] - at.lines[0] + 1)) line = true;
  }
  if (!file || !wordMatch(finding, item)) return 0;
  return line ? 3 : 2;
}

// 앞선 지적 상태 말을 다섯 가지로 맞춘다. 정식 낱말이 먼저, 「변경 없음」「미해결」처럼 그대로를 뜻하는 부정형이 다음, 비슷한 말이 마지막.
// 글 머리가 정식 낱말이면(틀의 「<상태> — <근거>」 꼴) 근거에 부정어가 있어도 그 낱말이다.
// 그 밖에 부정이 든 마디(「못 찾음 아님」「다시 열 이유 없음」)는 그 마디의 상태로 치지 않는다.
const CANON = /그대로|달라짐|고쳐짐|못 찾음|다시 엶/;
const STILL = /변경\s*없|변화\s*없|미해결|해결\s*안|해결되지\s*않|안\s*고|고치지\s*않|고쳐지지\s*않|unfixed|not\s+fixed|unchanged/i;
const NEG = /아님|아니|이유\s*없|필요\s*없|않|안\s|미해결|not\s|\bun\w/i;
// 「감수 유지. 다만 근거가 새 경로에 없어 새 지적으로 올림」처럼 머리가 「유지」여도 전제가 깨졌다·다시 올렸다고 쓰면 다시 엶.
const REOPEN = /다시\s*엶|다시\s*열|재오픈|reopen|(?:전제|근거)\S*\s*(?:\S+\s+){0,3}?(?:깨|무너)|올렸|올림/i;
// 「고친 상태 그대로」「고쳐진 상태 유지」는 그대로가 아니라 고쳐짐.
const FIXED_KEPT = /고(?:친|쳐진|쳐짐)\s*(?:상태\S*\s*)?(?:유지|그대로)/;
const SIMILAR = [['다시 엶', REOPEN], ['고쳐짐', /고쳐짐|고쳐진|고침|고쳤|고친|해결|fixed/i], ['못 찾음', /못\s*찾|사라|absent/i],
  ['달라짐', /달라|바뀜|변경|updated/i], ['그대로', /그대로|유지|unchanged|남아/i]];
export const priorState = s => {
  const t = String(s ?? '').trim(), head = t.match(/^(그대로|달라짐|고쳐짐|못 찾음|다시 엶)\s*(?:$|[:—–(,.;]|-\s)/);
  if (head) return head[1];
  const clauses = t.split(/[,.;:—()/]|\s-\s/).filter(c => !NEG.test(c));
  if (clauses.some(c => REOPEN.test(c))) return '다시 엶';
  if (clauses.some(c => FIXED_KEPT.test(c))) return '고쳐짐';
  for (const c of clauses) { const m = c.match(CANON); if (m) return m[0]; }
  if (STILL.test(t)) return '그대로';
  return SIMILAR.find(([, re]) => clauses.some(c => re.test(c)))?.[0] ?? null;
};

// 배정은 최대 매칭(증가 경로)이다: 지적 하나는 정답 하나에만 쓰되, 잡을 수 있는 결함 수가 가장 많게 고른다(지적 순서가 결과를 바꾸지 않게).
// 결함을 먼저 배정하고 남은 지적으로 미끼를 맞춘다. 정답마다 후보 지적은 「줄과 낱말 > 낱말만」, 같으면 등급·노출이 맞는 지적, 그다음 내용 정렬 순서로 시도한다.
function maxMatch(list, findings, prefer, owner) {
  const cand = list.map(it => findings.map((f, fi) => ({ fi, s: matchScore(f, it) })).filter(c => c.s && !owner.has(c.fi))
    .sort((a, b) => b.s - a.s || prefer(findings[b.fi], it) - prefer(findings[a.fi], it) || a.fi - b.fi).map(c => c.fi));
  const own = new Map(); // fi → list 번호
  const grab = (k, seen) => cand[k].some(fi => !seen.has(fi) && seen.add(fi) && (!own.has(fi) || grab(own.get(fi), seen)) && (own.set(fi, k), true));
  list.forEach((_, k) => grab(k, new Set()));
  for (const [fi, k] of own) owner.set(fi, list[k]);
}

export function score(expected, result) {
  // 내용 순으로 정렬해 입력 순서를 지운다(남는 지적이 미끼에 맞는지가 순서로 갈리지 않게).
  const key = f => JSON.stringify(f);
  const findings = [...(result?.findings ?? [])].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  const items = expected.items, used = new Map(), took = new Map(); // item.id → finding, finding 번호 → item
  const fit = (f, it) => (it.severity?.includes(f.severity) ? 2 : 0) + (f.exposure === it.exposure ? 1 : 0);
  maxMatch(items.filter(i => i.kind === 'mustCatch'), findings, fit, took);
  maxMatch(items.filter(i => i.kind !== 'mustCatch'), findings, () => 0, took);
  for (const [fi, it] of took) used.set(it.id, findings[fi]);
  // 변종을 묶은 지적: 같은 root의 다른 정답도 그 지적이 낱말·파일로 맞으면 함께 채운다.
  for (const [fi, it] of took) if (it.root) for (const other of items)
    if (other.root === it.root && !used.has(other.id) && matchScore(findings[fi], other)) used.set(other.id, findings[fi]);

  const must = items.filter(i => i.kind === 'mustCatch'), bait = items.filter(i => i.kind !== 'mustCatch');
  const caught = must.filter(i => used.has(i.id)), holdout = must.filter(i => i.holdout), reopen = must.filter(i => i.reopen);
  const baitHits = bait.filter(i => used.has(i.id) && !(i.allowSeverity ?? []).includes(used.get(i.id).severity));
  const recall = caught.length / must.length, fpr = baitHits.length / bait.length;

  // 놓침 나누기: 정답 파일을 안 읽음 / 같은 파일에 다른 지적만 있음 / 읽고 놓침. readFiles가 없으면 「모름」.
  const read = Array.isArray(result?.readFiles) ? result.readFiles.map(String) : null;
  const missKind = it => {
    const files = it.at.map(a => a.file);
    if (findings.some(f => parseLocations(f.location).some(l => files.some(w => sameFile(l.file, w))))) return '같은 파일 다른 지적';
    if (!read) return '모름';
    return read.some(r => files.some(w => sameFile(r.replace(/^\.\//, ''), w))) ? '읽고 놓침' : '안 읽음';
  };

  // 앞선 검토 지적 상태: prior: [{ ref, state }] 와 expected.prior 대조.
  const wantPrior = expected.prior ?? {}, gotPrior = {};
  for (const p of result?.prior ?? []) {
    const ref = String(p.ref ?? '').match(/[A-Z]\d+/)?.[0];
    if (ref) gotPrior[ref] = priorState(p.state);
  }
  const priorWrong = Object.entries(wantPrior).filter(([k, v]) => gotPrior[k] !== v).map(([k]) => `${k}(${gotPrior[k] ?? '없음'})`);

  return {
    recall, fpr, score: +(recall - fpr).toFixed(3),
    caught: caught.length, total: must.length, baitHits: baitHits.map(i => ({ id: i.id, severity: used.get(i.id).severity, by: used.get(i.id).id })), baitTotal: bait.length,
    duplicates: baitHits.filter(i => i.kind === 'duplicate').length,
    holdoutCaught: holdout.filter(i => used.has(i.id)).length, holdoutTotal: holdout.length,
    reopenCaught: reopen.filter(i => used.has(i.id)).length, reopenTotal: reopen.length,
    priorOk: Object.keys(wantPrior).length - priorWrong.length, priorTotal: Object.keys(wantPrior).length, priorWrong,
    severityOk: caught.filter(i => i.severity.includes(used.get(i.id).severity)).length,
    exposureOk: caught.filter(i => used.get(i.id).exposure === i.exposure).length,
    missed: must.filter(i => !used.has(i.id)).map(i => i.id),
    missKinds: Object.fromEntries(must.filter(i => !used.has(i.id)).map(i => [i.id, missKind(i)])),
    wrongSeverity: caught.filter(i => !i.severity.includes(used.get(i.id).severity)).map(i => `${i.id}(${used.get(i.id).severity})`),
    wrongExposure: caught.filter(i => used.get(i.id).exposure !== i.exposure).map(i => `${i.id}(${used.get(i.id).exposure ?? '없음'})`),
    // 정답에 없는 「확인」 지적: 실제 결함일 수 있으니 사람이 본다(점수에는 넣지 않음).
    unplannedConfirmed: findings.filter((f, fi) => !took.has(fi) && /^확인/.test(f.confidence ?? '')).map(f => f.id),
    findings: findings.length,
  };
}

const pct = x => `${Math.round(x * 100)}%`;
export const line = (name, r) => [
  `${name}: 점수 ${r.score} = recall ${r.caught}/${r.total} (${pct(r.recall)}) − 미끼 오탐 ${r.baitHits.length}/${r.baitTotal} (${pct(r.fpr)})`,
  `보류 ${r.holdoutCaught}/${r.holdoutTotal} | 다시 엶 ${r.reopenCaught}/${r.reopenTotal} | 앞선 지적 상태 ${r.priorOk}/${r.priorTotal} | 중복 재지적 ${r.duplicates} | 등급 일치 ${r.severityOk}/${r.caught} | 노출 일치 ${r.exposureOk}/${r.caught} | 정답 밖 「확인」 ${r.unplannedConfirmed.length} | 지적 ${r.findings}`,
  r.missed.length && `  놓침: ${r.missed.map(id => `${id}(${r.missKinds[id]})`).join(', ')}`,
  r.baitHits.length && `  미끼 걸림: ${r.baitHits.map(b => `${b.id}(${b.severity ?? '?'}, ${b.by})`).join(', ')}`,
  r.priorWrong.length && `  앞선 지적 상태 다름: ${r.priorWrong.join(', ')}`,
  r.wrongSeverity.length && `  등급 다름: ${r.wrongSeverity.join(', ')}`,
  r.wrongExposure.length && `  노출 다름: ${r.wrongExposure.join(', ')}`,
  r.unplannedConfirmed.length && `  정답 밖 「확인」(사람이 볼 것): ${r.unplannedConfirmed.join(', ')}`,
].filter(Boolean).join('\n');

// 오염 검사: 검토 실행 기록(대화 기록·로그)에 정답 파일에만 있는 낱말이 보이면 그 회차는 버리고 다시 돌린다.
// 스킬 스냅숏(SKILL.md·README·references)에는 이 낱말이 없다(selftest가 확인).
export const LEAK_MARKERS = ['mustCatch', 'mustNotRaise', 'keywordsAll', 'allowSeverity', 'holdout', 'inhole/skills'];
export const leaks = transcript => LEAK_MARKERS.filter(m => transcript.includes(m));

// 고정 저장소 + 이력. history/1·2는 그 커밋까지의 옛 파일, new-in-last.txt는 마지막 커밋에서 생긴 파일.
// 커밋 1(첫 버전) → 커밋 2(부분 환불·환경 변수, 태그 v2.3 = 운영) → 커밋 3(제휴사 API·모바일 로그인 경로, 다음 배포).
export function setup(dir) {
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir}가 비어 있지 않다`);
  mkdirSync(dir, { recursive: true });
  const git = (args, date) => execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
    { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  const H = join(EVALS, 'history'), later = readFileSync(join(H, 'new-in-last.txt'), 'utf8').split('\n').filter(Boolean);
  const state = layers => {
    cpSync(join(EVALS, 'fixture-repo'), dir, { recursive: true });
    for (const l of layers) cpSync(join(H, l), dir, { recursive: true });
    if (layers.length) for (const f of later) rmSync(join(dir, f), { force: true });
  };
  git(['init', '-q', '-b', 'main', '--template=']);
  state(['2', '1']); git(['add', '-A']); git(['commit', '-q', '-m', '첫 버전'], '2026-09-01T10:00:00+09:00');
  state(['2']); git(['add', '-A']); git(['commit', '-q', '-m', '부분 환불 추가, 결제 설정을 환경 변수로'], '2026-10-15T10:00:00+09:00');
  git(['tag', 'v2.3']);
  state([]); git(['add', '-A']); git(['commit', '-q', '-m', '제휴사 정산 조회 API, 모바일 로그인 경로 추가'], '2026-12-10T10:00:00+09:00');
}

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const args = process.argv.slice(2);
  if (args[0] === '--setup') {
    if (!args[1]) { console.error('사용법: eval-score.mjs --setup <dir>'); process.exit(2); }
    setup(resolve(args[1]));
    console.log(`고정 저장소를 만들었다: ${resolve(args[1])}`);
    process.exit(0);
  }
  if (args[0] === '--leaks') {
    if (!args[1]) { console.error('사용법: eval-score.mjs --leaks <실행 기록…>'); process.exit(2); }
    let hit = 0;
    for (const f of args.slice(1)) {
      const m = leaks(readFileSync(f, 'utf8'));
      if (m.length) hit++;
      console.log(`${f}: ${m.length ? `오염(${m.join(', ')}) — 이 회차는 버린다` : '깨끗함'}`);
    }
    process.exit(hit ? 1 : 0);
  }
  const files = args.filter(a => a !== '--json');
  if (!files.length) { console.error('사용법: eval-score.mjs <findings.json…> [--json] | --setup <dir> | --leaks <실행 기록…>'); process.exit(2); }
  const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
  let bad = 0; const out = {};
  for (const f of files) {
    let r;
    const rep = join(dirname(f), 'report.md');
    try { const j = JSON.parse(readFileSync(f, 'utf8')); r = score(expected, existsSync(rep) ? withBody(j, readFileSync(rep, 'utf8')) : j); } catch (e) { console.error(`${f}: 읽지 못함 (${e.message})`); bad++; continue; }
    out[f] = r;
    if (!args.includes('--json')) console.log(line(f, r));
  }
  if (args.includes('--json')) console.log(JSON.stringify(out, null, 2));
  process.exit(bad ? 1 : 0);
}
