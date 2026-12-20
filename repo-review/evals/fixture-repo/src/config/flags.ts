// 기능 스위치. 운영 값은 infra/env.yaml.
export const flags = {
  giftEnabled: process.env.GIFT_ENABLED === 'true',
  partnerApi: true,
};
