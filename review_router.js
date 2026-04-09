/**
 * 審閱系統 API 路由 (Review Router)
 * 提供帳單審閱的所有 HTTP API 端點
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const store = require('./review_store');
const nas = require('./nas_manager');
const { writeInvoice } = require('./jdy_writer');

const router = express.Router();
const MAPPINGS_FILE = path.join(__dirname, 'data', 'column_mappings.json');

let isBatchRunning = false;

// ===== 靜態頁面 =====

router.get('/review', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'review.html'));
});

// ===== 掃描 =====

// ===== 掃描路徑管理 =====

router.get('/api/scan-path', (req, res) => {
  res.json({
    scanPath: nas.getScanPath(),
    pendingDir: nas.getPendingDir(),
  });
});

router.post('/api/scan-path', express.json(), (req, res) => {
  const { scanPath } = req.body;
  if (!scanPath) return res.status(400).json({ error: 'scanPath required' });
  // 驗證路徑是否存在
  if (!fs.existsSync(scanPath)) {
    return res.status(400).json({ error: '路徑不存在: ' + scanPath });
  }
  const pendingDir = path.join(scanPath, '未處置');
  if (!fs.existsSync(pendingDir)) {
    // 自動建立未處置資料夾
    fs.mkdirSync(pendingDir, { recursive: true });
  }
  const processedDir = path.join(scanPath, '已處置');
  if (!fs.existsSync(processedDir)) {
    fs.mkdirSync(processedDir, { recursive: true });
  }
  const result = nas.setScanPath(scanPath);
  res.json({ status: 'saved', ...result });
});

router.get('/api/scan-path/periods', (req, res) => {
  res.json(nas.listAvailablePeriods());
});

// 目錄瀏覽 API：列出指定路徑下的子資料夾
router.get('/api/browse-dir', (req, res) => {
  const dirPath = req.query.path || 'Z:\\08.行政會計出納\\05.電子帳單';
  if (!fs.existsSync(dirPath)) {
    return res.status(400).json({ error: '路徑不存在', path: dirPath });
  }
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(d => {
        const fullPath = path.join(dirPath, d.name);
        const hasPending = fs.existsSync(path.join(fullPath, '未處置'));
        const hasProcessed = fs.existsSync(path.join(fullPath, '已處置'));
        let pendingCount = 0;
        if (hasPending) {
          try { pendingCount = fs.readdirSync(path.join(fullPath, '未處置')).filter(f => !f.startsWith('.')).length; } catch {}
        }
        // 檢查底下是否還有子資料夾
        let hasChildren = false;
        try { hasChildren = fs.readdirSync(fullPath, { withFileTypes: true }).some(e => e.isDirectory()); } catch {}
        return {
          name: d.name,
          path: fullPath,
          hasPending,
          hasProcessed,
          pendingCount,
          hasChildren,
          isSelectable: hasPending || hasProcessed,
        };
      })
      .sort((a, b) => {
        // 數字排序（年份、月份）
        const nA = parseInt(a.name) || 0;
        const nB = parseInt(b.name) || 0;
        return nB - nA; // 新的在前
      });
    res.json({ current: dirPath, parent: path.dirname(dirPath), entries });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== 掃描 =====

router.get('/api/review/scan/status', (req, res) => {
  res.json({ isRunning: isBatchRunning });
});

router.post('/api/review/scan', async (req, res) => {
  if (isBatchRunning) return res.json({ status: 'running' });

  const scanPath = nas.getScanPath();
  if (!scanPath) return res.json({ status: 'no_path', message: '尚未設定掃描路徑' });

  const pendingFiles = nas.listPendingAcrossMonths();
  if (pendingFiles.length === 0) return res.json({ status: 'empty' });

  isBatchRunning = true;
  res.json({ status: 'started', count: pendingFiles.length });

  const scheduler = require('./scheduler_invoice');
  try {
    await scheduler.manualBatchProcess();
  } catch (err) {
    console.error('[review] 背景掃描失敗:', err);
  } finally {
    isBatchRunning = false;
  }
});

// ===== 映射規則 API =====

function loadMappings() {
  if (!fs.existsSync(MAPPINGS_FILE)) return {};
  return JSON.parse(fs.readFileSync(MAPPINGS_FILE, 'utf8'));
}

function saveMappings(data) {
  fs.writeFileSync(MAPPINGS_FILE, JSON.stringify(data, null, 2));
}

// 取得某廠商的映射規則
router.get('/api/column-mappings/:vendor', (req, res) => {
  const mappings = loadMappings();
  const vendor = decodeURIComponent(req.params.vendor);
  res.json(mappings[vendor] || null);
});

// 儲存某廠商的映射規則
router.post('/api/column-mappings/:vendor', express.json(), (req, res) => {
  const vendor = decodeURIComponent(req.params.vendor);
  const mappings = loadMappings();
  mappings[vendor] = {
    ...req.body,
    updated_at: new Date().toISOString(),
    created_at: mappings[vendor]?.created_at || new Date().toISOString(),
  };
  saveMappings(mappings);
  console.log(`[review] 已儲存 [${vendor}] 的映射規則`);
  res.json({ status: 'saved', vendor });
});

// 取得所有映射規則（供前端使用）
router.get('/api/column-mappings', (req, res) => {
  res.json(loadMappings());
});

// 將原始資料依映射轉換為 items[]
router.post('/api/review/:id/apply-mapping', express.json(), (req, res) => {
  try {
    const batch = store.getBatch(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Not found' });

    const { mapping } = req.body; // { "日期": "date", "強度": "name", ... }
    if (!mapping) return res.status(400).json({ error: 'mapping required' });

    const columns = batch.raw_columns || [];
    const rows = batch.raw_rows || [];

    // 轉換 raw_rows → items[]
    const items = rows.map(row => {
      const item = {};
      columns.forEach((col, idx) => {
        const target = mapping[col];
        if (!target || target === '_ignore') return;
        let val = row[idx] || '';
        // 數字欄位嘗試轉為 number
        if (['quantity', 'unit_price', 'subtotal'].includes(target)) {
          const num = parseFloat(String(val).replace(/,/g, ''));
          val = isNaN(num) ? 0 : num;
        }
        item[target] = val;
      });
      return item;
    });

    // 更新 batch
    const updated = store.updateBatch(req.params.id, {
      items,
      mapping_status: 'mapped',
      column_mapping: mapping,
    });

    res.json(updated);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ===== 帳單 CRUD =====

router.get('/api/review/list', (req, res) => {
  const items = store.listPending().map(r => ({
    batchId: r.batchId,
    vendor_name: r.vendor_name,
    item_count: r.mapping_status === 'mapped'
      ? (Array.isArray(r.items) ? r.items.length : 0)
      : (Array.isArray(r.raw_rows) ? r.raw_rows.length : 0),
    total: r.summary?.total || r.vendor_total || 0,
    mapping_status: r.mapping_status || 'unmapped',
    pending_projects: r.mapping_status === 'mapped' && Array.isArray(r.items)
      ? r.items.filter(i => !i.project).length
      : 0,
    status: r.status,
  }));
  res.json(items);
});

router.get('/api/review/:id', (req, res) => {
  const data = store.getBatch(req.params.id);
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});

router.put('/api/review/:id', express.json(), (req, res) => {
  try {
    const updated = store.updateBatch(req.params.id, req.body);
    res.json(updated);
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

router.delete('/api/review/:id', (req, res) => {
  try {
    store.deleteBatch(req.params.id);
    res.json({ status: 'deleted' });
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

// ===== 圖片 =====

router.get('/api/invoice-image/:filename', (req, res) => {
  try {
    const p = nas.getFilePath(req.params.filename);
    res.sendFile(p);
  } catch (e) { res.status(404).json({ error: 'File not found' }); }
});

router.get('/api/preview-images/:batchId', (req, res) => {
  const imgDir = path.join(__dirname, 'data', 'images', req.params.batchId);
  if (!fs.existsSync(imgDir)) return res.json([]);
  const files = fs.readdirSync(imgDir)
    .filter(f => /\.(png|jpg|jpeg)$/i.test(f))
    .sort()
    .map(f => `/api/preview-image/${req.params.batchId}/${f}`);
  res.json(files);
});

router.get('/api/preview-image/:batchId/:filename', (req, res) => {
  const imgPath = path.join(__dirname, 'data', 'images', req.params.batchId, req.params.filename);
  if (!fs.existsSync(imgPath)) return res.status(404).json({ error: 'Image not found' });
  res.sendFile(imgPath);
});

// ===== 專案 & 供應商 =====

router.get('/api/projects', (req, res) => {
  try {
    const feedbackLearner = require('./feedback_learner');
    const projects = feedbackLearner.getGlobalProjectList();
    res.json(projects);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/api/vendors', (req, res) => {
  try {
    const rulesPath = path.join(__dirname, 'data', 'rules.json');
    if (!fs.existsSync(rulesPath)) return res.json([]);
    const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
    res.json(rules.vendor_mapping || []);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ===== 同步 =====

router.post('/api/review/sync-projects', async (req, res) => {
  try {
    const jdySync = require('./jdy_project_sync');
    const count = await jdySync.fetchAndSyncProjectsOnly();
    res.json({ status: 'success', count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/api/review/sync-vendors', async (req, res) => {
  try {
    const jdySync = require('./jdy_project_sync');
    const count = await jdySync.fetchAndSyncVendorsOnly();
    res.json({ status: 'success', count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ===== 確認入帳 =====

router.post('/api/review/confirm', express.json(), async (req, res) => {
  const { batchIds } = req.body || {};
  if (!Array.isArray(batchIds)) return res.status(400).json({ error: 'batchIds required' });

  const results = [];
  for (const id of batchIds) {
    try {
      const batch = store.getBatch(id);
      if (!batch) continue;

      // 計算系統合計
      const systemTotal = (batch.items || []).reduce((sum, it) => {
        const subtotal = it.subtotal != null
          ? Number(it.subtotal)
          : (Number(it.quantity) || 0) * (Number(it.unit_price) || 0);
        return sum + (Number.isFinite(subtotal) ? subtotal : 0);
      }, 0);

      const validation = { systemTotal, passed: true, warnings: ['人工覆核'] };

      if (!batch.invoice_date && typeof batch.invoice_period === 'string'
          && /^\d{4}-\d{2}-\d{2}$/.test(batch.invoice_period)) {
        batch.invoice_date = batch.invoice_period;
      }

      await writeInvoice(batch, validation);

      // 測試模式：暫不搬移檔案
      if (batch.originalFilePath) {
        console.log(`[測試模式] 略過搬移檔案: ${batch.originalFilePath}`);
      }

      // 測試模式：暫不標記為已確認
      const fakeConfirmed = { ...batch, status: 'pending_test_mode' };
      results.push(fakeConfirmed);
    } catch (e) {
      console.error(`[review] 確認失敗 ${id}:`, e.message);
    }
  }

  res.json(results);
});

module.exports = router;
