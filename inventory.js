<<<REASON>>>素材の追加やレシピ解放などのインベントリ関連の変動が発生した際、即時強制的にオートセーブが走るようにするため。<<<END_PATCH>>>
<<<SEARCH>>>
// 素材・倉庫・インベントリ・ドロップ管理 (inventory.js)
const ITEM_MASTER = {
  herb: { name: '薬草', desc: '回復効果のある一般的な草', icon: '🌿' },
  iron_ore: { name: '鉄鉱石', desc: '武具や家具の材料となる鉱石', icon: '🪨' },
  magic_stone: { name: '魔導石', desc: '魔力を帯びた澄んだ鉱石', icon: '💎' },
  beast_skin: { name: '獣の皮', desc: 'しなやかで丈夫な獣の皮', icon: '📜' },
  gold_ore: { name: '金鉱石', desc: '黄金色に輝く貴重な鉱物', icon: '🪙' },
  dragon_scale: { name: '竜の鱗', desc: '強靭な硬さを誇る古代竜の鱗', icon: '🛡️' },
  starlight_shard: { name: '星くずの破片', desc: '神秘的な輝きを放つ星の欠片', icon: '⭐' }
};

let materials = {};
let unlockedRecipes = [];
let recipeLevels = {};

function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    return true;
  }
  return false;
}

function grantBattleLoot(stageNum, floorNum, isBoss) {
  const lootList = [];
  const chance = isBoss ? 0.9 : 0.35;
  if (Math.random() < chance) {
    const keys = Object.keys(ITEM_MASTER);
    let key = keys[0];
    if (stageNum <= 2) key = Math.random() < 0.6 ? 'herb' : 'iron_ore';
    else if (stageNum <= 4) key = Math.random() < 0.5 ? 'iron_ore' : 'beast_skin';
    else if (stageNum <= 6) key = Math.random() < 0.5 ? 'magic_stone' : 'gold_ore';
    else if (stageNum <= 8) key = Math.random() < 0.5 ? 'gold_ore' : 'dragon_scale';
    else key = Math.random() < 0.5 ? 'dragon_scale' : 'starlight_shard';

    const count = isBoss ? Math.floor(Math.random() * 2) + 2 : 1;
    addMaterial(key, count);
    const item = ITEM_MASTER[key];
    lootList.push(`${item.icon}${item.name}×${count}`);
  }
  return lootList;
}

function getTavernRecipeBonus() {
  return { goldPct: 0, expPct: 0, atkPct: 0, hpPct: 0, extraGps: 0 };
}

function renderTavernRecipesSection() {
  // 酒場レシピ枠描画用の互換関数
}

function renderBag() {
  const container = document.getElementById('bag-materials-list');
  if (!container) return;

  if (!materials || typeof materials !== 'object') materials = {};
  const entries = Object.entries(materials).filter(([_, qty]) => Number(qty) > 0);

  if (entries.length === 0) {
    container.innerHTML = '<div style="color:#94a3b8;text-align:center;padding:24px;font-size:12px;">所持している素材はありません。バトルで敵を倒すとドロップします！</div>';
    return;
  }

  container.innerHTML = `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">` +
    entries.map(([id, qty]) => {
      const item = ITEM_MASTER[id] || { name: id, desc: '素材', icon: '📦' };
      return `
        <div style="border:1.5px solid #cbd5e1;background:#ffffff;border-radius:10px;padding:10px;display:flex;align-items:center;gap:10px;">
          <div style="font-size:24px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">${item.icon}</div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:12px;font-weight:bold;color:#1e293b;display:flex;justify-content:space-between;align-items:center;">
              <span>${item.name}</span>
              <span style="font-size:13px;color:#0284c7;font-weight:900;">×${qty}</span>
            </div>
            <div style="font-size:10px;color:#64748b;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.desc}</div>
          </div>
        </div>
      `;
    }).join('') +
  `</div>`;
}

<<<REPLACE>>>
function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    return true;
  }
  return false;
}
<<<END_PATCH>>>