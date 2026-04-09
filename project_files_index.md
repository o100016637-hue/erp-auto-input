# 專案檔案常駐對照清單 (File Index)

> [!NOTE]
> 本清單用於追蹤 `Automatic_ ERP_ payment request input plan` 專案的核心與修改過的檔案，確保外英內中的命名規範。

| 本機檔案 | 檔案屬性 | 中文名稱 | 詳細說明 | 最後更新時間 |
| :--- | :--- | :--- | :--- | :--- |
| [package.json](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/package.json) | 設定檔 | npm 設定檔 | 儲存專案的依賴套件（將新增 Anthropic SDK） | 今日 |
| [config.js](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/config.js) | 設定檔 | 全域設定檔 | 負責管理各 API Keys 與系統設定參數 | 今日 |
| [invoice_recognizer.js](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/invoice_recognizer.js) | 永久核心檔 | 帳單辨識引擎 | 負責影像前處理、調用 API 進行兩階段抽取 | 今日 |
| [scheduler_invoice.js](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/scheduler_invoice.js) | 永久核心檔 | 帳單排程管理器 | 負責控制 NAS 檔案掃描、辨識呼叫與佇列分配 | 今日 |
| [validator.js](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/validator.js) | 永久核心檔 | 三道驗算引擎 | 執行數字小計比對與容錯計算 | 今日 |
| [data/vendor_prompts.json](file:///d:/my%20ai/Automatic_%20ERP_%20payment%20request%20input%20plan/data/vendor_prompts.json) | 設定檔 | 廠商專屬規則 | 定義各廠商版面的 `column_order` 與特徵 | 今日 |
