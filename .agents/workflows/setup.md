---
description: 一鍵初始化帳單辨識系統環境 — 自動安裝 Node.js 依賴、驗證環境、啟動系統
---

# 環境初始化工作流

// turbo-all

當使用者說「安裝」「初始化」「setup」或「安裝我需要的一切」時，依照以下步驟自動執行：

## 步驟一：確保 Node.js 已安裝

1. 檢查 Node.js 是否已安裝：
```
node --version
```

如果指令成功且版本 >= 18，跳到步驟二。

如果指令失敗（找不到 node），自動安裝 Node.js：

2. 先嘗試用 winget 安裝（Windows 內建套件管理器）：
```
winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
```

3. 安裝完成後，**必須刷新環境變數**才能在同一個終端機使用 node：
```
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
```

4. 再次驗證 Node.js 已安裝成功：
```
node --version; npm --version
```
如果仍然失敗，告訴使用者：「winget 安裝後可能需要**重新啟動 Antigravity**，然後再次輸入 /setup」。

## 安裝依賴

3. 在工作區根目錄執行 npm install：
```
npm install
```
確認輸出中有 `added` 且沒有 `ERR!`。如果有錯誤，顯示完整錯誤訊息並翻譯成中文，提供解決建議。

## 語法驗證

4. 對所有核心 .js 檔案執行語法檢查：
```
node --check config.js; node --check index.js; node --check scheduler_invoice.js; node --check review_router.js; node --check jdy_writer.js; node --check invoice_recognizer.js; node --check start_review.js; node --check jdy_client.js; node --check responder.js; node --check nas_manager.js; node --check validator.js; node --check feedback_learner.js; node --check review_store.js; node --check jdy_project_sync.js; node --check notifier.js; node --check error_handler.js; node --check pdf_converter.js; node --check invoice_structurizer.js; echo "ALL CHECKS PASSED"
```
如果任何檔案驗證失敗，顯示哪個檔案有問題並提供修復建議。

## 環境變數檢查

5. 確認 `.env` 檔案存在，使用 view_file 工具讀取 `.env`，確認以下關鍵變數都有值（不要顯示實際值，只確認非空）：
   - `JDY_API_KEY`
   - `OPENAI_API_KEY`
   - `LINE_CHANNEL_ACCESS_TOKEN`
   - `JDY_ENTRY_ID_INVOICE`
   - `NAS_INVOICE_BASE_PATH`

如果 `.env` 不存在，告訴使用者需要向原負責人索取。

## 啟動測試

6. 啟動審閱器伺服器進行測試：
```
node start_review.js
```
等待 3 秒後，用瀏覽器工具打開 `http://localhost:3456/review`，確認頁面標題為「帳單審閱系統」。

7. 確認測試通過後，終止測試伺服器。

## 完成報告

8. 輸出以下格式的報告：

```
✅ 環境初始化完成！

📋 檢查結果：
- Node.js 版本：vXX.XX.XX
- npm 版本：XX.XX.XX
- 依賴安裝：✅ XX 個套件
- 語法驗證：✅ 18/18 通過
- 環境變數：✅ 5/5 已設定
- 審閱器測試：✅ 頁面正常載入

🚀 啟動系統：
在終端機輸入 node index.js 即可啟動

📖 接下來請閱讀：
- SYSTEM_GUIDE.md — 了解系統架構
- PROTECTED_MODULES.md — 了解開發規範
```

9. 最後使用 view_file 讀取 `SYSTEM_GUIDE.md` 並向使用者簡要介紹系統架構。
