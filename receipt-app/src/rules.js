// 가게별 카테고리 기억: 사용자가 고른 카테고리를 가게 이름 기준으로 저장해 다음에 자동 적용
import { CATEGORY_IDS } from './categories.js';

const STORAGE_KEY = 'categoryRules';

// "스타벅스 강남역점", "(주)스타벅스 역삼점" → "스타벅스"
export function storeKey(store) {
  let s = String(store || '').normalize('NFC').trim().toLowerCase();
  s = s.replace(/\(주\)|㈜|주식회사/g, ' ').replace(/\([^)]*\)/g, ' ').trim();
  const tokens = s.split(/\s+/).filter(Boolean);
  // 마지막 단어가 지점명(…점)이면 제외
  if (tokens.length >= 2 && /점$/.test(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join('').replace(/[^\p{L}\p{N}&]/gu, '');
}

export function lookupCategory(rules, store) {
  const key = storeKey(store);
  const cat = key && rules[key];
  return CATEGORY_IDS.includes(cat) ? cat : null;
}

// 새 규칙 객체를 돌려줌 (원본은 그대로)
export function learnCategory(rules, store, category) {
  const key = storeKey(store);
  if (!key || !CATEGORY_IDS.includes(category) || rules[key] === category) return rules;
  return { ...rules, [key]: category };
}

export function sameStore(a, b) {
  const ka = storeKey(a);
  return !!ka && ka === storeKey(b);
}

export function loadRules() {
  try {
    const r = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return r && typeof r === 'object' ? r : {};
  } catch {
    return {};
  }
}

export function saveRules(rules) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
}
