// Claude 비전으로 영수증 읽기 (사용자가 직접 넣은 API 키 사용)
import Anthropic from '@anthropic-ai/sdk';
import { blobToBase64 } from './image.js';
import { RECEIPT_SCHEMA, SYSTEM_PROMPT, USER_PROMPT, toReceiptFields } from './extract-prompt.js';

export const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (가장 정확)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (빠름)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (가장 저렴)' },
];

export async function extractWithClaude(imageBlob, { apiKey, model }) {
  const client = new Anthropic({
    apiKey,
    // 정적 웹앱이라 브라우저에서 직접 호출합니다. 키는 이 기기에만 저장됩니다.
    dangerouslyAllowBrowser: true,
  });

  const response = await client.beta.messages.create({
    model: model || CLAUDE_MODELS[0].id,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: RECEIPT_SCHEMA },
    },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(imageBlob) } },
          { type: 'text', text: USER_PROMPT },
        ],
      },
    ],
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude가 이 이미지를 처리하지 못했어요.');
  if (response.stop_reason === 'max_tokens') throw new Error('응답이 너무 길어 잘렸어요.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new Error('Claude 응답이 비어 있어요.');
  return toReceiptFields(text, 'claude');
}

// Claude 오류가 아니면 null
export function describeClaudeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'Claude API 키가 올바르지 않아요. 설정에서 확인해 주세요.';
  if (err instanceof Anthropic.PermissionDeniedError) return '이 Claude API 키로는 해당 모델을 쓸 수 없어요.';
  if (err instanceof Anthropic.RateLimitError) return 'Claude 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (err instanceof Anthropic.APIConnectionError) return '네트워크에 연결할 수 없어요.';
  if (err instanceof Anthropic.APIError) {
    if (err.status === 400 && /credit|balance/i.test(err.message)) return 'Claude 크레딧이 부족해요. Console에서 충전해 주세요.';
    return `Claude API 오류: ${err.message}`;
  }
  return null;
}
