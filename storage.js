// セーブデータ構築・ローカル＆クラウド自動保存・ロード復元 (storage.js)
if (typeof autoSaveTimer === 'undefined') {
  var autoSaveTimer = null;
}
if (typeof lastCloudSaveAt === 'undefined') {
  var lastCloudSaveAt = 0;
}

if (typeof tabChannel === 'undefined') {
  var tabChannel = null;
}
if (typeof tabInstanceId === 'undefined' || !tabInstanceId) {
  var tabInstanceId = sessionStorage.getItem('ff_tab_instance_id');
  if (!tabInstanceId) {
    tabInstanceId = 'TAB-' + Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem('ff_tab_instance_id', tabInstanceId);
  }
}
let isReadOnlyTab = false;
let multiTabDetected = false;
let multiTabConflictCount = 0;

function claimActiveTabSession() {
  multiTabDetected = false;
  multiTabConflictCount = 0;
  try {
    localStorage.setItem('ff_active_tab_session', JSON.stringify({ id: tabInstanceId, at: Date.now(), active: true }));
    if (tabChannel) {
      tabChannel.postMessage({ type: 'TAB_CLAIMED', senderId: tabInstanceId });
    }
  } catch (e) {}
  const overlay = document.getElementById('multi-tab-overlay');
  if (overlay) overlay.remove();
  showToast('このタブでプレイを再開しました');
}
window.claimActiveTabSession = claimActiveTabSession;

function checkMultiTabConflict() {
  if (window.self !== window.top) return false;
  try {
    const key = 'ff_active_tab_session';
    const now = Date.now();
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.id && data.id !== tabInstanceId && data.active && (now - data.at) < 5000) {
        showMultiTabErrorOverlay();
        return true;
      }
    }
    localStorage.setItem(key, JSON.stringify({ id: tabInstanceId, at: now, active: document.visibilityState !== 'hidden' }));
  } catch (e) {}
  return false;
}

function showMultiTabErrorOverlay() {
  if (window.self !== window.top) return;
  if (document.getElementById('multi-tab-overlay')) return;
  multiTabDetected = true;
  const overlay = document.createElement('div');
  overlay.id = 'multi-tab-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.92);z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;padding:20px;text-align:center;font-family:sans-serif;';
  overlay.innerHTML = `
    <div style="font-size:42px;margin-bottom:12px;">⚠️</div>
    <div style="font-size:18px;font-weight:bold;margin-bottom:8px;color:#f87171;">複数のタブで開かれています</div>
    <div style="font-size:13px;color:#cbd5e1;max-width:320px;line-height:1.5;margin-bottom:20px;">
      セーブデータの破損を防ぐため、1つのタブでのみ操作を推奨しています。<br>このタブでプレイを続ける場合は下のボタンを押してください。
    </div>
    <button onclick="claimActiveTabSession()" style="padding:10px 22px;border-radius:10px;border:none;background:#0284c7;color:#fff;font-size:13px;font-weight:bold;cursor:pointer;box-shadow:0 3px 10px rgba(2,132,199,0.4);">このタブでプレイを続ける</button>
  `;
  document.body && document.body.appendChild(overlay);
}

setInterval(() => {
  if (window.self !== window.top) return;
  if (multiTabDetected) return;
  try {
    const key = 'ff_active_tab_session';
    const now = Date.now();
    const isVisible = document.visibilityState !== 'hidden';
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.id && data.id !== tabInstanceId && data.active && (now - data.at) < 5000) {
        if (isVisible) {
          multiTabConflictCount++;
          if (multiTabConflictCount >= 2) {
            showMultiTabErrorOverlay();
            return;
          }
        }
      } else {
        multiTabConflictCount = 0;
      }
    }
    if (isVisible) {
      localStorage.setItem(key, JSON.stringify({ id: tabInstanceId, at: now, active: true }));
    }
  } catch (e) {}
}, 2500);

function initTabSyncChannel() {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    if (!tabChannel) {
      tabChannel = new BroadcastChannel('ff_tab_sync_channel');
      tabChannel.onmessage = (event) => {
        const data = event.data;
        if (!data) return;
        if (data.type === 'SAVE_UPDATED' && data.senderId !== tabInstanceId) {
          if (data.payload && typeof applySaveData === 'function') {
            applySaveData(data.payload);
          }
        }
      };
    }
  } catch (e) {}
}

function getLocalSaveKey() {
  return 'ff_save_' + (userId || 'default');
}

function buildSavePayload() {
  const curMaxStamina = typeof maxStamina !== 'undefined' ? Number(maxStamina) : (typeof MAX_STAMINA !== 'undefined' ? Number(MAX_STAMINA) : 30);
  return {
    v: 69,
    savedAt: Date.now(),
    userName: playerName || 'ハンター',
    gold: Number(gold) || 0,
    gem: Number(gem) || 0,
    stamina: Number(stamina) || 0,
    maxStamina: curMaxStamina || 30,
    staminaUpdatedAt: Number(staminaUpdatedAt) || Date.now(),
    stage: Number(state?.stage) || 1,
    floor: Number(state?.floor) || 1,
    maxStage: Number(state?.maxStage) || 1,
    maxFloor: Number(state?.maxFloor) || 1,
    maxFloorByStage: state?.maxFloorByStage || { 1: 1 },
    captured: Array.isArray(captured) ? captured : [],
    maxCaptured: Number(maxCaptured) || 50,
    party: Array.isArray(party) ? party : [null, null, null],
    trainingSlots: Array.isArray(trainingSlots) ? trainingSlots : [null, null, null],
    maxTrainingSlots: Number(maxTrainingSlots) || 3,
    cafeLv: Number(cafeLv) || 1,
    cafeUpgradeCost: Number(typeof cafeUpgradeCost !== 'undefined' ? cafeUpgradeCost : 80),
    staff: Array.isArray(staff) ? staff : [null, null, null],
    materials: (typeof materials === 'object' && materials) ? materials : {},
    unlockedRecipes: Array.isArray(unlockedRecipes) ? unlockedRecipes : [],
    recipeLevels: (typeof recipeLevels === 'object' && recipeLevels) ? recipeLevels : {},
    landTankTier: Number(landTankTier) || 0,
    landTankLv: Number(landTankLv) || 1,
    landUpCost: Number(landUpCost) || 500,
    autoUnlocked: Boolean(autoUnlocked),
    autoActive: Boolean(autoActive),
    speed2xUnlocked: Boolean(speed2xUnlocked),
    speed2xActive: Boolean(speed2xActive),
    staminaFastUnlocked: Boolean(staminaFastUnlocked),
    waveStopMode: Boolean(waveStopMode),
    speciesSkins: (typeof speciesSkins === 'object' && speciesSkins) ? speciesSkins : {},
    aiBackgrounds: Array.isArray(aiBackgrounds) ? aiBackgrounds : [],
    aiStamps: Array.isArray(aiStamps) ? aiStamps : [],
    iconConfig: iconConfig || { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 }
  };
}

function saveToLocalOnly(payload) {
  try {
    const data = payload || buildSavePayload();
    localStorage.setItem(getLocalSaveKey(), JSON.stringify(data));
    if (tabChannel) {
      tabChannel.postMessage({ type: 'SAVE_UPDATED', senderId: tabInstanceId, payload: data });
    }
  } catch (e) {}
}

function setSaveBadgeStatus(text, isOk = true) {
  const el = document.getElementById('save-indicator') || document.getElementById('save-status');
  if (!el) return;
  el.textContent = text;
  el.style.background = isOk ? '#e0f2f1' : '#fff3e0';
  el.style.color = isOk ? '#00897b' : '#e65100';
}

async function syncSaveToCloud(force = false) {
  if (!userId) return;
  const now = Date.now();
  if (!force && now - lastCloudSaveAt < 2000) return;
  lastCloudSaveAt = now;


  const payload = buildSavePayload();
  saveToLocalOnly(payload);
  setSaveBadgeStatus('保存中...', false);

  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: userId,
        user_name: payload.userName,
        max_stage: payload.maxStage,
        max_floor: payload.maxFloor,
        save_json: JSON.stringify(payload)
      })
    });
    if (!res.ok) throw new Error();
    setSaveBadgeStatus('☁️保存済', true);
  } catch (e) {
    setSaveBadgeStatus('端末保存', false);
  }
}

function triggerAutoSave(immediateCloud = false) {
  saveToLocalOnly();
  if (immediateCloud) {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    syncSaveToCloud(true);
    return;
  }
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => syncSaveToCloud(false), 2500);
}

function applySaveData(d) {
  if (!d || typeof d !== 'object') return;
  if (d.userName) playerName = String(d.userName);
  if (typeof d.gold === 'number') gold = d.gold;
  if (typeof d.gem === 'number') gem = d.gem;
  if (typeof d.stamina === 'number') stamina = d.stamina;
  if (typeof d.maxStamina === 'number') {
    if (typeof maxStamina !== 'undefined') maxStamina = d.maxStamina;
  }
  if (typeof d.staminaUpdatedAt === 'number') staminaUpdatedAt = d.staminaUpdatedAt;

  if (typeof state === 'object' && state) {
    if (d.stage) state.stage = Number(d.stage) || 1;
    if (d.floor) state.floor = Number(d.floor) || 1;
    if (d.maxStage) state.maxStage = Number(d.maxStage) || 1;
    if (d.maxFloor) state.maxFloor = Number(d.maxFloor) || 1;
    if (d.maxFloorByStage && typeof d.maxFloorByStage === 'object') {
      state.maxFloorByStage = d.maxFloorByStage;
    }
  }

  if (Array.isArray(d.captured)) captured = d.captured;
  if (typeof d.maxCaptured === 'number') maxCaptured = d.maxCaptured;
  if (Array.isArray(d.party)) party = d.party;
  if (Array.isArray(d.trainingSlots)) trainingSlots = d.trainingSlots;
  if (typeof d.maxTrainingSlots === 'number') maxTrainingSlots = d.maxTrainingSlots;

  if (typeof d.cafeLv === 'number') cafeLv = d.cafeLv;
  if (typeof d.cafeUpgradeCost === 'number' && typeof cafeUpgradeCost !== 'undefined') cafeUpgradeCost = d.cafeUpgradeCost;
  if (Array.isArray(d.staff)) staff = d.staff;

  materials = (d.materials && typeof d.materials === 'object') ? d.materials : {};
  unlockedRecipes = Array.isArray(d.unlockedRecipes) ? d.unlockedRecipes : [];
  recipeLevels = (d.recipeLevels && typeof d.recipeLevels === 'object') ? d.recipeLevels : {};

  if (typeof d.landTankTier === 'number') landTankTier = d.landTankTier;
  if (typeof d.landTankLv === 'number') landTankLv = d.landTankLv;
  if (typeof d.landUpCost === 'number') landUpCost = d.landUpCost;

  if (typeof d.autoUnlocked === 'boolean') autoUnlocked = d.autoUnlocked;
  if (typeof d.autoActive === 'boolean') autoActive = d.autoActive;
  if (typeof d.speed2xUnlocked === 'boolean') speed2xUnlocked = d.speed2xUnlocked;
  if (typeof d.speed2xActive === 'boolean') speed2xActive = d.speed2xActive;
  if (typeof d.staminaFastUnlocked === 'boolean') staminaFastUnlocked = d.staminaFastUnlocked;
  if (typeof d.waveStopMode === 'boolean') waveStopMode = d.waveStopMode;

  if (d.speciesSkins && typeof d.speciesSkins === 'object') speciesSkins = d.speciesSkins;
  if (Array.isArray(d.aiBackgrounds)) aiBackgrounds = d.aiBackgrounds;
  if (Array.isArray(d.aiStamps)) aiStamps = d.aiStamps;
  if (d.iconConfig && typeof d.iconConfig === 'object') iconConfig = d.iconConfig;

  if (!window._offlineIncomeProcessed && d.savedAt && typeof getCafeIncome === 'function' && typeof gold !== 'undefined') {
    const now = Date.now();
    const elapsedSeconds = Math.floor((now - Number(d.savedAt)) / 1000);
    if (elapsedSeconds >= 10 && elapsedSeconds > 0) {
      window._offlineIncomeProcessed = true;
      const effectiveSeconds = Math.min(elapsedSeconds, 12 * 3600);
      const gps = getCafeIncome();
      const offlineGain = Math.floor(gps * effectiveSeconds);
      if (offlineGain > 0) {
        gold += offlineGain;
        if (typeof updateUI === 'function') updateUI();
        const savedElapsed = effectiveSeconds;
        setTimeout(() => {
          showOfflineBonusModal(savedElapsed, offlineGain);
        }, 800);
      }
    }
    d.savedAt = now;
    if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  }

  const nameInp = document.getElementById('player-name');
  if (nameInp) nameInp.value = playerName;
  const hudName = document.getElementById('hud-name');
  if (hudName) hudName.textContent = playerName;

  if (typeof renderStageBackground === 'function') renderStageBackground();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof renderBag === 'function') renderBag();
  if (typeof renderTavernRecipesSection === 'function') renderTavernRecipesSection();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  if (typeof updateUI === 'function') updateUI();
}

function showOfflineBonusModal(totalSeconds, goldGain) {
  let modal = document.getElementById('offline-bonus-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'offline-bonus-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1190';
    modal.onclick = closeOfflineBonusModal;
    document.body.appendChild(modal);
  }

  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const timeStr = [
    hours > 0 ? `${hours}時間` : '',
    mins > 0 ? `${mins}分` : '',
    hours === 0 && mins === 0 ? `${secs}秒` : ''
  ].filter(Boolean).join('') || '数秒';

  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="border-color:#ffb300;text-align:center;">
      <div style="font-size:32px;margin-bottom:6px;">💤</div>
      <div style="font-size:16px;font-weight:bold;color:#e65100;margin-bottom:6px;">おかえりなさいませ！</div>
      <div style="font-size:12px;color:#546e7a;margin-bottom:12px;">
        離れていた時間: <b style="color:#0277bd;">${timeStr}</b>
      </div>
      <div style="background:#fff8e1;border:1.5px solid #ffe0b2;border-radius:12px;padding:12px;margin-bottom:14px;">
        <div style="font-size:11px;color:#d84315;font-weight:bold;margin-bottom:4px;">ログアウト中の売上が自動加算されました</div>
        <div style="font-size:18px;font-weight:900;color:#ef6c00;">+${goldGain.toLocaleString()} G</div>
      </div>
      <button class="btn-coral" onclick="closeOfflineBonusModal()">確認</button>
    </div>
  `;
  modal.style.display = 'flex';
}

function closeOfflineBonusModal() {
  const modal = document.getElementById('offline-bonus-modal');
  if (modal) modal.style.display = 'none';
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

async function initCloudLoad() {
  let localData = null;
  try {
    const raw = localStorage.getItem(getLocalSaveKey());
    if (raw) localData = JSON.parse(raw);
  } catch (e) {}

  if (localData) applySaveData(localData);

  if (!userId) return;
  try {
    const res = await fetch('/api/save?user_id=' + encodeURIComponent(userId));
    if (!res.ok) throw new Error();
    const row = await res.json();
    if (row && row.save_json) {
      const cloudData = typeof row.save_json === 'string' ? JSON.parse(row.save_json) : row.save_json;
      if (!localData || (Number(cloudData.savedAt) || 0) >= (Number(localData.savedAt) || 0)) {
        applySaveData(cloudData);
      }
    }
    setSaveBadgeStatus('☁️同期済', true);
  } catch (e) {
    setSaveBadgeStatus('端末保存', false);
  }
}
window.initCloudLoad = initCloudLoad;
window.loadFromCloudById = loadFromCloudById;
window.triggerAutoSave = triggerAutoSave;

async function loadFromCloudById() {
  const inp = document.getElementById('import-id-input');
  if (!inp) return;
  const targetId = inp.value.trim();
  if (!targetId) return alert('引き継ぎIDを入力してください');
  try {
    const res = await fetch('/api/save?user_id=' + encodeURIComponent(targetId));
    if (!res.ok) throw new Error();
    const row = await res.json();
    if (!row || !row.save_json) return alert('指定されたIDのセーブデータが見つかりませんでした');
    userId = targetId;
    localStorage.setItem('treasure_uid', userId);
    const cloudData = typeof row.save_json === 'string' ? JSON.parse(row.save_json) : row.save_json;
    applySaveData(cloudData);
    const uidEl = document.getElementById('my-user-id');
    if (uidEl) uidEl.textContent = userId;
    showToast('セーブデータを正常に復元しました！');
  } catch (e) {
    alert('データ復元エラー: ' + e.message);
  }
}

window.addEventListener('beforeunload', () => {
  saveToLocalOnly();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    triggerAutoSave(true);
  }
});

// 15秒ごとの定期オートセーブタイマー
if (!window._autoSaveIntervalTimer) {
  window._autoSaveIntervalTimer = setInterval(() => {
    triggerAutoSave(false);
  }, 15000);
}

window.addEventListener('DOMContentLoaded', () => {
  const uidEl = document.getElementById('my-user-id');
  if (uidEl) uidEl.textContent = userId;
  initTabSyncChannel();
  initCloudLoad();
});