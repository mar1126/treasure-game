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
  var tabInstanceId = 'TAB-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
var isReadOnlyTab = false;
var multiTabDetected = false;
var multiTabConflictCount = 0;
var hasTabLock = false;
var releaseTabLockFn = null;
var tabLockInitPromise = null;
var cloudLoadStarted = false;

// ★重要：全JS初期化およびロード復元が完了するまで保存を完全にブロックするフラグ
var isSaveReady = false;
var lastLoadedSaveData = null;

function isGameTabBlocked() {
  if (window.self !== window.top) return false;
  return Boolean(isReadOnlyTab || multiTabDetected);
}
window.isGameTabBlocked = isGameTabBlocked;

function releaseTabLock() {
  hasTabLock = false;
  if (typeof releaseTabLockFn === 'function') {
    try { releaseTabLockFn(); } catch (e) {}
    releaseTabLockFn = null;
  }
  try {
    const raw = localStorage.getItem('ff_active_tab_session');
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.id === tabInstanceId) {
        localStorage.removeItem('ff_active_tab_session');
      }
    }
  } catch (e) {}
}

function claimActiveTabSession() {
  if (window.self !== window.top) return;
  initTabSyncChannel();
  try {
    if (tabChannel) {
      tabChannel.postMessage({ type: 'FORCE_TAKEOVER', senderId: tabInstanceId });
    }
    localStorage.setItem('ff_tab_takeover_req', JSON.stringify({ targetId: tabInstanceId, at: Date.now() }));
  } catch (e) {}
  setTimeout(() => {
    try {
      localStorage.removeItem('ff_active_tab_session');
    } catch (e) {}
    location.reload();
  }, 260);
}
window.claimActiveTabSession = claimActiveTabSession;

function checkMultiTabConflict() {
  if (window.self !== window.top) return false;
  if (isGameTabBlocked()) return true;
  try {
    const key = 'ff_active_tab_session';
    const now = Date.now();
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.id && data.id !== tabInstanceId && data.active && (now - data.at) < 6000) {
        showMultiTabErrorOverlay('duplicate');
        return true;
      }
    }
    if (hasTabLock) {
      localStorage.setItem(key, JSON.stringify({ id: tabInstanceId, at: now, active: true }));
    }
  } catch (e) {}
  return false;
}

function unlockSingleTabDisplay() {
  document.documentElement.classList.remove('tab-checking');
  const mask = document.getElementById('tab-check-mask');
  if (mask) mask.remove();
}

function showMultiTabErrorOverlay(reason = 'duplicate') {
  if (window.self !== window.top) return;
  multiTabDetected = true;
  isReadOnlyTab = true;
  isSaveReady = false;
  document.documentElement.classList.remove('tab-checking');
  document.documentElement.classList.add('multi-tab-blocked');
  const mask = document.getElementById('tab-check-mask');
  if (mask) mask.remove();
  releaseTabLock();
  if (typeof autoSaveTimer !== 'undefined' && autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }

  const isTakenOver = reason === 'taken_over';
  const titleText = isTakenOver ? '別のタブにプレイが切り替わりました' : '複数のタブでは開けません';
  const bodyText = isTakenOver
    ? '別のタブでゲームが再開されたため、データ破損防止のためにこのタブを停止しました。<br>このタブは閉じても問題ありません。'
    : 'セーブデータの破損や進行バグを防ぐため、同時に複数のタブでプレイすることはできません。<br>元のタブを閉じてから再読み込みしてください。';

  const renderOverlay = () => {
    let overlay = document.getElementById('multi-tab-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'multi-tab-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:#0f172a;z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;padding:20px;text-align:center;font-family:sans-serif;';
      document.body && document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
      <div style="font-size:42px;margin-bottom:12px;">⚠️</div>
      <div style="font-size:18px;font-weight:bold;margin-bottom:8px;color:#f87171;">${titleText}</div>
      <div style="font-size:13px;color:#cbd5e1;max-width:320px;line-height:1.55;margin-bottom:20px;">
        ${bodyText}
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;width:100%;max-width:280px;">
        <button onclick="location.reload()" style="padding:11px 16px;border-radius:10px;border:none;background:#0284c7;color:#fff;font-size:13px;font-weight:bold;cursor:pointer;box-shadow:0 3px 10px rgba(2,132,199,0.4);">再読み込みして確認</button>
        ${isTakenOver ? '' : '<button onclick="claimActiveTabSession()" style="padding:9px 14px;border-radius:10px;border:1px solid #475569;background:rgba(30,41,59,0.9);color:#e2e8f0;font-size:12px;font-weight:bold;cursor:pointer;">他のタブを停止してこのタブに切り替える</button>'}
      </div>
    `;
  };

  if (document.body) {
    renderOverlay();
  } else {
    window.addEventListener('DOMContentLoaded', renderOverlay, { once: true });
  }
}

function tryAcquireWebLock() {
  return new Promise(resolve => {
    if (!navigator || !navigator.locks || typeof navigator.locks.request !== 'function') {
      resolve('unsupported');
      return;
    }
    let settled = false;
    navigator.locks.request('ff_game_single_tab_lock', { ifAvailable: true }, lock => {
      if (!lock) {
        if (!settled) { settled = true; resolve('busy'); }
        return;
      }
      hasTabLock = true;
      if (!settled) { settled = true; resolve('acquired'); }
      return new Promise(unlock => {
        releaseTabLockFn = unlock;
      });
    }).catch(() => {
      if (!settled) { settled = true; resolve('unsupported'); }
    });
  });
}

function pingOtherTabs(timeoutMs = 150) {
  return new Promise(resolve => {
    if (!tabChannel) { resolve(false); return; }
    let answered = false;
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.type === 'PONG_TAB' && d.senderId !== tabInstanceId) {
        answered = true;
        cleanup();
        resolve(true);
      }
    };
    const cleanup = () => {
      if (tabChannel) tabChannel.removeEventListener('message', onMsg);
    };
    tabChannel.addEventListener('message', onMsg);
    try {
      tabChannel.postMessage({ type: 'PING_TAB', senderId: tabInstanceId });
    } catch (e) {}
    setTimeout(() => {
      if (!answered) {
        cleanup();
        resolve(false);
      }
    }, timeoutMs);
  });
}

function ensureSingleTabLock() {
  if (window.self !== window.top) return Promise.resolve(true);
  if (isGameTabBlocked()) return Promise.resolve(false);
  if (tabLockInitPromise) return tabLockInitPromise;

  tabLockInitPromise = (async () => {
    initTabSyncChannel();

    const lockRes1 = await tryAcquireWebLock();
    if (lockRes1 === 'acquired') {
      const pong = await pingOtherTabs(120);
      if (pong) {
        showMultiTabErrorOverlay('duplicate');
        return false;
      }
    } else if (lockRes1 === 'busy') {
      await new Promise(r => setTimeout(r, 180));
      const lockRes2 = await tryAcquireWebLock();
      if (lockRes2 !== 'acquired') {
        showMultiTabErrorOverlay('duplicate');
        return false;
      }
      const pong2 = await pingOtherTabs(120);
      if (pong2) {
        showMultiTabErrorOverlay('duplicate');
        return false;
      }
    } else {
      const pong = await pingOtherTabs(180);
      if (pong) {
        showMultiTabErrorOverlay('duplicate');
        return false;
      }
      try {
        const raw = localStorage.getItem('ff_active_tab_session');
        if (raw) {
          const d = JSON.parse(raw);
          if (d && d.id && d.id !== tabInstanceId && d.active && (Date.now() - d.at) < 6000) {
            showMultiTabErrorOverlay('duplicate');
            return false;
          }
        }
      } catch (e) {}
      hasTabLock = true;
    }

    try {
      localStorage.setItem('ff_active_tab_session', JSON.stringify({
        id: tabInstanceId,
        at: Date.now(),
        active: true
      }));
    } catch (e) {}
    unlockSingleTabDisplay();
    return true;
  })();

  return tabLockInitPromise;
}

setInterval(() => {
  if (window.self !== window.top) return;
  if (isGameTabBlocked() || !hasTabLock) return;
  try {
    const key = 'ff_active_tab_session';
    const now = Date.now();
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.id && data.id !== tabInstanceId && data.active && (now - data.at) < 6000) {
        showMultiTabErrorOverlay('taken_over');
        return;
      }
    }
    localStorage.setItem(key, JSON.stringify({ id: tabInstanceId, at: now, active: true }));
  } catch (e) {}
}, 2000);

function initTabSyncChannel() {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    if (!tabChannel) {
      tabChannel = new BroadcastChannel('ff_tab_sync_channel');
      tabChannel.onmessage = (event) => {
        const data = event.data;
        if (!data || data.senderId === tabInstanceId) return;
        if (data.type === 'PING_TAB') {
          if (hasTabLock && !isGameTabBlocked()) {
            try {
              tabChannel.postMessage({ type: 'PONG_TAB', senderId: tabInstanceId });
            } catch (e) {}
          }
        } else if (data.type === 'FORCE_TAKEOVER') {
          if (!isGameTabBlocked()) {
            showMultiTabErrorOverlay('taken_over');
          }
        }
      };
    }
  } catch (e) {}
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (window.self !== window.top) return;
    if (e.key === 'ff_tab_takeover_req' && e.newValue) {
      try {
        const req = JSON.parse(e.newValue);
        if (req && req.targetId && req.targetId !== tabInstanceId && !isGameTabBlocked()) {
          showMultiTabErrorOverlay('taken_over');
        }
      } catch (_) {}
    } else if (e.key === 'ff_active_tab_session' && e.newValue && hasTabLock && !isGameTabBlocked()) {
      try {
        const data = JSON.parse(e.newValue);
        if (data && data.id && data.id !== tabInstanceId && data.active) {
          showMultiTabErrorOverlay('taken_over');
        }
      } catch (_) {}
    }
  });
  ensureSingleTabLock();
}

function getEffectiveUserId() {
  if (typeof userId !== 'undefined' && userId) return String(userId);
  try {
    const stored = localStorage.getItem('treasure_uid');
    if (stored) return String(stored);
  } catch (e) {}
  return '';
}

function getLocalSaveKey() {
  const uid = getEffectiveUserId();
  return 'ff_save_' + (uid || 'default');
}

function getLatestLocalSaveData() {
  let bestData = null;
  let maxTime = -1;
  try {
    const keys = [getLocalSaveKey(), 'ff_save_default'];
    const uid = getEffectiveUserId();
    if (uid) {
      keys.push('ff_save_' + uid);
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ff_save_') && !keys.includes(k)) {
        keys.push(k);
      }
    }
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const t = Number(parsed.savedAt) || 0;
          if (t >= maxTime) {
            maxTime = t;
            bestData = parsed;
          }
        }
      }
    }
  } catch (e) {}
  return bestData;
}

function buildSavePayload() {
  const curMaxStamina = typeof maxStamina !== 'undefined' ? Number(maxStamina) : (typeof MAX_STAMINA !== 'undefined' ? Number(MAX_STAMINA) : 30);
  return {
    v: 70,
    savedAt: Date.now(),
    userName: (typeof playerName !== 'undefined' && playerName) ? playerName : 'ハンター',
    gold: Number(typeof gold !== 'undefined' ? gold : 0) || 0,
    gem: Number(typeof gem !== 'undefined' ? gem : 0) || 0,
    stamina: Number(typeof stamina !== 'undefined' ? stamina : 0) || 0,
    maxStamina: curMaxStamina || 30,
    staminaUpdatedAt: Number(typeof staminaUpdatedAt !== 'undefined' ? staminaUpdatedAt : Date.now()) || Date.now(),
    stage: Number(typeof state !== 'undefined' && state?.stage) || 1,
    floor: Number(typeof state !== 'undefined' && state?.floor) || 1,
    maxStage: Number(typeof state !== 'undefined' && state?.maxStage) || 1,
    maxFloor: Number(typeof state !== 'undefined' && state?.maxFloor) || 1,
    maxFloorByStage: (typeof state !== 'undefined' && state?.maxFloorByStage) ? state.maxFloorByStage : { 1: 1 },
    captured: (typeof captured !== 'undefined' && Array.isArray(captured)) ? captured : [],
    maxCaptured: Number(typeof maxCaptured !== 'undefined' ? maxCaptured : 50) || 50,
    party: (typeof party !== 'undefined' && Array.isArray(party)) ? party : [null, null, null],
    trainingSlots: (typeof trainingSlots !== 'undefined' && Array.isArray(trainingSlots)) ? trainingSlots : [null, null, null],
    maxTrainingSlots: Number(typeof maxTrainingSlots !== 'undefined' ? maxTrainingSlots : 3) || 3,
    cafeLv: Number(typeof cafeLv !== 'undefined' ? cafeLv : 1) || 1,
    cafeUpgradeCost: Number(typeof cafeUpgradeCost !== 'undefined' ? cafeUpgradeCost : 80),
    staff: (typeof staff !== 'undefined' && Array.isArray(staff)) ? staff : [null, null, null],
    materials: (typeof materials !== 'undefined' && typeof materials === 'object' && materials) ? materials : {},
    unlockedRecipes: (typeof unlockedRecipes !== 'undefined' && Array.isArray(unlockedRecipes)) ? unlockedRecipes : [],
    recipeLevels: (typeof recipeLevels !== 'undefined' && typeof recipeLevels === 'object' && recipeLevels) ? recipeLevels : {},
    landTankTier: Number(typeof landTankTier !== 'undefined' ? landTankTier : 0) || 0,
    landTankLv: Number(typeof landTankLv !== 'undefined' ? landTankLv : 1) || 1,
    landUpCost: Number(typeof landUpCost !== 'undefined' ? landUpCost : 500) || 500,
    autoUnlocked: Boolean(typeof autoUnlocked !== 'undefined' && autoUnlocked),
    autoActive: Boolean(typeof autoActive !== 'undefined' && autoActive),
    speed2xUnlocked: Boolean(typeof speed2xUnlocked !== 'undefined' && speed2xUnlocked),
    speed2xActive: Boolean(typeof speed2xActive !== 'undefined' && speed2xActive),
    staminaFastUnlocked: Boolean(typeof staminaFastUnlocked !== 'undefined' && staminaFastUnlocked),
    waveStopMode: Boolean(typeof waveStopMode !== 'undefined' && waveStopMode),
    speciesSkins: (typeof speciesSkins !== 'undefined' && typeof speciesSkins === 'object' && speciesSkins) ? speciesSkins : {},
    speciesOverrides: (typeof speciesOverrides !== 'undefined' && typeof speciesOverrides === 'object' && speciesOverrides) ? speciesOverrides : {},
    claimedOfficialAssets: (typeof claimedOfficialAssets !== 'undefined' && typeof claimedOfficialAssets === 'object' && claimedOfficialAssets) ? claimedOfficialAssets : {},
    aiBackgrounds: (typeof aiBackgrounds !== 'undefined' && Array.isArray(aiBackgrounds)) ? aiBackgrounds : [],
    aiStamps: (typeof aiStamps !== 'undefined' && Array.isArray(aiStamps)) ? aiStamps : [],
    iconConfig: (typeof iconConfig !== 'undefined' && iconConfig) ? iconConfig : { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 }
  };
}

function saveToLocalOnly(payload) {
  if (!isSaveReady || isGameTabBlocked()) return;
  try {
    const data = payload || buildSavePayload();
    const str = JSON.stringify(data);
    localStorage.setItem(getLocalSaveKey(), str);
    localStorage.setItem('ff_save_default', str);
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
  if (!isSaveReady || isGameTabBlocked()) return;
  const uid = getEffectiveUserId();
  if (!uid) return;
  const now = Date.now();
  if (!force && now - lastCloudSaveAt < 1000) return;
  lastCloudSaveAt = now;

  const payload = buildSavePayload();
  saveToLocalOnly(payload);
  setSaveBadgeStatus('保存中...', false);

  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        user_id: uid,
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

function triggerAutoSave(immediateCloud = true) {
  if (!isSaveReady || isGameTabBlocked()) return;
  saveToLocalOnly();
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  if (immediateCloud) {
    syncSaveToCloud(true);
  } else {
    autoSaveTimer = setTimeout(() => syncSaveToCloud(false), 200);
  }
}

function applySaveData(d) {
  if (isGameTabBlocked()) return;
  if (!d || typeof d !== 'object') return;
  lastLoadedSaveData = d;

  if (d.userName && typeof playerName !== 'undefined') playerName = String(d.userName);
  if (typeof d.gold === 'number' && typeof gold !== 'undefined') gold = d.gold;
  if (typeof d.gem === 'number' && typeof gem !== 'undefined') gem = d.gem;
  if (typeof d.stamina === 'number' && typeof stamina !== 'undefined') stamina = d.stamina;
  if (typeof d.maxStamina === 'number' && typeof maxStamina !== 'undefined') maxStamina = d.maxStamina;
  if (typeof d.staminaUpdatedAt === 'number' && typeof staminaUpdatedAt !== 'undefined') staminaUpdatedAt = d.staminaUpdatedAt;

  if (typeof state === 'object' && state) {
    if (d.stage) state.stage = Number(d.stage) || 1;
    if (d.floor) state.floor = Number(d.floor) || 1;
    if (d.maxStage) state.maxStage = Number(d.maxStage) || 1;
    if (d.maxFloor) state.maxFloor = Number(d.maxFloor) || 1;
    if (d.maxFloorByStage && typeof d.maxFloorByStage === 'object') {
      state.maxFloorByStage = d.maxFloorByStage;
    }
  }

  if (Array.isArray(d.captured) && typeof captured !== 'undefined') {
    captured.length = 0;
    d.captured.forEach(item => captured.push(item));
  }
  if (typeof d.maxCaptured === 'number' && typeof maxCaptured !== 'undefined') maxCaptured = d.maxCaptured;
  if (Array.isArray(d.party) && typeof party !== 'undefined') {
    party.length = 0;
    d.party.forEach(item => party.push(item));
  }
  if (Array.isArray(d.trainingSlots) && typeof trainingSlots !== 'undefined') {
    trainingSlots.length = 0;
    d.trainingSlots.forEach(item => trainingSlots.push(item));
  }
  if (typeof d.maxTrainingSlots === 'number' && typeof maxTrainingSlots !== 'undefined') maxTrainingSlots = d.maxTrainingSlots;

  if (typeof d.cafeLv === 'number' && typeof cafeLv !== 'undefined') cafeLv = d.cafeLv;
  if (typeof d.cafeUpgradeCost === 'number' && typeof cafeUpgradeCost !== 'undefined') cafeUpgradeCost = d.cafeUpgradeCost;
  if (Array.isArray(d.staff) && typeof staff !== 'undefined') {
    staff.length = 0;
    d.staff.forEach(item => staff.push(item));
  }

  if (typeof materials !== 'undefined') {
    materials = (d.materials && typeof d.materials === 'object') ? d.materials : {};
  }
  if (typeof unlockedRecipes !== 'undefined') {
    unlockedRecipes.length = 0;
    if (Array.isArray(d.unlockedRecipes)) d.unlockedRecipes.forEach(item => unlockedRecipes.push(item));
  }
  if (typeof recipeLevels !== 'undefined') {
    recipeLevels = (d.recipeLevels && typeof d.recipeLevels === 'object') ? d.recipeLevels : {};
  }

  if (typeof d.landTankTier === 'number' && typeof landTankTier !== 'undefined') landTankTier = d.landTankTier;
  if (typeof d.landTankLv === 'number' && typeof landTankLv !== 'undefined') landTankLv = d.landTankLv;
  if (typeof d.landUpCost === 'number' && typeof landUpCost !== 'undefined') landUpCost = d.landUpCost;

  if (typeof d.autoUnlocked === 'boolean' && typeof autoUnlocked !== 'undefined') autoUnlocked = d.autoUnlocked;
  if (typeof d.autoActive === 'boolean' && typeof autoActive !== 'undefined') autoActive = d.autoActive;
  if (typeof d.speed2xUnlocked === 'boolean' && typeof speed2xUnlocked !== 'undefined') speed2xUnlocked = d.speed2xUnlocked;
  if (typeof d.speed2xActive === 'boolean' && typeof speed2xActive !== 'undefined') speed2xActive = d.speed2xActive;
  if (typeof d.staminaFastUnlocked === 'boolean' && typeof staminaFastUnlocked !== 'undefined') staminaFastUnlocked = d.staminaFastUnlocked;
  if (typeof d.waveStopMode === 'boolean' && typeof waveStopMode !== 'undefined') waveStopMode = d.waveStopMode;

  if (d.speciesSkins && typeof d.speciesSkins === 'object' && typeof speciesSkins !== 'undefined') {
    speciesSkins = d.speciesSkins;
  }
  if (d.speciesOverrides && typeof d.speciesOverrides === 'object' && typeof speciesOverrides !== 'undefined') {
    speciesOverrides = d.speciesOverrides;
    Object.keys(speciesOverrides).forEach(origKey => {
      const ov = speciesOverrides[origKey];
      if (ov && typeof applySpeciesMasterOverride === 'function') {
        applySpeciesMasterOverride(origKey, ov.name, ov.elem, ov.innateSkill, ov.innateTrait);
      }
    });
  }
  if (d.claimedOfficialAssets && typeof d.claimedOfficialAssets === 'object' && typeof claimedOfficialAssets !== 'undefined') {
    claimedOfficialAssets = d.claimedOfficialAssets;
  }
  if (Array.isArray(d.aiBackgrounds) && typeof aiBackgrounds !== 'undefined') {
    aiBackgrounds.length = 0;
    d.aiBackgrounds.forEach(item => aiBackgrounds.push(item));
  }
  if (Array.isArray(d.aiStamps) && typeof aiStamps !== 'undefined') {
    aiStamps.length = 0;
    d.aiStamps.forEach(item => aiStamps.push(item));
  }
  if (d.iconConfig && typeof d.iconConfig === 'object' && typeof iconConfig !== 'undefined') {
    iconConfig = d.iconConfig;
  }

  if (typeof normalizeSpeciesName === 'function') {
    if (typeof captured !== 'undefined' && Array.isArray(captured)) {
      captured.forEach(m => {
        if (m && m.name) {
          const nextName = normalizeSpeciesName(m.name);
          if (nextName !== m.name) {
            m.name = nextName;
            const sp = typeof getSpeciesData === 'function' ? getSpeciesData(nextName) : null;
            if (sp) m.elem = sp.elem || m.elem;
          }
        }
      });
    }
    if (typeof speciesSkins !== 'undefined' && speciesSkins && typeof speciesSkins === 'object') {
      Object.keys(speciesSkins).forEach(k => {
        const nk = normalizeSpeciesName(k);
        if (nk !== k && speciesSkins[k]) {
          if (!speciesSkins[nk]) {
            speciesSkins[nk] = speciesSkins[k];
          } else if (Array.isArray(speciesSkins[k].list) && speciesSkins[k].list.length > 0) {
            speciesSkins[nk].list = Array.from(new Set([...(speciesSkins[nk].list || []), ...speciesSkins[k].list]));
          }
          delete speciesSkins[k];
        }
      });
    }
    const partyList = [
      typeof party !== 'undefined' ? party : null,
      typeof trainingSlots !== 'undefined' ? trainingSlots : null,
      typeof staff !== 'undefined' ? staff : null
    ];
    partyList.forEach(arr => {
      if (Array.isArray(arr)) {
        arr.forEach(m => {
          if (m && typeof m === 'object' && m.name) {
            const nextName = normalizeSpeciesName(m.name);
            if (nextName !== m.name) {
              m.name = nextName;
              const sp = typeof getSpeciesData === 'function' ? getSpeciesData(nextName) : null;
              if (sp) m.elem = sp.elem || m.elem;
            }
          }
        });
      }
    });
    if (typeof iconConfig !== 'undefined' && iconConfig && iconConfig.species && iconConfig.species !== 'デフォルト') {
      iconConfig.species = normalizeSpeciesName(iconConfig.species);
    }
    try {
      const rawLocks = localStorage.getItem('ff_asset_locks');
      if (rawLocks) {
        const locks = JSON.parse(rawLocks);
        let changed = false;
        if (locks && typeof locks === 'object') {
          Object.keys(locks).forEach(k => {
            if (k.startsWith('skin:')) {
              const parts = k.split(':');
              if (parts.length >= 3) {
                const spName = parts[1];
                const nextName = normalizeSpeciesName(spName);
                if (nextName !== spName) {
                  const newKey = `skin:${nextName}:${parts.slice(2).join(':')}`;
                  if (!(newKey in locks)) locks[newKey] = locks[k];
                  delete locks[k];
                  changed = true;
                }
              }
            }
          });
          if (changed) localStorage.setItem('ff_asset_locks', JSON.stringify(locks));
        }
      }
    } catch (e) {}
  }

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
  }

  const nameInp = document.getElementById('player-name');
  if (nameInp && typeof playerName !== 'undefined') nameInp.value = playerName;
  const hudName = document.getElementById('hud-name');
  if (hudName && typeof playerName !== 'undefined') hudName.textContent = playerName;

  if (typeof applyOfficialMonHistoryToSkins === 'function' && window._lastOfficialAssetsMap) {
    applyOfficialMonHistoryToSkins(window._lastOfficialAssetsMap, null, false);
  }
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

// 全JSの変数初期化が完了するのを待ってから安全に復元を実行
function waitForGameVarsReady(maxWaitMs = 3000) {
  return new Promise(resolve => {
    const start = Date.now();
    const check = () => {
      if (typeof state !== 'undefined' && typeof captured !== 'undefined' && typeof gold !== 'undefined') {
        resolve(true);
        return;
      }
      if (Date.now() - start >= maxWaitMs) {
        resolve(false);
        return;
      }
      setTimeout(check, 30);
    };
    check();
  });
}

async function initCloudLoad() {
  if (cloudLoadStarted || isGameTabBlocked()) return;
  cloudLoadStarted = true;
  const lockOk = await ensureSingleTabLock();
  if (!lockOk || isGameTabBlocked()) return;

  // ★他ファイルの let 変数（state, captured, gold等）が定義され終わるまで確実に待機
  await waitForGameVarsReady(3000);

  let localData = getLatestLocalSaveData();
  if (localData) {
    applySaveData(localData);
  }

  const uid = getEffectiveUserId();
  if (!uid) {
    isSaveReady = true;
    saveToLocalOnly();
    return;
  }

  try {
    const res = await fetch('/api/save?user_id=' + encodeURIComponent(uid) + '&_t=' + Date.now());
    if (!res.ok) throw new Error();
    const row = await res.json();
    if (row && row.save_json) {
      const cloudData = typeof row.save_json === 'string' ? JSON.parse(row.save_json) : row.save_json;
      const cloudTime = Number(cloudData.savedAt) || 0;
      const localTime = Number(localData ? localData.savedAt : 0) || 0;
      if (!localData || cloudTime >= localTime) {
        applySaveData(cloudData);
      }
    }
    isSaveReady = true;
    saveToLocalOnly();
    setSaveBadgeStatus('☁️同期済', true);
  } catch (e) {
    if (localData) {
      isSaveReady = true;
    }
    setSaveBadgeStatus('端末保存', false);
  }
}
window.initCloudLoad = initCloudLoad;
window.loadFromCloudById = loadFromCloudById;
window.triggerAutoSave = triggerAutoSave;

async function loadFromCloudById() {
  if (isGameTabBlocked()) return;
  const inp = document.getElementById('import-id-input');
  if (!inp) return;
  const targetId = inp.value.trim();
  if (!targetId) return alert('引き継ぎIDを入力してください');
  try {
    const res = await fetch('/api/save?user_id=' + encodeURIComponent(targetId) + '&_t=' + Date.now());
    if (!res.ok) throw new Error();
    const row = await res.json();
    if (!row || !row.save_json) return alert('指定されたIDのセーブデータが見つかりませんでした');
    if (typeof userId !== 'undefined') userId = targetId;
    localStorage.setItem('treasure_uid', targetId);
    const cloudData = typeof row.save_json === 'string' ? JSON.parse(row.save_json) : row.save_json;
    applySaveData(cloudData);
    isSaveReady = true;
    saveToLocalOnly();
    const uidEl = document.getElementById('my-user-id');
    if (uidEl) uidEl.textContent = targetId;
    showToast('セーブデータを正常に復元しました！');
  } catch (e) {
    alert('データ復元エラー: ' + e.message);
  }
}

function sendBeaconSave(payload) {
  if (!isSaveReady || isGameTabBlocked()) return;
  const uid = getEffectiveUserId();
  if (!uid) return;
  try {
    const data = payload || buildSavePayload();
    const bodyStr = JSON.stringify({
      user_id: uid,
      user_name: data.userName,
      max_stage: data.maxStage,
      max_floor: data.maxFloor,
      save_json: JSON.stringify(data)
    });
    if (navigator && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([bodyStr], { type: 'application/json' });
      navigator.sendBeacon('/api/save', blob);
    }
  } catch (e) {}
}

window.addEventListener('pagehide', () => {
  if (isSaveReady && !isGameTabBlocked()) {
    saveToLocalOnly();
    sendBeaconSave();
    releaseTabLock();
  }
});

window.addEventListener('beforeunload', () => {
  if (isSaveReady && !isGameTabBlocked()) {
    saveToLocalOnly();
    sendBeaconSave();
    releaseTabLock();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && isSaveReady && !isGameTabBlocked()) {
    saveToLocalOnly();
    sendBeaconSave();
  }
});

// 定期的な即時ローカル＆クラウドオートセーブタイマー（1.5秒毎・ロード完了後のみ動作）
if (!window._autoSaveIntervalTimer) {
  window._autoSaveIntervalTimer = setInterval(() => {
    if (isSaveReady && !isGameTabBlocked()) {
      triggerAutoSave(true);
    }
  }, 1500);
}

// ★DOMContentLoadedではなく、全スクリプトの解析と初期化が完了する window.load のタイミングで実行
window.addEventListener('load', () => {
  const uidEl = document.getElementById('my-user-id');
  const uid = getEffectiveUserId();
  if (uidEl && uid) uidEl.textContent = uid;
  initTabSyncChannel();
  initCloudLoad();
});
