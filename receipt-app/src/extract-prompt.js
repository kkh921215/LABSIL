// Claude·Gemini가 함께 쓰는 영수증 추출 지시문과 JSON 스키마
import { CATEGORIES, CATEGORY_IDS } from './categories.js';

export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    is_receipt: { type: 'boolean' },
    store: { type: 'string' },
    date: { type: 'string', description: 'YYYY-MM-DD, 모르면 빈 문자열' },
    time: { type: 'string', description: 'HH:MM, 모르면 빈 문자열' },
    total: { type: 'integer', description: '최종 결제 금액(원)' },
    payment: { type: 'string' },
    biz_number: { type: 'string' },
    category: { type: 'string', enum: CATEGORY_IDS },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          qty: { type: 'integer' },
          amount: { type: 'integer' },
        },
        required: ['name', 'qty', 'amount'],
        additionalProperties: false,
      },
    },
  },
  required: ['is_receipt', 'store', 'date', 'time', 'total', 'payment', 'biz_number', 'category', 'items'],
  additionalProperties: false,
};

export const SYSTEM_PROMPT = `당신은 한국 영수증·카드전표를 읽어 가계부 항목으로 정리합니다.
- total: 할인 반영 후 실제로 결제한 최종 금액(결제금액/받을금액/합계). 부가세나 공급가액이 아님. 원 단위 정수.
- store: 가맹점/상호명(지점명 포함). 카드사 이름이 아님.
- payment: 예) "신한카드", "현금", "카카오페이". 모르면 빈 문자열.
- category는 다음 중 하나: ${CATEGORIES.map((c) => `${c.id}(${c.label})`).join(', ')}
- 글자가 안 보이거나 확실하지 않은 필드는 추측하지 말고 빈 문자열이나 0으로 두세요.
- 영수증이 아니면 is_receipt=false.`;

export const USER_PROMPT = '이 영수증을 정리해 주세요.';

export class NotReceiptError extends Error {
  constructor() {
    super('영수증이 아닌 것 같아요. 다시 찍어 주세요.');
  }
}

// 모델이 돌려준 JSON 문자열 → 앱의 영수증 필드
export function toReceiptFields(jsonText, engine) {
  const r = JSON.parse(jsonText);
  if (!r.is_receipt) throw new NotReceiptError();
  return {
    store: r.store || '',
    date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '',
    time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : '',
    total: Number.isFinite(r.total) ? Math.round(r.total) : 0,
    payment: r.payment || '',
    bizNumber: r.biz_number || '',
    category: CATEGORY_IDS.includes(r.category) ? r.category : 'etc',
    items: Array.isArray(r.items) ? r.items : [],
    engine,
  };
}
