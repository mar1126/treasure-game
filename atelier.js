// ==========================================
// 11. AIアトリエ・スキン・背景・スタンプ・マイページ設定
// ==========================================
let currentAtelierTab = 'monster';
let currentAtelierPreview = null;
let currentEditImg = null;
let currentEditLabel = '';
let atelierSpeciesFilter = 'all';

function setAtelierTab(tab) {
  currentAtelierTab = tab;
  currentAtelierPreview = null;
  currentEditImg = null;
  currentEditLabel = '';
  renderAtelier();
}

function setAtelierSpeciesFilter(f) {
  atelierSpeciesFilter = f;
  renderAtelier();
}

function selectImageForEdit(imgUrl, label) {
  currentEditImg = imgUrl;
  currentEditLabel = label;
  currentAtelierPreview = null;
  renderAtelier();
  const container = document.getElementById('atelier-content');
  if (container) container.scrollIntoView({ behavior: 'smooth' });
}

function clearEditImage() {
  currentEditImg = null;
  currentEditLabel = '';
  renderAtelier();
}

function openMonsterSkinModal(species) {
  const modal = document.getElementById('monster-skin-modal');
  const titleEl = document.getElementById('skin-modal-title');
  const gridEl = document.getElementById('skin-modal-grid');
  if (!modal || !titleEl || !gridEl) return;

  titleEl.textContent = `🎨 ${species} のスキン変更`;
  const skins = (gameState.customSkins || []).filter(s => s.species === species);
  const currentSkin = (gameState.equippedSkins || {})[species];

  let html = `
    <div onclick="equipMonsterSkin('${species}', null)" style="background:rgba(15,23,42,0.8); border:2px solid ${!currentSkin ? '#10b981' : '#334155'}; border-radius:10px; padding:8px; text-align:center; cursor:pointer; display:flex; flex-direction:column; align-items:center;">
      <div style="width:68px; height:68px; display:flex; align-items:center; justify-content:center; margin-bottom:4px;">
        ${getMonsterAvatarHtml(species, 64, true)}
      </div>
      <div style="font-size:10px; font-weight:bold; color:${!currentSkin ? '#34d399' : '#cbd5e1'};">デフォルト</div>
      ${!currentSkin ? '<div style="font-size:9px; color:#10b981; margin-top:2px;">装備中</div>' : ''}
    </div>
  `;

  skins.forEach(s => {
    const isEq = currentSkin === s.image;
    html += `
      <div onclick="equipMonsterSkin('${species}', '${s.id}')" style="background:rgba(15,23,42,0.8); border:2px solid ${isEq ? '#10b981' : '#334155'}; border-radius:10px; padding:8px; text-align:center; cursor:pointer; display:flex; flex-direction:column; align-items:center;">
        <img src="${s.image}" style="width:68px; height:68px; object-fit:contain; border-radius:6px; margin-bottom:4px;">
        <div style="font-size:10px; color:#f8fafc; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; width:100%;">${escapeHtml(s.prompt)}</div>
        ${isEq ? '<div style="font-size:9px; color:#10b981; margin-top:2px;">装備中</div>' : ''}
      </div>
    `;
  });

  gridEl.innerHTML = html;
  modal.style.display = 'flex';
}

function closeMonsterSkinModal() {
  const modal = document.getElementById('monster-skin-modal');
  if (modal) modal.style.display = 'none';
}

function equipMonsterSkin(species, skinId) {
  if (!gameState.equippedSkins) gameState.equippedSkins = {};
  if (!skinId) {
    delete gameState.equippedSkins[species];
  } else {
    const skin = (gameState.customSkins || []).find(s => s.id === skinId);
    if (skin) gameState.equippedSkins[species] = skin.image;
  }
  saveGame();
  closeMonsterSkinModal();
  if (typeof renderParty === 'function') renderParty();
  if (typeof updateUI === 'function') updateUI();
  renderAtelier();
}
function deleteCustomAsset(type, id) {
  if (!confirm('このカスタムデータを削除しますか？')) return;
  if (type === 'monster') {
    const target = (gameState.customSkins || []).find(s => s.id === id);
    if (target && gameState.equippedSkins && gameState.equippedSkins[target.species] === target.image) {
      delete gameState.equippedSkins[target.species];
    }
    gameState.customSkins = (gameState.customSkins || []).filter(s => s.id !== id);
  } else if (type === 'bg') {
    const target = (gameState.customBgs || []).find(b => b.id === id);
    if (target && gameState.equippedBg === target.image) {
      gameState.equippedBg = null;
      if (typeof applyBattleBackground === 'function') applyBattleBackground();
    }
    gameState.customBgs = (gameState.customBgs || []).filter(b => b.id !== id);
  } else if (type === 'stamp') {
    gameState.customStamps = (gameState.customStamps || []).filter(s => s.id !== id);
  }
  saveGame();
  renderAtelier();
}

function equipCustomBg(id) {
  if (!id) {
    gameState.equippedBg = null;
  } else {
    const bg = (gameState.customBgs || []).find(b => b.id === id);
    if (bg) gameState.equippedBg = bg.image;
  }
  saveGame();
  if (typeof applyBattleBackground === 'function') applyBattleBackground();
  renderAtelier();
}

function saveAtelierPreview() {
  if (!currentAtelierPreview) return;
  const item = {
    id: 'art_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    species: currentAtelierPreview.species,
    prompt: currentAtelierPreview.prompt,
    stamp_text: currentAtelierPreview.stamp_text || '',
    image: currentAtelierPreview.image,
    createdAt: Date.now()
  };

  if (currentAtelierPreview.type === 'monster') {
    if (!gameState.customSkins) gameState.customSkins = [];
    gameState.customSkins.unshift(item);
    if (!gameState.equippedSkins) gameState.equippedSkins = {};
    gameState.equippedSkins[item.species] = item.image;
    alert(`✨ ${item.species} のスキンを保存し、装備しました！`);
  } else if (currentAtelierPreview.type === 'bg') {
    if (!gameState.customBgs) gameState.customBgs = [];
    gameState.customBgs.unshift(item);
    gameState.equippedBg = item.image;
    if (typeof applyBattleBackground === 'function') applyBattleBackground();
    alert('✨ カスタム背景を保存し、適用しました！');
  } else if (currentAtelierPreview.type === 'stamp') {
    if (!gameState.customStamps) gameState.customStamps = [];
    gameState.customStamps.unshift(item);
    alert('✨ カスタムスタンプを保存しました！チャットで使用できます。');
  }

  currentAtelierPreview = null;
  currentEditImg = null;
  currentEditLabel = '';
  saveGame();
  if (typeof updateUI === 'function') updateUI();
  renderAtelier();
}

async function shareAtelierAsset(type, id) {
  let item = null;
  if (type === 'monster') item = (gameState.customSkins || []).find(s => s.id === id);
  else if (type === 'bg') item = (gameState.customBgs || []).find(b => b.id === id);
  else if (type === 'stamp') item = (gameState.customStamps || []).find(s => s.id === id);

  if (!item) return alert('データが見つかりません');
  if (!confirm('この作品を「みんなの広場（グローバルギャラリー）」に公開しますか？\n※公開すると他のプレイヤーも閲覧・ダウンロードできるようになります。')) return;

  try {
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'publish',
        user_id: gameState.userId,
        user_name: gameState.playerName || '名無しの冒険者',
        type,
        species: item.species || '',
        prompt: item.prompt || '',
        stamp_text: item.stamp_text || '',
        image: item.image
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || '公開エラー');
    alert('🎉 みんなの広場に公開しました！');
  } catch (e) {
    alert('公開失敗: ' + e.message);
  }
}

function renderMypage() {
  const container = document.getElementById('mypage-content');
  if (!container) return;

  const ownedCount = (gameState.ownedMonsters || []).length;
  const totalSpecies = Object.keys(MONSTER_MASTER).length;
  const discoveredCount = (gameState.discoveredSpecies || []).length;
  const skinCount = (gameState.customSkins || []).length;
  const bgCount = (gameState.customBgs || []).length;
  const stampCount = (gameState.customStamps || []).length;

  container.innerHTML = `
    <div style="background:rgba(15,23,42,0.8); border:1px solid #334155; border-radius:12px; padding:14px; margin-bottom:12px;">
      <div style="font-size:13px; font-weight:bold; color:#38bdf8; margin-bottom:8px;">👤 冒険者プロフィール</div>
      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <input id="mypage-name-input" type="text" maxlength="16" value="${escapeHtml(gameState.playerName || '')}" placeholder="プレイヤー名" style="flex:1; padding:8px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:12px;">
        <button onclick="savePlayerName()" style="padding:8px 14px; background:#0284c7; color:white; border:none; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">変更</button>
      </div>
      <div style="font-size:11px; color:#94a3b8;">ユーザーID: <code style="color:#cbd5e1;">${escapeHtml(gameState.userId || '未発行')}</code></div>
    </div>

    <div style="background:rgba(15,23,42,0.8); border:1px solid #334155; border-radius:12px; padding:14px; margin-bottom:12px;">
      <div style="font-size:13px; font-weight:bold; color:#34d399; margin-bottom:8px;">📊 プレイ実績</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:12px; color:#e2e8f0;">
        <div style="background:#0f172a; padding:8px; border-radius:8px;">図鑑発見数: <strong>${discoveredCount} / ${totalSpecies}</strong></div>
        <div style="background:#0f172a; padding:8px; border-radius:8px;">所持モンスター: <strong>${ownedCount}体</strong></div>
        <div style="background:#0f172a; padding:8px; border-radius:8px;">作成スキン: <strong>${skinCount}個</strong></div>
        <div style="background:#0f172a; padding:8px; border-radius:8px;">作成背景/スタンプ: <strong>${bgCount + stampCount}個</strong></div>
      </div>
    </div>
  `;
}

function savePlayerName() {
  const inp = document.getElementById('mypage-name-input');
  if (!inp) return;
  const name = inp.value.trim().slice(0, 16);
  if (!name) return alert('プレイヤー名を入力してください');
  gameState.playerName = name;
  saveGame();
  if (typeof updateUI === 'function') updateUI();
  renderMypage();
  alert('プレイヤー名を更新しました！');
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

      const isBg = (idx) => {
        const r = data[idx * 4], g = data[idx * 4 + 1], b = data[idx * 4 + 2];
        return r > 232 && g > 232 && b > 232;
      };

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

function updateAtelierPromptLimit() {
  const chk = document.getElementById('chk-long-prompt');
  const ta = document.getElementById('atelier-prompt');
  const cnt = document.getElementById('atelier-prompt-count');
  const btn = document.getElementById('btn-atelier-gen');
  if (!ta) return;

  const isLong = chk ? chk.checked : false;
  const maxLen = isLong ? 500 : 200;
  ta.maxLength = maxLen;
  if (ta.value.length > maxLen) ta.value = ta.value.slice(0, maxLen);

  if (cnt) cnt.textContent = `${ta.value.length} / ${maxLen}文字`;
  if (btn && !btn.disabled) {
    const cost = isLong ? 250 : 200;
    const label = currentAtelierTab === 'monster' ? 'スキンを生成' : (currentAtelierTab === 'bg' ? '背景を生成' : 'スタンプを生成');
    btn.textContent = `${label}（${cost} GEM）`;
  }
}

function renderAtelier() {
  const container = document.getElementById('atelier-content');
  if (!container) return;

  const tabBtnStyle = (tab) => currentAtelierTab === tab
    ? 'background:linear-gradient(135deg,#059669,#10b981); color:white; border:none; font-weight:bold;'
    : 'background:rgba(15,23,42,0.8); color:#94a3b8; border:1px solid #334155;';

  let html = `
    <div style="display:flex; gap:6px; margin-bottom:12px;">
      <button onclick="setAtelierTab('monster')" style="flex:1; padding:8px 4px; border-radius:8px; font-size:11px; cursor:pointer; ${tabBtnStyle('monster')}">🎨 スキン</button>
      <button onclick="setAtelierTab('bg')" style="flex:1; padding:8px 4px; border-radius:8px; font-size:11px; cursor:pointer; ${tabBtnStyle('bg')}">🖼️ 背景</button>
      <button onclick="setAtelierTab('stamp')" style="flex:1; padding:8px 4px; border-radius:8px; font-size:11px; cursor:pointer; ${tabBtnStyle('stamp')}">💬 スタンプ</button>
      <button onclick="setAtelierTab('gallery')" style="flex:1; padding:8px 4px; border-radius:8px; font-size:11px; cursor:pointer; ${tabBtnStyle('gallery')}">🌐 みんなの広場</button>
    </div>
  `;

  if (currentAtelierTab === 'gallery') {
    html += `
      <div style="background:rgba(15,23,42,0.7); border:1px solid #334155; border-radius:10px; padding:12px; text-align:center;">
        <div style="font-size:12px; color:#cbd5e1; margin-bottom:8px;">他のプレイヤーが公開したスキン・背景・スタンプをダウンロードできます！</div>
        <button onclick="openGlobalGalleryModal('all')" style="width:100%; padding:10px; background:linear-gradient(135deg,#0284c7,#0ea5e9); color:white; border:none; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">🌐 みんなの広場を開く</button>
      </div>
    `;
    container.innerHTML = html;
    return;
  }

  const allSpecies = Object.keys(MONSTER_MASTER);
  const ownedSet = new Set((gameState.ownedMonsters || []).map(m => m.species));
  const filteredSpecies = atelierSpeciesFilter === 'owned'
    ? allSpecies.filter(sp => ownedSet.has(sp))
    : allSpecies;

  const curVal = document.getElementById('atelier-species')?.value || '';
  const selectedSpecies = filteredSpecies.includes(curVal)
    ? curVal
    : (filteredSpecies.at(0) || allSpecies.at(0) || '');

  html += `<div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:12px; padding:12px; margin-bottom:12px;">`;

  if (currentEditImg) {
    html += `
      <div style="background:rgba(2,132,199,0.15); border:1px solid #0284c7; border-radius:8px; padding:8px; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <img src="${currentEditImg}" style="width:42px; height:42px; object-fit:contain; border-radius:6px; background:#0f172a;">
          <div style="font-size:11px; color:#7dd3fc;"><strong>リメイク元選択中:</strong> ${escapeHtml(currentEditLabel)}</div>
        </div>
        <button onclick="clearEditImage()" style="background:#334155; color:#e2e8f0; border:none; border-radius:6px; padding:4px 8px; font-size:10px; cursor:pointer;">解除</button>
      </div>
    `;
  }
  if (currentAtelierTab === 'monster' || currentAtelierTab === 'stamp') {
    html += `
      <div style="margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <label style="font-size:11px; color:#94a3b8; font-weight:bold;">対象モンスター種族</label>
          <div style="display:flex; gap:4px;">
            <button onclick="setAtelierSpeciesFilter('all')" style="padding:2px 6px; font-size:10px; border-radius:4px; cursor:pointer; ${atelierSpeciesFilter === 'all' ? 'background:#10b981; color:white; border:none;' : 'background:#1e293b; color:#94a3b8; border:1px solid #334155;'}">全種族</button>
            <button onclick="setAtelierSpeciesFilter('owned')" style="padding:2px 6px; font-size:10px; border-radius:4px; cursor:pointer; ${atelierSpeciesFilter === 'owned' ? 'background:#10b981; color:white; border:none;' : 'background:#1e293b; color:#94a3b8; border:1px solid #334155;'}">所持のみ</button>
          </div>
        </div>
        <select id="atelier-species" style="width:100%; padding:8px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:12px;">
          ${filteredSpecies.map(sp => `<option value="${sp}" ${sp === selectedSpecies ? 'selected' : ''}>${sp}</option>`).join('')}
        </select>
      </div>
    `;
  }

  if (currentAtelierTab === 'stamp') {
    html += `
      <div style="margin-bottom:10px;">
        <label style="display:block; font-size:11px; color:#94a3b8; font-weight:bold; margin-bottom:4px;">スタンプ文字・セリフ（任意・20文字まで）</label>
        <input id="atelier-stamp-text" type="text" maxlength="20" placeholder="例: よろしく！ / ありがとう！ / おつかれ！" style="width:100%; padding:8px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:12px; box-sizing:border-box;">
      </div>
    `;
  }

  const placeholderText = currentAtelierTab === 'monster'
    ? '例: 桜の花びらをまとった和風の姿、笑顔（空欄なら種族そのまま生成）'
    : (currentAtelierTab === 'bg'
      ? '例: 満月の夜に桜が舞う幻想的な和風神社、アニメ背景'
      : '例: 元気いっぱいに手を振るデフォルメキャラ');

  html += `
    <div style="margin-bottom:8px;">
      <label style="display:block; font-size:11px; color:#94a3b8; font-weight:bold; margin-bottom:4px;">デザイン指示（日本語OK・Animagine XL 4.0 でアニメ調描画）</label>
      <textarea id="atelier-prompt" rows="3" maxlength="200" oninput="updateAtelierPromptLimit()" placeholder="${placeholderText}" style="width:100%; padding:8px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:12px; box-sizing:border-box; resize:vertical;"></textarea>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
        <label style="font-size:11px; color:#cbd5e1; display:flex; align-items:center; gap:4px; cursor:pointer;">
          <input id="chk-long-prompt" type="checkbox" onchange="updateAtelierPromptLimit()"> 長文プロンプト拡張（500文字 / 250 GEM）
        </label>
        <span id="atelier-prompt-count" style="font-size:10px; color:#94a3b8;">0 / 200文字</span>
      </div>
    </div>

    <button id="btn-atelier-gen" onclick="generateAI('${currentAtelierTab}')" style="width:100%; padding:11px; background:linear-gradient(135deg,#059669,#10b981); color:white; border:none; border-radius:8px; font-weight:bold; font-size:13px; cursor:pointer;">
      ${currentAtelierTab === 'monster' ? 'スキンを生成（200 GEM）' : (currentAtelierTab === 'bg' ? '背景を生成（200 GEM）' : 'スタンプを生成（200 GEM）')}
    </button>
  </div>`;

  if (currentAtelierPreview) {
    html += `
      <div style="background:rgba(16,185,129,0.12); border:2px solid #10b981; border-radius:12px; padding:12px; margin-bottom:12px; text-align:center;">
        <div style="font-size:12px; font-weight:bold; color:#34d399; margin-bottom:8px;">✨ 生成プレビュー（まだ保存されていません）</div>
        <div style="background:repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%) 50% / 16px 16px; border-radius:8px; padding:8px; display:inline-block; margin-bottom:10px;">
          <img src="${currentAtelierPreview.image}" style="max-width:220px; max-height:220px; object-fit:contain; border-radius:6px; display:block;">
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-bottom:10px;">対象: <strong>${escapeHtml(currentAtelierPreview.species)}</strong> / ${escapeHtml(currentAtelierPreview.prompt)}</div>
        <div style="display:flex; gap:8px;">
          <button onclick="saveAtelierPreview()" style="flex:2; padding:10px; background:linear-gradient(135deg,#059669,#10b981); color:white; border:none; border-radius:8px; font-weight:bold; font-size:12px; cursor:pointer;">💾 保存して装備する</button>
          <button onclick="currentAtelierPreview=null; renderAtelier();" style="flex:1; padding:10px; background:#334155; color:#e2e8f0; border:none; border-radius:8px; font-size:12px; cursor:pointer;">破棄</button>
        </div>
      </div>
    `;
  }
  if (currentAtelierTab === 'monster') {
    const skins = gameState.customSkins || [];
    html += `<div style="font-size:12px; font-weight:bold; color:#f8fafc; margin-bottom:8px;">📦 保存済みモンスタースキン（${skins.length}件）</div>`;
    if (skins.length === 0) {
      html += `<div style="font-size:11px; color:#64748b; text-align:center; padding:16px;">まだカスタムスキンがありません</div>`;
    } else {
      html += `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(135px, 1fr)); gap:8px;">`;
      skins.forEach(s => {
        const isEq = (gameState.equippedSkins || {})[s.species] === s.image;
        html += `
          <div style="background:rgba(15,23,42,0.8); border:1px solid ${isEq ? '#10b981' : '#334155'}; border-radius:10px; padding:8px; text-align:center;">
            <img src="${s.image}" style="width:76px; height:76px; object-fit:contain; border-radius:6px; margin-bottom:4px;">
            <div style="font-size:11px; font-weight:bold; color:#38bdf8;">${escapeHtml(s.species)}</div>
            <div style="font-size:10px; color:#94a3b8; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-bottom:6px;">${escapeHtml(s.prompt)}</div>
            <div style="display:flex; gap:4px; margin-bottom:4px;">
              <button onclick="equipMonsterSkin('${s.species}', '${isEq ? '' : s.id}')" style="flex:1; padding:4px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:${isEq ? '#059669' : '#334155'}; color:white;">${isEq ? '装備中' : '装備'}</button>
              <button onclick="shareAtelierAsset('monster', '${s.id}')" style="padding:4px 6px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#0284c7; color:white;">🌐</button>
              <button onclick="deleteCustomAsset('monster', '${s.id}')" style="padding:4px 6px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#991b1b; color:white;">🗑️</button>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    }
  } else if (currentAtelierTab === 'bg') {
    const bgs = gameState.customBgs || [];
    html += `<div style="font-size:12px; font-weight:bold; color:#f8fafc; margin-bottom:8px;">🖼️ 保存済みカスタム背景（${bgs.length}件）</div>`;
    html += `<div style="margin-bottom:8px;"><button onclick="equipCustomBg(null)" style="padding:6px 10px; font-size:11px; border-radius:6px; border:1px solid #475569; background:${!gameState.equippedBg ? '#059669' : '#1e293b'}; color:white; cursor:pointer;">デフォルト背景に戻す</button></div>`;
    if (bgs.length === 0) {
      html += `<div style="font-size:11px; color:#64748b; text-align:center; padding:16px;">まだカスタム背景がありません</div>`;
    } else {
      html += `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(145px, 1fr)); gap:8px;">`;
      bgs.forEach(b => {
        const isEq = gameState.equippedBg === b.image;
        html += `
          <div style="background:rgba(15,23,42,0.8); border:1px solid ${isEq ? '#10b981' : '#334155'}; border-radius:10px; padding:8px; text-align:center;">
            <img src="${b.image}" style="width:100%; height:72px; object-fit:cover; border-radius:6px; margin-bottom:4px;">
            <div style="font-size:10px; color:#cbd5e1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-bottom:6px;">${escapeHtml(b.prompt)}</div>
            <div style="display:flex; gap:4px;">
              <button onclick="equipCustomBg('${isEq ? '' : b.id}')" style="flex:1; padding:4px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:${isEq ? '#059669' : '#334155'}; color:white;">${isEq ? '適用中' : '適用'}</button>
              <button onclick="shareAtelierAsset('bg', '${b.id}')" style="padding:4px 6px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#0284c7; color:white;">🌐</button>
              <button onclick="deleteCustomAsset('bg', '${b.id}')" style="padding:4px 6px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#991b1b; color:white;">🗑️</button>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    }
  } else if (currentAtelierTab === 'stamp') {
    const stamps = gameState.customStamps || [];
    html += `<div style="font-size:12px; font-weight:bold; color:#f8fafc; margin-bottom:8px;">💬 保存済みカスタムスタンプ（${stamps.length}件）</div>`;
    if (stamps.length === 0) {
      html += `<div style="font-size:11px; color:#64748b; text-align:center; padding:16px;">まだカスタムスタンプがありません</div>`;
    } else {
      html += `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px;">`;
      stamps.forEach(st => {
        html += `
          <div style="background:rgba(15,23,42,0.8); border:1px solid #334155; border-radius:10px; padding:8px; text-align:center;">
            <img src="${st.image}" style="width:68px; height:68px; object-fit:contain; border-radius:6px; margin-bottom:4px;">
            <div style="font-size:10px; color:#f8fafc; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-bottom:6px;">${escapeHtml(st.stamp_text || st.prompt)}</div>
            <div style="display:flex; gap:4px;">
              <button onclick="shareAtelierAsset('stamp', '${st.id}')" style="flex:1; padding:4px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#0284c7; color:white;">🌐 公開</button>
              <button onclick="deleteCustomAsset('stamp', '${st.id}')" style="padding:4px 6px; font-size:10px; border-radius:4px; border:none; cursor:pointer; background:#991b1b; color:white;">🗑️</button>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    }
  }

  container.innerHTML = html;
}
async function generateAI(type) {
  const btn = document.getElementById('btn-atelier-gen');
  const isLong = document.getElementById('chk-long-prompt')?.checked;
  const cost = isLong ? 250 : 200;

  if (gameState.gems < cost) return alert(`ジェムが不足しています（必要: ${cost} GEM）`);

  const species = type === 'bg' ? '' : (document.getElementById('atelier-species')?.value || '');
  const prompt = document.getElementById('atelier-prompt')?.value.trim() || '';
  const stampText = type === 'stamp' ? (document.getElementById('atelier-stamp-text')?.value.trim() || '') : '';
  const sourceImg = currentEditImg || '';

  if (type === 'monster' && !species) {
    return alert('対象のモンスター種族を選択してください！');
  }
  if (type === 'bg' && !prompt && !sourceImg) {
    return alert('背景のイメージを入力するか、元にする背景を選択してください！');
  }

  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ アニメAIへリクエスト送信中...';
  }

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
      throw new Error(`サーバー応答エラー (HTTP ${res.status}): 通信がタイムアウトしたかHTMLが返却されました`);
    }
    if (!res.ok || data.error) {
      throw new Error(data.error || `生成エラー (HTTP ${res.status})`);
    }
    return data;
  };

  try {
    let startData = null;

    for (let wakeAttempt = 1; wakeAttempt <= 6; wakeAttempt++) {
      startData = await postGenerate({
        step: 'start',
        type,
        species,
        prompt,
        stamp_text: stampText,
        source_img: sourceImg
      });

      if (startData.status !== 'waking') break;
      if (btn) btn.textContent = `⏳ アニメAI起動中...（${wakeAttempt * 4}秒経過）`;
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
        if (btn) btn.textContent = `🎨 ${startData.message || 'Animagine XL 4.0 描画中...'}（${elapsed}秒）`;

        const pollData = await postGenerate({
          step: 'poll',
          sessionHash: startData.sessionHash
        });

        if (pollData.status === 'done' && pollData.image) {
          finalImage = pollData.image;
          break;
        }
        if (pollData.message) {
          startData.message = pollData.message;
        }
      }
    }

    if (!finalImage) {
      throw new Error('描画がタイムアウトしました（混雑中の可能性があります）。少し待ってから再試行してください。');
    }

    gameState.gems -= cost;
    const processedImg = type === 'bg' ? finalImage : await removeWhiteBackground(finalImage);

    currentAtelierPreview = {
      type,
      species: type === 'bg' ? '背景' : species,
      prompt: prompt || (type === 'stamp' ? stampText : 'デフォルト'),
      stamp_text: stampText,
      image: processedImg
    };

    if (typeof updateUI === 'function') updateUI();
    renderAtelier();

  } catch (e) {
    alert('生成エラー: ' + (e && e.message ? e.message : e));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText || `生成する（${cost} GEM）`;
    }
  }
}
