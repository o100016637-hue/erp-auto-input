/**
 * 簡道雲帳單寫入模組 (JDY Writer)
 * 將 AI 辨識結果寫入簡道雲「采购对账单」主表 + 「采购对账单明细」子表
 * 包含：供應商匹配、主表建立、明細逐筆寫入、第三道驗算回讀
 */
const fs = require('fs');
const config = require('./config');
const { getAllData, createData, getDataById, uploadAttachment } = require('./jdy_client');

// ===== 簡道雲欄位 ID 常數（Phase 0 掃描結果）=====
const FIELD = {
  // 采购对账单（主表）
  invoice: {
    month: '_widget_1756181266216',       // 所属月份 (datetime)
    operator: '_widget_1756181266217',    // 经办人 (成员)
    vendorLookup: '_widget_1756181266218', // 选择供应商 (lookup)
    vendorCode: '_widget_1756181266219',   // 供应商编码 (text)
    vendorName: '_widget_1756181266220',   // 供应商名称 (text)
    company: '_widget_1756193202859',      // 公司抬头 (combo)
    note: '_widget_1756181266221',         // 对账单说明 (text)
    attachment: '_widget_1756181266222',   // 附件 (upload)
    isOld: '_widget_1765271856711',        // 是否为旧帐 (radiogroup)
    totalUntaxed: '_widget_1756193202832', // 账款金额（未税）(aggregation, 唯讀)
    taxAmount: '_widget_1764825769016',    // 账款税金（5%）(number)
    taxRatio: '_widget_1759055070924',     // 税金比例 (number)
    paymentMethod: '_widget_1759045369746',// 付款方式 (combo)
    invoiceSubform: '_widget_1757673465200', // 供应商发票信息 (subform)
    invoiceTitle: '_widget_1757673465202',   // 发票抬头 (text)
    invoiceTaxId: '_widget_1757673465203',   // 发票统编 (text)
    invoiceRemark: '_widget_1757673465204',  // 发票备注 (text)
  },
  // 采购对账单明细
  detail: {
    invoiceLookup: '_widget_1756192473512', // 采购对账单 (lookup)
    vendorName: '_widget_1756199985460',    // 供应商名称 (text)
    projectLookup: '_widget_1756192687488', // 关联工程 (lookup)
    projectCode: '_widget_1756192687489',   // 工程编号 (text, 聯動欄位需手動填)
    projectName: '_widget_1756192687490',   // 工程名称 (text, 聯動欄位需手動填)
    date: '_widget_1756192687491',          // 日期 (datetime)
    itemName: '_widget_1756192687492',      // 商品名称 (text)
    quantity: '_widget_1756192687493',      // 数量 (number)
    unit: '_widget_1756192687495',          // 单位 (text)
    unitPrice: '_widget_1756192687494',     // 单价 (number)
    total: '_widget_1756192687496',         // 总价 (number)
    remark: '_widget_1761904736670',        // 备注 (text)
  },
  // 供应商信息
  vendor: {
    name: '_widget_1756180590552',          // 供应商名称 (text)
    code: '_widget_1756180590551',          // 供应商编码 (sn)
  },
};

/**
 * 將辨識結果寫入簡道雲
 * @param {object} recognition - GPT-4o 辨識結果
 * @param {object} validation - 驗算報告
 * @returns {Promise<object>} 寫入結果 { invoiceId, detailIds, thirdCheckPassed }
 */
async function writeInvoice(recognition, validation) {
  const result = {
    invoiceId: null,
    detailIds: [],
    thirdCheckPassed: null,
    vendorMatched: false,
  };

  // Step 1：匹配供應商
  const vendor = await matchVendor(recognition.vendor_name);
  if (vendor) {
    result.vendorMatched = true;
    console.log(`🏢 供應商匹配成功：${vendor.name} (${vendor.code})`);
  } else {
    console.warn(`⚠️ 供應商「${recognition.vendor_name}」未在簡道雲中找到，將直接填入名稱`);
  }

  // Step 2：建立主表「采购对账单」
  const OPERATOR_MAP = {
    "鄭丞穎": "jdy-1hv4jkoetz8c",
    "沈詩函": "R-NY7xpVfh",
    "許淑芳": "R-NY7xpVfh"
  };
  const operatorName = recognition.operator || "沈詩函";
  const operatorUsername = OPERATOR_MAP[operatorName] || "R-NY7xpVfh";

  // 漸進式測試模式：加入經辦人、所屬月份、公司抬頭、稅額
  const invoiceData = {
    [FIELD.invoice.month]: { value: new Date(recognition.invoice_period + "-01").toISOString() },
    [FIELD.invoice.operator]: { value: operatorUsername }, // 單選成員不可為陣列，必須是單純的字串
    [FIELD.invoice.company]: { value: recognition.buyer_title || config.defaults.companyName },
    [FIELD.invoice.taxAmount]: { value: Number(recognition.manualTax) || 0 }, // 帳單稅金
    [FIELD.invoice.taxRatio]: { value: 0.05 }, // 稅金比例 (5%)
    [FIELD.invoice.paymentMethod]: { value: recognition.payment_method || '' }, // 付款方式
    [FIELD.invoice.note]: { value: 'ai輸入測試' }, // 測試標記，避免與正式資料混淆
  };

  // 附件上傳處理：直接上傳帳單原始檔案（PDF、Excel、Word、圖片等）
  let attachmentPath = null;
  const sysPath = require('path');
  if (recognition.originalFilePath) {
    if (fs.existsSync(recognition.originalFilePath)) {
      attachmentPath = recognition.originalFilePath;
    } else {
      // Fallback：檔案可能已從「未處置」搬到「已處置」
      const dir = sysPath.dirname(recognition.originalFilePath);
      const filename = sysPath.basename(recognition.originalFilePath);
      const processedDir = sysPath.join(sysPath.dirname(dir), '已處置');
      const fallbackPath = sysPath.join(processedDir, filename);
      if (fs.existsSync(fallbackPath)) {
        attachmentPath = fallbackPath;
        console.log(`📎 原路徑已搬移，從已處置找到: ${filename}`);
      }
    }
  }

  const transactionId = `txn_${recognition.batchId}`;

  if (attachmentPath) {
    console.log(`📎 上傳原始附件: ${require('path').basename(attachmentPath)}`);
    const attachToken = await uploadAttachment(config.jdy.entryIdInvoice, attachmentPath, transactionId);
    if (attachToken) {
      invoiceData[FIELD.invoice.attachment] = { value: [attachToken] };
    }
  } else {
    console.warn('⚠️ 找不到原始帳單檔案，跳過附件上傳');
  }

  if (vendor) {
    // 【問題真相】：簡道雲透過 Server API 送單時，底層架構「不支援觸發前端資料聯動」
    // 所以我們必須身兼聯動的角色，手動把名稱和編碼一併填入其餘兩個輔欄位中。
    invoiceData[FIELD.invoice.vendorLookup] = { value: vendor.id };
    invoiceData[FIELD.invoice.vendorCode] = { value: vendor.code || '' };
    invoiceData[FIELD.invoice.vendorName] = { value: vendor.name || '' };

    // 動態拉取該供應商的發票信息子表並強制送出
    try {
      const vData = await getDataById(config.jdy.entryIdVendor, vendor.id);
      if (vData) {
        const invArray = vData['_widget_1757673024853'] || [];
        if (invArray.length > 0) {
          invoiceData[FIELD.invoice.invoiceSubform] = {
            value: invArray.map(inv => ({
              [FIELD.invoice.invoiceTitle]: { value: inv['_widget_1757673024855'] || '' },
              [FIELD.invoice.invoiceTaxId]: { value: inv['_widget_1757673024856'] || '' },
              [FIELD.invoice.invoiceRemark]: { value: inv['_widget_1757673024857'] || '' }
            }))
          };
        }
      }
    } catch (e) {
      console.warn(`⚠️ 拉取供應商 ${vendor.id} 發票信息失敗:`, e.message);
    }
  }

  const invoiceRecord = await createData(config.jdy.entryIdInvoice, invoiceData, transactionId);
  result.invoiceId = invoiceRecord._id;
  console.log(`📋 主表建立成功：${result.invoiceId}`);

  // Step 3：逐筆建立明細
  const items = recognition.items || [];
  const path = require('path');
  const rulesPath = path.join(__dirname, 'data', 'rules.json');
  const rulesConfig = fs.existsSync(rulesPath) ? JSON.parse(fs.readFileSync(rulesPath, 'utf8')) : {};
  const pRules = rulesConfig.project_mapping || [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      // 模糊比對專案名稱（item.project 如 "LTS-奕隆(大安段)-11311" 包含 p.name 如 "奕隆(大安段)"）
      const projectMatch = pRules.find(p => item.project && (item.project === p.name || item.project.includes(p.name) || (p.jdyTitle && item.project === p.jdyTitle)));
      const projectJdyId = projectMatch ? projectMatch.jdyId : "";
      const itemDate = item.date ? item.date.replace(/\//g, "-") + "T00:00:00.000Z" : new Date(recognition.invoice_period + "-01").toISOString();

      // 小計一律用 quantity × unit_price 計算（用戶可能在審閱器修正過數值）
      const itemSubtotal = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);

      const detailData = {
        [FIELD.detail.invoiceLookup]: { value: result.invoiceId },
        [FIELD.detail.vendorName]: { value: vendor ? vendor.name : recognition.vendor_name },
        // 專案：lookup + 手動補工程編號/名稱（Server API 不觸發聯動）
        [FIELD.detail.projectLookup]: { value: projectJdyId },
        [FIELD.detail.projectCode]: { value: projectMatch ? projectMatch.jdyCode || '' : '' },
        [FIELD.detail.projectName]: { value: projectMatch ? projectMatch.jdyTitle || '' : '' },
        [FIELD.detail.date]: { value: itemDate },
        [FIELD.detail.itemName]: { value: item.name || `品項 ${i + 1}` },
        [FIELD.detail.quantity]: { value: item.quantity || 0 },
        [FIELD.detail.unit]: { value: item.unit || '式' },
        [FIELD.detail.unitPrice]: { value: item.unit_price || 0 },
        [FIELD.detail.total]: { value: itemSubtotal },
        [FIELD.detail.remark]: { value: item.remark || '' },
      };

      const detailRecord = await createData(config.jdy.entryIdInvoiceDetail, detailData);
      result.detailIds.push(detailRecord._id);
    } catch (err) {
      console.error(`❌ 明細 #${i + 1}「${item.name}」寫入失敗：${err.message}`);
    }
  }
  console.log(`📝 明細寫入完成：${result.detailIds.length}/${items.length} 筆`);

  // Step 4：第三道驗算
  try {
    result.thirdCheckPassed = await thirdCheck(
      result.invoiceId,
      validation.systemTotal
    );
  } catch (err) {
    console.warn(`⚠️ 第三道驗算跳過：${err.message}`);
    result.thirdCheckPassed = null;
  }

  return result;
}

/**
 * 匹配供應商 — 從簡道雲「供应商信息」表中查找
 * @param {string} vendorName - GPT 辨識出的廠商名稱
 * @returns {Promise<{name: string, code: string, id: string} | null>}
 */
async function matchVendor(vendorName) {
  if (!vendorName) return null;

  try {
    const path = require('path');
    const rulesPath = path.join(__dirname, 'data', 'rules.json');
    if (!fs.existsSync(rulesPath)) return null;
    const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
    const vendors = rules.vendor_mapping || [];

    // 精確匹配
    let match = vendors.find(v => v.name === vendorName);

    const clean = (s) => s.replace(/[\s()（）\-—·．.]/g, '');
    const cleanInput = clean(vendorName);

    // 模糊匹配（移除空白、括號等符號後完全比對）
    if (!match) {
      match = vendors.find(v => v.name && clean(v.name) === cleanInput);
    }

    // 包含匹配（一方包含另一方）
    if (!match) {
      match = vendors.find(v => v.name && (clean(v.name).includes(cleanInput) || cleanInput.includes(clean(v.name))));
    }

    // 高級智慧模糊比對（Dice Coefficient + 移除企業後綴）
    if (!match) {
      const dropSuffix = (s) => s.replace(/(股份有限公司|有限公司|實業有限公司|實業|企業社|企業行|工程行|工業股份有限公司|企業|工業|工廠|廠|公司)/g, '');
      const baseInput = clean(dropSuffix(vendorName));

      const getBigrams = (str) => {
        let bigrams = new Set();
        for (let i = 0; i < str.length - 1; i++) bigrams.add(str.substring(i, i + 2));
        return bigrams;
      };

      const diceScore = (str1, str2) => {
        if (str1.length < 2 || str2.length < 2) return str1 === str2 ? 1 : 0;
        let b1 = getBigrams(str1);
        let b2 = getBigrams(str2);
        let intersection = new Set([...b1].filter(x => b2.has(x)));
        let score = (2 * intersection.size) / (b1.size + b2.size);
        // 台灣公司特色：若前三個字完全一致，極高機率是同一家公司（給予基本盤分數 0.5 防止被長字串稀釋）
        if (str1.length >= 3 && str2.length >= 3 && str1.substring(0, 3) === str2.substring(0, 3)) {
          score = Math.max(score, 0.5);
        }
        return score;
      };

      let bestScore = 0;
      let bestMatch = null;

      for (const v of vendors) {
        if (!v.name) continue;
        const vBase = clean(dropSuffix(v.name));
        const score = diceScore(baseInput, vBase);
        // 當相似度超過 0.35 且是目前最高分，則列為最佳匹配
        if (score > bestScore && score >= 0.35) {
          bestScore = score;
          bestMatch = v;
        }
      }
      
      if (bestMatch) {
        console.log(`🧠 高級模糊匹配成功：[${vendorName}] --> [${bestMatch.name}] (相似度: ${bestScore.toFixed(2)})`);
        match = bestMatch;
      }
    }

    if (match) {
      return {
        name: match.name,
        code: match.code || '',
        id: match.jdyId,
      };
    }
    return null;
  } catch (err) {
    console.error(`⚠️ 供應商查詢失敗：${err.message}`);
    return null;
  }
}

/**
 * 第三道驗算：回讀簡道雲聚合欄位，確認寫入金額正確
 */
async function thirdCheck(invoiceId, expectedTotal) {
  // 等待 2 秒讓簡道雲計算聚合值
  await new Promise(r => setTimeout(r, 2000));

  const record = await getDataById(config.jdy.entryIdInvoice, invoiceId);
  const jdyTotal = record[FIELD.invoice.totalUntaxed];

  if (jdyTotal == null) {
    console.log(`⚠️ 第三道驗算：聚合欄位尚未計算（可能需要更長時間）`);
    return null;
  }

  const diff = Math.abs(jdyTotal - expectedTotal);
  if (diff <= 1) { // 允許 $1 誤差
    console.log(`✅ 第三道驗算通過：簡道雲 $${jdyTotal} ≈ 系統 $${expectedTotal}`);
    return true;
  } else {
    console.warn(`❌ 第三道驗算異常：簡道雲 $${jdyTotal} ≠ 系統 $${expectedTotal}（差 $${diff}）`);
    return false;
  }
}

/**
 * 組裝對賬單說明（備註用）
 */
function buildNote(recognition, validation) {
  const parts = ['🤖 AI 自動辨識入帳'];
  if (recognition.confidence) parts.push(`信心度: ${recognition.confidence}`);
  if (validation.warnings.length > 0) parts.push(`⚠️ ${validation.warnings.length} 項警告`);
  if (!validation.passed) parts.push('❌ 驗算未通過，需人工覆核');
  if (recognition.notes) parts.push(recognition.notes);
  return parts.join(' | ');
}

module.exports = { writeInvoice, matchVendor, FIELD };
