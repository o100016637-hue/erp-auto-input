/**
 * Claude 帳單辨識引擎 (Invoice Recognizer)
 * 兩階段流程：
 *   第一階段：辨識廠商名稱與帳單類型
 *   第二階段：忠實抄錄帳單表格內容（columns + rows 格式）
 *
 * 設計原則：AI 只負責「看圖→抄錄文字」，不做任何解讀或映射。
 * 欄位映射由使用者在審閱器 UI 中設定。
 */
const Anthropic = require('@anthropic-ai/sdk');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const config = require('./config');

const anthropic = new Anthropic({ apiKey: config.anthropic.apiKey });

/**
 * 圖片前處理：自動旋轉 + 對比增強 + 尺寸控制
 * 純 CPU 操作，不呼叫 AI
 */
async function preprocessImage(imageBuffer) {
  try {
    console.log('🔄 使用 Sharp 進行圖片前處理...');
    const MAX_DIMENSION = 2048;
    const processed = await sharp(imageBuffer)
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .normalize()
      .clahe({ width: 200, height: 200, maxSlope: 3 })
      .jpeg({ quality: 85 })
      .toBuffer();
    console.log(`   ✅ 前處理完成：${(processed.length / 1024).toFixed(0)} KB`);
    return processed;
  } catch (err) {
    console.warn('⚠️ 前處理失敗，使用原始圖片:', err.message);
    return imageBuffer;
  }
}

/** 偵測圖片 MIME 類型 */
function detectMimeType(buffer) {
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png';
  if (buffer[0] === 0xFF && buffer[1] === 0xD8) return 'image/jpeg';
  return 'image/png';
}

/** 取得已知廠商清單（用於 Phase 1 比對） */
function getVendorListText() {
  try {
    const rulesPath = path.join(__dirname, 'data', 'rules.json');
    if (fs.existsSync(rulesPath)) {
      const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
      const names = (rules.vendor_mapping || []).map(v => v.name).filter(Boolean);
      if (names.length > 0) return names.join('、');
    }
  } catch (e) {
    console.warn('[recognizer] 讀取供應商清單失敗:', e.message);
  }
  return '';
}

// ===== 第一階段：辨識廠商 =====

async function recognizePhase1(imageBuffer) {
  const base64Image = imageBuffer.toString('base64');
  const mimeType = detectMimeType(imageBuffer);
  const vendorListText = getVendorListText();

  console.log(`🧠 階段一：辨識廠商... (模型: ${config.anthropic.model})`);

  const prompt = `你是一位帳單分類員。觀察這張圖片，判斷這是哪一家的帳單。
【已知廠商清單】：${vendorListText}

1. 找到「供應商/賣方」名稱。若與清單中某名稱前3-4字相似，直接使用清單中的完整名稱。
2. 找「買方/公司抬頭」（含鴻允或鴻森字樣）。
3. 判斷帳單類型。

只回覆 JSON，不要任何其他文字：
{
  "vendor_name": "廠商名稱",
  "document_type": "類型",
  "buyer_title": "抬頭字樣或null"
}`;

  const response = await anthropic.messages.create({
    model: config.anthropic.model,
    max_tokens: 1024,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64Image } }
      ]
    }]
  });

  return parseJsonSafe(response.content[0]?.text);
}

// ===== 第二階段：忠實抄錄表格 =====

async function recognizePhase2(imageBuffer, phase1Data) {
  const base64Image = imageBuffer.toString('base64');
  const mimeType = detectMimeType(imageBuffer);
  const { vendor_name, document_type, buyer_title } = phase1Data;

  console.log(`🧠 階段二：忠實抄錄 [${vendor_name || '未知'}] 的表格...`);

  const prompt = `你是一位忠實的文字抄錄員。你的工作是把這張帳單圖片上的所有表格內容原封不動地抄下來。

【絕對禁止事項】
1. 禁止做任何單位換算
2. 禁止翻譯、猜測或替換任何文字
3. 禁止自行計算數值，直接從帳單讀取
4. 如果某個字看不清楚，用「?」代替

【你需要做的事】
1. 判斷：這張圖片裡是否包含多張帳單（多個獨立的表頭+表格區域）？
   - 若只有一張帳單，按 "single" 模式輸出
   - 若有多張帳單（例如上下排列），按 "multiple" 模式輸出，每張帳單獨立一個物件
2. 對每張帳單：
   a. 讀取表格的所有欄位標題（columns），從左到右
   b. 逐行讀取每筆資料（rows），嚴格按 columns 順序
   c. 讀取表格下方的彙總區（通常在表格底部框線內或蓋章旁邊），包含：
      - 帳款月份、合計金額、稅額、總計金額
      - 交易條件、收款方式、備註
      把這些欄位逐一填入 footer 物件中
   d. 讀取帳單日期（貨單日期）
   e. 讀取客戶名稱、送貨地址等表頭資訊

【帳單資訊】
廠商：${vendor_name || '未知'}
類型：${document_type || '未知'}

只回覆 JSON，不要有 markdown 包裹或任何其他文字。

若只有一張帳單：
{
  "mode": "single",
  "vendor_name": "${vendor_name || '未知'}",
  "buyer_title": "${buyer_title || null}",
  "invoice_date": "貨單日期 YYYY-MM-DD 或 null",
  "customer_name": "客戶名稱或 null",
  "delivery_address": "送貨地址或 null",
  "columns": ["欄位1", "欄位2", "..."],
  "rows": [
    ["值1", "值2", "..."]
  ],
  "footer": {
    "帳款月份": "原文",
    "合計金額": 數字,
    "稅額": 數字或null,
    "總計金額": 數字,
    "交易條件": "原文或null",
    "收款方式": "原文或null",
    "備註": "原文或null"
  },
  "vendor_total": 總計金額數字,
  "confidence": "high/medium/low",
  "notes": "其他備註"
}

若有多張帳單：
{
  "mode": "multiple",
  "invoices": [
    {
      "vendor_name": "廠商",
      "buyer_title": "抬頭或null",
      "invoice_date": "YYYY-MM-DD或null",
      "customer_name": "客戶名稱或null",
      "delivery_address": "送貨地址或null",
      "columns": ["欄位1", "欄位2"],
      "rows": [["值1", "值2"]],
      "footer": {
        "帳款月份": "原文",
        "合計金額": 數字,
        "稅額": 數字或null,
        "總計金額": 數字
      },
      "vendor_total": 總計數字,
      "confidence": "high/medium/low",
      "notes": "備註"
    }
  ]
}`;

  const response = await anthropic.messages.create({
    model: config.anthropic.model,
    max_tokens: config.anthropic.maxTokens,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64Image } }
      ]
    }]
  });

  return parseJsonSafe(response.content[0]?.text);
}

// ===== 主要辨識函式 =====

/** 辨識單張圖片帳單（可能回傳多張） */
async function recognize(imageBuffer) {
  const processedBuffer = await preprocessImage(imageBuffer);

  try {
    const p1 = await recognizePhase1(processedBuffer);
    if (!p1.vendor_name || p1.vendor_name === '無法判斷') {
      console.warn('⚠️ 第一階段找不到廠商名稱');
    }

    const p2 = await recognizePhase2(processedBuffer, p1);

    // 處理多帳單模式
    if (p2.mode === 'multiple' && Array.isArray(p2.invoices)) {
      console.log(`📑 AI 偵測到 ${p2.invoices.length} 張帳單在同一張圖片中`);
      // 驗證每張帳單
      p2.invoices.forEach((inv, i) => {
        if (!inv.columns || !Array.isArray(inv.columns)) {
          console.warn(`  ⚠️ 第 ${i+1} 張帳單缺少 columns`);
          inv.columns = [];
        }
        if (!inv.rows || !Array.isArray(inv.rows)) {
          inv.rows = [];
        }
        console.log(`  📄 帳單 ${i+1}: ${inv.vendor_name}, ${inv.columns.length} 欄 × ${inv.rows.length} 行, $${inv.vendor_total}`);
      });
      return p2; // 回傳整個物件，讓 scheduler 拆分
    }

    // 單帳單模式
    if (!p2.columns || !Array.isArray(p2.columns)) {
      throw new Error('AI 未回傳 columns 欄位');
    }
    if (!p2.rows || !Array.isArray(p2.rows)) {
      throw new Error('AI 未回傳 rows 欄位');
    }

    console.log(`✅ 抄錄完成：${p2.vendor_name}，${p2.columns.length} 欄 × ${p2.rows.length} 行，` +
      `合計 $${p2.vendor_total}，信心度: ${p2.confidence}`);
    return p2;
  } catch (err) {
    if (isRetryableError(err)) {
      console.warn(`⚠️ 暫時性錯誤，重試中... (${err.message})`);
      return retryOnce(imageBuffer);
    }
    throw err;
  }
}

/** 辨識多張圖片（多頁 PDF） */
async function recognizeMultiPage(imageBuffers) {
  if (imageBuffers.length === 1) {
    return recognize(imageBuffers[0]);
  }

  console.log(`📄 多頁帳單：共 ${imageBuffers.length} 頁`);
  const results = [];
  const failedPages = [];

  for (let i = 0; i < imageBuffers.length; i++) {
    console.log(`  📄 抄錄第 ${i + 1}/${imageBuffers.length} 頁...`);
    try {
      const r = await recognize(imageBuffers[i]);
      results.push(r);
    } catch (err) {
      console.warn(`  ⚠️ 第 ${i + 1} 頁失敗，跳過 (${err.message})`);
      failedPages.push(i + 1);
    }
  }

  if (results.length === 0) {
    throw new Error(`所有 ${imageBuffers.length} 頁均辨識失敗`);
  }

  // 多頁合併：使用第一頁的 columns，合併所有 rows
  const validVendor = results.find(r => r.vendor_name && r.vendor_name !== '無法判斷');
  const failedNote = failedPages.length > 0 ? `第 ${failedPages.join(', ')} 頁辨識失敗已跳過` : null;

  const merged = {
    vendor_name: validVendor?.vendor_name || results[0].vendor_name,
    buyer_title: results.find(r => r.buyer_title)?.buyer_title || null,
    invoice_date: results[0].invoice_date,
    columns: results[0].columns,
    rows: results.flatMap(r => r.rows || []),
    vendor_total: results[results.length - 1].vendor_total,
    confidence: getMergedConfidence(results),
    notes: [failedNote, ...results.map((r, i) => r.notes ? `第${i + 1}頁: ${r.notes}` : null)]
      .filter(Boolean).join('; ') || null,
  };

  console.log(`✅ 多頁合併：${merged.columns.length} 欄 × ${merged.rows.length} 行`);
  return merged;
}

// ===== 輔助函式 =====

function parseJsonSafe(content) {
  let cleaned = content
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try { return JSON.parse(cleaned); } catch (e1) {
    console.warn(`⚠️ JSON 解析失敗，嘗試修復... (${e1.message})`);
  }

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    let extracted = jsonMatch[0].replace(/,\s*([\]}])/g, '$1').replace(/'/g, '"');
    try { return JSON.parse(extracted); } catch (e3) {
      console.error(`❌ JSON 修復後仍無法解析：${e3.message}`);
    }
  }

  throw new Error(`無法解析回覆。長度: ${content.length} 字`);
}

function isRetryableError(err) {
  const status = err.status || err.response?.status;
  return [429, 500, 502, 503, 529].includes(status);
}

async function retryOnce(imageBuffer) {
  await new Promise(r => setTimeout(r, 2000));
  console.log('🔄 重試...');
  return recognize(imageBuffer);
}

function getMergedConfidence(results) {
  const levels = { high: 3, medium: 2, low: 1 };
  const minLevel = Math.min(...results.map(r => levels[r.confidence] || 1));
  return Object.entries(levels).find(([, v]) => v === minLevel)?.[0] || 'low';
}

module.exports = { recognize, recognizeMultiPage };
