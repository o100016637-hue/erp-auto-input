/**
 * 查詢「采购对账单」和「采购对账单明细」的完整欄位結構
 */
const API_KEY = 'QsyPfmng0dt4k8jAYEgaWOGoC7Kjt4l9';
const BASE = 'https://api.jiandaoyun.com/api/v5';
const APP_ID = '68a0864f7bd29000b406d706';

async function api(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function main() {
  // 采购对账单 (主表)
  console.log('📋 采购对账单 — 欄位結構');
  console.log('='.repeat(60));
  const w1 = await api(`${BASE}/app/entry/widget/list`, { app_id: APP_ID, entry_id: '68ad5e96daa77c2f552a81a0' });
  (w1.widgets || []).forEach(w => {
    const sub = w.type === 'subform' ? ' 🔗子表' : '';
    console.log(`  [${w.type}] ${w.label} → ${w.name}${sub}`);
  });

  // 采购对账单明细 (明細子表)
  console.log('\n\n📋 采购对账单明细 — 欄位結構');
  console.log('='.repeat(60));
  const w2 = await api(`${BASE}/app/entry/widget/list`, { app_id: APP_ID, entry_id: '68ad5faf08bcc67d09cdd0dd' });
  (w2.widgets || []).forEach(w => {
    console.log(`  [${w.type}] ${w.label} → ${w.name}`);
  });

  // 供应商信息
  console.log('\n\n📋 供应商信息 — 欄位結構');
  console.log('='.repeat(60));  
  const w3 = await api(`${BASE}/app/entry/widget/list`, { app_id: APP_ID, entry_id: '68ad5e9089ea6007347e8ffc' });
  (w3.widgets || []).forEach(w => {
    console.log(`  [${w.type}] ${w.label} → ${w.name}`);
  });

  // 查看采购对账单是否有現有數據（了解實際欄位值格式）
  console.log('\n\n📋 采购对账单 — 範例數據');
  console.log('='.repeat(60));
  const d1 = await api(`${BASE}/app/entry/data/list`, { app_id: APP_ID, entry_id: '68ad5e96daa77c2f552a81a0', limit: 1 });
  console.log(JSON.stringify(d1, null, 2).substring(0, 2000));
}

main().catch(console.error);
