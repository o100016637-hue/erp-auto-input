/**
 * 審核通知模組 (Notifier)
 * 組裝 LINE 結構化審核摘要訊息
 */
const config = require('./config');
const responder = require('./responder');
const store = require('./review_store');

/**
 * 發送審核通知給負責人
 */
async function notifyReviewer(recognition, validation, writeResult) {
  const reviewerId = config.line?.adminUserId || process.env.REVIEWER_LINE_USER_ID;

  if (!reviewerId || reviewerId.startsWith('請在此')) {
    console.warn('⚠️ 審核人LINE ID未設定，跳過通知');
    return;
  }

  const jdyLink = `https://www.jiandaoyun.com/app/${config.jdy?.appId}/entry/${config.jdy?.entryIdInvoice}/data/${writeResult.invoiceId}`;
  const msg = validation.passed
    ? buildNormalNotification(recognition, validation, writeResult, jdyLink)
    : buildWarningNotification(recognition, validation, writeResult, jdyLink);

  await responder.push(reviewerId, msg);
  console.log(`📲 審核通知已發送給 ${reviewerId}`);
}

/**
 * 發送批次審閱摘要通知
 */
async function notifyBatchSummary() {
  const reviewerId = config.line?.adminUserId || process.env.REVIEWER_LINE_USER_ID;
  if (!reviewerId) return;

  try {
    const pending = store.listPending();
    if (pending.length === 0) return;

    // 廠商分組統計
    const vendorStats = {};
    let totalItems = 0, needFixCount = 0;

    for (const batch of pending) {
      const vendor = batch.vendor_name || '未知';
      if (!vendorStats[vendor]) {
        vendorStats[vendor] = { count: 0, items: 0, needFix: 0 };
      }
      vendorStats[vendor].count++;
      const batchItems = batch.items || [];
      vendorStats[vendor].items += batchItems.length;
      totalItems += batchItems.length;
      
      const needFix = batchItems.filter(i => !i.project || i.project === '無法判斷').length;
      vendorStats[vendor].needFix += needFix;
      needFixCount += needFix;
    }

    const host = process.env.SERVER_HOST || 'localhost';
    const port = config.system?.port || 3000;
    const reviewUrl = `http://${host}:${port}/review`;

    let msg = buildStructuredNotification(pending.length, totalItems, needFixCount, vendorStats, reviewUrl);
    await responder.push(reviewerId, msg);
    console.log(`📲 批次摘要通知已發送：${pending.length}筆待審`);
  } catch (e) {
    console.error('[notifyBatchSummary] 失敗:', e.message);
  }
}

/**
 * 建構結構化通知訊息
 */
function buildStructuredNotification(totalBatches, totalItems, needFixCount, vendorStats, reviewUrl) {
  const lines = [
    '📋 帳單審閱摘要\n',
    '━━━━━━━━━━━━━━',
    `待審帳單：${totalBatches} 筆`,
    `品項總數：${totalItems} 項`,
    `⚠️需修正專案：${needFixCount} 項`,
    '',
    '📌 廠商分布：',
  ];

  for (const [vendor, stat] of Object.entries(vendorStats)) {
    const fixTag = stat.needFix > 0 ? ` 🔴需修正${stat.needFix}` : '';
    lines.push(`├ ${vendor}：${stat.count}筆/${stat.items}品${fixTag}`);
  }

  lines.push('', '━━━━━━━━━━━━━━');
  lines.push(`👉 審閱連結：${reviewUrl}`);

  return lines.join('\n');
}

/**
 * 正常審核通知
 */
function buildNormalNotification(recognition, validation, writeResult, jdyLink) {
  const itemCount = recognition.items?.length || 0;
  const warnings = validation.warnings?.length > 0 ? `\n⚠️ 有 ${validation.warnings.length} 項提醒` : '';

  return [
    '✅ 新帳單已確認\n',
    '━━━━━━━━━━━━━━',
    `📌 廠商：${recognition.vendor_name}`,
    `📅 帳單日期：${recognition.invoice_date || '未標示'}`,
    `📦 品項數：${itemCount} 項`,
    `💰 系統總額：$${validation.systemTotal.toLocaleString()}`,
    `💰 廠商總額：$${validation.vendorTotal.toLocaleString()}`,
    `✅ 驗算：金額一致`,
    `🏢 供應商：${writeResult.vendorMatched ? '已匹配' : '新供應商'}`,
    `${warnings}`,
    '',
    '👉 簡道雲：' + jdyLink,
  ].join('\n');
}

/**
 * 異常審核通知
 */
function buildWarningNotification(recognition, validation, writeResult, jdyLink) {
  const itemCount = recognition.items?.length || 0;

  return [
    '⚠️ 帳單金額異常\n',
    '━━━━━━━━━━━━━━',
    `📌 廠商：${recognition.vendor_name}`,
    `📅 帳單日期：${recognition.invoice_date || '未標示'}`,
    `📦 品項數：${itemCount} 項`,
    `💰 系統計算：$${validation.systemTotal.toLocaleString()}`,
    `💰 廠商帳單：$${validation.vendorTotal.toLocaleString()}`,
    `❗ 差額：$${validation.diff.toLocaleString()}（${(validation.diffPercent * 100).toFixed(1)}%）`,
    '',
    '可能原因：',
    '1. AI漏讀品項',
    '2. 帳單含/未含稅',
    '3. 廠商計算有誤',
    '',
    '👉 請至簡道雲覆核：' + jdyLink,
  ].join('\n');
}

module.exports = { notifyReviewer, notifyBatchSummary };
