// ステージ定義・ステージ背景表示・20階層移動モーダル (stage.js)
const STAGE_MASTER = [
  { stage: 1, name: '街周辺',     bg: 'linear-gradient(180deg, #81c784 0%, #388e3c 65%, #1b5e20 100%)' },
  { stage: 2, name: '深緑の森',   bg: 'linear-gradient(180deg, #4db6ac 0%, #00796b 65%, #004d40 100%)' },
  { stage: 3, name: '古代遺跡',   bg: 'linear-gradient(180deg, #ffd54f 0%, #f57c00 65%, #5d4037 100%)' },
  { stage: 4, name: '灼熱の火山', bg: 'linear-gradient(180deg, #ff8a65 0%, #d84315 65%, #3e2723 100%)' },
  { stage: 5, name: '氷結の雪原', bg: 'linear-gradient(180deg, #81d4fa 0%, #0288d1 65%, #01579b 100%)' },
  { stage: 6, name: '天空の浮島', bg: 'linear-gradient(180deg, #90caf9 0%, #1976d2 65%, #0d47a1 100%)' },
  { stage: 7, name: '幽玄の沼地', bg: 'linear-gradient(180deg, #9575cd 0%, #512da8 65%, #1a237e 100%)' },
  { stage: 8, name: '竜の渓谷',   bg: 'linear-gradient(180deg, #e57373 0%, #c62828 65%, #212121 100%)' },
  { stage: 9, name: '魔王城前',   bg: 'linear-gradient(180deg, #7986cb 0%, #283593 65%, #12005e 100%)' },
  { stage: 10, name: '創世の神殿', bg: 'linear-gradient(180deg, #fff176 0%, #fbc02d 55%, #4a148c 100%)' }
];

function getStageInfo(stageNum) {
  const s = Math.min(10, Math.max(1, Number(stageNum) || 1));
  return STAGE_MASTER[s - 1] || STAGE_MASTER[0];
}

function renderStageBackground() {
  const bgEl = document.getElementById('battle-bg');
  const layer = document.getElementById('stage-art-layer');
  const floorEl = document.getElementById('floor-text');
  if (!bgEl || !layer) return;

  const sNum = (typeof state !== 'undefined' && state.stage) ? Number(state.stage) : 1;
  const fNum = (typeof state !== 'undefined' && state.floor) ? Number(state.floor) : 1;
  const waveNum = (typeof state !== 'undefined' && state.wave) ? Number(state.wave) : 1;
  const info = getStageInfo(sNum);

  if (floorEl) {
    floorEl.textContent = `S${sNum} ${info.name} ${fNum}-${waveNum} ▾`;
  }

  const officialStageImg = (typeof officialAssets === 'object' && officialAssets)
    ? officialAssets[`stage:${sNum}`]
    : null;

  if (officialStageImg) {
    layer.innerHTML = `<img src="${officialStageImg}" class="stage-custom-img" alt="S${sNum}"><div class="stage-vignette"></div>`;
  } else {
    bgEl.style.background = info.bg;
    layer.innerHTML = '';
  }
}

window.updateBattleStageBackground = renderStageBackground;

function openFloorSelectModal(ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  const modal = document.getElementById('floor-modal');
  const listEl = document.getElementById('floor-select-list');
  if (!modal || !listEl) return;

  const curStage = Number(state?.stage || 1);
  const curFloor = Number(state?.floor || 1);
  const reachedStage = Math.max(curStage, Number(state?.maxStage || 1));

  let html = '';

  const isAdmin = typeof isAdminUser === 'function' && isAdminUser();
  if (isAdmin) {
    html += `
      <div style="background:#fff8e1;border:1.5px solid #ffb74d;border-radius:10px;padding:8px;margin-bottom:12px;">
        <div style="font-size:11px;font-weight:bold;color:#e65100;margin-bottom:6px;">👑 【管理者用】全ステージ・全階層（1〜10ステージ / 1〜20階層）への自由移動</div>
    `;
    for (let s = 1; s <= 10; s++) {
      const info = getStageInfo(s);
      html += `<div style="font-size:10px;font-weight:bold;color:#b45309;margin:4px 0 2px;">S${s} ${info.name}</div>`;
      html += `<div style="display:grid;grid-template-columns:repeat(10,1fr);gap:2px;margin-bottom:4px;">`;
      for (let f = 1; f <= 20; f++) {
        html += `<button onclick="jumpToStageFloor(${s},${f})" style="padding:4px 0;border-radius:4px;border:1px solid #f59e0b;background:#fffbeb;color:#b45309;font-size:9px;font-weight:bold;cursor:pointer;">${f}</button>`;
      }
      html += `</div>`;
    }
    html += `</div>`;
  }

  html += `<div style="font-size:11px;font-weight:bold;color:#546e7a;margin-bottom:6px;">📍 到達済みステージ・階層（一般ユーザー用ビュー）</div>`;
  for (let s = 1; s <= reachedStage; s++) {
    const info = getStageInfo(s);
    const savedMaxF = (state?.maxFloorByStage && state.maxFloorByStage[s]) ? Number(state.maxFloorByStage[s]) : 1;
    let maxF = savedMaxF;
    if (s < reachedStage) {
      maxF = Math.max(maxF, 20);
    } else {
      maxF = Math.max(maxF, curFloor);
    }

    html += `<div style="font-size:11.5px;font-weight:bold;color:#0277bd;margin:6px 0 3px;">S${s} ${info.name}</div>`;
    html += `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-bottom:6px;">`;
    for (let f = 1; f <= maxF; f++) {
      const isCur = (curStage === s && curFloor === f);
      html += `<button onclick="jumpToStageFloor(${s},${f})" style="padding:6px 2px;border-radius:8px;border:1.5px solid ${isCur ? '#ff7043' : '#cfd8dc'};background:${isCur ? '#fff3e0' : '#ffffff'};color:${isCur ? '#e65100' : '#37474f'};font-size:11px;font-weight:bold;cursor:pointer;">${f}F</button>`;
    }
    html += `</div>`;
  }

  listEl.innerHTML = html;
  modal.style.display = 'flex';
}


window.openFloorSelectModal = openFloorSelectModal;

function closeFloorSelectModal() {
  const modal = document.getElementById('floor-modal');
  if (modal) modal.style.display = 'none';
}

function jumpToStageFloor(s, f) {
  if (typeof state !== 'undefined') {
    state.inBattle = false;
    autoActive = false;
    state.stage = s;
    state.floor = f;
    state.wave = 1;
    state.enemies = [];
  }
  if (typeof resetFloorSummary === 'function') resetFloorSummary();
  closeFloorSelectModal();
  renderStageBackground();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast(`S${s} ${getStageInfo(s).name} ${s}-${f}-1 へ移動しました`);
}

window.selectStageFloor = jumpToStageFloor;
window.jumpToStageFloor = jumpToStageFloor;

window.addEventListener('DOMContentLoaded', () => {
  window.updateBattleStageBackground = renderStageBackground;
  window.openFloorSelectModal = openFloorSelectModal;
  renderStageBackground();
  setTimeout(() => {
    window.updateBattleStageBackground = renderStageBackground;
    window.openFloorSelectModal = openFloorSelectModal;
    renderStageBackground();
    if (typeof updateIconPreview === 'function') updateIconPreview(false);
  }, 600);
  setTimeout(() => {
    renderStageBackground();
    if (typeof updateIconPreview === 'function') updateIconPreview(false);
  }, 1800);
});