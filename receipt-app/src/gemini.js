// Gemini 비전으로 영수증 읽기 (Google AI Studio에서 받은 API 키 사용)
import { blobToBase64 } from './image.js';
import { RECEIPT_SCHEMA, SYSTEM_PROMPT, USER_PROMPT, toReceiptFields } from './extract-prompt.js';

// 목록에 없는 모델도 설정에서 이름을 직접 입력해 쓸 수 있어요
export const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (추천)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (가장 저렴)' },
];

let sdk;

export async function extractWithGemini(imageBlob, { apiKey, model }) {
  // SDK는 Gemini를 고른 사람만 내려받도록 필요할 때 불러옴
  sdk ??= await import('@google/genai');
  const ai = new sdk.GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: model || GEMINI_MODELS[0].id,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: await blobToBase64(imageBlob) } },
          { text: USER_PROMPT },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      responseJsonSchema: RECEIPT_SCHEMA,
    },
  });

  const reason = response.candidates?.[0]?.finishReason;
  if (response.promptFeedback?.blockReason || reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT') {
    throw new Error('Gemini가 이 이미지를 처리하지 못했어요.');
  }
  if (reason === 'MAX_TOKENS') throw new Error('응답이 너무 길어 잘렸어요.');
  const text = response.text;
  if (!text) throw new Error('Gemini 응답이 비어 있어요.');
  return toReceiptFields(text, 'gemini');
}

// Gemini 오류가 아니면 null
export function describeGeminiError(err) {
  if (!sdk || !(err instanceof sdk.ApiError)) return null;
  const msg = String(err.message || '');
  if (/API_KEY_INVALID|API key not valid/i.test(msg) || err.status === 401) return 'Gemini API 키가 올바르지 않아요. 설정에서 확인해 주세요.';
  if (err.status === 403) return '이 Gemini API 키로는 사용할 수 없어요. AI Studio에서 키 권한을 확인해 주세요.';
  if (err.status === 404) return 'Gemini 모델 이름을 찾을 수 없어요. 설정에서 모델을 바꿔 주세요.';
  if (err.status === 429) return 'Gemini 사용 한도를 넘었어요. 잠시 후 다시 시도하거나 한도를 확인해 주세요.';
  return `Gemini API 오류: ${msg.slice(0, 200)}`;
}
