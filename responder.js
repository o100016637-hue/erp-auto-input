/**
 * LINE 回覆模組 (Responder)
 * 統一管理所有 LINE 回覆訊息
 */
const axios = require('axios');
const config = require('./config');

const LINE_API = 'https://api.line.me/v2/bot/message';

async function reply(replyToken, text) {
  if (!replyToken) return;
  try {
    await axios.post(`${LINE_API}/reply`, {
      replyToken,
      messages: [{ type: 'text', text }],
    }, {
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.line.channelAccessToken}` },
    });
  } catch (err) {
    console.error('⚠️ LINE reply 失敗:', err.response?.data || err.message);
  }
}

async function push(userId, text) {
  if (!userId) { console.error('❌ push 失敗：未指定 userId'); return; }
  try {
    await axios.post(`${LINE_API}/push`, {
      to: userId,
      messages: [{ type: 'text', text }],
    }, {
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.line.channelAccessToken}` },
    });
  } catch (err) {
    console.error('❌ LINE push 失敗:', err.response?.data || err.message);
  }
}

async function replyReceived(replyToken) { return reply(replyToken, config.messages.received); }
async function replyUnsupported(replyToken) { return reply(replyToken, config.messages.unsupported); }
async function pushSuccess(userId, data) { return push(userId, config.messages.success(data)); }
async function pushWarning(userId, data) { return push(userId, config.messages.warning(data)); }
async function pushError(userId) { return push(userId, config.messages.error); }
async function pushBusy(userId) { return push(userId, config.messages.systemBusy); }

async function notifyAdmin(text) {
  const adminId = config.line.adminUserId;
  if (!adminId || adminId.startsWith('請在此')) { console.warn('⚠️ 管理員未設定'); return; }
  return push(adminId, `🔔 【系統管理通知】\n\n${text}`);
}

module.exports = { reply, push, replyReceived, replyUnsupported, pushSuccess, pushWarning, pushError, pushBusy, notifyAdmin };
