// 고정확도 경로: Claude 비전으로 영수증 읽기 (사용자가 직접 넣은 API 키 사용)
import Anthropic from '@anthropic-ai/sdk';
import { CATEGORIES, CATEGORY_IDS } from './categories.js';
import { blobToBase64 } from './image.js';

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (가장 정확)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (빠름)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (가장 저렴)' },
];

const SCHEMA = {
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

const SYSTEM = `당신은 한국 영수증·카드전표를 읽어 가계부 항목으로 정리합니다.
- total: 할인 반영 후 실제로 결제한 최종 금액(결제금액/받을금액/합계). 부가세나 공급가액이 아님. 원 단위 정수.
- store: 가맹점/상호명(지점명 포함). 카드사 이름이 아님.
- payment: 예) "신한카드", "현금", "카카오페이". 모르면 빈 문자열.
- category는 다음 중 하나: ${CATEGORIES.map((c) => `${c.id}(${c.label})`).join(', ')}
- 글자가 안 보이거나 확실하지 않은 필드는 추측하지 말고 빈 문자열이나 0으로 두세요.
- 영수증이 아니면 is_receipt=false.`;

export async function extractWithClaude(imageBlob, { apiKey, model }) {
  const client = new Anthropic({
    apiKey,
    // 정적 웹앱이라 브라우저에서 직접 호출합니다. 키는 이 기기에만 저장됩니다.
    dangerouslyAllowBrowser: true,
  });

  const response = await client.beta.messages.create({
    model: model || 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(imageBlob) } },
          { type: 'text', text: '이 영수증을 정리해 주세요.' },
        ],
      },
    ],
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude가 이 이미지를 처리하지 못했어요.');
  if (response.stop_reason === 'max_tokens') throw new Error('응답이 너무 길어 잘렸어요.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new Error('Claude 응답이 비어 있어요.');
  const r = JSON.parse(text);
  if (!r.is_receipt) throw new Error('영수증이 아닌 것 같아요. 다시 찍어 주세요.');
  return {
    store: r.store,
    date: r.date,
    time: r.time,
    total: r.total,
    payment: r.payment,
    bizNumber: r.biz_number,
    category: CATEGORY_IDS.includes(r.category) ? r.category : 'etc',
    items: r.items,
    engine: 'claude',
  };
}

export function describeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'API 키가 올바르지 않아요. 설정에서 확인해 주세요.';
  if (err instanceof Anthropic.PermissionDeniedError) return '이 API 키로는 해당 모델을 쓸 수 없어요.';
  if (err instanceof Anthropic.RateLimitError) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (err instanceof Anthropic.APIConnectionError) return '네트워크에 연결할 수 없어요.';
  if (err instanceof Anthropic.APIError) return `Claude API 오류: ${err.message}`;
  return err?.message || String(err);
}
