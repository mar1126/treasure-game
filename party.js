// パーティ編成・訓練場・仲間一覧・モンスター詳細・野に還す (party.js)
var selectedMonsterIdx = typeof selectedMonsterIdx !== 'undefined' ? selectedMonsterIdx : null;

function getSortedCapturedList() {
  if (!Array.isArray(captured)) return [];
  const isParty = (m, idx) => (party || []).some(v => v === idx || v === m.id);
  const isTrain = (m, idx) => (trainingSlots || []).some(v => v === idx || v === m.id);
  const isStaff = (m, idx) => (staff || []).some(v => v === idx || v === m.id);

  return captured
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => Boolean(m))
    .sort((itemA, itemB) => {
      const mA = itemA.m, iA = itemA.idx;
      const mB = itemB.m, iB = itemB.idx;

      const pA = isParty(mA, iA) ? 1 : 0;
      const pB = isParty(mB, iB) ? 1 : 0;
      if (pA !== pB) return pB - pA;

      const tA = isTrain(mA, iA) ? 1 : 0;
      const tB = isTrain(mB, iB) ? 1 : 0;
      if (tA !== tB) return tB - tA;

      const sA = isStaff(mA, iA) ? 1 : 0;
      const sB = isStaff(mB, iB) ? 1 : 0;
      if (sA !== sB) return sB - sA;

      const nameA = String(mA.name || '');
      const nameB = String(mB.name || '');
      if (nameA !== nameB) return nameA.localeCompare(nameB, 'ja');

      const plusA = getMonsterPlus(mA);
      const plusB = getMonsterPlus(mB);
      if (plusA !== plusB) return plusB - plusA;

      const lvA = Number(mA.lv || 1);
      const lvB = Number(mB.lv || 1);
      if (lvA !== lvB) return lvB - lvA;

      return iA - iB;
    });
}
window.getSortedCapturedList = getSortedCapturedList;

function getMonsterVisual(mon) {
  if (!mon) return 'EMBLEM:none:魔';
  if (typeof mon === 'string') {
    return typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(mon) : 'EMBLEM:none:魔';
  }
  if (mon.customSkin) return mon.customSkin;
  if (typeof mon.customSkinIdx === 'number' && mon.customSkinIdx >= 0) {
    const spData = (typeof speciesSkins === 'object' && speciesSkins) ? speciesSkins[mon.name] : null;
    if (spData && Array.isArray(spData.list) && spData.list[mon.customSkinIdx]) {
      return spData.list[mon.customSkinIdx];
    }
  }
  if (typeof getSpeciesDisplay === 'function') return getSpeciesDisplay(mon.name);
  return 'EMBLEM:none:魔';
}

window.getMonsterVisual = getMonsterVisual;

function getMonsterPlus(mon) {
  if (!mon) return 0;
  return Math.max(Number(mon.plus) || 0, Number(mon.star) || 0);
}

function getMonsterMaxLevel(mon) {
  const plus = getMonsterPlus(mon);
  return (Number(mon?.maxLv) || 20) + Math.floor(Math.log2(plus + 1) * 10);
}

function getTrainingCap() {
  if (typeof maxTrainingSlots !== 'undefined') return Number(maxTrainingSlots) || 3;
  if (Array.isArray(trainingSlots) && trainingSlots.length > 0) return trainingSlots.length;
  return 3;
}

function getMonsterTraitIds(mon) {
  if (!mon) return [];
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(mon.name) : null;
  if (Array.isArray(mon.traits) && mon.traits.length > 0) return mon.traits;
  if (mon.trait) return [mon.trait];
  return sp && sp.innateTrait ? [sp.innateTrait] : [];
}

function getMonsterCtModifiers(mon) {
  const traitIds = getMonsterTraitIds(mon);
  let ctMul = 1.0;
  let startCtPct = 0;
  let auraSpdBonus = 0;
  let enemySlowBonus = 0;
  let hasTempoUp = false;

  traitIds.forEach(tid => {
    const tr = typeof getMonsterTrait === 'function' ? getMonsterTrait(tid) : null;
    if (tid === 'tempo_up') {
      hasTempoUp = true;
    } else if (tid === 'agility' || tid === 'agility_plus') {
      ctMul *= 0.90;
    } else if (tid === 'lightning_reflex') {
      ctMul *= 0.85;
      startCtPct = Math.max(startCtPct, 0.15);
    } else if (tid === 'mighty_blow') {
      ctMul *= 1.05;
    } else if (tid === 'arcane_surge') {
      ctMul *= 1.06;
    } else if (tr && typeof tr.ctMul === 'number' && tr.ctMul > 0) {
      ctMul *= tr.ctMul;
    } else if (tr && typeof tr.ctCut === 'number' && tr.ctCut > 0) {
      ctMul *= Math.max(0.5, 1 - tr.ctCut);
    } else if (tr && typeof tr.spdPct === 'number' && tr.spdPct > 0) {
      ctMul *= 1 / (1 + tr.spdPct / 100);
    }

    if (tid === 'first_edge' || tid === 'first_edge_plus') {
      startCtPct = Math.max(startCtPct, 0.40);
    } else if (tid === 'aura_spd') {
      auraSpdBonus += 0.06;
    } else if (tid === 'debuff_aura_spd') {
      enemySlowBonus += 0.08;
    }
  });

  return {
    ctMul: Math.max(0.55, ctMul),
    startCtPct: Math.min(0.85, startCtPct),
    auraSpdBonus: Math.min(0.24, auraSpdBonus),
    enemySlowBonus: Math.min(0.24, enemySlowBonus),
    hasTempoUp
  };
}

function getMonsterBattleStats(mon) {
  if (!mon) return { maxHp: 50, atk: 10, def: 4, ctMax: 2.9, startCtPct: 0, auraSpdBonus: 0, enemySlowBonus: 0 };
  const lv = Math.max(1, Number(mon.lv) || 1);
  const plus = getMonsterPlus(mon);
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(mon.name) : null;
  const plusMul = 1 + Math.log2(plus + 1) * 0.22;

  const tavernBonus = typeof getTavernRecipeBonus === 'function' ? getTavernRecipeBonus() : { atkPct: 0, hpPct: 0 };
  const hpMul = 1 + (tavernBonus.hpPct || 0) / 100;
  const atkMul = 1 + (tavernBonus.atkPct || 0) / 100;

  const baseHp = sp?.baseHp || Number(mon.baseHp) || 65;
  const baseAtk = sp?.baseAtk || Number(mon.baseAtk) || 14;
  const baseDef = sp?.baseDef || Number(mon.baseDef) || 4;
  const bonusHp = Number(mon.bonusHp) || 0;
  const bonusAtk = Number(mon.bonusAtk) || 0;
  const bonusDef = Number(mon.bonusDef) || 0;

  const maxHp = Math.floor(((baseHp + (lv - 1) * 18) * plusMul + bonusHp) * hpMul);
  const atk = Math.floor(((baseAtk + (lv - 1) * 4.5) * plusMul + bonusAtk) * atkMul);
  const def = Math.floor((baseDef + (lv - 1) * 3.0) * plusMul + bonusDef);
  const baseCt = Number(sp?.ct) || Number(mon.ct) || 2.9;
  const ctMod = getMonsterCtModifiers(mon);
  const ctMax = Math.max(0.85, Number(((baseCt - Math.log2(plus + 1) * 0.1) * ctMod.ctMul).toFixed(2)));
  return {
    maxHp,
    atk,
    def,
    ctMax,
    startCtPct: ctMod.startCtPct,
    auraSpdBonus: ctMod.auraSpdBonus,
    enemySlowBonus: ctMod.enemySlowBonus,
    hasTempoUp: ctMod.hasTempoUp
  };
}

function resetBattleAllies() {
  battleAllies = [null, null, null];
  const entries = [];
  let partyAuraSpdBonus = 0;

  for (let i = 0; i < 3; i++) {
    const val = (party || [])[i];
    if (val !== null && val !== undefined) {
      const m = (typeof val === 'object' && val !== null) ? val : ((captured || []).find(x => x && (x.id === val || captured.indexOf(x) === val)));
      if (m) {
        const st = getMonsterBattleStats(m);
        partyAuraSpdBonus += Number(st.auraSpdBonus) || 0;
        entries.push({ i, m, st });
      }
    }
  }

  const auraMul = Math.max(0.76, 1 - Math.min(0.24, partyAuraSpdBonus));
  entries.forEach(({ i, m, st }) => {
    const sp = typeof getSpeciesData === 'function' ? getSpeciesData(m.name) : null;
    const disp = getMonsterVisual(m);
    const ctMax = Math.max(0.85, Number((st.ctMax * auraMul).toFixed(2)));
    const startCt = (Number(st.startCtPct) || 0) > 0 ? ctMax * st.startCtPct : 0;
    battleAllies[i] = {
      id: m.id,
      monRef: m,
      name: m.name,
      disp: disp,
      elem: m.elem || sp?.elem || 'none',
      skillId: (Array.isArray(m.skills) ? m.skills[0] : m.skillId) || sp?.innateSkill || null,
      hp: st.maxHp,
      maxHp: st.maxHp,
      atk: st.atk,
      def: st.def,
      ct: startCt,
      ctMax: ctMax,
      baseCtMax: ctMax,
      hasteTimer: 0,
      hasteMul: 1.0,
      hasTempoUp: Boolean(st.hasTempoUp),
      tempoStacks: 0,
      enemySlowBonus: Number(st.enemySlowBonus) || 0
    };
  });
  if (typeof updateUI === 'function') updateUI();
}

function grantExpToMonster(mon, amount) {
  if (!mon || amount <= 0) return;
  const maxLv = getMonsterMaxLevel(mon);
  if ((Number(mon.lv) || 1) >= maxLv) {
    mon.lv = maxLv;
    mon.exp = 0;
    return;
  }
  mon.lv = Number(mon.lv) || 1;
  mon.exp = (Number(mon.exp) || 0) + Number(amount);
  let need = Math.floor(25 * Math.pow(1.22, mon.lv - 1));
  while (mon.exp >= need && mon.lv < maxLv) {
    mon.exp -= need;
    mon.lv += 1;
    need = Math.floor(25 * Math.pow(1.22, mon.lv - 1));
  }
  if (mon.lv >= maxLv) {
    mon.lv = maxLv;
    mon.exp = 0;
  }
}

function tryAutoRecruit(enemyObj) {
  if (!enemyObj) return;
  const cap = typeof maxCaptured !== 'undefined' ? Number(maxCaptured) : 50;
  if (!Array.isArray(captured) || captured.length >= cap) return;

  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(enemyObj.rawName || enemyObj.name) : null;
  if (!sp) return;
  const stageNum = Number(state?.stage || 1);
  const catchRate = Math.max(0.08, 0.35 - (stageNum - 1) * 0.02);

  if (Math.random() < catchRate) {
    const lv = 1;
    const newMon = {
      id: 'M' + Date.now() + Math.floor(Math.random() * 1000),
      name: sp.name,
      lv,
      maxLv: 20,
      exp: 0,
      plus: 0,
      star: 0,
      elem: sp.elem || 'none',
      baseHp: sp.baseHp || 65,
      baseAtk: sp.baseAtk || 14,
      baseDef: sp.baseDef || 4,
      ct: sp.ct || 2.0,
      skills: [sp.innateSkill || 'tackle'],
      traits: [sp.innateTrait || 'valor'],
      locked: false
    };
    captured.push(newMon);
    if (typeof discoveredSpecies === 'object' && discoveredSpecies) {
      const nm = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(newMon.name) : newMon.name;
      discoveredSpecies[nm] = true;
    }
    if (typeof addBattleLog === 'function') addBattleLog(`✨ 「${newMon.name}」が仲間になった！`, 'recruit');
    if (typeof renderCaptured === 'function') renderCaptured();
    if (typeof updateHomeBookCount === 'function') updateHomeBookCount();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast(`「${newMon.name}」が仲間になった！`);
  }
}


function fixIndicesAfterSplice(removedIdxOrId) {
  if (Array.isArray(party)) {
    party = party.map(v => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'string' && typeof removedIdxOrId === 'string' && v === removedIdxOrId) return null;
      if (typeof v === 'number' && typeof removedIdxOrId === 'number') {
        if (v === removedIdxOrId) return null;
        if (v > removedIdxOrId) return v - 1;
      }
      return v;
    });
  }
  if (Array.isArray(trainingSlots)) {
    trainingSlots = trainingSlots.map(v => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'string' && typeof removedIdxOrId === 'string' && v === removedIdxOrId) return null;
      if (typeof v === 'number' && typeof removedIdxOrId === 'number') {
        if (v === removedIdxOrId) return null;
        if (v > removedIdxOrId) return v - 1;
      }
      return v;
    });
  }
  if (Array.isArray(staff)) {
    staff = staff.map(v => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'string' && typeof removedIdxOrId === 'string' && v === removedIdxOrId) return null;
      if (typeof v === 'number' && typeof removedIdxOrId === 'number') {
        if (v === removedIdxOrId) return null;
        if (v > removedIdxOrId) return v - 1;
      }
      return v;
    });
  }
}

function renderParty() {
  const box = document.getElementById('party-slots');
  if (!box) return;
  let html = '';
  for (let i = 0; i < 3; i++) {
    const val = (party || [])[i];
    const m = (val !== null && val !== undefined) ? ((captured || []).find(x => x && (x.id === val || captured.indexOf(x) === val))) : null;
    if (m) {
      const capIdx = (captured || []).indexOf(m);
      const disp = getMonsterVisual(m);
      const plus = getMonsterPlus(m);
      const plusText = plus > 0 ? ` +${plus}` : '';
      html += `
        <div data-slot-group="party" data-slot-idx="${i}" data-has-mon="1" onclick="${capIdx >= 0 ? `openMonsterModal(${capIdx})` : `removeFromParty(${i})`}" style="aspect-ratio:1/1;border:1.5px solid #4fc3f7;background:#f0f9ff;border-radius:10px;padding:4px;text-align:center;cursor:pointer;position:relative;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          <div style="font-size:9.5px;font-weight:bold;color:#0284c7;text-align:left;">Lv.${m.lv || 1}${plusText}</div>
          <div style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 62, '10px')}</div>
        </div>
      `;
    } else {
      html += `
        <div data-slot-group="party" data-slot-idx="${i}" onclick="openSlotAssignModal('party', ${i})" style="aspect-ratio:1/1;border:1.5px dashed #cbd5e1;background:#f8fafc;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;font-weight:bold;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          ＋ 空き枠 ${i + 1}
        </div>
      `;
    }
  }
  box.innerHTML = html;
}

function removeFromParty(slotIdx) {
  if (!Array.isArray(party)) party = [null, null, null];
  if (slotIdx >= 0 && slotIdx < party.length) {
    party[slotIdx] = null;
  }
  if (!state?.inBattle) resetBattleAllies();
  renderParty();
  renderCaptured();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
}

function renderTraining() {
  const box = document.getElementById('training-slots');
  if (!box) return;
  const maxSlots = getTrainingCap();
  if (!Array.isArray(trainingSlots)) trainingSlots = new Array(maxSlots).fill(null);
  while (trainingSlots.length < maxSlots) trainingSlots.push(null);

  const countEl = document.getElementById('train-count-disp') || document.getElementById('training-count-disp') || document.getElementById('training-count');
  if (countEl) {
    const activeCnt = trainingSlots.slice(0, maxSlots).filter(v => v !== null && v !== undefined).length;
    countEl.textContent = `${activeCnt}/${maxSlots}`;
  }

  let html = '';
  for (let i = 0; i < maxSlots; i++) {
    const val = trainingSlots[i];
    const m = (val !== null && val !== undefined) ? ((captured || []).find(x => x && (x.id === val || captured.indexOf(x) === val))) : null;
    if (m) {
      const capIdx = (captured || []).indexOf(m);
      const disp = getMonsterVisual(m);
      const plus = getMonsterPlus(m);
      const plusText = plus > 0 ? ` +${plus}` : '';
      html += `
        <div data-slot-group="training" data-slot-idx="${i}" data-has-mon="1" onclick="${capIdx >= 0 ? `openMonsterModal(${capIdx})` : `removeFromTraining(${i})`}" style="aspect-ratio:1/1;border:1.5px solid #81c784;background:#f1f8e9;border-radius:10px;padding:4px;text-align:center;cursor:pointer;position:relative;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          <div style="font-size:9px;font-weight:bold;color:#2e7d32;text-align:left;">Lv.${m.lv || 1}${plusText}</div>
          <div style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 52, '9px')}</div>
        </div>
      `;
    } else {
      html += `
        <div data-slot-group="training" data-slot-idx="${i}" onclick="openSlotAssignModal('training', ${i})" style="aspect-ratio:1/1;border:1.5px dashed #cbd5e1;background:#f8fafc;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:10px;font-weight:bold;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          ＋ 訓練枠 ${i + 1}
        </div>
      `;
    }
  }
  box.innerHTML = html;
}

function removeFromTraining(slotIdx) {
  if (!Array.isArray(trainingSlots)) return;
  if (slotIdx >= 0 && slotIdx < trainingSlots.length) {
    trainingSlots[slotIdx] = null;
  }
  renderTraining();
  renderCaptured();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
}

function renderCaptured() {
  const box = document.getElementById('captured-list');
  if (!box) return;

  box.style.display = 'grid';
  box.style.gridTemplateColumns = 'repeat(5, 1fr)';
  box.style.gap = '4px';

  const cap = typeof maxCaptured !== 'undefined' ? Number(maxCaptured) : 50;
  const countEl = document.getElementById('mon-count-disp') || document.getElementById('captured-count');
  if (countEl) countEl.textContent = `${(captured || []).length}/${cap}`;

  let bar = document.getElementById('bulk-release-bar');
  if (!bar && box.parentNode) {
    bar = document.createElement('div');
    bar.id = 'bulk-release-bar';
    bar.style.cssText = 'display:flex;justify-content:flex-end;margin:6px 0 8px;';
    bar.innerHTML = `<button onclick="releaseBulkMonsters()" style="padding:5px 10px;border-radius:8px;border:1px solid #16a34a;background:#f0fdf4;color:#15803d;font-size:10.5px;font-weight:bold;cursor:pointer;">🌿 まとめて野に還す</button>`;
    box.parentNode.insertBefore(bar, box);
  }

  if (!Array.isArray(captured) || captured.length === 0) {
    box.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;font-size:12px;padding:16px;">まだ仲間モンスターがいません</div>';
    return;
  }

  const isParty = (m, idx) => (party || []).some(v => v === idx || v === m.id);
  const isTrain = (m, idx) => (trainingSlots || []).some(v => v === idx || v === m.id);
  const isStaff = (m, idx) => (staff || []).some(v => v === idx || v === m.id);

  const sortedList = getSortedCapturedList();

  box.innerHTML = sortedList.map(({ m, idx }) => {
    if (!m) return '';
    const disp = getMonsterVisual(m);
    const plus = getMonsterPlus(m);
    const plusText = plus > 0 ? ` +${plus}` : '';
    const inParty = isParty(m, idx);
    const inTrain = isTrain(m, idx);
    const inStaff = isStaff(m, idx);
    const badge = inParty ? '<span style="background:#0284c7;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">編</span>'
      : (inTrain ? '<span style="background:#2e7d32;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">訓</span>'
      : (inStaff ? '<span style="background:#e65100;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">酒</span>' : ''));
    const lockMark = m.locked ? '🔒' : '';
    const rarBorder = m.rarity === 'UR' ? '#c084fc' : (m.rarity === 'SR' ? '#f59e0b' : (m.rarity === 'R' ? '#38bdf8' : '#cbd5e1'));

    return `
      <div onclick="openMonsterModal(${idx})" class="mini-mon-card ${inParty ? 'in-party' : (inTrain ? 'train' : '')}" style="border-color:${rarBorder};aspect-ratio:1/1;position:relative;display:flex;flex-direction:column;justify-content:space-between;padding:3px;overflow:hidden;">
        <div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;font-size:8.5px;font-weight:bold;color:#37474f;">
          <span style="background:rgba(255,255,255,0.88);padding:0 2px;border-radius:3px;line-height:1.15;">Lv.${m.lv || 1}${plusText}</span>
          <span style="display:flex;align-items:center;gap:1px;background:rgba(255,255,255,0.8);border-radius:3px;">${lockMark ? `<span>${lockMark}</span>` : ''}${badge}</span>
        </div>
        <div class="m-icon">${renderSprite(disp, 48, '9px')}</div>
      </div>
    `;
  }).join('');
}

function openMonsterModal(idx) {
  const m = (captured || [])[idx];
  if (!m) return;
  selectedMonsterIdx = idx;

  const modal = document.getElementById('mon-modal') || document.getElementById('monster-modal');
  if (!modal) return;

  const disp = getMonsterVisual(m);
  const st = getMonsterBattleStats(m);
  const maxLv = getMonsterMaxLevel(m);
  const plus = getMonsterPlus(m);
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(m.name) : null;
  const elemKey = m.elem || sp?.elem || 'none';
  const elemMap = { fire: '🔥 火属性', water: '💧 水属性', wind: '🍃 風属性', sky: '⚡ 空属性', earth: '🪨 地属性', light: '✨ 光属性', dark: '🌙 闇属性', none: '⚪ 無属性' };
  const elemLabel = elemMap[elemKey] || '無属性';
  const elemInfo = typeof getElementInfo === 'function' ? getElementInfo(elemKey) : null;
  const resistInfo = elemInfo && elemInfo.resistTo && typeof getElementInfo === 'function' ? getElementInfo(elemInfo.resistTo) : null;
  const weakInfo = elemInfo && elemInfo.weakTo && typeof getElementInfo === 'function' ? getElementInfo(elemInfo.weakTo) : null;
  const resistText = resistInfo ? `${resistInfo.name}(0.6x)` : 'なし';
  const weakText = weakInfo ? `${weakInfo.name}(1.5x)` : 'なし';

  const needExp = Math.floor(25 * Math.pow(1.22, (Number(m.lv) || 1) - 1));
  const curExp = Number(m.exp) || 0;

  const pIdx = (party || []).findIndex(v => v === idx || v === m.id);
  const tIdx = (trainingSlots || []).findIndex(v => v === idx || v === m.id);
  const sIdx = (staff || []).findIndex(v => v === idx || v === m.id);
  const inParty = pIdx !== -1;
  const inTrain = tIdx !== -1;
  const inStaff = sIdx !== -1;

  const spriteEl = document.getElementById('modal-mon-sprite');
  const nameEl = document.getElementById('modal-mon-name');
  const rarityEl = document.getElementById('modal-mon-rarity');
  const lvEl = document.getElementById('modal-mon-lv');
  const atkEl = document.getElementById('modal-mon-atk');
  const terrainEl = document.getElementById('modal-mon-terrain');
  const skillEl = document.getElementById('modal-mon-skill');
  const traitEl = document.getElementById('modal-mon-trait');
  const partyBtn = document.getElementById('modal-party-btn');
  const trainBtn = document.getElementById('modal-train-btn');
  const staffBtn = document.getElementById('modal-staff-btn') || document.getElementById('modal-cafe-btn');

  if (spriteEl) {
    spriteEl.style.cssText = 'width:84px;height:84px;flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;';
    spriteEl.innerHTML = renderSprite(disp, 84, '16px');
    spriteEl.onclick = openMonImageZoomModal;
  }
  if (nameEl) nameEl.textContent = `${m.name} ${plus > 0 ? `+${plus}` : ''}`;
  if (rarityEl) { rarityEl.textContent = ''; rarityEl.style.display = 'none'; }
  if (lvEl) lvEl.textContent = `Lv.${m.lv || 1} / ${maxLv} (EXP: ${curExp}/${needExp})`;
  if (atkEl) atkEl.textContent = `HP: ${st.maxHp} ｜ 攻撃力: ${st.atk} ｜ 防御力: ${st.def} ｜ CT: ${st.ctMax.toFixed(2)}s`;
  if (terrainEl) {
    terrainEl.innerHTML = `${elemLabel}<div style="font-size:10.5px;color:#546e7a;font-weight:normal;margin-top:2px;">耐性: <b style="color:#1e88e5;">${resistText}</b> ／ 弱点: <b style="color:#e53935;">${weakText}</b></div>`;
  }
  if (skillEl) {
    const skillIds = (Array.isArray(m.skills) && m.skills.length > 0)
      ? m.skills
      : (m.skillId ? [m.skillId] : [sp?.innateSkill || 'tackle']);
    skillEl.innerHTML = skillIds.map(sid => {
      const sk = (typeof SKILL_MASTER === 'object' && SKILL_MASTER[sid]) ? SKILL_MASTER[sid] : (typeof getSkillById === 'function' ? getSkillById(sid) : null);
      if (!sk) return `<div style="margin-bottom:2px;">・${sid}</div>`;
      const skElem = typeof getElementInfo === 'function' ? getElementInfo(sk.elem || 'none') : { name: '無' };
      return `<div style="margin-bottom:3px;line-height:1.35;"><b>${sk.name}</b> <span style="font-size:10px;color:#546e7a;">[${skElem.name}] 威力${Math.round((sk.mult || 1) * 100)}% / 発動${Math.round((sk.rate || 0.3) * 100)}%</span><div style="font-size:10px;color:#607d8b;font-weight:normal;">${sk.desc || ''}</div></div>`;
    }).join('');
  }
  if (traitEl) {
    const traitIds = (Array.isArray(m.traits) && m.traits.length > 0)
      ? m.traits
      : (m.trait ? [m.trait] : [sp?.innateTrait || 'valor']);
    traitEl.innerHTML = traitIds.map(tid => {
      const tr = typeof getMonsterTrait === 'function' ? getMonsterTrait(tid) : { name: tid, desc: '' };
      return `<div style="margin-bottom:3px;line-height:1.35;"><b>${tr.name}</b><div style="font-size:10px;color:#607d8b;font-weight:normal;">${tr.desc || ''}</div></div>`;
    }).join('');
  }
  if (partyBtn) {
    partyBtn.textContent = inParty ? '⚔️ 編成から外す' : '⚔️ パーティに編成する';
    partyBtn.onclick = () => {
      if (inParty) {
        removeFromParty(pIdx);
        closeMonsterModal();
      } else {
        assignMonsterToParty(idx);
      }
    };
  }
  if (trainBtn) {
    trainBtn.textContent = inTrain ? '🏋️ 訓練場から外す' : '訓練場に配置する（EXP10%）';
    trainBtn.onclick = () => {
      if (inTrain) {
        removeFromTraining(tIdx);
        closeMonsterModal();
      } else {
        assignTrainingFromModal();
      }
    };
  }
  if (staffBtn) {
    staffBtn.textContent = inStaff ? '🍺 酒場から外す' : '酒場に配属する';
    staffBtn.onclick = () => {
      if (inStaff) {
        removeFromStaff(sIdx);
        closeMonsterModal();
      } else {
        assignStaffFromModal();
      }
    };
  }

  const lockBtn = document.getElementById('modal-lock-btn');
  if (lockBtn) {
    if (m.locked) {
      lockBtn.textContent = '🔒 保護中';
      lockBtn.style.background = '#fef3c7';
      lockBtn.style.borderColor = '#f59e0b';
      lockBtn.style.color = '#b45309';
    } else {
      lockBtn.textContent = '🔓 保護';
      lockBtn.style.background = '#f8fafc';
      lockBtn.style.borderColor = '#cbd5e1';
      lockBtn.style.color = '#475569';
    }
  }

  const releaseBtn = document.getElementById('modal-release-btn');
  if (releaseBtn) {
    const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
    const inStaff = (staff || []).some(v => v === idx || v === m.id);
    const blocked = Boolean(m.locked) || inParty || inTrain || inStaff;
    releaseBtn.style.opacity = blocked ? '0.45' : '1';
  }

  modal.style.display = 'flex';
}
window.openMonsterModal = openMonsterModal;

function closeMonsterModal() {
  const modal = document.getElementById('mon-modal') || document.getElementById('monster-modal');
  if (modal) modal.style.display = 'none';
}
window.closeMonsterModal = closeMonsterModal;

function closeMonModal() {
  closeMonsterModal();
}
window.closeMonModal = closeMonModal;

function openMonImageZoomModal() {
  if (selectedMonsterIdx === null || selectedMonsterIdx < 0) return;
  const m = (captured || [])[selectedMonsterIdx];
  if (!m) return;
  const disp = getMonsterVisual(m);
  const zoomBox = document.getElementById('mon-zoom-img-box');
  if (zoomBox) {
    zoomBox.innerHTML = renderSprite(disp, 260, '48px');
  }
  const modal = document.getElementById('mon-image-zoom-modal');
  if (modal) modal.style.display = 'flex';
}
window.openMonImageZoomModal = openMonImageZoomModal;

function closeMonImageZoomModal() {
  const modal = document.getElementById('mon-image-zoom-modal');
  if (modal) modal.style.display = 'none';
}
window.closeMonImageZoomModal = closeMonImageZoomModal;

function assignMonsterToParty(idx) {
  if (!Array.isArray(party)) party = [null, null, null];
  const m = captured[idx];
  if (!m) return;
  if (party.some(v => v === idx || v === m.id)) return alert('すでにパーティに編成されています');
  if (Array.isArray(trainingSlots) && trainingSlots.some(v => v === idx || v === m.id)) {
    return alert('訓練場に配置されているモンスターはパーティに編成できません');
  }
  if (Array.isArray(staff) && staff.some(v => v === idx || v === m.id)) {
    return alert('酒場に配置されているモンスターはパーティに編成できません');
  }
  const emptySlot = party.findIndex(v => v === null || v === undefined);


  if (emptySlot === -1) return alert('パーティ枠（3体）がいっぱいです');
  party[emptySlot] = idx;
  if (!state?.inBattle) resetBattleAllies();
  closeMonsterModal();
  renderParty();
  renderCaptured();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
}

function assignMonsterToTraining(idx) {
  const maxSlots = getTrainingCap();
  if (!Array.isArray(trainingSlots)) trainingSlots = new Array(maxSlots).fill(null);
  const m = captured[idx];
  if (!m) return;
  if (trainingSlots.some(v => v === idx || v === m.id)) return alert('すでに訓練場に配置されています');
  if (Array.isArray(party) && party.some(v => v === idx || v === m.id)) {
    return alert('パーティに編成されているモンスターは訓練場に配置できません');
  }
  if (Array.isArray(staff) && staff.some(v => v === idx || v === m.id)) {
    return alert('酒場に配置されているモンスターは訓練場に配置できません');
  }
  let emptySlot = -1;


  for (let i = 0; i < maxSlots; i++) {
    if (trainingSlots[i] === null || trainingSlots[i] === undefined) { emptySlot = i; break; }
  }
  if (emptySlot === -1) return alert('訓練枠がいっぱいです');
  trainingSlots[emptySlot] = idx;
  closeMonsterModal();
  renderTraining();
  renderCaptured();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
}

function assignTrainingFromModal() {
  if (selectedMonsterIdx !== null && selectedMonsterIdx >= 0) {
    assignMonsterToTraining(selectedMonsterIdx);
  }
}

function assignStaffFromModal() {
  if (selectedMonsterIdx === null || selectedMonsterIdx < 0) return;
  const idx = selectedMonsterIdx;
  const m = (captured || [])[idx];
  if (!m) return;
  if (!Array.isArray(staff)) staff = [null, null, null];
  if (staff.some(v => v === idx || v === m.id)) return alert('すでに酒場に配属されています');
  if (Array.isArray(party) && party.some(v => v === idx || v === m.id)) {
    return alert('パーティに編成されているモンスターは酒場に配置できません');
  }
  if (Array.isArray(trainingSlots) && trainingSlots.some(v => v === idx || v === m.id)) {
    return alert('訓練場に配置されているモンスターは酒場に配置できません');
  }
  let emptySlot = -1;
  for (let i = 0; i < 3; i++) {
    if (staff[i] === null || staff[i] === undefined) { emptySlot = i; break; }
  }
  if (emptySlot === -1) return alert('酒場の看板店員枠（3体）がいっぱいです');
  closeMonsterModal();
  if (typeof assignStaffSlot === 'function') {
    assignStaffSlot(emptySlot, idx);
  }
}

function removeFromStaff(slotIdx) {
  if (typeof assignStaffSlot === 'function') {
    assignStaffSlot(slotIdx, null);
  } else if (Array.isArray(staff) && slotIdx >= 0 && slotIdx < staff.length) {
    staff[slotIdx] = null;
    if (typeof renderCafe === 'function') renderCafe();
    if (typeof renderCaptured === 'function') renderCaptured();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
  }
}

function togglePartyFromModal() {
  if (selectedMonsterIdx !== null && selectedMonsterIdx >= 0) {
    assignMonsterToParty(selectedMonsterIdx);
  }
}

var selectedBulkReleaseIds = typeof selectedBulkReleaseIds !== 'undefined' ? selectedBulkReleaseIds : new Set();

function toggleMonsterLock(idx) {
  const m = (captured || [])[idx];
  if (!m) return;
  m.locked = !m.locked;
  openMonsterModal(idx);
  renderCaptured();
  showToast(m.locked ? 'モンスターを保護しました 🔒' : 'モンスターの保護を解除しました 🔓');
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function toggleMonsterLockFromModal() {
  if (selectedMonsterIdx !== null && selectedMonsterIdx >= 0) {
    toggleMonsterLock(selectedMonsterIdx);
  }
}

function isMonsterBlockedFromRelease(m, idx) {
  if (!m) return true;
  if (m.locked) return true;
  const inParty = (party || []).some(v => v === idx || v === m.id);
  const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
  const inStaff = (staff || []).some(v => v === idx || v === m.id);
  return inParty || inTrain || inStaff;
}

function getReleasableMonsters() {
  if (!Array.isArray(captured) || captured.length === 0) return [];
  return getSortedCapturedList()
    .filter(({ m, idx }) => !isMonsterBlockedFromRelease(m, idx))
    .map(({ m }) => m);
}

function releaseMonsterFromModal() {
  if (selectedMonsterIdx === null || selectedMonsterIdx < 0) return;
  const idx = selectedMonsterIdx;
  const m = (captured || [])[idx];
  if (!m) return;

  if (m.locked) return alert('保護（ロック）中のモンスターは野に還せません。先に保護を解除してください。');
  if ((party || []).some(v => v === idx || v === m.id)) return alert('パーティ編成中のモンスターは野に還せません。');
  if ((trainingSlots || []).some(v => v === idx || v === m.id)) return alert('訓練場配置中のモンスターは野に還せません。');
  if ((staff || []).some(v => v === idx || v === m.id)) return alert('酒場配置中のモンスターは野に還せません。');

  const plus = getMonsterPlus(m);
  const label = `${m.name} (Lv.${m.lv || 1}${plus > 0 ? ' +' + plus : ''})`;
  if (!confirm(`「${label}」を野に還しますか？\n※一度還すと元に戻せません。代わりにゴールドと素材を獲得します。`)) {
    return;
  }

  closeMonsterModal();
  selectedMonsterIdx = null;
  releaseMonstersInternal([m], false);
}

function closeBulkReleaseModal() {
  const modal = document.getElementById('bulk-release-modal');
  if (modal) modal.style.display = 'none';
}

function renderBulkReleaseModalContent() {
  const modal = document.getElementById('bulk-release-modal');
  if (!modal) return;
  const candidates = getReleasableMonsters();
  const validIdSet = new Set(candidates.map(m => m.id));
  selectedBulkReleaseIds = new Set(Array.from(selectedBulkReleaseIds).filter(id => validIdSet.has(id)));
  const selectedCount = selectedBulkReleaseIds.size;

  const gridHtml = candidates.map(m => {
    const isSel = selectedBulkReleaseIds.has(m.id);
    const disp = getMonsterVisual(m);
    const lv = Math.max(1, Number(m.lv || m.level) || 1);
    const plus = getMonsterPlus(m);
    const plusText = plus > 0 ? ` +${plus}` : '';
    return `
      <div onclick="toggleBulkReleaseSelect('${m.id}')" style="border:${isSel ? '2px solid #16a34a' : '1.5px solid #cbd5e1'};border-radius:10px;background:${isSel ? '#f0fdf4' : '#ffffff'};padding:4px;display:flex;flex-direction:column;align-items:center;position:relative;cursor:pointer;">
        <span style="position:absolute;top:2px;left:3px;font-size:8.5px;font-weight:bold;color:#334155;background:rgba(255,255,255,0.85);padding:0 2px;border-radius:3px;">Lv.${lv}${plusText}</span>
        <span style="position:absolute;top:2px;right:3px;width:15px;height:15px;border-radius:50%;border:1.5px solid ${isSel ? '#16a34a' : '#cbd5e1'};background:${isSel ? '#16a34a' : '#ffffff'};color:#ffffff;font-size:9px;font-weight:bold;display:flex;align-items:center;justify-content:center;">${isSel ? '✓' : ''}</span>
        <div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;overflow:hidden;margin-top:8px;">${renderSprite(disp, 38, '9px')}</div>
        <div style="font-size:8.5px;font-weight:bold;color:#334155;width:100%;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${m.name}</div>
      </div>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="border-color:#16a34a;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <div style="font-size:15px;font-weight:bold;color:#15803d;">🌿 選択して野に還す</div>
        <span style="background:#dcfce7;color:#15803d;border:1px solid #86efac;font-size:11px;font-weight:bold;padding:2px 8px;border-radius:10px;">選択中 ${selectedCount}/${candidates.length}匹</span>
      </div>
      <div style="font-size:10.5px;color:#475569;margin-bottom:6px;line-height:1.4;">
        保護中・配置中（パーティ/訓練場/酒場）以外のモンスターをタップで選択して野に還せます。
      </div>
      <div style="display:flex;gap:4px;margin-bottom:8px;">
        <button onclick="selectBulkReleasePreset('lv1')" style="flex:1;padding:5px 4px;border-radius:6px;border:1px solid #86efac;background:#f0fdf4;color:#15803d;font-size:10px;font-weight:bold;cursor:pointer;">Lv.1(+0)を選択</button>
        <button onclick="selectBulkReleasePreset('all')" style="flex:1;padding:5px 4px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:10px;font-weight:bold;cursor:pointer;">すべて選択</button>
        <button onclick="selectBulkReleasePreset('none')" style="flex:1;padding:5px 4px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#64748b;font-size:10px;font-weight:bold;cursor:pointer;">すべて解除</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-height:230px;overflow-y:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px;margin-bottom:12px;">
        ${gridHtml}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button class="btn-gray" style="background:#eceff1;color:#37474f;" onclick="closeBulkReleaseModal()">キャンセル</button>
        <button class="btn-coral" style="background:${selectedCount > 0 ? '#16a34a' : '#94a3b8'};" ${selectedCount === 0 ? 'disabled' : ''} onclick="executeBulkReleaseMonsters()">${selectedCount}匹を還す</button>
      </div>
    </div>
  `;
}

function toggleBulkReleaseSelect(monId) {
  if (selectedBulkReleaseIds.has(monId)) selectedBulkReleaseIds.delete(monId);
  else selectedBulkReleaseIds.add(monId);
  renderBulkReleaseModalContent();
}

function selectBulkReleasePreset(mode) {
  const candidates = getReleasableMonsters();
  if (mode === 'none') {
    selectedBulkReleaseIds.clear();
  } else if (mode === 'all') {
    selectedBulkReleaseIds = new Set(candidates.map(m => m.id));
  } else if (mode === 'lv1') {
    selectedBulkReleaseIds = new Set(candidates.filter(m => {
      const lv = Math.max(1, Number(m.lv || m.level) || 1);
      const plus = getMonsterPlus(m);
      return lv === 1 && plus === 0;
    }).map(m => m.id));
  }
  renderBulkReleaseModalContent();
}

function releaseBulkMonsters() {
  if (!Array.isArray(captured) || captured.length === 0) {
    return showToast('仲間モンスターがいません');
  }

  const candidates = getReleasableMonsters();
  if (candidates.length === 0) {
    return showToast('野に還せる仲間がいません（保護中・配置中除く）');
  }

  selectedBulkReleaseIds = new Set(candidates.filter(m => {
    const lv = Math.max(1, Number(m.lv || m.level) || 1);
    const plus = getMonsterPlus(m);
    return lv === 1 && plus === 0;
  }).map(m => m.id));

  let modal = document.getElementById('bulk-release-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'bulk-release-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1080';
    modal.onclick = closeBulkReleaseModal;
    document.body.appendChild(modal);
  }

  renderBulkReleaseModalContent();
  modal.style.display = 'flex';
}

function releaseMonstersInternal(targets, showModalResult = true) {
  if (!Array.isArray(targets) || targets.length === 0) return;

  const convertIndexToId = (arr) => Array.isArray(arr) ? arr.map(v => {
    if (typeof v === 'number' && captured[v] && captured[v].id) return captured[v].id;
    return v;
  }) : arr;
  party = convertIndexToId(party);
  trainingSlots = convertIndexToId(trainingSlots);
  staff = convertIndexToId(staff);

  const targetIds = new Set(targets.map(m => m.id));
  if (typeof breedState === 'object' && breedState) {
    if (targetIds.has(breedState.parentAId)) breedState.parentAId = '';
    if (targetIds.has(breedState.parentBId)) breedState.parentBId = '';
  }

  let earnedGold = 0;
  const gainedMats = {};
  targets.forEach(m => {
    const lv = Math.max(1, Number(m.lv || m.level) || 1);
    const plus = getMonsterPlus(m);
    earnedGold += 150 + lv * 20 + plus * 80;
    if (typeof addMaterial === 'function') {
      const matKeys = ['slime_jelly', 'fresh_meat', 'forest_herb', 'iron_scrap'];
      const k = matKeys[Math.floor(Math.random() * matKeys.length)];
      addMaterial(k, 1);
      gainedMats[k] = (gainedMats[k] || 0) + 1;
      if (lv >= 10 || plus >= 2) {
        const bonusKey = lv >= 20 ? 'star_sugar' : 'honey_nectar';
        addMaterial(bonusKey, 1);
        gainedMats[bonusKey] = (gainedMats[bonusKey] || 0) + 1;
      }
    }
  });

  gold += earnedGold;
  captured = captured.filter(m => m && !targetIds.has(m.id));

  renderCaptured();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof renderBag === 'function') renderBag();
  if (typeof renderBreedTab === 'function') renderBreedTab();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

  if (showModalResult) {
    openBulkReleaseResultModal(targets.length, earnedGold, gainedMats);
  } else {
    showToast(`野に還して +${earnedGold.toLocaleString()} G と素材を獲得しました！`);
  }
}

function executeBulkReleaseMonsters() {
  const candidates = getReleasableMonsters();
  const targets = candidates.filter(m => selectedBulkReleaseIds.has(m.id));
  if (targets.length === 0) {
    return showToast('野に還すモンスターを1体以上選択してください');
  }
  const hasTrained = targets.some(m => (Number(m.lv || m.level) || 1) >= 2 || getMonsterPlus(m) >= 1);
  if (hasTrained && !confirm(`選択した中に Lv.2以上 または +1以上 のモンスターが含まれています。\n合計 ${targets.length}匹 を本当に野に還しますか？`)) {
    return;
  }
  closeBulkReleaseModal();
  releaseMonstersInternal(targets, true);
}

function openBulkReleaseResultModal(count, earnedGold, gainedMats) {
  let modal = document.getElementById('bulk-release-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'bulk-release-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1080';
    modal.onclick = closeBulkReleaseModal;
    document.body.appendChild(modal);
  }

  const matListHtml = Object.entries(gainedMats).map(([k, cnt]) => {
    const item = (typeof ITEM_MASTER !== 'undefined' && ITEM_MASTER[k]) ? ITEM_MASTER[k] : { name: k, icon: '📦' };
    return `
      <div style="display:flex;align-items:center;gap:6px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;">
        <span style="font-size:18px;">${item.icon}</span>
        <div style="font-size:11px;font-weight:bold;color:#334155;">${item.name} <span style="color:#0284c7;">×${cnt}</span></div>
      </div>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="border-color:#16a34a;text-align:center;">
      <div style="font-size:16px;font-weight:bold;color:#15803d;margin-bottom:8px;">🌿 野に還す完了</div>
      <div style="font-size:12px;color:#475569;margin-bottom:12px;">
        <b>${count}匹</b> のモンスターを自然へ還し、以下の報酬を獲得しました！
      </div>
      <div style="background:#f8fafc;border:1.5px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:14px;display:flex;flex-direction:column;gap:6px;">
        <div style="font-size:14px;font-weight:bold;color:#d97706;margin-bottom:4px;">💰 +${earnedGold.toLocaleString()} G</div>
        ${matListHtml || '<div style="font-size:11px;color:#94a3b8;">獲得素材なし</div>'}
      </div>
      <button class="btn-coral" style="background:#16a34a;" onclick="closeBulkReleaseModal()">閉じる</button>
    </div>
  `;
  modal.style.display = 'flex';
}

function openSlotAssignModal(group, slotIdx) {
  let modal = document.getElementById('slot-assign-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'slot-assign-modal';
    modal.onclick = closeSlotAssignModal;
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.62);display:none;align-items:center;justify-content:center;z-index:9998;padding:16px;';
    document.body.appendChild(modal);
  }

  const title = group === 'party' ? '⚔️ バトルパーティを選択' : '🏋️ 訓練場に配置するモンスターを選択';
  const accent = group === 'party' ? '#0284c7' : '#2e7d32';

  let cardsHtml = '';
  getSortedCapturedList().forEach(({ m, idx }) => {
    if (!m) return;
    const inParty = (party || []).some(v => v === idx || v === m.id);
    const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
    const inStaff = (staff || []).some(v => v === idx || v === m.id);
    if (inParty || inTrain || inStaff) return;

    const disp = getMonsterVisual(m);
    const plus = getMonsterPlus(m);
    const plusText = plus > 0 ? ` +${plus}` : '';
    cardsHtml += `
      <div onclick="assignSlotDirect('${group}', ${slotIdx}, ${idx})" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:6px 4px;text-align:center;cursor:pointer;background:#ffffff;">
        <div style="display:flex;justify-content:center;height:38px;align-items:center;">${renderSprite(disp, 36, '8px')}</div>
        <div style="font-size:10px;font-weight:bold;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.name}</div>
        <div style="font-size:9.5px;color:${accent};">Lv.${m.lv || 1}${plusText}</div>
      </div>
    `;
  });

  if (!cardsHtml) {
    cardsHtml = '<div style="grid-column:1/-1;text-align:center;padding:18px 8px;font-size:11.5px;color:#64748b;">配置できる待機中のモンスターがいません</div>';
  }

  modal.innerHTML = `
    <div onclick="event.stopPropagation()" style="background:#fff;border-radius:16px;padding:14px;width:100%;max-width:340px;border:2px solid ${accent};box-shadow:0 10px 25px rgba(0,0,0,0.3);">
      <div style="font-size:14px;font-weight:bold;color:${accent};margin-bottom:8px;">${title}</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:280px;overflow-y:auto;">
        ${cardsHtml}
      </div>
      <button onclick="closeSlotAssignModal()" style="margin-top:10px;width:100%;padding:8px;border-radius:8px;border:none;background:#64748b;color:#fff;font-size:12px;font-weight:bold;cursor:pointer;">閉じる</button>
    </div>
  `;
  modal.style.display = 'flex';
}

function closeSlotAssignModal() {
  const modal = document.getElementById('slot-assign-modal');
  if (modal) modal.style.display = 'none';
}

function assignSlotDirect(group, slotIdx, capIdx) {
  const m = (captured || [])[capIdx];
  if (!m) return;
  if (group === 'party') {
    if (!Array.isArray(party)) party = [null, null, null];
    party[slotIdx] = capIdx;
    if (!state?.inBattle) resetBattleAllies();
    renderParty();
  } else if (group === 'training') {
    const maxSlots = getTrainingCap();
    if (!Array.isArray(trainingSlots)) trainingSlots = new Array(maxSlots).fill(null);
    while (trainingSlots.length < maxSlots) trainingSlots.push(null);
    trainingSlots[slotIdx] = capIdx;
    renderTraining();
  }
  closeSlotAssignModal();
  renderCaptured();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function swapSlotOrder(group, fromIdx, toIdx) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
  if (group === 'party') {
    if (!Array.isArray(party)) party = [null, null, null];
    if (fromIdx >= 3 || toIdx >= 3) return;
    const tmp = party[fromIdx];
    party[fromIdx] = party[toIdx];
    party[toIdx] = tmp;
    if (!state?.inBattle) resetBattleAllies();
    renderParty();
    renderCaptured();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast('パーティの順番を入れ替えました');
  } else if (group === 'training') {
    const maxSlots = getTrainingCap();
    if (!Array.isArray(trainingSlots)) trainingSlots = new Array(maxSlots).fill(null);
    while (trainingSlots.length < maxSlots) trainingSlots.push(null);
    if (fromIdx >= maxSlots || toIdx >= maxSlots) return;
    const tmp = trainingSlots[fromIdx];
    trainingSlots[fromIdx] = trainingSlots[toIdx];
    trainingSlots[toIdx] = tmp;
    renderTraining();
    renderCaptured();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast('訓練場の順番を入れ替えました');
  } else if (group === 'staff') {
    if (!Array.isArray(staff)) staff = [null, null, null];
    if (fromIdx >= 3 || toIdx >= 3) return;
    const tmp = staff[fromIdx];
    staff[fromIdx] = staff[toIdx];
    staff[toIdx] = tmp;
    if (typeof renderCafe === 'function') renderCafe();
    renderCaptured();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast('酒場店員の順番を入れ替えました');
  }
}

(function initSlotLongPressReorder() {
  if (typeof document === 'undefined' || window._slotReorderInitialized) return;
  window._slotReorderInitialized = true;

  const st = document.createElement('style');
  st.textContent = `
    .slot-dragging-src { opacity: 0.35 !important; transform: scale(0.95); transition: transform 0.12s, opacity 0.12s; }
    .slot-drop-target { outline: 2.5px solid #ff7043 !important; outline-offset: -2px; background: #fff3e0 !important; transform: scale(1.04); transition: transform 0.1s; }
  `;
  document.head.appendChild(st);

  const MONSTER_TOUCH_SELECTOR = '[data-slot-group][data-slot-idx][data-has-mon="1"], .mini-mon-card, .slot-box, .unit, .enemy-slot, .picker-thumb';
  let holdTimer = null;
  let dragging = false;
  let longPressTriggered = false;
  let srcEl = null;
  let srcGroup = '';
  let srcIdx = -1;
  let startX = 0;
  let startY = 0;
  let ghostEl = null;
  let currentTargetEl = null;
  let suppressClickUntil = 0;

  function cleanupDrag() {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (srcEl) srcEl.classList.remove('slot-dragging-src');
    if (currentTargetEl) currentTargetEl.classList.remove('slot-drop-target');
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    dragging = false;
    longPressTriggered = false;
    srcEl = null;
    srcGroup = '';
    srcIdx = -1;
    currentTargetEl = null;
  }

  function createGhost(el, x, y) {
    const rect = el.getBoundingClientRect();
    const clone = el.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.left = `${x - rect.width / 2}px`;
    clone.style.top = `${y - rect.height / 2}px`;
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.margin = '0';
    clone.style.zIndex = '99999';
    clone.style.pointerEvents = 'none';
    clone.style.opacity = '0.9';
    clone.style.transform = 'scale(1.08)';
    clone.style.boxShadow = '0 8px 20px rgba(0,0,0,0.28)';
    document.body.appendChild(clone);
    return clone;
  }

  function startHold(el, x, y, isSortableSlot) {
    cleanupDrag();
    srcEl = el;
    srcGroup = isSortableSlot ? (el.getAttribute('data-slot-group') || '') : '';
    srcIdx = isSortableSlot ? Number(el.getAttribute('data-slot-idx')) : -1;
    startX = x;
    startY = y;

    holdTimer = setTimeout(() => {
      if (!srcEl) return;
      longPressTriggered = true;
      suppressClickUntil = Date.now() + 500;
      if (isSortableSlot) {
        dragging = true;
        srcEl.classList.add('slot-dragging-src');
        ghostEl = createGhost(srcEl, startX, startY);
        if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
      }
    }, 300);
  }

  function moveHold(x, y, ev) {
    if (!srcEl) return;
    if (!dragging) {
      if (Math.hypot(x - startX, y - startY) > 10) {
        cleanupDrag();
      }
      return;
    }
    if (ev && ev.cancelable) ev.preventDefault();
    if (ghostEl) {
      const w = parseFloat(ghostEl.style.width) || 60;
      const h = parseFloat(ghostEl.style.height) || 60;
      ghostEl.style.left = `${x - w / 2}px`;
      ghostEl.style.top = `${y - h / 2}px`;
    }

    const under = document.elementFromPoint(x, y);
    const targetSlot = under ? under.closest(`[data-slot-group="${srcGroup}"][data-slot-idx]`) : null;
    if (currentTargetEl && currentTargetEl !== targetSlot) {
      currentTargetEl.classList.remove('slot-drop-target');
      currentTargetEl = null;
    }
    if (targetSlot && Number(targetSlot.getAttribute('data-slot-idx')) !== srcIdx) {
      currentTargetEl = targetSlot;
      currentTargetEl.classList.add('slot-drop-target');
    }
  }

  function endHold() {
    if (dragging) {
      suppressClickUntil = Date.now() + 450;
      const group = srcGroup;
      const fromIdx = srcIdx;
      const toIdx = currentTargetEl ? Number(currentTargetEl.getAttribute('data-slot-idx')) : -1;
      cleanupDrag();
      if (toIdx >= 0 && fromIdx !== toIdx) {
        swapSlotOrder(group, fromIdx, toIdx);
      }
    } else if (longPressTriggered) {
      suppressClickUntil = Date.now() + 450;
      cleanupDrag();
    } else {
      cleanupDrag();
    }
  }

  function cancelHold() {
    if (dragging || longPressTriggered) {
      suppressClickUntil = Date.now() + 450;
    }
    cleanupDrag();
  }

  document.addEventListener('contextmenu', (e) => {
    if (e.target && e.target.closest && e.target.closest(MONSTER_TOUCH_SELECTOR)) {
      e.preventDefault();
    }
  });

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const sortable = e.target.closest('[data-slot-group][data-slot-idx][data-has-mon="1"]');
    const target = sortable || e.target.closest(MONSTER_TOUCH_SELECTOR);
    if (!target) return;
    startHold(target, e.touches[0].clientX, e.touches[0].clientY, Boolean(sortable));
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!srcEl || e.touches.length !== 1) return;
    moveHold(e.touches[0].clientX, e.touches[0].clientY, e);
  }, { passive: false });

  document.addEventListener('touchend', endHold);
  document.addEventListener('touchcancel', cancelHold);

  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const sortable = e.target.closest('[data-slot-group][data-slot-idx][data-has-mon="1"]');
    const target = sortable || e.target.closest(MONSTER_TOUCH_SELECTOR);
    if (!target) return;
    startHold(target, e.clientX, e.clientY, Boolean(sortable));
  });

  document.addEventListener('mousemove', (e) => {
    if (!srcEl) return;
    moveHold(e.clientX, e.clientY, e);
  });

  document.addEventListener('mouseup', endHold);

  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
})();

let skinPickerState = {
  monIdx: -1,
  selectedSkinIdx: -1,
  selectedBgIdx: -1
};

function openSkinPickerModal() {
  if (selectedMonsterIdx === null || selectedMonsterIdx < 0) return;
  const m = (captured || [])[selectedMonsterIdx];
  if (!m) return;

  const spData = (typeof speciesSkins === 'object' && speciesSkins && speciesSkins[m.name])
    ? speciesSkins[m.name]
    : { list: [], activeIdx: -1 };
  const hasIndividualSkin = Boolean(m.customSkin) || (typeof m.customSkinIdx === 'number' && m.customSkinIdx >= -1 && m.customSkin !== undefined);

  let initSkinIdx = typeof spData.activeIdx === 'number' ? spData.activeIdx : -1;
  if (typeof m.customSkinIdx === 'number') {
    initSkinIdx = m.customSkinIdx;
  } else if (m.customSkin && Array.isArray(spData.list)) {
    const foundIdx = spData.list.indexOf(m.customSkin);
    initSkinIdx = foundIdx >= 0 ? foundIdx : -1;
  }

  skinPickerState = {
    monIdx: selectedMonsterIdx,
    selectedSkinIdx: initSkinIdx,
    selectedBgIdx: typeof m.customBgIdx === 'number' ? m.customBgIdx : -1
  };

  const titleEl = document.getElementById('skin-picker-title');
  if (titleEl) titleEl.textContent = `${m.name}の画像`;

  const chkEl = document.getElementById('skin-individual-chk');
  if (chkEl) chkEl.checked = hasIndividualSkin;

  renderSkinPickerChoices();
  renderSkinPickerPreview();

  const modal = document.getElementById('skin-picker-modal');
  if (modal) modal.style.display = 'flex';
}
window.openSkinPickerModal = openSkinPickerModal;

function closeSkinPickerModal() {
  const modal = document.getElementById('skin-picker-modal');
  if (modal) modal.style.display = 'none';
}
window.closeSkinPickerModal = closeSkinPickerModal;

function selectSkinPickerImage(idx) {
  skinPickerState.selectedSkinIdx = idx;
  renderSkinPickerChoices();
  renderSkinPickerPreview();
}
window.selectSkinPickerImage = selectSkinPickerImage;

function selectSkinPickerBg(bgIdx) {
  skinPickerState.selectedBgIdx = bgIdx;
  renderSkinPickerChoices();
  renderSkinPickerPreview();
}
window.selectSkinPickerBg = selectSkinPickerBg;

function renderSkinPickerChoices() {
  const m = (captured || [])[skinPickerState.monIdx];
  if (!m) return;

  const imgRow = document.getElementById('skin-picker-images');
  const bgRow = document.getElementById('skin-picker-bgs');
  const spData = (typeof speciesSkins === 'object' && speciesSkins && speciesSkins[m.name])
    ? speciesSkins[m.name]
    : { list: [], activeIdx: -1 };
  const list = Array.isArray(spData.list) ? spData.list : [];
  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(m.name) : '/images/mon_slime.png';

  if (imgRow) {
    let html = `
      <div class="picker-thumb ${skinPickerState.selectedSkinIdx === -1 ? 'selected' : ''}" onclick="selectSkinPickerImage(-1)">
        ${spData.activeIdx === -1 ? '<span class="picker-star">★</span>' : ''}
        ${renderSprite(defVis, 48, '10px')}
      </div>
    `;
    html += list.map((imgUrl, idx) => {
      if (String(imgUrl) === String(defVis)) return '';
      return `
        <div class="picker-thumb ${skinPickerState.selectedSkinIdx === idx ? 'selected' : ''}" onclick="selectSkinPickerImage(${idx})">
          ${spData.activeIdx === idx ? '<span class="picker-star">★</span>' : ''}
          <img src="${imgUrl}" style="width:100%;height:100%;object-fit:contain;">
        </div>
      `;
    }).join('');
    imgRow.innerHTML = html;
  }

  if (bgRow) {
    const bgs = Array.isArray(aiBackgrounds) ? aiBackgrounds : [];
    let bgHtml = `
      <div class="picker-thumb ${skinPickerState.selectedBgIdx === -1 ? 'selected' : ''}" onclick="selectSkinPickerBg(-1)" style="background:#ffffff;font-size:11px;color:#64748b;font-weight:bold;">
        なし
      </div>
    `;
    bgHtml += bgs.map((bgItem, idx) => {
      const bgUrl = typeof bgItem === 'string' ? bgItem : (bgItem ? bgItem.img : '');
      if (!bgUrl) return '';
      return `
        <div class="picker-thumb ${skinPickerState.selectedBgIdx === idx ? 'selected' : ''}" onclick="selectSkinPickerBg(${idx})">
          <img src="${bgUrl}" style="width:100%;height:100%;object-fit:cover;">
        </div>
      `;
    }).join('');
    bgRow.innerHTML = bgHtml;
  }
}

function renderSkinPickerPreview() {
  const m = (captured || [])[skinPickerState.monIdx];
  const prevBox = document.getElementById('skin-picker-preview');
  if (!m || !prevBox) return;

  const spData = (typeof speciesSkins === 'object' && speciesSkins && speciesSkins[m.name])
    ? speciesSkins[m.name]
    : { list: [] };
  const list = Array.isArray(spData.list) ? spData.list : [];
  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(m.name) : '/images/mon_slime.png';
  const imgUrl = (skinPickerState.selectedSkinIdx >= 0 && list[skinPickerState.selectedSkinIdx])
    ? list[skinPickerState.selectedSkinIdx]
    : defVis;

  const bgItem = (skinPickerState.selectedBgIdx >= 0 && Array.isArray(aiBackgrounds))
    ? aiBackgrounds[skinPickerState.selectedBgIdx]
    : null;
  const bgUrl = bgItem ? (typeof bgItem === 'string' ? bgItem : bgItem.img) : '';

  prevBox.style.backgroundImage = bgUrl ? `url(${bgUrl})` : 'none';
  prevBox.style.backgroundColor = '#ffffff';
  prevBox.innerHTML = `<div style="width:130px;height:130px;display:flex;align-items:center;justify-content:center;">${renderSprite(imgUrl, 130, '18px')}</div>`;
}

function applySkinPicker() {
  const m = (captured || [])[skinPickerState.monIdx];
  if (!m) return;

  const isIndividual = Boolean(document.getElementById('skin-individual-chk')?.checked);
  if (!speciesSkins[m.name]) speciesSkins[m.name] = { list: [], activeIdx: -1 };
  const list = Array.isArray(speciesSkins[m.name].list) ? speciesSkins[m.name].list : [];
  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(m.name) : '/images/mon_slime.png';

  if (isIndividual) {
    m.customSkinIdx = skinPickerState.selectedSkinIdx;
    m.customSkin = (skinPickerState.selectedSkinIdx >= 0 && list[skinPickerState.selectedSkinIdx])
      ? list[skinPickerState.selectedSkinIdx]
      : defVis;
  } else {
    m.customSkinIdx = null;
    m.customSkin = null;
    speciesSkins[m.name].activeIdx = skinPickerState.selectedSkinIdx;
  }
  m.customBgIdx = skinPickerState.selectedBgIdx;

  closeSkinPickerModal();
  if (!state?.inBattle) resetBattleAllies();
  renderParty();
  renderCaptured();
  renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof renderSpeciesGallery === 'function') renderSpeciesGallery();
  if (typeof updateUI === 'function') updateUI();
  openMonsterModal(skinPickerState.monIdx);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast('モンスターの画像を変更しました！');
}
window.applySkinPicker = applySkinPicker;
