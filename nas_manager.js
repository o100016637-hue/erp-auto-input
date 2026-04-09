/**
 * NAS 檔案管理器
 * 掃描路徑由使用者在審閱器 UI 中設定，儲存於 data/scan_config.json
 * 路徑格式：Z:\08.行政會計出納\05.電子帳單\{民國年}年\{民國年}.{月}月
 * 底下必須有「未處置」和「已處置」兩個子資料夾
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// NAS 電子帳單根目錄
const NAS_ROOT = 'Z:\\08.行政會計出納\\05.電子帳單';
const SCAN_CONFIG = path.join(__dirname, 'data', 'scan_config.json');

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

// ===== 掃描路徑管理 =====

/** 讀取目前設定的掃描路徑 */
function getScanPath() {
  try {
    if (fs.existsSync(SCAN_CONFIG)) {
      const cfg = JSON.parse(fs.readFileSync(SCAN_CONFIG, 'utf8'));
      return cfg.scanPath || '';
    }
  } catch (e) {
    console.warn('[nas] 讀取 scan_config 失敗:', e.message);
  }
  return '';
}

/** 設定掃描路徑 */
function setScanPath(scanPath) {
  ensureDir(path.dirname(SCAN_CONFIG));
  const cfg = { scanPath, updatedAt: new Date().toISOString() };
  fs.writeFileSync(SCAN_CONFIG, JSON.stringify(cfg, null, 2));
  console.log(`[nas] 掃描路徑已設定: ${scanPath}`);
  return cfg;
}

/** 取得未處置目錄路徑 */
function getPendingDir() {
  const base = getScanPath();
  if (!base) return null;
  return path.join(base, '未處置');
}

/** 取得已處置目錄路徑 */
function getProcessedDir() {
  const base = getScanPath();
  if (!base) return null;
  return path.join(base, '已處置');
}

/** 列出 NAS 上所有可選的「年/月」資料夾 */
function listAvailablePeriods() {
  const periods = [];
  if (!fs.existsSync(NAS_ROOT)) return periods;

  try {
    const years = fs.readdirSync(NAS_ROOT)
      .filter(d => /^\d+年$/.test(d))
      .sort((a, b) => parseInt(b) - parseInt(a)); // 新的在前

    for (const yearDir of years) {
      const yearPath = path.join(NAS_ROOT, yearDir);
      if (!fs.statSync(yearPath).isDirectory()) continue;

      const months = fs.readdirSync(yearPath)
        .filter(d => /^\d+\.\d+月$/.test(d))
        .sort((a, b) => {
          const mA = parseInt(a.split('.')[1]);
          const mB = parseInt(b.split('.')[1]);
          return mB - mA; // 新的在前
        });

      for (const monthDir of months) {
        const fullPath = path.join(yearPath, monthDir);
        if (!fs.statSync(fullPath).isDirectory()) continue;

        // 檢查是否有未處置/已處置子資料夾
        const hasPending = fs.existsSync(path.join(fullPath, '未處置'));
        const hasProcessed = fs.existsSync(path.join(fullPath, '已處置'));
        let pendingCount = 0;
        if (hasPending) {
          pendingCount = fs.readdirSync(path.join(fullPath, '未處置'))
            .filter(f => !f.startsWith('.')).length;
        }

        periods.push({
          label: `${yearDir} / ${monthDir}`,
          path: fullPath,
          hasPending,
          hasProcessed,
          pendingCount,
        });
      }
    }
  } catch (e) {
    console.error('[nas] 列舉月份失敗:', e.message);
  }
  return periods;
}

// ===== 檔案掃描 =====

/** 掃描未處置目錄中的檔案 */
function listPendingAcrossMonths() {
  const pendingDir = getPendingDir();
  if (!pendingDir || !fs.existsSync(pendingDir)) {
    console.log('[nas] 未處置目錄不存在或未設定掃描路徑');
    return [];
  }

  return fs.readdirSync(pendingDir)
    .filter(f => !f.startsWith('.'))
    .map(name => ({
      name,
      path: path.join(pendingDir, name),
      month: 'current',
    }));
}

// ===== 重複檢查 =====

function computeFileHash(filePath) {
  try {
    const buffer = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buffer).digest('hex');
  } catch (e) {
    console.error(`[nas] Hash 計算失敗 ${filePath}:`, e.message);
    return null;
  }
}

function isDuplicate(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const processedDir = getProcessedDir();
    if (!processedDir || !fs.existsSync(processedDir)) return false;

    const processed = fs.readdirSync(processedDir).filter(f => !f.startsWith('.'));
    for (const filename of processed) {
      const processedPath = path.join(processedDir, filename);
      try {
        const pStat = fs.statSync(processedPath);
        if (pStat.size !== fileSize) continue;
        const h1 = computeFileHash(filePath);
        const h2 = computeFileHash(processedPath);
        if (h1 && h2 && h1 === h2) {
          console.log(`[nas] 發現重複檔案: ${filename}`);
          return true;
        }
      } catch { continue; }
    }
    return false;
  } catch (e) {
    console.error('[nas] 重複檢查失敗:', e.message);
    return false;
  }
}

// ===== 搬移檔案 =====

/** 搬移：未處置 → 已處置 */
function moveToProcessed(filePath) {
  if (!fs.existsSync(filePath)) throw new Error('檔案不存在');
  // 使用 filePath 自身的父目錄推算已處置位置
  const pendingDir = path.dirname(filePath);
  const monthBase = path.dirname(pendingDir);
  const processedDir = path.join(monthBase, '已處置');
  ensureDir(processedDir);
  const target = path.join(processedDir, path.basename(filePath));
  fs.renameSync(filePath, target);
  return target;
}

// ===== 其他 =====

function getFilePath(filename) {
  const pendingDir = getPendingDir();
  if (!pendingDir) return null;
  return path.join(pendingDir, filename);
}

module.exports = {
  getScanPath,
  setScanPath,
  getPendingDir,
  getProcessedDir,
  listAvailablePeriods,
  listPendingAcrossMonths,
  computeFileHash,
  isDuplicate,
  moveToProcessed,
  getFilePath,
};
