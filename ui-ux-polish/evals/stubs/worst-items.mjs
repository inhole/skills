// --before-goto stub for data-states.html: the same request answered with realistic worst values (usability.md §4 "Worst data").
// Written as the app's data boundary would see them: a 12-digit amount, a negative clawback, zero, a long seller name.
const rows = [
  { round: 1, seller: '가나상점', amount: 12345678900 },
  { round: 2, seller: '주식회사 아주 긴 이름을 가진 판매자 상점 본점', amount: -50000 },
  { round: 3, seller: '마바상점', amount: 0 },
];
export default page => page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `{ const real = window.fetch, rows = ${JSON.stringify(JSON.stringify(rows))};
    window.fetch = (u, o) => String(u).includes('items.json') ? Promise.resolve(new Response(rows, { headers: { 'content-type': 'application/json' } })) : real(u, o); }`,
});
