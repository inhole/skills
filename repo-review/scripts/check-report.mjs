#!/usr/bin/env node
// repo-review 보고서 형식 검사(references/report-template.md). 내용이 맞는지는 보지 않는다.
//   node check-report.mjs <report.md…> [--json]
// 종료 코드: 0 문제 없음, 1 빠진 것 있음, 2 사용법 오류.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['한 줄 요약', '발견', '확인했고 문제없던 것', '추천 순서', '결정 필요', '못 본 범위', '기록'];
const SEVERITY = { H: '높음', M: '중간', L: '낮음' };
// 지적 번호로 시작하지만 체크박스 형식이 아닌 줄: `### H1. …`, `- **H1. …**`, `H1: …`, 표 칸 `| M1 |`. 「L2 캐시는 …」 같은 문장은 아니다.
const ID = '([HML]\\d+(?:-\\d+)?)', ITEM = '(?:[-*+]\\s+|\\d+[.)]\\s+)?(?:\\[[ xX]\\]\\s+)?';
const UNREAD = new RegExp(`^(?:(?:#{3,6}\\s+(?:\\*\\*)?|${ITEM}\\*\\*)${ID}(?=[.:)\\s*]|$)|${ITEM}${ID}(?=[.:)])|\\|(?:.*\\|)?\\s*(?:\\*\\*)?${ID}(?:\\*\\*)?\\s*\\|)`);
// 지적이 0개일 때 「발견」에 있어도 되는 줄은 틀의 소제목과 「없음」 문장(「높음·중간 없음.」 「새로 올릴 지적은 없습니다.」)뿐이다.
const GROUP = /^#{3,6}\s+(?:(?:높음|중간|낮음)|(?:(?:지금 )?운영에 있거나.*나가는|(?:켜기|머지) 전.*고칠) 것(?:\s*\([^)]*\))?)$/;
const NONE = /^(?:(?:이번(?: 검토)?(?:에서|에)?|새로|새|추가로|확인된|발견된|찾은|올릴|고칠|지적할|해당|지적|발견|문제|결함|것|높음|중간|낮음)(?:은|는|이|가|도|과|와)?[\s·,:/]*)*없(?:음|다|습니다|었다|었습니다)\.?$/;
const isNone = t => t.replace(/\*\*/g, '').replace(/^(?:[-*+]|\d+[.)])\s+/, '').split(/(?<=\.)\s+/).every(x => NONE.test(x));

export function checkReport(md) {
  const lines = md.split('\n'), problems = [];
  if (!lines.some(l => /^기준:/.test(l))) problems.push('머리: 「기준:」 줄 없음');
  const h2 = lines.filter(l => /^## /.test(l));
  for (const s of SECTIONS) if (!h2.some(h => h.includes(s))) problems.push(`절 없음: ${s}`);

  // 「발견」 절 안의 지적(「바뀐 것」 소절 제외). 지적 = 체크박스 줄 + 아래 들여쓴 줄. 「## 발견: 높음」처럼 절이 여럿이어도 모두 본다.
  const findings = [], unread = [];
  let boxes = 0, inside = false, none = false, loose = false, sev = null, skip = false, later = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], t = l.trim();
    if (/^## /.test(l)) {
      inside = /발견/.test(l) && !/^## (?:앞선|바뀐)/.test(l);
      sev = l.match(/높음|중간|낮음/)?.[0] ?? null; skip = false; later = /켜기 전|머지 전/.test(l);
      continue;
    }
    if (!inside) continue;
    const box = /^- \[[ xX]\] /.test(l), id = !box && t.match(UNREAD)?.slice(1).find(Boolean);
    if (id && /^### /.test(l)) skip = false;
    if (!id && /^#{3,4} /.test(l)) {
      skip = /^#+ 바뀐 것(?![가-힣])|바뀐 것(?:\s*\(.*\))?\s*$/.test(l);
      if (/^### /.test(l)) later = /켜기 전|머지 전/.test(l);
      const m = l.match(/높음|중간|낮음/); if (m) sev = m[0]; else if (/^### /.test(l)) sev = null;
    }
    if (skip) continue;
    if (id) unread.push(id);
    if (t && isNone(t)) none = true; else if (t && !GROUP.test(t)) loose = true;
    if (box) boxes++;
    // 제목은 닫는 ** 까지(제목 안 `/api/*` 같은 별표 하나는 제목의 일부).
    const m = l.match(/^- \[[ xX]\] \*\*([A-Z]+)(\d+(?:-\d+)?)\.?\s*(.*?)\*\*/);
    if (!m) continue;
    let block = l;
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block += '\n' + lines[++i];
    findings.push({ id: m[1] + m[2], severity: sev ?? SEVERITY[m[1][0]] ?? null, later, block });
  }
  // 지적으로 못 읽으면 칸 검사를 건너뛰므로 통과시키지 않는다: 형식이 다른 번호 줄, 「없음」이라고 쓰지 않은 0개.
  const lost = [...new Set(unread)].filter(id => !findings.some(f => f.id === id));
  if (lost.length) problems.push(`발견: 지적으로 못 읽은 번호 ${lost.join(', ')}(「- [ ] **H1. 제목**」 형식으로)`);
  if (!findings.length && !lost.length && !boxes && (!none || loose)) problems.push('발견: 읽은 지적 0개(지적은 「- [ ] **H1. 제목**」 형식으로, 정말 없으면 「없음」만 쓰고 설명은 「확인했고 문제없던 것」에)');
  // 체크박스 줄인데 지적으로 못 센 줄(제목 형식이 틀림)은 칸 검사를 건너뛰므로 따로 알린다.
  if (boxes > findings.length) problems.push(`발견: 체크박스 ${boxes}줄 중 지적으로 센 것 ${findings.length}개(제목을 **H1. 제목** 형식으로)`);
  for (const f of findings) {
    const miss = [];
    if (!/[\w./-]+\.[A-Za-z]{1,5}:\d+/.test(f.block)) miss.push('위치(파일:줄)');
    if (!/확인(?!했)|가능성|추정/.test(f.block)) miss.push('확인 정도');
    if (!/크기/.test(f.block)) miss.push('크기');
    if (!/운영 중|다음 배포|스위치 뒤|미머지/.test(f.block)) miss.push('노출');
    if (!/지문/.test(f.block)) miss.push('지문');
    if (!f.severity) miss.push('등급(소제목 또는 H·M·L 번호)');
    if (f.severity === '높음' || f.severity === '중간') {
      for (const k of ['누가 닿나', '깨는 가정', '피해', '발생 조건']) if (!f.block.includes(k)) miss.push(`등급 근거 「${k}」`);
    }
    if (miss.length) problems.push(`${f.id}: ${miss.join(', ')} 없음`);
    if (f.later && f.severity === '높음') problems.push(`${f.id}: 스위치 뒤·미머지 절은 높음으로 매기지 않는다`);
  }
  // 못 본 범위는 영역 × 관점 표, 기록에는 읽기만 했음을 보인 줄.
  const body = name => { const i = lines.findIndex(l => new RegExp(`^## .*${name}`).test(l)); if (i < 0) return null; const j = lines.findIndex((l, k) => k > i && /^## /.test(l)); return lines.slice(i + 1, j < 0 ? undefined : j).join('\n'); };
  const unseen = body('못 본 범위'), log = body('기록');
  if (unseen != null && !/^\|.*(깊게|훑음|안 봄)/m.test(unseen)) problems.push('못 본 범위: 영역 × 관점 표(깊게·훑음·안 봄) 없음');
  if (log != null && !/git status|읽기만/.test(log)) problems.push('기록: 읽기만 했음을 보인 줄(git status·HEAD) 없음');
  return { findings: findings.length, problems };
}

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const files = process.argv.slice(2).filter(a => a !== '--json');
  if (!files.length) { console.error('사용법: check-report.mjs <report.md…> [--json]'); process.exit(2); }
  let bad = false; const out = {};
  for (const f of files) {
    const r = checkReport(readFileSync(f, 'utf8'));
    out[f] = r; bad ||= r.problems.length > 0;
    if (!process.argv.includes('--json')) {
      console.log(`${f}: 지적 ${r.findings}개, 문제 ${r.problems.length}개`);
      for (const p of r.problems) console.log(`  - ${p}`);
    }
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
  process.exit(bad ? 1 : 0);
}
