// アトリエ管理（AI生成・拡大プレビュー・デフォルト戻し・分解・保護ロック）(atelier.js)
const ADMIN_USER_IDS = ['H-ORM8PM4M'];
function isAdminUser() {
  return ADMIN_USER_IDS.includes(String(userId || ''));
}

function escapeHtmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

let stampBuilderState = {
  species: '',
  skinIdx: -1,
  previewImg: ''
};

function switchAiSub(sub, btn) {
  document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  document.querySelectorAll('.ai-sub-pane').forEach(p => p.classList.remove('active'));
  const target = document.getElementById('ai-sub-' + sub);
  if (target) target.classList.add('active');
  refreshAiSpeciesSelects();
  renderSpeciesGallery();
  renderBgGallery();
  renderStampBuilderUI();
  renderStamps();
}

function refreshAiSpeciesSelects() {
  const allNames = (typeof ALL_MONSTER_SPECIES !== 'undefined')
    ? ALL_MONSTER_SPECIES.map(s => s.name)
    : Array.from(new Set((captured || []).map(m => m.name)));
  if (allNames.length === 0) allNames.push('スライム');

  const monSel = document.getElementById('ai-species-sel');
  if (monSel) {
    const prev = monSel.value;
    monSel.innerHTML = allNames.map(n => `<option value="${escapeHtmlAttr(n)}">${escapeHtmlAttr(n)}</option>`).join('');
    if (allNames.includes(prev)) monSel.value = prev;
  }
}

function updateCharCount(kind) {
  const inp = document.getElementById(`ai-${kind}-prompt`);
  const cnt = document.getElementById(`${kind}-count`);
  if (inp && cnt) cnt.textContent = inp.value.length;
}

function updateStampTextCount() {
  const inp = document.getElementById('stamp-text');
  const cnt = document.getElementById('stamp-text-count');
  if (inp && cnt) cnt.textContent = inp.value.length;
}

function toggleExtend(kind) {
  const chk = document.getElementById(`${kind}-ext`);
  const inp = document.getElementById(`ai-${kind}-prompt`);
  const maxEl = document.getElementById(`${kind}-max`);
  const costEl = document.getElementById(`${kind}-cost`);
  const isExt = chk ? chk.checked : false;
  if (inp) {
    inp.maxLength = isExt ? 500 : 200;
    if (!isExt && inp.value.length > 200) inp.value = inp.value.slice(0, 200);
  }
  if (maxEl) maxEl.textContent = isExt ? '500' : '200';
  if (costEl) costEl.textContent = isExt ? '250' : '200';
  updateCharCount(kind);
}

function getAssetLockKey(kind, idPart, idx) {
  return `${kind}:${idPart}:${idx}`;
}

function isAssetLocked(kind, idPart, idx) {
  try {
    const raw = localStorage.getItem('ff_asset_locks');
    const map = raw ? JSON.parse(raw) : {};
    return Boolean(map[getAssetLockKey(kind, idPart, idx)]);
  } catch (e) {
    return false;
  }
}

function toggleAssetLock(kind, idPart, idx) {
  try {
    const raw = localStorage.getItem('ff_asset_locks');
    const map = raw ? JSON.parse(raw) : {};
    const k = getAssetLockKey(kind, idPart, idx);
    if (map[k]) {
      delete map[k];
      showToast('ロックを解除しました 🔓');
    } else {
      map[k] = true;
      showToast('保護ロックをかけました 🔒');
    }
    localStorage.setItem('ff_asset_locks', JSON.stringify(map));
  } catch (e) {}

  if (kind === 'skin') renderSpeciesGallery();
  else if (kind === 'bg') renderBgGallery();
  else if (kind === 'stamp') renderStamps();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}
function shiftAssetLocksAfterRemove(kind, idPart, removedIdx) {
  try {
    const raw = localStorage.getItem('ff_asset_locks');
    const map = raw ? JSON.parse(raw) : {};
    const prefix = `${kind}:${idPart}:`;
    const nextMap = {};
    Object.keys(map).forEach(k => {
      if (!k.startsWith(prefix)) {
        nextMap[k] = map[k];
        return;
      }
      const n = Number(k.slice(prefix.length));
      if (n < removedIdx) nextMap[k] = map[k];
      else if (n > removedIdx) nextMap[`${prefix}${n - 1}`] = map[k];
    });
    localStorage.setItem('ff_asset_locks', JSON.stringify(nextMap));
  } catch (e) {}
}

function isOfficialDefaultAsset(kind, idPart, imgUrl) {
  if (!imgUrl || typeof officialAssets !== 'object' || !officialAssets) return false;
  if (kind === 'skin') {
    return Boolean(officialAssets[`mon:${idPart}`] && officialAssets[`mon:${idPart}`] === imgUrl);
  }
  return Object.values(officialAssets).includes(imgUrl);
}

function openAssetPreviewModal(kind, idPart, idx, mode = 'view') {
  const modal = document.getElementById('asset-preview-modal');
  const imgBox = document.getElementById('asset-preview-big-img');
  const actBox = document.getElementById('asset-preview-actions');
  if (!modal || !imgBox || !actBox) return;

  const cardContainer = imgBox.parentElement;
  if (cardContainer) {
    cardContainer.style.maxWidth = '340px';
    cardContainer.style.width = '';
  }
  imgBox.style.width = '260px';
  imgBox.style.height = '260px';

  let imgUrl = '';
  let isEquipped = false;
  if (kind === 'skin') {
    const spData = speciesSkins[idPart];
    if (idx < 0) {
      imgUrl = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(idPart) : '';
      isEquipped = !spData || Number(spData.activeIdx ?? -1) < 0;
    } else {
      const item = spData && spData.list ? spData.list[idx] : '';
      imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
      isEquipped = spData && spData.activeIdx === idx;
    }
  } else if (kind === 'bg') {
    const item = aiBackgrounds[idx];
    imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
  } else if (kind === 'stamp') {
    const item = aiStamps[idx];
    imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
  }
  if (!imgUrl) return;

  const isDefault = (kind === 'skin' && idx < 0) || isOfficialDefaultAsset(kind, idPart, imgUrl);
  const locked = isAssetLocked(kind, idPart, idx);
  const isBg = kind === 'bg';
  const safeKind = escapeHtmlAttr(kind);
  const safeIdPart = escapeHtmlAttr(idPart);

  const existingFloatBtn = document.getElementById('floating-dismantle-btn');
  if (existingFloatBtn) existingFloatBtn.remove();

  if (!locked && !isDefault && mode === 'view') {
    const floatBtn = document.createElement('button');
    floatBtn.id = 'floating-dismantle-btn';
    floatBtn.onclick = (e) => {
      e.stopPropagation();
      openAssetPreviewModal(kind, idPart, idx, 'dismantle');
    };
    floatBtn.innerHTML = `<span style="font-size:13px;">✦</span><span>分解する</span>`;
    floatBtn.style.cssText = [
      'position:fixed',
      'top:44px',
      'left:14px',
      'z-index:1160',
      'display:inline-flex',
      'align-items:center',
      'gap:5px',
      'padding:7px 14px',
      'border-radius:20px',
      'border:1px solid rgba(255,255,255,0.45)',
      'background:rgba(24,32,44,0.82)',
      'backdrop-filter:blur(6px)',
      'color:#ffffff',
      'font-size:12px',
      'font-weight:bold',
      'letter-spacing:0.04em',
      'box-shadow:0 4px 12px rgba(0,0,0,0.35)',
      'cursor:pointer'
    ].join(';');
    modal.appendChild(floatBtn);
  }
  imgBox.innerHTML = `<img src="${escapeHtmlAttr(imgUrl)}" style="width:100%;height:100%;object-fit:${isBg ? 'cover' : 'contain'};border-radius:${isBg ? '16px' : '0'};pointer-events:none;">`;

  if (mode === 'dismantle' && !isDefault && !locked) {
    const label = kind === 'skin' ? 'スキン' : (kind === 'bg' ? '背景' : 'スタンプ');
    actBox.innerHTML = `
      <div onclick="event.stopPropagation()" style="background:#ffffff;border-radius:16px;padding:16px;text-align:center;box-shadow:0 8px 20px rgba(0,0,0,0.25);">
        <div style="font-size:14px;font-weight:bold;color:#1e293b;line-height:1.5;margin-bottom:4px;">この${label}を分解して 50 GEM に還元しますか？</div>
        <div style="font-size:11px;color:#64748b;margin-bottom:12px;">※分解した${label}は元に戻せません</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button onclick="event.stopPropagation();openAssetPreviewModal('${safeKind}','${safeIdPart}',${idx},'view')" style="padding:10px;border-radius:10px;border:1.5px solid #cbd5e1;background:#ffffff;font-size:13px;font-weight:bold;color:#334155;cursor:pointer;">キャンセル</button>
          <button onclick="event.stopPropagation();executeDismantleAsset('${safeKind}','${safeIdPart}',${idx})" style="padding:10px;border-radius:10px;border:none;background:#ff7043;font-size:13px;font-weight:bold;color:#ffffff;cursor:pointer;">分解する (+50 GEM)</button>
        </div>
      </div>
    `;
  } else {
    let btns = '';
    if (kind === 'skin' && !isEquipped) {
      const targetIdx = isDefault ? -1 : idx;
      const btnLabel = isDefault ? '★ デフォルトの見た目に戻す' : '★ このスキンを適用する';
      btns += `<button onclick="event.stopPropagation();equipSpeciesSkinFromGallery('${safeIdPart}',${targetIdx});closeAssetPreviewModal();" style="background:#ffffff;border:none;border-radius:12px;padding:10px;font-size:13px;font-weight:bold;color:#ff7043;cursor:pointer;">${btnLabel}</button>`;
    }
    if (!isDefault) {
      btns += `<button onclick="event.stopPropagation();toggleAssetLock('${safeKind}','${safeIdPart}',${idx});openAssetPreviewModal('${safeKind}','${safeIdPart}',${idx},'view');" style="background:#ffffff;border:none;border-radius:12px;padding:10px;font-size:13px;font-weight:bold;color:#334155;cursor:pointer;">${locked ? '🔒 ロック解除する' : '🔓 保護ロックする'}</button>`;
      if (kind === 'skin' || kind === 'stamp') {
        btns += `<button onclick="event.stopPropagation();openTapEraseMode('${safeKind}','${safeIdPart}',${idx})" style="background:#fff3e0;border:1.5px solid #ff9800;border-radius:12px;padding:10px;font-size:13px;font-weight:bold;color:#e65100;cursor:pointer;">🧽 隙間をタップして透過</button>`;
        btns += `<button onclick="event.stopPropagation();executeFlattenAsset('${safeKind}','${safeIdPart}',${idx})" style="background:#e0f2fe;border:1.5px solid #38bdf8;border-radius:12px;padding:10px;font-size:13px;font-weight:bold;color:#0369a1;cursor:pointer;">🩹 内部の誤透過を修復</button>`;
      }
      if (kind === 'skin' && isAdminUser()) {
        btns += `<button onclick="event.stopPropagation();promoteSkinToOfficialDefault('${safeIdPart}',${idx});closeAssetPreviewModal();" style="background:#0288d1;border:none;border-radius:12px;padding:10px;font-size:13px;font-weight:bold;color:#ffffff;cursor:pointer;">【管理者】公式デフォルトに設定</button>`;
      }
    }
    actBox.innerHTML = btns;
  }

  modal.style.display = 'flex';
}

function closeAssetPreviewModal() {
  tapEraseState = null;
  const existingFloatBtn = document.getElementById('floating-dismantle-btn');
  if (existingFloatBtn) existingFloatBtn.remove();

  const modal = document.getElementById('asset-preview-modal');
  const imgBox = document.getElementById('asset-preview-big-img');
  if (imgBox) {
    const cardContainer = imgBox.parentElement;
    if (cardContainer) {
      cardContainer.style.maxWidth = '340px';
      cardContainer.style.width = '';
    }
    imgBox.style.width = '260px';
    imgBox.style.height = '260px';
  }
  if (modal) modal.style.display = 'none';
}
let tapEraseState = null;

function openTapEraseMode(kind, idPart, idx) {
  if (isAssetLocked(kind, idPart, idx)) return alert('ロック中のため編集できません');
  let imgUrl = '';
  if (kind === 'skin') {
    const spData = speciesSkins[idPart];
    if (spData && spData.list && spData.list[idx]) {
      const item = spData.list[idx];
      imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
    }
  } else if (kind === 'stamp') {
    const item = aiStamps[idx];
    imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
  }
  if (!imgUrl) return;

  const modal = document.getElementById('asset-preview-modal');
  const imgBox = document.getElementById('asset-preview-big-img');
  const actBox = document.getElementById('asset-preview-actions');
  const existingFloatBtn = document.getElementById('floating-dismantle-btn');
  if (existingFloatBtn) existingFloatBtn.remove();
  if (!modal || !imgBox || !actBox) return;

  const cardContainer = imgBox.parentElement;
  if (cardContainer) {
    cardContainer.style.maxWidth = 'min(94vw, 520px)';
    cardContainer.style.width = '94vw';
  }
  imgBox.style.width = '100%';
  imgBox.style.height = 'min(64dvh, 460px)';

  tapEraseState = {
    kind,
    idPart,
    idx,
    origImgUrl: imgUrl,
    zoom: 1,
    undoStack: []
  };

  const zooms = [1, 1.5, 2, 3];
  const zoomBtnsHtml = zooms.map(z => {
    const zId = 'tap-zoom-btn-' + String(z).replace('.', '_');
    const bg = z === 1 ? '#ff9800' : '#334155';
    return '<button type="button" id="' + zId + '" onclick="event.stopPropagation();setTapEraseZoom(' + z + ')" style="padding:3px 7px;border-radius:6px;border:1px solid #475569;background:' + bg + ';color:#fff;font-size:10px;font-weight:bold;cursor:pointer;">' + z + 'x</button>';
  }).join('');

  imgBox.innerHTML =
    '<div onclick="event.stopPropagation()" style="width:100%;height:100%;display:flex;flex-direction:column;position:relative;background:#1e293b;border-radius:16px;overflow:hidden;">' +
      '<div style="background:rgba(15,23,42,0.85);backdrop-filter:blur(4px);padding:6px 10px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.1);z-index:2;">' +
        '<span style="font-size:11px;color:#f1f5f9;font-weight:bold;">残った隙間をタップ</span>' +
        '<div style="display:flex;align-items:center;gap:4px;">' +
          '<span style="font-size:10px;color:#94a3b8;margin-right:2px;">倍率:</span>' +
          zoomBtnsHtml +
        '</div>' +
      '</div>' +
      '<div id="tap-erase-viewport" onclick="event.stopPropagation()" style="flex:1;overflow:auto;display:flex;position:relative;background-image:linear-gradient(45deg,#2e3846 25%,transparent 25%),linear-gradient(-45deg,#2e3846 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#2e3846 75%),linear-gradient(-45deg,transparent 75%,#2e3846 75%);background-size:16px 16px;background-position:0 0, 0 8px, 8px -8px, -8px 0px;touch-action:pan-x pan-y;-webkit-overflow-scrolling:touch;padding:16px;">' +
        '<canvas id="tap-erase-canvas" style="margin:auto;cursor:crosshair;box-shadow:0 4px 16px rgba(0,0,0,0.5);border-radius:4px;touch-action:pan-x pan-y;max-width:none;flex-shrink:0;"></canvas>' +
      '</div>' +
      '<div style="background:rgba(15,23,42,0.7);padding:4px 8px;text-align:center;font-size:10px;color:#94a3b8;z-index:2;">' +
        '※拡大してドラッグスクロールできます。タップした隙間のみを穴抜き透過します。' +
      '</div>' +
    '</div>';

  actBox.innerHTML =
    '<div onclick="event.stopPropagation()" style="display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:6px;width:100%;">' +
      '<button onclick="event.stopPropagation();undoTapErase()" id="tap-erase-undo-btn" disabled style="padding:10px 4px;border-radius:10px;border:1.5px solid #cbd5e1;background:#ffffff;font-size:12px;font-weight:bold;color:#64748b;cursor:not-allowed;">↩ 戻す</button>' +
      '<button onclick="event.stopPropagation();cancelTapErase()" style="padding:10px 4px;border-radius:10px;border:1.5px solid #cbd5e1;background:#ffffff;font-size:12px;font-weight:bold;color:#334155;cursor:pointer;">キャンセル</button>' +
      '<button onclick="event.stopPropagation();saveTapErase()" style="padding:10px 4px;border-radius:10px;border:none;background:#ff7043;font-size:12px;font-weight:bold;color:#ffffff;cursor:pointer;">✔ 保存する</button>' +
    '</div>';

  const canvas = document.getElementById('tap-erase-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.onload = () => {
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const maxViewportW = Math.min(Math.round(window.innerWidth * 0.82), 400);
    const aspect = canvas.height / canvas.width;
    if (aspect > 1.2) {
      tapEraseState.baseWidth = Math.min(maxViewportW, Math.round(380 / aspect));
    } else {
      tapEraseState.baseWidth = maxViewportW;
    }
    tapEraseState.baseHeight = Math.round(tapEraseState.baseWidth * aspect);
    updateTapEraseCanvasDisplay();
  };
  img.src = imgUrl;

  let downPos = null;
  canvas.onpointerdown = (e) => {
    e.stopPropagation();
    downPos = { x: e.clientX, y: e.clientY };
  };
  canvas.onpointerup = (e) => {
    e.stopPropagation();
    if (!downPos) return;
    const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (dist > 8) return;
    handleTapEraseAt(e.clientX, e.clientY);
  };
}

function setTapEraseZoom(z) {
  if (!tapEraseState) return;
  tapEraseState.zoom = z;
  const zooms = [1, 1.5, 2, 3];
  zooms.forEach(v => {
    const btn = document.getElementById('tap-zoom-btn-' + String(v).replace('.', '_'));
    if (btn) btn.style.background = v === z ? '#ff9800' : '#334155';
  });
  updateTapEraseCanvasDisplay();
}

function updateTapEraseCanvasDisplay() {
  if (!tapEraseState) return;
  const canvas = document.getElementById('tap-erase-canvas');
  if (!canvas || !tapEraseState.baseWidth) return;
  canvas.style.width = Math.round(tapEraseState.baseWidth * tapEraseState.zoom) + 'px';
  canvas.style.height = Math.round(tapEraseState.baseHeight * tapEraseState.zoom) + 'px';
}

function handleTapEraseAt(clientX, clientY) {
  if (!tapEraseState) return;
  const canvas = document.getElementById('tap-erase-canvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = Math.floor((clientX - rect.left) * scaleX);
  const y = Math.floor((clientY - rect.top) * scaleY);
  if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return;

  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const sIdx = (y * w + x) * 4;
  const sR = d[sIdx], sG = d[sIdx + 1], sB = d[sIdx + 2], sA = d[sIdx + 3];

  if (sA < 30) {
    showToast('すでに透明なエリアです');
    return;
  }

  tapEraseState.undoStack.push(ctx.getImageData(0, 0, w, h));
  if (tapEraseState.undoStack.length > 8) tapEraseState.undoStack.shift();
  updateTapEraseUndoBtn();

  const visited = new Uint8Array(w * h);
  const queue = [y * w + x];
  visited[y * w + x] = 1;
  const tol = 36;

  const colorMatch = (idx) => {
    const p = idx * 4;
    if (d[p + 3] < 30) return false;
    const r = d[p], g = d[p + 1], b = d[p + 2];
    const diff = Math.sqrt((r - sR) ** 2 + (g - sG) ** 2 + (b - sB) ** 2);
    return diff <= tol;
  };

  let count = 0;
  while (queue.length > 0) {
    const p = queue.pop();
    const px = p % w, py = Math.floor(p / w);
    d[p * 4 + 3] = 0;
    count++;

    if (px > 0) {
      const np = p - 1;
      if (!visited[np]) { visited[np] = 1; if (colorMatch(np)) queue.push(np); }
    }
    if (px < w - 1) {
      const np = p + 1;
      if (!visited[np]) { visited[np] = 1; if (colorMatch(np)) queue.push(np); }
    }
    if (py > 0) {
      const np = p - w;
      if (!visited[np]) { visited[np] = 1; if (colorMatch(np)) queue.push(np); }
    }
    if (py < h - 1) {
      const np = p + w;
      if (!visited[np]) { visited[np] = 1; if (colorMatch(np)) queue.push(np); }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  showToast('隙間を透過しました（' + count + 'px）');
}

function updateTapEraseUndoBtn() {
  const btn = document.getElementById('tap-erase-undo-btn');
  if (!btn || !tapEraseState) return;
  const hasUndo = tapEraseState.undoStack.length > 0;
  btn.disabled = !hasUndo;
  btn.style.color = hasUndo ? '#334155' : '#64748b';
  btn.style.cursor = hasUndo ? 'pointer' : 'not-allowed';
}

function undoTapErase() {
  if (!tapEraseState || tapEraseState.undoStack.length === 0) return;
  const canvas = document.getElementById('tap-erase-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const last = tapEraseState.undoStack.pop();
  ctx.putImageData(last, 0, 0);
  updateTapEraseUndoBtn();
  showToast('1手元に戻しました ↩');
}

function cancelTapErase() {
  if (!tapEraseState) return;
  const { kind, idPart, idx } = tapEraseState;
  tapEraseState = null;
  openAssetPreviewModal(kind, idPart, idx, 'view');
}

async function saveTapErase() {
  if (!tapEraseState) return;
  const { kind, idPart, idx, origImgUrl } = tapEraseState;
  const canvas = document.getElementById('tap-erase-canvas');
  if (!canvas) return;

  const dataUrl = canvas.toDataURL('image/png');
  const maxSide = kind === 'stamp' ? 384 : 800;
  const optimized = typeof optimizeImageAsset === 'function' ? await optimizeImageAsset(dataUrl, maxSide, 0.90) : dataUrl;

  if (kind === 'skin') {
    if (speciesSkins[idPart] && speciesSkins[idPart].list) {
      speciesSkins[idPart].list[idx] = optimized;
    }
    if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
    renderSpeciesGallery();
  } else if (kind === 'stamp') {
    if (typeof aiStamps[idx] === 'string') {
      aiStamps[idx] = optimized;
    } else if (aiStamps[idx]) {
      aiStamps[idx].img = optimized;
    }
    if (stampBuilderState.previewImg && stampBuilderState.previewImg === origImgUrl) {
      stampBuilderState.previewImg = optimized;
      renderStampBuilderUI();
    }
    renderStamps();
    if (typeof renderChatStampBar === 'function') renderChatStampBar();
  }

  tapEraseState = null;
  updateUI();
  triggerAutoSave(true);
  showToast('隙間透過を保存しました！✨');
  openAssetPreviewModal(kind, idPart, idx, 'view');
}

function executeDismantleAsset(kind, idPart, idx) {
  closeAssetPreviewModal();
  if (kind === 'skin') dismantleSkin(idPart, idx, true);
  else if (kind === 'bg') dismantleBg(idx, true);
  else if (kind === 'stamp') dismantleStamp(idx, true);
}

async function executeFlattenAsset(kind, idPart, idx) {
  if (isAssetLocked(kind, idPart, idx)) return alert('ロック中のため変更できません');
  if (!confirm('キャラクター内部の誤って透過された部分（白目や服など）を修復して不透明に戻しますか？')) return;

  let imgUrl = '';
  if (kind === 'skin') {
    const spData = speciesSkins[idPart];
    if (spData && spData.list && spData.list[idx]) {
      const item = spData.list[idx];
      imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
    }
  } else if (kind === 'stamp') {
    const item = aiStamps[idx];
    imgUrl = typeof item === 'string' ? item : (item ? item.img : '');
  }
  if (!imgUrl) return;

  const maxSide = kind === 'stamp' ? 384 : 800;
  const restored = await restoreInnerOpacity(imgUrl);
  const optimized = typeof optimizeImageAsset === 'function' ? await optimizeImageAsset(restored, maxSide, 0.88) : restored;

  if (kind === 'skin') {
    speciesSkins[idPart].list[idx] = optimized;
    if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
    renderSpeciesGallery();
  } else if (kind === 'stamp') {
    if (typeof aiStamps[idx] === 'string') {
      aiStamps[idx] = optimized;
    } else if (aiStamps[idx]) {
      aiStamps[idx].img = optimized;
    }
    if (stampBuilderState.previewImg && stampBuilderState.previewImg === imgUrl) {
      stampBuilderState.previewImg = optimized;
      renderStampBuilderUI();
    }
    renderStamps();
    if (typeof renderChatStampBar === 'function') renderChatStampBar();
  }

  closeAssetPreviewModal();
  updateUI();
  triggerAutoSave(true);
  showToast('透過された内部パーツを修復・不透明化しました！');
}

function buildSquareAssetCard(kind, idPart, idx, imgUrl, isEquipped) {
  const isDefault = (kind === 'skin' && idx < 0) || isOfficialDefaultAsset(kind, idPart, imgUrl);
  const locked = isAssetLocked(kind, idPart, idx);
  const borderStyle = isEquipped ? 'border:2px solid #ffb300;' : 'border:1.5px solid #cbd5e1;';
  const starBadge = isEquipped
    ? '<span style="position:absolute;top:3px;left:4px;font-size:11px;color:#ffb300;text-shadow:0 1px 2px rgba(0,0,0,0.4);">★</span>'
    : (isDefault
        ? '<span style="position:absolute;top:3px;left:4px;font-size:9px;background:#0288d1;color:#fff;padding:0 4px;border-radius:4px;font-weight:bold;">公式</span>'
        : (locked ? '<span style="position:absolute;top:3px;left:4px;font-size:10px;">🔒</span>' : ''));
  const fit = kind === 'bg' ? 'cover' : 'contain';

  return (
    '<div onclick="openAssetPreviewModal(\'' + escapeHtmlAttr(kind) + '\',\'' + escapeHtmlAttr(idPart) + '\',' + idx + ',\'view\')" style="aspect-ratio:1/1;' + borderStyle + 'border-radius:10px;background:#ffffff;position:relative;display:flex;align-items:center;justify-content:center;cursor:pointer;overflow:hidden;padding:3px;">' +
      starBadge +
      '<img src="' + escapeHtmlAttr(imgUrl) + '" style="width:100%;height:100%;object-fit:' + fit + ';border-radius:6px;">' +
    '</div>'
  );
}

function renderAdminUploadPanel() {
  const box = document.getElementById('admin-official-upload-box');
  if (box) {
    box.style.display = isAdminUser() ? 'block' : 'none';
  }
}

function renderSpeciesGallery() {
  refreshAiSpeciesSelects();
  renderAdminUploadPanel();
  const gal = document.getElementById('species-skin-gallery');
  const sel = document.getElementById('ai-species-sel');
  if (!gal || !sel) return;
  const spName = sel.value || 'スライム';
  const spData = (speciesSkins && speciesSkins[spName]) ? speciesSkins[spName] : { list: [], activeIdx: -1 };
  const list = Array.isArray(spData.list) ? spData.list : [];

  gal.style.gridTemplateColumns = 'repeat(4, 1fr)';

  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(spName) : '';
  const isDefActive = Number(spData.activeIdx ?? -1) < 0;
  let html = '';
  if (String(defVis).startsWith('data:image')) {
    html += buildSquareAssetCard('skin', spName, -1, defVis, isDefActive);
  }

  html += list.map((item, idx) => {
    const imgData = typeof item === 'string' ? item : (item ? item.img : '');
    if (!imgData || String(defVis) === String(imgData)) return '';
    return buildSquareAssetCard('skin', spName, idx, imgData, spData.activeIdx === idx);
  }).join('');

  gal.innerHTML = html || '<div style="grid-column:1/-1;font-size:11px;color:#78909c;text-align:center;padding:8px;">「' + escapeHtmlAttr(spName) + '」のスキンはまだありません</div>';
}

function dismantleSkin(spName, idx, skipConfirm = false) {
  if (idx < 0) return;
  const spData = speciesSkins[spName];
  if (!spData || !Array.isArray(spData.list) || !spData.list[idx]) return;
  const targetItem = spData.list[idx];
  const imgUrl = typeof targetItem === 'string' ? targetItem : (targetItem ? targetItem.img : '');
  const promptStr = (targetItem && typeof targetItem === 'object' && targetItem.prompt) ? String(targetItem.prompt) : '';

  if (isOfficialDefaultAsset('skin', spName, imgUrl)) return;
  if (isAssetLocked('skin', spName, idx)) return alert('ロック中のため分解できません');
  if (!skipConfirm && !confirm(`この「${spName}」のスキンを分解して 50 GEM に還元しますか？`)) return;

  if (targetItem && typeof targetItem === 'object') {
    targetItem.img = '';
    targetItem.prompt = '';
  }
  spData.list[idx] = null;
  spData.list.splice(idx, 1);

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(imgUrl, promptStr);
  }

  if (spData.activeIdx === idx) spData.activeIdx = -1;
  else if (spData.activeIdx > idx) spData.activeIdx -= 1;

  (captured || []).forEach(m => {
    if (m && m.name === spName && typeof m.customSkinIdx === 'number') {
      if (m.customSkinIdx === idx) m.customSkinIdx = null;
      else if (m.customSkinIdx > idx) m.customSkinIdx -= 1;
    }
  });

  if (stampBuilderState.species === spName) {
    if (stampBuilderState.skinIdx === idx) {
      stampBuilderState.skinIdx = -1;
      renderStampBuilderUI();
    } else if (stampBuilderState.skinIdx > idx) {
      stampBuilderState.skinIdx -= 1;
    }
  }

  shiftAssetLocksAfterRemove('skin', spName, idx);
  gem += 50;
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  renderSpeciesGallery();
  updateUI();
  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else triggerAutoSave(true);
  showToast('スキンを分解して +50 GEM 獲得しました！');
}

function renderBgGallery() {
  const gal = document.getElementById('bg-gallery');
  if (!gal) return;
  const list = Array.isArray(aiBackgrounds) ? aiBackgrounds : [];
  gal.style.gridTemplateColumns = 'repeat(4, 1fr)';
  if (list.length === 0) {
    gal.innerHTML = `<div style="grid-column:1/-1;font-size:11px;color:#78909c;text-align:center;padding:8px;">生成したアイコン背景はまだありません</div>`;
    return;
  }
  gal.innerHTML = list.map((bgItem, idx) => {
    const imgUrl = typeof bgItem === 'string' ? bgItem : (bgItem.img || '');
    return buildSquareAssetCard('bg', 'all', idx, imgUrl, false);
  }).join('');
}

function dismantleBg(idx, skipConfirm = false) {
  if (!Array.isArray(aiBackgrounds) || !aiBackgrounds[idx]) return;
  const targetItem = aiBackgrounds[idx];
  const imgUrl = typeof targetItem === 'string' ? targetItem : (targetItem.img || '');
  const promptStr = (targetItem && typeof targetItem === 'object' && targetItem.prompt) ? String(targetItem.prompt) : '';

  if (isOfficialDefaultAsset('bg', 'all', imgUrl)) return;
  if (isAssetLocked('bg', 'all', idx)) return alert('ロック中のため分解できません');
  if (!skipConfirm && !confirm('この背景を分解して 50 GEM に還元しますか？')) return;

  if (targetItem && typeof targetItem === 'object') {
    targetItem.img = '';
    targetItem.prompt = '';
  }
  aiBackgrounds[idx] = null;
  aiBackgrounds.splice(idx, 1);

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(imgUrl, promptStr);
  }

  if (typeof iconConfig === 'object' && iconConfig !== null) {
    if (Number(iconConfig.bgIdx) === idx) iconConfig.bgIdx = -1;
    else if (Number(iconConfig.bgIdx) > idx) iconConfig.bgIdx = Number(iconConfig.bgIdx) - 1;
  }

  shiftAssetLocksAfterRemove('bg', 'all', idx);
  gem += 50;
  renderBgGallery();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  updateUI();
  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else triggerAutoSave(true);
  showToast('背景を分解して +50 GEM 獲得しました！');
}


function renderStamps() {
  const gal = document.getElementById('stamp-gallery');
  if (!gal) return;
  const list = Array.isArray(aiStamps) ? aiStamps : [];
  gal.style.gridTemplateColumns = 'repeat(4, 1fr)';
  if (list.length === 0) { gal.innerHTML = ''; return; }
  gal.innerHTML = list.map((st, idx) => {
    const imgUrl = typeof st === 'string' ? st : (st.img || '');
    return buildSquareAssetCard('stamp', 'all', idx, imgUrl, false);
  }).join('');
}

function dismantleStamp(idx, skipConfirm = false) {
  if (!Array.isArray(aiStamps) || !aiStamps[idx]) return;
  if (isAssetLocked('stamp', 'all', idx)) return alert('ロック中のため分解できません');
  if (!skipConfirm && !confirm('このスタンプを分解して 50 GEM に還元しますか？')) return;

  const targetItem = aiStamps[idx];
  const imgUrl = typeof targetItem === 'string' ? targetItem : (targetItem.img || '');
  const promptStr = (targetItem && typeof targetItem === 'object' && targetItem.prompt) ? String(targetItem.prompt) : '';

  if (targetItem && typeof targetItem === 'object') {
    targetItem.img = '';
    targetItem.prompt = '';
  }
  aiStamps[idx] = null;
  aiStamps.splice(idx, 1);

  if (stampBuilderState.previewImg && stampBuilderState.previewImg === imgUrl) {
    stampBuilderState.previewImg = '';
    renderStampBuilderUI();
  }

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(imgUrl, promptStr);
  }

  shiftAssetLocksAfterRemove('stamp', 'all', idx);
  gem += 50;
  renderStamps();
  if (typeof renderChatStampBar === 'function') renderChatStampBar();
  updateUI();
  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else triggerAutoSave(true);
  showToast('スタンプを分解して +50 GEM 獲得しました！');
}

async function promoteSkinToOfficialDefault(spName, idx) {
  if (!isAdminUser()) return;
  const spData = speciesSkins[spName];
  if (!spData || !Array.isArray(spData.list) || !spData.list[idx]) return;
  if (!confirm(`【管理者機能】\n「${spName}」のこのスキンを全プレイヤー共通の「公式デフォルト画像」に設定しますか？\n※現在の公式デフォルト絵もスキン一覧に保持されます`)) return;
  try {
    const item = spData.list[idx];
    const targetImg = typeof item === 'string' ? item : item.img;
    const prevDef = (typeof officialAssets === 'object' && officialAssets) ? officialAssets[`mon:${spName}`] : null;
    await saveOfficialAsset(`mon:${spName}`, targetImg);
    if (prevDef && prevDef !== targetImg && !spData.list.includes(prevDef)) {
      spData.list.unshift(prevDef);
    }
    spData.activeIdx = -1;
    if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
    renderSpeciesGallery();
    updateUI();
    triggerAutoSave(true);
    showToast(`【管理者】「${spName}」の公式デフォルトを更新しました！`);
  } catch (e) {
    alert('公式デフォルト更新エラー: ' + e.message);
  }
}

function equipSpeciesSkinFromGallery(spName, idx) {
  if (!speciesSkins[spName]) speciesSkins[spName] = { list: [], activeIdx: -1 };
  speciesSkins[spName].activeIdx = idx;
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  renderSpeciesGallery();
  updateUI();
  triggerAutoSave(true);
  showToast(idx < 0 ? `${spName}をデフォルトの見た目にしました！` : `${spName}のスキンを適用しました！`);
}
function getStampSelectedSourceVisual() {
  const sp = stampBuilderState.species;
  if (!sp) return '';
  const spData = (speciesSkins && speciesSkins[sp]) ? speciesSkins[sp] : null;
  if (stampBuilderState.skinIdx >= 0 && spData && Array.isArray(spData.list) && spData.list[stampBuilderState.skinIdx]) {
    const item = spData.list[stampBuilderState.skinIdx];
    return typeof item === 'string' ? item : item.img;
  }
  return typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp) : '/images/mon_slime.png';
}

function renderStampBuilderUI() {
  const emptyArea = document.getElementById('stamp-select-empty');
  const activeArea = document.getElementById('stamp-select-active');
  const srcBox = document.getElementById('stamp-source-preview');
  const resBox = document.getElementById('stamp-result-preview');
  if (!emptyArea || !activeArea) return;

  if (!stampBuilderState.species) {
    emptyArea.style.display = 'flex';
    activeArea.style.display = 'none';
    return;
  }

  emptyArea.style.display = 'none';
  activeArea.style.display = 'block';
  const srcVisual = getStampSelectedSourceVisual();
  if (srcBox) srcBox.innerHTML = renderSprite(srcVisual, 92, '18px');
  if (resBox) {
    resBox.innerHTML = stampBuilderState.previewImg
      ? `<img src="${escapeHtmlAttr(stampBuilderState.previewImg)}" style="width:100%;height:100%;object-fit:contain;">`
      : '';
  }
}

function openStampMonsterModal() {
  const modal = document.getElementById('stamp-picker-modal');
  const titleEl = document.getElementById('stamp-modal-title');
  const bodyEl = document.getElementById('stamp-modal-body');
  if (!modal || !titleEl || !bodyEl) return;

  titleEl.textContent = 'スタンプにしたいモンスターを選択';
  const list = (typeof ALL_MONSTER_SPECIES !== 'undefined') ? ALL_MONSTER_SPECIES : [{ name: 'スライム', elem: 'water' }];

  bodyEl.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;max-height:340px;overflow-y:auto;padding:2px;">
      ${list.map(sp => {
        const vis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp.name) : `EMBLEM:${sp.elem}:${sp.name.slice(0, 1)}`;
        return `
          <div onclick="openStampSkinStep('${escapeHtmlAttr(sp.name)}')" style="aspect-ratio:1/1;border:1.5px solid #cbd5e1;border-radius:10px;background:#ffffff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:3px;">
            ${renderSprite(vis, 46, '10px')}
          </div>
        `;
      }).join('')}
    </div>
  `;
  modal.style.display = 'flex';
}

function openStampSkinStep(spName) {
  const titleEl = document.getElementById('stamp-modal-title');
  const bodyEl = document.getElementById('stamp-modal-body');
  if (!titleEl || !bodyEl) return;

  titleEl.textContent = `${spName}のスタンプの元にする絵`;
  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(spName) : `EMBLEM:none:${spName.slice(0, 1)}`;
  const spData = (speciesSkins && speciesSkins[spName]) ? speciesSkins[spName] : { list: [] };
  const skins = Array.isArray(spData.list) ? spData.list : [];
  const safeSpName = escapeHtmlAttr(spName);

  let cardsHtml = `
    <div onclick="confirmStampSource('${safeSpName}', -1)" style="width:74px;height:74px;border:2px solid #ff7043;border-radius:12px;background:#ffffff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:4px;">
      ${renderSprite(defVis, 62, '14px')}
    </div>
  `;
  cardsHtml += skins.map((item, idx) => {
    const imgData = typeof item === 'string' ? item : item.img;
    return `
      <div onclick="confirmStampSource('${safeSpName}', ${idx})" style="width:74px;height:74px;border:1.5px solid #cbd5e1;border-radius:12px;background:#ffffff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:4px;position:relative;">
        <span style="position:absolute;top:3px;left:4px;font-size:10px;color:#ffb300;">★</span>
        <img src="${escapeHtmlAttr(imgData)}" style="width:62px;height:62px;object-fit:contain;">
      </div>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;min-height:140px;align-content:flex-start;">
      ${cardsHtml}
    </div>
  `;
}

function confirmStampSource(spName, skinIdx) {
  stampBuilderState.species = spName;
  stampBuilderState.skinIdx = skinIdx;
  stampBuilderState.previewImg = '';
  closeStampMonsterModal();
  renderStampBuilderUI();
}

function closeStampMonsterModal() {
  const modal = document.getElementById('stamp-picker-modal');
  if (modal) modal.style.display = 'none';
}
function optimizeImageAsset(dataUrl, maxSide, quality = 0.88) {
  return new Promise(resolve => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) return resolve(dataUrl);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.width || maxSide;
        let h = img.height || maxSide;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl && webpUrl.startsWith('data:image/webp')) {
          resolve(webpUrl);
        } else {
          resolve(canvas.toDataURL('image/png'));
        }
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function flattenImageOnWhite(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function restoreInnerOpacity(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 800;
        let w = img.width || maxSide;
        let h = img.height || maxSide;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        const len = w * h;

        const isOuterBg = new Uint8Array(len);
        const queue = [];

        for (let x = 0; x < w; x++) {
          queue.push(x, (h - 1) * w + x);
        }
        for (let y = 0; y < h; y++) {
          queue.push(y * w, y * w + (w - 1));
        }

        while (queue.length > 0) {
          const p = queue.pop();
          if (isOuterBg[p]) continue;
          const a = d[p * 4 + 3];
          if (a >= 220) continue;

          isOuterBg[p] = 1;
          const x = p % w, y = Math.floor(p / w);
          if (x > 0) queue.push(p - 1);
          if (x < w - 1) queue.push(p + 1);
          if (y > 0) queue.push(p - w);
          if (y < h - 1) queue.push(p + w);
        }

        for (let i = 0; i < len; i++) {
          if (!isOuterBg[i]) {
            if (d[i * 4 + 3] < 255) {
              d[i * 4 + 3] = 255;
              if (d[i * 4] === 0 && d[i * 4 + 1] === 0 && d[i * 4 + 2] === 0) {
                d[i * 4] = 255;
                d[i * 4 + 1] = 255;
                d[i * 4 + 2] = 255;
              }
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function removeWhiteBackground(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 800;
        let w = img.width || maxSide;
        let h = img.height || maxSide;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        const len = w * h;

        let existingTransCount = 0;
        const step = Math.max(1, Math.floor(len / 500));
        for (let i = 0; i < len; i += step) {
          if (d[i * 4 + 3] < 30) existingTransCount++;
        }
        if (existingTransCount > (len / step) * 0.04) {
          return resolve(canvas.toDataURL('image/png'));
        }

        const sampleCorners = [0, w - 1, (h - 1) * w, (h - 1) * w + w - 1];
        let bgR = 0, bgG = 0, bgB = 0;
        sampleCorners.forEach(idx => {
          bgR += d[idx * 4]; bgG += d[idx * 4 + 1]; bgB += d[idx * 4 + 2];
        });
        bgR = Math.round(bgR / 4);
        bgG = Math.round(bgG / 4);
        bgB = Math.round(bgB / 4);
        const bgLum = (bgR * 299 + bgG * 587 + bgB * 114) / 1000;

        const isBarrier = new Uint8Array(len);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const p = idx * 4;
            const lum = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000;
            if (lum < 205) {
              isBarrier[idx] = 1;
              continue;
            }
            if (x < w - 1) {
              const rLum = (d[p + 4] * 299 + d[p + 5] * 587 + d[p + 6] * 114) / 1000;
              if (Math.abs(lum - rLum) >= 16) { isBarrier[idx] = 1; isBarrier[idx + 1] = 1; }
            }
            if (y < h - 1) {
              const bP = (idx + w) * 4;
              const bLum = (d[bP] * 299 + d[bP + 1] * 587 + d[bP + 2] * 114) / 1000;
              if (Math.abs(lum - bLum) >= 16) { isBarrier[idx] = 1; isBarrier[idx + w] = 1; }
            }
          }
        }

        const isPureBg = (idx) => {
          if (isBarrier[idx]) return false;
          const p = idx * 4;
          const r = d[p], g = d[p + 1], b = d[p + 2];
          const lum = (r * 299 + g * 587 + b * 114) / 1000;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          if (chroma <= 12 && lum >= 238) return true;
          if (bgLum >= 220 && chroma <= 16) {
            const colorDist = Math.hypot(r - bgR, g - bgG, b - bgB);
            return colorDist <= 22;
          }
          return false;
        };

        const isBg = new Uint8Array(len);
        const queue = [];

        for (let x = 0; x < w; x++) {
          if (isPureBg(x)) queue.push(x);
          const bIdx = (h - 1) * w + x;
          if (isPureBg(bIdx)) queue.push(bIdx);
        }
        for (let y = 0; y < h; y++) {
          const lIdx = y * w;
          if (isPureBg(lIdx)) queue.push(lIdx);
          const rIdx = y * w + (w - 1);
          if (isPureBg(rIdx)) queue.push(rIdx);
        }

        while (queue.length > 0) {
          const p = queue.pop();
          if (isBg[p]) continue;
          isBg[p] = 1;

          const x = p % w, y = Math.floor(p / w);
          const neighbors = [];
          if (x > 0) neighbors.push(p - 1);
          if (x < w - 1) neighbors.push(p + 1);
          if (y > 0) neighbors.push(p - w);
          if (y < h - 1) neighbors.push(p + w);

          for (let i = 0; i < neighbors.length; i++) {
            const np = neighbors[i];
            if (!isBg[np] && isPureBg(np)) {
              queue.push(np);
            }
          }
        }

        for (let i = 0; i < len; i++) {
          if (isBg[i]) {
            d[i * 4 + 3] = 0;
            continue;
          }
          const x = i % w, y = Math.floor(i / w);
          const touchesBg =
            (x > 0 && isBg[i - 1]) ||
            (x < w - 1 && isBg[i + 1]) ||
            (y > 0 && isBg[i - w]) ||
            (y < h - 1 && isBg[i + w]);

          if (touchesBg) {
            const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            const lum = (r + g + b) / 3;
            if (chroma <= 16 && lum >= 225) {
              const t = Math.min(1, Math.max(0, (252 - lum) / 45));
              d[i * 4 + 3] = Math.max(80, Math.round(t * 255));
            } else {
              d[i * 4 + 3] = 255;
            }
          } else {
            d[i * 4 + 3] = 255;
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function composeStampWithCaption(cleanImgUrl, captionText) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 8, 4, size - 16, size - 28);

      const text = String(captionText || '').trim();
      if (text) {
        ctx.font = '900 32px "Zen Maru Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(text, size / 2, size - 8, size - 20);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#3e2723';
        ctx.strokeText(text, size / 2, size - 8, size - 20);
        ctx.fillStyle = '#ff7043';
        ctx.fillText(text, size / 2, size - 8, size - 20);
      }
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(cleanImgUrl);
    img.src = cleanImgUrl;
  });
}
async function saveOfficialAsset(assetKey, imageData) {
  const reqUserId = typeof userId !== 'undefined' ? String(userId || '') : '';
  const res = await fetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset_key: assetKey, image_data: imageData, user_id: reqUserId })
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || '公式アセットの保存に失敗しました');
  }
  if (typeof officialAssets === 'object' && officialAssets) {
    officialAssets[assetKey] = imageData;
    try {
      localStorage.setItem('ff_official_assets_cache', JSON.stringify(officialAssets));
      localStorage.setItem('ff_official_assets_updated_at', Date.now().toString());
    } catch (e) {}
  }
}

async function handleOfficialSkinUpload(event) {
  if (!isAdminUser()) {
    if (event && event.target) event.target.value = '';
    return alert('管理者権限がありません');
  }
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (event && event.target) event.target.value = '';
  if (!file) return;
  if (!file.type || !file.type.startsWith('image/')) {
    return alert('画像ファイルを選択してください');
  }

  const species = document.getElementById('ai-species-sel')?.value || 'スライム';
  const useRemoveBg = document.getElementById('admin-upload-removebg')?.checked ?? true;
  const statusEl = document.getElementById('ai-status');

  try {
    if (statusEl) statusEl.textContent = '画像処理中...';
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
      reader.readAsDataURL(file);
    });

    let processed = useRemoveBg ? await removeWhiteBackground(dataUrl) : dataUrl;
    processed = await optimizeImageAsset(processed, 800, 0.90);

    if (!confirm(`【管理者】「${species}」の公式デフォルト画像をこの画像に更新しますか？`)) {
      if (statusEl) statusEl.textContent = '準備OK';
      return;
    }

    if (statusEl) statusEl.textContent = '公式登録中...';
    const prevDef = (typeof officialAssets === 'object' && officialAssets) ? officialAssets[`mon:${species}`] : null;
    await saveOfficialAsset(`mon:${species}`, processed);

    if (!speciesSkins[species]) speciesSkins[species] = { list: [], activeIdx: -1 };
    if (!Array.isArray(speciesSkins[species].list)) speciesSkins[species].list = [];
    if (prevDef && prevDef !== processed && !speciesSkins[species].list.includes(prevDef)) {
      speciesSkins[species].list.unshift(prevDef);
    }

    if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
    renderSpeciesGallery();
    if (typeof updateUI === 'function') updateUI();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

    if (statusEl) statusEl.textContent = '公式登録完了！';
    showToast(`【管理者】「${species}」の公式デフォルト画像を更新しました！`);
  } catch (e) {
    if (statusEl) statusEl.textContent = 'エラー発生';
    alert('公式デフォルト更新エラー: ' + (e.message || e));
  }
}
async function generateAI(type) {
  const statusEl = document.getElementById('ai-status');
  const kindKey = type === 'monster' ? 'mon' : type;
  const isExt = document.getElementById(`${kindKey}-ext`)?.checked || false;
  let cost = isExt ? 250 : 200;

  let rawInput = '';
  let species = 'スライム';
  let stampText = '';
  let sourceImg = '';

  if (type === 'monster') {
    species = document.getElementById('ai-species-sel')?.value || 'スライム';
    rawInput = document.getElementById('ai-mon-prompt')?.value.trim() || '';
    if (!rawInput) return alert('どんな姿にするかプロンプトを入力してください');
    if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${species}`]) {
      const defImg = officialAssets[`mon:${species}`];
      if (String(defImg).startsWith('data:image')) sourceImg = await flattenImageOnWhite(defImg);
    }
  } else if (type === 'bg') {
    rawInput = document.getElementById('ai-bg-prompt')?.value.trim() || '';
    if (!rawInput) return alert('どんな背景にするかプロンプトを入力してください');
  } else if (type === 'stamp') {
    if (!stampBuilderState.species) return alert('先に「スタンプにしたいモンスター」を選択してください');
    species = stampBuilderState.species;
    stampText = document.getElementById('stamp-text')?.value.trim() || '';
    rawInput = document.getElementById('ai-stamp-prompt')?.value.trim() || '';
    const vis = getStampSelectedSourceVisual();
    if (String(vis).startsWith('data:image')) sourceImg = await flattenImageOnWhite(vis);
  }

  let officialMonsterCmd = false;
  let officialStageNum = 0;
  let cleanPrompt = rawInput;

  if (type === 'monster' && isAdminUser() && /^(!公式|！公式|@default)\s*/i.test(rawInput)) {
    officialMonsterCmd = true;
    cleanPrompt = rawInput.replace(/^(!公式|！公式|@default)\s*/i, '').trim();
    cost = 0;
  } else if (type === 'bg' && isAdminUser()) {
    const m = rawInput.match(/^(?:!背景|！背景|@stage)(\d{1,2})\s*(.*)$/i);
    if (m) {
      officialStageNum = Math.min(10, Math.max(1, Number(m[1])));
      cleanPrompt = (m[2] || '').trim();
      cost = 0;
    }
  }

  if (cost > 0 && gem < cost) return alert(`ジェムが足りません（${cost} GEM 必要）`);

  if (statusEl) statusEl.textContent = '生成中（約5〜10秒）...';
  try {
    let res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, species, prompt: cleanPrompt, stamp_text: stampText, source_img: sourceImg })
    });
    let data = await res.json();
    if (!res.ok) throw new Error(data.error || '生成に失敗しました');

    let finalImageUrl = data.image || data.imageUrl || data.url || '';
    let pollCount = 0;
    while (data.status === 'pending' && data.sessionHash) {
      pollCount++;
      if (pollCount > 25) throw new Error('生成がタイムアウトしました。もう一度お試しください。');
      if (statusEl) statusEl.textContent = data.message || `生成待ち中 (${pollCount})...`;
      await new Promise(r => setTimeout(r, 3500));

      const pollRes = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'poll', sessionHash: data.sessionHash })
      });
      data = await pollRes.json();
      if (!pollRes.ok) throw new Error(data.error || 'ポーリングに失敗しました');
      const polledUrl = data.image || data.imageUrl || data.url || '';
      if (polledUrl) {
        finalImageUrl = polledUrl;
        break;
      }
    }

    if (!finalImageUrl) throw new Error('画像の取得に失敗しました');
    if (cost > 0) gem -= cost;

    if (officialMonsterCmd) {
      let cleanImg = await removeWhiteBackground(finalImageUrl);
      cleanImg = await optimizeImageAsset(cleanImg, 800, 0.90);
      const prevDef = (typeof officialAssets === 'object' && officialAssets) ? officialAssets[`mon:${species}`] : null;
      await saveOfficialAsset(`mon:${species}`, cleanImg);
      if (!speciesSkins[species]) speciesSkins[species] = { list: [], activeIdx: -1 };
      if (!Array.isArray(speciesSkins[species].list)) speciesSkins[species].list = [];
      if (prevDef && prevDef !== cleanImg && !speciesSkins[species].list.includes(prevDef)) {
        speciesSkins[species].list.unshift(prevDef);
      }
      if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof renderParty === 'function') renderParty();
      if (typeof renderCaptured === 'function') renderCaptured();
      renderSpeciesGallery();
      updateUI();
      triggerAutoSave(true);
      if (statusEl) statusEl.textContent = '公式登録完了！';
      showToast(`【管理者】「${species}」の公式デフォルト画像を更新しました！`);
      return;
    }

    if (officialStageNum > 0) {
      const optimizedBg = await optimizeImageAsset(finalImageUrl, 800, 0.88);
      await saveOfficialAsset(`stage:${officialStageNum}`, optimizedBg);
      if (typeof renderStageBackground === 'function') renderStageBackground();
      updateUI();
      if (statusEl) statusEl.textContent = '公式背景登録完了！';
      showToast(`【管理者】ステージ${officialStageNum}の公式背景を更新しました！`);
      return;
    }

    if (type === 'monster') {
      let cleanImg = await removeWhiteBackground(finalImageUrl);
      cleanImg = await optimizeImageAsset(cleanImg, 800, 0.90);
      if (!speciesSkins[species]) speciesSkins[species] = { list: [], activeIdx: -1 };
      speciesSkins[species].list.push(cleanImg);
      speciesSkins[species].activeIdx = speciesSkins[species].list.length - 1;
      if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof renderParty === 'function') renderParty();
      if (typeof renderCaptured === 'function') renderCaptured();
      renderSpeciesGallery();
      showToast(`${species}の新しいスキンを生成＆適用しました！`);
    } else if (type === 'bg') {
      const optimizedBg = await optimizeImageAsset(finalImageUrl, 800, 0.88);
      if (!Array.isArray(aiBackgrounds)) aiBackgrounds = [];
      aiBackgrounds.push({ img: optimizedBg, prompt: cleanPrompt });
      renderBgGallery();
      if (typeof updateIconPreview === 'function') updateIconPreview(false);
      showToast('新しいアイコン背景を生成しました！');
    } else if (type === 'stamp') {
      const cleanImg = await removeWhiteBackground(finalImageUrl);
      let finalStamp = await composeStampWithCaption(cleanImg, stampText);
      finalStamp = await optimizeImageAsset(finalStamp, 384, 0.88);
      stampBuilderState.previewImg = finalStamp;
      renderStampBuilderUI();
      if (!Array.isArray(aiStamps)) aiStamps = [];
      aiStamps.push({ img: finalStamp, text: stampText || species, species });
      renderStamps();
      if (typeof renderChatStampBar === 'function') renderChatStampBar();
      showToast('新しいチャットスタンプを生成しました！');
    }

    updateUI();
    triggerAutoSave(true);
    if (statusEl) statusEl.textContent = '生成完了！';
  } catch (e) {
    if (statusEl) statusEl.textContent = 'エラー発生';
    let errMessage = e.message || '不明なエラー';
    let jpExplanation = 'もう一度お試しいただくか、プロンプトの内容を短く簡潔にしてから再度生成してください。';
    if (errMessage.includes('503') || errMessage.includes('502') || errMessage.includes('504')) {
      jpExplanation = '💡 サーバーやAIモデルが現在混雑しています（タイムアウト）。30秒ほど待ってから再度お試しください。';
    } else if (errMessage.includes('429')) {
      jpExplanation = '💡 APIの利用制限（レートリミット）に達しました。1分ほど待ってからお試しください。';
    } else if (errMessage.includes('400')) {
      jpExplanation = '💡 プロンプトの内容に不備があるか、文字数が長すぎます。';
    }
    alert(`❌ 画像生成エラー\n\n${errMessage}\n\n${jpExplanation}`);
  }
}
