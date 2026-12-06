// OCR로 읽은 영수증 텍스트에서 상호/날짜/금액 등을 뽑아내는 규칙 기반 파서.
// (Claude API 키가 없을 때 쓰는 오프라인 경로)
import { guessCategory } from './categories.js';

const TOTAL_KEYWORDS = [
  // 우선순위가 높은 순서
  ['결제금액', 10], ['받을금액', 10], ['받은금액', 9], ['승인금액', 9], ['청구금액', 9],
  ['합계금액', 8], ['총결제', 8], ['총금액', 8], ['총액', 7], ['판매금액', 6],
  ['합계', 6], ['total', 6], ['카드결제', 5], ['신용카드', 4], ['금액', 1],
];
const NOT_TOTAL = ['부가세', '부가가치세', '과세물품', '면세', '봉사료', '할인', '거스름', '잔액', '포인트', '공급가', '과세', 'vat', 'tax'];
const STORE_LABELS = ['상호명', '상호', '가맹점명', '가맹점', '매장명', '매장', '점포명', '판매자'];
const SKIP_STORE = ['영수증', 'receipt', '카드', '매출전표', '고객용', '사업자', '대표', '전화', 'tel', '주소', '일시', '번호', '결제', '승인', '***', '---', '==='];

export function normalizeText(text) {
  return String(text || '')
    // 전각 숫자/기호 → 반각
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .replace(/[￦₩]/g, '원 ')
    // "12, 000" 처럼 OCR이 끊은 숫자 붙이기
    .replace(/(\d)\s*([,.])\s*(\d{3})(?!\d)/g, '$1$2$3')
    .replace(/[ \t]+/g, ' ');
}

function lines(text) {
  return normalizeText(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

// 줄 안의 금액 후보들 (전화번호/사업자번호/카드번호 등은 제외)
export function amountsIn(line) {
  const cleaned = line
    .replace(/\d{2,4}-\d{2,4}-\d{4,5}/g, ' ') // 전화/사업자번호
    .replace(/\d{4}[-*]\d{2,4}[-*][\d*]{2,4}[-*][\d*]{2,4}/g, ' ') // 카드번호
    .replace(/\d{2,4}[./-]\d{1,2}[./-]\d{1,2}/g, ' ') // 날짜
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' '); // 시간
  const out = [];
  const re = /-?\d{1,3}(?:[,.]\d{3})+(?!\d)|-?\d+/g;
  let m;
  while ((m = re.exec(cleaned))) {
    const raw = m[0];
    const n = parseInt(raw.replace(/[,.]/g, ''), 10);
    if (!Number.isFinite(n)) continue;
    const hasSep = /[,.]\d{3}/.test(raw);
    // 구분자 없는 긴 숫자(승인번호 등)는 금액 아님
    if (!hasSep && raw.replace('-', '').length > 7) continue;
    out.push({ value: n, hasSep });
  }
  return out;
}

export function parseDate(text) {
  const t = normalizeText(text);
  const patterns = [
    /(20\d{2})\s*[./\-년]\s*(\d{1,2})\s*[./\-월]\s*(\d{1,2})/,
    /(?<!\d)(\d{2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{1,2})(?!\d)/,
    /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (!m) continue;
    let y = parseInt(m[1], 10);
    if (y < 100) y += 2000;
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) continue;
    const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    // 날짜 뒤쪽에서 시간 찾기
    const after = t.slice(t.indexOf(m[0]));
    const tm = after.match(/(\d{1,2}):(\d{2})/);
    const time = tm && +tm[1] < 24 ? `${tm[1].padStart(2, '0')}:${tm[2]}` : '';
    return { date, time };
  }
  return { date: '', time: '' };
}

export function parseTotal(text) {
  const ls = lines(text);
  let best = null;
  ls.forEach((line, i) => {
    const low = line.toLowerCase().replace(/\s/g, '');
    if (NOT_TOTAL.some((k) => low.includes(k)) && !/(결제|받을|합계금액|총액)/.test(low)) return;
    for (const [kw, score] of TOTAL_KEYWORDS) {
      if (!low.includes(kw)) continue;
      let cands = amountsIn(line).filter((a) => a.value > 0);
      // 금액이 다음 줄에 있는 경우
      if (!cands.length && ls[i + 1]) cands = amountsIn(ls[i + 1]).filter((a) => a.value > 0);
      if (!cands.length) break;
      const value = Math.max(...cands.map((a) => a.value));
      // 같은 점수면 아래쪽(최종 금액일 확률 높음), 큰 금액 우선
      const s = score * 1000 + i;
      if (!best || s > best.s || (s === best.s && value > best.value)) best = { value, s };
      break;
    }
  });
  if (best) return best.value;
  // 키워드가 없으면 천 단위 구분자가 있는 가장 큰 금액
  const all = ls.flatMap((l) => amountsIn(l)).filter((a) => a.hasSep && a.value > 0);
  return all.length ? Math.max(...all.map((a) => a.value)) : 0;
}

export function parseStore(text) {
  const ls = lines(text);
  for (const line of ls) {
    for (const label of STORE_LABELS) {
      const m = line.match(new RegExp(`${label}\\s*[:：]?\\s*(.+)`));
      if (m && m[1].trim().length >= 2) {
        return m[1].replace(/\s{2,}.*/, '').replace(/(대표|사업자|tel|전화).*/i, '').trim();
      }
    }
  }
  // 라벨이 없으면 상단의 그럴듯한 첫 줄
  for (const line of ls.slice(0, 6)) {
    const low = line.toLowerCase();
    if (SKIP_STORE.some((k) => low.includes(k))) continue;
    const digits = (line.match(/\d/g) || []).length;
    const letters = (line.match(/[가-힣a-zA-Z]/g) || []).length;
    if (letters >= 2 && digits <= letters / 2) return line.replace(/[^\w가-힣()&.\- ]/g, '').trim();
  }
  return '';
}

export function parsePayment(text) {
  const t = normalizeText(text).replace(/\s/g, '');
  const cards = ['삼성', '신한', '국민', 'KB', '현대', '롯데', '우리', '하나', 'BC', '비씨', 'NH', '농협', '씨티', '카카오뱅크', '토스'];
  if (/현금/.test(t) && !/카드/.test(t)) return '현금';
  if (/카카오페이/.test(t)) return '카카오페이';
  if (/네이버페이/.test(t)) return '네이버페이';
  if (/(카드|승인|신용|체크)/.test(t)) {
    const c = cards.find((k) => t.toUpperCase().includes(k.toUpperCase()));
    return c ? `${c}카드` : '카드';
  }
  return '';
}

export function parseBizNumber(text) {
  const m = normalizeText(text).match(/(?<!\d)(\d{3})-(\d{2})-(\d{5})(?!\d)/);
  return m ? m[0] : '';
}

// "품목명 단가 수량 금액" 형태의 줄을 대략적으로 추출
export function parseItems(text) {
  const items = [];
  for (const line of lines(text)) {
    const low = line.toLowerCase().replace(/\s/g, '');
    if (TOTAL_KEYWORDS.some(([k]) => low.includes(k)) || NOT_TOTAL.some((k) => low.includes(k))) continue;
    const m = line.match(/^([가-힣a-zA-Z][^\d]{0,24}?)\s+(?:(\d{1,3}(?:,\d{3})+|\d+)\s+)?(\d{1,3})\s+(\d{1,3}(?:,\d{3})+|\d{3,})$/);
    if (!m) continue;
    const name = m[1].replace(/^[*#\d.\s]+/, '').trim();
    const qty = parseInt(m[3], 10);
    const amount = parseInt(m[4].replace(/,/g, ''), 10);
    if (name.length < 1 || qty < 1 || qty > 99 || !amount) continue;
    items.push({ name, qty, amount });
  }
  return items.slice(0, 50);
}

export function parseReceiptText(text) {
  const store = parseStore(text);
  const { date, time } = parseDate(text);
  return {
    store,
    date,
    time,
    total: parseTotal(text),
    payment: parsePayment(text),
    bizNumber: parseBizNumber(text),
    items: parseItems(text),
    category: guessCategory(`${store}\n${text}`),
  };
}
