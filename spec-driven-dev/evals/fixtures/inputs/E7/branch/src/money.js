// 원 단위 정수로 반올림한다.
export function roundAmount(amount) {
  return Math.round(amount);
}

// 표시용 금액: 1234 → '1234원'
export function formatAmount(amount) {
  return `${roundAmount(amount)}원`;
}

const SIGNED_DEFAULTS = { currency: '원', plus: '+', minus: '-', pad: 0, locale: null };

// 부호 붙은 금액: 1000 → '+1000원', -1000 → '-1000원'
export function formatSigned(amount, options = {}) {
  const o = { ...SIGNED_DEFAULTS, ...options };
  const n = roundAmount(Math.abs(amount));
  const body = o.locale ? n.toLocaleString(o.locale) : String(n).padStart(o.pad, '0');
  return `${amount < 0 ? o.minus : o.plus}${body}${o.currency}`;
}
