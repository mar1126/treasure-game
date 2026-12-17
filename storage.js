// セーブデータ構築・非破壊WebP圧縮・ローカル＆クラウド即時保存 (storage.js)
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
let isReadOnlyTab = false;
let multiTabDetected = false;
let hasTabLock = false;
let releaseTabLockFn = null;
let tabLockInitPromise = null;
let cloudLoadStarted = false;
let isSaveReady = false;
let isSavingCloud = false;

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
      await new Promise(r => setTimeout(r, 250));
      const lockRes2 = await tryAcquireWebLock();
      if (lockRes2 !== 'acquired') {
        const pong2 = await pingOtherTabs(150);
        if (pong2) {
          showMultiTabErrorOverlay('duplicate');
          return false;
        }
      }
    } else {
      const pong = await pingOtherTabs(180);
      if (pong) {
        showMultiTabErrorOverlay('duplicate');
        return false;
      }
    }

    hasTabLock = true;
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
      if (data && data.id && data.id !== tabInstanceId && data.active && (now - data.at) < 4000) {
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
}

function getResolvedUserId() {
  if (typeof userId !== 'undefined' && userId && userId !== '---') return String(userId);
  try {
    const stored = localStorage.getItem('treasure_uid');
    if (stored && stored !== '---') {
      if (typeof userId !== 'undefined') userId = stored;
      return stored;
    }
  } catch (e) {}
  return '';
}

function getResolvedDefaultUserName() {
  const uid = getResolvedUserId();
  if (typeof playerName !== 'undefined' && playerName && playerName !== 'ハンター' && playerName !== '冒険者') {
    return String(playerName);
  }
  return uid || 'ハンター';
}

function getLocalSaveKey() {
  const uid = getResolvedUserId();
  return 'ff_save_' + (uid || 'default');
}

function getLatestLocalSaveData() {
  let bestData = null;
  let maxTime = -1;
  try {
    const keys = [getLocalSaveKey(), 'ff_save_default'];
    const uid = getResolvedUserId();
    if (uid) keys.push('ff_save_' + uid);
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

function cleanAndCompactSaveData(rawPayload) {
  if (rawPayload.speciesSkins && typeof rawPayload.speciesSkins === 'object') {
    Object.keys(rawPayload.speciesSkins).forEach(spName => {
      const entry = rawPayload.speciesSkins[spName];
      if (!entry || !Array.isArray(entry.list)) return;
      const seen = new Set();
      const nextList = [];
      let nextActiveIdx = -1;
      const oldActiveItem = (typeof entry.activeIdx === 'number' && entry.activeIdx >= 0) ? entry.list[entry.activeIdx] : null;
      entry.list.forEach(item => {
        if (!item) return;
        const key = typeof item === 'string' ? item : (item.img || JSON.stringify(item));
        if (!seen.has(key)) {
          seen.add(key);
          if (oldActiveItem && item === oldActiveItem) {
            nextActiveIdx = nextList.length;
          }
          nextList.push(item);
        }
      });
      entry.list = nextList;
      if (oldActiveItem && nextActiveIdx >= 0) {
        entry.activeIdx = nextActiveIdx;
      }
      if (entry.list.length === 0 && (entry.activeIdx === undefined || entry.activeIdx < 0)) {
        delete rawPayload.speciesSkins[spName];
      }
    });
  }

  if (Array.isArray(rawPayload.aiBackgrounds)) {
    const seenBg = new Set();
    rawPayload.aiBackgrounds = rawPayload.aiBackgrounds.filter(bg => {
      if (!bg) return false;
      const key = typeof bg === 'string' ? bg : (bg.img || JSON.stringify(bg));
      if (seenBg.has(key)) return false;
      seenBg.add(key);
      return true;
    });
  }

  if (Array.isArray(rawPayload.aiStamps)) {
    const seenSt = new Set();
    rawPayload.aiStamps = rawPayload.aiStamps.filter(st => {
      if (!st) return false;
      const key = typeof st === 'string' ? st : (st.img || JSON.stringify(st));
      if (seenSt.has(key)) return false;
      seenSt.add(key);
      return true;
    });
  }

  try {
    const curKey = getLocalSaveKey();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ff_save_') && k !== curKey && k !== 'ff_save_default') {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {}

  return rawPayload;
}

const _compressedImageCache = new Map();
function compressDataUrlIfNeeded(dataUrl, maxSide = 220, quality = 0.75) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(dataUrl);
  }
  if (dataUrl.length <= 22000 && maxSide >= 220) {
    return Promise.resolve(dataUrl);
  }
  const cacheKey = `${maxSide}:${quality}:${dataUrl.slice(0, 64)}:${dataUrl.length}`;
  if (_compressedImageCache.has(cacheKey)) {
    return Promise.resolve(_compressedImageCache.get(cacheKey));
  }
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.width || maxSide;
        let h = img.height || maxSide;
        if (w > maxSide || h > maxSide) {
          if (w > h) { h = Math.round(h * maxSide / w); w = maxSide; }
          else { w = Math.round(w * maxSide / h); h = maxSide; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/webp', quality);
        const result = (compressed && compressed.startsWith('data:image/webp') && compressed.length < dataUrl.length)
          ? compressed
          : dataUrl;
        _compressedImageCache.set(cacheKey, result);
        resolve(result);
      } catch (e) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function compressAllAssetsInMemory(maxSide = 220, quality = 0.75) {
  if (typeof speciesSkins === 'object' && speciesSkins) {
    for (const spName of Object.keys(speciesSkins)) {
      const entry = speciesSkins[spName];
      if (!entry) continue;
      if (entry.current && String(entry.current).startsWith('data:image/')) {
        entry.current = await compressDataUrlIfNeeded(entry.current, maxSide, quality);
      }
      if (Array.isArray(entry.list)) {
        for (let i = 0; i < entry.list.length; i++) {
          const item = entry.list[i];
          if (typeof item === 'string' && item.startsWith('data:image/')) {
            entry.list[i] = await compressDataUrlIfNeeded(item, maxSide, quality);
          } else if (item && typeof item === 'object' && typeof item.img === 'string' && item.img.startsWith('data:image/')) {
            item.img = await compressDataUrlIfNeeded(item.img, maxSide, quality);
          }
        }
      }
    }
  }
  if (Array.isArray(aiBackgrounds)) {
    for (let i = 0; i < aiBackgrounds.length; i++) {
      const bg = aiBackgrounds[i];
      if (typeof bg === 'string' && bg.startsWith('data:image/')) {
        aiBackgrounds[i] = await compressDataUrlIfNeeded(bg, maxSide, quality);
      } else if (bg && typeof bg === 'object' && typeof bg.img === 'string' && bg.img.startsWith('data:image/')) {
        bg.img = await compressDataUrlIfNeeded(bg.img, maxSide, quality);
      }
    }
  }
  if (Array.isArray(aiStamps)) {
    for (let i = 0; i < aiStamps.length; i++) {
      const st = aiStamps[i];
      if (typeof st === 'string' && st.startsWith('data:image/')) {
        aiStamps[i] = await compressDataUrlIfNeeded(st, Math.min(maxSide, 180), quality);
      } else if (st && typeof st === 'object' && typeof st.img === 'string' && st.img.startsWith('data:image/')) {
        st.img = await compressDataUrlIfNeeded(st.img, Math.min(maxSide, 180), quality);
      }
    }
  }
}

function buildSavePayload() {
  const curMaxStamina = typeof maxStamina !== 'undefined' ? Number(maxStamina) : (typeof MAX_STAMINA !== 'undefined' ? Number(MAX_STAMINA) : 30);
  const resolvedName = getResolvedDefaultUserName();
  if (typeof playerName !== 'undefined' && (!playerName || playerName === 'ハンター' || playerName === '冒険者')) {
    playerName = resolvedName;
  }
  const rawPayload = {
    v: 79,
    savedAt: Date.now(),
    userName: resolvedName,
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
    captured: Array.isArray(typeof captured !== 'undefined' ? captured : null) ? captured : [],
    maxCaptured: Number(typeof maxCaptured !== 'undefined' ? maxCaptured : 50) || 50,
    party: Array.isArray(typeof party !== 'undefined' ? party : null) ? party : [null, null, null],
    trainingSlots: Array.isArray(typeof trainingSlots !== 'undefined' ? trainingSlots : null) ? trainingSlots : [null, null, null],
    maxTrainingSlots: Number(typeof maxTrainingSlots !== 'undefined' ? maxTrainingSlots : 3) || 3,
    cafeLv: Number(typeof cafeLv !== 'undefined' ? cafeLv : 1) || 1,
    cafeUpgradeCost: Number(typeof cafeUpgradeCost !== 'undefined' ? cafeUpgradeCost : 80),
    staff: Array.isArray(typeof staff !== 'undefined' ? staff : null) ? staff : [null, null, null],
    materials: (typeof materials === 'object' && materials) ? materials : {},
    unlockedRecipes: Array.isArray(typeof unlockedRecipes !== 'undefined' ? unlockedRecipes : null) ? unlockedRecipes : [],
    recipeLevels: (typeof recipeLevels === 'object' && recipeLevels) ? recipeLevels : {},
    landTankTier: Number(typeof landTankTier !== 'undefined' ? landTankTier : 0) || 0,
    landTankLv: Number(typeof landTankLv !== 'undefined' ? landTankLv : 1) || 1,
    landUpCost: Number(typeof landUpCost !== 'undefined' ? landUpCost : 500) || 500,
    autoUnlocked: Boolean(typeof autoUnlocked !== 'undefined' ? autoUnlocked : false),
    autoActive: Boolean(typeof autoActive !== 'undefined' ? autoActive : false),
    speed2xUnlocked: Boolean(typeof speed2xUnlocked !== 'undefined' ? speed2xUnlocked : false),
    speed2xActive: Boolean(typeof speed2xActive !== 'undefined' ? speed2xActive : false),
    staminaFastUnlocked: Boolean(typeof staminaFastUnlocked !== 'undefined' ? staminaFastUnlocked : false),
    waveStopMode: Boolean(typeof waveStopMode !== 'undefined' ? waveStopMode : false),
    speciesSkins: (typeof speciesSkins === 'object' && speciesSkins) ? speciesSkins : {},
    speciesOverrides: (typeof speciesOverrides === 'object' && speciesOverrides) ? speciesOverrides : {},
    claimedOfficialAssets: (typeof claimedOfficialAssets === 'object' && claimedOfficialAssets) ? claimedOfficialAssets : {},
    aiBackgrounds: Array.isArray(typeof aiBackgrounds !== 'undefined' ? aiBackgrounds : null) ? aiBackgrounds : [],
    aiStamps: Array.isArray(typeof aiStamps !== 'undefined' ? aiStamps : null) ? aiStamps : [],
    iconConfig: (typeof iconConfig !== 'undefined' && iconConfig) ? iconConfig : { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 }
  };
  return cleanAndCompactSaveData(rawPayload);
}

function saveToLocalOnly(payload) {
  if (!isSaveReady || isGameTabBlocked()) return;
  try {
    const data = payload || buildSavePayload();
    const str = JSON.stringify(data);
    try {
      localStorage.setItem(getLocalSaveKey(), str);
      localStorage.setItem('ff_save_default', str);
    } catch (quotaErr) {
      try {
        localStorage.removeItem('ff_save_default');
        localStorage.setItem(getLocalSaveKey(), str);
      } catch (e2) {}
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
  if (!isSaveReady || isGameTabBlocked()) return;
  const uid = getResolvedUserId();
  if (!uid) return;
  const now = Date.now();
  if (!force && (isSavingCloud || now - lastCloudSaveAt < 1000)) return;
  lastCloudSaveAt = now;
  isSavingCloud = true;

  await compressAllAssetsInMemory(220, 0.75);
  let payload = buildSavePayload();
  let saveJsonStr = JSON.stringify(payload);

  if (saveJsonStr.length > 850000) {
    await compressAllAssetsInMemory(150, 0.65);
    payload = buildSavePayload();
    saveJsonStr = JSON.stringify(payload);
  }
  if (saveJsonStr.length > 900000) {
    await compressAllAssetsInMemory(112, 0.55);
    payload = buildSavePayload();
    saveJsonStr = JSON.stringify(payload);
  }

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
        save_json: saveJsonStr
      })
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const reason = errJson.error || ('HTTP ' + res.status);
      throw new Error(reason);
    }
    setSaveBadgeStatus('☁️保存済', true);
  } catch (e) {
    const kb = Math.round(saveJsonStr.length / 1024);
    const shortErr = String(e.message || '').includes('TOOBIG') ? `容量超過(${kb}KB)` : `端末保存(${kb}KB)`;
    setSaveBadgeStatus(shortErr, false);
  } finally {
    isSavingCloud = false;
  }
}

function triggerAutoSave(immediateCloud = true) {
  if (!isSaveReady || isGameTabBlocked()) return;
  saveToLocalOnly();
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  if (immediateCloud) {
    syncSaveToCloud(true);
  } else {
    autoSaveTimer = setTimeout(() => syncSaveToCloud(false), 250);
  }
}

function applySaveData(d) {
  if (isGameTabBlocked()) return;
  if (!d || typeof d !== 'object') return;
  const uid = getResolvedUserId();
  if (d.userName && d.userName !== 'ハンター' && d.userName !== '冒険者') {
    playerName = String(d.userName);
  } else if (uid) {
    playerName = uid;
  }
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
  if (d.speciesOverrides && typeof d.speciesOverrides === 'object') {
    speciesOverrides = d.speciesOverrides;
    Object.keys(speciesOverrides).forEach(origKey => {
      const ov = speciesOverrides[origKey];
      if (ov && typeof applySpeciesMasterOverride === 'function') {
        applySpeciesMasterOverride(origKey, ov.name, ov.elem, ov.innateSkill, ov.innateTrait);
      }
    });
  }
  if (d.claimedOfficialAssets && typeof d.claimedOfficialAssets === 'object') claimedOfficialAssets = d.claimedOfficialAssets;
  if (Array.isArray(d.aiBackgrounds)) aiBackgrounds = d.aiBackgrounds;
  if (Array.isArray(d.aiStamps)) aiStamps = d.aiStamps;
  if (d.iconConfig && typeof d.iconConfig === 'object') iconConfig = d.iconConfig;

  if (typeof normalizeSpeciesName === 'function') {
    (captured || []).forEach(m => {
      if (m && m.name) {
        const nextName = normalizeSpeciesName(m.name);
        if (nextName !== m.name) {
          m.name = nextName;
          const sp = typeof getSpeciesData === 'function' ? getSpeciesData(nextName) : null;
          if (sp) m.elem = sp.elem || m.elem;
        }
      }
    });
    if (speciesSkins && typeof speciesSkins === 'object') {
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
    [party, trainingSlots, staff].forEach(arr => {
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
    if (iconConfig && iconConfig.species && iconConfig.species !== 'デフォルト') {
      iconConfig.species = normalizeSpeciesName(iconConfig.species);
    }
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
  if (nameInp) nameInp.value = playerName;
  const hudName = document.getElementById('hud-name');
  if (hudName) hudName.textContent = playerName;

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

function waitForFullGameInit() {
  return new Promise(resolve => {
    const finish = () => setTimeout(resolve, 250);
    if (document.readyState === 'complete') {
      finish();
    } else {
      window.addEventListener('load', finish, { once: true });
    }
  });
}

async function initCloudLoad() {
  if (cloudLoadStarted || isGameTabBlocked()) return;
  cloudLoadStarted = true;

  await waitForFullGameInit();

  const lockOk = await ensureSingleTabLock();
  if (!lockOk || isGameTabBlocked()) return;

  let localData = getLatestLocalSaveData();
  if (localData) {
    applySaveData(localData);
  }

  let uid = getResolvedUserId();
  if (!uid) {
    isSaveReady = true;
    saveToLocalOnly();
    return;
  }

  const uidEl = document.getElementById('my-user-id');
  if (uidEl) uidEl.textContent = uid;

  if (!playerName || playerName === 'ハンター' || playerName === '冒険者') {
    playerName = uid;
    const nameInp = document.getElementById('player-name');
    if (nameInp) nameInp.value = playerName;
    const hudName = document.getElementById('hud-name');
    if (hudName) hudName.textContent = playerName;
  }

  try {
    const res = await fetch('/api/save?user_id=' + encodeURIComponent(uid) + '&_t=' + Date.now());
    if (!res.ok) throw new Error('HTTP ' + res.status);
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
    await syncSaveToCloud(true);
  } catch (e) {
    if (localData) {
      isSaveReady = true;
      saveToLocalOnly();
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
    userId = targetId;
    localStorage.setItem('treasure_uid', userId);
    const cloudData = typeof row.save_json === 'string' ? JSON.parse(row.save_json) : row.save_json;
    applySaveData(cloudData);
    isSaveReady = true;
    saveToLocalOnly();
    const uidEl = document.getElementById('my-user-id');
    if (uidEl) uidEl.textContent = userId;
    showToast('セーブデータを正常に復元しました！');
  } catch (e) {
    alert('データ復元エラー: ' + e.message);
  }
}

function sendBeaconSave() {
  if (!isSaveReady || isGameTabBlocked()) return;
  const uid = getResolvedUserId();
  if (!uid) return;
  try {
    const data = buildSavePayload();
    const saveJsonStr = JSON.stringify(data);
    const bodyStr = JSON.stringify({
      user_id: uid,
      user_name: data.userName,
      max_stage: data.maxStage,
      max_floor: data.maxFloor,
      save_json: saveJsonStr
    });
    if (navigator && typeof navigator.sendBeacon === 'function' && bodyStr.length < 60000) {
      const blob = new Blob([bodyStr], { type: 'application/json' });
      navigator.sendBeacon('/api/save', blob);
    } else {
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: bodyStr
      }).catch(() => {});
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
    syncSaveToCloud(true);
  }
});

if (!window._autoSaveIntervalTimer) {
  window._autoSaveIntervalTimer = setInterval(() => {
    if (isSaveReady && !isGameTabBlocked()) {
      triggerAutoSave(true);
    }
  }, 2000);
}

initTabSyncChannel();
initCloudLoad();
