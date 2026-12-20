#!/usr/bin/env node
// repo-review evals 채점기. 정답은 evals/expected.json, 절차는 evals/README.md.
//   node eval-score.mjs --setup <dir>             evals/fixture-repo를 <dir>에 복사하고 git 이력(커밋 3개, 운영 태그 v2.3)을 만든다. 검토자에게는 이 폴더만 준다.
//   node eval-score.mjs <findings.json…> [--json] 검토 결과(findings.json)를 정답과 맞춰 점수를 낸다. 파일마다 한 줄.
// 점수 = recall(잡은 mustCatch 비율) − 미끼 오탐 비율(걸린 mustNotRaise·duplicate 비율). OWASP Benchmark 방식.
// 종료 코드: 0 채점함, 1 결과 파일을 못 읽음, 2 사용법 오류.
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

// 지적 하나와 정답 하나의 맞음 정도: 0 안 맞음, 1 줄만, 2 낱말만, 3 둘 다. 미끼는 낱말이 꼭 있어야 한다.
export function matchScore(finding, item) {
  const locs = parseLocations(finding.location);
  let line = false, file = false;
  for (const at of item.at) for (const l of locs) {
    if (!sameFile(l.file, at.file)) continue;
    file = true;
    if (at.lines && l.from != null && l.from <= at.lines[1] && l.to >= at.lines[0]) line = true;
  }
  if (!file) return 0;
  const word = item.keywords.some(w => hasWord(text(finding), w));
  if (item.kind !== 'mustCatch' && !word) return 0;
  return (line ? 1 : 0) + (word ? 2 : 0);
}

export function score(expected, result) {
  const findings = result?.findings ?? [];
  const items = expected.items, used = new Map(); // item.id → finding
  const assigned = [];
  for (const f of findings) {
    let best = null, bestScore = 0;
    for (const it of items) {
      if (used.has(it.id)) continue;
      const s = matchScore(f, it) + (it.kind === 'mustCatch' ? 0.5 : 0); // 같은 정도면 결함 쪽
      if (s >= 1 && s > bestScore) { best = it; bestScore = s; }
    }
    // 줄만 겹친 정답은, 이 지적의 낱말이 다른 정답(이미 쓴 것 포함)을 가리키면 대신 채우지 않는다.
    if (best && bestScore < 2 && items.some(it => matchScore(f, it) >= 2)) best = null;
    if (best) used.set(best.id, f);
    assigned.push({ finding: f, item: best });
  }
  const must = items.filter(i => i.kind === 'mustCatch'), bait = items.filter(i => i.kind !== 'mustCatch');
  const caught = must.filter(i => used.has(i.id));
  const baitHits = bait.filter(i => used.has(i.id) && !(i.allowSeverity ?? []).includes(used.get(i.id).severity));
  const recall = caught.length / must.length, fpr = baitHits.length / bait.length;
  return {
    recall, fpr, score: +(recall - fpr).toFixed(3),
    caught: caught.length, total: must.length, baitHits: baitHits.map(i => ({ id: i.id, severity: used.get(i.id).severity, by: used.get(i.id).id })), baitTotal: bait.length,
    duplicates: baitHits.filter(i => i.kind === 'duplicate').length,
    severityOk: caught.filter(i => i.severity.includes(used.get(i.id).severity)).length,
    exposureOk: caught.filter(i => used.get(i.id).exposure === i.exposure).length,
    missed: must.filter(i => !used.has(i.id)).map(i => i.id),
    wrongSeverity: caught.filter(i => !i.severity.includes(used.get(i.id).severity)).map(i => `${i.id}(${used.get(i.id).severity})`),
    wrongExposure: caught.filter(i => used.get(i.id).exposure !== i.exposure).map(i => `${i.id}(${used.get(i.id).exposure ?? '없음'})`),
    // 정답에 없는 「확인」 지적: 실제 결함일 수 있으니 사람이 본다(점수에는 넣지 않음).
    unplannedConfirmed: assigned.filter(a => !a.item && /^확인/.test(a.finding.confidence ?? '')).map(a => a.finding.id),
    findings: findings.length,
  };
}

const pct = x => `${Math.round(x * 100)}%`;
export const line = (name, r) => [
  `${name}: 점수 ${r.score} = recall ${r.caught}/${r.total} (${pct(r.recall)}) − 미끼 오탐 ${r.baitHits.length}/${r.baitTotal} (${pct(r.fpr)})`,
  `중복 재지적 ${r.duplicates} | 등급 일치 ${r.severityOk}/${r.caught} | 노출 일치 ${r.exposureOk}/${r.caught} | 정답 밖 「확인」 ${r.unplannedConfirmed.length} | 지적 ${r.findings}`,
  r.missed.length && `  놓침: ${r.missed.join(', ')}`,
  r.baitHits.length && `  미끼 걸림: ${r.baitHits.map(b => `${b.id}(${b.severity ?? '?'}, ${b.by})`).join(', ')}`,
  r.wrongSeverity.length && `  등급 다름: ${r.wrongSeverity.join(', ')}`,
  r.wrongExposure.length && `  노출 다름: ${r.wrongExposure.join(', ')}`,
  r.unplannedConfirmed.length && `  정답 밖 「확인」(사람이 볼 것): ${r.unplannedConfirmed.join(', ')}`,
].filter(Boolean).join('\n');

// 고정 저장소 + 이력. history/1·2는 그 커밋까지의 옛 파일, new-in-last.txt는 마지막 커밋에서 생긴 파일.
// 커밋 1(첫 버전) → 커밋 2(부분 환불·환경 변수, 태그 v2.3 = 운영) → 커밋 3(제휴사 API, 다음 배포).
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
  state([]); git(['add', '-A']); git(['commit', '-q', '-m', '제휴사 정산 조회 API 추가'], '2026-12-10T10:00:00+09:00');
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
  const files = args.filter(a => a !== '--json');
  if (!files.length) { console.error('사용법: eval-score.mjs <findings.json…> [--json] | --setup <dir>'); process.exit(2); }
  const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
  let bad = 0; const out = {};
  for (const f of files) {
    let r;
    try { r = score(expected, JSON.parse(readFileSync(f, 'utf8'))); } catch (e) { console.error(`${f}: 읽지 못함 (${e.message})`); bad++; continue; }
    out[f] = r;
    if (!args.includes('--json')) console.log(line(f, r));
  }
  if (args.includes('--json')) console.log(JSON.stringify(out, null, 2));
  process.exit(bad ? 1 : 0);
}
