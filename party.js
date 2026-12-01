// パーティ編成・訓練場・仲間一覧・モンスター詳細・野に還す (party.js)
let selectedMonsterIdx = null;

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
  return (Number(mon?.maxLv) || 20) + getMonsterPlus(mon) * 10;
}

function getTrainingCap() {
  if (typeof maxTrainingSlots !== 'undefined') return Number(maxTrainingSlots) || 3;
  if (Array.isArray(trainingSlots) && trainingSlots.length > 0) return trainingSlots.length;
  return 3;
}

function getMonsterBattleStats(mon) {
  if (!mon) return { maxHp: 50, atk: 10, ctMax: 2.0 };
  const lv = Math.max(1, Number(mon.lv) || 1);
  const plus = getMonsterPlus(mon);
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(mon.name) : null;
  const stageMul = 1 + ((Number(sp?.stage) || 1) - 1) * 0.25;
  const plusMul = 1 + plus * 0.22;

  const tavernBonus = typeof getTavernRecipeBonus === 'function' ? getTavernRecipeBonus() : { atkPct: 0, hpPct: 0 };
  const hpMul = 1 + (tavernBonus.hpPct || 0) / 100;
  const atkMul = 1 + (tavernBonus.atkPct || 0) / 100;

  const baseHp = Number(mon.baseHp) || sp?.baseHp || 65;
  const baseAtk = Number(mon.baseAtk) || sp?.baseAtk || 14;
  const bonusHp = Number(mon.bonusHp) || 0;
  const bonusAtk = Number(mon.bonusAtk) || 0;

  const maxHp = Math.floor((baseHp + (lv - 1) * 18 + bonusHp) * stageMul * plusMul * hpMul);
  const atk = Math.floor((baseAtk + (lv - 1) * 4.5 + bonusAtk) * stageMul * plusMul * atkMul);
  const ctMax = Math.max(0.85, (Number(mon.ct) || sp?.ct || 2.0) - plus * 0.04);
  return { maxHp, atk, ctMax };
}

function resetBattleAllies() {
  battleAllies = [null, null, null];
  for (let i = 0; i < 3; i++) {
    const val = (party || [])[i];
    if (val !== null && val !== undefined) {
      const m = (typeof val === 'object' && val !== null) ? val : ((captured || []).find(x => x && (x.id === val || captured.indexOf(x) === val)));
      if (m) {
        const st = getMonsterBattleStats(m);
        const sp = typeof getSpeciesData === 'function' ? getSpeciesData(m.name) : null;
        const disp = getMonsterVisual(m);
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
          ct: 0,
          ctMax: st.ctMax
        };
      }
    }
  }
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
    if (typeof renderCaptured === 'function') renderCaptured();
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
      const disp = getMonsterVisual(m);
      const plus = getMonsterPlus(m);
      const plusText = plus > 0 ? ` +${plus}` : '';
      html += `
        <div onclick="removeFromParty(${i})" style="aspect-ratio:1/1;border:1.5px solid #4fc3f7;background:#f0f9ff;border-radius:10px;padding:4px;text-align:center;cursor:pointer;position:relative;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">
          <div style="font-size:9.5px;font-weight:bold;color:#0284c7;text-align:left;">Lv.${m.lv || 1}${plusText}</div>
          <div style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 62, '10px')}</div>
        </div>
      `;
    } else {
      html += `
        <div style="aspect-ratio:1/1;border:1.5px dashed #cbd5e1;background:#f8fafc;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;font-weight:bold;">
          空き枠 ${i + 1}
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
      const disp = getMonsterVisual(m);
      const plus = getMonsterPlus(m);
      const plusText = plus > 0 ? ` +${plus}` : '';
      html += `
        <div onclick="removeFromTraining(${i})" style="aspect-ratio:1/1;border:1.5px solid #81c784;background:#f1f8e9;border-radius:10px;padding:4px;text-align:center;cursor:pointer;position:relative;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">
          <div style="font-size:9px;font-weight:bold;color:#2e7d32;text-align:left;">Lv.${m.lv || 1}${plusText}</div>
          <div style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 52, '9px')}</div>
        </div>
      `;
    } else {
      html += `
        <div style="aspect-ratio:1/1;border:1.5px dashed #cbd5e1;background:#f8fafc;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:10px;font-weight:bold;">
          訓練枠 ${i + 1}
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

  box.innerHTML = captured.map((m, idx) => {
    if (!m) return '';
    const disp = getMonsterVisual(m);
    const plus = getMonsterPlus(m);
    const plusText = plus > 0 ? ` +${plus}` : '';
    const inParty = (party || []).some(v => v === idx || v === m.id);
    const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
    const inStaff = (staff || []).some(v => v === idx || v === m.id);
    const badge = inParty ? '<span style="background:#0284c7;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">編</span>'
      : (inTrain ? '<span style="background:#2e7d32;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">訓</span>'
      : (inStaff ? '<span style="background:#e65100;color:#fff;padding:0 2px;border-radius:3px;font-size:7px;font-weight:bold;">酒</span>' : ''));
    const lockMark = m.locked ? '🔒' : '';
    const rarBorder = m.rarity === 'UR' ? '#c084fc' : (m.rarity === 'SR' ? '#f59e0b' : (m.rarity === 'R' ? '#38bdf8' : '#cbd5e1'));

    return `
      <div onclick="openMonsterModal(${idx})" class="mini-mon-card ${inParty ? 'in-party' : (inTrain ? 'train' : '')}" style="border-color:${rarBorder};aspect-ratio:1/1;position:relative;display:flex;flex-direction:column;justify-content:space-between;padding:3px;overflow:hidden;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:8.5px;font-weight:bold;color:#37474f;">
          <span>Lv.${m.lv || 1}${plusText}</span>
          <span style="display:flex;align-items:center;gap:1px;">${lockMark ? `<span>${lockMark}</span>` : ''}${badge}</span>
        </div>
        <div class="m-icon" style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 48, '9px')}</div>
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
  const skillId = (Array.isArray(m.skills) ? m.skills[0] : m.skillId) || sp?.innateSkill || null;
  const skill = (typeof SKILL_MASTER === 'object' && SKILL_MASTER[skillId]) ? SKILL_MASTER[skillId] : (typeof getSkillById === 'function' ? getSkillById(skillId) : null);
  const elemMap = { fire: '🔥 火属性', water: '💧 水属性', wind: '🍃 風属性', sky: '⚡ 空属性', earth: '🪨 地属性', light: '✨ 光属性', dark: '🌙 闇属性', none: '⚪ 無属性' };
  const elemLabel = elemMap[m.elem || sp?.elem || 'none'] || '無属性';
  const needExp = Math.floor(25 * Math.pow(1.22, (Number(m.lv) || 1) - 1));
  const curExp = Number(m.exp) || 0;

  const inParty = (party || []).some(v => v === idx || v === m.id);

  const spriteEl = document.getElementById('modal-mon-sprite');
  const nameEl = document.getElementById('modal-mon-name');
  const rarityEl = document.getElementById('modal-mon-rarity');
  const lvEl = document.getElementById('modal-mon-lv');
  const atkEl = document.getElementById('modal-mon-atk');
  const terrainEl = document.getElementById('modal-mon-terrain');
  const skillEl = document.getElementById('modal-mon-skill');
  const traitEl = document.getElementById('modal-mon-trait');
  const partyBtn = document.getElementById('modal-party-btn');

  if (spriteEl) spriteEl.innerHTML = renderSprite(disp, 58, '12px');
  if (nameEl) nameEl.textContent = `${m.name} ${plus > 0 ? `+${plus}` : ''}`;
  if (rarityEl) { rarityEl.textContent = ''; rarityEl.style.display = 'none'; }
  if (lvEl) lvEl.textContent = `Lv.${m.lv || 1} / ${maxLv} (EXP: ${curExp}/${needExp})`;
  if (atkEl) atkEl.textContent = `HP: ${st.maxHp} ｜ 攻撃力: ${st.atk} ｜ CT: ${st.ctMax.toFixed(2)}s`;
  if (terrainEl) terrainEl.textContent = elemLabel;
  if (skillEl) skillEl.textContent = skill ? `${skill.name}（威力${Math.round((skill.mult||1)*100)}%）` : (skillId || '通常攻撃');
  if (traitEl) {
    const traitId = Array.isArray(m.traits) ? m.traits[0] : (m.trait || sp?.innateTrait || 'valor');
    const tr = typeof getMonsterTrait === 'function' ? getMonsterTrait(traitId) : { name: traitId, desc: '' };
    traitEl.textContent = `${tr.name}: ${tr.desc}`;
  }
  if (partyBtn) {
    partyBtn.textContent = inParty ? '⚔️ パーティから外す' : '⚔️ パーティに編成する';
    partyBtn.onclick = () => {
      if (inParty) {
        const pIdx = party.findIndex(v => v === idx || v === m.id);
        if (pIdx !== -1) removeFromParty(pIdx);
      } else {
        assignMonsterToParty(idx);
      }
      closeMonsterModal();
    };
  }
  const staffBtn = document.getElementById('modal-staff-btn') || document.getElementById('modal-cafe-btn');
  if (staffBtn && staffBtn.textContent.includes('カフェ')) {
    staffBtn.textContent = staffBtn.textContent.replace('カフェ店員', '酒場スタッフ').replace('カフェ', '酒場スタッフ');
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
  if (selectedMonsterIdx !== null && selectedMonsterIdx >= 0) {
    if (typeof openStaffSelectModal === 'function') {
      closeMonsterModal();
      openStaffSelectModal(0);
    }
  }
}

function togglePartyFromModal() {
  if (selectedMonsterIdx !== null && selectedMonsterIdx >= 0) {
    assignMonsterToParty(selectedMonsterIdx);
  }
}

function toggleMonsterLock(idx) {
  const m = (captured || [])[idx];
  if (!m) return;
  m.locked = !m.locked;
  openMonsterModal(idx);
  renderCaptured();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
}

function getBulkReleaseTargets() {
  if (!Array.isArray(captured) || captured.length === 0) return [];
  return captured.filter((m, idx) => {
    if (!m) return false;
    if (m.locked) return false;
    const inParty = (party || []).some(v => v === idx || v === m.id);
    const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
    const inStaff = (staff || []).some(v => v === idx || v === m.id);
    if (inParty || inTrain || inStaff) return false;
    const lv = Math.max(1, Number(m.lv || m.level) || 1);
    const plus = getMonsterPlus(m);
    return lv === 1 && plus === 0;
  });
}

function closeBulkReleaseModal() {
  const modal = document.getElementById('bulk-release-modal');
  if (modal) modal.style.display = 'none';
}

function releaseBulkMonsters() {
  if (!Array.isArray(captured) || captured.length === 0) {
    return showToast('仲間モンスターがいません');
  }

  const targets = getBulkReleaseTargets();
  if (targets.length === 0) {
    return showToast('対象となる Lv.1（+0）の仲間がいません（配置中・保護中除く）');
  }

  let modal = document.getElementById('bulk-release-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'bulk-release-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1080';
    modal.onclick = closeBulkReleaseModal;
    document.body.appendChild(modal);
  }

  const grouped = new Map();
  targets.forEach(m => {
    const key = m.name || 'モンスター';
    if (!grouped.has(key)) {
      grouped.set(key, { sample: m, name: key, count: 0 });
    }
    grouped.get(key).count += 1;
  });

  const gridHtml = Array.from(grouped.values()).map(g => {
    const disp = getMonsterVisual(g.sample);
    return `
      <div style="border:1.5px solid #cbd5e1;border-radius:10px;background:#ffffff;padding:4px;display:flex;flex-direction:column;align-items:center;position:relative;">
        <span style="position:absolute;top:2px;right:3px;background:#16a34a;color:#ffffff;font-size:9px;font-weight:bold;padding:0 4px;border-radius:6px;">×${g.count}</span>
        <div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;overflow:hidden;">${renderSprite(disp, 38, '9px')}</div>
        <div style="font-size:9px;font-weight:bold;color:#334155;width:100%;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${g.name}</div>
      </div>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="border-color:#16a34a;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <div style="font-size:15px;font-weight:bold;color:#15803d;">🌿 まとめて野に還す確認</div>
        <span style="background:#dcfce7;color:#15803d;border:1px solid #86efac;font-size:11px;font-weight:bold;padding:2px 8px;border-radius:10px;">合計 ${targets.length}匹</span>
      </div>
      <div style="font-size:11px;color:#475569;margin-bottom:8px;line-height:1.4;">
        未配置・未保護の <b>Lv.1（+0のみ）</b> 合計 <b>${targets.length}匹</b> を野に還し、ゴールドと食材・素材に還元します。
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-height:220px;overflow-y:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px;margin-bottom:12px;">
        ${gridHtml}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button class="btn-gray" style="background:#eceff1;color:#37474f;" onclick="closeBulkReleaseModal()">キャンセル</button>
        <button class="btn-coral" style="background:#16a34a;" onclick="executeBulkReleaseMonsters()">${targets.length}匹を還す</button>
      </div>
    </div>
  `;
  modal.style.display = 'flex';
}

function executeBulkReleaseMonsters() {
  const targets = getBulkReleaseTargets();
  closeBulkReleaseModal();
  if (targets.length === 0) {
    return showToast('対象となる Lv.1（+0）の仲間がいません');
  }

  const convertIndexToId = (arr) => Array.isArray(arr) ? arr.map(v => {
    if (typeof v === 'number' && captured[v] && captured[v].id) return captured[v].id;
    return v;
  }) : arr;
  party = convertIndexToId(party);
  trainingSlots = convertIndexToId(trainingSlots);
  staff = convertIndexToId(staff);

  const targetIds = new Set(targets.map(m => m.id));
  let earnedGold = 0;
  const gainedMats = {};
  targets.forEach(m => {
    const lv = Number(m.lv) || 1;
    earnedGold += 150 + lv * 20;
    if (typeof addMaterial === 'function') {
      const matKeys = ['slime_jelly', 'fresh_meat', 'forest_herb', 'iron_scrap'];
      const k = matKeys[Math.floor(Math.random() * matKeys.length)];
      addMaterial(k, 1);
      gainedMats[k] = (gainedMats[k] || 0) + 1;
    }
  });

  gold += earnedGold;
  captured = captured.filter(m => m && !targetIds.has(m.id));

  renderCaptured();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof renderBag === 'function') renderBag();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

  openBulkReleaseResultModal(targets.length, earnedGold, gainedMats);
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
