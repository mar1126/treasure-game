// 冒険者の酒場・看板店員・料理売上リアルタイム連動 (cafe.js)
function getCafeIncome() {
  const baseLv = Math.max(1, Number(typeof cafeLv !== 'undefined' ? cafeLv : 1) || 1);
  let staffBonus = 0;
  const staffList = (typeof staff !== 'undefined' && Array.isArray(staff)) ? staff : [];
  const capList = (typeof captured !== 'undefined' && Array.isArray(captured)) ? captured : [];
  staffList.forEach(val => {
    if (val !== null && val !== undefined) {
      const m = capList[val] || capList.find(x => x && x.id === val);
      if (m) {
        const rarMul = m.rarity === 'UR' ? 3.5 : (m.rarity === 'SR' ? 2.2 : (m.rarity === 'R' ? 1.5 : 1.0));
        staffBonus += Math.floor((6 + (Number(m.lv) || 1) * 2.5) * rarMul);
      }
    }
  });

  const recipeBonus = typeof getTavernRecipeBonus === 'function' ? getTavernRecipeBonus().extraGps : 0;
  return Math.floor(baseLv * 8 + staffBonus + recipeBonus);
}

function getCafeDailyIncome() {
  return Math.floor(getCafeIncome() * 24);
}

function getJstDateKey(timestamp = Date.now()) {
  const jst = new Date(timestamp + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}

function showDailyCafePayoutModal(payoutGold, nextPendingGold, dateKey) {
  let modal = document.getElementById('daily-cafe-payout-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'daily-cafe-payout-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1190';
    modal.onclick = closeDailyCafePayoutModal;
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="border-color:#ffb300;text-align:center;">
      <div style="font-size:32px;margin-bottom:6px;">🍺</div>
      <div style="font-size:16px;font-weight:bold;color:#e65100;margin-bottom:6px;">酒場の売上を受け取りました！</div>
      <div style="font-size:11.5px;color:#546e7a;margin-bottom:12px;">
        ${dateKey} 0:00（JST）確定分
      </div>
      <div style="background:#fff8e1;border:1.5px solid #ffe0b2;border-radius:12px;padding:12px;margin-bottom:10px;">
        <div style="font-size:11px;color:#d84315;font-weight:bold;margin-bottom:4px;">前日0時に確定した1日分の売上</div>
        <div style="font-size:20px;font-weight:900;color:#ef6c00;">+${Math.floor(payoutGold).toLocaleString()} G</div>
      </div>
      <div style="font-size:11px;color:#64748b;margin-bottom:14px;">
        明日0時の入金予定額: <b style="color:#0277bd;">+${Math.floor(nextPendingGold).toLocaleString()} G</b><br>
        <span style="font-size:10px;">（現在の時間売上レートで0時に確定しました）</span>
      </div>
      <button class="btn-coral" onclick="closeDailyCafePayoutModal()">確認</button>
    </div>
  `;
  modal.style.display = 'flex';
}

function closeDailyCafePayoutModal() {
  const modal = document.getElementById('daily-cafe-payout-modal');
  if (modal) modal.style.display = 'none';
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function checkDailyCafePayout(showModal = true) {
  if (typeof isGameTabBlocked === 'function' && isGameTabBlocked()) return;
  if (typeof gold === 'undefined') return;
  const todayKey = getJstDateKey();
  const lastDate = typeof cafeLastPayoutDate !== 'undefined' ? String(cafeLastPayoutDate || '') : '';

  if (!lastDate) {
    if (typeof cafeLastPayoutDate !== 'undefined') cafeLastPayoutDate = todayKey;
    if (typeof cafePendingDailyGold !== 'undefined') cafePendingDailyGold = getCafeDailyIncome();
    if (typeof renderCafe === 'function') renderCafe();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    return;
  }

  if (lastDate < todayKey) {
    const payout = Math.max(0, Math.floor(Number(typeof cafePendingDailyGold !== 'undefined' ? cafePendingDailyGold : 0) || 0));
    const nextPending = getCafeDailyIncome();
    if (payout > 0) {
      gold += payout;
    }
    if (typeof cafePendingDailyGold !== 'undefined') cafePendingDailyGold = nextPending;
    if (typeof cafeLastPayoutDate !== 'undefined') cafeLastPayoutDate = todayKey;

    if (typeof renderCafe === 'function') renderCafe();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

    if (payout > 0 && showModal) {
      setTimeout(() => showDailyCafePayoutModal(payout, nextPending, todayKey), 500);
    }
  }
}

window.getCafeIncome = getCafeIncome;
window.calcCafeIncome = getCafeIncome;
window.getCafeDailyIncome = getCafeDailyIncome;
window.getJstDateKey = getJstDateKey;
window.checkDailyCafePayout = checkDailyCafePayout;
window.showDailyCafePayoutModal = showDailyCafePayoutModal;
window.closeDailyCafePayoutModal = closeDailyCafePayoutModal;

if (!window._tavernDailyCheckTimer) {
  window._tavernDailyCheckTimer = setInterval(() => {
    if (typeof isGameTabBlocked === 'function' && isGameTabBlocked()) return;
    if (typeof isSaveReady !== 'undefined' && !isSaveReady) return;
    checkDailyCafePayout(true);
  }, 60000);
}

function upgradeCafe() {
  const cost = Number(typeof cafeUpgradeCost !== 'undefined' ? cafeUpgradeCost : (typeof cafeCost !== 'undefined' ? cafeCost : 80)) || 80;
  if (gold < cost) return alert(`ゴールドが足りません（${cost.toLocaleString()} G 必要）`);
  gold -= cost;
  cafeLv = (Number(cafeLv) || 1) + 1;
  const nextCost = Math.floor(cost * 1.65);
  if (typeof cafeUpgradeCost !== 'undefined') cafeUpgradeCost = nextCost;
  if (typeof cafeCost !== 'undefined') cafeCost = nextCost;
  renderCafe();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast(`酒場ランクが Lv.${cafeLv} に上がりました！`);
}


function openStaffSelectModal(slotIdx) {
  let modal = document.getElementById('staff-modal');
  let listEl = document.getElementById('staff-select-list');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'staff-modal';
    modal.onclick = closeStaffSelectModal;
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.62);display:none;align-items:center;justify-content:center;z-index:9998;';
    modal.innerHTML = `<div onclick="event.stopPropagation()" style="background:#fff;border-radius:16px;padding:14px;width:90%;max-width:340px;">
      <div style="font-size:14px;font-weight:bold;color:#e65100;margin-bottom:8px;">🐾 看板店員を選択</div>
      <div id="staff-select-list"></div>
      <button onclick="closeStaffSelectModal()" style="margin-top:10px;width:100%;padding:8px;border-radius:8px;border:none;background:#64748b;color:#fff;font-size:12px;font-weight:bold;cursor:pointer;">閉じる</button>
    </div>`;
    document.body.appendChild(modal);
    listEl = document.getElementById('staff-select-list');
  }

  let html = `<button onclick="assignStaffSlot(${slotIdx}, null)" style="width:100%;padding:8px;margin-bottom:8px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font-size:12px;font-weight:bold;cursor:pointer;">店員を外す（空きにする）</button>`;
  html += `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:260px;overflow-y:auto;">`;

  const sortedList = typeof getSortedCapturedList === 'function'
    ? getSortedCapturedList()
    : (captured || []).map((m, idx) => ({ m, idx }));

  sortedList.forEach(({ m, idx }) => {
    if (!m) return;
    const inParty = (party || []).some(v => v === idx || v === m.id);
    const inTrain = (trainingSlots || []).some(v => v === idx || v === m.id);
    const alreadyStaff = (staff || []).some((v, sIdx) => sIdx !== slotIdx && (v === idx || v === m.id));
    if (inParty || inTrain || alreadyStaff) return;

    const disp = typeof getMonsterVisual === 'function' ? getMonsterVisual(m) : (typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(m.name) : 'EMBLEM:none:魔');
    html += `
      <div onclick="assignStaffSlot(${slotIdx}, ${idx})" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:6px 4px;text-align:center;cursor:pointer;background:#ffffff;">

        <div style="display:flex;justify-content:center;">${renderSprite(disp, 36, '8px')}</div>
        <div style="font-size:10px;font-weight:bold;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.name}</div>
        <div style="font-size:9.5px;color:#0284c7;">Lv.${m.lv || 1}</div>
      </div>
    `;
  });
  html += `</div>`;
  listEl.innerHTML = html;
  modal.style.display = 'flex';
}

function closeStaffSelectModal() {
  const modal = document.getElementById('staff-modal');
  if (modal) modal.style.display = 'none';
}

function assignStaffSlot(slotIdx, capturedIdx) {
  if (capturedIdx !== null && capturedIdx !== undefined) {
    const m = (captured || [])[capturedIdx];
    if (m) {
      const inParty = (party || []).some(v => v === capturedIdx || v === m.id);
      const inTrain = (trainingSlots || []).some(v => v === capturedIdx || v === m.id);
      if (inParty) return alert('パーティに編成されているモンスターは酒場に配置できません');
      if (inTrain) return alert('訓練場に配置されているモンスターは酒場に配置できません');
    }
  }
  if (!Array.isArray(staff)) staff = [null, null, null];
  staff[slotIdx] = capturedIdx;
  closeStaffSelectModal();

  renderCafe();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function renderCafe() {
  const pane = document.getElementById('tab-cafe');
  if (!pane) return;

  const firstCard = pane.querySelector('.card');

  const income = getCafeIncome();
  const dailyEstimate = getCafeDailyIncome();
  const pendingDaily = Math.max(0, Math.floor(Number(typeof cafePendingDailyGold !== 'undefined' ? cafePendingDailyGold : 0) || 0));
  const lv = Number(typeof cafeLv !== 'undefined' ? cafeLv : 1) || 1;
  const cost = Number(typeof cafeUpgradeCost !== 'undefined' ? cafeUpgradeCost : (typeof cafeCost !== 'undefined' ? cafeCost : 80)) || 80;

  let staffHtml = `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;">`;
  for (let i = 0; i < 3; i++) {
    const val = (staff || [])[i];
    const m = (val !== null && val !== undefined) ? ((captured || [])[val] || (captured || []).find(x => x && x.id === val)) : null;
    if (m) {
      const capIdx = (captured || []).indexOf(m);
      const disp = typeof getMonsterVisual === 'function' ? getMonsterVisual(m) : (typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(m.name) : 'EMBLEM:none:魔');
      staffHtml += `

        <div data-slot-group="staff" data-slot-idx="${i}" data-has-mon="1" onclick="${capIdx >= 0 && typeof openMonsterModal === 'function' ? `openMonsterModal(${capIdx})` : `openStaffSelectModal(${i})`}" style="border:1.5px solid #ffb74d;background:#fff8e1;border-radius:12px;padding:8px 4px;text-align:center;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          <div style="font-size:9.5px;color:#e65100;font-weight:bold;">看板店員 ${i + 1}</div>
          <div style="display:flex;justify-content:center;margin:3px 0;">${renderSprite(disp, 40, '8px')}</div>
          <div style="font-size:10.5px;font-weight:bold;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.name}</div>
          <div style="font-size:9.5px;color:#0284c7;">Lv.${m.lv || 1}</div>
        </div>
      `;
    } else {
      staffHtml += `
        <div data-slot-group="staff" data-slot-idx="${i}" onclick="openStaffSelectModal(${i})" style="border:1.5px dashed #cbd5e1;background:#f8fafc;border-radius:12px;padding:14px 4px;text-align:center;cursor:pointer;color:#94a3b8;font-size:11px;font-weight:bold;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;">
          ＋<br>店員配置
        </div>
      `;
    }
  }
  staffHtml += `</div>`;

  if (firstCard && firstCard.id !== 'tavern-recipe-card') {
    firstCard.innerHTML = `
      <div class="card-title">🍺 冒険者の酒場（毎日0時一括入金）</div>
      <div style="display:flex;justify-content:space-between;align-items:center;background:#fff3e0;border:1px solid #ffe0b2;border-radius:10px;padding:8px 10px;">
        <div>
          <div style="font-size:12px;font-weight:bold;color:#e65100;">酒場ランク Lv.${lv}</div>
          <div style="font-size:13px;font-weight:900;color:#d84315;">現在レート: +${income.toLocaleString()} G / 時</div>
          <div style="font-size:10.5px;color:#8d6e63;margin-top:2px;">明日0時入金予定: <b>+${pendingDaily.toLocaleString()} G</b>（次回確定見込: +${dailyEstimate.toLocaleString()} G/日）</div>
        </div>
        <button onclick="upgradeCafe()" style="padding:8px 12px;border-radius:10px;border:none;background:#ff7043;color:#ffffff;font-size:11px;font-weight:bold;cursor:pointer;flex-shrink:0;">拡張 (${cost.toLocaleString()}G)</button>
      </div>
      <div style="font-size:11.5px;font-weight:bold;color:#5d4037;margin-top:10px;">🐾 看板モンスター店員（最大3体）</div>
      ${staffHtml}
    `;
  }

  if (typeof renderTavernRecipesSection === 'function') {
    renderTavernRecipesSection();
  }

}

