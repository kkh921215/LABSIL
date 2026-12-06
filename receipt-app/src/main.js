import './style.css';
import * as db from './db.js';
import { CATEGORIES, getCategory } from './categories.js';
import { prepareImage } from './image.js';
import { extractWithOcr } from './ocr.js';
import { extractWithClaude, describeClaudeError, CLAUDE_MODELS } from './claude.js';
import { extractWithGemini, describeGeminiError, GEMINI_MODELS } from './gemini.js';
import { NotReceiptError } from './extract-prompt.js';

const ENGINE_LABEL = { claude: 'Claude', gemini: 'Gemini', ocr: '기기 OCR' };
const describeError = (err) => describeClaudeError(err) || describeGeminiError(err) || err?.message || String(err);

const $ = (s) => document.querySelector(s);
const won = (n) => `${Math.round(n || 0).toLocaleString('ko-KR')}원`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const settings = {
  get apiKey() { return localStorage.getItem('apiKey') || ''; },
  set apiKey(v) { localStorage.setItem('apiKey', v); },
  get model() { return localStorage.getItem('model') || CLAUDE_MODELS[0].id; },
  set model(v) { localStorage.setItem('model', v); },
  get geminiKey() { return localStorage.getItem('geminiKey') || ''; },
  set geminiKey(v) { localStorage.setItem('geminiKey', v); },
  get geminiModel() { return localStorage.getItem('geminiModel') || GEMINI_MODELS[0].id; },
  set geminiModel(v) { localStorage.setItem('geminiModel', v); },
  // 이전 버전 사용자는 Claude 키가 있으면 Claude로 이어서 사용
  get engine() { return localStorage.getItem('engine') || (this.apiKey ? 'claude' : 'ocr'); },
  set engine(v) { localStorage.setItem('engine', v); },
};

const state = {
  receipts: [],
  month: today().slice(0, 7), // YYYY-MM
  search: '',
  category: '',
  queue: [], // 아직 확인하지 않은 사진들
  editing: null, // { receipt, isNew, analyzing, token }
};

// ---------- 공통 UI ----------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

const objectUrls = new Map();
function urlFor(id, blob) {
  if (!blob) return '';
  const key = `${id}:${blob.size}`;
  if (!objectUrls.has(key)) objectUrls.set(key, URL.createObjectURL(blob));
  return objectUrls.get(key);
}

function fillCategorySelects() {
  const opts = CATEGORIES.map((c) => `<option value="${c.id}">${c.emoji} ${c.label}</option>`).join('');
  $('#edit-form [name=category]').innerHTML = opts;
  $('#filter-cat').insertAdjacentHTML('beforeend', opts);
  $('#settings-form [name=model]').innerHTML = CLAUDE_MODELS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
  $('#gemini-models').innerHTML = GEMINI_MODELS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
}

// ---------- 목록 & 요약 ----------
function monthReceipts() {
  return state.receipts.filter((r) => (r.date || '').startsWith(state.month));
}

function render() {
  const [y, m] = state.month.split('-');
  $('#month-label').textContent = `${y}년 ${+m}월`;

  const monthly = monthReceipts();
  const sum = monthly.reduce((a, r) => a + (r.total || 0), 0);
  $('#month-total').textContent = won(sum);
  $('#month-count').textContent = `${monthly.length}건`;

  const byCat = CATEGORIES.map((c) => ({ ...c, sum: monthly.filter((r) => r.category === c.id).reduce((a, r) => a + (r.total || 0), 0) }))
    .filter((c) => c.sum > 0)
    .sort((a, b) => b.sum - a.sum);
  $('#cat-bar').innerHTML = byCat.map((c) => `<span style="width:${(c.sum / sum) * 100}%;background:${c.color}" title="${c.label}"></span>`).join('');
  $('#cat-legend').innerHTML = byCat
    .map((c) => `<li data-cat="${c.id}"><span class="dot" style="background:${c.color}"></span>${c.emoji} ${c.label} <span class="muted">${Math.round((c.sum / sum) * 100)}%</span><span class="amt">${won(c.sum)}</span></li>`)
    .join('');

  const q = state.search.trim().toLowerCase();
  const rows = monthly
    .filter((r) => !state.category || r.category === state.category)
    .filter((r) => !q || `${r.store} ${r.memo} ${r.payment} ${(r.items || []).map((i) => i.name).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) || b.createdAt - a.createdAt);

  if (!rows.length) {
    $('#list').innerHTML = state.receipts.length
      ? '<p class="empty">이 달에 해당하는 영수증이 없어요.</p>'
      : '<p class="empty">아직 영수증이 없어요.<br/>아래 <b>📷 영수증 찍기</b>를 눌러 시작해 보세요.<br/>날짜·상호·금액·카테고리를 자동으로 정리해 드려요.</p>';
    return;
  }

  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.date)) groups.set(r.date, []);
    groups.get(r.date).push(r);
  }
  const weekday = ['일', '월', '화', '수', '목', '금', '토'];
  $('#list').innerHTML = [...groups]
    .map(([date, rs]) => {
      const d = new Date(`${date}T00:00:00`);
      const head = `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekday[d.getDay()]})`;
      return `<h3><span>${head}</span><span>${won(rs.reduce((a, r) => a + (r.total || 0), 0))}</span></h3>${rs.map(itemHtml).join('')}`;
    })
    .join('');
}

function itemHtml(r) {
  const c = getCategory(r.category);
  const thumb = r.thumb ? `<img src="${urlFor(r.id + 't', r.thumb)}" alt="" loading="lazy" />` : '<span class="noimg">🧾</span>';
  return `<button class="item" data-id="${r.id}">
    ${thumb}
    <span class="info">
      <div class="name">${esc(r.store || '(상호 없음)')}</div>
      <div class="meta"><span class="chip" style="background:${c.color}">${c.label}</span>${esc([r.time, r.payment, r.memo].filter(Boolean).join(' · '))}</div>
    </span>
    <span class="amount">${won(r.total)}</span>
  </button>`;
}

async function reload() {
  state.receipts = await db.getAll();
  render();
}

// ---------- 촬영 → 인식 → 확인 ----------
async function onFiles(files) {
  const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
  if (!list.length) return;
  state.queue.push(...list);
  if (!state.editing) nextInQueue();
}

async function nextInQueue() {
  const file = state.queue.shift();
  if (!file) return;
  let prepared;
  try {
    prepared = await prepareImage(file);
  } catch {
    toast('이 사진을 열 수 없어요. JPG/PNG로 다시 시도해 주세요.');
    return nextInQueue();
  }
  const receipt = {
    id: db.newId(),
    createdAt: Date.now(),
    store: '', date: today(), time: '', total: 0, payment: '', bizNumber: '', memo: '',
    category: 'etc', items: [], engine: '',
    image: prepared.image,
    thumb: prepared.thumb,
  };
  openEditor(receipt, true);
  analyze();
}

async function analyze() {
  const ed = state.editing;
  if (!ed) return;
  const token = (ed.token = Symbol());
  setAnalyzing(true);
  const engine = settings.engine;
  const ocr = () => extractWithOcr(ed.receipt.image, (m) => state.editing?.token === token && setStatus(m, 'busy'));
  setStatus(engine === 'ocr' ? '기기 안에서 글자를 읽고 있어요…' : `${ENGINE_LABEL[engine]}가 영수증을 읽고 있어요…`, 'busy');
  try {
    let result;
    if (engine === 'ocr') {
      result = await ocr();
    } else {
      try {
        const key = engine === 'claude' ? settings.apiKey : settings.geminiKey;
        if (!key) throw new Error(`${ENGINE_LABEL[engine]} API 키가 없어요. ⚙️ 설정에서 넣어 주세요.`);
        result = engine === 'claude'
          ? await extractWithClaude(ed.receipt.image, { apiKey: key, model: settings.model })
          : await extractWithGemini(ed.receipt.image, { apiKey: key, model: settings.geminiModel });
      } catch (err) {
        if (state.editing?.token !== token) return;
        // 영수증이 아니라고 판단한 경우는 OCR로 넘기지 않음
        if (err instanceof NotReceiptError) throw err;
        console.warn(err);
        const aiMsg = describeError(err);
        setStatus(`${aiMsg} → 기기 OCR로 대신 읽는 중…`, 'busy');
        try {
          result = await ocr();
        } catch (ocrErr) {
          // 원래 AI 오류(키 문제 등)가 가려지지 않도록 함께 보여줌
          throw new Error(`${aiMsg} / ${describeError(ocrErr)}`);
        }
      }
    }
    if (state.editing?.token !== token) return; // 사용자가 이미 닫음
    const { rawText, ...fields } = result;
    Object.assign(ed.receipt, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== '' && v !== 0 && v != null)));
    writeForm(ed.receipt);
    const missing = [!fields.store && '상호', !fields.date && '날짜', !fields.total && '금액'].filter(Boolean);
    setStatus(
      missing.length
        ? `${missing.join(', ')}을(를) 찾지 못했어요. 직접 입력해 주세요.`
        : `✅ 자동 정리 완료 (${ENGINE_LABEL[fields.engine] || '기기 OCR'}). 확인 후 저장하세요.`,
      missing.length ? 'error' : 'ok',
    );
  } catch (err) {
    if (state.editing?.token !== token) return;
    setStatus(describeError(err), 'error');
  } finally {
    if (state.editing?.token === token) setAnalyzing(false);
  }
}

function setAnalyzing(on) {
  if (!state.editing) return;
  state.editing.analyzing = on;
  $('#btn-reanalyze').disabled = on;
}

function setStatus(msg, kind) {
  const el = $('#edit-status');
  el.hidden = !msg;
  el.className = `status ${kind === 'error' ? 'error' : ''}`;
  el.innerHTML = `${kind === 'busy' ? '<span class="spin"></span>' : ''}<span>${esc(msg)}</span>`;
}

function openEditor(receipt, isNew) {
  state.editing = { receipt, isNew, analyzing: false };
  $('#edit-title').textContent = isNew ? '새 영수증' : '영수증 수정';
  $('#queue-info').textContent = state.queue.length ? `대기 ${state.queue.length}장` : '';
  $('#btn-delete').hidden = isNew;
  $('#btn-reanalyze').hidden = !receipt.image;
  $('#edit-image').hidden = !receipt.image;
  $('#edit-image').src = receipt.image ? urlFor(receipt.id, receipt.image) : '';
  setStatus('');
  writeForm(receipt);
  const dlg = $('#edit-dialog');
  if (!dlg.open) dlg.showModal();
}

function writeForm(r) {
  const f = $('#edit-form');
  for (const k of ['store', 'date', 'time', 'payment', 'memo', 'category']) f.elements[k].value = r[k] || '';
  f.elements.total.value = r.total ? Number(r.total).toLocaleString('ko-KR') : '';
  const items = r.items || [];
  $('#items-box').hidden = !items.length;
  $('#items-count').textContent = `(${items.length})`;
  $('#items-list').innerHTML = items.map((i) => `<li><span>${esc(i.name)} × ${i.qty}</span><span>${won(i.amount)}</span></li>`).join('');
  checkDuplicate();
}

function readForm() {
  const f = $('#edit-form').elements;
  return {
    store: f.store.value.trim(),
    date: f.date.value || today(),
    time: f.time.value,
    total: parseInt(f.total.value.replace(/[^\d]/g, ''), 10) || 0,
    payment: f.payment.value.trim(),
    memo: f.memo.value.trim(),
    category: f.category.value,
  };
}

function checkDuplicate() {
  const ed = state.editing;
  if (!ed) return;
  const { date, total } = readForm();
  const dup = total > 0 && state.receipts.some((r) => r.id !== ed.receipt.id && r.date === date && r.total === total);
  $('#dup-warning').hidden = !dup;
}

function closeEditor() {
  state.editing = null;
  $('#edit-dialog').close();
  if (state.queue.length) setTimeout(nextInQueue, 150);
}

async function saveEditor() {
  const ed = state.editing;
  if (!ed) return;
  const data = readForm();
  if (!data.total) {
    setStatus('금액을 입력해 주세요.', 'error');
    $('#edit-form').elements.total.focus();
    return;
  }
  const receipt = { ...ed.receipt, ...data, updatedAt: Date.now() };
  await db.put(receipt);
  state.month = receipt.date.slice(0, 7);
  toast(`${receipt.store || '영수증'} ${won(receipt.total)} 저장됨`);
  closeEditor();
  await reload();
}

// ---------- 내보내기 ----------
function exportCsv(all) {
  const rows = (all ? state.receipts : monthReceipts()).slice().sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  if (!rows.length) return toast('내보낼 영수증이 없어요.');
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['날짜', '시간', '상호', '카테고리', '금액', '결제수단', '사업자번호', '메모', '품목'];
  const lines = rows.map((r) =>
    [r.date, r.time, r.store, getCategory(r.category).label, r.total, r.payment, r.bizNumber, r.memo, (r.items || []).map((i) => `${i.name}x${i.qty}(${i.amount})`).join('; ')]
      .map(cell)
      .join(','),
  );
  // Excel에서 한글이 깨지지 않도록 BOM 추가
  const blob = new Blob(['﻿' + [header.join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = all ? 'receipts_all.csv' : `receipts_${state.month}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- 이벤트 ----------
function bind() {
  $('#file-camera').addEventListener('change', (e) => { onFiles(e.target.files); e.target.value = ''; });
  $('#file-gallery').addEventListener('change', (e) => { onFiles(e.target.files); e.target.value = ''; });

  // 데스크톱: 사진을 끌어다 놓기
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => { e.preventDefault(); onFiles(e.dataTransfer.files); });

  const shiftMonth = (d) => {
    const [y, m] = state.month.split('-').map(Number);
    const dt = new Date(y, m - 1 + d, 1);
    state.month = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    render();
  };
  $('#prev-month').onclick = () => shiftMonth(-1);
  $('#next-month').onclick = () => shiftMonth(1);
  $('#search').oninput = (e) => { state.search = e.target.value; render(); };
  $('#filter-cat').onchange = (e) => { state.category = e.target.value; render(); };
  $('#cat-legend').onclick = (e) => {
    const li = e.target.closest('li[data-cat]');
    if (!li) return;
    state.category = state.category === li.dataset.cat ? '' : li.dataset.cat;
    $('#filter-cat').value = state.category;
    render();
  };
  $('#list').onclick = (e) => {
    const btn = e.target.closest('.item');
    const r = btn && state.receipts.find((x) => x.id === btn.dataset.id);
    if (r) openEditor({ ...r }, false);
  };

  const form = $('#edit-form');
  form.addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });
  form.elements.total.addEventListener('input', checkDuplicate);
  form.elements.date.addEventListener('change', checkDuplicate);
  form.elements.total.addEventListener('blur', (e) => {
    const n = parseInt(e.target.value.replace(/[^\d]/g, ''), 10);
    e.target.value = n ? n.toLocaleString('ko-KR') : '';
  });
  $('#btn-cancel').onclick = closeEditor;
  $('#edit-dialog').addEventListener('cancel', (e) => { e.preventDefault(); closeEditor(); });
  $('#btn-reanalyze').onclick = analyze;
  $('#btn-delete').onclick = async () => {
    if (!confirm('이 영수증을 삭제할까요?')) return;
    await db.remove(state.editing.receipt.id);
    closeEditor();
    toast('삭제했어요.');
    reload();
  };

  const sform = $('#settings-form');
  const showEngineOpts = () => {
    const engine = sform.elements.engine.value;
    sform.querySelectorAll('.engine-opts').forEach((el) => (el.hidden = el.dataset.engine !== engine));
  };
  sform.addEventListener('change', (e) => e.target.name === 'engine' && showEngineOpts());
  $('#btn-settings').onclick = () => {
    sform.elements.engine.value = settings.engine;
    sform.elements.apiKey.value = settings.apiKey;
    sform.elements.model.value = settings.model;
    sform.elements.geminiKey.value = settings.geminiKey;
    sform.elements.geminiModel.value = settings.geminiModel;
    showEngineOpts();
    $('#settings-dialog').showModal();
  };
  sform.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = sform.elements;
    settings.apiKey = f.apiKey.value.trim();
    settings.model = f.model.value;
    settings.geminiKey = f.geminiKey.value.trim();
    settings.geminiModel = f.geminiModel.value.trim() || GEMINI_MODELS[0].id;
    settings.engine = f.engine.value;
    $('#settings-dialog').close();
    const needsKey = settings.engine !== 'ocr' && !(settings.engine === 'claude' ? settings.apiKey : settings.geminiKey);
    toast(needsKey ? `${ENGINE_LABEL[settings.engine]} API 키를 넣어야 사용할 수 있어요.` : `${ENGINE_LABEL[settings.engine]} 인식을 사용합니다.`);
  });
  $('#btn-settings-close').onclick = () => $('#settings-dialog').close();
  $('#btn-export').onclick = () => exportCsv(false);
  $('#btn-export-all').onclick = () => exportCsv(true);
  $('#btn-clear').onclick = async () => {
    if (!confirm('저장된 영수증을 모두 삭제할까요? 되돌릴 수 없어요.')) return;
    await db.clear();
    $('#settings-dialog').close();
    toast('모두 삭제했어요.');
    reload();
  };
}

fillCategorySelects();
bind();
reload();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
