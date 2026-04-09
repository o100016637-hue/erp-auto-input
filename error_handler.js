/**
 * 統一錯誤處理器 (Error Handler)
 * 分類錯誤、記錄 Log、觸發管理員通知、實作重試邏輯
 */
const config = require('./config');

// 錯誤類別定義
const ERROR_TYPE = {
  DOWNLOAD_FAILED: 'DOWNLOAD_FAILED',     // 檔案下載失敗
  RECOGNITION_FAILED: 'RECOGNITION_FAILED', // GPT-4o 辨識失敗
  VALIDATION_FAILED: 'VALIDATION_FAILED',   // 驗算失敗
  WRITE_FAILED: 'WRITE_FAILED',             // 簡道雲寫入失敗
  API_ERROR: 'API_ERROR',                   // 外部 API 錯誤
  UNKNOWN: 'UNKNOWN',                       // 未知錯誤
};

/**
 * 統一錯誤處理
 * @param {Error} error - 原始錯誤
 * @param {string} type - 錯誤類別（ERROR_TYPE 常數）
 * @param {object} context - 上下文資訊（userId, messageId 等）
 * @returns {object} 處理結果 { type, message, shouldNotifyAdmin, userMessage }
 */
function handleError(error, type = ERROR_TYPE.UNKNOWN, context = {}) {
  const timestamp = new Date().toLocaleString('zh-TW', { timeZone: config.system.timezone });

  // 記錄結構化 Log
  console.error(`\n${'='.repeat(50)}`);
  console.error(`❌ [${type}] ${timestamp}`);
  console.error(`   訊息: ${error.message}`);
  if (context.userId) console.error(`   使用者: ${context.userId}`);
  if (context.messageId) console.error(`   訊息ID: ${context.messageId}`);
  if (error.stack) console.error(`   堆疊: ${error.stack.split('\n').slice(1, 3).join('\n        ')}`);
  console.error(`${'='.repeat(50)}\n`);

  // 根據類別決定處理方式
  const result = {
    type,
    message: error.message,
    shouldNotifyAdmin: true,
    userMessage: config.messages.error,
  };

  switch (type) {
    case ERROR_TYPE.DOWNLOAD_FAILED:
      result.userMessage = '❌ 檔案下載失敗，請重新傳送一次。';
      break;

    case ERROR_TYPE.RECOGNITION_FAILED:
      result.userMessage = config.messages.error;
      break;

    case ERROR_TYPE.WRITE_FAILED:
      result.userMessage = '⚠️ 資料暫存中，系統將自動重試。若持續失敗，管理員將介入處理。';
      break;

    case ERROR_TYPE.API_ERROR:
      // 檢查是否為 OpenAI 額度用完
      if (error.message?.includes('insufficient_quota') || error.status === 429) {
        result.userMessage = config.messages.systemBusy;
        // 額度不足是緊急事件
        result.adminMessage = '🚨 【緊急】OpenAI API 額度不足或觸發頻率限制！請立即檢查餘額。';
      } else {
        result.userMessage = config.messages.systemBusy;
      }
      break;

    default:
      result.userMessage = config.messages.systemBusy;
  }

  return result;
}

/**
 * 帶重試的函式執行器
 * @param {Function} fn - 要執行的 async 函式
 * @param {number} maxRetries - 最大重試次數（預設從 config 讀取）
 * @param {number} delay - 重試間隔毫秒數
 * @returns {Promise<*>} fn 的回傳值
 */
async function withRetry(fn, maxRetries = config.validation.maxRetries, delay = config.validation.retryDelay) {
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        console.warn(`⚠️ 第 ${attempt} 次嘗試失敗，${delay / 1000} 秒後重試... (${err.message})`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }

  throw lastError;
}

module.exports = { handleError, withRetry, ERROR_TYPE };
