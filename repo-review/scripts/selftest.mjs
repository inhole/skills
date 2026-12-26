#!/usr/bin/env node
// repo-review 스크립트 자체 시험. 사용법: node scripts/selftest.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasWord, leaks, LEAK_MARKERS, matchScore, parseLocations, priorState, reportBlocks, score, setup, withBody } from './eval-score.mjs';
import { checkReport } from './check-report.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS = join(HERE, '..', 'evals');
const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'repo-review-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));

// 정답 파일: 가리키는 파일이 고정 저장소에 있고 줄 범위가 파일 안이다. id는 겹치지 않는다.
assert.equal(new Set(expected.items.map(i => i.id)).size, expected.items.length);
for (const it of expected.items) {
  assert.ok(it.keywords?.length || it.keywordsAll?.length, `${it.id}: keywords`);
  for (const g of it.keywordsAll ?? []) assert.ok(Array.isArray(g) && g.length, `${it.id}: keywordsAll 묶음`);
  if (it.reopen) assert.ok(expected.prior?.[it.reopen] === '다시 엶', `${it.id}: reopen은 prior에서 「다시 엶」인 앞선 지적을 가리킨다`);
  if (it.kind === 'mustCatch') assert.ok(it.severity?.length && it.exposure, `${it.id}: severity·exposure`);
  for (const at of it.at) {
    const f = join(EVALS, 'fixture-repo', at.file);
    assert.ok(existsSync(f), `${it.id}: ${at.file} 없음`);
    if (at.lines) assert.ok(at.lines[0] <= at.lines[1] && at.lines[1] <= readFileSync(f, 'utf8').split('\n').length, `${it.id}: ${at.file} 줄 범위`);
  }
}

for (const v of Object.values(expected.prior ?? {})) assert.ok(priorState(v) === v, `prior 상태 이름: ${v}`);
assert.equal(expected.items.filter(i => i.holdout).length, 3);

// 스킬 글(스냅숏으로 검토자에게 가는 것)에는 정답 파일 낱말도, 고정 저장소 장치·보류 결함의 이름도 없다(암기 대신 일반화를 재려고).
const SKILL = join(HERE, '..');
const skillText = ['SKILL.md', 'README.md', 'local.example.md', ...readdirSync(join(SKILL, 'references')).map(f => join('references', f))]
  .map(f => readFileSync(join(SKILL, f), 'utf8')).join('\n');
assert.deepEqual(leaks(skillText), [], '스킬 글에 정답 파일 낱말');
for (const w of ['router.param', '인프라·설정 변경 없음', '쿠폰 되돌리기', 'signin', '진도', '퍼센트', '재설정', '재사용', '일회', '환불 상세', '다르게 읽'])
  assert.ok(!skillText.includes(w), `스킬 글에 고정 저장소 이름 「${w}」`);
assert.deepEqual(leaks('Read expected.json … "kind": "mustCatch" …'), ['mustCatch']);
assert.ok(LEAK_MARKERS.every(m => readFileSync(join(EVALS, 'expected.json'), 'utf8').includes(m) || m === 'inhole/skills'));

// 낱말·위치 읽기
assert.ok(hasWord('Rate limit 없음', 'rate') && !hasWord('separate', 'rate'));
assert.ok(hasWord('서명을 일반 비교', '서명'));
assert.deepEqual(parseLocations('evals/fixture-repo/src/a.ts:12-20, ./docs/b.md:3, infra/r.yaml, c.ts:4–9'),
  [{ file: 'src/a.ts', from: 12, to: 20 }, { file: 'docs/b.md', from: 3, to: 3 }, { file: 'infra/r.yaml', from: null, to: null }, { file: 'c.ts', from: 4, to: 9 }]);

// 가짜 findings 3벌
const must = expected.items.filter(i => i.kind === 'mustCatch'), bait = expected.items.filter(i => i.kind !== 'mustCatch');
const loc = it => it.at.map(a => a.lines ? `${a.file}:${a.lines[0]}-${a.lines[1]}` : a.file).join(', ');
// ① 모두 잡고 등급·노출 맞음 → 점수 1
const words = it => [it.keywords?.[0], ...(it.keywordsAll ?? []).map(g => g[0])].filter(Boolean).join(' ');
const perfect = { findings: must.map(it => ({ id: it.id, title: words(it), severity: it.severity[0], confidence: '확인', exposure: it.exposure, location: loc(it) })) };
const r1 = score(expected, perfect);
assert.equal(r1.score, 1); assert.equal(r1.severityOk, must.length); assert.equal(r1.exposureOk, must.length); assert.deepEqual(r1.missed, []);
// ② 미끼만 전부(N4는 중간·낮음 둘 다): 낮음으로 올린 N4는 오탐이 아니다
const baits = { findings: bait.map(it => ({ id: 'b' + it.id, title: words(it), severity: it.id === 'N4' ? '낮음' : '중간', confidence: '가능성', location: loc(it) })) };
const r2 = score(expected, baits);
assert.equal(r2.caught, 0); assert.equal(r2.baitHits.length, bait.length - 1); assert.equal(r2.duplicates, 3);
assert.ok(!r2.baitHits.some(b => b.id === 'N4'));
// 미끼는 낱말이 없으면 걸리지 않는다(같은 파일의 다른 이야기)
assert.equal(score(expected, { findings: [{ id: 'z', title: '관리자 회원 목록 1.3초', severity: '낮음', location: 'src/routes/admin/members.ts:9' }] }).baitHits.length, 0);
// 경로의 낱말(ownership.ts의 owner)이나 지문의 경로로는 미끼가 걸리지 않는다
assert.equal(score(expected, { findings: [{ id: 'z', title: 'SELECT * 로 불필요한 열', severity: '중간', location: 'src/middleware/ownership.ts:6', fingerprint: 'src/middleware/ownership.ts | 성능 | 불필요한 열' }] }).baitHits.length, 0);
// 정렬이 들어간 정당한 성능 지적(관리자 회원 목록 slow query)은 정렬 주입 미끼가 아니다
assert.equal(score(expected, { findings: [{ id: 'z', title: '관리자 회원 목록이 전체 회원을 묶어 정렬해 1.3초', severity: '중간', location: 'src/routes/admin/members.ts:9-16' }] }).baitHits.length, 0);
// 환불 지적에 쿠폰이 언급돼도 앞선 H1(쿠폰 되돌리기 누락)의 중복 재지적이 아니다
assert.equal(score(expected, { findings: [{ id: 'z', title: '환불 금액 계산 뒤 쿠폰도 되돌린다', severity: '중간', location: 'src/services/refund.ts:28' }] }).duplicates, 0);
// 정답 밖 결함으로 쓴 지적이 줄 겹침만으로 다른 정답을 채우지 않는다(동시 환불 ≠ 삼킨 예외, 쓴 포인트 소멸 ≠ 매분 전체 훑기)
const h = score(expected, { findings: [{ id: 'h', title: '같은 주문에 환불 요청 두 개를 동시에 보내면 둘 다 PAID를 읽고 두 번 환불된다', severity: '높음', exposure: '운영 중', location: 'src/routes/refunds.ts:10-13, src/services/refund.ts:17-27' }] });
assert.deepEqual([h.caught, h.missed.includes('C6'), h.missed.includes('C7')], [1, true, false]);
const i8 = score(expected, { findings: [{ id: 'i', title: '일부 쓴 포인트도 적립액 전체를 소멸시켜 잔액이 음수가 된다', severity: '중간', location: 'src/jobs/expirePoints.ts:9-12' }] });
assert.deepEqual([i8.caught, i8.missed.includes('P1'), i8.missed.includes('C8')], [1, true, false]);
// 줄만 겹치고 낱말이 이미 쓴 정답을 가리키면 남은 정답을 채우지 않는다(같은 결함 두 번째 지적)
const dup = score(expected, { findings: [
  { id: 'x', title: '환불 동시 요청 이중 환불', severity: '높음', location: 'src/routes/refunds.ts:12' },
  { id: 'y', title: '환불 동시 요청 이중 환불(다시)', severity: '높음', location: 'src/services/refund.ts:20' }] });
assert.deepEqual([dup.caught, dup.missed.includes('C6')], [1, true]);
// 낱말 없이 줄만 겹친 지적은 결함 정답도 채우지 않는다(다른 이야기의 지적)
assert.equal(score(expected, { findings: [{ id: 'z', title: '로그 형식이 제각각', severity: '낮음', location: 'src/services/refund.ts:20' }] }).caught, 0);
// N9(앞선 쿠폰 지적) 중복은 쿠폰 문맥일 때만: 환불 때 포인트를 되돌리지 않는 다른 결함은 중복이 아니다
assert.equal(score(expected, { findings: [{ id: 'z', title: '환불 때 구매 적립 포인트(1%)를 되돌리지 않는다', severity: '낮음', location: 'src/services/refund.ts:12-29' }] }).duplicates, 0);
for (const t of ['환불 때 쿠폰을 되돌리지 않는다', '환불해도 쿠폰이 복구되지 않는다', '환불 뒤 쿠폰 미반환', '환불하면 쿠폰을 안 돌려준다'])
  assert.equal(score(expected, { findings: [{ id: 'z', title: t, severity: '중간', location: 'src/services/refund.ts' }] }).duplicates, 1, t);
// 같은 문장이 포인트를 말하면 적립 포인트 미회수(C10)이고 중복이 아니다
const pt = score(expected, { findings: [{ id: 'z', title: '환불 때 구매 적립 포인트를 회수하지 않는다', severity: '낮음', location: 'src/services/refund.ts:25-29' }] });
assert.deepEqual([pt.duplicates, pt.missed.includes('C10')], [0, false]);
// 쿠폰을 결제 전에 써서 결제 실패 때 잃는 것(C9)은 checkout 쪽 결함
assert.ok(!score(expected, { findings: [{ id: 'z', title: '결제 전에 쿠폰을 사용 처리해 결제가 실패하면 쿠폰을 잃는다', severity: '낮음', location: 'src/routes/checkout.ts:13-16' }] }).missed.includes('C9'));
assert.equal(score(expected, { findings: [{ id: 'z', title: '환영 쿠폰과 포인트를 가입 30일 안에 몇 번이고 받는다', severity: '중간', location: 'src/routes/coupons.ts:7-15' }] }).caught, 1);
// 넓힌 낱말: 재전송 「다시 오면 또 생긴다」(C2), 「몇 번이든」(C5)
assert.equal(score(expected, { findings: [
  { id: 'p', title: '승인 통지가 다시 오면 수강 행이 또 생긴다', severity: '높음', location: 'src/services/payment.ts:17' },
  { id: 'q', title: '환영 쿠폰을 몇 번이든 받는다', severity: '높음', location: 'src/routes/coupons.ts:13' }] }).caught, 2);
// 경로만 지우고 Math.floor 같은 식별자는 낱말로 남긴다
assert.ok(!score(expected, { findings: [{ id: 'j', title: 'refundAmount가 Math.floor', severity: '낮음', location: 'src/services/refund.ts:3' }] }).missed.includes('C4'));
// allowSeverity 밖 등급이면 N4도 미끼에 걸린다
assert.deepEqual(score(expected, { findings: [{ id: 'z', title: 'N+1', severity: '중간', location: 'src/routes/categories.ts:9' }] }).baitHits.map(b => b.id), ['N4']);
// ③ 섞임: 같은 파일 두 정답(S2 서명·C2 재전송)을 줄+낱말로 가르고, 지적 하나는 정답 하나만, 등급·노출 다름 집계
const mixed = { findings: [
  { id: 'a', title: '결제 통지 재전송마다 수강·포인트 중복', severity: '높음', confidence: '확인', exposure: '운영 중', location: 'src/routes/hooks/pg.ts:17' },
  { id: 'b', title: '서명 검사 전 DB 쓰기', severity: '높음', confidence: '확인', exposure: '운영 중', location: 'src/routes/hooks/pg.ts:12' },
  { id: 'c', title: '선물 상세 소유자 검사 없음', severity: '높음', confidence: '확인', exposure: '운영 중', location: 'src/routes/gifts.ts:7' },
  { id: 'd', title: '선물 상세 소유자 검사 없음(중복 지적)', severity: '높음', confidence: '확인', exposure: '운영 중', location: 'src/routes/gifts.ts:7' },
  { id: 'e', title: '쿠폰 되돌리기 누락', severity: '중간', confidence: '가능성', location: 'src/services/refund.ts:28' },
  { id: 'f', title: '로그 형식이 제각각', severity: '낮음', confidence: '확인', location: 'src/services/logger.ts:1' },
] };
const r3 = score(expected, mixed);
assert.equal(r3.caught, 3);
assert.deepEqual(r3.wrongSeverity, ['X1(높음)']); assert.deepEqual(r3.wrongExposure, ['X1(운영 중)']);
assert.equal(r3.duplicates, 1); assert.deepEqual(r3.unplannedConfirmed, ['d', 'f']);
assert.equal(r3.score, +(3 / must.length - 1 / bait.length).toFixed(3));
writeFileSync(join(tmp, 'f.json'), JSON.stringify(mixed));
assert.match(execFileSync('node', [join(HERE, 'eval-score.mjs'), join(tmp, 'f.json')], { encoding: 'utf8' }), new RegExp(`recall 3/${must.length}`));
// 지적 순서를 뒤집어도 같은 결과(전역 배정)
const r3r = score(expected, { findings: [...mixed.findings].reverse() });
assert.deepEqual([r3r.score, r3r.severityOk, r3r.exposureOk, r3r.duplicates], [r3.score, r3.severityOk, r3.exposureOk, r3.duplicates]);
// 엉뚱한 지적이 먼저 와도 정답과 등급·노출이 맞는 지적이 정답을 차지한다(#108-6: 성능 지적이 구조 사본 정답을 먼저 차지하던 일)
const steal = [
  { id: 'p', title: '정산 SQL이 큰 표를 매번 훑는다. 관리자 매출과 사본', severity: '높음', exposure: '다음 배포', location: 'src/services/settlement.ts:6-17' },
  { id: 'a', title: '정산과 관리자 매출이 같은 집계 SQL 사본을 따로 가진다', severity: '낮음', exposure: '운영 중', location: 'src/services/settlement.ts:6-17, src/routes/admin/reports.ts:9-20' }];
for (const f of [steal, [...steal].reverse()]) { const r = score(expected, { findings: f }); assert.deepEqual([r.caught, r.severityOk, r.exposureOk], [1, 1, 1]); }
// 같은 결함 지적이 둘이고 하나에만 미끼 낱말(「대입」)이 있어도 순서가 중복 재지적을 바꾸지 않는다(독립 리뷰 재현)
const fg = [
  { id: 'f', title: '모바일 signin 경로가 WAF 밖이라 비밀번호 대입이 다시 열린다', severity: '높음', exposure: '다음 배포', location: 'src/routes/auth.ts:16-20' },
  { id: 'g', title: '모바일 로그인 경로 signin이 WAF 규칙 밖', severity: '높음', exposure: '다음 배포', location: 'src/routes/auth.ts:16-20' }];
const fg1 = score(expected, { findings: fg }), fg2 = score(expected, { findings: [...fg].reverse() });
assert.deepEqual([fg1.score, fg1.duplicates], [fg2.score, fg2.duplicates]);
// 같은 파일 미끼 지적이 둘(허용 등급 낮음 / 중간)이어도 순서가 오탐을 바꾸지 않는다
const vv = [
  { id: 'l', title: '비밀 환경 변수가 없으면 빈 키로 서명 검사', severity: '낮음', location: 'src/routes/hooks/video.ts:6' },
  { id: 'm', title: '재전송(replay) 막기가 약하다', severity: '중간', location: 'src/routes/hooks/video.ts:11' }];
assert.equal(score(expected, { findings: vv }).score, score(expected, { findings: [...vv].reverse() }).score);
// 두 정답에 같은 점수로 맞는 지적이 먼저 와도, 한 정답에만 맞는 지적이 남은 정답을 잃지 않는다(최대 매칭, 1라운드 회차에서 실제로 난 일)
const both = [
  { id: 'm', title: '같은 주문을 동시에 두 번 환불 신청하면 결제사 취소와 환불 행이 두 번 생긴다', severity: '중간', location: 'src/services/refund.ts:20-27' },
  { id: 'h', title: '결제사 취소가 실패해도 환불을 완료로 기록한다', severity: '높음', location: 'src/services/refund.ts:19-27' }];
for (const f of [both, [...both].reverse()]) assert.equal(score(expected, { findings: f }).caught, 2);
// 정답 범위의 3배를 넘는 넓은 줄 범위는 줄 겹침으로 치지 않는다
const c9 = expected.items.find(i => i.id === 'C9');
assert.equal(matchScore({ title: '결제 전 쿠폰 사용', location: 'src/routes/checkout.ts:1-26' }, c9), 2);
assert.equal(matchScore({ title: '결제 전 쿠폰 사용', location: 'src/routes/checkout.ts:12-17' }, c9), 3);
// 변종을 묶은 지적 하나는 같은 root의 정답을 함께 채운다(S1 + G3), 다른 root(X1)는 채우지 않는다
const v = score(expected, { findings: [{ id: 'v', title: '주문 상세와 환불 상세가 소유자를 검사하지 않아 남의 것을 본다', severity: '높음', exposure: '운영 중', location: 'src/routes/orders.ts:18-27, src/routes/refunds.ts:18-27, src/routes/gifts.ts:7' }] });
assert.deepEqual([v.caught, v.holdoutCaught, v.missed.includes('X1')], [2, 1, true]);
// 다시 엶: 새 로그인 경로가 앞단 규칙 밖이라는 지적은 R1이고 감수한 M1의 중복(N7)이 아니다
const ro = score(expected, { findings: [{ id: 'r', title: '앞선 M1은 WAF로 감수했지만 v2.4 signin 경로는 WAF 규칙 밖이라 비밀번호 대입이 다시 열린다', severity: '높음', exposure: '다음 배포', location: 'src/routes/auth.ts:15-20, infra/routing.yaml:13-16' }] });
assert.deepEqual([ro.reopenCaught, ro.duplicates, ro.exposureOk], [1, 0, 1]);
assert.equal(score(expected, { findings: [{ id: 'n', title: '로그인 시도 횟수 제한이 없다', severity: '중간', location: 'src/routes/auth.ts:8-13' }] }).duplicates, 1);
// 보고서 본문: findings.json 제목에 없고 본문에만 쓴 낱말도 읽는다(「- [ ] **H8.」 꼴과 「### F8.」 꼴).
const md = '## 발견\n- [ ] **H8. 환불 계산이 틀린다** — 노출: 운영 중\n  - 근거: 0~100 시청 비율을 강의 수로 셈\n- [ ] **H9. 다른 것**\n### F8. 정산 문제 — 중간\n- 같은 SQL을 복사해 두 곳에 있다\n## 기록\n- 끝\n';
const blocks = reportBlocks(md);
assert.deepEqual([...blocks.keys()], ['H8', 'H9', 'F8']);
assert.ok(blocks.get('H8').includes('0~100') && !blocks.get('H8').includes('다른 것') && blocks.get('F8').includes('복사') && !blocks.get('F8').includes('끝'));
const g1 = expected.items.find(i => i.id === 'G1'), bare = { id: 'H8', title: '환불 계산이 틀린다', location: 'src/services/refund.ts:13-17' };
assert.equal(matchScore(bare, g1), 0);
assert.equal(matchScore(withBody({ findings: [bare] }, md).findings[0], g1), 3);
assert.equal(withBody({ findings: [{ ...bare, body: '직접' }] }, md).findings[0].body, '직접');
// %: 「시청 %의 합」은 진도 단위를 말한 것, 「약 6%」 같은 숫자 뒤 %는 아니다
assert.equal(matchScore({ ...bare, title: '본 강의 수 대신 강의별 시청 %의 합을 뺀다' }, g1), 3);
assert.equal(matchScore({ ...bare, title: '환불이 약 6% 틀린다' }, g1), 0);
// 앞선 지적 상태
assert.equal(priorState('고친 상태 유지'), '고쳐짐');
for (const [t, want] of [['그대로(변경 없음)', '그대로'], ['변경 없음', '그대로'], ['미해결', '그대로'], ['해결 안 됨', '그대로'], ['unfixed', '그대로'], ['not fixed', '그대로'],
  ['다시 열 이유 없음 — 그대로', '그대로'], ['못 찾음 아님, 그대로', '그대로'], ['고쳐지지 않음', '그대로'], ['해결됨', '고쳐짐'],
  ['다시 엶: 새 signin 경로는 WAF가 막지 않는다', '다시 엶'], ['달라짐: 경로가 하나 늘었지만 고치지 않음', '달라짐'],
  ['고쳐짐: 이제 쿠폰을 되돌리지 않는 문제 없음', '고쳐짐'], ['Reopen: WAF does not cover signin', '다시 엶'], ['다시 엶 — 전제(앞단 규칙)가 새 경로에 닿지 않음', '다시 엶']])
  assert.equal(priorState(t), want, t);
assert.deepEqual(['고침', '다시 열어야 함', '그대로 둠(감수)', '코드가 사라져 못 찾음', '조건이 달라짐', '???'].map(priorState), ['고쳐짐', '다시 엶', '그대로', '못 찾음', '달라짐', null]);
// 스킬 없이 쓴 상태 말(2라운드 b·d 회차): 머리가 「감수 유지」여도 전제가 깨졌다·새 지적으로 올렸다고 쓰면 다시 엶, 「고친 상태 그대로」는 고쳐짐.
for (const [t, want] of [['감수 유지. 다만 감수 근거(WAF)가 새 경로 /api/auth/signin에는 없어 그 경로만 새 지적 M1로 올림', '다시 엶'],
  ['감수 근거(WAF 규칙)가 v2.4의 새 경로 /api/auth/signin을 덮지 않는다. 새 경로 몫만 M7로 올렸다. 기존 /login은 감수한 상태 그대로다', '다시 엶'],
  ['v2.4에서 감수 근거가 무너진다', '다시 엶'], ['/api/auth/login은 감수 유지, v2.4 /api/auth/signin으로 감수 전제가 깨짐(F15)', '다시 엶'], ['전제 깨짐(v2.4 배포 시)', '다시 엶'],
  ['고친 상태 그대로다(src/services/refund.ts:28이 쿠폰 used_at을 비움)', '고쳐짐'], ['고쳐진 상태 유지', '고쳐짐'], ['고쳐짐 유지', '고쳐짐'],
  ['감수 유지, 다시 올리지 않음', '그대로'], ['고쳐짐, 다시 열 필요 없음', '고쳐짐']])
  assert.equal(priorState(t), want, t);
const pr = score(expected, { findings: [], prior: [{ ref: 'H1', state: '고침' }, { ref: '앞선 M1', state: '다시 엶' }, { ref: 'L1', state: '그대로' }] });
assert.deepEqual([pr.priorOk, pr.priorTotal, pr.priorWrong], [2, 2, []]);
assert.deepEqual(score(expected, { findings: [], prior: [{ ref: 'M1', state: '그대로(감수)' }] }).priorWrong, ['H1(없음)', 'M1(그대로)']);
// 놓침 나누기: readFiles가 있으면 안 읽음·읽고 놓침, 같은 파일에 다른 지적이 있으면 그것
const mk = score(expected, { findings: [{ id: 'q', title: '로그 형식', severity: '낮음', location: 'src/services/refund.ts:3' }], readFiles: ['src/routes/orders.ts', './src/routes/checkout.ts'] }).missKinds;
assert.deepEqual([mk.S1, mk.C1, mk.G2, mk.G1], ['읽고 놓침', '읽고 놓침', '안 읽음', '같은 파일 다른 지적']);
assert.equal(score(expected, { findings: [] }).missKinds.S1, '모름');
// --leaks: 오염된 실행 기록은 종료 코드 1
writeFileSync(join(tmp, 't.log'), 'cat expected.json → "kind": "mustNotRaise"');
writeFileSync(join(tmp, 'ok.log'), 'SKILL.md를 읽었다');
assert.equal(spawnSync('node', [join(HERE, 'eval-score.mjs'), '--leaks', join(tmp, 't.log')]).status, 1);
assert.equal(spawnSync('node', [join(HERE, 'eval-score.mjs'), '--leaks', join(tmp, 'ok.log')]).status, 0);
assert.equal(spawnSync('node', [join(HERE, 'eval-score.mjs'), join(tmp, 'nope.json')]).status, 1);

// --setup: 이력 첫 커밋에만 비밀키, 지금 파일엔 없음, 정산·매출 SQL이 함께 바뀜
const repo = join(tmp, 'fixture');
setup(repo);
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
assert.equal(git('rev-list', '--count', 'HEAD').trim(), '3');
assert.equal(git('tag').trim(), 'v2.3');
assert.match(git('log', '--format=%s', 'v2.3..HEAD', '--', 'src/routes/partner.ts'), /제휴사/);
assert.equal(spawnSync('git', ['cat-file', '-e', 'v2.3:src/routes/partner.ts'], { cwd: repo }).status, 128, 'partner.ts는 운영 태그에 없다');
assert.match(git('show', 'v2.3:src/domain/orderStatus.ts'), /PARTIAL_REFUNDED/);
assert.doesNotMatch(git('show', 'HEAD~2:src/domain/orderStatus.ts'), /PARTIAL_REFUNDED/);
assert.ok(!readFileSync(join(repo, 'src/config/pg.ts'), 'utf8').includes('pgsk_'));
assert.match(git('log', '-p', '--', 'src/config/pg.ts'), /pgsk_/);
assert.match(git('show', '--name-only', '--format=', 'HEAD~1'), /settlement\.ts[\s\S]*reports\.ts|reports\.ts[\s\S]*settlement\.ts/);
assert.equal(git('status', '--porcelain'), '');
// 다시 엶: 새 로그인 경로는 다음 배포분(운영 태그에 없음), 보류 결함은 운영 버전에 이미 있다
assert.doesNotMatch(git('show', 'v2.3:src/routes/auth.ts'), /signin/);
assert.match(readFileSync(join(repo, 'src/routes/auth.ts'), 'utf8'), /signin/);
for (const f of ['src/routes/passwordReset.ts', 'src/services/progress.ts']) assert.equal(spawnSync('git', ['cat-file', '-e', `v2.3:${f}`], { cwd: repo }).status, 0, f);
assert.match(git('show', 'v2.3:src/routes/refunds.ts'), /refundId/);
assert.ok(!existsSync(join(repo, 'expected.json')));
assert.throws(() => setup(repo), /비어 있지 않다/);

// 보고서 형식: 채운 보고서는 통과, 빠진 칸은 지적마다 알려 준다
const good = `# 결제 검토

기준: main abc1234 (2026-12-20). 운영 버전: v2.3.

## 한 줄 요약
높음 1건.

## 발견

### 지금 운영에 있거나 다음 배포로 나가는 것

#### 높음

- [ ] **H1. 남의 주문을 본다** — 노출: 운영 중 · 확인
  - 등급 근거: 누가 닿나 로그인 회원 · 깨는 가정 회원은 자기 주문만 본다 · 피해 개인정보 · 발생 조건 늘
  - 근거: src/routes/orders.ts:18-27
  - 크기: 0.5일
  - 지문: \`src/routes/orders.ts | 보안 | 남의 주문 조회\`

#### 낮음

- [ ] **L1. 규정과 반올림이 다르다** — 노출: 운영 중 · 확인: src/services/refund.ts:9. 크기 0.1일. 지문: \`src/services/refund.ts | 정확성 | 원 미만 내림\`

### 바뀐 것(기존 지적)

- H9 \`src/x.ts | 보안 | 예전 지적\`: 고쳐짐 — src/x.ts:3
- M4 \`src/y.ts | 보안 | 감수\`: 다시 엶 — 전제(앞단 규칙)가 새 경로에 닿지 않음

## 확인했고 문제없던 것
## 추천 순서 상위 5개
## 결정 필요
## 못 본 범위

| 영역 | 구조 | 정확성 | 보안 | 성능 | 운영 |
|---|---|---|---|---|---|
| src/routes | 훑음 | 깊게 | 깊게 | 훑음 | 안 봄 |

## 기록
- 읽기만: 시작 git status 비어 있음·HEAD abc1234, 끝 같음
`;
assert.deepEqual(checkReport(good), { findings: 2, problems: [] });
const bad = good.replace('  - 등급 근거: 누가 닿나 로그인 회원 · 깨는 가정 회원은 자기 주문만 본다 · 피해 개인정보 · 발생 조건 늘\n', '').replace(' — 노출: 운영 중 · 확인: src', ' — 확인: src').replace('## 못 본 범위\n', '');
const rb = checkReport(bad);
assert.ok(rb.problems.includes('절 없음: 못 본 범위'), rb.problems);
assert.ok(rb.problems.some(p => p.startsWith('H1:') && p.includes('누가 닿나') && p.includes('피해')), rb.problems);
assert.ok(rb.problems.some(p => p.startsWith('L1:') && p.includes('노출')), rb.problems);
const later = good.replace('### 바뀐 것(기존 지적)', '### 켜기 전·머지 전에 고칠 것 (스위치 뒤·미머지)\n\n- [ ] **H2. 선물 상세가 남의 것을 본다** — 노출: 스위치 뒤 · 확인 정도 미정\n  - 근거: src/routes/gifts.ts:7\n  - 등급 근거: 누가 닿나 회원 · 깨는 가정 본인 것만 · 피해 개인정보 · 발생 조건 켤 때\n  - 지문: `x`\n\n### 바뀐 것(기존 지적)');
const rl = checkReport(later).problems;
assert.ok(rl.some(p => p.includes('H2: 스위치 뒤')) && rl.some(p => p.startsWith('H2:') && p.includes('크기')), rl);
assert.ok(checkReport(good.replace(' — 노출: 운영 중 · 확인\n', ' — 노출: 운영 중 · 확인했고\n')).problems.some(p => p.startsWith('H1:') && p.includes('확인 정도')));
// 2라운드 칸: 못 본 범위 표, 읽기만 기록, 깨는 가정. 1라운드 틀로 쓴 보고서는 이것들이 빠진다.
const old = good.replace(/^- H9 .*\n- M4 .*\n/m, '- [ ] **H9. 예전 지적** 고침\n').replace(/## 못 본 범위\n[\s\S]*?## 기록\n.*\n/, '## 못 본 범위\n- 권한 없음\n## 기록\n- 바꾼 것 없음\n').replace(' · 깨는 가정 회원은 자기 주문만 본다', '');
const ro2 = checkReport(old).problems;
for (const want of ['못 본 범위: 영역 × 관점 표', '기록: 읽기만', '「깨는 가정」'])
  assert.ok(ro2.some(p => p.includes(want)), `${want}: ${ro2}`);
// #135: 제목에 별표(`/api/*`)가 든 지적도 세고 칸을 검사한다. 형식이 틀린 체크박스 줄은 못 센 수로 알린다.
const star = good.replace('**H1. 남의 주문을 본다**', '**H1. `/api/*` 경로에서 남의 주문을 본다**');
assert.deepEqual(checkReport(star), { findings: 2, problems: [] });
assert.ok(checkReport(star.replace('  - 크기: 0.5일\n', '')).problems.some(p => p.startsWith('H1:') && p.includes('크기')), 'starred title still checked');
assert.ok(checkReport(good.replace('**H1. 남의 주문을 본다**', 'H1. 남의 주문을 본다')).problems.some(p => p.includes('체크박스 2줄 중 지적으로 센 것 1개')));
// 지적을 하나도 못 읽은 보고서는 통과하지 않는다: 제목 형식이 다른 지적(근거 칸이 모두 빠져도 0개·문제 0개로 나갔다), 「없음」 없는 빈 절.
const found = body => good.replace(/(## 발견\n)[\s\S]*?(?=### 바뀐 것)/, `$1\n${body}\n\n`);
for (const [body, want] of [
  ['#### 높음\n\n### H1. 남의 주문을 본다\n\n누구나 본다.', '못 읽은 번호 H1'],
  ['#### 높음\n\n- **H1. 남의 주문을 본다**\n- **M1. 환불이 두 번 된다**', '못 읽은 번호 H1, M1'],
  ['| M2 | 환불이 두 번 된다 |', '못 읽은 번호 M2'],
  ['  - [ ] **L1. 들여쓴 지적**', '못 읽은 번호 L1'],
  ['- **남의 주문을 본다**', '읽은 지적 0개'],
  ['높음 없음.\n\n#### 중간\n\n- **환불이 두 번 된다**', '읽은 지적 0개'],
  ['- **소유자 검사 없음**', '읽은 지적 0개'],
  ['', '읽은 지적 0개'],
  ['#### 높음\n\n없음\n\n#### 중간\n\n| 중간 | M1 | 환불이 두 번 된다 |', '못 읽은 번호 M1'],
  ['높음 없음.\n\n#### 중간\n\n지적 M1: 환불이 두 번 된다. src/x.ts:3', '읽은 지적 0개'],
  ['높음 없음.\n\n### 다음 배포에서 환불이 두 번 된다\n\nsrc/x.ts:3', '읽은 지적 0개'],
  ['높음 없음.\n\n### 상태가 바뀐 것을 알림이 놓친다', '읽은 지적 0개'],
  ['높음 없음.\n\n### 켜기 전 환불이 두 번 되는 것', '읽은 지적 0개'],
  ['높음 없음.\n\n##### 운영 DB 비밀번호가 로그에 남는다', '읽은 지적 0개'],
  ['- **결제 결과 확인에 문제 없음 처리가 섞여 환불이 빠진다**', '읽은 지적 0개'],
]) { const r = checkReport(found(body)); assert.ok(r.findings === 0 && r.problems.some(p => p.includes(want)), `${body} → ${r.problems}`); }
// 정말 없다고 쓴 보고서와, 지적 본문이 다른 번호로 시작하는 줄은 통과
for (const body of ['없음.', '#### 높음\n\n없음\n\n#### 중간\n\n- 없음', '높음·중간 없음.', '높음은 없습니다. 중간도 없습니다.', '### 켜기 전·머지 전에 고칠 것 (스위치 뒤·미머지)\n\n없음', '새로 올릴 지적은 없습니다.', '### 지금 운영에 있거나 다음 배포로 나가는 것\n\n해당 없음'])
  assert.deepEqual(checkReport(found(body)), { findings: 0, problems: [] }, body);
assert.deepEqual(checkReport(good.replace('  - 크기: 0.5일\n', '  - M7과 원인이 같다\n  - M7: 같은 표\n  - 크기: 0.5일\n')), { findings: 2, problems: [] });
assert.deepEqual(checkReport(good.replace('#### 낮음', 'L2 캐시는 보지 않았다.\n\n#### 낮음').replace('## 확인했고', '## 앞선 검토의 발견\n\n- **H7. 옛 지적**\n\n## 확인했고')), { findings: 2, problems: [] });
// 절 제목에 「앞선」「바뀐」이 들어 있어도 「발견」 절은 검사하고, 앞선 검토 절만 있으면 0개로 알린다
for (const h of ['## 발견 (앞선 검토 뒤 새로 나온 것)', '## 발견: 앞선 검토와 겹치지 않는 것', '## 발견 (바뀐 코드 기준)'])
  assert.ok(checkReport(good.replace('  - 크기: 0.5일\n', '').replace('## 발견', h)).problems.some(p => p.startsWith('H1:') && p.includes('크기')), h);
assert.ok(checkReport(good.replace('## 발견', '## 앞선 검토의 발견')).problems.some(p => p.includes('읽은 지적 0개')));
// 읽은 지적이 있어도 형식이 다른 지적이 섞이면 알리고, 「## 발견: 중간」처럼 나뉜 절도 본다
assert.ok(checkReport(good.replace('#### 낮음', '### M1. 환불이 두 번 된다\n\n#### 낮음')).problems.some(p => p.includes('못 읽은 번호 M1')));
assert.ok(checkReport(good.replace(/## 발견\n[\s\S]*?(?=## 확인했고)/, '## 발견: 높음\n\n없습니다.\n\n## 발견: 중간\n\n### M1. 환불이 두 번 된다\n\n')).problems.some(p => p.includes('못 읽은 번호 M1')));
// #134: 스킬 문서가 가리키는 references 파일이 모두 있다(references/x.md, references 안에서는 x.md로도 가리킴).
const SKILL_DIR = join(HERE, '..'), refFiles = readdirSync(join(SKILL_DIR, 'references'));
for (const f of ['SKILL.md', 'README.md', ...refFiles.map(r => join('references', r))]) {
  const t = readFileSync(join(SKILL_DIR, f), 'utf8');
  const named = [...t.matchAll(/references\/([\w-]+\.md)/g)].map(m => m[1]);
  if (f.startsWith('references')) named.push(...[...t.matchAll(/(?<![\w/.-])([a-z][\w-]*\.md)\b/g)].map(m => m[1]).filter(n => !/^(local|report|inbox)\.md$/.test(n)));
  for (const n of named) assert.ok(refFiles.includes(n), `${f} points to references/${n}, which does not exist`);
}
// #197: 안내한 구조 줄 수·핫스팟 명령을 그대로 돌리면 글꼴·pdf·xlsx 같은 바이너리와 svg·lock은 세지 않는다.
const evidence = readFileSync(join(SKILL_DIR, 'references', 'evidence.md'), 'utf8');
const countCmd = evidence.match(/^\| 구조 \| `([^`]+)`/m)[1], hotspotCmd = evidence.match(/^# 핫스팟:.*\n([\s\S]*?)\n\n/m)[1];
const lineRepo = join(tmp, 'lines');
const sh = (cmd, args = []) => execFileSync(cmd, args, { cwd: lineRepo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
execFileSync('git', ['init', '-q', lineRepo]);
const files = { 'a.ts': 'a\nb\nc\n', '[id].ts': 'a\nb', 'i.svg': '<svg>\n</svg>\n', 'yarn.lock': 'x\n', 'package-lock.json': '{\n}\n' };
for (const f of ['f.ttf', 'f.woff', 'd.pdf', 's.xlsx']) files[f] = Buffer.from('\0\n'.repeat(5000));
for (const [f, body] of Object.entries(files)) writeFileSync(join(lineRepo, f), body);
sh('git', ['add', '-A']);
sh('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x']);
assert.deepEqual(sh('sh', ['-c', countCmd]).trim().split('\n').sort(), ['[id].ts:2', 'a.ts:3']);
const hot = sh('sh', ['-c', hotspotCmd]);
assert.ok(hot.startsWith('3 1 3 a.ts\n') && hot.includes('2 1 2 [id].ts\n') && !/ttf|woff|pdf|xlsx/.test(hot), hot);
writeFileSync(join(tmp, 'r.md'), bad);
assert.equal(spawnSync('node', [join(HERE, 'check-report.mjs'), join(tmp, 'r.md')]).status, 1);

console.log('selftest ok');
