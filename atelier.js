// アトリエ管理（AI生成・拡大プレビュー・デフォルト戻し・分解・保護ロック）(atelier.js)
const ADMIN_USER_IDS = ['H-ORM8PM4M'];
function isAdminUser() {
  return ADMIN_USER_IDS.includes(String(userId || ''));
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
    monSel.innerHTML = allNames.map(n => `<option value="${n}">${n}</option>`).join('');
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

function buildSquareAssetCard(kind, idPart, idx, imgUrl, isActive) {
  const locked = idx >= 0 && isAssetLocked(kind, idPart, idx);
  const isOfficial = idx < 0 || isOfficialDefaultAsset(kind, idPart, imgUrl);
  const safeIdPart = String(idPart || '').replace(/'/g, "\\'");

  let badges = '';
  if (isActive) {
    badges += `<span style="position:absolute; top:3px; right:3px; background:rgba(245,158,11,0.95); color:#0f172a; font-size:9px; font-weight:900; padding:1px 4px; border-radius:4px; line-height:1.1; z-index:2; box-shadow:0 1px 3px rgba(0,0,0,0.6);">★</span>`;
  }
  if (isOfficial) {
    badges += `<span style="position:absolute; top:3px; left:3px; background:rgba(14,165,233,0.92); color:#ffffff; font-size:8px; font-weight:800; padding:1px 4px; border-radius:4px; line-height:1.1; z-index:2;">公式</span>`;
  } else if (locked) {
    badges += `<span style="position:absolute; top:3px; left:3px; background:rgba(15,23,42,0.85); color:#fbbf24; font-size:9px; padding:1px 4px; border-radius:4px; line-height:1.1; z-index:2;">🔒</span>`;
  }

  return `
    <div class="skin-card ${isActive ? 'active' : ''}"
         onclick="handleAssetCardTap('${kind}', '${safeIdPart}', ${idx})"
         style="position:relative; width:100%; aspect-ratio:1/1; padding:0; overflow:hidden; border-radius:10px; display:flex; align-items:center; justify-content:center; background:rgba(15,23,42,0.85);">
      ${badges}
      <img src="${imgUrl}" alt="asset" style="width:100%; height:100%; object-fit:${kind === 'bg' ? 'cover' : 'contain'}; display:block;">
    </div>
  `;
}

function handleAssetCardTap(kind, idPart, idx) {
  let isAlreadyActive = false;
  if (kind === 'skin') {
    const spData = speciesSkins[idPart] || { list: [], activeIdx: -1 };
    const cur = Number(spData.activeIdx ?? -1);
    isAlreadyActive = (idx < 0 && cur < 0) || (idx >= 0 && cur === idx);
  } else if (kind === 'bg') {
    const cur = typeof activeBgIdx === 'number' ? activeBgIdx : -1;
    isAlreadyActive = (idx < 0 && cur < 0) || (idx >= 0 && cur === idx);
  } else if (kind === 'stamp') {
    openAssetPreviewModal(kind, idPart, idx);
    return;
  }

  if (isAlreadyActive) {
    openAssetPreviewModal(kind, idPart, idx);
  } else {
    if (kind === 'skin') applySpeciesSkin(idPart, idx);
    else if (kind === 'bg') applyAiBg(idx);
  }
}

function openAssetPreviewModal(kind, idPart, idx) {
  let imgUrl = '';
  let isOfficial = idx < 0;

  if (kind === 'skin') {
    if (idx < 0) {
      imgUrl = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(idPart) : '';
    } else {
      imgUrl = (speciesSkins[idPart]?.list || []).at(idx) || '';
    }
  } else if (kind === 'bg') {
    if (idx < 0) {
      imgUrl = typeof getDefaultStageBackground === 'function' ? getDefaultStageBackground(state?.stage || 1) : '';
    } else {
      imgUrl = (aiBackgrounds || []).at(idx)?.img || '';
    }
  } else if (kind === 'stamp') {
    imgUrl = (aiStamps || []).at(idx)?.img || '';
  }

  if (!imgUrl || !String(imgUrl).startsWith('data:image')) return;
  if (!isOfficial) isOfficial = isOfficialDefaultAsset(kind, idPart, imgUrl);
  const modal = document.getElementById('asset-preview-modal');
  const imgEl = document.getElementById('asset-preview-big-img');
  const topLeftEl = document.getElementById('asset-preview-top-left');
  if (!modal || !imgEl || !topLeftEl) return;

  imgEl.src = imgUrl;
  imgEl.style.objectFit = kind === 'bg' ? 'cover' : 'contain';

  const safeIdPart = String(idPart || '').replace(/'/g, "\\'");
  if (isOfficial) {
    topLeftEl.innerHTML = '';
  } else {
    const locked = isAssetLocked(kind, idPart, idx);
    topLeftEl.innerHTML = `
      <button onclick="event.stopPropagation(); dismantleAsset('${kind}', '${safeIdPart}', ${idx});"
              style="background:rgba(220,38,38,0.92); color:#fff; border:1px solid rgba(252,165,165,0.65); border-radius:999px; padding:7px 14px; font-size:12px; font-weight:800; box-shadow:0 4px 12px rgba(0,0,0,0.5); cursor:pointer;">
        ✦ 分解する
      </button>
      <button onclick="event.stopPropagation(); toggleAssetLock('${kind}', '${safeIdPart}', ${idx}); openAssetPreviewModal('${kind}', '${safeIdPart}', ${idx});"
              style="background:rgba(15,23,42,0.88); color:${locked ? '#fbbf24' : '#e2e8f0'}; border:1px solid rgba(148,163,184,0.55); border-radius:999px; padding:7px 12px; font-size:12px; font-weight:800; box-shadow:0 4px 12px rgba(0,0,0,0.5); cursor:pointer;">
        ${locked ? '🔒 保護中' : '🔓 ロック'}
      </button>
      ${kind === 'stamp' ? `
        <button onclick="event.stopPropagation(); closeAssetPreviewModal(); sendChatStamp(${idx});"
                style="background:rgba(14,165,233,0.92); color:#fff; border:1px solid rgba(125,211,252,0.65); border-radius:999px; padding:7px 14px; font-size:12px; font-weight:800; box-shadow:0 4px 12px rgba(0,0,0,0.5); cursor:pointer;">
          💬 チャット送信
        </button>
      ` : ''}
    `;
  }

  modal.style.display = 'flex';
}

function closeAssetPreviewModal() {
  const modal = document.getElementById('asset-preview-modal');
  if (modal) modal.style.display = 'none';
}

function dismantleAsset(kind, idPart, idx) {
  if (idx < 0) return;
  if (isAssetLocked(kind, idPart, idx)) {
    alert('🔒 この画像はロック保護されているため分解できません。\n分解する場合は先にロックを解除してください。');
    return;
  }

  let imgUrl = '';
  if (kind === 'skin') imgUrl = (speciesSkins[idPart]?.list || []).at(idx) || '';
  else if (kind === 'bg') imgUrl = (aiBackgrounds || []).at(idx)?.img || '';
  else if (kind === 'stamp') imgUrl = (aiStamps || []).at(idx)?.img || '';

  if (isOfficialDefaultAsset(kind, idPart, imgUrl)) {
    alert('公式デフォルト画像は分解できません。');
    return;
  }

  if (!confirm('このAI画像を分解して 50 GEM に還元しますか？\n（画像は削除され、元に戻せません）')) return;

  if (kind === 'skin') deleteSpeciesSkin(idPart, idx, true);
  else if (kind === 'bg') deleteAiBg(idx, true);
  else if (kind === 'stamp') deleteAiStamp(idx, true);

  closeAssetPreviewModal();
}

function renderSpeciesGallery() {
  const spName = document.getElementById('ai-species-sel')?.value || 'スライム';
  const gal = document.getElementById('species-skin-gallery');
  if (!gal) return;

  gal.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
  const spData = speciesSkins[spName] || { list: [], activeIdx: -1 };
  const list = Array.isArray(spData.list) ? spData.list : [];

  const defVis = (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${spName}`])
    ? officialAssets[`mon:${spName}`]
    : (typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(spName) : '');
  const isDefActive = Number(spData.activeIdx ?? -1) < 0;
  let html = '';
  if (String(defVis).startsWith('data:image') || String(defVis).startsWith('http') || String(defVis).startsWith('/')) {
    html += buildSquareAssetCard('skin', spName, -1, defVis, isDefActive);
  }
  html += list.map((img, i) => buildSquareAssetCard('skin', spName, i, img, Number(spData.activeIdx) === i)).join('');

  gal.innerHTML = html || '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8;">スキンがありません</div>';
}
function applySpeciesSkin(spName, idx) {
  if (!speciesSkins[spName]) speciesSkins[spName] = { list: [], activeIdx: -1 };
  speciesSkins[spName].activeIdx = idx;
  renderSpeciesGallery();
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  updateUI();
  triggerAutoSave(true);
}

function deleteSpeciesSkin(spName, idx, skipConfirm = false) {
  if (!skipConfirm && !confirm('このスキンを分解しますか？')) return;
  const spData = speciesSkins[spName];
  if (!spData || !Array.isArray(spData.list)) return;
  spData.list.splice(idx, 1);
  if (spData.activeIdx === idx) spData.activeIdx = -1;
  else if (spData.activeIdx > idx) spData.activeIdx--;
  shiftAssetLocksAfterRemove('skin', spName, idx);
  gem += 50;
  renderSpeciesGallery();
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  updateUI();
  triggerAutoSave(true);
  showToast('スキンを分解し +50 GEM を獲得しました！');
}

function renderBgGallery() {
  const gal = document.getElementById('bg-skin-gallery');
  if (!gal) return;

  gal.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
  const list = Array.isArray(aiBackgrounds) ? aiBackgrounds : [];
  const defBg = typeof getDefaultStageBackground === 'function' ? getDefaultStageBackground(state?.stage || 1) : '';
  const isDefActive = Number(activeBgIdx ?? -1) < 0;

  let html = '';
  if (String(defBg).startsWith('data:image')) {
    html += buildSquareAssetCard('bg', '', -1, defBg, isDefActive);
  }
  html += list.map((b, i) => buildSquareAssetCard('bg', '', i, b.img, Number(activeBgIdx) === i)).join('');

  gal.innerHTML = html || '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8;">背景がありません</div>';
}

function applyAiBg(idx) {
  activeBgIdx = idx;
  renderBgGallery();
  if (typeof renderStageBackground === 'function') renderStageBackground();
  triggerAutoSave(true);
}

function deleteAiBg(idx, skipConfirm = false) {
  if (!skipConfirm && !confirm('この背景を分解しますか？')) return;
  aiBackgrounds.splice(idx, 1);
  if (activeBgIdx === idx) activeBgIdx = -1;
  else if (activeBgIdx > idx) activeBgIdx--;
  shiftAssetLocksAfterRemove('bg', '', idx);
  gem += 50;
  renderBgGallery();
  if (typeof renderStageBackground === 'function') renderStageBackground();
  updateUI();
  triggerAutoSave(true);
  showToast('背景を分解し +50 GEM を獲得しました！');
}

function renderStamps() {
  const gal = document.getElementById('stamp-gallery');
  if (!gal) return;

  gal.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
  const list = Array.isArray(aiStamps) ? aiStamps : [];
  if (list.length === 0) {
    gal.innerHTML = '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8; text-align:center; padding:8px;">作成したスタンプがここに並びます</div>';
    return;
  }
  gal.innerHTML = list.map((s, i) => buildSquareAssetCard('stamp', '', i, s.img, false)).join('');
}

function deleteAiStamp(idx, skipConfirm = false) {
  if (!skipConfirm && !confirm('このスタンプを分解しますか？')) return;
  aiStamps.splice(idx, 1);
  shiftAssetLocksAfterRemove('stamp', '', idx);
  gem += 50;
  renderStamps();
  updateUI();
  triggerAutoSave(true);
  showToast('スタンプを分解し +50 GEM を獲得しました！');
}
function openStampBuilderModal() {
  const modal = document.getElementById('stamp-builder-modal');
  const grid = document.getElementById('stamp-modal-species-grid');
  if (!modal || !grid) return;

  const allNames = (typeof ALL_MONSTER_SPECIES !== 'undefined')
    ? ALL_MONSTER_SPECIES.map(s => s.name)
    : Array.from(new Set((captured || []).map(m => m.name)));
  if (allNames.length === 0) allNames.push('スライム');

  grid.innerHTML = allNames.map(name => {
    const vis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(name) : name.slice(0, 1);
    const isSel = stampBuilderState.species === name;
    return `
      <div class="skin-card ${isSel ? 'active' : ''}" onclick="selectStampMonsterSpecies('${name}')" style="padding:6px 4px;">
        <div style="width:42px; height:42px; margin:0 auto; display:flex; align-items:center; justify-content:center;">
          ${typeof renderSprite === 'function' ? renderSprite(vis, 40, '16px') : name.slice(0, 1)}
        </div>
        <div class="skin-label" style="font-size:10px; margin-top:3px;">${name}</div>
      </div>
    `;
  }).join('');

  modal.style.display = 'flex';
}

function closeStampBuilderModal() {
  const modal = document.getElementById('stamp-builder-modal');
  if (modal) modal.style.display = 'none';
}

function selectStampMonsterSpecies(species) {
  stampBuilderState.species = species;
  stampBuilderState.skinIdx = -1;
  stampBuilderState.previewImg = '';
  closeStampBuilderModal();
  renderStampBuilderUI();
}

function selectStampSourceSkin(skinIdx) {
  stampBuilderState.skinIdx = skinIdx;
  stampBuilderState.previewImg = '';
  renderStampBuilderUI();
}

function getStampSelectedSourceVisual() {
  const sp = stampBuilderState.species;
  if (!sp) return '';
  if (stampBuilderState.skinIdx >= 0) {
    const list = speciesSkins[sp]?.list || [];
    if (list.at(stampBuilderState.skinIdx)) return list.at(stampBuilderState.skinIdx);
  }
  return typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp) : sp.slice(0, 1);
}

function renderStampBuilderUI() {
  const spNameEl = document.getElementById('stamp-selected-species-name');
  const spPrevEl = document.getElementById('stamp-selected-species-preview');
  const step2Box = document.getElementById('stamp-step2-box');
  const srcListEl = document.getElementById('stamp-source-list');
  const previewBox = document.getElementById('stamp-builder-preview');
  if (!spNameEl || !spPrevEl || !step2Box) return;

  const sp = stampBuilderState.species;
  if (!sp) {
    spNameEl.textContent = '未選択（タップして選択）';
    spPrevEl.innerHTML = '❓';
    step2Box.style.display = 'none';
    return;
  }

  const defVis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp) : sp.slice(0, 1);
  spNameEl.textContent = sp;
  spPrevEl.innerHTML = typeof renderSprite === 'function' ? renderSprite(defVis, 34, '14px') : sp.slice(0, 1);
  step2Box.style.display = 'block';

  const skins = speciesSkins[sp]?.list || [];
  let srcHtml = `
    <div class="skin-card ${stampBuilderState.skinIdx === -1 ? 'active' : ''}" onclick="selectStampSourceSkin(-1)" style="padding:4px;">
      <div style="width:44px; height:44px; margin:0 auto; display:flex; align-items:center; justify-content:center;">
        ${typeof renderSprite === 'function' ? renderSprite(defVis, 42, '16px') : sp.slice(0, 1)}
      </div>
      <div class="skin-label">デフォルト</div>
    </div>
  `;
  skins.forEach((imgUrl, idx) => {
    const isAct = stampBuilderState.skinIdx === idx;
    srcHtml += `
      <div class="skin-card ${isAct ? 'active' : ''}" onclick="selectStampSourceSkin(${idx})" style="padding:4px;">
        <img src="${imgUrl}" alt="skin">
        <div class="skin-label">スキン#${idx + 1}</div>
      </div>
    `;
  });
  if (srcListEl) srcListEl.innerHTML = srcHtml;

  if (previewBox) {
    if (stampBuilderState.previewImg) {
      previewBox.innerHTML = `<img src="${stampBuilderState.previewImg}" alt="stamp-preview" style="width:76px; height:76px; object-fit:contain; border-radius:8px; background:rgba(15,23,42,0.8); border:1px solid #34d399;">`;
    } else {
      const curVis = getStampSelectedSourceVisual();
      previewBox.innerHTML = typeof renderSprite === 'function' ? renderSprite(curVis, 64, '22px') : sp.slice(0, 1);
    }
  }
}
async function applyStampTextOnly() {
  if (!stampBuilderState.species) return alert('先に「スタンプにしたいモンスター」を選択してください');
  const sp = stampBuilderState.species;
  const text = document.getElementById('stamp-text')?.value.trim() || '';
  const vis = getStampSelectedSourceVisual();
  if (!String(vis).startsWith('data:image')) {
    return alert('このモンスターは画像スキンがありません。下の「AIでポーズ・表情を変えてスタンプ生成」を使ってください！');
  }

  let finalStamp = await composeStampWithCaption(vis, text);
  finalStamp = await optimizeImageAsset(finalStamp, 384, 0.88);
  stampBuilderState.previewImg = finalStamp;
  renderStampBuilderUI();

  if (!Array.isArray(aiStamps)) aiStamps = [];
  aiStamps.push({ img: finalStamp, text: text || sp, species: sp });
  renderStamps();
  triggerAutoSave(true);
  showToast('文字入りスタンプを作成して一覧に追加しました！💬');
}

function composeStampWithCaption(imgUrl, captionText) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, size, size);

      const text = String(captionText || '').trim();
      const maxImgH = text ? 176 : 228;
      const maxImgW = 228;
      const scale = Math.min(maxImgW / img.width, maxImgH / img.height);
      const drawW = Math.round(img.width * scale);
      const drawH = Math.round(img.height * scale);
      const drawX = Math.round((size - drawW) / 2);
      const drawY = text ? Math.round((186 - drawH) / 2) + 4 : Math.round((size - drawH) / 2);

      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      if (text) {
        let fontSize = 32;
        if (text.length >= 13) fontSize = 18;
        else if (text.length >= 9) fontSize = 22;
        else if (text.length >= 6) fontSize = 26;

        ctx.font = `900 ${fontSize}px "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textY = 218;

        ctx.lineJoin = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(text, size / 2, textY, size - 16);

        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, size / 2, textY, size - 16);
      }

      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(imgUrl);
    img.src = imgUrl;
  });
}

function flattenImageOnWhite(imgUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width || 256;
      canvas.height = img.height || 256;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(imgUrl);
    img.src = imgUrl;
  });
}

function removeWhiteBackground(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      const w = canvas.width;
      const h = canvas.height;
      const visited = new Uint8Array(w * h);
      const stack = [];
      const isBg = (idx) => data[idx * 4] > 235 && data[idx * 4 + 1] > 235 && data[idx * 4 + 2] > 235;

      for (let x = 0; x < w; x++) {
        if (isBg(x)) stack.push(x);
        const bot = (h - 1) * w + x;
        if (isBg(bot)) stack.push(bot);
      }
      for (let y = 0; y < h; y++) {
        const left = y * w;
        if (isBg(left)) stack.push(left);
        const right = y * w + (w - 1);
        if (isBg(right)) stack.push(right);
      }

      while (stack.length > 0) {
        const idx = stack.pop();
        if (visited[idx]) continue;
        visited[idx] = 1;
        data[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0 && !visited[idx - 1] && isBg(idx - 1)) stack.push(idx - 1);
        if (x < w - 1 && !visited[idx + 1] && isBg(idx + 1)) stack.push(idx + 1);
        if (y > 0 && !visited[idx - w] && isBg(idx - w)) stack.push(idx - w);
        if (y < h - 1 && !visited[idx + w] && isBg(idx + w)) stack.push(idx + w);
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function optimizeImageAsset(dataUrl, maxSize = 384, quality = 0.88) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
async function generateAI(type) {
  const statusEl = document.getElementById('ai-status');
  const kindKey = type === 'monster' ? 'mon' : type;
  const isExt = document.getElementById(`${kindKey}-ext`)?.checked || false;
  let cost = isExt ? 250 : 200;

  let rawInput = '';
  let species = '';
  let stampText = '';
  let sourceImg = '';

  if (type === 'monster') {
    species = document.getElementById('ai-species-sel')?.value || '';
    if (!species) return alert('モンスター種族を選択してください');
    rawInput = document.getElementById('ai-mon-prompt')?.value.trim() || '';
    if (!rawInput) return alert('どんな姿にするかプロンプトを入力してください');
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
      officialStageNum = Math.min(10, Math.max(1, Number(m.slice(1, 2).pop())));
      cleanPrompt = (m.slice(2, 3).pop() || '').trim();
      cost = 0;
    }
  }

  if (cost > 0 && gem < cost) return alert(`ジェムが足りません（${cost} GEM 必要）`);

  const postGenerate = async (payload) => {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const raw = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      throw new Error(`サーバー応答エラー (HTTP ${res.status}): 通信タイムアウトまたはHTML応答`);
    }
    if (!res.ok || parsed.error) {
      throw new Error(parsed.error || `生成エラー (HTTP ${res.status})`);
    }
    return parsed;
  };

  if (statusEl) statusEl.textContent = 'アニメAIへ接続中...';
  try {
    let startData = null;
    for (let wakeAttempt = 1; wakeAttempt <= 6; wakeAttempt++) {
      startData = await postGenerate({
        step: 'start',
        type,
        species,
        prompt: cleanPrompt,
        stamp_text: stampText,
        source_img: sourceImg
      });
      if (startData.status !== 'waking') break;
      if (statusEl) statusEl.textContent = `アニメAI起動中...（${wakeAttempt * 4}秒経過）`;
      await new Promise(r => setTimeout(r, 4000));
    }

    if (!startData || startData.status === 'waking') {
      throw new Error('Animagine XL 4.0 サーバーの起動に時間がかかっています。もう一度お試しください。');
    }

    let finalImage = startData.image || '';
    if (startData.status === 'pending' && startData.sessionHash) {
      const startTime = Date.now();
      for (let pollAttempt = 1; pollAttempt <= 25; pollAttempt++) {
        await new Promise(r => setTimeout(r, 3000));
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        if (statusEl) statusEl.textContent = `${startData.message || 'Animagine XL 4.0 描画中...'}（${elapsed}秒）`;

        const pollData = await postGenerate({
          step: 'poll',
          sessionHash: startData.sessionHash
        });
        if (pollData.status === 'done' && pollData.image) {
          finalImage = pollData.image;
          break;
        }
        if (pollData.message) startData.message = pollData.message;
      }
    }

    if (!finalImage) {
      throw new Error('描画がタイムアウトしました（混雑中の可能性があります）。少し待ってから再試行してください。');
    }

    const data = { image: finalImage };

    if (cost > 0) gem -= cost;

    if (officialMonsterCmd) {
      let cleanImg = await removeWhiteBackground(data.image);
      cleanImg = await optimizeImageAsset(cleanImg, 384, 0.88);
      await saveOfficialAsset(`mon:${species}`, cleanImg);
      if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof renderParty === 'function') renderParty();
      if (typeof renderCaptured === 'function') renderCaptured();
      updateUI();
      if (statusEl) statusEl.textContent = '公式登録完了！';
      showToast(`【管理者】「${species}」の公式デフォルト画像を更新しました！`);
      return;
    }

    if (officialStageNum > 0) {
      const optimizedBg = await optimizeImageAsset(data.image, 800, 0.88);
      await saveOfficialAsset(`stage:${officialStageNum}`, optimizedBg);
      if (typeof renderStageBackground === 'function') renderStageBackground();
      updateUI();
      if (statusEl) statusEl.textContent = '公式背景登録完了！';
      showToast(`【管理者】ステージ${officialStageNum}の公式背景を更新しました！`);
      return;
    }

    if (type === 'monster') {
      let cleanImg = await removeWhiteBackground(data.image);
      cleanImg = await optimizeImageAsset(cleanImg, 384, 0.88);
      if (!speciesSkins[species]) speciesSkins[species] = { list: [], activeIdx: -1 };
      speciesSkins[species].list.push(cleanImg);
      speciesSkins[species].activeIdx = speciesSkins[species].list.length - 1;
      if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof renderParty === 'function') renderParty();
      if (typeof renderCaptured === 'function') renderCaptured();
      renderSpeciesGallery();
      showToast(`${species}の新しいスキンを生成＆適用しました！`);
    } else if (type === 'bg') {
      const optimizedBg = await optimizeImageAsset(data.image, 800, 0.88);
      if (!Array.isArray(aiBackgrounds)) aiBackgrounds = [];
      aiBackgrounds.push({ img: optimizedBg, prompt: cleanPrompt });
      renderBgGallery();
      if (typeof updateIconPreview === 'function') updateIconPreview(false);
      showToast('新しいアイコン背景を生成しました！');
    } else if (type === 'stamp') {
      const cleanImg = await removeWhiteBackground(data.image);
      let finalStamp = await composeStampWithCaption(cleanImg, stampText);
      finalStamp = await optimizeImageAsset(finalStamp, 384, 0.88);
      stampBuilderState.previewImg = finalStamp;
      renderStampBuilderUI();
      if (!Array.isArray(aiStamps)) aiStamps = [];
      aiStamps.push({ img: finalStamp, text: stampText || species, species });
      renderStamps();
      showToast('新しいチャットスタンプを生成しました！');
    }

    updateUI();
    triggerAutoSave(true);
    if (statusEl) statusEl.textContent = '生成完了！';
  } catch (e) {
    if (statusEl) statusEl.textContent = 'エラー発生';
    alert('生成エラー: ' + (e && e.message ? e.message : e));
  }
}
