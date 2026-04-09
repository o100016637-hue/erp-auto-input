/**
 * 統一設定管理模組 (Config) — 帳單辨識系統獨立版
 * 僅包含帳單辨識、簡道雲寫入、審閱器所需設定
 */
require('dotenv').config({ override: true });

module.exports = {
  // ===== 簡道雲 API =====
  jdy: {
    apiKey: process.env.JDY_API_KEY,
    baseUrl: process.env.JDY_BASE_URL,
    appId: process.env.JDY_APP_ID,
    // 帳單系統
    entryIdInvoice: process.env.JDY_ENTRY_ID_INVOICE,
    entryIdInvoiceDetail: process.env.JDY_ENTRY_ID_INVOICE_DETAIL,
    entryIdVendor: process.env.JDY_ENTRY_ID_VENDOR,
  },

  // ===== Anthropic API =====
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY,
    model: 'claude-sonnet-4-20250514',
    maxTokens: 4096,
  },

  // ===== LINE Messaging API（帳單通知用）=====
  line: {
    channelSecret: process.env.LINE_CHANNEL_SECRET,
    channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
    channelId: process.env.LINE_CHANNEL_ID,
    adminUserId: process.env.ADMIN_LINE_USER_ID,
  },

  // ===== 帳單驗算閾值 =====
  validation: {
    maxDiffPercent: 0.01,
    maxDiffAmount: 50,
    maxRetries: 3,
    retryDelay: 2000,
  },

  // ===== 公司預設值 =====
  defaults: {
    companyName: '鴻森鋼鐵有限公司',
    isOldAccount: '否',
  },

  // ===== LINE 回覆文案模板 =====
  messages: {
    received: '✅ 已收到您的帳單，正在辨識中，請稍候約 30 秒...',

    unsupported: '📌 目前僅支援照片（JPG/PNG）和 PDF 檔案。\n\n'
      + '❌ 不支援：語音、影片、Excel、Word\n'
      + '💡 請直接拍照或將帳單轉為 PDF 後傳送，謝謝！',

    success: (data) =>
      `✅ 帳單辨識完成！\n\n`
      + `📌 廠商：${data.vendorName}\n`
      + `📦 品項數：${data.itemCount} 項\n`
      + `💰 總金額：$${data.total.toLocaleString()}\n`
      + `📋 已送交審核，感謝您！`,

    warning: (data) =>
      `⚠️ 帳單辨識完成，但金額有疑慮：\n\n`
      + `💰 系統計算總額：$${data.systemTotal.toLocaleString()}\n`
      + `💰 帳單總額：$${data.vendorTotal.toLocaleString()}\n`
      + `❗ 差額：$${data.diff.toLocaleString()}\n\n`
      + `已標記送交審核人員覆核`,

    error: '❌ 抱歉，這張帳單無法自動辨識。\n\n'
      + '可能原因：圖片模糊 / 格式不支援\n'
      + '📌 已通知管理員人工處理\n'
      + '💡 建議：請重新拍攝清晰照片後再傳一次',

    systemBusy: '⚠️ 系統暫時繁忙，請稍後再傳一次，謝謝！',
  },

  // ===== 系統設定 =====
  system: {
    port: parseInt(process.env.PORT || '3000'),
    timezone: process.env.TIMEZONE || 'Asia/Taipei',
  },

  // ===== NAS 設定 =====
  nas: {
    basePath: process.env.NAS_INVOICE_BASE_PATH,
  },

  // ===== 回饋學習設定 =====
  learning: {
    maxExamples: parseInt(process.env.LEARNING_MAX_EXAMPLES || '20'),
    ruleThreshold: parseInt(process.env.LEARNING_RULE_THRESHOLD || '3'),
    maxPromptTokens: parseInt(process.env.LEARNING_MAX_PROMPT_TOKENS || '500'),
  },
};
