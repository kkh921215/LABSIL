import { describe, it, expect } from 'vitest';
import { parseReceiptText, parseDate, parseTotal, amountsIn } from '../src/parser.js';
import { guessCategory } from '../src/categories.js';

const CAFE = `
스타벅스 강남역점
사업자번호 123-45-67890 대표 홍길동
TEL 02-1234-5678
2026-11-28 14:32:05
아이스 아메리카노   4,700  2   9,400
카페 라떼           5,200  1   5,200
------------------------------
과세물품가액            13,273
부가세                   1,327
합  계                  14,600
신용카드               14,600
신한카드 4518-****-****-1234
승인번호 30012345
`;

const MART = `
[매출전표]
상호: 이마트 성수점
일시 26.12.01 19:05
상품명 수량 금액
우유 1L 2 5,960
계란 30구 1 8,990
할인 -1,000
받을금액 ₩13,950
현금 영수증
`;

const FOOD = `
고향 김밥천국
2026년 11월 3일 12:10
라볶이 1 6,500
참치김밥 2 9,000
합계 15,500
결제금액 15,500
카카오페이
`;

describe('parser', () => {
  it('parses a cafe card receipt', () => {
    const r = parseReceiptText(CAFE);
    expect(r.store).toBe('스타벅스 강남역점');
    expect(r.date).toBe('2026-11-28');
    expect(r.time).toBe('14:32');
    expect(r.total).toBe(14600);
    expect(r.payment).toBe('신한카드');
    expect(r.bizNumber).toBe('123-45-67890');
    expect(r.category).toBe('cafe');
    expect(r.items).toEqual([
      { name: '아이스 아메리카노', qty: 2, amount: 9400 },
      { name: '카페 라떼', qty: 1, amount: 5200 },
    ]);
  });

  it('parses a mart receipt with labelled store and short date', () => {
    const r = parseReceiptText(MART);
    expect(r.store).toBe('이마트 성수점');
    expect(r.date).toBe('2026-12-01');
    expect(r.total).toBe(13950);
    expect(r.category).toBe('grocery');
    expect(r.payment).toBe('현금');
  });

  it('parses a restaurant receipt with Korean date', () => {
    const r = parseReceiptText(FOOD);
    expect(r.store).toBe('고향 김밥천국');
    expect(r.date).toBe('2026-11-03');
    expect(r.total).toBe(15500);
    expect(r.category).toBe('food');
    expect(r.payment).toBe('카카오페이');
  });

  it('ignores phone, card and date numbers as amounts', () => {
    expect(amountsIn('TEL 02-1234-5678 2026-11-28 14:32')).toEqual([]);
  });

  it('joins OCR-split thousands and full-width digits', () => {
    expect(parseTotal('합계 １２, ０００원')).toBe(12000);
  });

  it('falls back to the largest separated amount', () => {
    expect(parseTotal('아메리카노 4,500\n쿠키 2,000\n6,500')).toBe(6500);
  });

  it('handles yyyymmdd dates and rejects invalid ones', () => {
    expect(parseDate('거래일 20261205').date).toBe('2026-12-05');
    expect(parseDate('99-99-99').date).toBe('');
  });

  it('categorizes by keywords', () => {
    expect(guessCategory('GS칼텍스 셀프주유소')).toBe('transport');
    expect(guessCategory('온누리약국')).toBe('health');
    expect(guessCategory('알 수 없는 상점')).toBe('etc');
  });
});
