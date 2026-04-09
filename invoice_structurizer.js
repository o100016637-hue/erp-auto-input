// LLM 結構化引擎 - 含回饋學習機制
const OpenAI = require('openai');
const config = require('./config');
const feedbackLearner = require('./feedback_learner');

const client = new OpenAI({ apiKey: config.openai.apiKey });

// 清理模型回傳為可解析 JSON
function safeParse(jsonText) {
  if (!jsonText) return null;
  let t = jsonText.trim();
  t = t.replace(/^```[a-zA-Z]*\n?|```$/g, '');
  t = t.replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(t);
  } catch (e) {
    console.error('[Structurizer] JSON parse failed:', e.message);
    return null;
  }
}

// 取得廠商的已知品項對應（格式化為文字）
function getKnownMappings(vendorName) {
  try {
    const rules = feedbackLearner.getRulesForVendor(vendorName);
    const mappings = Object.entries(rules.project_rules || {});
    if (mappings.length === 0) return '（無已知品項）';
    
    return mappings.map(([item, rule]) => `${item} -> ${rule.project}（${Math.round(rule.confidence * 100)}%準確率）`).join('\n');
  } catch (e) {
    console.error('[Structurizer] 讀取規則失敗:', e.message);
    return '（規則讀取失敗）';
  }
}

// 取得歷史修正案例（格式化為few-shot範例）
function getFewShotExamples(vendorName) {
  try {
    const examples = feedbackLearner.getFewShotExamples(vendorName, 10);
    if (examples.length === 0) return '（無歷史修正）';
    
    const formatted = examples.slice(-5).map(ex => {
      const corrections = ex.corrections.map(c => 
        `  - ${c.itemName}: ${c.fromProject || '空'} -> ${c.toProject}`
      ).join('\n');
      return `時間: ${ex.createdAt}\n修正:\n${corrections}`;
    }).join('\n---\n');
    
    return formatted;
  } catch (e) {
    console.error('[Structurizer] 讀取範例失敗:', e.message);
    return '（範例讀取失敗）';
  }
}

// 為每個品項加上專案建議
function enrichWithSuggestions(vendorName, items) {
  for (const item of items) {
    try {
      const suggestions = feedbackLearner.getProjectSuggestions(vendorName, item.name);
      item.projectSuggestions = suggestions.slice(0, 3).map(s => s.project);
    } catch (e) {
      item.projectSuggestions = [];
    }
  }
  return items;
}

/**
 * 將 OCR 純文字轉為結構化 JSON（含回饋學習）
 */
async function structurize(ocrText, vendorHint) {
  const vendorName = vendorHint || '未知廠商';
  
  // 讀取規則與範例
  const knownMappings = getKnownMappings(vendorName);
  const fewShotExamples = getFewShotExamples(vendorName);
  
  // 動態取得專案列表
  let projectList;
  try {
    projectList = feedbackLearner.getGlobalProjectList().join('、');
  } catch (e) {
    projectList = '春宜、鉅宣、牧林、南投車輛、回壽';
  }

  const prompt = `你是帳單結構化專家。根據提供的純文字，輸出 JSON。

輸出格式：
{
  "vendor_name": string,
  "invoice_period": string,
  "items": [{"project": string, "name": string, "quantity": number, "unit": string, "unit_price": number}],
  "summary": {"subtotal": number, "tax": number, "total": number},
  "confidence": number,
  "notes": string
}

【已知品項對應】（100%準確率，優先使用）
${knownMappings}

【歷史修正參考】（學習自用戶修正）
${fewShotExamples}

【可用專案列表】
${projectList}

廠商提示：${vendorHint || '無'}

 規則：
- 有重量欄位時，數量用重量（KG）；無重量時用原始數量
- 優先使用已知品項對應，其次參考歷史修正
- 無法判斷專案時填「115費用」（不是「無法判斷」）
- 「附清單」「扣和訂」「扣預訂」不是專案名
- quantity、unit_price、summary 內數值皆為 number
- 僅輸出 JSON，不要解釋

OCR 內容：
${ocrText}`;

  try {
    const res = await client.responses.create({
      model: config.openai.model || 'gpt-4o',
      input: prompt,
      max_output_tokens: config.openai.maxTokens,
      temperature: config.openai.temperature
    });

    if (res.usage) {
      console.log('[Structurizer] tokens:', res.usage);
    }

    let parsed = safeParse(res.output_text);
    
    if (parsed && parsed.items) {
      // 加上專案建議
      parsed.items = enrichWithSuggestions(vendorName, parsed.items);
      
      // 用規則庫覆蓋（規則優先於LLM猜測）
      const applyResult = feedbackLearner.applyRules(vendorName, parsed.items);
      if (applyResult.appliedCount > 0) {
        console.log(`[Structurizer] 規則覆蓋 ${applyResult.appliedCount} 筆`);
      }
    }
    
    return parsed;
  } catch (e) {
    console.error('[Structurizer] LLM呼叫失敗:', e.message);
    return null;
  }
}

module.exports = { structurize };
