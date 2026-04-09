# 帳單自動辨識系統 — 專案開發規範

## 強制前置動作
當工作涉及本工作區時，**開始任何工作前必須先執行以下步驟**：
1. **先讀 `PROTECTED_MODULES.md`** — 了解受保護檔案清單與開發規範
2. **先讀 `SYSTEM_GUIDE.md`** — 了解系統架構、辨識規則三層結構、簡道雲 API 整合

## 寫代碼規則
1. **受保護檔案**（見 `PROTECTED_MODULES.md`）只允許 `replace_file_content` 或 `multi_replace_file_content` 做增量修改
2. **絕對禁止**使用 `write_to_file` + `Overwrite: true` 覆寫受保護檔案
3. **新功能必須建立獨立模組**，再到核心檔案中追加掛載

## 前端與後端資料同步規則（防回歸）
> 此規則源自 2026-04-05 的 Bug：審閱器前端計算的稅金（manualTax）未寫入後端，導致簡道雲收到空值。

1. **入帳前必須自動暫存**：`startUndo()`（確認入帳）函式中，必須先對所有待送出的 batch 執行 `PUT /api/review/:id`（暫存），然後才呼叫 `POST /api/review/confirm`。禁止直接跳過暫存步驟。
2. **前端計算值必須回寫**：凡是由前端 JavaScript 在記憶體中計算或修改的欄位（如 `manualTax`、`taxOverridden`），在設計時必須確保這些值會在「入帳確認」之前被持久化到後端 JSON 檔案中。
3. **新增前端欄位時的 Checklist**：每當新增一個由前端計算的欄位，必須同時確認：
   - [ ] `saveChanges()` 會把該欄位寫回後端
   - [ ] `startUndo()` 會在 confirm 前先觸發暫存
   - [ ] `jdy_writer.js` 的 `writeInvoice()` 會讀取並寫入該欄位
