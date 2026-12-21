// セーブデータ構築・分解済みスキン完全抹消＆超軽量差分クラウド即時保存 (storage.js)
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
if (typeof dismantledAssets === 'undefined') {
  var dismantledAssets = {};
}
let isReadOnlyTab = false;
let multiTabDetected = false;
let hasTabLock = false;
let releaseTabLockFn = null;
let tabLockInitPromise = null;
let cloudLoadStarted = false;
let isSaveReady = false;
let isSavingCloud = false;
let hasPendingCloudSave = false;

let lastCloudSavedHash = '';
let lastLocalSavedHash = '';
let knownServerAssetKeys = new Set();
let savingBadgeTimer = null;
let actionCheckTimer = null;
var lastCloudAssetsSignature = '';
var cloudSaveThrottleTimer = null;
var CLOUD_SAVE_MIN_INTERVAL_MS = 10000;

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

function makeAssetFingerprint(imgStr) {
  if (!imgStr || typeof imgStr !== 'string') return '';
  if (imgStr.length <= 120) return imgStr;
  return `fp:${imgStr.length}:${imgStr.slice(0, 48)}:${imgStr.slice(-48)}`;
}

// ★分解済みアセットの記録・判定ヘルパー
function markAssetAsDismantled(imgStr, promptStr = '') {
  if (!dismantledAssets || typeof dismantledAssets !== 'object') dismantledAssets = {};
  const fp = makeAssetFingerprint(imgStr);
  if (fp) dismantledAssets[fp] = Date.now();
  if (imgStr && typeof imgStr === 'string' && !imgStr.startsWith('data:image/')) {
    dismantledAssets[imgStr] = Date.now();
  }
  if (promptStr && typeof promptStr === 'string' && promptStr.startsWith('official:')) {
    dismantledAssets[promptStr] = Date.now();
  }
}
window.markAssetAsDismantled = markAssetAsDismantled;

function isAssetDismantled(imgStr, promptStr = '') {
  if (!dismantledAssets || typeof dismantledAssets !== 'object') return false;
  const fp = makeAssetFingerprint(imgStr);
  if (fp && dismantledAssets[fp]) return true;
  if (imgStr && dismantledAssets[imgStr]) return true;
  if (promptStr && dismantledAssets[promptStr]) return true;
  return false;
}
window.isAssetDismantled = isAssetDismantled;

// 増殖した重複スキンと分解済みアセットを完全に整理・除去
function cleanDuplicateAssetsOnly(rawPayload) {
  if (rawPayload.speciesSkins && typeof rawPayload.speciesSkins === 'object') {
    Object.keys(rawPayload.speciesSkins).forEach(spName => {
      const entry = rawPayload.speciesSkins[spName];
      if (!entry || !Array.isArray(entry.list)) return;

      const officialPromptKeys = new Set();
      entry.list.forEach(item => {
        if (item && typeof item === 'object' && item.prompt && String(item.prompt).startsWith('official:')) {
          if (typeof item.img === 'string' && !item.img.startsWith('data:image/')) {
            officialPromptKeys.add(item.prompt);
          }
        }
      });

      const seenImg = new Set();
      const seenOfficialPrompt = new Set();
      const nextList = [];
      let nextActiveIdx = -1;
      const oldActiveItem = (typeof entry.activeIdx === 'number' && entry.activeIdx >= 0) ? entry.list[entry.activeIdx] : null;

      entry.list.forEach(item => {
        if (!item) return;
        const imgUrl = typeof item === 'string' ? item : item.img;
        const promptStr = (item && typeof item === 'object' && item.prompt) ? String(item.prompt) : '';

        if (!imgUrl) return;
        // 分解済みとして記録されている場合は絶対に復元・保持しない
        if (isAssetDismantled(imgUrl, promptStr)) return;

        if (promptStr && officialPromptKeys.has(promptStr) && String(imgUrl).startsWith('data:image/')) {
          return;
        }
        if (promptStr && promptStr.startsWith('official:')) {
          if (seenOfficialPrompt.has(promptStr)) return;
          seenOfficialPrompt.add(promptStr);
        }
        if (seenImg.has(imgUrl)) return;
        seenImg.add(imgUrl);

        if (oldActiveItem && (item === oldActiveItem || (typeof oldActiveItem === 'object' && oldActiveItem.img === imgUrl))) {
          nextActiveIdx = nextList.length;
        }
        nextList.push(item);
      });

      entry.list = nextList;
      if (oldActiveItem && nextActiveIdx >= 0) {
        entry.activeIdx = nextActiveIdx;
      } else if (entry.activeIdx >= nextList.length) {
        entry.activeIdx = nextList.length > 0 ? 0 : -1;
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
      const imgUrl = typeof bg === 'string' ? bg : bg.img;
      const promptStr = (bg && typeof bg === 'object' && bg.prompt) ? String(bg.prompt) : '';
      if (isAssetDismantled(imgUrl, promptStr)) return false;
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
      const imgUrl = typeof st === 'string' ? st : st.img;
      const promptStr = (st && typeof st === 'object' && st.prompt) ? String(st.prompt) : '';
      if (isAssetDismantled(imgUrl, promptStr)) return false;
      const key = typeof st === 'string' ? st : (st.img || JSON.stringify(st));
      if (seenSt.has(key)) return false;
      seenSt.add(key);
      return true;
    });
  }

  // クラウド・ローカルの両データで分解済みアセットをメモリ上からも完全抹消
  if (rawPayload.dismantledAssets && typeof rawPayload.dismantledAssets === 'object') {
    dismantledAssets = { ...dismantledAssets, ...rawPayload.dismantledAssets };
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

function buildSavePayload() {
  const curMaxStamina = typeof maxStamina !== 'undefined' ? Number(maxStamina) : (typeof MAX_STAMINA !== 'undefined' ? Number(MAX_STAMINA) : 30);
  const resolvedName = getResolvedDefaultUserName();
  if (typeof playerName !== 'undefined' && (!playerName || playerName === 'ハンター' || playerName === '冒険者')) {
    playerName = resolvedName;
  }
  const rawPayload = {
    v: 85,
    savedAt: Date.now(),
    userName: resolvedName,
    gold: Number(typeof gold !== 'undefined' ? gold : 0) || 0,
    gem: Number(typeof gem !== 'undefined' ? gem : 0) || 0,
    stamina: Number(typeof stamina !== 'undefined' ? stamina : 0) || 0,
    maxStamina: curMaxStamina || 30,
    staminaUpdatedAt: Number(typeof staminaUpdatedAt !== 'undefined' ? staminaUpdatedAt : Date.now()) || Date.now(),
    stage: Number(typeof state !== 'undefined' && state?.stage) || 1,
    floor: Number(typeof state !== 'undefined' && state?.floor) || 1,
    wave: Math.min(5, Math.max(1, Math.floor(Number(typeof state !== 'undefined' && state?.wave) || 1))),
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
    cafeLastPayoutDate: typeof cafeLastPayoutDate !== 'undefined' ? String(cafeLastPayoutDate || '') : '',
    cafePendingDailyGold: Number(typeof cafePendingDailyGold !== 'undefined' ? cafePendingDailyGold : 0) || 0,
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
    discoveredSpecies: (typeof discoveredSpecies === 'object' && discoveredSpecies) ? discoveredSpecies : {},
    speciesOverrides: (typeof speciesOverrides === 'object' && speciesOverrides) ? speciesOverrides : {},
    claimedOfficialAssets: (typeof claimedOfficialAssets === 'object' && claimedOfficialAssets) ? claimedOfficialAssets : {},
    dismantledAssets: (typeof dismantledAssets === 'object' && dismantledAssets) ? dismantledAssets : {},
    aiBackgrounds: Array.isArray(typeof aiBackgrounds !== 'undefined' ? aiBackgrounds : null) ? aiBackgrounds : [],
    aiStamps: Array.isArray(typeof aiStamps !== 'undefined' ? aiStamps : null) ? aiStamps : [],
    iconConfig: (typeof iconConfig !== 'undefined' && iconConfig) ? iconConfig : { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 }
  };
  return cleanDuplicateAssetsOnly(rawPayload);
}

function recordServerKnownAssets(data) {
  if (!data || typeof data !== 'object') return;
  if (data.speciesSkins && typeof data.speciesSkins === 'object') {
    Object.values(data.speciesSkins).forEach(entry => {
      if (entry && Array.isArray(entry.list)) {
        entry.list.forEach(item => {
          const img = typeof item === 'string' ? item : item?.img;
          if (img) knownServerAssetKeys.add(makeAssetFingerprint(img));
        });
      }
    });
  }
  if (Array.isArray(data.aiBackgrounds)) {
    data.aiBackgrounds.forEach(bg => {
      const img = typeof bg === 'string' ? bg : bg?.img;
      if (img) knownServerAssetKeys.add(makeAssetFingerprint(img));
    });
  }
  if (Array.isArray(data.aiStamps)) {
    data.aiStamps.forEach(st => {
      const img = typeof st === 'string' ? st : st?.img;
      if (img) knownServerAssetKeys.add(makeAssetFingerprint(img));
    });
  }
}

function getAssetsSignature(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const parts = [];
  if (payload.speciesSkins && typeof payload.speciesSkins === 'object') {
    const keys = Object.keys(payload.speciesSkins).sort();
    for (const k of keys) {
      const entry = payload.speciesSkins[k];
      if (!entry || !Array.isArray(entry.list)) continue;
      const fps = entry.list.map(item => {
        const img = typeof item === 'string' ? item : item?.img;
        return makeAssetFingerprint(img);
      });
      parts.push(`S:${k}:${entry.activeIdx}:${fps.join(',')}`);
    }
  }
  if (Array.isArray(payload.aiBackgrounds)) {
    const bgFps = payload.aiBackgrounds.map(bg => makeAssetFingerprint(typeof bg === 'string' ? bg : bg?.img));
    parts.push(`B:${bgFps.join(',')}`);
  }
  if (Array.isArray(payload.aiStamps)) {
    const stFps = payload.aiStamps.map(st => makeAssetFingerprint(typeof st === 'string' ? st : st?.img));
    parts.push(`T:${stFps.join(',')}`);
  }
  if (payload.dismantledAssets && typeof payload.dismantledAssets === 'object') {
    parts.push(`D:${Object.keys(payload.dismantledAssets).sort().join(',')}`);
  }
  return parts.join('|');
}

function buildCloudLitePayload(fullPayload) {
  const lite = { ...fullPayload, _omitAssets: true };
  delete lite.speciesSkins;
  delete lite.aiBackgrounds;
  delete lite.aiStamps;
  return lite;
}

function getPayloadContentHash(payload) {
  const clone = { ...payload, savedAt: 0 };
  return JSON.stringify(clone);
}

function buildCloudWirePayload(fullPayload, forceFull = false) {
  const newlyAddedKeys = [];

  const compactSkins = {};
  if (fullPayload.speciesSkins && typeof fullPayload.speciesSkins === 'object') {
    Object.keys(fullPayload.speciesSkins).forEach(spName => {
      const entry = fullPayload.speciesSkins[spName];
      if (!entry || !Array.isArray(entry.list)) return;
      const mappedList = entry.list.map(item => {
        const img = typeof item === 'string' ? item : item?.img;
        const fp = makeAssetFingerprint(img);
        const isKnown = !forceFull && fp && knownServerAssetKeys.has(fp);
        if (!isKnown && fp) newlyAddedKeys.push(fp);

        if (typeof item === 'string') {
          return isKnown ? `__REF__:${fp}` : item;
        }
        return {
          ...item,
          img: isKnown ? `__REF__:${fp}` : img
        };
      });
      compactSkins[spName] = {
        ...entry,
        list: mappedList
      };
    });
  }

  const compactBgs = (fullPayload.aiBackgrounds || []).map(bg => {
    const img = typeof bg === 'string' ? bg : bg?.img;
    const fp = makeAssetFingerprint(img);
    const isKnown = !forceFull && fp && knownServerAssetKeys.has(fp);
    if (!isKnown && fp) newlyAddedKeys.push(fp);
    if (typeof bg === 'string') return isKnown ? `__REF__:${fp}` : bg;
    return { ...bg, img: isKnown ? `__REF__:${fp}` : img };
  });

  const compactStamps = (fullPayload.aiStamps || []).map(st => {
    const img = typeof st === 'string' ? st : st?.img;
    const fp = makeAssetFingerprint(img);
    const isKnown = !forceFull && fp && knownServerAssetKeys.has(fp);
    if (!isKnown && fp) newlyAddedKeys.push(fp);
    if (typeof st === 'string') return isKnown ? `__REF__:${fp}` : st;
    return { ...st, img: isKnown ? `__REF__:${fp}` : img };
  });

  const wirePayload = {
    ...fullPayload,
    _assetRefMode: true,
    speciesSkins: compactSkins,
    aiBackgrounds: compactBgs,
    aiStamps: compactStamps
  };

  return {
    wirePayload,
    newlyAddedKeys
  };
}

function saveToLocalOnly(payload) {
  if (!isSaveReady || isGameTabBlocked()) return;
  try {
    const data = payload || buildSavePayload();
    const contentHash = getPayloadContentHash(data);
    lastLocalSavedHash = contentHash;
    const str = JSON.stringify(data);
    try {
      localStorage.setItem(getLocalSaveKey(), str);
      localStorage.setItem('ff_save_default', str);
    } catch (quotaErr) {
      try {
        localStorage.removeItem('ff_save_default');
        localStorage.setItem(getLocalSaveKey(), str);
      } catch (e2) {
        try {
          const liteData = { ...data, _omitAssets: true, speciesSkins: {}, aiBackgrounds: [], aiStamps: [] };
          localStorage.setItem(getLocalSaveKey(), JSON.stringify(liteData));
        } catch (e3) {}
      }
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

async function syncSaveToCloud(force = false, forceFullAssets = false) {
  if (!isSaveReady || isGameTabBlocked()) return;
  const uid = getResolvedUserId();
  if (!uid) return;

  const payload = buildSavePayload();
  const contentHash = getPayloadContentHash(payload);

  if (contentHash !== lastLocalSavedHash) {
    saveToLocalOnly(payload);
  }

  if (!force && contentHash === lastCloudSavedHash) {
    return;
  }

  if (isSavingCloud) {
    hasPendingCloudSave = true;
    return;
  }

  if (cloudSaveThrottleTimer) {
    clearTimeout(cloudSaveThrottleTimer);
    cloudSaveThrottleTimer = null;
  }

  lastCloudSaveAt = Date.now();
  isSavingCloud = true;
  hasPendingCloudSave = false;

  const assetsSig = getAssetsSignature(payload);
  const assetsChanged = forceFullAssets || !lastCloudAssetsSignature || (assetsSig !== lastCloudAssetsSignature);

  let saveJsonStr = '';
  let newlyAddedKeys = [];
  if (assetsChanged) {
    const built = buildCloudWirePayload(payload, forceFullAssets);
    saveJsonStr = JSON.stringify(built.wirePayload);
    newlyAddedKeys = built.newlyAddedKeys;
  } else {
    saveJsonStr = JSON.stringify(buildCloudLitePayload(payload));
  }

  if (savingBadgeTimer) clearTimeout(savingBadgeTimer);
  savingBadgeTimer = setTimeout(() => {
    if (isSavingCloud) {
      setSaveBadgeStatus('保存中...', false);
    }
  }, 400);

  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: uid,
        user_name: payload.userName,
        max_stage: payload.maxStage,
        max_floor: payload.maxFloor,
        save_json: saveJsonStr,
        is_delta: !assetsChanged
      })
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const reason = errJson.error || ('HTTP ' + res.status);
      throw new Error(reason);
    }
    const resData = await res.json().catch(() => ({}));
    if (resData && resData.need_full_assets) {
      knownServerAssetKeys.clear();
      lastCloudAssetsSignature = '';
      hasPendingCloudSave = true;
    } else {
      lastCloudSavedHash = contentHash;
      lastCloudAssetsSignature = assetsSig;
      newlyAddedKeys.forEach(k => knownServerAssetKeys.add(k));
    }
    if (savingBadgeTimer) clearTimeout(savingBadgeTimer);
    setSaveBadgeStatus('☁️保存済', true);
  } catch (e) {
    if (savingBadgeTimer) clearTimeout(savingBadgeTimer);
    const msg = String(e.message || 'err').slice(0, 22);
    setSaveBadgeStatus('保存エラー:' + msg, false);
  } finally {
    isSavingCloud = false;
    if (hasPendingCloudSave) {
      hasPendingCloudSave = false;
      const elapsed = Date.now() - lastCloudSaveAt;
      if (elapsed >= CLOUD_SAVE_MIN_INTERVAL_MS) {
        syncSaveToCloud(true, false);
      } else if (!cloudSaveThrottleTimer) {
        cloudSaveThrottleTimer = setTimeout(() => {
          cloudSaveThrottleTimer = null;
          syncSaveToCloud(false, false);
        }, CLOUD_SAVE_MIN_INTERVAL_MS - elapsed);
      }
    }
  }
}

function triggerAutoSave(immediateCloud = true) {
  if (!isSaveReady || isGameTabBlocked()) return;
  const payload = buildSavePayload();
  const contentHash = getPayloadContentHash(payload);

  if (contentHash !== lastLocalSavedHash) {
    saveToLocalOnly(payload);
  }

  const assetsSig = getAssetsSignature(payload);
  const assetsChanged = !lastCloudAssetsSignature || (assetsSig !== lastCloudAssetsSignature);
  const elapsed = Date.now() - lastCloudSaveAt;

  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  if (assetsChanged) {
    syncSaveToCloud(false, false);
    return;
  }

  if (immediateCloud && elapsed >= CLOUD_SAVE_MIN_INTERVAL_MS) {
    syncSaveToCloud(false, false);
  } else {
    const waitMs = Math.max(1500, CLOUD_SAVE_MIN_INTERVAL_MS - elapsed);
    autoSaveTimer = setTimeout(() => syncSaveToCloud(false, false), waitMs);
  }
}

function scheduleActionAutoSave() {
  if (!isSaveReady || isGameTabBlocked()) return;
  if (actionCheckTimer) clearTimeout(actionCheckTimer);
  actionCheckTimer = setTimeout(() => {
    const payload = buildSavePayload();
    const contentHash = getPayloadContentHash(payload);
    if (contentHash !== lastLocalSavedHash) {
      saveToLocalOnly(payload);
    }
    const assetsSig = getAssetsSignature(payload);
    const assetsChanged = !lastCloudAssetsSignature || (assetsSig !== lastCloudAssetsSignature);
    if (assetsChanged) {
      triggerAutoSave(true);
    } else {
      triggerAutoSave(false);
    }
  }, 600);
}

if (!window._globalActionSaveBound) {
  window._globalActionSaveBound = true;
  document.addEventListener('pointerup', scheduleActionAutoSave, true);
  document.addEventListener('change', scheduleActionAutoSave, true);
}

function refreshAllVisuals() {
  if (typeof applyOfficialMonHistoryToSkins === 'function' && window._lastOfficialAssetsMap) {
    applyOfficialMonHistoryToSkins(window._lastOfficialAssetsMap, null, false);
  }
  cleanDuplicateAssetsOnly({ speciesSkins, aiBackgrounds, aiStamps });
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
  if (typeof updateHomeBookCount === 'function') updateHomeBookCount();
  if (typeof updateUI === 'function') updateUI();
}

function hasAnyLocalAssets(payload) {
  const hasSkins = payload.speciesSkins && Object.keys(payload.speciesSkins).length > 0;
  const hasBgs = Array.isArray(payload.aiBackgrounds) && payload.aiBackgrounds.length > 0;
  const hasStamps = Array.isArray(payload.aiStamps) && payload.aiStamps.length > 0;
  return Boolean(hasSkins || hasBgs || hasStamps);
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
    const prevStage = state.stage;
    const prevFloor = state.floor;
    const prevWave = state.wave;
    if (d.stage) state.stage = Number(d.stage) || 1;
    if (d.floor) state.floor = Number(d.floor) || 1;
    if (typeof d.wave === 'number' && Number.isFinite(d.wave)) {
      state.wave = Math.min(5, Math.max(1, Math.floor(d.wave)));
    }
    if (!state.inBattle && (prevStage !== state.stage || prevFloor !== state.floor || prevWave !== state.wave)) {
      state.enemies = [];
    }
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
  if (typeof d.cafeLastPayoutDate === 'string' && typeof cafeLastPayoutDate !== 'undefined') cafeLastPayoutDate = d.cafeLastPayoutDate;
  if (typeof d.cafePendingDailyGold === 'number' && typeof cafePendingDailyGold !== 'undefined') cafePendingDailyGold = d.cafePendingDailyGold;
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

  if (d.dismantledAssets && typeof d.dismantledAssets === 'object') {
    dismantledAssets = { ...dismantledAssets, ...d.dismantledAssets };
  }

  if (!d._omitAssets) {
    if (d.speciesSkins && typeof d.speciesSkins === 'object') speciesSkins = d.speciesSkins;
    if (Array.isArray(d.aiBackgrounds)) aiBackgrounds = d.aiBackgrounds;
    if (Array.isArray(d.aiStamps)) aiStamps = d.aiStamps;
  }

  if (d.speciesOverrides && typeof d.speciesOverrides === 'object') {
    delete d.speciesOverrides['グリフォン'];
    delete d.speciesOverrides['アークグリフォン'];
    speciesOverrides = d.speciesOverrides;
    Object.keys(speciesOverrides).forEach(origKey => {
      if (origKey === 'グリフォン' || origKey === 'アークグリフォン') return;
      const ov = speciesOverrides[origKey];
      if (ov && typeof applySpeciesMasterOverride === 'function') {
        applySpeciesMasterOverride(origKey, ov.name, ov.elem, ov.innateSkill, ov.innateTrait);
      }
    });
  }
  if (typeof resetGriffonsToDefault === 'function') {
    resetGriffonsToDefault();
  }
  if (d.discoveredSpecies && typeof d.discoveredSpecies === 'object') {
    discoveredSpecies = { ...d.discoveredSpecies };
  }
  if (d.claimedOfficialAssets && typeof d.claimedOfficialAssets === 'object') claimedOfficialAssets = d.claimedOfficialAssets;
  if (d.iconConfig && typeof d.iconConfig === 'object') iconConfig = d.iconConfig;

  cleanDuplicateAssetsOnly({ speciesSkins, aiBackgrounds, aiStamps });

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
    if (typeof discoveredSpecies === 'object' && discoveredSpecies) {
      const normalizedDiscovered = {};
      Object.keys(discoveredSpecies).forEach(k => {
        if (discoveredSpecies[k]) {
          normalizedDiscovered[normalizeSpeciesName(k)] = true;
        }
      });
      discoveredSpecies = normalizedDiscovered;
    }
  }

  if (typeof discoveredSpecies !== 'object' || !discoveredSpecies) discoveredSpecies = {};
  (captured || []).forEach(m => {
    if (m && m.name) {
      const nm = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(m.name) : m.name;
      discoveredSpecies[nm] = true;
    }
  });
  if (speciesSkins && typeof speciesSkins === 'object') {
    Object.keys(speciesSkins).forEach(k => {
      const sk = speciesSkins[k];
      if (sk && Array.isArray(sk.list) && sk.list.length > 0) {
        const nm = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(k) : k;
        discoveredSpecies[nm] = true;
      }
    });
  }

  const nameInp = document.getElementById('player-name');
  if (nameInp) nameInp.value = playerName;
  const hudName = document.getElementById('hud-name');
  if (hudName) hudName.textContent = playerName;

  refreshAllVisuals();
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
    if (typeof checkDailyCafePayout === 'function') checkDailyCafePayout(true);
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
      recordServerKnownAssets(cloudData);
      lastCloudAssetsSignature = getAssetsSignature(cloudData);

      const cloudTime = Number(cloudData.savedAt) || 0;
      const localTime = Number(localData ? localData.savedAt : 0) || 0;
      const needCloudAssets = !localData || localData._omitAssets || !hasAnyLocalAssets(localData);

      if (localData && localData.dismantledAssets) {
        dismantledAssets = { ...dismantledAssets, ...localData.dismantledAssets };
      }

      if (!localData || cloudTime >= localTime) {
        applySaveData(cloudData);
      } else if (needCloudAssets) {
        if (cloudData.speciesSkins && typeof cloudData.speciesSkins === 'object') speciesSkins = cloudData.speciesSkins;
        if (Array.isArray(cloudData.aiBackgrounds)) aiBackgrounds = cloudData.aiBackgrounds;
        if (Array.isArray(cloudData.aiStamps)) aiStamps = cloudData.aiStamps;
        cleanDuplicateAssetsOnly({ speciesSkins, aiBackgrounds, aiStamps });
        refreshAllVisuals();
      }
    }
    isSaveReady = true;
    if (typeof checkDailyCafePayout === 'function') checkDailyCafePayout(true);
    await syncSaveToCloud(true);
  } catch (e) {
    if (localData) {
      isSaveReady = true;
      if (typeof checkDailyCafePayout === 'function') checkDailyCafePayout(true);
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
    knownServerAssetKeys.clear();
    recordServerKnownAssets(cloudData);
    lastCloudAssetsSignature = getAssetsSignature(cloudData);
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
    const fullData = buildSavePayload();
    const assetsSig = getAssetsSignature(fullData);
    const assetsChanged = !lastCloudAssetsSignature || (assetsSig !== lastCloudAssetsSignature);
    const sendPayload = assetsChanged
      ? buildCloudWirePayload(fullData, false).wirePayload
      : buildCloudLitePayload(fullData);
    const bodyStr = JSON.stringify({
      user_id: uid,
      user_name: fullData.userName,
      max_stage: fullData.maxStage,
      max_floor: fullData.maxFloor,
      save_json: JSON.stringify(sendPayload),
      is_delta: !assetsChanged
    });

    if (navigator && typeof navigator.sendBeacon === 'function' && bodyStr.length < 62000) {
      const blob = new Blob([bodyStr], { type: 'application/json' });
      navigator.sendBeacon('/api/save', blob);
    } else {
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        keepalive: true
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
    sendBeaconSave();
    syncSaveToCloud(true);
  }
});

if (!window._autoSaveIntervalTimer) {
  let idleTick = 0;
  window._autoSaveIntervalTimer = setInterval(() => {
    if (!isSaveReady || isGameTabBlocked()) return;
    const payload = buildSavePayload();
    const contentHash = getPayloadContentHash(payload);
    if (contentHash !== lastLocalSavedHash) {
      saveToLocalOnly(payload);
    }

    idleTick++;
    if (idleTick >= 15) {
      idleTick = 0;
      syncSaveToCloud(false);
    }
  }, 1000);
}

initTabSyncChannel();
initCloudLoad();
