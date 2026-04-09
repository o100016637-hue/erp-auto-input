/**
 * 帳單審閱系統 — 前端邏輯（兩步式流程）
 * 
 * Step 1：原始表格 — AI 忠實抄錄結果 + 欄位映射設定
 * Step 2：審閱表單 — 映射後的結構化表單 + 人工修正
 * 
 * Design System: Glassmorphism Dark
 */
const $ = s => document.querySelector(s);

// 系統欄位定義（映射目標）
const SYSTEM_FIELDS = [
  { value: 'date', label: '日期' },
  { value: 'name', label: '品項名' },
  { value: 'quantity', label: '數量' },
  { value: 'unit', label: '單位' },
  { value: 'unit_price', label: '單價' },
  { value: 'subtotal', label: '小計' },
  { value: 'project', label: '專案/地點' },
  { value: 'note', label: '備註' },
  { value: '_ignore', label: '（忽略）' },
];

// SVG 圖標
const ICONS = {
  box: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  alert: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  check: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
  building: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></svg>',
  vendors: '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>',
  items: '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>',
  warn: '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  dollar: '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>',
  save: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
  send: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  gear: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>',
};

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatToIsoMonth(period) {
  if (!period) return '';
  if (/^\d{4}-\d{2}$/.test(period)) return period;
  if (/^\d{4}-\d{2}-\d{2}.*/.test(period)) return period.substring(0, 7);
  if (/^1\d{2}[0-1]\d$/.test(period)) {
    return `${parseInt(period.substring(0, 3)) + 1911}-${period.substring(3, 5)}`;
  }
  return '';
}

// ===== Modal 系統 =====

function showModal(html) {
  let overlay = document.getElementById('modal-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'modal-overlay';
    overlay.className = 'modal-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) hideModal();
    });
    document.body.appendChild(overlay);
  }
  overlay.innerHTML = `<div class="modal-box">${html}</div>`;
  overlay.classList.add('show');
}

function hideModal() {
  var overlay = document.getElementById('modal-overlay');
  if (overlay) overlay.remove();
}

// ===== 全域狀態 =====

let currentBatch = null;
let currentView = 'dashboard'; // 'dashboard' | 'raw' | 'editor'
let globalProjects = [];
let globalVendors = [];
const DATALIST_ID = 'project-datalist';

// ===== 初始化 =====

document.addEventListener('DOMContentLoaded', async () => {
  $('#topbar-date').textContent = new Date().toLocaleDateString('zh-TW', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
  });
  await Promise.all([loadProjects(), loadVendors(), loadScanPath()]);
  load();
});

async function loadProjects() {
  try {
    const res = await fetch('/api/projects');
    if (res.ok) {
      globalProjects = await res.json();
      if (!globalProjects.includes('115費用')) globalProjects.push('115費用');
    }
  } catch (e) { console.error('[review] 載入專案失敗:', e); }
}

async function loadVendors() {
  try {
    const res = await fetch('/api/vendors');
    if (res.ok) globalVendors = await res.json();
  } catch (e) { console.error('[review] 載入供應商失敗:', e); }
}

async function loadScanPath() {
  try {
    const res = await fetch('/api/scan-path');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.scanPath) {
        $('#scan-path-input').value = cfg.scanPath;
        $('#scan-path-bar').classList.add('path-set');
      }
    }
  } catch (e) {
    console.error('[review] 載入掃描路徑失敗:', e);
  }
}

async function setScanPathFromInput() {
  const input = $('#scan-path-input');
  const val = input.value.trim();
  if (!val) {
    showToast('請輸入路徑', 'error');
    return;
  }
  try {
    const res = await fetch('/api/scan-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scanPath: val }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('設定失敗: ' + (data.error || '路徑無效'), 'error');
      $('#scan-path-bar').classList.remove('path-set');
      return;
    }
    $('#scan-path-bar').classList.add('path-set');
    showToast('掃描路徑已設定 ✓', 'success');
  } catch (e) {
    showToast('設定失敗', 'error');
  }
}

// ===== 資料夾瀏覽器 =====

window._folderPaths = [];
window._crumbPaths = [];
window._fbClose = function() { hideModal(); };
window._fbBrowse = function(i) { browseDir(window._crumbPaths[i]); };
window._fbEntry = function(i) { browseDir(window._folderPaths[i]); };
window._fbSelect = function(i) { selectFolder(window._folderPaths[i]); };

async function openFolderBrowser() {
  showModal(
    '<div class="folder-browser">' +
    '<h3 style="margin:0 0 12px">📁 選擇帳單資料夾</h3>' +
    '<div class="folder-breadcrumb" id="folder-breadcrumb"></div>' +
    '<div class="folder-list" id="folder-list">載入中...</div>' +
    '<div style="margin-top:14px;text-align:right">' +
    '<button class="btn btn-secondary" onclick="window._fbClose()">取消</button>' +
    '</div></div>'
  );
  await browseDir('');
}

async function browseDir(dirPath) {
  var listEl = document.getElementById('folder-list');
  var crumbEl = document.getElementById('folder-breadcrumb');
  if (!listEl || !crumbEl) return;
  listEl.innerHTML = '<span style="color:var(--text-muted)">載入中...</span>';
  try {
    var url = '/api/browse-dir' + (dirPath ? '?path=' + encodeURIComponent(dirPath) : '');
    var res = await fetch(url);
    if (!res.ok) { listEl.innerHTML = '<span style="color:var(--danger)">載入失敗</span>'; return; }
    var data = await res.json();

    // 麵包屑
    window._crumbPaths = [];
    var parts = data.current.replace(/\\/g, '/').split('/').filter(Boolean);
    var acc = '';
    var crumbHtml = '';
    for (var i = 0; i < parts.length; i++) {
      acc += (i === 0 ? '' : '/') + parts[i];
      var fp = (i === 0) ? parts[i] + '\\' : acc.replace(/\//g, '\\');
      window._crumbPaths.push(fp);
      if (i > 0) crumbHtml += ' <span class="crumb-sep">›</span> ';
      if (i === parts.length - 1) {
        crumbHtml += '<span class="crumb-current">' + escapeHtml(parts[i]) + '</span>';
      } else {
        crumbHtml += '<a class="crumb-link" href="#" onclick="window._fbBrowse(' + i + ');return false">' + escapeHtml(parts[i]) + '</a>';
      }
    }
    crumbEl.innerHTML = crumbHtml;

    if (data.entries.length === 0) {
      listEl.innerHTML = '<span style="color:var(--text-muted)">沒有子資料夾</span>';
      return;
    }

    window._folderPaths = [];
    var html = '';
    for (var j = 0; j < data.entries.length; j++) {
      var e = data.entries[j];
      window._folderPaths.push(e.path);
      var badge = '';
      if (e.isSelectable && e.pendingCount > 0) badge = '<span class="folder-badge pending">' + e.pendingCount + ' 待處理</span>';
      else if (e.isSelectable) badge = '<span class="folder-badge ready">可選</span>';
      var selBtn = e.isSelectable ? '<button class="btn btn-primary btn-sm folder-select-btn" onclick="window._fbSelect(' + j + ')">選擇</button>' : '';
      var name = e.hasChildren
        ? '<a class="folder-name" href="#" onclick="window._fbEntry(' + j + ');return false">📁 ' + escapeHtml(e.name) + '</a>'
        : '<span class="folder-name-static">📁 ' + escapeHtml(e.name) + '</span>';
      html += '<div class="folder-item' + (e.isSelectable ? ' selectable' : '') + '">' + name + badge + selBtn + '</div>';
    }
    listEl.innerHTML = html;
  } catch (err) {
    listEl.innerHTML = '<span style="color:var(--danger)">錯誤: ' + err.message + '</span>';
  }
}

async function selectFolder(folderPath) {
  try {
    var res = await fetch('/api/scan-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scanPath: folderPath }),
    });
    var data = await res.json();
    if (!res.ok) { showToast('設定失敗: ' + (data.error || ''), 'error'); return; }
    document.getElementById('scan-path-input').value = folderPath;
    document.getElementById('scan-path-bar').classList.add('path-set');
    hideModal();
    showToast('掃描路徑已設定 ✓', 'success');
  } catch (err) {
    showToast('設定失敗', 'error');
  }
}

// ===== 載入 =====

async function load() {
  try {
    const data = await (await fetch('/api/review/list')).json();
    renderStats(data);
    renderDashboard(data);
  } catch (e) {
    $('#vendor-grid').innerHTML = `<p style="color:var(--danger);padding:40px;text-align:center">${ICONS.alert} 載入失敗</p>`;
  }
}

// ===== 統計卡片 =====

function renderStats(data) {
  const vendors = data.length;
  const items = data.reduce((s, d) => s + (d.item_count || 0), 0);
  const unmapped = data.filter(d => d.mapping_status === 'unmapped').length;
  const total = data.reduce((s, d) => s + (d.total || 0), 0);

  $('#stats-row').innerHTML = [
    { icon: 'vendors', cls: 'vendors', val: vendors, label: '待審帳單' },
    { icon: 'items', cls: 'items', val: items, label: '品項/行數' },
    { icon: 'warn', cls: 'pending', val: unmapped, label: '待映射' },
    { icon: 'dollar', cls: 'amount', val: total.toLocaleString(), label: '總金額' },
  ].map(s => `
    <div class="stat-card">
      <div class="stat-icon ${s.cls}">${ICONS[s.icon]}</div>
      <div class="stat-value">${s.val}</div>
      <div class="stat-label">${s.label}</div>
    </div>
  `).join('');
}

// ===== 儀表板 =====

function renderDashboard(data) {
  const grid = $('#vendor-grid');
  if (!data.length) {
    grid.innerHTML = `<p style="text-align:center;color:var(--text-muted);padding:60px">${ICONS.check} 沒有待審帳單</p>`;
    $('#dashboard-actions').innerHTML = '';
    return;
  }

  grid.innerHTML = data.map(d => {
    const isUnmapped = d.mapping_status === 'unmapped';
    const badgeClass = isUnmapped ? 'badge-unmapped' : 'badge-ok';
    const badgeText = isUnmapped ? '待映射' : '可審閱';
    const onclick = isUnmapped
      ? `openRawViewer('${d.batchId}')`
      : `openEditor('${d.batchId}')`;
    return `<div class="vendor-card" onclick="${onclick}" style="position:relative">
      <button class="btn-card-delete" onclick="event.stopPropagation(); deleteBatch('${d.batchId}')" title="刪除">✕</button>
      ${!isUnmapped ? `<button class="btn-card-remap" onclick="event.stopPropagation(); openRawViewer('${d.batchId}')" title="修改映射">${ICONS.gear}</button>` : ''}
      <div class="vendor-name">${ICONS.building} ${d.vendor_name || '未知'}</div>
      <div class="vendor-info">
        <span>${ICONS.box} ${d.item_count} ${isUnmapped ? '行' : '品項'}</span>
      </div>
      <div class="vendor-total">NT$ ${(d.total||0).toLocaleString()}</div>
      <div class="vendor-footer">
        <span class="badge ${badgeClass}">${badgeText}</span>
        <span style="color:var(--text-dim);font-size:0.75rem">${d.status}</span>
      </div>
    </div>`;
  }).join('');

  const mappedIds = data.filter(d => d.mapping_status !== 'unmapped').map(d => d.batchId);
  $('#dashboard-actions').innerHTML = mappedIds.length
    ? `<button class="btn btn-primary" onclick="confirmBatch(${JSON.stringify(mappedIds)})">${ICONS.send} 全部確認入帳 (${mappedIds.length})</button>`
    : '';
}

// ===== 視圖切換 =====

function showView(name) {
  currentView = name;
  $('#dashboard').classList.toggle('hidden', name !== 'dashboard');
  $('#stats-row').classList.toggle('hidden', name !== 'dashboard');
  $('#raw-viewer').classList.toggle('hidden', name !== 'raw');
  $('#editor').classList.toggle('hidden', name !== 'editor');
  $('#btn-back').classList.toggle('hidden', name === 'dashboard');
}

function back() {
  currentBatch = null;
  showView('dashboard');
  $('#page-title').textContent = '帳單審閱系統';
  load();
}

// ══════════════════════════════════════
// Step 1：原始表格 + 欄位映射
// ══════════════════════════════════════

async function openRawViewer(id) {
  try {
    currentBatch = await (await fetch('/api/review/' + id)).json();
    showView('raw');
    $('#page-title').textContent = `Step 1：原始表格 — ${currentBatch.vendor_name || ''}`;
    renderRawTable(currentBatch);
    loadPreviewImages(id, '#raw-image');
  } catch (e) { console.error(e); }
}

/** 渲染帳單彙總區（footer）— 帳款月份、合計、稅額、總計等 */
function renderRawFooter(footer) {
  if (!footer || typeof footer !== 'object') return '';
  const entries = Object.entries(footer).filter(([, v]) => v != null && v !== '');
  if (entries.length === 0) return '';
  return `
    <div class="raw-footer">
      <div class="raw-footer-title">📊 帳單彙總區</div>
      <div class="raw-footer-grid">
        ${entries.map(([key, val]) => `
          <div class="raw-footer-item">
            <span class="footer-key">${escapeHtml(key)}</span>
            <span class="footer-val">${typeof val === 'number' ? val.toLocaleString() : escapeHtml(String(val))}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

async function renderRawTable(b) {
  const hasMultiple = Array.isArray(b.raw_invoices) && b.raw_invoices.length > 1;
  // 映射選單用第一組欄位（同廠商的欄位結構通常相同）
  const columns = b.raw_columns || [];

  // 載入已存映射規則
  let savedMapping = null;
  if (b.vendor_name) {
    try {
      const res = await fetch(`/api/column-mappings/${encodeURIComponent(b.vendor_name)}`);
      if (res.ok) savedMapping = await res.json();
    } catch (e) {}
  }

  // 建構表格內容（可能多段）
  let tableBody = '';
  if (hasMultiple) {
    b.raw_invoices.forEach((inv, idx) => {
      if (idx > 0) {
        tableBody += `<tr class="invoice-separator"><td colspan="${columns.length}">
          <div class="separator-line"></div>
          <span class="separator-label">📄 帳單 ${idx + 1}${inv.invoice_date ? ' — ' + escapeHtml(inv.invoice_date) : ''}</span>
        </td></tr>`;
      } else {
        tableBody += `<tr class="invoice-separator"><td colspan="${columns.length}">
          <span class="separator-label">📄 帳單 1${inv.invoice_date ? ' — ' + escapeHtml(inv.invoice_date) : ''}</span>
        </td></tr>`;
      }
      (inv.rows || []).forEach(row => {
        tableBody += `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
      });
    });
  } else {
    const rows = b.raw_rows || [];
    tableBody = rows.map(row =>
      `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
    ).join('');
  }

  // Footer 渲染
  let footerHtml = '';
  if (hasMultiple) {
    b.raw_invoices.forEach((inv, idx) => {
      if (inv.footer) {
        footerHtml += `<div class="raw-footer-section-label">帳單 ${idx + 1} 彙總</div>`;
        footerHtml += renderRawFooter(inv.footer);
      }
    });
  } else {
    footerHtml = renderRawFooter(b.raw_footer);
  }

  const container = $('#raw-content');
  container.innerHTML = `
    <div class="raw-header">
      <div class="raw-vendor-info">
        <span class="raw-vendor-name">${escapeHtml(b.vendor_name)}</span>
        <span class="raw-meta">AI 信心度: ${b.confidence || '?'} ｜ 合計: NT$ ${(b.vendor_total || 0).toLocaleString()}${hasMultiple ? ` ｜ ${b.raw_invoices.length} 張帳單` : ''}</span>
      </div>
    </div>

    <div class="raw-instruction">
      <p>📋 以下是 AI 從帳單上忠實抄錄的原始內容。請為每個欄位指定映射目標，然後儲存規則。</p>
    </div>

    <div class="raw-table-wrapper">
      <table class="raw-table" id="raw-table">
        <thead>
          <tr id="mapper-row">
            ${columns.map((col, i) => {
              const savedTarget = savedMapping?.mapping?.[col] || '';
              return `<th>
                <select class="column-mapper" data-col="${escapeHtml(col)}" data-index="${i}">
                  <option value="">-- 選擇 --</option>
                  ${SYSTEM_FIELDS.map(f =>
                    `<option value="${f.value}" ${savedTarget === f.value ? 'selected' : ''}>${f.label}</option>`
                  ).join('')}
                </select>
              </th>`;
            }).join('')}
          </tr>
          <tr id="header-row">
            ${columns.map(col => `<th class="raw-col-header">${escapeHtml(col)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${tableBody}
        </tbody>
      </table>
    </div>

    ${footerHtml}

    <div class="raw-actions">
      <button class="btn btn-secondary" onclick="back()">取消</button>
      <button class="btn btn-primary" onclick="saveAndApplyMapping('${b.batchId}')">${ICONS.save} 儲存規則並繼續</button>
    </div>
  `;

  // 映射選單變更時高亮對應列
  container.querySelectorAll('.column-mapper').forEach(sel => {
    sel.addEventListener('change', () => highlightMappedColumns());
  });
  highlightMappedColumns();
}

function highlightMappedColumns() {
  document.querySelectorAll('.column-mapper').forEach(sel => {
    const th = sel.closest('th');
    const idx = parseInt(sel.dataset.index);
    const mapped = sel.value && sel.value !== '';
    // 高亮 header
    const headerCells = document.querySelectorAll('#header-row th');
    if (headerCells[idx]) {
      headerCells[idx].classList.toggle('mapped', mapped);
      headerCells[idx].classList.toggle('ignored', sel.value === '_ignore');
    }
    // 高亮 body 列
    document.querySelectorAll(`#raw-table tbody td:nth-child(${idx + 1})`).forEach(td => {
      td.classList.toggle('mapped', mapped);
      td.classList.toggle('ignored', sel.value === '_ignore');
    });
  });
}

async function saveAndApplyMapping(batchId) {
  const selects = document.querySelectorAll('.column-mapper');
  const mapping = {};
  let hasTarget = false;

  selects.forEach(sel => {
    const col = sel.dataset.col;
    const target = sel.value;
    if (target) {
      mapping[col] = target;
      if (target !== '_ignore') hasTarget = true;
    }
  });

  if (!hasTarget) {
    showToast('請至少映射一個欄位', 'error');
    return;
  }

  try {
    // 1. 儲存映射規則
    await fetch(`/api/column-mappings/${encodeURIComponent(currentBatch.vendor_name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapping }),
    });

    // 2. 套用映射到當前 batch
    const res = await fetch(`/api/review/${batchId}/apply-mapping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapping }),
    });

    if (!res.ok) throw new Error('映射失敗');

    currentBatch = await res.json();
    showToast('映射規則已儲存', 'success');

    // 進入 Step 2
    showView('editor');
    $('#page-title').textContent = `Step 2：審閱 — ${currentBatch.vendor_name || ''}`;
    renderEditor(currentBatch);
    loadPreviewImages(batchId, '#editor-image');
  } catch (e) {
    showToast('操作失敗: ' + e.message, 'error');
  }
}

// ══════════════════════════════════════
// Step 2：結構化審閱表單
// ══════════════════════════════════════

async function openEditor(id) {
  try {
    currentBatch = await (await fetch('/api/review/' + id)).json();
    showView('editor');
    $('#page-title').textContent = `Step 2：審閱 — ${currentBatch.vendor_name || ''}`;
    renderEditor(currentBatch);
    loadPreviewImages(id, '#editor-image');
  } catch (e) { console.error(e); }
}

function fuzzyMatchVendor(input) {
  if (!input) return '';
  const clean = s => s.replace(/(股份有限公司|有限公司|企業社|工程行|工業|企業|實業|行|廠房)[\s()（）\-—·．.]*/g, '').trim();
  const cleanInput = clean(input);
  if (!cleanInput) return '';
  let match = globalVendors.find(v => v.name === input);
  if (match) return match.name;
  match = globalVendors.find(v => clean(v.name) === cleanInput);
  if (match) return match.name;
  if (cleanInput.length >= 2) {
    match = globalVendors.find(v => {
      const c = clean(v.name);
      return c && (c.includes(cleanInput) || cleanInput.includes(c));
    });
    if (match) return match.name;
  }
  return '';
}

function renderEditor(b) {
  const matchedVendor = fuzzyMatchVendor(b.vendor_name) || b.vendor_name || '';
  const vendorOpts = globalVendors.map(v => `<option value="${escapeHtml(v.name)}">`).join('');

  $('#editor-content').innerHTML = `
    <div class="invoice-meta">
      <div>
        <div class="meta-label">廠商</div>
        <div class="meta-value">
          <input type="text" class="edit-input vendor-input" list="vendor-datalist"
            value="${escapeHtml(matchedVendor)}" data-field="vendor_name"
            data-original="${escapeHtml(b.vendor_name||'')}" placeholder="輸入或選擇供應商"/>
        </div>
      </div>
      <div>
        <div class="meta-label">所屬月份</div>
        <div class="meta-value">
          <input type="month" class="edit-input" value="${formatToIsoMonth(b.invoice_period)}"
            data-field="invoice_period" data-original="${escapeHtml(b.invoice_period||'')}"/>
        </div>
      </div>
      <div>
        <div class="meta-label">經辦人</div>
        <div class="meta-value">
          <select class="edit-input" data-field="operator" data-original="${escapeHtml(b.operator||'沈詩函')}">
            <option value="沈詩函" ${(!b.operator || b.operator === '沈詩函') ? 'selected' : ''}>沈詩函</option>
            <option value="許淑芳" ${b.operator === '許淑芳' ? 'selected' : ''}>許淑芳</option>
          </select>
        </div>
      </div>
      <div>
        <div class="meta-label">公司抬頭</div>
        <div class="meta-value">
          <select class="edit-input" data-field="buyer_title" data-original="${escapeHtml(b.buyer_title||'')}">
            <option value="" ${!b.buyer_title ? 'selected' : ''}>-- 請選擇 --</option>
            <option value="鴻允營造有限公司" ${b.buyer_title?.includes('鴻允') ? 'selected' : ''}>鴻允營造有限公司</option>
            <option value="鴻森鋼鐵有限公司" ${b.buyer_title?.includes('鴻森') ? 'selected' : ''}>鴻森鋼鐵有限公司</option>
          </select>
        </div>
      </div>
      <div>
        <div class="meta-label">付款方式</div>
        <div class="meta-value">
          <select class="edit-input" data-field="payment_method" data-original="${escapeHtml(b.payment_method||'')}">
            <option value="">-- 請選擇 --</option>
            <option value="支票付款" ${b.payment_method === '支票付款' ? 'selected' : ''}>支票付款</option>
            <option value="現金付款" ${b.payment_method === '現金付款' ? 'selected' : ''}>現金付款</option>
            <option value="匯款" ${b.payment_method === '匯款' ? 'selected' : ''}>匯款</option>
            <option value="零用金" ${b.payment_method === '零用金' ? 'selected' : ''}>零用金</option>
          </select>
        </div>
      </div>
      <div>
        <div class="meta-label">帳單合計</div>
        <div class="meta-value">
          <input type="number" class="edit-input mono" value="${b.summary?.total||0}"
            step="any" data-field="summary_total" data-original="${b.summary?.total||0}"/>
        </div>
      </div>
      <div>
        <div class="meta-label">供應商合計 <span style="font-size:0.7rem;color:var(--text-muted)">(帳單原始)</span></div>
        <div class="meta-value">
          <span class="mono" style="color:var(--accent);font-size:0.95rem">${(b.vendor_total||0).toLocaleString()}</span>
        </div>
      </div>
    </div>
    <datalist id="vendor-datalist">${vendorOpts}</datalist>
    <datalist id="${DATALIST_ID}">${globalProjects.map(p => `<option value="${p}">`).join('')}</datalist>
    <table class="data-table">
      <thead><tr>
        <th>日期</th><th>專案</th><th>品項</th><th>數量</th><th>單位</th><th>單價</th><th style="text-align:right">小計</th><th style="width:40px"></th>
      </tr></thead>
      <tbody id="items-tbody">${renderItemRows(b.items||[])}</tbody>
      <tfoot id="items-tfoot">
        <tr>
          <td colspan="5" style="text-align:right; font-weight:bold;">固定稅項：</td>
          <td><input type="number" class="edit-input mono" data-field="manualTax" placeholder="輸入稅金" style="width:80px"/></td>
          <td id="tax-subtotal" style="text-align:right; color:var(--warning); font-weight:bold;">0</td>
          <td></td>
        </tr>
        <tr>
          <td colspan="6" style="text-align:right; font-weight:bold; color:var(--accent);">系統試算總計：</td>
          <td id="grand-total" style="text-align:right; font-weight:bold; color:var(--accent);">0</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    <div class="add-item-bar">
      <button class="btn btn-add" onclick="addItem()">＋ 新增品項</button>
    </div>
    <div class="validation-bar" id="vbar"></div>
    <div class="editor-actions">
      <button class="btn btn-secondary" onclick="back()">取消</button>
      <button class="btn btn-secondary" onclick="openRawViewer('${b.batchId}')">${ICONS.gear} 修改映射</button>
      <button class="btn btn-secondary" onclick="saveChanges('${b.batchId}')">${ICONS.save} 暫存</button>
      <button class="btn btn-primary" onclick="confirmBatch(['${b.batchId}'])">${ICONS.send} 確認入帳</button>
    </div>`;

  bindEditorEvents();
  updateValidation();
}

function renderItemRows(items) {
  return items.map((it, i) => {
    const sub = (Number(it.quantity)||0) * (Number(it.unit_price)||0);
    const unk = !it.project || it.project === '無法判斷';
    return `<tr data-index="${i}">
      <td><input type="text" class="edit-input" placeholder="YYYY-MM-DD" value="${escapeHtml(it.date||'')}" data-field="date" data-original="${escapeHtml(it.date||'')}" data-index="${i}"/></td>
      <td><input type="text" class="edit-input project-input ${unk?'project-unknown':''}" list="${DATALIST_ID}" value="${escapeHtml(it.project||'')}" data-field="project" data-original="${escapeHtml(it.project||'')}" data-index="${i}" placeholder="選擇專案"/></td>
      <td><input type="text" class="edit-input" value="${escapeHtml(it.name||'')}" data-field="name" data-original="${escapeHtml(it.name||'')}" data-index="${i}" placeholder="品項名稱"/></td>
      <td><input type="number" class="edit-input" value="${it.quantity||0}" step="any" data-field="quantity" data-original="${it.quantity||0}" data-index="${i}"/></td>
      <td><input type="text" class="edit-input" value="${escapeHtml(it.unit||'')}" data-field="unit" data-original="${escapeHtml(it.unit||'')}" data-index="${i}" style="width:50px" placeholder="式"/></td>
      <td><input type="number" class="edit-input" value="${it.unit_price||0}" step="any" data-field="unit_price" data-original="${it.unit_price||0}" data-index="${i}"/></td>
      <td class="subtotal-cell" id="sub-${i}">${sub.toLocaleString()}</td>
      <td><button class="btn-delete" onclick="deleteItem(${i})" title="刪除此品項">✕</button></td>
    </tr>`;
  }).join('');
}

function addItem() {
  if (!currentBatch) return;
  if (!currentBatch.items) currentBatch.items = [];
  currentBatch.items.push({ date: '', project: '', name: '', quantity: 1, unit: '式', unit_price: 0, subtotal: 0 });
  document.getElementById('items-tbody').innerHTML = renderItemRows(currentBatch.items);
  bindEditorEvents();
  updateValidation();
}

function deleteItem(index) {
  if (!currentBatch?.items) return;
  currentBatch.items.splice(index, 1);
  document.getElementById('items-tbody').innerHTML = renderItemRows(currentBatch.items);
  bindEditorEvents();
  updateValidation();
}

function bindEditorEvents() {
  document.querySelectorAll('#editor-content .edit-input').forEach(el => {
    el.addEventListener('change', onFieldChange);
    el.addEventListener('input', onFieldChange);
  });
}

function onFieldChange(e) {
  const el = e.target;
  const field = el.dataset.field;
  const idx = el.dataset.index !== undefined ? parseInt(el.dataset.index) : -1;
  const numFields = ['quantity', 'unit_price', 'summary_total', 'manualTax'];
  const current = numFields.includes(field) ? Number(el.value) : el.value;

  if (field === 'vendor_name') currentBatch.vendor_name = current;
  else if (field === 'buyer_title') currentBatch.buyer_title = current;
  else if (field === 'payment_method') currentBatch.payment_method = current;
  else if (field === 'operator') currentBatch.operator = current;
  else if (field === 'invoice_period') currentBatch.invoice_period = current;
  else if (field === 'summary_total') {
    if (!currentBatch.summary) currentBatch.summary = {};
    currentBatch.summary.total = current;
  } else if (field === 'manualTax') {
    currentBatch.manualTax = current === '' ? undefined : Number(current);
    currentBatch.taxOverridden = current !== '';
  } else if (idx >= 0) {
    currentBatch.items[idx][field] = current;
  }

  if (['quantity', 'unit_price', 'manualTax'].includes(field)) {
    if (idx >= 0) {
      const it = currentBatch.items[idx];
      const sub = (Number(it.quantity)||0) * (Number(it.unit_price)||0);
      const cell = document.getElementById(`sub-${idx}`);
      if (cell) cell.textContent = sub.toLocaleString();
    }
  }

  if (field === 'project') {
    const unk = !current || current === '無法判斷';
    el.classList.toggle('project-unknown', unk);
  }

  updateValidation();
}

function updateValidation() {
  if (!currentBatch) return;
  const sys = (currentBatch.items || []).reduce((s, it) =>
    s + (Number(it.quantity)||0) * (Number(it.unit_price)||0), 0);
  const ven = currentBatch.summary?.total || 0;

  if (!currentBatch.taxOverridden) {
    currentBatch.manualTax = Math.round(sys * 0.05);
    const taxInput = document.querySelector('input[data-field="manualTax"]');
    if (taxInput && document.activeElement !== taxInput) taxInput.value = currentBatch.manualTax;
  }

  const tax = Number(currentBatch.manualTax) || 0;
  const totalWithTax = sys + tax;
  const tCell = document.getElementById('tax-subtotal');
  const gCell = document.getElementById('grand-total');
  if (tCell) tCell.textContent = tax.toLocaleString();
  if (gCell) gCell.textContent = totalWithTax.toLocaleString();

  const diff = totalWithTax - ven;
  const ok = Math.abs(diff) < 1;
  const bar = $('#vbar');
  if (bar) bar.innerHTML = `
    <div class="validation-item"><div class="val-label">未稅小計</div><div class="val-value">NT$ ${sys.toLocaleString()}</div></div>
    <div class="validation-item"><div class="val-label">系統試算 (含稅)</div><div class="val-value" style="color:var(--accent)">NT$ ${totalWithTax.toLocaleString()}</div></div>
    <div class="validation-item"><div class="val-label">帳單合計</div><div class="val-value">NT$ ${ven.toLocaleString()}</div></div>
    <div class="validation-item"><div class="val-label">差額</div><div class="val-value ${ok?'diff-ok':'diff-warning'}">${ok?'一致':`${diff>0?'+':''}${diff.toLocaleString()}`}</div></div>`;
}

// ===== 圖片預覽 =====

async function loadPreviewImages(batchId, containerSelector) {
  const container = $(containerSelector);
  container.innerHTML = '<div class="side-label">帳單原圖</div><p style="color:var(--text-muted);text-align:center;padding:40px">載入中...</p>';
  try {
    const res = await fetch(`/api/preview-images/${batchId}`);
    const images = await res.json();
    if (!images.length) {
      container.innerHTML = '<div class="side-label">帳單原圖</div><p style="color:var(--text-muted);text-align:center;padding:40px">無預覽圖片</p>';
      return;
    }
    const totalPages = images.length;
    const pageNav = totalPages > 1
      ? `<div class="page-nav"><button class="btn-page" onclick="changePage(-1)">◀</button><span id="page-indicator">1 / ${totalPages}</span><button class="btn-page" onclick="changePage(1)">▶</button></div>`
      : '';
    container.innerHTML = `
      <div class="side-label">帳單原圖 ${totalPages > 1 ? `(${totalPages} 頁)` : ''}</div>
      ${pageNav}
      <div class="preview-wrapper" id="preview-wrapper">
        ${images.map((url, i) => `<img src="${url}" alt="第 ${i+1} 頁" class="preview-img ${i === 0 ? 'active' : ''}" data-page="${i}" onclick="zoomImage(this.src)"/>`).join('')}
      </div>`;
    window._currentPage = 0;
    window._totalPages = totalPages;
  } catch (e) {
    container.innerHTML = '<div class="side-label">帳單原圖</div><p style="color:var(--text-muted);text-align:center;padding:40px">載入失敗</p>';
  }
}

function changePage(delta) {
  const next = window._currentPage + delta;
  if (next < 0 || next >= window._totalPages) return;
  window._currentPage = next;
  document.querySelectorAll('.preview-img').forEach(img => {
    img.classList.toggle('active', parseInt(img.dataset.page) === next);
  });
  const indicator = document.getElementById('page-indicator');
  if (indicator) indicator.textContent = `${next + 1} / ${window._totalPages}`;
}

function zoomImage(src) {
  $('#modal-content').innerHTML = `
    <div class="zoom-container"><img src="${src}" class="zoom-img" /></div>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="hideModal()">關閉</button></div>`;
  $('#modal').classList.remove('hidden');
}

// ===== 儲存 / 入帳 =====

async function saveChanges(id) {
  try {
    await fetch('/api/review/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(currentBatch) });
    showToast('已儲存修改', 'success');
  } catch { showToast('儲存失敗', 'error'); }
}

function confirmBatch(ids) {
  $('#modal-content').innerHTML = `
    <h3>確認入帳</h3><p>確定將 <strong>${ids.length}</strong> 筆帳單寫入？<br>將立即送出，無法撤銷。</p>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="hideModal()">取消</button>
    <button class="btn btn-primary" onclick='doConfirm(${JSON.stringify(ids)})'>${ICONS.send} 確定送出</button></div>`;
  $('#modal').classList.remove('hidden');
}

async function doConfirm(ids) {
  $('#modal-content').innerHTML = '<h3>寫入中...</h3><p style="color:var(--text-muted)">正在寫入，請稍候</p>';

  const savePromises = ids.map(id => {
    if (currentBatch?.batchId === id) {
      return fetch('/api/review/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(currentBatch) });
    }
    return Promise.resolve();
  });

  try {
    await Promise.all(savePromises);
    const res = await fetch('/api/review/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batchIds: ids }) });
    if (!res.ok) throw new Error();
    hideModal(); showToast(`已入帳 ${ids.length} 筆`, 'success'); back();
  } catch {
    hideModal(); showToast('入帳失敗', 'error');
  }
}

function deleteBatch(id) {
  $('#modal-content').innerHTML = `
    <h3>刪除帳單</h3><p>確定要刪除此帳單卡片？此操作無法復原。</p>
    <div class="modal-actions">
      <button class="btn btn-secondary" onclick="hideModal()">取消</button>
      <button class="btn btn-danger" onclick="doDeleteBatch('${id}')">確定刪除</button>
    </div>`;
  $('#modal').classList.remove('hidden');
}

async function doDeleteBatch(id) {
  hideModal();
  try {
    const res = await fetch('/api/review/' + id, { method: 'DELETE' });
    if (res.ok) { showToast('已刪除', 'success'); load(); }
    else throw new Error();
  } catch { showToast('刪除失敗', 'error'); }
}

function hideModal() { $('#modal').classList.add('hidden'); }

// ===== Toast =====

function showToast(msg, type = 'success') {
  const c = $('#toast-container');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.innerHTML = `${type === 'success' ? ICONS.check : ICONS.alert} ${msg}`;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2500);
  setTimeout(() => t.remove(), 3000);
}

// ===== 工具列按鈕 =====

async function syncVendorList() {
  const btn = $('#btn-sync-vendor');
  if (btn.disabled) return;
  btn.disabled = true;
  btn.innerHTML = '<span>⏳ 提取中...</span>';
  try {
    const res = await fetch('/api/review/sync-vendors', { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.status === 'success') {
      showToast(`供應商清單提取完成 (${data.count} 筆)`, 'success');
      load();
    } else throw new Error(data.error || '提取失敗');
  } catch (err) { showToast('供應商提取失敗: ' + err.message, 'error'); }
  finally { btn.disabled = false; btn.innerHTML = '<span>📦 提取供應商</span>'; }
}

async function syncProjectList() {
  const btn = $('#btn-sync-project');
  if (btn.disabled) return;
  btn.disabled = true;
  btn.innerHTML = '<span>⏳ 提取中...</span>';
  try {
    const res = await fetch('/api/review/sync-projects', { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.status === 'success') {
      showToast(`專案清單提取完成 (${data.count} 筆)`, 'success');
      load();
    } else throw new Error(data.error || '提取失敗');
  } catch (err) { showToast('專案提取失敗: ' + err.message, 'error'); }
  finally { btn.disabled = false; btn.innerHTML = '<span>🏗️ 提取專案</span>'; }
}

let scanPollInterval = null;
async function scanNas() {
  const btn = $('#btn-scan');
  if (btn.disabled) return;
  btn.disabled = true;
  btn.innerHTML = '<span>⏳ 啟動中...</span>';
  try {
    const res = await fetch('/api/review/scan', { method: 'POST' });
    const data = await res.json();
    if (data.status === 'no_path') {
      showToast('請先在左上方選擇帳期路徑', 'error');
      resetScanBtn();
      return;
    }
    if (data.status === 'empty') {
      showToast('未處置專區目前沒有新帳單', 'success');
      resetScanBtn();
      return;
    }
    if (data.status === 'started' || data.status === 'running') {
      showToast('🚀 AI 正在辨識帳單中，請耐心等待...', 'success');
      btn.innerHTML = '<span>⚙️ AI 辨識中...</span>';
      scanPollInterval = setInterval(checkScanStatus, 3000);
    }
  } catch { showToast('觸發掃描失敗', 'error'); resetScanBtn(); }
}

async function checkScanStatus() {
  try {
    const res = await fetch('/api/review/scan/status');
    const data = await res.json();
    if (!data.isRunning) {
      clearInterval(scanPollInterval);
      showToast('✨ 掃描完畢！', 'success');
      resetScanBtn();
      load();
    }
  } catch {}
}

function resetScanBtn() {
  const btn = $('#btn-scan');
  btn.disabled = false;
  btn.innerHTML = '<span>🔍 掃描</span>';
}
