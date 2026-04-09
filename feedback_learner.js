/**
 * 回饋學習引擎 - 從修正記錄中學習專案分配規則
 * 使用原子寫入確保資料一致性
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const RULES_FILE = path.join(DATA_DIR, 'rules.json');
const EXAMPLES_FILE = path.join(DATA_DIR, 'examples.json');
const FIFO_LIMIT = 20;
const RULE_THRESHOLD = 3;

// 確保資料目錄存在
function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
}

// 原子寫入：先寫.tmp再rename
function atomicWrite(filePath, data) {
    const tmpPath = filePath + '.tmp';
    const jsonStr = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, jsonStr, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

// 安全讀取JSON
function safeReadJson(filePath, defaultVal) {
    try {
        if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(content);
        }
    } catch (err) {
        console.error(`[feedback_learner] 讀取失敗 ${filePath}:`, err.message);
    }
    return defaultVal;
}

// 初始化資料檔
function initDataFiles() {
    ensureDataDir();
    if (!fs.existsSync(RULES_FILE)) {
        atomicWrite(RULES_FILE, {
            vendor_rules: {},
            global_project_list: ['春宜', '鉅宣', '牧林', '南投車輛', '回壽'],
            last_updated: new Date().toISOString()
        });
    }
    if (!fs.existsSync(EXAMPLES_FILE)) {
        atomicWrite(EXAMPLES_FILE, []);
    }
}

// 計算品項唯一識別碼
function getItemHash(item) {
    return crypto.createHash('md5')
        .update(`${item.project || ''}|${item.name || ''}`)
        .digest('hex')
        .substring(0, 8);
}

// 比對兩組品項找出差異
function diffItems(originalItems, correctedItems) {
    const corrections = [];
    const origMap = new Map((originalItems || []).map(i => [i.name, i]));
    
    for (const corrected of (correctedItems || [])) {
        const original = origMap.get(corrected.name);
        if (original && original.project !== corrected.project) {
            corrections.push({
                itemName: corrected.name,
                fromProject: original.project || null,
                toProject: corrected.project,
                timestamp: new Date().toISOString()
            });
        }
    }
    return corrections;
}

/**
 * 記錄修正並學習規則
 * @param {string} vendorName - 廠商名稱
 * @param {Array} originalItems - 原始品項陣列
 * @param {Array} correctedItems - 修正後品項陣列
 * @returns {Object} 修正統計與規則更新結果
 */
function recordCorrection(vendorName, originalItems, correctedItems) {
    initDataFiles();
    const corrections = diffItems(originalItems, correctedItems);
    
    if (corrections.length === 0) {
        return { success: true, correctionsCount: 0, ruleUpdated: false };
    }
    
    // 更新examples.json (FIFO)
    const examples = safeReadJson(EXAMPLES_FILE, []);
    const newExample = {
        id: crypto.randomUUID(),
        vendorName,
        corrections,
        createdAt: new Date().toISOString()
    };
    
    // 新增後維持FIFO上限
    const trimmedExamples = [...examples, newExample].slice(-FIFO_LIMIT);
    atomicWrite(EXAMPLES_FILE, trimmedExamples);
    
    // 檢查是否需寫入rules.json
    const ruleUpdateResult = updateRulesFromExamples(vendorName, trimmedExamples);
    
    return {
        success: true,
        correctionsCount: corrections.length,
        corrections,
        ruleUpdated: ruleUpdateResult.updated,
        ruleSource: ruleUpdateResult.source
    };
}

// 從examples更新rules.json
function updateRulesFromExamples(vendorName, allExamples) {
    const vendorExamples = allExamples.filter(e => e.vendorName === vendorName);
    const rules = safeReadJson(RULES_FILE, { vendor_rules: {}, global_project_list: [], last_updated: null });
    
    // 統計同品項→同專案的修正次數
    const itemProjectCounts = {};
    for (const example of vendorExamples) {
        for (const corr of example.corrections) {
            const key = `${corr.itemName}|${corr.toProject}`;
            itemProjectCounts[key] = (itemProjectCounts[key] || 0) + 1;
        }
    }
    
    // 初始化廠商規則
    if (!rules.vendor_rules[vendorName]) {
        rules.vendor_rules[vendorName] = { project_rules: {}, last_updated: null };
    }
    
    let updated = false;
    for (const [key, count] of Object.entries(itemProjectCounts)) {
        if (count >= RULE_THRESHOLD) {
            const [itemName, projectName] = key.split('|');
            if (!rules.vendor_rules[vendorName].project_rules[itemName] ||
                rules.vendor_rules[vendorName].project_rules[itemName].project !== projectName) {
                rules.vendor_rules[vendorName].project_rules[itemName] = {
                    project: projectName,
                    confidence: Math.min(count / 10, 1),
                    count,
                    learnedFrom: 'correction'
                };
                updated = true;
            }
        }
    }
    
    if (updated) {
        rules.vendor_rules[vendorName].last_updated = new Date().toISOString();
        rules.last_updated = new Date().toISOString();
        atomicWrite(RULES_FILE, rules);
    }
    
    return { updated, source: 'correction' };
}

/**
 * 取得廠商的專案規則
 * @param {string} vendorName - 廠商名稱
 * @returns {Object} 廠商規則
 */
function getRulesForVendor(vendorName) {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, { vendor_rules: {} });
    return rules.vendor_rules[vendorName] || { project_rules: {} };
}

/**
 * 取得few-shot學習範例
 * @param {string} vendorName - 廠商名稱
 * @param {number} limit - 最大回傳筆數
 * @returns {Array} 範例陣列
 */
function getFewShotExamples(vendorName, limit = 20) {
    initDataFiles();
    const examples = safeReadJson(EXAMPLES_FILE, []);
    return examples
        .filter(e => e.vendorName === vendorName)
        .slice(-limit);
}

/**
 * 套用規則覆蓋品項的專案
 * @param {string} vendorName - 廠商名稱
 * @param {Array} items - 品項陣列
 * @returns {Object} 套用結果
 */
function applyRules(vendorName, items) {
    initDataFiles();
    const vendorRules = getRulesForVendor(vendorName);
    const rulesMap = vendorRules.project_rules || {};
    const applied = [];
    const unchanged = [];
    
    for (const item of (items || [])) {
        const rule = rulesMap[item.name];
        if (rule) {
            applied.push({
                itemName: item.name,
                originalProject: item.project,
                appliedProject: rule.project,
                confidence: rule.confidence
            });
            item.project = rule.project;
            unchanged.push(item);
        } else {
            unchanged.push(item);
        }
    }
    
    return {
        success: true,
        appliedCount: applied.length,
        unchangedCount: unchanged.length - applied.length,
        applied,
        items
    };
}

/**
 * 取得品項的專案建議
 * @param {string} vendorName - 廠商名稱
 * @param {string} itemName - 品項名稱
 * @returns {Array} 建議列表含置信度
 */
function getProjectSuggestions(vendorName, itemName) {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, {});
    const examples = safeReadJson(EXAMPLES_FILE, []);
    const suggestions = [];
    const seenProjects = new Set();
    
    // 從規則取得高置信度建議
    const vendorRules = rules.vendor_rules?.[vendorName]?.project_rules?.[itemName];
    if (vendorRules) {
        suggestions.push({
            project: vendorRules.project,
            confidence: vendorRules.confidence,
            source: 'rule'
        });
        seenProjects.add(vendorRules.project);
    }
    
    // 從examples統計該品項被修正到各專案的頻率
    const projectCounts = {};
    const vendorExamples = examples.filter(e => e.vendorName === vendorName);
    for (const ex of vendorExamples) {
        for (const corr of ex.corrections) {
            if (corr.itemName === itemName) {
                projectCounts[corr.toProject] = (projectCounts[corr.toProject] || 0) + 1;
            }
        }
    }
    
    const totalCorrections = Object.values(projectCounts).reduce((a, b) => a + b, 0);
    for (const [project, count] of Object.entries(projectCounts)) {
        if (!seenProjects.has(project)) {
            suggestions.push({
                project,
                confidence: totalCorrections > 0 ? count / totalCorrections : 0,
                source: 'examples'
            });
        }
    }
    
    // 按置信度排序
    suggestions.sort((a, b) => b.confidence - a.confidence);
    
    return suggestions.slice(0, 5);
}

/**
 * 取得全域專案列表
 * @returns {Array} 專案名稱陣列
 */
function getGlobalProjectList() {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, { global_project_list: [] });
    return rules.global_project_list || [];
}

/**
 * 取得專案對應清單（含 jdyTitle / jdyId）
 */
function getProjectMapping() {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, {});
    return rules.project_mapping || [];
}

/**
 * 取得供應商對應清單（含 jdyId）
 */
function getVendorList() {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, {});
    return rules.vendor_mapping || [];
}

/**
 * 手動新增專案到全域列表
 * @param {string} projectName - 專案名稱
 */
function addGlobalProject(projectName) {
    initDataFiles();
    const rules = safeReadJson(RULES_FILE, { global_project_list: [] });
    if (!rules.global_project_list.includes(projectName)) {
        rules.global_project_list.push(projectName);
        rules.last_updated = new Date().toISOString();
        atomicWrite(RULES_FILE, rules);
    }
}

/**
 * 清除廠商的所有學習資料
 * @param {string} vendorName - 廠商名稱
 */
function clearVendorData(vendorName) {
    initDataFiles();
    const examples = safeReadJson(EXAMPLES_FILE, []);
    const filteredExamples = examples.filter(e => e.vendorName !== vendorName);
    atomicWrite(EXAMPLES_FILE, filteredExamples);
    
    const rules = safeReadJson(RULES_FILE, { vendor_rules: {} });
    if (rules.vendor_rules[vendorName]) {
        delete rules.vendor_rules[vendorName];
        rules.last_updated = new Date().toISOString();
        atomicWrite(RULES_FILE, rules);
    }
}

// 初始化
initDataFiles();

module.exports = {
    recordCorrection,
    getRulesForVendor,
    getFewShotExamples,
    applyRules,
    getProjectSuggestions,
    getGlobalProjectList,
    getProjectMapping,
    getVendorList,
    addGlobalProject,
    clearVendorData
};
