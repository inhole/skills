#!/usr/bin/env node
// repo-review 보고서 형식 검사(references/report-template.md). 내용이 맞는지는 보지 않는다.
//   node check-report.mjs <report.md…> [--json]
// 종료 코드: 0 문제 없음, 1 빠진 것 있음, 2 사용법 오류.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['한 줄 요약', '발견', '확인했고 문제없던 것', '걸러낸 후보', '추천 순서', '결정 필요', '못 본 범위', '기록'];
const PRIOR = /그대로|달라짐|고쳐짐|못 찾음|다시 엶|앞선 검토 없음/;
const SEVERITY = { H: '높음', M: '중간', L: '낮음' };

export function checkReport(md) {
  const lines = md.split('\n'), problems = [];
  if (!lines.some(l => /^기준:/.test(l))) problems.push('머리: 「기준:」 줄 없음');
  const h2 = lines.filter(l => /^## /.test(l));
  for (const s of SECTIONS) if (!h2.some(h => h.includes(s))) problems.push(`절 없음: ${s}`);

  // 「발견」 절 안의 지적(「바뀐 것」 소절 제외). 지적 = 체크박스 줄 + 아래 들여쓴 줄.
  const start = lines.findIndex(l => /^## .*발견/.test(l));
  const findings = [], prior = [];
  if (start >= 0) {
    let sev = null, skip = false, later = false;
    for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
      const l = lines[i];
      if (/^#{3,4} /.test(l)) {
        skip = /바뀐 것/.test(l);
        if (/^### /.test(l)) later = /켜기 전|머지 전/.test(l);
        const m = l.match(/높음|중간|낮음/); if (m) sev = m[0]; else if (/^### /.test(l)) sev = null;
        continue;
      }
      if (skip && /^- /.test(l)) { prior.push(l); continue; }
      const m = !skip && l.match(/^- \[[ xX]\] \*\*([A-Z]+)(\d+(?:-\d+)?)\.?\s*([^*]*)\*\*/);
      if (!m) continue;
      let block = l;
      for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) block += '\n' + lines[j];
      findings.push({ id: m[1] + m[2], severity: sev ?? SEVERITY[m[1][0]] ?? null, later, block });
    }
  }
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
  // 앞선 지적 상태: 「바뀐 것」 줄마다 다섯 상태 중 하나(앞선 검토가 없으면 「앞선 검토 없음」).
  if (!lines.some(l => /^#{2,4} .*바뀐 것/.test(l))) problems.push('절 없음: 바뀐 것(기존 지적)');
  for (const l of prior) if (!PRIOR.test(l)) problems.push(`바뀐 것: 상태(그대로·달라짐·고쳐짐·못 찾음·다시 엶) 없음 — ${l.slice(0, 40)}`);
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
