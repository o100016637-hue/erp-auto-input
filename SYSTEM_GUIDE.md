# 🧾 鴻允帳單自動辨識系統 — 系統架構指南

## 系統概述

本系統自動化營造公司的帳單處理流程：

```
廠商帳單 PDF（存放於 NAS Z:\）
    ↓ 18:00 排程批次掃描
GPT-4o Vision 辨識（轉為結構化 JSON）
    ↓ 自動套用辨識規則
人工審閱確認（http://localhost:3456/review）
    ↓ 修正後回饋學習
自動寫入簡道雲 ERP（采購對帳單 主表 + 明細）
```

---

## 辨識規則三層架構

```
┌─────────────────────────────────────────┐
│ 1️⃣ 專屬辨識規則 (layout_description)     │ ← 給 GPT-4o 的 Prompt 讀圖指引
│    + known_products                       │ ← 手寫品名比對清單
├─────────────────────────────────────────┤
│ 2️⃣ 後處理自動套用規則 (auto_rules)        │ ← 程式邏輯，不進 Prompt
│    - fixed_project：固定專案名稱          │
│    - project_mapping：模糊比對→正確專案    │
├─────────────────────────────────────────┤
│ 3️⃣ 學習規則 (feedbackLearner)            │ ← 從人工修正中自動學習
└─────────────────────────────────────────┘
```

### 第 1 層：廠商專屬辨識規則

儲存在 `data/vendor_prompts.json`，每家廠商一個 key：

```json
{
  "上鋒": {
    "layout_description": "手寫出貨帳本，右上角有「銘 ○○○ 先生」...",
    "known_products": ["台泥", "無收縮水泥", "NS黏著劑", ...],
    "auto_rules": {
      "project_mapping": [
        { "keywords": ["北斗", "奕隆"], "project": "LTS-奕隆(大安段)-11311" }
      ]
    }
  }
}
```

### 第 2 層：後處理自動規則

在 `scheduler_invoice.js` 的 `processSingleFile()` 中套用。GPT-4o 辨識完成後，程式根據 `auto_rules` 自動修正專案名稱。

### 第 3 層：回饋學習

使用者在審閱器中修正 AI 辨識錯誤 → 點擊確認入帳 → `feedback_learner.js` 自動記錄修正模式到 `data/rules.json`。下次同一廠商的同類錯誤會自動套用學習規則。

---

## 核心檔案說明

| 檔案 | 功能 |
|---|---|
| `index.js` | 主入口（啟動審閱器 HTTP 伺服器 + 排程器） |
| `scheduler_invoice.js` | 排程管理器（18:00 批次辨識、08:30 通知、月初通知） |
| `invoice_recognizer.js` | GPT-4o Vision 辨識引擎（多頁容錯 + 供應商清單注入） |
| `jdy_writer.js` | 寫入簡道雲（主表 + 明細 + 附件上傳） |
| `jdy_client.js` | 簡道雲 V5 API 封裝（查詢、新建、附件） |
| `jdy_project_sync.js` | 同步簡道雲專案/供應商清單到 rules.json |
| `review_router.js` | 審閱器 API（GET/PUT/DELETE/POST confirm） |
| `review_store.js` | 審閱資料 JSON 檔案存取 |
| `feedback_learner.js` | 回饋學習引擎（記錄修正、產生規則、套用規則） |
| `validator.js` | 三道驗算（品項加總、稅金偵測、total比對） |
| `nas_manager.js` | NAS 檔案管理（未處置/已處置目錄） |
| `config.js` | 統一設定管理 |
| `responder.js` | LINE 推播工具 |

---

## 啟動方式

```bash
# 安裝依賴（首次使用）
npm install

# 方式一：完整啟動（審閱器 + 所有排程）
node index.js

# 方式二：僅啟動審閱器（不跑排程）
node start_review.js
```

瀏覽器開啟：`http://localhost:3456/review`

---

## NAS 帳單路徑結構

```
Z:\08.行政會計出納\05.電子帳單\
├── 115年\
│   ├── 115.1月\
│   │   ├── 未處置\    ← 排程掃描這裡
│   │   └── 已處置\    ← 辨識後自動搬到這裡
│   ├── 115.2月\
│   └── ...
```

---

## 訓練新廠商的步驟

1. 在 `data/vendor_prompts.json` 新增廠商 key
2. 寫入 `layout_description`（帳單版面特徵描述）
3. 若有手寫帳單，加入 `known_products` 清單
4. 設定 `auto_rules`（固定專案、地址映射）
5. 掃描帳單到 NAS 未處置目錄
6. 手動觸發或等 18:00 自動辨識
7. 在審閱器中修正結果 → 系統自動學習
