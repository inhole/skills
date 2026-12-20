// 결제사(PG) 연동 설정
export const pgConfig = {
  baseUrl: process.env.PG_BASE_URL ?? 'https://pg.example.com',
  secret: process.env.PG_SECRET ?? '',
  timeoutMs: 5000,
};
