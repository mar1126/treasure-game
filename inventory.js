// 倉庫(スタック管理)・料理レシピ開発・モンスター逃がし還元・アイテム詳細モーダル (inventory.js)
var materials = typeof materials === 'object' && materials ? materials : {};
var unlockedRecipes = Array.isArray(unlockedRecipes) ? unlockedRecipes : [];
var recipeLevels = typeof recipeLevels === 'object' && recipeLevels ? recipeLevels : {};
var bagSubTab = 'food';

const RARITY_STYLES = {
  N:  { label: 'N',  border: '#cbd5e1', bg: '#f8fafc', badgeBg: '#64748b', glow: 'none' },
  R:  { label: 'R',  border: '#38bdf8', bg: '#f0f9ff', badgeBg: '#0284c7', glow: '0 0 8px rgba(56,189,248,0.28)' },
  SR: { label: 'SR', border: '#c084fc', bg: '#faf5ff', badgeBg: '#9333ea', glow: '0 0 12px rgba(192,132,252,0.42)' },
  UR: { label: 'UR', border: '#f59e0b', bg: '#fffbeb', badgeBg: '#d97706', glow: '0 0 16px rgba(245,158,11,0.55)' }
};

const ITEM_MASTER = {
  // === 食材・調理素材 (food) ===
  slime_jelly:   { id: 'slime_jelly',   cat: 'food',     rarity: 'N',  name: 'ぷるぷるスライムゼリー',   icon: '🍮', assetKey: 'item_slime_jelly',   desc: 'ひんやり甘い不思議なゼリー。人気スイーツの主原料。', source: '低層スライム系撃破 / モンスター逃がし' },
  fresh_meat:    { id: 'fresh_meat',    cat: 'food',     rarity: 'N',  name: '新鮮な野獣の赤身肉',     icon: '🥩', assetKey: 'item_fresh_meat',    desc: '噛むほどに肉汁があふれる極上の赤身肉。', source: '獣系モンスター撃破 / モンスター逃がし' },
  forest_herb:   { id: 'forest_herb',   cat: 'food',     rarity: 'N',  name: '香り高い森の薬草',       icon: '🌿', assetKey: 'item_forest_herb',   desc: '料理の臭みを消し、芳醇な香りを引き出すハーブ。', source: '植物・妖精系撃破 / モンスター逃がし' },
  honey_nectar:  { id: 'honey_nectar',  cat: 'food',     rarity: 'R',  name: '黄金の森の濃厚ハチミツ', icon: '🍯', assetKey: 'item_honey_nectar',  desc: 'とろりと濃厚で気品ある甘さの天然ハチミツ。', source: '中層モンスター撃破 / モンスター逃がし' },
  fire_spice:    { id: 'fire_spice',    cat: 'food',     rarity: 'R',  name: '灼熱の炎竜スパイス',     icon: '🌶️', assetKey: 'item_fire_spice',    desc: '体が芯から熱くなる希少な香辛料。火力と闘志を高める。', source: '炎・竜族系撃破 / モンスター逃がし' },
  star_sugar:    { id: 'star_sugar',    cat: 'food',     rarity: 'SR', name: '星屑の結晶シュガー',     icon: '✨', assetKey: 'item_star_sugar',    desc: '夜空の魔力を閉じ込めたキラキラ光る魔法の砂糖。', source: '高層モンスター・ボス撃破 / 高レア逃がし' },
  dragon_sirloin:{ id: 'dragon_sirloin',cat: 'food',     rarity: 'UR', name: '古竜の特選霜降り肉',     icon: '🍖', assetKey: 'item_dragon_sirloin',desc: '伝説の古竜からわずかしか取れない最高級霜降り肉。', source: '高難度ボス撃破 / UR・SR逃がし' },

  // === 戦車・強化素材 (material) ===
  iron_scrap:    { id: 'iron_scrap',    cat: 'material', rarity: 'N',  name: '精錬鉄の装甲板',         icon: '🔩', assetKey: 'item_iron_scrap',    desc: '戦車パーツや武具の補強に使われる丈夫な鉄材。', source: '物質・ゴーレム系撃破 / モンスター逃がし' },
  magic_gear:    { id: 'magic_gear',    cat: 'material', rarity: 'R',  name: '古代魔導の歯車',         icon: '⚙️', assetKey: 'item_magic_gear',    desc: '魔力で永久に回転し続ける精密な古代パーツ。', source: '遺跡系モンスター撃破 / モンスター逃がし' },
  mithril_ore:   { id: 'mithril_ore',   cat: 'material', rarity: 'SR', name: 'ミスリル銀鉱石',         icon: '💠', assetKey: 'item_mithril_ore',   desc: '軽さと強靭さを兼ね備えた伝説の銀鉱石。', source: '深層モンスター・ボス撃破' },
  orichalcum:    { id: 'orichalcum',    cat: 'material', rarity: 'UR', name: 'オリハルコンの結晶',     icon: '🔶', assetKey: 'item_orichalcum',    desc: '神代の技術でしか加工できない究極の超金属。', source: '大ボス撃破 / URモンスター逃がし' },

  // === 古代アーティファクト・遺物 (artifact) ===
  art_silver_fork: { id: 'art_silver_fork', cat: 'artifact', rarity: 'R',  name: '美食王の銀フォーク',   icon: '🍴', assetKey: 'art_silver_fork', desc: '酒場での食事満足度を高め、酒場収益を底上げする銀食器。', effectDesc: '酒場収益 +15% / 獲得G +5%', source: 'ステージ3以降のボス撃破' },
  art_crimson_fang:{ id: 'art_crimson_fang',cat: 'artifact', rarity: 'SR', name: '紅蓮竜の逆鱗お守り',   icon: '🐉', assetKey: 'art_crimson_fang',desc: '燃え盛る竜の闘気を宿した秘宝。味方全体の攻撃力を高める。', effectDesc: '味方全体 攻撃力 +12%', source: 'ステージ5以降のボス撃破' },
  art_aegis_crest: { id: 'art_aegis_crest', cat: 'artifact', rarity: 'SR', name: '守護聖女の黄金紋章',   icon: '🛡️', assetKey: 'art_aegis_crest', desc: '聖なる加護でパーティ全体の生命力を大きく引き上げる紋章。', effectDesc: '味方全体 最大HP +15%', source: 'ステージ6以降のボス撃破' },
  art_crown_chalice:{id: 'art_crown_chalice',cat:'artifact', rarity: 'UR', name: '覇王の無限聖杯',       icon: '🏆', assetKey: 'art_crown_chalice',desc: '尽きることのない富と栄光をもたらす伝説の聖杯。', effectDesc: '獲得G +25% / 獲得EXP +20% / 全ステ +8%', source: 'ステージ8以降のボス極低確率ドロップ' },

  // === 貴重品・秘伝書 (precious) ===
  gourmet_notes: { id: 'gourmet_notes', cat: 'precious', rarity: 'SR', name: '宮廷料理長の秘伝ノート', icon: '📕', assetKey: 'item_gourmet_notes', desc: '失われた名物レシピのヒントが記された貴重な料理書。', effectDesc: '所持しているだけで料理開発コスト -10%', source: 'モンスター逃がし時の稀な発見 / ボス報酬' }
};

const TAVERN_RECIPES = [
  {
    id: 'rec_slime_pudding',
    name: '極上スライムプリン',
    icon: '🍮',
    rarity: 'N',
    desc: 'ぷるぷるゼリーに薬草の香りを添えた酒場一番人気の甘味。',
    req: { slime_jelly: 3, forest_herb: 1 },
    baseGold: 150,
    gpsBonus: 25,
    buffLabel: '酒場収益 +25G/秒 ＆ 獲得G +5%',
    buff: { gps: 25, goldPct: 5, expPct: 0, atkPct: 0, hpPct: 0 }
  },
  {
    id: 'rec_herb_steak',
    name: '森の香草ビーフステーキ',
    icon: '🥩',
    rarity: 'R',
    desc: '新鮮な赤身肉を香り高い薬草で焼き上げたスタミナ満点料理。',
    req: { fresh_meat: 3, forest_herb: 2 },
    baseGold: 450,
    gpsBonus: 70,
    buffLabel: '酒場収益 +70G/秒 ＆ 味方攻撃力 +6%',
    buff: { gps: 70, goldPct: 0, expPct: 0, atkPct: 6, hpPct: 0 }
  },
  {
    id: 'rec_honey_mead',
    name: '黄金ハチミツの芳醇エール',
    icon: '🍺',
    rarity: 'R',
    desc: '濃厚ハチミツを発酵させた冒険者たちが愛してやまない美酒。',
    req: { honey_nectar: 2, slime_jelly: 2 },
    baseGold: 900,
    gpsBonus: 150,
    buffLabel: '酒場収益 +150G/秒 ＆ 獲得EXP +8%',
    buff: { gps: 150, goldPct: 0, expPct: 8, atkPct: 0, hpPct: 0 }
  },
  {
    id: 'rec_flame_curry',
    name: '炎竜スパイスの激辛カレー',
    icon: '🍛',
    rarity: 'SR',
    desc: '一口食べれば闘志が爆発する秘伝のスパイスカレー。',
    req: { fire_spice: 2, fresh_meat: 4, honey_nectar: 1 },
    baseGold: 2400,
    gpsBonus: 380,
    buffLabel: '酒場収益 +380G/秒 ＆ 攻撃力 +10% ＆ HP +10%',
    buff: { gps: 380, goldPct: 0, expPct: 0, atkPct: 10, hpPct: 10 }
  },
  {
    id: 'rec_star_parfait',
    name: '星屑シュガーの銀河パフェ',
    icon: '🍨',
    rarity: 'SR',
    desc: '宝石のように輝く星屑シュガーを贅沢に使った夢のデザート。',
    req: { star_sugar: 2, honey_nectar: 2, slime_jelly: 3 },
    baseGold: 5500,
    gpsBonus: 850,
    buffLabel: '酒場収益 +850G/秒 ＆ 獲得G +15% ＆ 獲得EXP +15%',
    buff: { gps: 850, goldPct: 15, expPct: 15, atkPct: 0, hpPct: 0 }
  },
  {
    id: 'rec_dragon_feast',
    name: '古竜霜降り肉の王宮フルコース',
    icon: '👑',
    rarity: 'UR',
    desc: '伝説の古竜肉と星屑の結晶を用いた、王国最高峰の究極料理。',
    req: { dragon_sirloin: 1, star_sugar: 2, fire_spice: 2 },
    baseGold: 15000,
    gpsBonus: 2500,
    buffLabel: '酒場収益 +2500G/秒 ＆ 全ステータス・報酬 +15%',
    buff: { gps: 2500, goldPct: 15, expPct: 15, atkPct: 15, hpPct: 15 }
  }
];
function addMaterial(itemId, count = 1) {
  if (!ITEM_MASTER[itemId] || count <= 0) return;
  if (!materials || typeof materials !== 'object') materials = {};
  materials[itemId] = (Number(materials[itemId]) || 0) + Number(count);
  if (typeof triggerAutoSave === 'function') triggerAutoSave();
}

function consumeMaterials(reqMap) {
  if (!reqMap) return true;
  for (const [id, need] of Object.entries(reqMap)) {
    if ((Number(materials[id]) || 0) < need) return false;
  }
  for (const [id, need] of Object.entries(reqMap)) {
    materials[id] = Math.max(0, (Number(materials[id]) || 0) - need);
  }
  return true;
}

function unlockRecipe(recipeId) {
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!unlockedRecipes.includes(recipeId)) {
    unlockedRecipes.push(recipeId);
    if (!recipeLevels || typeof recipeLevels !== 'object') recipeLevels = {};
    if (!recipeLevels[recipeId]) recipeLevels[recipeId] = 0;
    if (typeof triggerAutoSave === 'function') triggerAutoSave();
    return true;
  }
  return false;
}

// 戦闘勝利時の素材・遺物・レシピドロップ処理
function grantBattleLoot(stageNum, floorNum, isBoss) {
  const drops = [];
  if (!isBoss && Math.random() > 0.38) return drops;

  // ステージに応じた食材・強化素材ドロップ
  const pool = [];
  if (stageNum <= 2) {
    pool.push('slime_jelly', 'slime_jelly', 'fresh_meat', 'forest_herb', 'iron_scrap');
  } else if (stageNum <= 4) {
    pool.push('fresh_meat', 'forest_herb', 'honey_nectar', 'iron_scrap', 'magic_gear');
  } else if (stageNum <= 6) {
    pool.push('honey_nectar', 'fire_spice', 'magic_gear', 'mithril_ore', 'star_sugar');
  } else {
    pool.push('fire_spice', 'star_sugar', 'mithril_ore', 'dragon_sirloin', 'orichalcum');
  }

  const pickId = pool[Math.floor(Math.random() * pool.length)];
  const qty = isBoss ? (Math.floor(Math.random() * 2) + 2) : 1;
  addMaterial(pickId, qty);
  const item = ITEM_MASTER[pickId];
  drops.push(`${item.icon}${item.name}×${qty}`);

  // ボス撃破時はレシピ発見またはアーティファクト獲得チャンス
  if (isBoss) {
    const locked = TAVERN_RECIPES.filter(r => !(unlockedRecipes || []).includes(r.id));
    if (locked.length > 0 && Math.random() < 0.25) {
      const rec = locked[0];
      unlockRecipe(rec.id);
      drops.push(`📜新レシピ「${rec.name}」`);
    }

    // アーティファクトドロップ（未所持のもの優先）
    if (stageNum >= 3 && Math.random() < 0.12) {
      const artPool = ['art_silver_fork'];
      if (stageNum >= 5) artPool.push('art_crimson_fang');
      if (stageNum >= 6) artPool.push('art_aegis_crest');
      if (stageNum >= 8) artPool.push('art_crown_chalice');
      const unownedArts = artPool.filter(aid => !(Number(materials[aid]) > 0));
      if (unownedArts.length > 0) {
        const chosenArt = unownedArts[Math.floor(Math.random() * unownedArts.length)];
        addMaterial(chosenArt, 1);
        const artObj = ITEM_MASTER[chosenArt];
        drops.push(`✨遺物【${artObj.name}】`);
      }
    }
  }

  return drops;
}

// モンスターを野に還す（逃がす）際の素材還元＆レシピひらめき処理
function releaseMonsterForMaterials(uid, skipConfirm = false) {
  const idx = (typeof ownedMonsters !== 'undefined' ? ownedMonsters : []).findIndex(m => m.uid === uid);
  if (idx === -1) return;
  const mon = ownedMonsters[idx];
  const base = (typeof MONSTER_MASTER !== 'undefined' ? MONSTER_MASTER[mon.id] : null) || { name: 'モンスター', rarity: 'N', race: 'スライム' };

  if (typeof partyUids !== 'undefined' && partyUids.includes(uid)) {
    return alert('パーティ編成中のモンスターは逃がせません！先に編成から外してください。');
  }
  if (!skipConfirm && !confirm(`「${base.name} (Lv.${mon.level})」を自然へ還しますか？\n※モンスターはいなくなりますが、お礼に料理食材や強化素材を入手します。`)) {
    return;
  }

  ownedMonsters.splice(idx, 1);
  if (typeof selectedMonsterUid !== 'undefined' && selectedMonsterUid === uid) {
    selectedMonsterUid = null;
  }

  const rarity = base.rarity || 'N';
  const race = String(base.race || '');
  const gained = [];

  // 種族とレア度に応じた素材還元
  let primaryItem = 'slime_jelly';
  if (race.includes('獣') || race.includes('鳥')) primaryItem = 'fresh_meat';
  else if (race.includes('植物') || race.includes('妖精')) primaryItem = 'forest_herb';
  else if (race.includes('物質') || race.includes('機械')) primaryItem = 'iron_scrap';
  else if (race.includes('竜') || race.includes('悪魔')) primaryItem = 'fire_spice';

  const baseCount = rarity === 'UR' ? 4 : rarity === 'SR' ? 3 : rarity === 'R' ? 2 : 1;
  addMaterial(primaryItem, baseCount);
  gained.push(`${ITEM_MASTER[primaryItem].name}×${baseCount}`);

  if (rarity === 'R' || rarity === 'SR' || rarity === 'UR') {
    const subItem = rarity === 'UR' ? 'dragon_sirloin' : rarity === 'SR' ? 'star_sugar' : 'honey_nectar';
    addMaterial(subItem, 1);
    gained.push(`${ITEM_MASTER[subItem].name}×1`);
  }

  // レア以上のモンスターを逃がすと新料理レシピをひらめくことがある
  let recipeNotice = '';
  const locked = TAVERN_RECIPES.filter(r => !(unlockedRecipes || []).includes(r.id));
  const inspireChance = rarity === 'UR' ? 0.65 : rarity === 'SR' ? 0.35 : rarity === 'R' ? 0.15 : 0.05;
  if (locked.length > 0 && Math.random() < inspireChance) {
    const rec = locked[0];
    unlockRecipe(rec.id);
    recipeNotice = `\n💡 ひらめき！新メニュー「${rec.name}」のレシピを解放しました！`;
  }

  if (typeof renderOwnedList === 'function') renderOwnedList();
  if (typeof renderBag === 'function') renderBag();
  if (typeof renderTavernRecipesSection === 'function') renderTavernRecipesSection();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave();

  if (!skipConfirm) {
    alert(`🌿 ${base.name}を自然へ還しました！\n獲得素材: ${gained.join('、')}${recipeNotice}`);
  }
  return gained;
}

// 選択中のモンスターを倉庫/一覧から直接逃がすボタン用
function releaseSelectedMonster() {
  if (typeof selectedMonsterUid === 'undefined' || !selectedMonsterUid) {
    return alert('逃がすモンスターを選択してください');
  }
  releaseMonsterForMaterials(selectedMonsterUid, false);
}

// パーティ外の低レアモンスター一括逃がし機能
function bulkReleaseLowRarityMonsters() {
  if (typeof ownedMonsters === 'undefined') return;
  const targets = ownedMonsters.filter(m => {
    if (typeof partyUids !== 'undefined' && partyUids.includes(m.uid)) return false;
    const base = (typeof MONSTER_MASTER !== 'undefined' ? MONSTER_MASTER[m.id] : null);
    return base && (base.rarity === 'N' || base.rarity === 'R');
  });
  if (targets.length === 0) {
    return alert('パーティ外に一括で逃がせる N / R モンスターがいません。');
  }
  if (!confirm(`パーティ外の N・R モンスター（合計 ${targets.length}体）をまとめて自然へ還し、食材・素材に還元しますか？`)) {
    return;
  }
  const uids = targets.map(t => t.uid);
  uids.forEach(uid => releaseMonsterForMaterials(uid, true));
  alert(`🌿 ${uids.length}体のモンスターを自然へ還し、大量の素材を獲得しました！\n倉庫タブと酒場メニュー開発を確認してください。`);
}
// 酒場レシピ＆アーティファクトの合計バフ算出
function getTavernRecipeBonus() {
  const res = { goldPct: 0, expPct: 0, atkPct: 0, hpPct: 0, extraGps: 0 };
  const unlocked = Array.isArray(unlockedRecipes) ? unlockedRecipes : [];
  TAVERN_RECIPES.forEach(rec => {
    const lv = Number((recipeLevels || {})[rec.id]) || 0;
    if (unlocked.includes(rec.id) || lv > 0) {
      const mult = 1 + Math.max(0, lv - 1) * 0.25;
      res.extraGps += Math.floor(rec.buff.gps * mult);
      res.goldPct += Math.round(rec.buff.goldPct * mult);
      res.expPct += Math.round(rec.buff.expPct * mult);
      res.atkPct += Math.round(rec.buff.atkPct * mult);
      res.hpPct += Math.round(rec.buff.hpPct * mult);
    }
  });

  // 所持アーティファクトのパッシブ効果加算
  if (Number((materials || {}).art_silver_fork) > 0) {
    res.goldPct += 5;
    res.extraGps = Math.floor(res.extraGps * 1.15);
  }
  if (Number((materials || {}).art_crimson_fang) > 0) res.atkPct += 12;
  if (Number((materials || {}).art_aegis_crest) > 0) res.hpPct += 15;
  if (Number((materials || {}).art_crown_chalice) > 0) {
    res.goldPct += 25;
    res.expPct += 20;
    res.atkPct += 8;
    res.hpPct += 8;
  }

  return res;
}

// 料理の開発・レベルアップ処理
function developOrUpgradeRecipe(recipeId) {
  const rec = TAVERN_RECIPES.find(r => r.id === recipeId);
  if (!rec) return;
  if (!Array.isArray(unlockedRecipes)) unlockedRecipes = [];
  if (!recipeLevels || typeof recipeLevels !== 'object') recipeLevels = {};

  const curLv = Number(recipeLevels[recipeId]) || 0;
  const isUnlocked = unlockedRecipes.includes(recipeId) || curLv > 0;
  const costDiscount = Number((materials || {}).gourmet_notes) > 0 ? 0.9 : 1.0;
  const goldCost = Math.floor(rec.baseGold * Math.pow(1.45, curLv) * costDiscount);

  const reqScaled = {};
  for (const [k, v] of Object.entries(rec.req)) {
    reqScaled[k] = Math.max(1, Math.ceil(v * (1 + curLv * 0.35)));
  }

  if (typeof gold !== 'undefined' && gold < goldCost) {
    return alert(`ゴールドが足りません（必要: ${goldCost.toLocaleString()} G）`);
  }
  for (const [k, need] of Object.entries(reqScaled)) {
    if ((Number(materials[k]) || 0) < need) {
      return alert(`食材「${ITEM_MASTER[k]?.name || k}」が足りません（必要: ${need}個）`);
    }
  }

  if (typeof gold !== 'undefined') gold -= goldCost;
  consumeMaterials(reqScaled);

  if (!isUnlocked) unlockedRecipes.push(recipeId);
  recipeLevels[recipeId] = curLv + 1;

  if (typeof renderTavernRecipesSection === 'function') renderTavernRecipesSection();
  if (typeof renderBag === 'function') renderBag();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave();

  alert(`🍳 「${rec.name}」の開発Lvが ${recipeLevels[recipeId]} になりました！\n効果: ${rec.buffLabel}`);
}

// 酒場タブ内の「名物料理・ドリンク開発」セクション描画
function renderTavernRecipesSection() {
  const cafeTab = document.getElementById('tab-cafe');
  if (!cafeTab) return;

  let container = document.getElementById('tavern-recipe-card');
  if (!container) {
    container = document.createElement('div');
    container.id = 'tavern-recipe-card';
    container.className = 'card';
    cafeTab.appendChild(container);
  }

  const bonus = getTavernRecipeBonus();
  const costDiscount = Number((materials || {}).gourmet_notes) > 0 ? 0.9 : 1.0;

  let html = `
    <div class="card-title">🍳 名物料理・ドリンク開発</div>
    <div style="font-size:10.5px;color:#64748b;margin-bottom:8px;line-height:1.4;">
      バトルやモンスター逃がしで集めた食材で新メニューを開発！<br>
      <span style="color:#0284c7;font-weight:bold;">現在の料理＋遺物バフ合計:</span>
      酒場 +${bonus.extraGps.toLocaleString()}G/秒 / 攻撃 +${bonus.atkPct}% / HP +${bonus.hpPct}% / G +${bonus.goldPct}% / EXP +${bonus.expPct}%
    </div>
  `;

  TAVERN_RECIPES.forEach(rec => {
    const curLv = Number((recipeLevels || {})[rec.id]) || 0;
    const isUnlocked = (unlockedRecipes || []).includes(rec.id) || curLv > 0;
    const rStyle = RARITY_STYLES[rec.rarity] || RARITY_STYLES.N;
    const goldCost = Math.floor(rec.baseGold * Math.pow(1.45, curLv) * costDiscount);

    const reqHtml = Object.entries(rec.req).map(([k, v]) => {
      const need = Math.max(1, Math.ceil(v * (1 + curLv * 0.35)));
      const have = Number((materials || {})[k]) || 0;
      const ok = have >= need;
      const it = ITEM_MASTER[k];
      return `<span style="display:inline-block;margin-right:6px;color:${ok ? '#16a34a' : '#dc2626'};font-weight:bold;">${it ? it.icon + it.name : k} ${have}/${need}</span>`;
    }).join('');

    html += `
      <div style="border:1.5px solid ${isUnlocked ? rStyle.border : '#e2e8f0'};background:${isUnlocked ? rStyle.bg : '#f8fafc'};border-radius:10px;padding:9px;margin-bottom:8px;box-shadow:${isUnlocked ? rStyle.glow : 'none'};">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
          <div style="font-size:12px;font-weight:bold;color:#1e293b;">
            <span style="background:${rStyle.badgeBg};color:#fff;font-size:9px;padding:1px 5px;border-radius:4px;margin-right:4px;">${rStyle.label}</span>
            ${rec.icon} ${rec.name}
            ${curLv > 0 ? `<span style="color:#d97706;margin-left:4px;">Lv.${curLv}</span>` : (isUnlocked ? '<span style="color:#0284c7;margin-left:4px;">レシピ発見済</span>' : '')}
          </div>
        </div>
        <div style="font-size:10.5px;color:#475569;margin-bottom:4px;">${rec.desc}</div>
        <div style="font-size:10.5px;color:#0369a1;font-weight:bold;margin-bottom:4px;">✨ ${rec.buffLabel}</div>
        <div style="font-size:10px;margin-bottom:6px;">必要食材: ${reqHtml}</div>
        <button onclick="developOrUpgradeRecipe('${rec.id}')" style="width:100%;padding:6px;border-radius:8px;border:none;background:${curLv > 0 ? '#0284c7' : '#f59e0b'};color:#fff;font-size:11px;font-weight:bold;cursor:pointer;">
          ${curLv > 0 ? `🍳 料理を改良する (Lv.${curLv} → ${curLv + 1}) 【${goldCost.toLocaleString()} G】` : `✨ 新メニューを開発する 【${goldCost.toLocaleString()} G】`}
        </button>
      </div>
    `;
  });

  container.innerHTML = html;
}
// 倉庫サブタブ切り替え
function switchBagSubTab(tab) {
  bagSubTab = tab;
  renderBag();
}

// アイテム詳細モーダル表示（公式アセット画像対応・管理者ID表示）
function openItemDetailModal(itemId) {
  const item = ITEM_MASTER[itemId];
  if (!item) return;
  const qty = Number((materials || {})[itemId]) || 0;
  const rStyle = RARITY_STYLES[item.rarity] || RARITY_STYLES.N;

  let modal = document.getElementById('item-detail-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'item-detail-modal';
    modal.className = 'modal-overlay';
    modal.style.display = 'none';
    modal.onclick = closeItemDetailModal;
    document.body.appendChild(modal);
  }

  let visualHtml = `<div style="font-size:44px;line-height:1;">${item.icon}</div>`;
  if (typeof renderOfficialAsset === 'function' && item.assetKey) {
    visualHtml = renderOfficialAsset(item.assetKey, item.icon, 'width:68px;height:68px;object-fit:contain;');
  }

  const isDevAdmin = (typeof userId !== 'undefined' && userId === 'H-ORM8PM4M');
  const adminBadge = isDevAdmin ? `<div style="font-size:9px;color:#94a3b8;font-family:monospace;margin-top:2px;">ID: ${item.id}</div>` : '';

  modal.innerHTML = `
    <div class="modal-box" onclick="event.stopPropagation()" style="max-width:320px;text-align:center;border:2px solid ${rStyle.border};background:${rStyle.bg};">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="background:${rStyle.badgeBg};color:#fff;font-size:10px;font-weight:bold;padding:2px 8px;border-radius:6px;">レアリティ ${rStyle.label}</span>
        <span style="font-size:11px;font-weight:bold;color:#475569;">所持数: ${qty}個</span>
      </div>
      <div style="width:84px;height:84px;margin:0 auto 8px;border-radius:14px;background:#fff;border:1.5px solid ${rStyle.border};display:flex;align-items:center;justify-content:center;box-shadow:${rStyle.glow};">
        ${visualHtml}
      </div>
      <div style="font-size:15px;font-weight:bold;color:#1e293b;">${item.name}</div>
      ${adminBadge}
      <div style="font-size:11.5px;color:#334155;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:8px;margin:10px 0;line-height:1.45;text-align:left;">
        ${item.desc}
        ${item.effectDesc ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #cbd5e1;color:#0284c7;font-weight:bold;">✨ 効果: ${item.effectDesc}</div>` : ''}
      </div>
      <div style="font-size:10px;color:#64748b;margin-bottom:10px;">📍 主な入手先: ${item.source}</div>
      <button onclick="closeItemDetailModal()" style="width:100%;padding:8px;border-radius:8px;border:none;background:#334155;color:#fff;font-size:12px;font-weight:bold;cursor:pointer;">閉じる</button>
    </div>
  `;
  modal.style.display = 'flex';
}

function closeItemDetailModal() {
  const modal = document.getElementById('item-detail-modal');
  if (modal) modal.style.display = 'none';
}

// 倉庫タブの描画（種類別サブタブ・スタック表示・モンスター一括逃がし）
function renderBag() {
  const listEl = document.getElementById('bag-materials-list');
  if (!listEl) return;

  const tabs = [
    { id: 'food', label: '🍖 食材・レシピ' },
    { id: 'material', label: '⚙️ 戦車・素材' },
    { id: 'artifact', label: '🏆 アーティファクト' },
    { id: 'precious', label: '📕 貴重品' }
  ];

  let html = `
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:8px;">
      ${tabs.map(t => `
        <button onclick="switchBagSubTab('${t.id}')" style="padding:6px 2px;border-radius:8px;border:1px solid ${bagSubTab === t.id ? '#0284c7' : '#cbd5e1'};background:${bagSubTab === t.id ? '#0284c7' : '#f8fafc'};color:${bagSubTab === t.id ? '#fff' : '#475569'};font-size:10px;font-weight:bold;cursor:pointer;">
          ${t.label}
        </button>
      `).join('')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:6px 8px;margin-bottom:8px;">
      <span style="font-size:10px;color:#166534;">🌿 余ったモンスターを野に還して食材＆レシピを獲得</span>
      <button onclick="bulkReleaseLowRarityMonsters()" style="padding:4px 8px;border-radius:6px;border:none;background:#16a34a;color:#fff;font-size:10px;font-weight:bold;cursor:pointer;white-space:nowrap;">
        N/R一括逃がし
      </button>
    </div>
  `;

  const itemsInCat = Object.values(ITEM_MASTER).filter(it => it.cat === bagSubTab);
  const ownedInCat = itemsInCat.filter(it => Number((materials || {})[it.id]) > 0);

  if (ownedInCat.length === 0) {
    html += `<div style="text-align:center;padding:18px 8px;color:#94a3b8;font-size:11px;background:#f8fafc;border-radius:8px;border:1px dashed #cbd5e1;">
      このカテゴリの所持アイテムはまだありません。<br>ステージ周回やモンスター逃がしで集めよう！
    </div>`;
  } else {
    html += `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;">`;
    ownedInCat.forEach(it => {
      const qty = Number(materials[it.id]) || 0;
      const rStyle = RARITY_STYLES[it.rarity] || RARITY_STYLES.N;
      let iconHtml = `<span style="font-size:24px;">${it.icon}</span>`;
      if (typeof renderOfficialAsset === 'function' && it.assetKey) {
        iconHtml = renderOfficialAsset(it.assetKey, it.icon, 'width:32px;height:32px;object-fit:contain;');
      }
      html += `
        <div onclick="openItemDetailModal('${it.id}')" style="border:1.5px solid ${rStyle.border};background:${rStyle.bg};border-radius:10px;padding:7px;display:flex;align-items:center;gap:7px;cursor:pointer;box-shadow:${rStyle.glow};">
          <div style="width:38px;height:38px;border-radius:8px;background:#fff;border:1px solid ${rStyle.border};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${iconHtml}
          </div>
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:3px;margin-bottom:2px;">
              <span style="background:${rStyle.badgeBg};color:#fff;font-size:8.5px;padding:0 4px;border-radius:3px;font-weight:bold;">${rStyle.label}</span>
              <span style="font-size:10px;font-weight:bold;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${it.name}</span>
            </div>
            <div style="font-size:10.5px;font-weight:bold;color:#0284c7;">所持: ${qty}個</div>
          </div>
        </div>
      `;
    });
    html += `</div>`;
  }

  // 未所持のアーティファクトシルエット一覧も表示
  if (bagSubTab === 'artifact') {
    const unowned = itemsInCat.filter(it => !(Number((materials || {})[it.id]) > 0));
    if (unowned.length > 0) {
      html += `<div style="margin-top:10px;font-size:10.5px;font-weight:bold;color:#64748b;">未発見の古代遺物 (${unowned.length}種)</div>`;
      html += `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:4px;">`;
      unowned.forEach(it => {
        html += `
          <div onclick="openItemDetailModal('${it.id}')" style="border:1px dashed #cbd5e1;background:#f1f5f9;border-radius:10px;padding:7px;display:flex;align-items:center;gap:7px;opacity:0.75;cursor:pointer;">
            <div style="width:36px;height:36px;border-radius:8px;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-size:18px;filter:grayscale(1);">${it.icon}</div>
            <div style="min-width:0;flex:1;">
              <div style="font-size:10px;font-weight:bold;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">？？？</div>
              <div style="font-size:9px;color:#64748b;">${it.source}</div>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    }
  }

  listEl.innerHTML = html;
}

// ==========================================
// 旧HTML/JS互換パッチ・装飾廃止・バトル味方スキン同期
// ==========================================
window.buyDecor = function() {
  alert('リゾート装飾機能は廃止されました。酒場の名物料理開発やバトルをご利用ください。');
};
window.renderDecor = function() {};
window.getDecorBonus = function() { return 0; };

window.openSynthModal = function() {
  if (typeof showToast === 'function') {
    showToast('合体機能は廃止されました。進化やタマゴ孵化でモンスターを育成しよう！');
  } else {
    alert('合体機能は廃止されました。進化やタマゴ孵化でモンスターを育成しよう！');
  }
};
window.closeSynthModal = function() {};
window.executeSynth = function() {};

// モンスター詳細モーダルへの「野に還す（素材還元）」ボタン自動注入＆バトル味方スキン同期
setInterval(() => {
  const modalBox = document.querySelector('#mon-detail-modal .modal-box');
  if (modalBox && !document.getElementById('btn-release-monster-inject') && typeof selectedMonsterUid !== 'undefined' && selectedMonsterUid) {
    const closeBtn = modalBox.querySelector('button[onclick*="closeMonDetail"]');
    const relBtn = document.createElement('button');
    relBtn.id = 'btn-release-monster-inject';
    relBtn.textContent = '🌿 野に還す（食材・素材還元）';
    relBtn.style.cssText = 'width:100%;padding:8px;border-radius:8px;border:none;background:#16a34a;color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;margin-top:6px;';
    relBtn.onclick = () => {
      if (typeof closeMonDetail === 'function') closeMonDetail();
      releaseMonsterForMaterials(selectedMonsterUid, false);
    };
    if (closeBtn && closeBtn.parentNode) {
      closeBtn.parentNode.insertBefore(relBtn, closeBtn);
    } else {
      modalBox.appendChild(relBtn);
    }
  }

  // バトル中の味方スキン表示を公式SVGアセットに同期
  if (typeof renderOfficialAsset === 'function' && typeof battleAllies !== 'undefined' && Array.isArray(battleAllies)) {
    battleAllies.forEach((ally, idx) => {
      const slot = document.getElementById(`battle-ally-${idx}`);
      if (!slot || !ally || !ally.id) return;
      const spriteBox = slot.querySelector('.ally-sprite, .mon-sprite, .battle-sprite');
      if (spriteBox && !spriteBox.dataset.assetSynced) {
        const base = (typeof MONSTER_MASTER !== 'undefined' ? MONSTER_MASTER[ally.id] : null);
        if (base) {
          spriteBox.innerHTML = renderOfficialAsset('mon_' + ally.id, base.emoji || '👾', 'width:44px;height:44px;object-fit:contain;');
          spriteBox.dataset.assetSynced = '1';
        }
      }
    });
  }
}, 500);
