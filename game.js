window._lastGameActions = [];
window._lastGameError = null;

if (typeof window !== 'undefined') {
  window.addEventListener('click', (e) => {
    try {
      const targetDesc = e.target.tagName + (e.target.id ? '#' + e.target.id : '') + (e.target.className ? '.' + e.target.className.toString().split(' ')[0] : '');
      window._lastGameActions.push(`Click: ${targetDesc} at ${new Date().toLocaleTimeString()}`);
      if (window._lastGameActions.length > 10) window._lastGameActions.shift();
    } catch (_) {}
  }, true);
}

window.onerror = function(msg, url, line, col, error) {
  const errDetail = {
    message: msg,
    file: (url || '').split('/').pop(),
    line: line,
    col: col,
    stack: error && error.stack ? error.stack : 'No stack trace',
    time: new Date().toLocaleTimeString(),
    actions: [...window._lastGameActions]
  };
  window._lastGameError = errDetail;
  console.error('GameError Captured:', errDetail);

  if (typeof isDevAdminUser === 'function' && isDevAdminUser()) {
    showSelfRepairBadge();
  }
};

window.addEventListener('unhandledrejection', function(event) {
  const err = event.reason;
  const errDetail = {
    message: err ? err.message : String(event),
    stack: err && err.stack ? err.stack : 'No unhandled rejection stack',
    time: new Date().toLocaleTimeString(),
    actions: [...window._lastGameActions]
  };
  window._lastGameError = errDetail;
  console.error('UnhandledRejection Captured:', errDetail);

  if (typeof isDevAdminUser === 'function' && isDevAdminUser()) {
    showSelfRepairBadge();
  }
});

function showSelfRepairBadge() {
  if (document.getElementById('ai-self-repair-badge')) return;
  const badge = document.createElement('button');
  badge.id = 'ai-self-repair-badge';
  badge.innerHTML = '🛠️ AI自己修復：エラー検知';
  badge.style.cssText = 'position:fixed;bottom:100px;right:10px;z-index:9995;padding:8px 12px;border-radius:20px;border:2px solid #ef4444;background:#991b1b;color:#ffffff;font-size:11.5px;font-weight:bold;box-shadow:0 0 12px #ef4444;cursor:pointer;animation:pulseBadge 1.2s infinite alternate;';
  
  if (!document.getElementById('self-repair-style')) {
    const st = document.createElement('style');
    st.id = 'self-repair-style';
    st.textContent = '@keyframes pulseBadge { 0% { transform: scale(1); opacity: 0.9; } 100% { transform: scale(1.05); opacity: 1; box-shadow: 0 0 18px #f87171; } }';
    document.head.appendChild(st);
  }

  badge.onclick = () => {
    if (typeof window.triggerAiSelfRepair === 'function') {
      window.triggerAiSelfRepair();
    }
  };
  document.body.appendChild(badge);
}

function hideSelfRepairBadge() {
  const b = document.getElementById('ai-self-repair-badge');
  if (b) b.remove();
}
window.hideSelfRepairBadge = hideSelfRepairBadge;


// グローバル変数・基本UI・画面演出・サブタブ管理 (game.js)
if (typeof userId === 'undefined' || !userId) {
  var userId = localStorage.getItem('treasure_uid');
  if (!userId) {
    userId = 'H-' + Math.random().toString(36).slice(2, 10).toUpperCase();
    localStorage.setItem('treasure_uid', userId);
  }
}

if (typeof playerName === 'undefined') {
  var playerName = 'ハンター';
}
if (typeof gold === 'undefined') {
  var gold = 200;
}
if (typeof gem === 'undefined') {
  var gem = 1000;
}
let stamina = 30;
const MAX_STAMINA = 30;
let maxStamina = 30;
let staminaUpdatedAt = Date.now();

let autoUnlocked = false;
let autoActive = false;
let speed2xUnlocked = false;
let speed2xActive = false;
let staminaFastUnlocked = false;
let waveStopMode = false;

let maxCaptured = 50;
let maxTrainingSlots = 3;

let landTankTier = 0;
let landTankLv = 1;
let landUpCost = 500;

let cafeLv = 1;
let cafeUpgradeCost = 80;
let cafeLastPayoutDate = '';
let cafePendingDailyGold = 0;
let gardenBonus = 0;
let staff = [null, null, null];

let captured = [];
let party = [null, null, null];
let trainingSlots = [null, null, null];
let battleAllies = [null, null, null];
let selectedMonIdx = -1;

let speciesSkins = {};
let discoveredSpecies = {};
let claimedOfficialAssets = {};
let aiBackgrounds = [];
let aiStamps = [];
let iconConfig = { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 };

let state = {
  stage: 1,
  floor: 1,
  wave: 1,
  maxStage: 1,
  maxFloorByStage: { 1: 1 },
  inBattle: false,
  shipCt: 0,
  enemies: [],
  logs: [],
  drops: [],
  turnQueue: []
};


function showToast(msg) {
  const el = document.getElementById('capture-msg');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.display = 'none'; }, 2200);
}

function triggerMotion(slotId, className) {
  const el = document.getElementById(slotId);
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), 380);
}

function showDamagePopup(slotId, text, typeClass = '') {
  const slot = document.getElementById(slotId);
  const fx = document.getElementById('fx-layer');
  if (!slot || !fx) return;
  const sRect = slot.getBoundingClientRect();
  const fRect = fx.getBoundingClientRect();
  const div = document.createElement('div');
  div.className = 'dmg-popup' + (typeClass ? ' ' + typeClass : '');
  div.textContent = text;
  div.style.left = `${(sRect.left - fRect.left) + sRect.width / 2}px`;
  div.style.top = `${(sRect.top - fRect.top) + 6}px`;
  fx.appendChild(div);
  setTimeout(() => div.remove(), 820);
}

function syncStamina() {
  const intervalMs = staminaFastUnlocked ? 30000 : 60000;
  const cap = typeof maxStamina !== 'undefined' ? maxStamina : MAX_STAMINA;
  if (stamina >= cap) {
    stamina = cap;
    staminaUpdatedAt = Date.now();
    return 0;
  }
  const now = Date.now();
  const elapsed = now - staminaUpdatedAt;
  if (elapsed >= intervalMs) {
    const recovered = Math.floor(elapsed / intervalMs);
    stamina = Math.min(cap, stamina + recovered);
    staminaUpdatedAt = stamina >= cap ? now : (staminaUpdatedAt + recovered * intervalMs);
  }
  if (stamina >= cap) return 0;
  return Math.ceil((intervalMs - (Date.now() - staminaUpdatedAt)) / 1000);
}

function toggleWaveStopMode(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  waveStopMode = !waveStopMode;
  updateUI();
  triggerAutoSave();
  showToast(waveStopMode ? 'WAVE毎停止モードに切り替えました' : '階層連戦モードに切り替えました');
}

function toggleAutoMode(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  if (!autoUnlocked) return;
  autoActive = !autoActive;
  updateUI();
  triggerAutoSave();
  showToast(autoActive ? '階層間オート周回：ON' : '階層間オート周回：OFF');
}

function toggleSpeedMode(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  if (!speed2xUnlocked) return;
  speed2xActive = !speed2xActive;
  updateUI();
  triggerAutoSave();
  showToast(speed2xActive ? '戦闘速度：2倍速' : '戦闘速度：通常（1x）');
}

function switchMonsterSubTab(sub) {
  const listEl = document.getElementById('mon-sub-list');
  const trainEl = document.getElementById('mon-sub-train');
  const breedEl = document.getElementById('mon-sub-breed');
  if (listEl) listEl.style.display = sub === 'list' ? 'block' : 'none';
  if (trainEl) trainEl.style.display = sub === 'train' ? 'block' : 'none';
  if (breedEl) breedEl.style.display = sub === 'breed' ? 'block' : 'none';

  document.getElementById('tab-btn-mon-list')?.classList.toggle('active', sub === 'list');
  document.getElementById('tab-btn-mon-train')?.classList.toggle('active', sub === 'train');
  document.getElementById('tab-btn-mon-breed')?.classList.toggle('active', sub === 'breed');

  if (sub === 'train' && typeof renderTraining === 'function') renderTraining();
  if (sub === 'breed' && typeof renderBreedTab === 'function') renderBreedTab();
}

function expandMonsterBox(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  const cur = Number(maxCaptured) || 50;
  if (cur >= 200) return alert('仲間枠は最大上限（200枠）に達しています');
  if (!confirm(`仲間一覧の所持枠を +10枠（${cur} → ${cur + 10}枠）拡張しますか？\n費用: 200 GEM`)) return;
  if (gem < 200) return alert('ジェムが足りません（200 GEM 必要）');
  gem -= 200;
  maxCaptured = cur + 10;
  if (typeof renderCaptured === 'function') renderCaptured();
  updateUI();
  triggerAutoSave(true);
  showToast(`仲間枠を ${maxCaptured}枠 に拡張しました！`);
}

function expandTrainingBox(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  const cur = Number(maxTrainingSlots) || 3;
  if (cur >= 20) return alert('訓練場の枠は最大上限（20枠）に達しています');
  if (!confirm(`訓練場の配置枠を +1枠（${cur} → ${cur + 1}枠）拡張しますか？\n費用: 300 GEM`)) return;
  if (gem < 300) return alert('ジェムが足りません（300 GEM 必要）');
  gem -= 300;
  maxTrainingSlots = cur + 1;
  while (trainingSlots.length < maxTrainingSlots) trainingSlots.push(null);
  if (typeof renderTraining === 'function') renderTraining();
  updateUI();
  triggerAutoSave(true);
  showToast(`訓練場を ${maxTrainingSlots}枠 に拡張しました！`);
}
function updateUI() {
  const secLeft = syncStamina();
  const stEl = document.getElementById('stamina-disp');
  const stTimerEl = document.getElementById('stamina-timer');
  const cap = typeof maxStamina !== 'undefined' ? maxStamina : MAX_STAMINA;
  if (stEl) stEl.textContent = stamina;
  if (stTimerEl) stTimerEl.textContent = stamina >= cap ? 'MAX' : `${secLeft}s`;

  const goldEl = document.getElementById('gold');
  const gemEl = document.getElementById('gem');
  if (goldEl) goldEl.textContent = Math.floor(gold).toLocaleString();
  if (gemEl) gemEl.textContent = Math.floor(gem).toLocaleString();

  const inc = typeof getCafeIncome === 'function' ? getCafeIncome() : 0;
  const incHud = document.getElementById('cafe-income-hud');
  if (incHud) incHud.textContent = inc.toLocaleString();

  const sNum = Number(state.stage) || 1;
  const fNum = Number(state.floor) || 1;
  const wNum = Number(state.wave) || 1;
  const stInfo = typeof getStageInfo === 'function' ? getStageInfo(sNum) : { name: '街周辺' };
  const floorEl = document.getElementById('floor-text');
  if (floorEl) floorEl.textContent = `S${sNum} ${stInfo.name} ${fNum}-${wNum} ▾`;

  const waveBtn = document.getElementById('hud-wave-mode-btn');
  if (waveBtn) {
    waveBtn.textContent = waveStopMode ? 'WAVE停止' : '階層連戦';
    waveBtn.classList.toggle('active', !waveStopMode);
  }

  const autoBtn = document.getElementById('hud-auto-btn');
  if (autoBtn) {
    autoBtn.style.display = autoUnlocked ? 'inline-block' : 'none';
    autoBtn.classList.toggle('active', autoActive);
  }

  const spdBtn = document.getElementById('hud-speed-btn');
  if (spdBtn) {
    spdBtn.style.display = speed2xUnlocked ? 'inline-block' : 'none';
    spdBtn.textContent = speed2xActive ? '2x' : '1x';
    spdBtn.classList.toggle('active', speed2xActive);
  }

  const startBtn = document.getElementById('start-battle-btn');
  const retreatBtn = document.getElementById('retreat-battle-btn');
  if (startBtn) startBtn.style.display = state.inBattle ? 'none' : 'block';
  if (retreatBtn) retreatBtn.style.display = state.inBattle ? 'block' : 'none';

  const enemies = Array.isArray(state.enemies) ? state.enemies : [];
  for (let i = 0; i < 3; i++) {
    const slot = document.getElementById(`enemy-slot-${i}`);
    if (!slot) continue;
    const e = enemies.slice(i, i + 1).pop();
    if (!e) {
      slot.style.display = 'none';
      continue;
    }
    slot.style.display = 'block';
    slot.classList.toggle('dead', e.hp <= 0);
    const nameEl = slot.querySelector('.e-name');
    const hpEl = slot.querySelector('.e-hp-fill');
    const spEl = slot.querySelector('.e-sprite');
    if (nameEl) nameEl.textContent = `${e.name}`;
    if (hpEl) hpEl.style.width = `${Math.max(0, Math.min(100, (e.hp / (e.maxHp || 1)) * 100))}%`;
    if (spEl) {
      const disp = typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(e.rawName || e.name) : '魔';
      spEl.innerHTML = renderSprite(disp, 52, '10px');
    }
  }

  let totalPower = typeof getTankSupportAtk === 'function' ? getTankSupportAtk() : 0;
  for (let i = 0; i < 3; i++) {
    const uSlot = document.getElementById(`ally-slot-${i}`);
    if (!uSlot) continue;
    const u = battleAllies.slice(i, i + 1).pop();
    const spEl = uSlot.querySelector('.unit-sprite');
    const hpTxt = uSlot.querySelector('.hp-text');
    const hpBar = document.getElementById(`ally-hp-${i}`);
    const ctBar = document.getElementById(`ally-ct-${i}`);

    if (!u) {
      uSlot.classList.remove('dead');
      if (spEl) spEl.innerHTML = '<span style="opacity:0.45;font-size:20px;">＋</span>';
      if (hpTxt) hpTxt.textContent = '空き枠';
      if (hpBar) hpBar.style.width = '0%';
      if (ctBar) ctBar.style.width = '0%';
      continue;
    }

    totalPower += (u.atk || 0) + Math.floor((u.maxHp || 0) / 5);
    uSlot.classList.toggle('dead', u.hp <= 0);
    if (spEl) {
      const disp = typeof getMonsterVisual === 'function' ? getMonsterVisual(u.monRef || u) : '魔';
      spEl.innerHTML = renderSprite(disp, 54, '10px');
    }
    if (hpTxt) hpTxt.textContent = `${u.name}`;
    if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (u.hp / (u.maxHp || 1)) * 100))}%`;
  }

  const pwrEl = document.getElementById('power-disp');
  if (pwrEl) pwrEl.textContent = totalPower.toLocaleString();

  if (typeof updateVehicleUI === 'function') updateVehicleUI();
}
const _imgPreloadCache = {};
function getCachedSpriteUrl(url) {
  if (!url) return '/images/mon_slime.png';
  if (!_imgPreloadCache[url]) {
    const img = new Image();
    img.src = url;
    _imgPreloadCache[url] = img;
  }
  return url;
}

function preloadAllMonsterImages() {
  if (typeof ALL_MONSTER_SPECIES !== 'undefined') {
    ALL_MONSTER_SPECIES.forEach(sp => {
      const imgUrl = sp.imgFile || getDefaultMonsterVisual(sp.name);
      if (imgUrl && !_imgPreloadCache[imgUrl]) {
        const img = new Image();
        img.src = imgUrl;
        _imgPreloadCache[imgUrl] = img;
      }
    });
  }
  if (typeof speciesSkins === 'object' && speciesSkins) {
    Object.values(speciesSkins).forEach(spData => {
      if (spData && Array.isArray(spData.list)) {
        spData.list.forEach(imgUrl => {
          if (imgUrl && !_imgPreloadCache[imgUrl]) {
            const img = new Image();
            img.src = imgUrl;
            _imgPreloadCache[imgUrl] = img;
          }
        });
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  setTimeout(preloadAllMonsterImages, 400);
});

function renderSprite(disp, size = 36, fontSize = '14px') {
  const val = String(disp || '');
  const targetUrl = (val.startsWith('data:image') || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')) ? val : '/images/mon_slime.png';
  const cachedUrl = getCachedSpriteUrl(targetUrl);
  return `<img src="${cachedUrl}" onerror="this.onerror=null;this.src='/images/mon_slime.png';" draggable="false" style="width:100%;height:100%;object-fit:contain;border-radius:0;display:block;margin:0;padding:0;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-user-drag:none;">`;
}

function updateSelectOptions() {
  if (typeof refreshAiSpeciesSelects === 'function') refreshAiSpeciesSelects();
}
function ensureWaveEnemies() {
  if (!Array.isArray(state.enemies)) state.enemies = [];
  const alive = state.enemies.filter(e => e && e.hp > 0);
  if (alive.length > 0) return;

  if (typeof getFixedWaveEnemies === 'function') {
    state.enemies = getFixedWaveEnemies(state.stage || 1, state.floor || 1, state.wave || 1);
    return;
  }


  const stInfo = typeof getStageInfo === 'function' ? getStageInfo(state.stage || 1) : { stage: 1, monsters: ['スライム'] };
  const pool = Array.isArray(stInfo.monsters) && stInfo.monsters.length > 0 ? stInfo.monsters : ['スライム'];
  const floorNum = ((Number(state.stage) || 1) - 1) * 20 + (Number(state.floor) || 1);
  const waveNum = Number(state.wave) || 1;
  const isBoss = waveNum === 5;
  const count = isBoss ? 1 : (floorNum >= 5 ? 3 : (floorNum >= 2 ? 2 : 1));
  const scale = Math.pow(1.18, floorNum - 1) * (1 + (waveNum - 1) * 0.12) * (isBoss ? 2.2 : 1.0);

  state.enemies = [];
  for (let i = 0; i < count; i++) {
    const rawMon = pool[(floorNum + waveNum + i) % pool.length];
    const spName = typeof rawMon === 'string' ? rawMon : (rawMon?.name || 'スライム');
    const sp = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, elem: 'none', baseHp: 70, baseAtk: 10, baseDef: 2, ct: 2.0 };
    const maxHp = Math.floor((sp.baseHp || 70) * scale);
    const atk = Math.floor((sp.baseAtk || 10) * scale);
    const def = Math.floor((sp.baseDef || 2) * scale);
    state.enemies.push({
      name: isBoss ? `[強敵] ${sp.name}` : sp.name,
      rawName: sp.name,
      elem: sp.elem || 'none',
      maxHp,
      hp: maxHp,
      atk,
      def,
      ctMax: Number(sp.ct) || 2.5,
      ct: 0,
      isBoss
    });
  }
}

function getDefaultMonsterVisual(speciesName) {
  const rawName = String(speciesName || '').replace(/^\[強敵\]\s*/, '');
  const name = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawName) : rawName;
  if (typeof findOfficialMonsterAsset === 'function') {
    const officialImg = findOfficialMonsterAsset(rawName);
    if (officialImg) return officialImg;
  } else if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${name}`]) {
    return officialAssets[`mon:${name}`];
  }
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(name) : { name, elem: 'none' };
  if (sp && sp.imgFile) return sp.imgFile;
  return '/images/mon_slime.png';
}

function getSpeciesDisplay(speciesName) {
  const rawName = String(speciesName || '').replace(/^\[強敵\]\s*/, '');
  const name = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawName) : rawName;
  const spData = (speciesSkins && typeof speciesSkins === 'object') ? (speciesSkins[name] || speciesSkins[rawName]) : null;
  if (spData && Array.isArray(spData.list) && typeof spData.activeIdx === 'number' && spData.activeIdx >= 0) {
    const img = spData.list[spData.activeIdx];
    if (img) return img;
  }
  if (typeof findOfficialMonsterAsset === 'function') {
    const officialImg = findOfficialMonsterAsset(rawName);
    if (officialImg) return officialImg;
  } else if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${name}`]) {
    return officialAssets[`mon:${name}`];
  }
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(name) : null;
  if (sp && sp.imgFile) return sp.imgFile;
  return getDefaultMonsterVisual(name);
}

// --- battle.js / vehicle.js / storage.js との完全互換ブリッジ ---
Object.defineProperty(state, 'gold', {
  get() { return gold; },
  set(v) { gold = Number(v) || 0; }
});
Object.defineProperty(state, 'gem', {
  get() { return gem; },
  set(v) { gem = Number(v) || 0; }
});
Object.defineProperty(state, 'allies', {
  get() { return battleAllies; },
  set(v) { battleAllies = Array.isArray(v) ? v : [null, null, null]; }
});

function getSpeedMultiplier() {
  return speed2xActive ? 2 : 1;
}

function getBattleSpeed() {
  return speed2xActive ? 2 : 1;
}

// --- 公式デフォルトアセット（モンスター・ステージ背景）管理 ---
let officialAssets = {};
try {
  const cachedAssets = localStorage.getItem('ff_official_assets_cache');
  if (cachedAssets) officialAssets = JSON.parse(cachedAssets);
} catch (e) {}

function applyMetaOverridesFromAssets(map) {
  if (!map || typeof map !== 'object') return;
  if (map['meta:skill_overrides'] && typeof applySkillOverridesFromJson === 'function') {
    applySkillOverridesFromJson(map['meta:skill_overrides']);
  }
  if (map['meta:trait_overrides'] && typeof applyTraitOverridesFromJson === 'function') {
    applyTraitOverridesFromJson(map['meta:trait_overrides']);
  }
}

applyMetaOverridesFromAssets(officialAssets);

function getAssetSignature(str) {
  const s = String(str || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return s.length + '_' + (h >>> 0).toString(36);
}

function applyOfficialMonHistoryToSkins(map, prevAssets = null, shouldSave = true) {
  if (!map || typeof map !== 'object') return;
  if (typeof speciesSkins !== 'object' || !speciesSkins) return;
  if (typeof claimedOfficialAssets !== 'object' || !claimedOfficialAssets) claimedOfficialAssets = {};

  let changed = false;

  if (prevAssets && typeof prevAssets === 'object') {
    Object.keys(prevAssets).forEach(k => {
      if (k.startsWith('mon:')) {
        const rawSp = k.slice(4);
        const sp = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawSp) : rawSp;
        const oldImg = prevAssets[k];
        const newImg = map[k];
        if (oldImg && newImg && oldImg !== newImg) {
          const sigKey = `mon_sig:${sp}:${getAssetSignature(oldImg)}`;
          if (!claimedOfficialAssets[sigKey]) {
            if (!speciesSkins[sp]) speciesSkins[sp] = { list: [], activeIdx: -1 };
            if (!Array.isArray(speciesSkins[sp].list)) speciesSkins[sp].list = [];
            if (!speciesSkins[sp].list.includes(oldImg)) {
              speciesSkins[sp].list.unshift(oldImg);
            }
            claimedOfficialAssets[sigKey] = true;
            changed = true;
          }
        }
      }
    });
  }

  Object.keys(map).forEach(k => {
    if (k.startsWith('mon_history:')) {
      const rawSp = k.split(':')[1];
      const sp = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawSp) : rawSp;
      const histImg = map[k];
      if (sp && histImg) {
        const sigKey = `mon_sig:${sp}:${getAssetSignature(histImg)}`;
        if (!claimedOfficialAssets[k] && !claimedOfficialAssets[sigKey]) {
          if (!speciesSkins[sp]) speciesSkins[sp] = { list: [], activeIdx: -1 };
          if (!Array.isArray(speciesSkins[sp].list)) speciesSkins[sp].list = [];
          if (!speciesSkins[sp].list.includes(histImg)) {
            speciesSkins[sp].list.unshift(histImg);
          }
          claimedOfficialAssets[k] = true;
          claimedOfficialAssets[sigKey] = true;
          changed = true;
        } else if (!claimedOfficialAssets[k]) {
          claimedOfficialAssets[k] = true;
          changed = true;
        }
      }
    }
  });

  if (changed && shouldSave && typeof triggerAutoSave === 'function') {
    triggerAutoSave();
  }
}

async function loadOfficialAssets() {
  try {
    const res = await fetch('/api/assets', { cache: 'no-store' });
    if (res.ok) {
      const map = await res.json();
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        window._lastOfficialAssetsMap = map;
        const prevAssets = officialAssets;
        applyOfficialMonHistoryToSkins(map, prevAssets, true);

        const hasServerData = Object.keys(map).length > 0;
        const hasLocalCache = officialAssets && Object.keys(officialAssets).length > 0;
        if (hasServerData || !hasLocalCache) {
          officialAssets = map;
          applyMetaOverridesFromAssets(map);
          try {
            localStorage.setItem('ff_official_assets_cache', JSON.stringify(map));
            localStorage.setItem('ff_official_assets_updated_at', Date.now().toString());
          } catch (e) {}
          if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
          if (typeof renderParty === 'function') renderParty();
          if (typeof renderCaptured === 'function') renderCaptured();
          if (typeof renderTraining === 'function') renderTraining();
          if (typeof updateIconPreview === 'function') updateIconPreview(false);
          if (typeof renderStageBackground === 'function') renderStageBackground();
          if (typeof updateStageBackgroundArt === 'function') updateStageBackgroundArt();
          if (typeof updateStartBattleBtnArt === 'function') updateStartBattleBtnArt();
          updateUI();
        } else if (officialAssets && typeof officialAssets === 'object') {
          Object.keys(officialAssets).forEach(k => {
            if (k.startsWith('stage:')) delete officialAssets[k];
          });
          try {
            localStorage.setItem('ff_official_assets_cache', JSON.stringify(officialAssets));
          } catch (e) {}
          if (typeof renderStageBackground === 'function') renderStageBackground();
          if (typeof updateStageBackgroundArt === 'function') updateStageBackgroundArt();
        }
      }
    }
  } catch (e) {}
}


function updateStageBackgroundArt() {
  const layer = document.getElementById('stage-art-layer');
  if (!layer) return;
  const stNum = Number(state.stage) || 1;
  const bgUrl = officialAssets ? officialAssets[`stage:${stNum}`] : null;
  if (bgUrl) {
    const existingImg = layer.querySelector('img.stage-custom-img');
    if (!existingImg || existingImg.getAttribute('src') !== bgUrl) {
      layer.innerHTML = `<img src="${bgUrl}" class="stage-custom-img"><div class="stage-vignette"></div>`;
    }
  } else {
    layer.innerHTML = '';
  }
}

function getStartBattleBtnConfig() {
  const def = { width: 156, height: 48 };
  try {
    const raw = (typeof officialAssets === 'object' && officialAssets) ? officialAssets['meta:ui_start_btn_config'] : '';
    if (!raw) return def;
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const width = Math.min(280, Math.max(60, Number(obj && obj.width) || def.width));
    const height = Math.min(120, Math.max(24, Number(obj && obj.height) || def.height));
    return { width, height };
  } catch (e) {
    return def;
  }
}
window.getStartBattleBtnConfig = getStartBattleBtnConfig;

function updateStartBattleBtnArt(overrideSize) {
  const btn = document.getElementById('start-battle-btn');
  if (!btn) return;
  const imgUrl = (typeof officialAssets === 'object' && officialAssets) ? officialAssets['ui:start_battle_btn'] : '';
  if (imgUrl && (String(imgUrl).startsWith('data:image') || String(imgUrl).startsWith('http') || String(imgUrl).startsWith('/'))) {
    const cfg = (overrideSize && typeof overrideSize === 'object') ? overrideSize : getStartBattleBtnConfig();
    const w = Math.min(280, Math.max(60, Number(cfg.width) || 156));
    const h = Math.min(120, Math.max(24, Number(cfg.height) || 48));
    if (!btn.classList.contains('has-img')) btn.classList.add('has-img');
    const desiredBg = `url("${String(imgUrl).replace(/"/g, '\\"')}")`;
    if (btn.style.backgroundImage !== desiredBg) {
      btn.style.backgroundImage = desiredBg;
    }
    const desiredW = `${w}px`;
    const desiredH = `${h}px`;
    if (btn.style.width !== desiredW) btn.style.width = desiredW;
    if (btn.style.height !== desiredH) btn.style.height = desiredH;
    if (btn.textContent !== '') btn.textContent = '';
    btn.setAttribute('aria-label', '戦闘開始');
  } else {
    btn.classList.remove('has-img');
    if (btn.style.backgroundImage) btn.style.backgroundImage = '';
    if (btn.style.width) btn.style.width = '';
    if (btn.style.height) btn.style.height = '';
    if (btn.textContent !== '戦闘開始') btn.textContent = '戦闘開始';
  }
}

const _origUpdateUI = updateUI;
updateUI = function() {
  _origUpdateUI();
  updateStageBackgroundArt();
  updateStartBattleBtnArt();
  const enemies = Array.isArray(state.enemies) ? state.enemies : [];
  for (let i = 0; i < 3; i++) {
    const slot = document.getElementById(`enemy-slot-${i}`);
    const e = enemies.slice(i, i + 1).pop();
    if (slot && e) {
      const spEl = slot.querySelector('.e-sprite');
      if (spEl) spEl.innerHTML = renderSprite(getDefaultMonsterVisual(e.rawName || e.name), 52, '10px');
    }
  }
};

loadOfficialAssets();