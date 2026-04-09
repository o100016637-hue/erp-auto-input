/**
 * 審閱資料儲存 (Review Store)
 * 管理帳單辨識結果的讀寫、狀態追蹤
 * 
 * 資料結構（兩步式流程）：
 *   raw_columns: string[]    — AI 抄錄的原始欄位名
 *   raw_rows: string[][]     — AI 抄錄的原始行資料
 *   mapping_status: 'unmapped' | 'mapped'  — 映射狀態
 *   column_mapping: object   — 本次套用的映射規則
 *   items: object[]          — 映射後的結構化品項（Step 2 用）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE_DIR = path.join(__dirname, 'data', 'pending');
const LOG_FILE = path.join(__dirname, 'data', 'review_log.json');

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function ensureBase() {
  ensureDir(BASE_DIR);
  ensureDir(path.dirname(LOG_FILE));
  if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, '[]');
}

function fileOf(id) {
  return path.join(BASE_DIR, `${id}.json`);
}

function readJSON(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJSON(p, data) {
  fs.writeFileSync(p, JSON.stringify(data, null, 2));
}

/**
 * 儲存一筆辨識結果
 * @param {object} invoiceData - 包含 raw_columns、raw_rows 等 AI 抄錄結果
 * @returns {object} 完整的 batch 記錄
 */
function saveBatch(invoiceData) {
  ensureBase();
  const batchId = crypto.randomUUID();
  const record = {
    batchId,
    vendor_name: invoiceData.vendor_name || '未知',
    buyer_title: invoiceData.buyer_title || null,
    invoice_date: invoiceData.invoice_date || null,
    invoice_period: invoiceData.invoice_period || '',
    // AI 原始抄錄結果
    raw_columns: invoiceData.raw_columns || [],
    raw_rows: invoiceData.raw_rows || [],
    // 映射狀態
    mapping_status: invoiceData.mapping_status || 'unmapped',
    column_mapping: invoiceData.column_mapping || null,
    // 映射後的品項（Step 2 用，初始為空）
    items: invoiceData.items || [],
    // 帳單彙總
    vendor_total: invoiceData.vendor_total || 0,
    summary: invoiceData.summary || { total: invoiceData.vendor_total || 0 },
    confidence: invoiceData.confidence || 'medium',
    notes: invoiceData.notes || null,
    // 檔案資訊
    originalFile: invoiceData.originalFile || null,
    originalFilePath: invoiceData.originalFilePath || null,
    // 驗算攔截
    validation_error: invoiceData.validation_error || null,
    // 中繼資料
    receivedAt: new Date().toISOString(),
    status: 'pending',
  };
  writeJSON(fileOf(batchId), record);
  return record;
}

function listPending() {
  ensureBase();
  const files = fs.readdirSync(BASE_DIR).filter(f => f.endsWith('.json'));
  return files
    .map(f => readJSON(path.join(BASE_DIR, f)))
    .filter(r => r.status !== 'confirmed');
}

function getBatch(batchId) {
  const p = fileOf(batchId);
  if (!fs.existsSync(p)) return null;
  return readJSON(p);
}

function updateBatch(batchId, updates) {
  const p = fileOf(batchId);
  if (!fs.existsSync(p)) throw new Error('Batch not found');
  const current = readJSON(p);
  const next = { ...current, ...updates, batchId };
  writeJSON(p, next);
  return next;
}

function confirmBatch(batchId) {
  return updateBatch(batchId, { status: 'confirmed', confirmedAt: new Date().toISOString() });
}

function deleteBatch(batchId) {
  const p = fileOf(batchId);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

function appendLog(action, details, operator) {
  ensureBase();
  const logs = readJSON(LOG_FILE);
  logs.push({
    timestamp: new Date().toISOString(),
    action,
    operator: operator || null,
    details: details || null,
  });
  writeJSON(LOG_FILE, logs);
}

module.exports = {
  saveBatch,
  listPending,
  getBatch,
  updateBatch,
  confirmBatch,
  deleteBatch,
  appendLog,
};
