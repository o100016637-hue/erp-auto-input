/**
 * 簡道雲 API 封裝模組 (Jiandaoyun Client v2.0)
 * 提供：查詢所有資料、新建單條數據、讀取單條數據
 */
require('dotenv').config();
const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');

const { JDY_API_KEY, JDY_BASE_URL, JDY_APP_ID } = process.env;

const client = axios.create({
  baseURL: JDY_BASE_URL,
  headers: {
    'Authorization': `Bearer ${JDY_API_KEY}`,
    'Content-Type': 'application/json;charset=utf-8'
  }
});

/**
 * 取得表單中的所有資料（分頁自動處理）
 * @param {string} entry_id 表單 ID
 * @param {object} filter 篩選條件
 */
async function getAllData(entry_id, filter = {}) {
  let allData = [];
  let nextId = null;

  try {
    do {
      const payload = {
        app_id: JDY_APP_ID,
        entry_id: entry_id,
        limit: 100,
        filter: filter,
      };
      if (nextId) payload.data_id = nextId;

      const res = await client.post('/app/entry/data/list', payload);
      const page = res.data?.data || [];
      allData = allData.concat(page);

      // JDY V5: data_id 分頁游標 = 上一次查詢結果最後一筆的 ID
      // 另外若回傳 next cursor（例如 next_data_id）則優先使用。
      const nextFromResp = res.data?.next_data_id ?? res.data?.nextDataId ?? null;
      if (nextFromResp) {
        nextId = nextFromResp;
      } else if (page.length === 100) {
        const last = page[page.length - 1];
        nextId = last?._id ?? last?.data_id ?? null;
      } else {
        nextId = null;
      }
    } while (nextId);

    return allData;
  } catch (error) {
    console.error(`❌ 查詢表單 ${entry_id} 失敗:`, error.response?.data || error.message);
    throw error;
  }
}

const MAX_RETRIES = 3;

/**
 * 新增資料到表單 (自動重試機制)
 * @param {string} entryId - 表單 ID
 * @param {object} data - 欄位資料 (依照 JDY 要求格式)
 * @param {string} [transactionId] - (可選) 用於綁定附件上傳的交易 ID
 */
async function createData(entryId, data, transactionId = null) {
  let attempt = 0;
  while (attempt < MAX_RETRIES) {
    try {
      const payload = {
        app_id: JDY_APP_ID,
        entry_id: entryId,
        data: data
      };
      if (transactionId) {
        payload.transaction_id = transactionId;
      }
      
      const res = await client.post('/app/entry/data/create', payload);
      console.log(`✅ 簡道雲新建成功 (entry: ${entryId}, id: ${res.data.data?._id || 'unknown'})`);
      return res.data.data;
    } catch (error) {
      attempt++;
      console.error(`❌ 新建數據失敗 (entry: ${entryId}, attempt: ${attempt}):`, error.response?.data || error.message);
      if (attempt >= MAX_RETRIES) throw error;
    }
  }
}

/**
 * 讀取單條數據（用於第三道驗算：回寫確認）
 * @param {string} entry_id 表單 ID
 * @param {string} data_id 數據 ID
 * @returns {Promise<object>} 該筆數據
 */
async function getDataById(entry_id, data_id) {
  try {
    const res = await client.post('/app/entry/data/get', {
      app_id: JDY_APP_ID,
      entry_id: entry_id,
      data_id: data_id,
    });
    return res.data.data;
  } catch (error) {
    console.error(`❌ 讀取數據失敗 (entry: ${entry_id}, id: ${data_id}):`, error.response?.data || error.message);
    throw error;
  }
}

/**
 * 上傳附件到簡道雲 (兩階段上傳)
 * 第 1 階段：取得上傳 Token 與 Qiniu 網址
 * 第 2 階段：透過 form-data 將檔案推送到 Qiniu
 * @param {string} entry_id - 表單 ID
 * @param {string} filePath - 本機檔案絕對路徑
 * @param {string} transactionId - (必填) 用於綁定此附件所屬的主表單建立請求
 * @returns {string|null} - 成功返回可以在表單提交時放在 value 的 token 字串，失敗返回 null
 */
async function uploadAttachment(entry_id, filePath, transactionId) {
  if (!fs.existsSync(filePath)) {
    console.warn(`[jdy_client] 附件檔案不存在: ${filePath}`);
    return null;
  }

  try {
    if (!transactionId) throw new Error("uploadAttachment requires transactionId");
    
    // 1. 取得上傳 Token 與上傳網址 (transaction_id 必須與後續送單一致)
    const tokenRes = await client.post('/app/entry/file/get_upload_token', {
      app_id: JDY_APP_ID,
      entry_id: entry_id,
      transaction_id: transactionId
    });
    
    // 解析 V5 結構
    const tokenData = tokenRes.data.token_and_url_list[0];
    if (!tokenData) throw new Error("No upload token received");
    
    const { token, url } = tokenData;

    // 2. 將檔案推送到 Qiniu 對應網址
    const form = new FormData();
    form.append('token', token);
    form.append('file', fs.createReadStream(filePath));

    const qiniuRes = await axios.post(url, form, {
      headers: form.getHeaders(),
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    });

    console.log(`✅ 簡道雲附件上傳成功: ${filePath}`);
    // 回傳 Qiniu 返回的唯一識別符 (key)，這才是簡道雲要的附件 ID
    return qiniuRes.data.key; 
  } catch (error) {
    console.error(`❌ 附件上傳失敗 (${filePath}):`, error.response?.data || error.message);
    return null;
  }
}

module.exports = {
  getAllData,
  createData,
  getDataById,
  uploadAttachment
};
