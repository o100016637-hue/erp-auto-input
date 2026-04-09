/**
 * 啟動審閱伺服器 (正式模式，無注入測試資料)
 */
require('dotenv').config();
const express = require('express');
const path = require('path');
const reviewRouter = require('./review_router');

const app = express();
const PORT = 3456;

// 靜態檔案支援
app.use(express.static(path.join(__dirname, 'public')));
app.use('/data/images', express.static(path.join(__dirname, 'data', 'images')));

// 掛載 API 路由
app.use(reviewRouter);

app.listen(PORT, () => {
  console.log(`\n===========================================`);
  console.log(`🚀 帳單審閱伺服器已啟動: http://localhost:${PORT}/review`);
  console.log(`📡 載入模式: 正式模式 (未注入測試資料)`);
  console.log(`===========================================\n`);
});
