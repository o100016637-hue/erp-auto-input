# 🚀 鴻允帳單自動辨識系統

> 自動化營造公司合作廠商帳單辨識 → 審閱 → 寫入簡道雲 ERP

## 快速開始（給接手同事）

### 你需要的東西
- **Antigravity**（Google DeepMind AI 編碼助手）
- **NAS Z:\\ 磁碟機** 存取權限（帳單掃描用）

### 兩步上手

**① 用 Antigravity 打開這個資料夾**

**② 在 Antigravity 對話框輸入：**
```
/setup
```
或是直接說：「安裝我需要的一切」

> AI 會自動幫你安裝 Node.js、安裝所有依賴、驗證環境、測試系統，全程不需要你手動輸入任何指令。

### 安裝與啟動（逐步教學）

**步驟 1**：打開 Windows 的 **PowerShell**（在開始選單搜尋「PowerShell」）

**步驟 2**：輸入以下指令，切換到專案目錄：
```
cd "這裡填你放專案的完整路徑"
```
例如：`cd "d:\my ai\Automatic_ ERP_ payment request input plan"`

**步驟 3**：安裝程式需要的套件（**只有第一次需要**，之後就不用了）：
```
npm install
```
> 💡 這條指令會根據 `package.json` 的清單，從網路下載程式運行所需要的 8 個外部套件到 `node_modules/` 資料夾。過程約 30 秒，看到 `added XX packages` 就代表成功。

**步驟 4**：啟動系統：
```
node index.js
```
> 💡 這條指令是啟動整個帳單辨識系統。看到「🚀 鴻允帳單自動辨識系統 已啟動！」就代表成功。**不要關閉這個視窗**，關掉就等於關閉系統。

**步驟 5**：打開瀏覽器，輸入以下網址：
```
http://localhost:3456/review
```

看到「帳單審閱系統」介面就代表一切正常，可以開始工作了。

---

## 📖 文件導覽

| 文件 | 內容 |
|---|---|
| [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md) | 系統架構、辨識規則三層結構、訓練新廠商步驟 |
| [PROTECTED_MODULES.md](PROTECTED_MODULES.md) | 受保護檔案清單、開發規範、Widget ID 速查 |
| `.agents/rules.md` | AI 開發規範（Antigravity 自動讀取） |
| `.agents/workflows/` | 工作流定義（/my-gm 審閱、/opencode-expert 編碼） |

---

## 🔑 環境變數

所有 API 金鑰在 `.env` 中，包含：
- `JDY_API_KEY` — 簡道雲 API
- `OPENAI_API_KEY` — GPT-4o Vision 帳單辨識
- `LINE_CHANNEL_ACCESS_TOKEN` — LINE 通知推播
- `NAS_INVOICE_BASE_PATH` — NAS 帳單根目錄

---

## 📋 日常操作

### 訓練新廠商
1. 編輯 `data/vendor_prompts.json` → 新增廠商規則
2. 將帳單放入 NAS 未處置目錄
3. 啟動系統等 18:00 自動辨識，或手動觸發
4. 在審閱器中修正 → 系統自動學習

### 同步簡道雲清單
在審閱器頂部點擊「📦 提取供應商對照清單」或「🏗️ 提取專案名稱對照清單」

### 確認入帳
在審閱器中逐筆確認後點擊「✅ 確認入帳」→ 自動寫入簡道雲
