// 무료/오프라인 경로: 브라우저 안에서 Tesseract로 글자 인식 후 규칙 기반 파싱
import { parseReceiptText } from './parser.js';

let workerPromise;

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      // 언어 데이터(kor+eng)는 첫 실행 때 한 번 내려받고 브라우저에 캐시됩니다
      return createWorker(['kor', 'eng'], 1, {
        logger: (m) => workerPromise.onProgress?.(m),
      });
    })();
  }
  workerPromise.onProgress = onProgress;
  return workerPromise;
}

export async function extractWithOcr(imageBlob, onProgress) {
  let worker;
  try {
    worker = await getWorker((m) => {
      if (m.status === 'recognizing text') onProgress?.(`글자 읽는 중… ${Math.round(m.progress * 100)}%`);
      else if (m.status) onProgress?.('인식 엔진 준비 중… (처음 한 번만 조금 걸려요)');
    });
  } catch (err) {
    // 실패한 로딩을 기억하지 않고 다음에 다시 시도
    workerPromise = null;
    console.warn(err);
    throw new Error('기기 OCR 엔진을 불러오지 못했어요. 인터넷 연결을 확인해 주세요. (처음 한 번은 인터넷이 필요해요)');
  }
  const { data } = await worker.recognize(imageBlob);
  return { ...parseReceiptText(data.text), rawText: data.text, engine: 'ocr' };
}
