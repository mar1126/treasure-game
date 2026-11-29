// 素材・倉庫・酒場メニュー開発・アーティファクト統合管理 (inventory.js)
const ITEM_MASTER = {
  herb: { name: '薬草', desc: '回復効果のある一般的な草', icon: '🌿' },
  iron_ore: { name: '鉄鉱石', desc: '武具や家具の材料となる鉱石', icon: '🪨' },
  magic_stone: { name: '魔導石', desc: '魔力を帯びた澄んだ鉱石', icon: '💎' },
  beast_skin: { name: '獣の皮', desc: 'しなやかで丈夫な獣の皮', icon: '📜' },
  gold_ore: { name: '金鉱石', desc: '黄金色に輝く貴重な鉱物', icon: '🪙' },
  dragon_scale: { name: '竜の鱗', desc: '強靭な硬さを誇る古代竜の鱗', icon: '🛡️' },
  starlight_shard: { name: '星くずの破片', desc: '神秘的な輝きを放つ星の欠片', icon: '⭐' }
};

const TAVERN_RECIPES = [
  {
    id: 'herb_soup',
    name: '薬草の特製スープ',
    icon: '🍲',
    desc: '冒険者の疲れを癒やす定番料理',
    unlockGold: 150,
    unlockMats: { herb: 3 },
    baseGps: 12,
    bonusType: 'hpPct',
    bonusPerLv: 4,
    bonusLabel: '味方最大HP'
  },
  {
    id: 'beast_steak',
    name: '香草焼きビーストステーキ',
    icon: '🥩',
    desc: '闘志を高める豪快な肉料理',
    unlockGold: 500,
    unlockMats: { beast_skin: 3, herb: 2 },
    baseGps: 35,
    bonusType: 'atkPct',
    bonusPerLv: 4,
    bonusLabel: '味方攻撃力'
  },
  {
    id: 'golden_ale',
    name: '黄金鉱脈エール',
    icon: '🍺',
    desc: '商人の財布の紐が緩む幻の美酒',
    unlockGold: 1800,
    unlockMats: { gold_ore: 2, magic_stone: 2 },
    baseGps: 95,
    bonusType: 'goldPct',
    bonusPerLv: 6,
    bonusLabel: '戦闘獲得G'
  },
  {
    id: 'starlight_parfait',
    name: '星くずの魔導パフェ',
    icon: '🍨',
    desc: '魔力と経験の吸収効率を高める甘味',
    unlockGold: 5000,
    unlockMats: { starlight_shard: 2, magic_stone: 3 },
    baseGps: 240,
    bonusType: 'expPct',
    bonusPerLv: 6,
    bonusLabel: '獲得EXP'
  },
  {
    id: 'dragon_feast',
    name: '竜鱗の王宮フルコース',
    icon: '👑',
    desc: '伝説の食材を用いた至高の晩餐',
    unlockGold: 15000,
    unlockMats: { dragon_scale: 3, gold_ore: 3, starlight_shard: 2 },
    baseGps: 650,
    bonusType: 'allPct',
    bonusPerLv: 5,
    bonusLabel: '全ステータス・報酬'
  }
];

const ARTIFACT_MASTER = [
  {
    id: 'ancient_coin',
    name: '古王の幸運金貨',
    icon: '🪙',
    desc: '戦闘で得られるゴールドが増加する遺物',
    maxLv: 10,
    baseGold: 400,
    mats: { gold_ore: 2, iron_ore: 2 },
    statKey: 'goldPct',
    valPerLv: 8,
    unit: '%'
  },
  {
    id: 'sage_hourglass',
    name: '賢者の砂時計',
    icon: '⏳',
    desc: 'モンスターの獲得経験値が増加する遺物',
    maxLv: 10,
    baseGold: 600,
    mats: { magic_stone: 2, herb: 3 },
    statKey: 'expPct',
    valPerLv: 8,
    unit: '%'
  },
  {
    id: 'crimson_fang',
    name: '紅蓮の竜牙首飾り',
    icon: '📿',
    desc: 'パーティ全体の攻撃力を底上げする遺物',
    maxLv: 10,
    baseGold: 1000,
    mats: { beast_skin: 3, dragon_scale: 1 },
    statKey: 'atkPct',
    valPerLv: 6,
    unit: '%'
  },
  {
    id: 'aegis_emblem',
    name: '守護聖女の紋章盾',
    icon: '🛡️',
    desc: 'パーティ全体の最大HPを底上げする遺物',
    maxLv: 10,
    baseGold: 1000,
    mats: { iron_ore: 4, dragon_scale: 1 },
    statKey: 'hpPct',
    valPerLv: 6,
    unit: '%'
  },
  {
    id: 'astral_compass',
    name: '星界の羅針盤',
    icon: '🧭',
    desc: '戦車支援攻撃力と酒場収益を同時に高める遺物',
    maxLv: 10,
    baseGold: 2500,
    mats: { starlight_shard: 2, magic_stone: 3 },
    statKey: 'cafePct',
    valPerLv: 10,
    unit: '%'
  }
];

let materials = {};
let unlockedRecipes = [];
let recipeLevels = {};
let artifacts = {};
function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function consumeMaterials(reqMap) {
  if (!reqMap || typeof reqMap !== 'object') return true;
  if (!materials || typeof materials !== 'object') materials = {};
  for (const [id, need] of Object.entries(reqMap)) {
    if ((Number(materials[id]) || 0) < Number(need)) return false;
  }
  for (const [id, need] of Object.entries(reqMap)) {
    materials[id] = Math.max(0, (Number(materials[id]) || 0) - Number(need));
  }
  return true;
}

function formatMatReqText(reqMap, mult = 1) {
  if (!reqMap) return '';
  return Object.entries(reqMap).map(([id, qty]) => {
    const it = ITEM_MASTER[id] || { name: id, icon: '📦' };
    const need = Math.max(1, Math.floor(Number(qty) * mult));
    const have = Number((materials || {})[id]) || 0;
    const color = have >= need ? '#16a34a' : '#dc2626';
    return `<span style="color:${color};font-weight:bold;">${it.icon}${it.name} ${have}/${need}</span>`;
  }).join(' ');
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    if (!recipeLevels || typeof recipeLevels !== 'object') recipeLevels = {};
    recipeLevels[recipeId] = 1;
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    return true;
  }
  return false;
}

function developOrUpgradeRecipe(recipeId) {
  const rec = TAVERN_RECIPES.find(r => r.id === recipeId);
  if (!rec) return;
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!recipeLevels || typeof recipeLevels !== 'object') recipeLevels = {};

  const isUnlocked = unlockedRecipes.includes(recipeId);
  const curLv = isUnlocked ? Math.max(1, Number(recipeLevels[recipeId]) || 1) : 0;
  if (curLv >= 10) return alert('この料理は最大レベル（Lv.10）に達しています');

  const mult = isUnlocked ? Math.pow(1.4, curLv) : 1;
  const needGold = Math.floor(rec.unlockGold * mult);
  const needMats = {};
  Object.entries(rec.unlockMats || {}).forEach(([id, qty]) => {
    needMats[id] = Math.max(1, Math.floor(Number(qty) * (isUnlocked ? (1 + curLv * 0.4) : 1)));
  });

  if (gold < needGold) return alert(`ゴールドが足りません（${needGold.toLocaleString()} G 必要）`);
  for (const [id, need] of Object.entries(needMats)) {
    if ((Number((materials || {})[id]) || 0) < need) {
      const it = ITEM_MASTER[id] || { name: id };
      return alert(`素材「${it.name}」が足りません（${need}個 必要）`);
    }
  }

  gold -= needGold;
  consumeMaterials(needMats);

  if (!isUnlocked) {
    unlockedRecipes.push(recipeId);
    recipeLevels[recipeId] = 1;
    if (typeof showToast === 'function') showToast(`新メニュー「${rec.name}」を開発しました！`);
  } else {
    recipeLevels[recipeId] = curLv + 1;
    if (typeof showToast === 'function') showToast(`「${rec.name}」を Lv.${recipeLevels[recipeId]} に改良しました！`);
  }

  if (typeof renderCafe === 'function') renderCafe();
  if (typeof renderBag === 'function') renderBag();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function getTavernRecipeBonus() {
  const res = { goldPct: 0, expPct: 0, atkPct: 0, hpPct: 0, extraGps: 0 };
  if (!Array.isArray(unlockedRecipes)) return res;

  TAVERN_RECIPES.forEach(rec => {
    if (!unlockedRecipes.includes(rec.id)) return;
    const lv = Math.max(1, Number((recipeLevels || {})[rec.id]) || 1);
    res.extraGps += Math.floor(rec.baseGps * (1 + (lv - 1) * 0.45));
    const val = rec.bonusPerLv * lv;
    if (rec.bonusType === 'allPct') {
      res.goldPct += val;
      res.expPct += val;
      res.atkPct += val;
      res.hpPct += val;
    } else if (res[rec.bonusType] !== undefined) {
      res[rec.bonusType] += val;
    }
  });

  const art = getArtifactBonus();
  if (art.cafePct > 0) {
    res.extraGps = Math.floor(res.extraGps * (1 + art.cafePct / 100));
  }
  return res;
}

function getArtifactBonus() {
  const res = { goldPct: 0, expPct: 0, atkPct: 0, hpPct: 0, cafePct: 0 };
  if (!artifacts || typeof artifacts !== 'object') return res;
  ARTIFACT_MASTER.forEach(art => {
    const lv = Number(artifacts[art.id]) || 0;
    if (lv > 0 && res[art.statKey] !== undefined) {
      res[art.statKey] += art.valPerLv * lv;
    }
  });
  return res;
}

function craftOrUpgradeArtifact(artId) {
  const art = ARTIFACT_MASTER.find(a => a.id === artId);
  if (!art) return;
  if (!artifacts || typeof artifacts !== 'object') artifacts = {};
  const curLv = Number(artifacts[artId]) || 0;
  if (curLv >= art.maxLv) return alert('このアーティファクトは最大強化済みです');

  const mult = Math.pow(1.5, curLv);
  const needGold = Math.floor(art.baseGold * mult);
  const needMats = {};
  Object.entries(art.mats || {}).forEach(([id, qty]) => {
    needMats[id] = Math.max(1, Math.floor(Number(qty) * (1 + curLv * 0.5)));
  });

  if (gold < needGold) return alert(`ゴールドが足りません（${needGold.toLocaleString()} G 必要）`);
  for (const [id, need] of Object.entries(needMats)) {
    if ((Number((materials || {})[id]) || 0) < need) {
      const it = ITEM_MASTER[id] || { name: id };
      return alert(`素材「${it.name}」が足りません（${need}個 必要）`);
    }
  }

  gold -= needGold;
  consumeMaterials(needMats);
  artifacts[artId] = curLv + 1;

  if (typeof showToast === 'function') {
    showToast(curLv === 0 ? `遺物「${art.name}」を復元しました！` : `遺物「${art.name}」を Lv.${artifacts[artId]} に強化しました！`);
  }
  renderBag();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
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

function renderTavernRecipesSection() {
  const pane = document.getElementById('tab-cafe');
  if (!pane) return;

  let card = document.getElementById('tavern-recipe-card');
  if (!card) {
    card = document.createElement('div');
    card.id = 'tavern-recipe-card';
    card.className = 'card';
    card.style.marginTop = '10px';
    pane.appendChild(card);
  }

  const bonus = getTavernRecipeBonus();
  const listHtml = TAVERN_RECIPES.map(rec => {
    const isUnlocked = Array.isArray(unlockedRecipes) && unlockedRecipes.includes(rec.id);
    const curLv = isUnlocked ? Math.max(1, Number((recipeLevels || {})[rec.id]) || 1) : 0;
    const isMax = curLv >= 10;
    const mult = isUnlocked ? Math.pow(1.4, curLv) : 1;
    const needGold = Math.floor(rec.unlockGold * mult);
    const matMult = isUnlocked ? (1 + curLv * 0.4) : 1;
    const gpsGain = isUnlocked
      ? Math.floor(rec.baseGps * (1 + (curLv - 1) * 0.45))
      : rec.baseGps;
    const curEffect = isUnlocked ? rec.bonusPerLv * curLv : rec.bonusPerLv;

    return `
      <div style="border:1.5px solid ${isUnlocked ? '#ffb74d' : '#cbd5e1'};background:${isUnlocked ? '#fffdf7' : '#f8fafc'};border-radius:10px;padding:9px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div style="font-size:12.5px;font-weight:bold;color:#1e293b;">
            ${rec.icon} ${rec.name}
            <span style="font-size:10.5px;color:#e65100;margin-left:4px;">${isUnlocked ? `Lv.${curLv}` : '未開発'}</span>
          </div>
          <span style="font-size:10.5px;font-weight:bold;color:#d84315;">+${gpsGain.toLocaleString()} G/秒</span>
        </div>
        <div style="font-size:10.5px;color:#64748b;margin-top:2px;">${rec.desc}（${rec.bonusLabel} +${curEffect}%）</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px;flex-wrap:wrap;">
          <div style="font-size:10px;line-height:1.4;">
            ${isMax ? '<span style="color:#16a34a;font-weight:bold;">✨ 最大レベル到達</span>' : `必要: 💰${needGold.toLocaleString()}G / ${formatMatReqText(rec.unlockMats, matMult)}`}
          </div>
          ${isMax ? '' : `
            <button onclick="developOrUpgradeRecipe('${rec.id}')" style="padding:5px 10px;border-radius:8px;border:none;background:${isUnlocked ? '#0284c7' : '#f59e0b'};color:#fff;font-size:10.5px;font-weight:bold;cursor:pointer;white-space:nowrap;">
              ${isUnlocked ? '料理改良' : 'メニュー開発'}
            </button>
          `}
        </div>
      </div>
    `;
  }).join('');

  card.innerHTML = `
    <div class="card-title">🍳 酒場メニュー開発・料理研究</div>
    <div style="font-size:10.5px;color:#5d4037;background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:6px 8px;margin-bottom:8px;">
      開発済み料理バフ合計: 売上 +${bonus.extraGps.toLocaleString()}G/秒 ｜ 攻撃 +${bonus.atkPct}% ｜ HP +${bonus.hpPct}% ｜ G +${bonus.goldPct}% ｜ EXP +${bonus.expPct}%
    </div>
    ${listHtml}
  `;
}

function renderBag() {
  const container = document.getElementById('bag-materials-list');
  if (!container) return;

  if (!materials || typeof materials !== 'object') materials = {};
  const entries = Object.entries(materials).filter(([_, qty]) => Number(qty) > 0);

  let matSection = '';
  if (entries.length === 0) {
    matSection = '<div style="color:#94a3b8;text-align:center;padding:18px;font-size:12px;">所持している素材はありません。バトルで敵を倒すとドロップします！</div>';
  } else {
    matSection = `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">` +
      entries.map(([id, qty]) => {
        const item = ITEM_MASTER[id] || { name: id, desc: '素材', icon: '📦' };
        return `
          <div style="border:1.5px solid #cbd5e1;background:#ffffff;border-radius:10px;padding:9px;display:flex;align-items:center;gap:8px;">
            <div style="font-size:22px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">${item.icon}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:11.5px;font-weight:bold;color:#1e293b;display:flex;justify-content:space-between;align-items:center;">
                <span>${item.name}</span>
                <span style="font-size:12.5px;color:#0284c7;font-weight:900;">×${qty}</span>
              </div>
              <div style="font-size:9.5px;color:#64748b;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.desc}</div>
            </div>
          </div>
        `;
      }).join('') +
    `</div>`;
  }

  const artBonus = getArtifactBonus();
  const artSection = ARTIFACT_MASTER.map(art => {
    const lv = Number((artifacts || {})[art.id]) || 0;
    const isMax = lv >= art.maxLv;
    const mult = Math.pow(1.5, lv);
    const needGold = Math.floor(art.baseGold * mult);
    const matMult = 1 + lv * 0.5;
    const curVal = art.valPerLv * lv;
    const nextVal = art.valPerLv * (lv + 1);

    return `
      <div style="border:1.5px solid ${lv > 0 ? '#a855f7' : '#cbd5e1'};background:${lv > 0 ? '#faf5ff' : '#f8fafc'};border-radius:10px;padding:9px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:12.5px;font-weight:bold;color:#1e293b;">
            ${art.icon} ${art.name}
            <span style="font-size:10.5px;color:#7e22ce;margin-left:4px;">${lv > 0 ? `Lv.${lv}/${art.maxLv}` : '未復元'}</span>
          </div>
          <span style="font-size:10.5px;font-weight:bold;color:#6b21a8;">
            ${lv > 0 ? `+${curVal}${art.unit}` : `復元時 +${nextVal}${art.unit}`}
          </span>
        </div>
        <div style="font-size:10.5px;color:#64748b;margin-top:2px;">${art.desc}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px;flex-wrap:wrap;">
          <div style="font-size:10px;line-height:1.4;">
            ${isMax ? '<span style="color:#16a34a;font-weight:bold;">✨ 最大強化完了</span>' : `必要: 💰${needGold.toLocaleString()}G / ${formatMatReqText(art.mats, matMult)}`}
          </div>
          ${isMax ? '' : `
            <button onclick="craftOrUpgradeArtifact('${art.id}')" style="padding:5px 10px;border-radius:8px;border:none;background:${lv > 0 ? '#7e22ce' : '#4f46e5'};color:#fff;font-size:10.5px;font-weight:bold;cursor:pointer;white-space:nowrap;">
              ${lv > 0 ? '遺物強化' : '遺物復元'}
            </button>
          `}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="font-size:12px;font-weight:bold;color:#334155;margin-bottom:6px;">🎒 所持素材アイテム</div>
      ${matSection}
    </div>
    <div style="border-top:1px solid #e2e8f0;padding-top:12px;">
      <div style="font-size:12.5px;font-weight:bold;color:#581c87;margin-bottom:4px;">🏺 古代アーティファクト（永続パッシブ遺物）</div>
      <div style="font-size:10.5px;color:#6b21a8;background:#f3e8ff;border:1px solid #e9d5ff;border-radius:8px;padding:6px 8px;margin-bottom:8px;">
        遺物効果合計: 獲得G +${artBonus.goldPct}% ｜ EXP +${artBonus.expPct}% ｜ 攻撃 +${artBonus.atkPct}% ｜ HP +${artBonus.hpPct}% ｜ 酒場収益 +${artBonus.cafePct}%
      </div>
      ${artSection}
    </div>
  `;
}

window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    if (typeof renderTavernRecipesSection === 'function') renderTavernRecipesSection();
    if (typeof renderBag === 'function') renderBag();
  }, 300);
});
