// 백업 파일(JSON) 만들기·읽기. 사진도 포함하고, API 키는 넣지 않음.
import { CATEGORY_IDS } from './categories.js';

export const BACKUP_FORMAT = 'receipt-app-backup';
const BLOB_FIELDS = ['image', 'thumb'];

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(bin)}`;
}

function dataUrlToBlob(url) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url || '');
  if (!m) return null;
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] || 'image/jpeg' });
}

export async function createBackupBlob(receipts, categoryRules) {
  const out = [];
  for (const r of receipts) {
    const copy = { ...r };
    for (const f of BLOB_FIELDS) copy[f] = r[f] instanceof Blob ? await blobToDataUrl(r[f]) : null;
    out.push(copy);
  }
  const json = JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), categoryRules, receipts: out });
  return new Blob([json], { type: 'application/json' });
}

// 백업 파일 내용 검사 + 사진을 Blob으로 되돌림
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('백업 파일을 읽을 수 없어요. 이 앱에서 만든 .json 파일인지 확인해 주세요.');
  }
  if (data?.format !== BACKUP_FORMAT || !Array.isArray(data.receipts)) {
    throw new Error('이 앱의 백업 파일이 아니에요.');
  }
  const receipts = data.receipts
    .filter((r) => r && typeof r.id === 'string' && Number.isFinite(r.total))
    .map((r) => {
      const copy = { ...r, category: CATEGORY_IDS.includes(r.category) ? r.category : 'etc' };
      for (const f of BLOB_FIELDS) copy[f] = typeof r[f] === 'string' ? dataUrlToBlob(r[f]) : null;
      return copy;
    });
  const rules = data.categoryRules && typeof data.categoryRules === 'object' ? data.categoryRules : {};
  return { receipts, categoryRules: rules, exportedAt: data.exportedAt };
}

const stamp = (r) => r.updatedAt || r.createdAt || 0;

// 같은 영수증(id)이 이미 있으면 더 최근에 고친 쪽을 남김
export function planMerge(existing, incoming) {
  const byId = new Map(existing.map((r) => [r.id, r]));
  const toPut = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const r of incoming) {
    const cur = byId.get(r.id);
    if (!cur) {
      added++;
      toPut.push(r);
    } else if (stamp(r) > stamp(cur)) {
      updated++;
      toPut.push(r);
    } else {
      skipped++;
    }
  }
  return { toPut, added, updated, skipped };
}
