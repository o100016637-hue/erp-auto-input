/**
 * 帳單排程管理器 (Invoice Scheduler)
 * 負責掃描 NAS 未處置檔案、呼叫 AI 辨識、存入審閱區
 * 
 * 兩步式流程：
 *   1. AI 忠實抄錄帳單 → 產生 raw_columns + raw_rows
 *   2. 檢查是否有已存映射規則 → 有則自動套用，無則標記為 unmapped
 */
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const nas = require('./nas_manager');
const store = require('./review_store');
const responder = require('./responder');

const MAPPINGS_FILE = path.join(__dirname, 'data', 'column_mappings.json');

function isWorkday(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  return day !== 0 && day !== 6;
}

/** 讀取映射規則 */
function loadMappings() {
  if (!fs.existsSync(MAPPINGS_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(MAPPINGS_FILE, 'utf8')); }
  catch { return {}; }
}

/** 根據廠商名模糊匹配映射規則 */
function findMapping(vendorName) {
  const mappings = loadMappings();
  // 精確匹配
  if (mappings[vendorName]) return mappings[vendorName];
  // 模糊匹配：互包含
  for (const key of Object.keys(mappings)) {
    if (vendorName.includes(key) || key.includes(vendorName)) {
      return mappings[key];
    }
  }
  return null;
}

/** 將 raw_rows 依映射規則轉為 items[] */
function applyMapping(columns, rows, mappingRule) {
  const mapping = mappingRule.mapping || {};
  return rows.map(row => {
    const item = {};
    columns.forEach((col, idx) => {
      const target = mapping[col];
      if (!target || target === '_ignore') return;
      let val = row[idx] || '';
      if (['quantity', 'unit_price', 'subtotal'].includes(target)) {
        const num = parseFloat(String(val).replace(/,/g, ''));
        val = isNaN(num) ? 0 : num;
      }
      item[target] = val;
    });
    return item;
  });
}

// ===== (A) 批次處理 NAS 未處置檔案 =====

async function batchProcessNasFiles() {
  console.log(`\n${'═'.repeat(50)}`);
  console.log(`🧾 [批次] 開始處理 NAS 未處置檔案`);
  console.log(`   時間: ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`);
  console.log(`═`.repeat(50));

  try {
    const pendingFiles = nas.listPendingAcrossMonths();
    console.log(`📂 發現 ${pendingFiles.length} 個未處置檔案`);

    let processed = 0, skipped = 0, errors = 0;

    for (const file of pendingFiles) {
      try {
        const monthDate = new Date();
        if (nas.isDuplicate(file.path, monthDate)) {
          console.log(`⏭️  跳過重複檔案: ${file.name}`);
          skipped++;
          continue;
        }
        await processSingleFile(file.path);
        processed++;
        console.log(`✅ 已處理: ${file.name}`);
      } catch (e) {
        console.error(`❌ 處理失敗 ${file.name}:`, e.message);
        errors++;
      }
    }

    console.log(`\n📊 批次處理完成：成功 ${processed}, 跳過 ${skipped}, 失敗 ${errors}`);
    console.log(`═`.repeat(50));
  } catch (e) {
    console.error('[批次處理] 執行失敗:', e.message);
  }
}

// 處理單一檔案
async function processSingleFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();

  const { recognize, recognizeMultiPage } = require('./invoice_recognizer');
  const { convertPdfToImages } = require('./pdf_converter');

  let recognition;
  let previewImages = [];
  if (ext === '.pdf') {
    console.log(`   📄 PDF 轉圖中...`);
    const images = await convertPdfToImages(buffer);
    if (images.length === 0) throw new Error('PDF 轉圖失敗');
    previewImages = images;
    recognition = await recognizeMultiPage(images);
  } else {
    previewImages = [buffer];
    recognition = await recognize(buffer);
  }

  // 處理辨識結果（一張圖可能有多張帳單，但只建立一個 batch）
  let vendorName, rawColumns, rawRows, rawFooter, rawInvoices, totalAmount;

  if (recognition.mode === 'multiple' && Array.isArray(recognition.invoices)) {
    console.log(`   📑 一張圖片包含 ${recognition.invoices.length} 張帳單`);
    // 多帳單：取第一張的廠商名和欄位結構，存完整陣列供前端分段顯示
    rawInvoices = recognition.invoices;
    vendorName = recognition.invoices[0]?.vendor_name || '未知';
    rawColumns = recognition.invoices[0]?.columns || [];
    rawRows = recognition.invoices.flatMap(inv => inv.rows || []);
    rawFooter = recognition.invoices.map(inv => inv.footer || null);
    totalAmount = recognition.invoices.reduce((s, inv) => s + (inv.vendor_total || 0), 0);
  } else {
    vendorName = recognition.vendor_name || '未知';
    rawColumns = recognition.columns || [];
    rawRows = recognition.rows || [];
    rawFooter = recognition.footer || null;
    rawInvoices = null;
    totalAmount = recognition.vendor_total || 0;
  }

  // 嘗試從路徑擷取帳期
  let extractedPeriod = recognition.invoice_date || '';
  const pathMatch = filePath.match(/(\d{2,3})\.(\d{1,2})月/);
  if (pathMatch) {
    const rocYear = parseInt(pathMatch[1], 10);
    const month = parseInt(pathMatch[2], 10);
    extractedPeriod = `${rocYear + 1911}-${month.toString().padStart(2, '0')}`;
  }

  // 檢查是否有已存映射規則
  const mappingRule = findMapping(vendorName);
  let mappingStatus = 'unmapped';
  let items = [];
  let columnMapping = null;

  if (mappingRule && mappingRule.mapping) {
    items = applyMapping(rawColumns, rawRows, mappingRule);
    mappingStatus = 'mapped';
    columnMapping = mappingRule.mapping;
    console.log(`   🔄 自動套用映射規則：${rawColumns.length} 欄 → ${items.length} 筆品項`);
  } else {
    console.log(`   📋 無已存映射規則，標記為待映射`);
  }

  // 存入審閱區（一個 batch）
  const batch = store.saveBatch({
    vendor_name: vendorName,
    buyer_title: recognition.buyer_title || recognition.invoices?.[0]?.buyer_title || null,
    invoice_date: recognition.invoice_date || recognition.invoices?.[0]?.invoice_date || null,
    invoice_period: extractedPeriod,
    raw_columns: rawColumns,
    raw_rows: rawRows,
    raw_footer: rawFooter,
    raw_invoices: rawInvoices, // 多帳單時有值，單帳單時為 null
    mapping_status: mappingStatus,
    column_mapping: columnMapping,
    items: items,
    vendor_total: totalAmount,
    summary: { total: totalAmount },
    confidence: recognition.confidence || recognition.invoices?.[0]?.confidence || 'medium',
    notes: recognition.notes || null,
    originalFile: path.basename(filePath),
    originalFilePath: filePath,
  });
  console.log(`   💾 已存入審閱區: ${batch.batchId} [${mappingStatus}]`);

  // 儲存預覽圖片
  const imagesDir = path.join(__dirname, 'data', 'images', batch.batchId);
  if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
  for (let i = 0; i < previewImages.length; i++) {
    fs.writeFileSync(path.join(imagesDir, `page_${i + 1}.png`), previewImages[i]);
  }
  console.log(`   🖼️ 已儲存 ${previewImages.length} 張預覽圖`);

  // 搬移檔案到已處置
  try {
    nas.moveToProcessed(filePath);
  } catch (e) {
    console.error(`   ⚠️ 搬移失敗:`, e.message);
  }
}

// ===== (B) & (C) 通知 =====

async function notifyWorkdayReview() {
  if (!isWorkday()) return;
  await sendReviewNotification();
}

async function notifyMonthlyPeriod() {
  await sendReviewNotification('帳單審閱期已開始，請優先處理尚未確認的帳單。');
}

async function sendReviewNotification(prefix = '') {
  try {
    const reviewerId = config.line?.adminUserId || process.env.REVIEWER_LINE_USER_ID;
    if (!reviewerId) return;

    const pending = store.listPending();
    if (pending.length === 0) return;

    const vendorStats = {};
    let unmappedCount = 0;

    for (const batch of pending) {
      const vendor = batch.vendor_name || '未知';
      if (!vendorStats[vendor]) vendorStats[vendor] = { count: 0, items: 0 };
      vendorStats[vendor].count++;
      vendorStats[vendor].items += (batch.raw_rows?.length || batch.items?.length || 0);
      if (batch.mapping_status === 'unmapped') unmappedCount++;
    }

    const host = process.env.SERVER_HOST || 'localhost';
    const port = config.system?.port || 3456;
    const reviewUrl = `http://${host}:${port}/review`;

    let msg = '📋 帳單審閱通知\n\n';
    if (prefix) msg += prefix + '\n\n';
    msg += `待審總數：${pending.length} 筆\n`;
    if (unmappedCount > 0) msg += `⚠️ 待映射：${unmappedCount} 筆\n`;
    msg += '\n📌 廠商分布：\n';
    for (const [vendor, stat] of Object.entries(vendorStats)) {
      msg += `• ${vendor}：${stat.count}筆/${stat.items}品\n`;
    }
    msg += `\n👉 審閱連結：${reviewUrl}`;

    await responder.push(reviewerId, msg);
  } catch (e) {
    console.error('[通知] 發送失敗:', e.message);
  }
}

// ===== 排程啟動 =====

function start() {
  console.log('\n⏰ 帳單排程管理器啟動');
  cron.schedule('0 18 * * *', batchProcessNasFiles, { timezone: 'Asia/Taipei' });
  cron.schedule('30 8 * * 1-5', notifyWorkdayReview, { timezone: 'Asia/Taipei' });
  cron.schedule('0 8 10 * *', notifyMonthlyPeriod, { timezone: 'Asia/Taipei' });
}

async function manualBatchProcess() {
  console.log('🧪 手動觸發批次處理');
  return batchProcessNasFiles();
}

module.exports = {
  start,
  isWorkday,
  manualBatchProcess,
  manualNotify: sendReviewNotification,
  sendReviewNotification,
};
