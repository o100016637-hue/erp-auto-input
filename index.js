/**
 * 鴻允帳單自動辨識系統 — 主程式入口 (Main Entry)
 * 功能：
 * 1. 啟動審閱器 HTTP 伺服器 (Port 3456)
 * 2. 啟動帳單排程器 (18:00 批次辨識 + 08:30 審閱通知)
 */

require('dotenv').config();
const express = require('express');
const path = require('path');
const reviewRouter = require('./review_router');
const scheduler = require('./scheduler_invoice');

const app = express();
const PORT = parseInt(process.env.PORT || '3456');

// 靜態檔案支援
app.use(express.static(path.join(__dirname, 'public')));
app.use('/data/images', express.static(path.join(__dirname, 'data', 'images')));

// 掛載審閱器 API 路由
app.use(reviewRouter);

// 健康檢查端點
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log('\n' + '='.repeat(50));
  console.log('🚀 鴻允帳單自動辨識系統 已啟動！');
  console.log(`🖥️  審閱器：http://localhost:${PORT}/review`);
  console.log('='.repeat(50));

  // 啟動排程器
  scheduler.start();
});
