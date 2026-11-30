// ==========================================
// 9. AIアトリエ（スキン・背景・スタンプ生成＆ギャラリー＆スタンプビルダー）
// ==========================================
window.ADMIN_USER_IDS = window.ADMIN_USER_IDS || ['H-ORM8PM4M'];
function isAdminUser() {
  return window.ADMIN_USER_IDS.includes(String(userId || ''));
}

let stampBuilderState = {
  species: '',
  sourceType: 'default',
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
      showToast('保護ロックを解除しました 🔓');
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

function buildSquareAssetCard({ kind, idPart, idx, imgUrl, innerHtml, active, locked, isOfficial }) {
  const actClass = active ? 'active' : '';
  const badges = [];
  if (isOfficial) {
    badges.push(`<span style="position:absolute; top:3px; left:3px; font-size:9px; font-weight:800; color:#e0f2fe; background:rgba(2,132,199,0.92); padding:1px 4px; border-radius:4px; z-index:3; pointer-events:none;">公式</span>`);
  }
  if (locked) {
    badges.push(`<span style="position:absolute; bottom:3px; left:3px; font-size:10px; background:rgba(15,23,42,0.85); padding:1px 3px; border-radius:4px; z-index:3; pointer-events:none;">🔒</span>`);
  }

  const visual = innerHtml
    ? `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center;">${innerHtml}</div>`
    : `<img src="${imgUrl}" alt="" style="width:100%; height:100%; object-fit:contain; display:block;">`;

  return `
    <div class="skin-card ${actClass}" onclick="openAssetPreviewModal('${kind}', '${idPart}', ${idx})" style="position:relative; padding:4px; aspect-ratio:1/1; background:rgba(30,41,59,0.85); border-radius:10px; border:${active ? '2px solid #f59e0b' : '1px solid #475569'}; display:flex; align-items:center; justify-content:center;">
      ${badges.join('')}
      <div style="width:100%; height:100%; overflow:hidden; display:flex; align-items:center; justify-content:center;">
        ${visual}
      </div>
    </div>
  `;
}

function openAssetPreviewModal(kind, idPart, idx) {
  let imgUrl = '';
  let isDefault = false;

  if (kind === 'skin') {
    const data = speciesSkins[idPart] || { list: [], activeIdx: -1 };
    if (idx === -1) {
      imgUrl = getDefaultMonsterVisualUrl(idPart);
      isDefault = true;
    } else {
      imgUrl = data.list.at(idx) || '';
      isDefault = isOfficialDefaultAsset('skin', idPart, imgUrl);
    }
  } else if (kind === 'bg') {
    if (idx === -1) {
      imgUrl = getDefaultStageBackgroundUrl();
      isDefault = true;
    } else {
      const bg = (aiBackgrounds || []).at(idx);
      imgUrl = bg ? bg.img : '';
      isDefault = isOfficialDefaultAsset('bg', '', imgUrl);
    }
  } else if (kind === 'stamp') {
    const st = (aiStamps || []).at(idx);
    imgUrl = st ? st.img : '';
    isDefault = isOfficialDefaultAsset('stamp', '', imgUrl);
  }

  if (!imgUrl) return;

  let modal = document.getElementById('dynamic-asset-lightbox');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'dynamic-asset-lightbox';
    modal.onclick = closeAssetPreviewModal;
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.68); z-index:99999; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:16px;';
    document.body.appendChild(modal);
  }

  const locked = !isDefault && idx >= 0 && isAssetLocked(kind, idPart, idx);
  let btns = '';
  if (kind === 'skin') {
    btns += `<button onclick="event.stopPropagation(); selectSpeciesSkin('${idPart}', ${idx}); closeAssetPreviewModal();" style="background:rgba(16,185,129,0.92); color:white; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:6px 14px; font-size:12px; font-weight:800; cursor:pointer;">✅ 適用</button>`;
  } else if (kind === 'bg') {
    btns += `<button onclick="event.stopPropagation(); selectAiBg(${idx}); closeAssetPreviewModal();" style="background:rgba(16,185,129,0.92); color:white; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:6px 14px; font-size:12px; font-weight:800; cursor:pointer;">✅ 適用</button>`;
  } else if (kind === 'stamp') {
    btns += `<button onclick="event.stopPropagation(); sendChatStamp(${idx}); closeAssetPreviewModal();" style="background:rgba(14,165,233,0.92); color:white; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:6px 14px; font-size:12px; font-weight:800; cursor:pointer;">💬 送信</button>`;
  }

  if (!isDefault && idx >= 0) {
    btns += `<button onclick="event.stopPropagation(); toggleAssetLock('${kind}', '${idPart}', ${idx}); openAssetPreviewModal('${kind}', '${idPart}', ${idx});" style="background:${locked ? 'rgba(245,158,11,0.92)' : 'rgba(51,65,85,0.92)'}; color:white; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:6px 12px; font-size:12px; font-weight:800; cursor:pointer;">${locked ? '🔒 解除' : '🔓 ロック'}</button>`;
    btns += `<button onclick="event.stopPropagation(); if(deleteAssetItem('${kind}', '${idPart}', ${idx})) closeAssetPreviewModal();" style="background:rgba(220,38,38,0.92); color:white; border:1px solid rgba(255,255,255,0.3); border-radius:999px; padding:6px 12px; font-size:12px; font-weight:800; cursor:pointer;">✦ 分解する</button>`;
  }

  modal.innerHTML = `
    <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-bottom:10px;">${btns}</div>
    <img src="${imgUrl}" style="max-width:78vw; max-height:56vh; object-fit:contain; filter:drop-shadow(0 8px 20px rgba(0,0,0,0.6)); pointer-events:none;">
    <div style="margin-top:12px; color:#f8fafc; font-size:12px; font-weight:800; text-shadow:0 2px 6px rgba(0,0,0,0.9);">画面タップで閉じる</div>
  `;
  modal.style.display = 'flex';
}

function closeAssetPreviewModal() {
  const modal = document.getElementById('dynamic-asset-lightbox');
  if (modal) modal.style.display = 'none';
}
function deleteAssetItem(kind, idPart, idx) {
  if (idx < 0) return false;
  if (isAssetLocked(kind, idPart, idx)) {
    alert('🔒 保護ロック中のため分解できません。\n先にロックを解除してください。');
    return false;
  }

  let imgUrl = '';
  if (kind === 'skin') imgUrl = speciesSkins[idPart]?.list?.at(idx) || '';
  else if (kind === 'bg') imgUrl = (aiBackgrounds || []).at(idx)?.img || '';
  else if (kind === 'stamp') imgUrl = (aiStamps || []).at(idx)?.img || '';

  if (isOfficialDefaultAsset(kind, idPart, imgUrl)) {
    alert('公式デフォルト画像は分解できません。');
    return false;
  }

  if (!confirm('この画像を分解して 50 GEM を獲得しますか？\n（※分解すると画像は消去されます）')) return false;

  if (kind === 'skin') {
    const data = speciesSkins[idPart];
    if (!data) return false;
    data.list.splice(idx, 1);
    if (data.activeIdx === idx) data.activeIdx = -1;
    else if (data.activeIdx > idx) data.activeIdx--;
    shiftAssetLocksAfterRemove('skin', idPart, idx);
    renderSpeciesGallery();
    if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
  } else if (kind === 'bg') {
    aiBackgrounds.splice(idx, 1);
    if (activeBgIdx === idx) activeBgIdx = -1;
    else if (activeBgIdx > idx) activeBgIdx--;
    shiftAssetLocksAfterRemove('bg', '', idx);
    renderBgGallery();
    if (typeof renderStageBackground === 'function') renderStageBackground();
  } else if (kind === 'stamp') {
    aiStamps.splice(idx, 1);
    shiftAssetLocksAfterRemove('stamp', '', idx);
    renderStamps();
  }

  gem += 50;
  updateUI();
  triggerAutoSave(true);
  showToast('分解完了！+50 GEM を獲得しました 💎');
  return true;
}

function renderSpeciesGallery() {
  const sp = document.getElementById('ai-species-sel')?.value;
  const grid = document.getElementById('species-skin-gallery');
  if (!grid || !sp) return;

  grid.style.gridTemplateColumns = 'repeat(5, 1fr)';

  const data = speciesSkins[sp] || { list: [], activeIdx: -1 };
  let html = buildSquareAssetCard({
    kind: 'skin',
    idPart: sp,
    idx: -1,
    imgUrl: '',
    innerHtml: getDefaultMonsterVisualHtml(sp, 46),
    active: data.activeIdx === -1,
    locked: false,
    isOfficial: true
  });

  data.list.forEach((imgUrl, i) => {
    const isAct = data.activeIdx === i;
    const isDef = isOfficialDefaultAsset('skin', sp, imgUrl);
    const locked = !isDef && isAssetLocked('skin', sp, i);
    html += buildSquareAssetCard({
      kind: 'skin',
      idPart: sp,
      idx: i,
      imgUrl,
      innerHtml: '',
      active: isAct,
      locked,
      isOfficial: isDef
    });
  });

  grid.innerHTML = html;
}
function selectSpeciesSkin(sp, idx) {
  if (!speciesSkins[sp]) speciesSkins[sp] = { list: [], activeIdx: -1 };
  speciesSkins[sp].activeIdx = idx;
  renderSpeciesGallery();
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  updateUI();
  triggerAutoSave(true);
}

function renderBgGallery() {
  const grid = document.getElementById('bg-skin-gallery');
  if (!grid) return;

  grid.style.gridTemplateColumns = 'repeat(5, 1fr)';

  let html = buildSquareAssetCard({
    kind: 'bg',
    idPart: '',
    idx: -1,
    imgUrl: getDefaultStageBackgroundUrl(),
    innerHtml: '',
    active: activeBgIdx === -1,
    locked: false,
    isOfficial: true
  });

  (aiBackgrounds || []).forEach((bg, i) => {
    const isAct = activeBgIdx === i;
    const isDef = isOfficialDefaultAsset('bg', '', bg.img);
    const locked = !isDef && isAssetLocked('bg', '', i);
    html += buildSquareAssetCard({
      kind: 'bg',
      idPart: '',
      idx: i,
      imgUrl: bg.img,
      innerHtml: '',
      active: isAct,
      locked,
      isOfficial: isDef
    });
  });

  grid.innerHTML = html;
}

function selectAiBg(idx) {
  activeBgIdx = idx;
  renderBgGallery();
  if (typeof renderStageBackground === 'function') renderStageBackground();
  triggerAutoSave(true);
}

function renderStamps() {
  const grid = document.getElementById('stamp-gallery');
  if (!grid) return;

  grid.style.gridTemplateColumns = 'repeat(5, 1fr)';

  if (!aiStamps || aiStamps.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8; text-align:center; padding:8px;">作成したスタンプがここに並びます</div>';
    return;
  }

  grid.innerHTML = aiStamps.map((st, i) => {
    const isDef = isOfficialDefaultAsset('stamp', '', st.img);
    const locked = !isDef && isAssetLocked('stamp', '', i);
    return buildSquareAssetCard({
      kind: 'stamp',
      idPart: '',
      idx: i,
      imgUrl: st.img,
      innerHtml: '',
      active: false,
      locked,
      isOfficial: isDef
    });
  }).join('');
}
function getDefaultMonsterVisualUrl(speciesName) {
  if (typeof officialAssets === 'object' && officialAssets && officialAssets[`mon:${speciesName}`]) {
    return officialAssets[`mon:${speciesName}`];
  }
  if (typeof getDefaultMonsterVisual === 'function') {
    const v = getDefaultMonsterVisual(speciesName);
    if (v && (v.startsWith('data:image') || v.startsWith('http') || v.startsWith('/'))) return v;
  }
  const ch = String(speciesName || '魔').slice(0, 1);
  const svg = `<svg xmlns="http://w3.org" width="128" height="128"><rect width="128" height="128" rx="20" fill="#1e293b"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#f8fafc" font-size="64" font-family="sans-serif" font-weight="bold">${ch}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function getDefaultMonsterVisualHtml(speciesName, size = 44) {
  const v = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(speciesName) : String(speciesName || '魔').slice(0, 1);
  if (typeof renderSprite === 'function') {
    return renderSprite(v, size, Math.max(11, Math.round(size * 0.34)) + 'px');
  }
  return `<span>${String(speciesName || '魔').slice(0, 1)}</span>`;
}

function getDefaultStageBackgroundUrl() {
  const stNum = (typeof state !== 'undefined' && state && state.stage) ? Number(state.stage) : 1;
  if (typeof officialAssets === 'object' && officialAssets && officialAssets[`stage:${stNum}`]) {
    return officialAssets[`stage:${stNum}`];
  }
  const layerImg = document.querySelector('#stage-art-layer img');
  return layerImg ? layerImg.src : '';
}

function openStampBuilderModal() {
  const modal = document.getElementById('stamp-builder-modal');
  const grid = document.getElementById('stamp-modal-species-grid');
  if (!modal || !grid) return;

  const allNames = (typeof ALL_MONSTER_SPECIES !== 'undefined')
    ? ALL_MONSTER_SPECIES.map(s => s.name)
    : Array.from(new Set((captured || []).map(m => m.name)));
  if (allNames.length === 0) allNames.push('スライム');

  grid.innerHTML = allNames.map(name => `
    <div class="skin-card ${stampBuilderState.species === name ? 'active' : ''}" onclick="selectStampMonsterSpecies('${name}')" style="padding:6px 4px;">
      <div style="width:42px; height:42px; margin:0 auto; display:flex; align-items:center; justify-content:center;">${getDefaultMonsterVisualHtml(name, 40)}</div>
      <div class="skin-label" style="font-size:10px; margin-top:3px;">${name}</div>
    </div>
  `).join('');

  modal.style.display = 'flex';
}

function closeStampBuilderModal() {
  const modal = document.getElementById('stamp-builder-modal');
  if (modal) modal.style.display = 'none';
}

function selectStampMonsterSpecies(species) {
  stampBuilderState.species = species;
  stampBuilderState.sourceType = 'default';
  stampBuilderState.skinIdx = -1;
  stampBuilderState.previewImg = '';
  closeStampBuilderModal();
  renderStampBuilderUI();
}

function setStampBuilderSource(type, idx = -1) {
  stampBuilderState.sourceType = type;
  stampBuilderState.skinIdx = idx;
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
  return getDefaultMonsterVisualUrl(sp);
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

  spNameEl.textContent = sp;
  spPrevEl.innerHTML = getDefaultMonsterVisualHtml(sp, 34);
  step2Box.style.display = 'block';

  const skins = speciesSkins[sp]?.list || [];
  let srcHtml = `
    <div class="skin-card ${stampBuilderState.skinIdx === -1 ? 'active' : ''}" onclick="setStampBuilderSource('default', -1)" style="padding:4px;">
      <div style="width:44px; height:44px; margin:0 auto; display:flex; align-items:center; justify-content:center;">${getDefaultMonsterVisualHtml(sp, 42)}</div>
      <div class="skin-label">デフォルト</div>
    </div>
  `;
  skins.forEach((imgUrl, idx) => {
    const isAct = stampBuilderState.skinIdx === idx;
    srcHtml += `
      <div class="skin-card ${isAct ? 'active' : ''}" onclick="setStampBuilderSource('skin', ${idx})" style="padding:4px;">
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
      const vis = getStampSelectedSourceVisual();
      previewBox.innerHTML = vis
        ? `<img src="${vis}" alt="元画像" style="width:52px; height:52px; object-fit:contain;">`
        : `<span style="font-size:10px; color:#94a3b8;">元画像</span>`;
    }
  }
}
async function createStampFromSelected() {
  if (!stampBuilderState.species) return alert('先に「スタンプにしたいモンスター」を選択してください');
  const sp = stampBuilderState.species;
  const text = document.getElementById('stamp-text')?.value.trim() || '';

  let baseImg = '';
  if (stampBuilderState.skinIdx >= 0) {
    baseImg = speciesSkins[sp]?.list?.at(stampBuilderState.skinIdx) || '';
  } else {
    baseImg = getDefaultMonsterVisualUrl(sp);
  }
  if (!baseImg) return alert('元画像が見つかりません');

  let finalStamp = await composeStampWithCaption(baseImg, text);
  finalStamp = await optimizeImageAsset(finalStamp, 384, 0.88);
  stampBuilderState.previewImg = finalStamp;
  renderStampBuilderUI();

  if (!Array.isArray(aiStamps)) aiStamps = [];
  aiStamps.push({ img: finalStamp, text: text || sp, species: sp });
  renderStamps();
  triggerAutoSave(true);
  showToast('スタンプを作成して一覧に追加しました！💬');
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

async function saveOfficialAsset(assetKey, imageData) {
  const res = await fetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'save',
      user_id: userId,
      asset_key: assetKey,
      image_data: imageData
    })
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || '公式登録失敗');
  if (typeof officialAssets === 'object' && officialAssets) {
    officialAssets[assetKey] = imageData;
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
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (_) {
      throw new Error(`サーバー応答エラー (HTTP ${res.status}): 通信タイムアウトまたはHTML応答`);
    }
    if (!res.ok || data.error) {
      throw new Error(data.error || `生成エラー (HTTP ${res.status})`);
    }
    return data;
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

    if (cost > 0) gem -= cost;

    if (officialMonsterCmd) {
      let cleanImg = await removeWhiteBackground(finalImage);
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
      const optimizedBg = await optimizeImageAsset(finalImage, 800, 0.88);
      await saveOfficialAsset(`stage:${officialStageNum}`, optimizedBg);
      if (typeof renderStageBackground === 'function') renderStageBackground();
      updateUI();
      if (statusEl) statusEl.textContent = '公式背景登録完了！';
      showToast(`【管理者】ステージ${officialStageNum}の公式背景を更新しました！`);
      return;
    }

    if (type === 'monster') {
      let cleanImg = await removeWhiteBackground(finalImage);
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
      const optimizedBg = await optimizeImageAsset(finalImage, 800, 0.88);
      if (!Array.isArray(aiBackgrounds)) aiBackgrounds = [];
      aiBackgrounds.push({ img: optimizedBg, prompt: cleanPrompt });
      renderBgGallery();
      if (typeof updateIconPreview === 'function') updateIconPreview(false);
      showToast('新しいアイコン背景を生成しました！');
    } else if (type === 'stamp') {
      const cleanImg = await removeWhiteBackground(finalImage);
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
