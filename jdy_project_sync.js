/**
 * 簡道雲對應清單同步模組
 * 從簡道雲 API 同步「專案」與「供應商」對應清單到 rules.json
 * 用於帳單 OCR 模糊比對與未來回寫簡道雲
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const feedbackLearner = require('./feedback_learner');
const config = require('./config');
const { getAllData } = require('./jdy_client');

// baseUrl 已含 /api/v5，直接拼接子路徑
const API_URL = `${config.jdy.baseUrl}/app/entry/data/list`;

// ===== 專案表 =====
const PROJECT_ENTRY_ID = '68a08653b3f436e1382e33d3';
const FIELD_PROJECT_TITLE = '_widget_1755768851827';  // 標題
const FIELD_PROJECT_CODE = '_widget_1755768851825';   // 工程編號 (GC碼)
const FIELD_CLOSED = '_widget_1763110746277';          // 是否結案

// ===== 供應商表 =====
const VENDOR_ENTRY_ID = config.jdy.entryIdVendor;      // 68ad5e9089ea6007347e8ffc
const FIELD_VENDOR_NAME = '_widget_1756180590552';      // 供應商名稱
const FIELD_VENDOR_CODE = '_widget_1756180590551';      // 供應商編碼

// 排除清單（不會出現在帳單中）
const EXCLUDE_TITLES = ['請假', '舊有工地', '庫存'];
const EXCLUDE_PATTERNS = [/^测试/, /^測試/];

/**
 * 解析專案標題 → 產出專案名稱
 * 規則：
 * 1. 特殊：???年氣體焊材 / ???年費用 → 原樣保留
 * 2. 一般：提取中文字 + ()內容，重複時加年月碼
 */
function parseTitle(title) {
  if (!title || typeof title !== 'string') return null;
  
  // 特殊：???年氣體焊材 / ???年費用
  const spMatch = title.match(/^(\d+年(?:氣體焊材|費用))/);
  if (spMatch) return { name: spMatch[1], chinese: null, paren: null, ym: null, special: true };
  
  let c = title;
  c = c.replace(/\s*\/\s*[A-Za-z\s()]+$/, '');   // 去英文
  c = c.replace(/^[A-Z]+-/i, '');                  // 去前綴
  c = c.replace(/-?GC\d+/g, '');                   // 去GC碼

  // 提取年月碼
  const ymMatch = c.match(/[-]?(\d{4,})$/);
  const ym = ymMatch ? ymMatch[1] : null;
  c = c.replace(/[-]?\d{4,}$/, '').trim();

  // 提取括號內容（半形+全形）
  const parenMatch = c.match(/[（(]([^）)]+)[）)]/);
  const paren = parenMatch ? parenMatch[1].trim() : null;

  // 中文部分（去括號，只保留含中文的片段）
  let chinese = c.replace(/[（(][^）)]+[）)]/g, '').replace(/-+$/, '').trim();
  chinese = chinese.split('-').filter(s => /[\u4e00-\u9fff]/.test(s)).join('-');

  return { name: null, chinese, paren, ym, special: false };
}

// 通用：從簡道雲 API 讀取表單資料
function fetchEntryData(entryId, fields) {
  return new Promise((resolve) => {
    const postData = JSON.stringify({
      app_id: config.jdy.appId,
      entry_id: entryId,
      limit: 100,
      fields,
    });

    const url = new URL(API_URL);
    const options = {
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.jdy.apiKey}`,
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          console.error('[jdy_sync] API回應錯誤:', res.statusCode, body.substring(0, 200));
          return resolve([]);
        }
        try {
          const result = JSON.parse(body);
          resolve(result.data || []);
        } catch (e) {
          console.error('[jdy_sync] JSON解析失敗:', e.message);
          resolve([]);
        }
      });
    });

    req.on('error', (e) => {
      console.error('[jdy_sync] 請求失敗:', e.message);
      resolve([]);
    });

    req.write(postData);
    req.end();
  });
}

// ===== 專案同步 =====
async function syncProjects() {
  const data = await getAllData(PROJECT_ENTRY_ID);
  
  // 解析未結案專案，同時保留原始標題
  const parsed = [];
  for (const item of data) {
    const title = item[FIELD_PROJECT_TITLE];
    if (!title) continue;
    if (item[FIELD_CLOSED] === '已结案') continue;
    
    const p = parseTitle(title);
    if (p) {
      p.jdyTitle = title;       // 保留簡道雲原始標題
      p.jdyId = item._id;       // 保留 record ID（未來回寫用）
      p.jdyCode = item[FIELD_PROJECT_CODE] || '';  // 工程編號 (GC碼)
      parsed.push(p);
    }
  }
  
  // 用 中文+括號 檢查重複
  const comboCounts = {};
  parsed.forEach(p => {
    if (p.special) return;
    const key = p.paren ? `${p.chinese}(${p.paren})` : p.chinese;
    comboCounts[key] = (comboCounts[key] || 0) + 1;
  });
  
  // 生成對應清單（短名稱 ↔ 簡道雲標題）
  const mapping = [];
  parsed.forEach(p => {
    let displayName;
    if (p.special) {
      displayName = p.name;
    } else {
      const combo = p.paren ? `${p.chinese}(${p.paren})` : p.chinese;
      displayName = (comboCounts[combo] > 1 && p.ym) ? `${combo}-${p.ym}` : combo;
    }
    if (!displayName) return;
    if (EXCLUDE_TITLES.includes(displayName)) return;
    if (EXCLUDE_PATTERNS.some(pat => pat.test(displayName))) return;
    
    mapping.push({
      name: displayName,        // 帳單模糊比對用
      jdyTitle: p.jdyTitle,     // 簡道雲原始標題
      jdyId: p.jdyId,           // 簡道雲 record ID
      jdyCode: p.jdyCode,       // 工程編號 (GC碼)
    });
  });
  
  return mapping.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'));
}

// ===== 供應商同步 =====
async function syncVendors() {
  const data = await getAllData(VENDOR_ENTRY_ID);
  
  const mapping = [];
  for (const item of data) {
    const name = item[FIELD_VENDOR_NAME];
    const code = item[FIELD_VENDOR_CODE];
    if (!name) continue;
    if (EXCLUDE_PATTERNS.some(pat => pat.test(name))) continue;
    
    mapping.push({
      name,                     // 簡道雲供應商全名
      code: code || '',         // 簡道雲供應商編碼
      jdyId: item._id,          // 簡道雲 record ID
    });
  }
  
  return mapping.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'));
}

// ===== 主同步函式 =====
async function fetchAndSync() {
  console.log('[jdy_sync] 開始同步對應清單...');
  
  try {
    // 並行讀取專案 + 供應商
    const [projectMapping, vendorMapping] = await Promise.all([
      syncProjects(),
      syncVendors(),
    ]);
    
    console.log(`[jdy_sync] 專案: ${projectMapping.length} 個, 供應商: ${vendorMapping.length} 個`);
    
    // 讀取現有 rules.json
    const rulesPath = path.join(__dirname, 'data', 'rules.json');
    let rules = { vendor_rules: {}, global_project_list: [], last_updated: null };
    if (fs.existsSync(rulesPath)) {
      try { rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8')); }
      catch (e) { console.warn('[jdy_sync] 讀取規則檔失敗:', e.message); }
    }
    
    // 更新對應清單
    rules.global_project_list = projectMapping.map(p => p.name);   // 相容舊格式
    rules.project_mapping = projectMapping;                        // 新格式含 jdyTitle
    rules.vendor_mapping = vendorMapping;                          // 供應商對應清單
    rules.last_updated = new Date().toISOString();
    
    // 原子寫入
    const tmpPath = rulesPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(rules, null, 2), 'utf8');
    fs.renameSync(tmpPath, rulesPath);
    
    console.log(`[jdy_sync] 已同步到 rules.json`);
    return projectMapping.map(p => p.name);
  } catch (e) {
    console.error('[jdy_sync] 同步失敗:', e.message);
    throw e;
  }
}

async function fetchAndSyncProjectsOnly() {
  console.log('[jdy_sync] 獨立同步專案清單...');
  const projectMapping = await syncProjects();
  const rulesPath = path.join(__dirname, 'data', 'rules.json');
  let rules = { vendor_rules: {}, global_project_list: [], project_mapping: [], vendor_mapping: [], last_updated: null };
  if (fs.existsSync(rulesPath)) {
    try { rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8')); } catch (e) {}
  }
  rules.global_project_list = projectMapping.map(p => p.name);
  rules.project_mapping = projectMapping;
  rules.last_updated = new Date().toISOString();
  fs.writeFileSync(rulesPath + '.tmp', JSON.stringify(rules, null, 2), 'utf8');
  fs.renameSync(rulesPath + '.tmp', rulesPath);
  console.log(`[jdy_sync] 專案清單已同步更新 (${projectMapping.length}筆)`);
  return projectMapping.length;
}

async function fetchAndSyncVendorsOnly() {
  console.log('[jdy_sync] 獨立同步供應商清單...');
  const vendorMapping = await syncVendors();
  const rulesPath = path.join(__dirname, 'data', 'rules.json');
  let rules = { vendor_rules: {}, global_project_list: [], project_mapping: [], vendor_mapping: [], last_updated: null };
  if (fs.existsSync(rulesPath)) {
    try { rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8')); } catch (e) {}
  }
  rules.vendor_mapping = vendorMapping;
  rules.last_updated = new Date().toISOString();
  fs.writeFileSync(rulesPath + '.tmp', JSON.stringify(rules, null, 2), 'utf8');
  fs.renameSync(rulesPath + '.tmp', rulesPath);
  console.log(`[jdy_sync] 供應商清單已同步更新 (${vendorMapping.length}筆)`);
  return vendorMapping.length;
}

module.exports = { fetchAndSync, parseTitle, syncProjects, syncVendors, fetchAndSyncProjectsOnly, fetchAndSyncVendorsOnly };
