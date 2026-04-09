# 🛡️ 帳單辨識系統 — 模組保護與開發規範

> [!CAUTION]
> **此文件為必讀規範。** 任何 AI Agent 在修改本專案的程式碼前，**必須先閱讀此文件**。

---

## 一、受保護核心模組

以下檔案**絕對禁止覆寫或重新生成**：

| 檔案 | 功能 | 保護等級 |
|:---|:---|:---:|
| `index.js` | 系統入口（審閱器 + 排程） | 🔴 禁止覆寫 |
| `scheduler_invoice.js` | 排程管理器（批次辨識 + 通知） | 🔴 禁止覆寫 |
| `jdy_client.js` | 簡道雲 API 底層封裝 | 🔴 禁止覆寫 |
| `jdy_writer.js` | 簡道雲寫入邏輯（主表+明細） | 🔴 禁止覆寫 |
| `invoice_recognizer.js` | GPT-4o Vision 辨識引擎 | 🔴 禁止覆寫 |
| `review_router.js` | 審閱器 API 路由 | 🔴 禁止覆寫 |
| `config.js` | 環境變數統一管理 | 🟡 僅允許追加 |
| `responder.js` | LINE 回覆工具函數 | 🟡 僅允許追加 |
| `.env` | 環境變數 | 🟡 僅允許追加 |

### ⚠️ 保護規則

1. **禁止覆寫 (🔴)**：不可用 `write_to_file` 覆蓋，只能用 `replace_file_content` 或 `multi_replace_file_content` 做增量修改
2. **僅允許追加 (🟡)**：只能在現有內容末尾或指定區塊中新增內容，不可刪除或重寫現有內容
3. **修改後必須驗證**：執行 `node --check <filename>` 確認語法正確

---

## 二、新功能開發規範

### 正確做法

```
✅ 正確：建立獨立的功能模組檔案，然後在 scheduler_invoice.js / review_router.js 中「追加」掛載
❌ 錯誤：覆寫 scheduler_invoice.js 或 review_router.js 來加入新功能
```

### 新增廠商辨識規則（最常做的操作）

1. 編輯 `data/vendor_prompts.json`
2. 為新廠商建立區段，包含：
   - `layout_description`：告訴 GPT-4o 這家帳單長什麼樣
   - `known_products`：已知商品清單（手寫辨識用）
   - `auto_rules.project_mapping`：地址 → 專案的關鍵字映射
   - `auto_rules.fixed_project`：固定專案名稱（如氣體焊材）
3. 不需要改任何 .js 檔案

---

## 三、終端機操作安全規範

### 🚫 絕對禁止的指令

```powershell
# ❌ 禁止 — 會殺掉所有 Node 進程
Stop-Process -Name "node" -Force
taskkill /IM node.exe /F
```

### ✅ 正確的做法：僅終止特定 Port 的進程

```powershell
# ✅ 正確 — 精確終止 Port 3456 的進程
$pid = (Get-NetTCPConnection -LocalPort 3456 -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique
if ($pid) { Stop-Process -Id $pid -Force }
```

---

## 四、簡道雲 Widget ID 速查

### 明細表欄位

| 欄位 | Widget ID |
|---|---|
| 关联工程 | `_widget_1756192687488` |
| 工程编号 | `_widget_1756192687489` |
| 工程名称 | `_widget_1756192687490` |
| 日期 | `_widget_1756192687491` |
| 商品名称 | `_widget_1756192687492` |
| 数量 | `_widget_1756192687493` |
| 单价 | `_widget_1756192687494` |
| 单位 | `_widget_1756192687495` |
| 总价 | `_widget_1756192687496` |

### 主表欄位

| 欄位 | Widget ID |
|---|---|
| 采购对账单编号 | `_widget_1756181266215` |
| 供應商名稱(明細) | `_widget_1756199985460` |

### 專案表欄位

| 欄位 | Widget ID |
|---|---|
| 工程編號 (GC碼) | `_widget_1755768851825` |
| 標題 | `_widget_1755768851827` |
| 是否結案 | `_widget_1763110746277` |

### Entry ID

| 表單 | Entry ID |
|---|---|
| 采购对账单 | `68ad5e96daa77c2f552a81a0` |
| 采购对账单明细 | `68ad5faf08bcc67d09cdd0dd` |
| 供应商信息 | `68ad5e9089ea6007347e8ffc` |
| 專案表 | `68a08653b3f436e1382e33d3` |
