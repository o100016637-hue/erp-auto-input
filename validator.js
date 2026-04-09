/**
 * 三道驗算引擎 (Validator) v2.0
 * 確保 AI 辨識結果的正確性，分三個階段驗算：
 *   第一道：品項內部驗算（subtotal vs quantity × unit_price）
 *   第二道：加總比對（系統合計 vs 廠商帳單總計）+ 含稅自動判斷
 *   第三道：簡道雲回寫確認（寫入後讀回比對）— 在 jdy_writer 中執行
 *
 * v2.0 改動：
 *   - 新增 5% 營業稅自動偵測（systemTotal × 1.05 ≈ vendorTotal → 放行）
 *   - 報告中新增 taxDetected / taxAmount 欄位
 */
const config = require('./config');

const TAX_RATE = 0.05; // 台灣營業稅 5%

/**
 * 執行前兩道驗算
 * @param {object} result - GPT-4o 辨識結果
 * @returns {object} 驗算報告
 */
function validate(result) {
  const report = {
    passed: true,          // 最終判定：是否通過
    warnings: [],          // 警告訊息（通過但有疑慮）
    errors: [],            // 錯誤訊息（未通過）
    systemTotal: 0,        // 系統計算總額（未稅）
    vendorTotal: result.vendor_total || 0,  // 廠商帳單總額
    diff: 0,               // 差額
    diffPercent: 0,        // 差異百分比
    itemIssues: [],        // 品項級別的問題清單
    taxDetected: false,    // 是否偵測到含稅
    taxAmount: 0,          // 偵測到的稅額
  };

  const items = result.items || [];

  // ===== 第一道：品項內部驗算 =====
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const { name, quantity, unit_price, subtotal } = item;

    // 跳過資料不完整的品項
    if (quantity == null || unit_price == null || subtotal == null) {
      report.warnings.push(
        `品項 #${i + 1}「${name || '未知'}」：數據不完整（qty=${quantity}, price=${unit_price}, sub=${subtotal}）`
      );
      report.systemTotal += subtotal || (quantity || 0) * (unit_price || 0);
      continue;
    }

    const expected = quantity * unit_price;
    const itemDiff = Math.abs(subtotal - expected);

    if (itemDiff > 1) {
      report.itemIssues.push({
        index: i + 1, name, quantity,
        unitPrice: unit_price, expected, actual: subtotal,
        diff: subtotal - expected,
      });
      report.warnings.push(
        `品項 #${i + 1}「${name}」：${quantity} × $${unit_price} = $${expected}，但帳單小計 $${subtotal}（差 $${subtotal - expected}）`
      );
    }

    // 優先信任帳單上的 subtotal
    report.systemTotal += subtotal;
  }

  // ===== 第二道：加總比對 + 含稅自動判斷 =====
  report.diff = report.systemTotal - report.vendorTotal;
  const absDiff = Math.abs(report.diff);

  if (report.vendorTotal === 0) {
    report.warnings.push('帳單上未標示總計金額，無法執行加總比對');
  } else {
    report.diffPercent = absDiff / report.vendorTotal;

    const maxPercent = config.validation.maxDiffPercent;
    const maxAmount = config.validation.maxDiffAmount;

    if (absDiff === 0) {
      // 完全一致 ✅
      console.log(`✅ 驗算通過：系統 $${report.systemTotal} = 帳單 $${report.vendorTotal}`);

    } else if (absDiff <= maxAmount && report.diffPercent <= maxPercent) {
      // 在容許範圍內 — 放行但標記
      report.warnings.push(
        `加總有微小差異：系統 $${report.systemTotal} vs 帳單 $${report.vendorTotal}（差 $${report.diff}），在容許範圍內`
      );
      console.log(`⚠️ 驗算放行（微差）：差額 $${report.diff}`);

    } else if (isTaxDifference(report.systemTotal, report.vendorTotal)) {
      // ★ 新增：差額剛好是 5% 營業稅 → 自動放行
      report.taxDetected = true;
      report.taxAmount = report.vendorTotal - report.systemTotal;
      report.passed = true; // 放行
      report.warnings.push(
        `含稅判斷：未稅 $${report.systemTotal.toLocaleString()} × 1.05 = $${Math.round(report.systemTotal * 1.05).toLocaleString()} ≈ 帳單 $${report.vendorTotal.toLocaleString()}（稅額 $${report.taxAmount.toLocaleString()}）→ ✅ 自動放行`
      );
      console.log(`💰 偵測到含稅帳單：未稅 $${report.systemTotal} + 稅 $${report.taxAmount} = $${report.vendorTotal}，自動放行`);

    } else {
      // 超出容許範圍 — 攔截，送人工覆核
      report.passed = false;
      report.errors.push(
        `金額不一致：系統計算 $${report.systemTotal} vs 廠商帳單 $${report.vendorTotal}，差額 $${report.diff}（${(report.diffPercent * 100).toFixed(2)}%），超出容許範圍（≤${maxPercent * 100}% 且 ≤±$${maxAmount}）`
      );
      console.log(`❌ 驗算未通過：差額 $${report.diff}（${(report.diffPercent * 100).toFixed(2)}%）`);
    }
  }

  // 品項問題標記
  if (report.itemIssues.length > 0 && report.passed) {
    report.warnings.push(
      `有 ${report.itemIssues.length} 個品項的小計與數量×單價不符（已優先採信帳單小計）`
    );
  }

  return report;
}

/**
 * 判斷差額是否為 5% 營業稅
 * 條件：systemTotal × 1.05 與 vendorTotal 的差距 ≤ $2（容許四捨五入誤差）
 * @param {number} systemTotal - 系統計算的未稅總額
 * @param {number} vendorTotal - 廠商帳單的含稅總額
 * @returns {boolean}
 */
function isTaxDifference(systemTotal, vendorTotal) {
  if (systemTotal <= 0 || vendorTotal <= 0) return false;
  // vendorTotal 應該 > systemTotal（含稅 > 未稅）
  if (vendorTotal <= systemTotal) return false;

  const expectedWithTax = systemTotal * (1 + TAX_RATE);
  const taxDiff = Math.abs(expectedWithTax - vendorTotal);

  // 允許 $2 的四捨五入誤差
  return taxDiff <= 2;
}

module.exports = { validate };

