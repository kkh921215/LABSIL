import { describe, it, expect } from 'vitest';
import { storeKey, lookupCategory, learnCategory, sameStore } from '../src/rules.js';
import { createBackupBlob, parseBackup, planMerge } from '../src/backup.js';

describe('category rules', () => {
  it('ignores branch names, company markers and spacing', () => {
    expect(storeKey('스타벅스 강남역점')).toBe('스타벅스');
    expect(storeKey('(주)스타벅스 역삼점')).toBe('스타벅스');
    expect(storeKey('  김밥 천국  ')).toBe('김밥천국');
    expect(storeKey('GS25 역삼점')).toBe('gs25');
    expect(storeKey('본점')).toBe('본점'); // 이름 자체가 …점이면 유지
    expect(storeKey('')).toBe('');
  });

  it('learns and looks up per store', () => {
    let rules = {};
    rules = learnCategory(rules, '고향식당 본점', 'food');
    expect(lookupCategory(rules, '고향식당 역삼점')).toBe('food');
    expect(lookupCategory(rules, '다른가게')).toBeNull();
    const same = learnCategory(rules, '고향식당', 'food');
    expect(same).toBe(rules); // 변화 없으면 같은 객체
    expect(learnCategory(rules, '', 'food')).toBe(rules);
    expect(learnCategory(rules, 'x', 'not-a-category')).toBe(rules);
    expect(sameStore('스타벅스 강남역점', '스타벅스 역삼점')).toBe(true);
    expect(sameStore('', '')).toBe(false);
  });
});

describe('backup', () => {
  it('round-trips receipts with images and rules', async () => {
    const img = new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' });
    const receipts = [
      { id: 'a', total: 1000, category: 'food', store: '가게', image: img, thumb: null, createdAt: 1 },
    ];
    const blob = await createBackupBlob(receipts, { 가게: 'food' });
    const parsed = parseBackup(await blob.text());
    expect(parsed.categoryRules).toEqual({ 가게: 'food' });
    expect(parsed.receipts).toHaveLength(1);
    const r = parsed.receipts[0];
    expect(r.store).toBe('가게');
    expect(r.thumb).toBeNull();
    expect(Array.from(new Uint8Array(await r.image.arrayBuffer()))).toEqual([1, 2, 3, 250]);
    expect(r.image.type).toBe('image/jpeg');
  });

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow(/읽을 수 없어요/);
    expect(() => parseBackup('{"receipts":[]}')).toThrow(/백업 파일이 아니에요/);
  });

  it('keeps the most recently edited copy when merging', () => {
    const existing = [
      { id: '1', total: 1, updatedAt: 100 },
      { id: '2', total: 2, updatedAt: 300 },
    ];
    const incoming = [
      { id: '1', total: 10, updatedAt: 200 }, // 더 최신 → 업데이트
      { id: '2', total: 20, updatedAt: 100 }, // 오래됨 → 건너뜀
      { id: '3', total: 30, createdAt: 50 }, // 새 영수증 → 추가
    ];
    const plan = planMerge(existing, incoming);
    expect(plan).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(plan.toPut.map((r) => r.id)).toEqual(['1', '3']);
  });
});
