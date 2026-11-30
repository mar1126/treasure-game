// ==========================================
// 9. AIアトリエ（スキン・背景・スタンプ生成＆ギャラリー＆スタンプビルダー）
// ==========================================
let stampBuilderState = {
  species: '',
  sourceType: 'default',
  skinIdx: -1,
  previewImg: ''
};

function initAtelier() {
  const sel = document.getElementById('ai-species-sel');
  if (sel) {
    const ownedSet = new Set(capturedMonsters.map(m => m.species));
    const list = atelierOwnedOnly ? ALL_MONSTER_SPECIES.filter(s => ownedSet.has(s)) : ALL_MONSTER_SPECIES;
    const prevVal = sel.value;
    if (list.length === 0) {
      sel.innerHTML = `<option value="">所持モンスターがいません</option>`;
    } else {
      sel.innerHTML = list.map(s => {
        const mark = ownedSet.has(s) ? '★' : '　';
        const cnt = (speciesSkins[s]?.list || []).length;
        return `<option value="${s}">${mark}${s}${cnt > 0 ? ` (スキン${cnt}枚)` : ''}</option>`;
      }).join('');
      if (list.includes(prevVal)) sel.value = prevVal;
    }
  }
  renderSpeciesGallery();
  renderBgGallery();
  renderStampBuilderUI();
  renderStamps();
}

function toggleAtelierOwnedFilter(checked) {
  atelierOwnedOnly = !!checked;
  initAtelier();
}

function renderSpeciesGallery() {
  const sp = document.getElementById('ai-species-sel')?.value;
  const grid = document.getElementById('species-skin-gallery');
  if (!grid || !sp) {
    if (grid) grid.innerHTML = '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8; text-align:center; padding:8px;">モンスターを選択してください</div>';
    return;
  }

  const data = speciesSkins[sp] || { list: [], activeIdx: -1 };
  let html = `
    <div class="skin-card ${data.activeIdx === -1 ? 'active' : ''}" onclick="selectSpeciesSkin('${sp}', -1)">
      <div style="width:44px; height:44px; margin:0 auto; display:flex; align-items:center; justify-content:center;">${getDefaultMonsterVisualHtml(sp, 42)}</div>
      <div class="skin-label">${data.activeIdx === -1 ? '✅適用中' : 'デフォルト'}</div>
    </div>
  `;

  data.list.forEach((imgUrl, i) => {
    const isAct = data.activeIdx === i;
    html += `
      <div class="skin-card ${isAct ? 'active' : ''}" onclick="selectSpeciesSkin('${sp}', ${i})">
        <button class="del-btn" onclick="event.stopPropagation(); deleteSpeciesSkin('${sp}', ${i})" title="分解(+40GEM)">✕</button>
        <img src="${imgUrl}" alt="skin">
        <div class="skin-label">${isAct ? '✅適用中' : `スキン#${i + 1}`}</div>
      </div>
    `;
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
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  updateUI();
  triggerAutoSave(true);
}

function deleteSpeciesSkin(sp, idx) {
  if (!confirm(`このスキンを分解して 40 GEM を獲得しますか？`)) return;
  const data = speciesSkins[sp];
  if (!data) return;
  data.list.splice(idx, 1);
  if (data.activeIdx === idx) data.activeIdx = -1;
  else if (data.activeIdx > idx) data.activeIdx--;
  gem += 40;
  renderSpeciesGallery();
  if (!state.inBattle && typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  updateUI();
  triggerAutoSave(true);
  showToast('スキンを分解し +40 GEM を獲得しました！');
}
function renderBgGallery() {
  const grid = document.getElementById('bg-skin-gallery');
  if (!grid) return;
  const list = Array.isArray(aiBackgrounds) ? aiBackgrounds : [];
  if (list.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8; text-align:center; padding:8px;">生成した背景がここに並びます（アイコン背景にも使用可）</div>';
    return;
  }
  grid.innerHTML = list.map((bg, i) => `
    <div class="skin-card" style="padding:3px;">
      <button class="del-btn" onclick="event.stopPropagation(); deleteAiBg(${i})" title="分解(+40GEM)">✕</button>
      <img src="${bg.img}" alt="bg" style="width:100%; height:48px; object-fit:cover;">
      <div class="skin-label">背景#${i + 1}</div>
    </div>
  `).join('');
}

function deleteAiBg(idx) {
  if (!confirm('このAI背景を分解して 40 GEM を獲得しますか？')) return;
  aiBackgrounds.splice(idx, 1);
  if (profileIcon.bgType === 'ai' && profileIcon.bgIdx === idx) {
    profileIcon.bgType = 'preset';
    profileIcon.bgIdx = 0;
  } else if (profileIcon.bgType === 'ai' && profileIcon.bgIdx > idx) {
    profileIcon.bgIdx--;
  }
  gem += 40;
  renderBgGallery();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  updateUI();
  triggerAutoSave(true);
  showToast('AI背景を分解し +40 GEM を獲得しました！');
}

function setStampBuilderSpecies(sp) {
  stampBuilderState.species = sp;
  stampBuilderState.sourceType = 'default';
  stampBuilderState.skinIdx = -1;
  stampBuilderState.previewImg = '';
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
  if (stampBuilderState.sourceType === 'skin' && stampBuilderState.skinIdx >= 0) {
    const list = speciesSkins[sp]?.list || [];
    if (list.at(stampBuilderState.skinIdx)) return list.at(stampBuilderState.skinIdx);
  }
  const customDefault = typeof getOfficialAsset === 'function' ? getOfficialAsset(`mon:${sp}`) : '';
  if (customDefault) return customDefault;
  const master = typeof MONSTER_MASTER !== 'undefined' ? MONSTER_MASTER[sp] : null;
  if (master && master.img) return master.img;
  return '';
}
function renderStampBuilderUI() {
  const spListEl = document.getElementById('stamp-species-list');
  const srcListEl = document.getElementById('stamp-source-list');
  const previewEl = document.getElementById('stamp-builder-preview');
  const step2El = document.getElementById('stamp-step2-box');
  if (!spListEl || !srcListEl) return;

  const ownedSet = new Set(capturedMonsters.map(m => m.species));
  const list = atelierOwnedOnly ? ALL_MONSTER_SPECIES.filter(s => ownedSet.has(s)) : ALL_MONSTER_SPECIES;

  if (!stampBuilderState.species || !list.includes(stampBuilderState.species)) {
    stampBuilderState.species = list.at(0) || '';
    stampBuilderState.sourceType = 'default';
    stampBuilderState.skinIdx = -1;
  }

  spListEl.innerHTML = list.map(sp => {
    const isSel = stampBuilderState.species === sp;
    return `
      <div class="skin-card ${isSel ? 'active' : ''}" onclick="setStampBuilderSpecies('${sp}')" style="padding:4px;">
        <div style="width:40px; height:40px; margin:0 auto; display:flex; align-items:center; justify-content:center;">${getDefaultMonsterVisualHtml(sp, 38)}</div>
        <div class="skin-label">${sp}</div>
      </div>
    `;
  }).join('');

  const sp = stampBuilderState.species;
  if (!sp) {
    if (step2El) step2El.style.display = 'none';
    return;
  }
  if (step2El) step2El.style.display = 'block';

  const skins = speciesSkins[sp]?.list || [];
  let srcHtml = `
    <div class="skin-card ${stampBuilderState.sourceType === 'default' ? 'active' : ''}" onclick="setStampBuilderSource('default', -1)" style="padding:4px;">
      <div style="width:42px; height:42px; margin:0 auto; display:flex; align-items:center; justify-content:center;">${getDefaultMonsterVisualHtml(sp, 40)}</div>
      <div class="skin-label">デフォルト</div>
    </div>
  `;
  skins.forEach((imgUrl, idx) => {
    const isSel = stampBuilderState.sourceType === 'skin' && stampBuilderState.skinIdx === idx;
    srcHtml += `
      <div class="skin-card ${isSel ? 'active' : ''}" onclick="setStampBuilderSource('skin', ${idx})" style="padding:4px;">
        <img src="${imgUrl}" style="width:42px; height:42px; object-fit:contain; margin:0 auto; display:block;">
        <div class="skin-label">スキン#${idx + 1}</div>
      </div>
    `;
  });
  srcListEl.innerHTML = srcHtml;

  if (previewEl) {
    if (stampBuilderState.previewImg) {
      previewEl.innerHTML = `<img src="${stampBuilderState.previewImg}" style="width:88px; height:88px; object-fit:contain; border-radius:8px; background:rgba(15,23,42,0.8); border:1px solid #10b981;">`;
    } else {
      const vis = getStampSelectedSourceVisual();
      previewEl.innerHTML = vis
        ? `<img src="${vis}" style="width:72px; height:72px; object-fit:contain; opacity:0.85;">`
        : `<div style="font-size:11px; color:#94a3b8;">プレビュー</div>`;
    }
  }
}

function renderStamps() {
  const grid = document.getElementById('stamp-gallery');
  if (!grid) return;
  const list = Array.isArray(aiStamps) ? aiStamps : [];
  if (list.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1; font-size:11px; color:#94a3b8; text-align:center; padding:8px;">生成したスタンプがここに並びます</div>';
    return;
  }
  grid.innerHTML = list.map((st, i) => `
    <div class="skin-card" style="padding:4px;" onclick="sendChatStamp(${i})">
      <button class="del-btn" onclick="event.stopPropagation(); deleteAiStamp(${i})" title="分解(+40GEM)">✕</button>
      <img src="${st.img}" alt="stamp" style="width:52px; height:52px; object-fit:contain; margin:0 auto; display:block;">
      <div class="skin-label">${escapeHtml(st.text || st.species || `スタンプ#${i + 1}`)}</div>
    </div>
  `).join('');
}

function deleteAiStamp(idx) {
  if (!confirm('このスタンプを分解して 40 GEM を獲得しますか？')) return;
  aiStamps.splice(idx, 1);
  gem += 40;
  renderStamps();
  updateUI();
  triggerAutoSave(true);
  showToast('スタンプを分解し +40 GEM を獲得しました！');
}
function flattenImageOnWhite(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width || 256;
      c.height = img.height || 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function composeStampWithCaption(imgDataUrl, text) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 320;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      const pad = 16;
      const drawH = text ? size - 68 : size - pad * 2;
      const scale = Math.min((size - pad * 2) / img.width, drawH / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, pad + (drawH - h) / 2, w, h);

      if (text) {
        ctx.font = 'bold 34px "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(text, size / 2, size - 10, size - 20);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, size / 2, size - 10, size - 20);
      }
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(imgDataUrl);
    img.src = imgDataUrl;
  });
}

function removeWhiteBackground(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const d = imgData.data;
      const w = c.width;
      const h = c.height;
      const visited = new Uint8Array(w * h);
      const stack = [];
      const isWhite = (idx) => d[idx * 4] > 232 && d[idx * 4 + 1] > 232 && d[idx * 4 + 2] > 232;

      for (let x = 0; x < w; x++) {
        if (isWhite(x)) stack.push(x);
        const b = (h - 1) * w + x;
        if (isWhite(b)) stack.push(b);
      }
      for (let y = 0; y < h; y++) {
        const l = y * w;
        if (isWhite(l)) stack.push(l);
        const r = y * w + (w - 1);
        if (isWhite(r)) stack.push(r);
      }
      while (stack.length > 0) {
        const idx = stack.pop();
        if (visited[idx]) continue;
        visited[idx] = 1;
        d[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0 && !visited[idx - 1] && isWhite(idx - 1)) stack.push(idx - 1);
        if (x < w - 1 && !visited[idx + 1] && isWhite(idx + 1)) stack.push(idx + 1);
        if (y > 0 && !visited[idx - w] && isWhite(idx - w)) stack.push(idx - w);
        if (y < h - 1 && !visited[idx + w] && isWhite(idx + w)) stack.push(idx + w);
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function optimizeImageAsset(dataUrl, maxDim = 384, quality = 0.88) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function createStampDirectlyFromExisting() {
  if (!stampBuilderState.species) return alert('先にモンスターを選択してください');
  const stampText = document.getElementById('stamp-text')?.value.trim() || '';
  const vis = getStampSelectedSourceVisual();
  if (!vis) return alert('ベース画像が見つかりません');
  let cleanImg = String(vis).startsWith('data:image') ? vis : await flattenImageOnWhite(vis);
  cleanImg = await removeWhiteBackground(cleanImg);
  let finalStamp = await composeStampWithCaption(cleanImg, stampText);
  finalStamp = await optimizeImageAsset(finalStamp, 384, 0.88);
  stampBuilderState.previewImg = finalStamp;
  renderStampBuilderUI();
  if (!Array.isArray(aiStamps)) aiStamps = [];
  aiStamps.push({ img: finalStamp, text: stampText || stampBuilderState.species, species: stampBuilderState.species });
  renderStamps();
  updateUI();
  triggerAutoSave(true);
  showToast('既存画像からスタンプを作成しました！');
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
