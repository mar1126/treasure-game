// アトリエ・AIスキン・AI背景・AIスタンプ・公式デフォルト更新＆分解抹消機能 (atelier.js)
let atelierSubTab = 'skin';
let atelierSelectedSpecies = 'スライム';
let isGeneratingAsset = false;

const STAMP_CANDIDATES = [
  'よろしく！', 'ありがとう！', 'おめでとう！', 'おつかれさま！',
  '神引き！', 'やったー！', 'すごい！', 'ナイス！',
  'おはよう！', 'おやすみ！', 'ファイト！', '助けて！',
  '了解！', 'ごめんね！', 'わくわく！', '最高！'
];
let selectedStampText = 'よろしく！';

let iconConfig = { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 };
let iconDragState = { active: false, startX: 0, startY: 0, origX: 0, origY: 0 };

let officialMonCache = [];
let officialBgCache = [];

function getAllUnlockedSpeciesList() {
  const all = [
    ...(typeof MONSTERS !== 'undefined' && Array.isArray(MONSTERS) ? MONSTERS : []),
    ...(typeof ULTRA_RARE_MONSTERS !== 'undefined' && Array.isArray(ULTRA_RARE_MONSTERS) ? ULTRA_RARE_MONSTERS : []),
    ...(typeof SECRET_MONSTERS !== 'undefined' && Array.isArray(SECRET_MONSTERS) ? SECRET_MONSTERS : []),
    ...(typeof captured !== 'undefined' && Array.isArray(captured) ? captured : []),
    ...(typeof party !== 'undefined' && Array.isArray(party) ? party.filter(Boolean) : [])
  ];
  const map = new Map();
  all.forEach(m => {
    if (m && m.name) {
      if (!map.has(m.name)) {
        const spData = typeof getSpeciesData === 'function' ? getSpeciesData(m.name) : m;
        map.set(m.name, spData || m);
      }
    }
  });
  if (typeof speciesSkins === 'object' && speciesSkins) {
    Object.keys(speciesSkins).forEach(spName => {
      if (spName && !map.has(spName)) {
        const spData = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, img: '', elem: '無', desc: '' };
        map.set(spName, spData || { name: spName, img: '', elem: '無', desc: '' });
      }
    });
  }
  return Array.from(map.values());
}

function findAtelierSpeciesSelectElements() {
  const found = new Set();
  ['atelier-species-select', 'skin-species-select', 'stamp-species-select'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.tagName === 'SELECT') found.add(el);
  });

  document.querySelectorAll('select').forEach(sel => {
    if (sel.id === 'icon-species-select' || sel.id === 'icon-bg-select') return;
    const hasSlime = Array.from(sel.options).some(o => o.value === 'スライム' || (o.textContent || '').trim() === 'スライム');
    if (hasSlime) found.add(sel);
  });
  return Array.from(found);
}

function getSelectedAtelierSpecies() {
  const sels = findAtelierSpeciesSelectElements();
  for (const sel of sels) {
    if (sel && sel.value) {
      atelierSelectedSpecies = sel.value;
      break;
    }
  }
  return atelierSelectedSpecies || 'スライム';
}

function populateAtelierSpeciesSelects() {
  const list = getAllUnlockedSpeciesList();
  if (!list || list.length === 0) return;

  const sels = findAtelierSpeciesSelectElements();
  if (sels.length === 0) return;

  const currentSp = getSelectedAtelierSpecies();
  const optionsHtml = list.map(m => {
    const cnt = (typeof speciesSkins === 'object' && speciesSkins[m.name]?.list) ? speciesSkins[m.name].list.length : 0;
    const suffix = cnt > 0 ? ` (スキン${cnt}種)` : '';
    return `<option value="${m.name}" ${m.name === currentSp ? 'selected' : ''}>${m.name}${suffix}</option>`;
  }).join('');

  sels.forEach(el => {
    if (el.options.length !== list.length || el._lastSkinsSignature !== optionsHtml.length) {
      el.innerHTML = optionsHtml;
      el._lastSkinsSignature = optionsHtml.length;
    }
    if (list.some(m => m.name === currentSp)) {
      el.value = currentSp;
    }
    if (!el._atelierBound) {
      el._atelierBound = true;
      el.addEventListener('change', (e) => {
        atelierSelectedSpecies = e.target.value;
        renderAtelierSkinView();
        renderAtelierStampView();
      });
    }
  });
}

function switchAtelierSubTab(sub) {
  atelierSubTab = sub;
  ['skin', 'bg', 'stamp', 'icon'].forEach(k => {
    const btn = document.getElementById('asub-' + k);
    if (btn) btn.classList.toggle('active', k === sub);
    const panel = document.getElementById('atelier-panel-' + k);
    if (panel) panel.style.display = (k === sub) ? 'block' : 'none';
  });
  populateAtelierSpeciesSelects();
  if (sub === 'skin') renderAtelierSkinView();
  if (sub === 'bg') renderAtelierBgView();
  if (sub === 'stamp') renderAtelierStampView();
  if (sub === 'icon') renderAtelierIconView();
}

function openSpeciesSelectModal() {
  let modal = document.getElementById('species-select-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'species-select-modal';
    modal.className = 'modal-overlay';
    modal.style.zIndex = '1150';
    modal.onclick = closeSpeciesSelectModal;
    document.body.appendChild(modal);
  }
  const list = getAllUnlockedSpeciesList();
  modal.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()" style="max-width:410px;border-color:#80cbc4;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <b style="font-size:15px;color:#00695c;">🎨 モンスター種族を選択</b>
        <button onclick="closeSpeciesSelectModal()" style="border:none;background:none;font-size:18px;cursor:pointer;color:#78909c;">✕</button>
      </div>
      <input type="text" id="species-search-input" class="input-box" placeholder="モンスター名で検索..." oninput="filterSpeciesGrid(this.value)" style="margin-bottom:8px;">
      <div id="species-select-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:360px;overflow-y:auto;padding:2px;">
        ${list.map(m => {
          const skinUrl = typeof getActiveSpeciesSkin === 'function' ? getActiveSpeciesSkin(m.name) : m.img;
          const cnt = (speciesSkins[m.name]?.list || []).length;
          const isSel = atelierSelectedSpecies === m.name;
          return `<div class="species-pick-card" data-name="${m.name}" onclick="selectAtelierSpecies('${m.name}')" style="border:2px solid ${isSel ? '#00897b' : '#e0f2f1'};background:${isSel ? '#e0f2f1' : '#fff'};border-radius:10px;padding:6px 4px;text-align:center;cursor:pointer;position:relative;">
            ${cnt > 0 ? `<span style="position:absolute;top:2px;right:3px;background:#7e57c2;color:#fff;font-size:8px;padding:1px 4px;border-radius:6px;font-weight:bold;">${cnt}</span>` : ''}
            <img src="${skinUrl}" style="width:42px;height:42px;object-fit:contain;margin:0 auto 2px;display:block;">
            <div style="font-size:9px;font-weight:bold;color:#263238;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.name}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
  `;
  modal.style.display = 'flex';
}

function filterSpeciesGrid(q) {
  const query = (q || '').trim();
  document.querySelectorAll('#species-select-grid .species-pick-card').forEach(el => {
    const name = el.getAttribute('data-name') || '';
    el.style.display = (!query || name.includes(query)) ? 'block' : 'none';
  });
}

function closeSpeciesSelectModal() {
  const modal = document.getElementById('species-select-modal');
  if (modal) modal.style.display = 'none';
}

function selectAtelierSpecies(name) {
  atelierSelectedSpecies = name;
  populateAtelierSpeciesSelects();
  closeSpeciesSelectModal();
  renderAtelierSkinView();
  renderAtelierStampView();
}

function findOrCreateSkinGalleryElement() {
  let gallery = document.getElementById('atelier-skin-gallery') || document.getElementById('skin-gallery');
  if (gallery) return gallery;

  const genBtn = document.getElementById('btn-gen-skin') || Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('スキンを生成'));
  if (genBtn && genBtn.parentElement) {
    gallery = document.createElement('div');
    gallery.id = 'atelier-skin-gallery';
    gallery.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px;';
    genBtn.parentElement.appendChild(gallery);
    return gallery;
  }
  return null;
}

function renderAtelierSkinView() {
  populateAtelierSpeciesSelects();
  const spName = getSelectedAtelierSpecies();
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, img: '', elem: '無', desc: '' };
  const entry = (typeof speciesSkins === 'object' && speciesSkins[spName]) ? speciesSkins[spName] : { list: [], activeIdx: -1 };
  const activeUrl = (entry.activeIdx >= 0 && entry.list[entry.activeIdx])
    ? (typeof entry.list[entry.activeIdx] === 'string' ? entry.list[entry.activeIdx] : entry.list[entry.activeIdx].img)
    : sp.img;

  const pickerBtn = document.getElementById('selected-species-preview-btn');
  if (pickerBtn) {
    pickerBtn.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;text-align:left;">
        <img src="${activeUrl}" style="width:44px;height:44px;object-fit:contain;background:#fff;border-radius:8px;border:1px solid #b2dfdb;padding:2px;">
        <div>
          <div style="font-size:13px;font-weight:bold;color:#00695c;">${sp.name} <span class="badge-elem" style="background:${typeof ELEM_COLOR !== 'undefined' ? ELEM_COLOR[sp.elem] : '#78909c'};font-size:9px;">${sp.elem}</span></div>
          <div style="font-size:10px;color:#546e7a;">タップして種族を変更（全${getAllUnlockedSpeciesList().length}種）</div>
        </div>
      </div>
      <span style="font-size:12px;font-weight:bold;color:#00897b;">変更 ▼</span>
    `;
  }

  const gallery = findOrCreateSkinGalleryElement();
  if (!gallery) return;

  let html = `
    <div onclick="equipSpeciesSkin('${spName}', -1)" style="border:2px solid ${entry.activeIdx === -1 ? '#00897b' : '#e0e0e0'};background:${entry.activeIdx === -1 ? '#e0f2f1' : '#fafafa'};border-radius:10px;padding:6px;text-align:center;cursor:pointer;position:relative;">
      ${entry.activeIdx === -1 ? '<span style="position:absolute;top:3px;left:3px;background:#00897b;color:#fff;font-size:8px;padding:1px 5px;border-radius:6px;font-weight:bold;">適用中</span>' : ''}
      <img src="${sp.img}" style="width:60px;height:60px;object-fit:contain;margin:2px auto;display:block;">
      <div style="font-size:10px;font-weight:bold;color:#37474f;">デフォルト姿</div>
      <div style="font-size:9px;color:#78909c;">初期グラフィック</div>
    </div>
  `;

  (entry.list || []).forEach((item, idx) => {
    const imgUrl = typeof item === 'string' ? item : item.img;
    const promptTxt = (typeof item === 'object' && item.prompt) ? item.prompt : 'AI生成スキン';
    const isEquipped = entry.activeIdx === idx;
    html += `
      <div onclick="equipSpeciesSkin('${spName}', ${idx})" style="border:2px solid ${isEquipped ? '#7e57c2' : '#e0e0e0'};background:${isEquipped ? '#f3e5f5' : '#fff'};border-radius:10px;padding:6px;text-align:center;cursor:pointer;position:relative;">
        ${isEquipped ? '<span style="position:absolute;top:3px;left:3px;background:#7e57c2;color:#fff;font-size:8px;padding:1px 5px;border-radius:6px;font-weight:bold;">適用中</span>' : ''}
        <button onclick="event.stopPropagation();openZoomImage('${imgUrl}', '${spName} スキン')" style="position:absolute;top:3px;right:3px;border:none;background:rgba(0,0,0,0.45);color:#fff;border-radius:5px;font-size:9px;padding:1px 4px;cursor:pointer;">🔍</button>
        <img src="${imgUrl}" style="width:60px;height:60px;object-fit:contain;margin:2px auto;display:block;">
        <div style="font-size:9px;color:#455a64;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:4px;" title="${promptTxt}">${promptTxt}</div>
        <div style="display:flex;gap:3px;justify-content:center;">
          ${isEquipped ? '<span style="font-size:9px;color:#7e57c2;font-weight:bold;">使用中</span>' : `<button onclick="event.stopPropagation();dismantleSkin('${spName}', ${idx})" style="border:1px solid #ef9a9a;background:#ffebee;color:#c62828;border-radius:5px;font-size:9px;padding:1px 5px;cursor:pointer;">分解+50💎</button>`}
        </div>
      </div>
    `;
  });

  gallery.innerHTML = html;
}

window.renderAtelier = function() {
  populateAtelierSpeciesSelects();
  renderAtelierSkinView();
  renderAtelierBgView();
  renderAtelierStampView();
  renderAtelierIconView();
};
window.renderAtelierView = window.renderAtelier;
window.renderSkinGallery = renderAtelierSkinView;

function equipSpeciesSkin(spName, idx) {
  if (!speciesSkins[spName]) speciesSkins[spName] = { list: [], activeIdx: -1 };
  speciesSkins[spName].activeIdx = idx;
  renderAtelierSkinView();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof updateIconPreview === 'function') updateIconPreview();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast(`${spName}の見た目を変更しました！`);
}

function dismantleSkin(spName, idx) {
  const entry = speciesSkins[spName];
  if (!entry || !entry.list || !entry.list[idx]) return;
  if (entry.activeIdx === idx) return alert('現在適用中のスキンは分解できません。別の姿に変更してから分解してください。');
  if (!confirm('このスキンを分解して 50 GEM を獲得しますか？\n（画像データそのものが完全に消去され復元できなくなります）')) return;

  const targetItem = entry.list[idx];
  const targetImg = typeof targetItem === 'string' ? targetItem : targetItem.img;
  const targetPrompt = (targetItem && typeof targetItem === 'object' && targetItem.prompt) ? String(targetItem.prompt) : '';

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(targetImg, targetPrompt);
  }

  if (targetItem && typeof targetItem === 'object') {
    targetItem.img = '';
    targetItem.prompt = '';
  }
  entry.list.splice(idx, 1);
  if (entry.activeIdx > idx) entry.activeIdx--;
  if (entry.list.length === 0 && (entry.activeIdx === undefined || entry.activeIdx < 0)) {
    delete speciesSkins[spName];
  }

  if (Array.isArray(officialMonCache)) {
    officialMonCache = officialMonCache.filter(item => item && item.img !== targetImg);
  }

  gem += 50;
  if (typeof updateUI === 'function') updateUI();
  renderAtelierSkinView();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderCafe === 'function') renderCafe();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);

  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

  showToast('スキンを完全に消去し、50 GEMを獲得しました！');
}

async function generateMonsterSkin() {
  if (isGeneratingAsset) return;
  const spName = getSelectedAtelierSpecies();
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, img: '', elem: '無', desc: '' };
  const promptInp = document.getElementById('skin-prompt-input');
  const userPrompt = (promptInp ? promptInp.value.trim() : '') || 'かっこいい黄金の鎧';
  const expandChk = document.getElementById('skin-expand-prompt-chk');
  const isExpanded = Boolean(expandChk && expandChk.checked);
  const cost = isExpanded ? 450 : 200;
  if (gem < cost) return alert(`ジェムが不足しています（必要: ${cost} GEM）`);

  const statusEl = document.getElementById('skin-gen-status');
  const btn = document.getElementById('btn-gen-skin');
  isGeneratingAsset = true;
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.innerHTML = '<span style="color:#7e57c2;font-weight:bold;">🎨 AIが新しい姿をデザイン中...（約10〜20秒）</span>';

  try {
    let baseImageBase64 = '';
    if (sp.img && sp.img.startsWith('data:image')) {
      baseImageBase64 = sp.img;
    } else if (sp.img) {
      baseImageBase64 = await urlToBase64DataUrl(sp.img);
    }

    const res = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'monster_skin',
        speciesName: sp.name,
        element: sp.elem,
        desc: sp.desc,
        userPrompt,
        baseImage: baseImageBase64
      })
    });
    const data = await res.json();
    if (!res.ok || !data.image) {
      throw new Error(data.error || '画像生成に失敗しました');
    }

    const transparentDataUrl = await makeWhiteBackgroundTransparent(data.image);
    gem -= cost;
    if (!speciesSkins[spName]) speciesSkins[spName] = { list: [], activeIdx: -1 };
    speciesSkins[spName].list.push({
      img: transparentDataUrl,
      prompt: userPrompt,
      createdAt: Date.now()
    });
    speciesSkins[spName].activeIdx = speciesSkins[spName].list.length - 1;

    if (promptInp) promptInp.value = '';
    if (statusEl) statusEl.innerHTML = '<span style="color:#00897b;font-weight:bold;">✨ 新しいスキンが完成し自動適用されました！</span>';
    if (typeof updateUI === 'function') updateUI();
    renderAtelierSkinView();
    if (typeof renderParty === 'function') renderParty();
    if (typeof renderCaptured === 'function') renderCaptured();
    if (typeof renderTraining === 'function') renderTraining();
    if (typeof renderCafe === 'function') renderCafe();
    if (typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof updateIconPreview === 'function') updateIconPreview();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast(`${spName}の新スキンを生成しました！`);
  } catch (e) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#c62828;">⚠️ エラー: ${e.message}</span>`;
  } finally {
    isGeneratingAsset = false;
    if (btn) btn.disabled = false;
  }
}

function renderAtelierBgView() {
  const grid = document.getElementById('atelier-bg-gallery');
  if (!grid) return;
  if (!Array.isArray(aiBackgrounds) || aiBackgrounds.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#90a4ae;font-size:11px;padding:16px;">まだAI背景がありません。プロンプトを入力して生成してみましょう！</div>';
    return;
  }
  grid.innerHTML = aiBackgrounds.map((bg, idx) => {
    const isSel = iconConfig.bgIdx === idx;
    return `
      <div onclick="selectIconBg(${idx})" style="border:2px solid ${isSel ? '#00897b' : '#e0e0e0'};border-radius:10px;overflow:hidden;background:#fff;cursor:pointer;position:relative;">
        ${isSel ? '<span style="position:absolute;top:4px;left:4px;background:#00897b;color:#fff;font-size:8px;padding:1px 5px;border-radius:6px;font-weight:bold;">アイコン背景中</span>' : ''}
        <button onclick="event.stopPropagation();openZoomImage('${bg.img}', 'AI背景')" style="position:absolute;top:4px;right:4px;border:none;background:rgba(0,0,0,0.5);color:#fff;border-radius:5px;font-size:9px;padding:2px 5px;cursor:pointer;">🔍</button>
        <img src="${bg.img}" style="width:100%;height:78px;object-fit:cover;display:block;">
        <div style="padding:4px 6px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:9px;color:#455a64;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:75px;">${bg.prompt || 'AI背景'}</span>
          <button onclick="event.stopPropagation();dismantleBg(${idx})" style="border:1px solid #ef9a9a;background:#ffebee;color:#c62828;border-radius:4px;font-size:8px;padding:1px 4px;cursor:pointer;">分解+50💎</button>
        </div>
      </div>
    `;
  }).join('');
}

function dismantleBg(idx) {
  if (!aiBackgrounds[idx]) return;
  if (!confirm('この背景を分解して 50 GEM を獲得しますか？\n（画像データそのものが完全に消去されます）')) return;

  const targetBg = aiBackgrounds[idx];
  const targetImg = typeof targetBg === 'string' ? targetBg : targetBg.img;
  const targetPrompt = (targetBg && typeof targetBg === 'object' && targetBg.prompt) ? String(targetBg.prompt) : '';

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(targetImg, targetPrompt);
  }
  if (targetBg && typeof targetBg === 'object') {
    targetBg.img = '';
    targetBg.prompt = '';
  }

  aiBackgrounds.splice(idx, 1);
  if (iconConfig.bgIdx === idx) iconConfig.bgIdx = -1;
  else if (iconConfig.bgIdx > idx) iconConfig.bgIdx--;

  if (Array.isArray(officialBgCache)) {
    officialBgCache = officialBgCache.filter(item => item && item.img !== targetImg);
  }

  gem += 50;
  if (typeof updateUI === 'function') updateUI();
  renderAtelierBgView();
  if (typeof updateIconPreview === 'function') updateIconPreview(false);
  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

  showToast('背景を完全に消去し、50 GEMを獲得しました！');
}

async function generateAiBackground() {
  if (isGeneratingAsset) return;
  const promptInp = document.getElementById('bg-prompt-input');
  const userPrompt = (promptInp ? promptInp.value.trim() : '') || '幻想的なクリスタル神殿と星空';
  const cost = 300;
  if (gem < cost) return alert(`ジェムが不足しています（必要: ${cost} GEM）`);

  const statusEl = document.getElementById('bg-gen-status');
  const btn = document.getElementById('btn-gen-bg');
  isGeneratingAsset = true;
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.innerHTML = '<span style="color:#0288d1;font-weight:bold;">🖼️ AIが背景イラストを描画中...</span>';

  try {
    const res = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'background', userPrompt })
    });
    const data = await res.json();
    if (!res.ok || !data.image) throw new Error(data.error || '背景生成に失敗しました');

    gem -= cost;
    if (!Array.isArray(aiBackgrounds)) aiBackgrounds = [];
    aiBackgrounds.push({ img: data.image, prompt: userPrompt, createdAt: Date.now() });
    iconConfig.bgIdx = aiBackgrounds.length - 1;

    if (promptInp) promptInp.value = '';
    if (statusEl) statusEl.innerHTML = '<span style="color:#00897b;font-weight:bold;">✨ 新しいAI背景が完成しました！</span>';
    if (typeof updateUI === 'function') updateUI();
    renderAtelierBgView();
    if (typeof updateIconPreview === 'function') updateIconPreview();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast('AI背景を生成しました！');
  } catch (e) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#c62828;">⚠️ エラー: ${e.message}</span>`;
  } finally {
    isGeneratingAsset = false;
    if (btn) btn.disabled = false;
  }
}

function renderAtelierStampView() {
  const spName = getSelectedAtelierSpecies();
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, img: '' };
  const activeUrl = typeof getActiveSpeciesSkin === 'function' ? getActiveSpeciesSkin(spName) : sp.img;

  const spBtn = document.getElementById('stamp-species-preview-btn');
  if (spBtn) {
    spBtn.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;">
        <img src="${activeUrl}" style="width:36px;height:36px;object-fit:contain;background:#fff;border-radius:8px;border:1px solid #ffe082;padding:2px;">
        <div style="text-align:left;">
          <div style="font-size:12px;font-weight:bold;color:#e65100;">${sp.name}</div>
          <div style="font-size:9px;color:#78909c;">タップしてスタンプにする種族を変更</div>
        </div>
      </div>
      <span style="font-size:11px;font-weight:bold;color:#ef6c00;">選択 ▼</span>
    `;
  }

  const candWrap = document.getElementById('stamp-text-candidates');
  if (candWrap) {
    candWrap.innerHTML = STAMP_CANDIDATES.map(txt => `
      <button onclick="selectStampCandidate('${txt}')" style="border:1.5px solid ${selectedStampText === txt ? '#ff7043' : '#ffe0b2'};background:${selectedStampText === txt ? '#fff3e0' : '#fff'};color:${selectedStampText === txt ? '#d84315' : '#5d4037'};border-radius:14px;padding:4px 9px;font-size:10px;font-weight:bold;cursor:pointer;">${txt}</button>
    `).join('');
  }

  const grid = document.getElementById('atelier-stamp-gallery');
  if (!grid) return;
  if (!Array.isArray(aiStamps) || aiStamps.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#90a4ae;font-size:11px;padding:14px;">まだカスタムスタンプがありません。チャットで使える可愛いスタンプを作ろう！</div>';
    return;
  }
  grid.innerHTML = aiStamps.map((st, idx) => `
    <div style="border:1.5px solid #ffe082;border-radius:10px;padding:5px;background:#fffdf7;text-align:center;position:relative;">
      <button onclick="openZoomImage('${st.img}', 'AIスタンプ')" style="position:absolute;top:2px;right:2px;border:none;background:rgba(0,0,0,0.45);color:#fff;border-radius:4px;font-size:8px;padding:1px 4px;cursor:pointer;">🔍</button>
      <img src="${st.img}" style="width:68px;height:68px;object-fit:contain;margin:0 auto 3px;display:block;">
      <div style="font-size:9px;font-weight:bold;color:#5d4037;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${st.text || ''}</div>
      <button onclick="dismantleStamp(${idx})" style="border:1px solid #ef9a9a;background:#ffebee;color:#c62828;border-radius:4px;font-size:8px;padding:1px 5px;cursor:pointer;">分解+50💎</button>
    </div>
  `).join('');
}

function selectStampCandidate(txt) {
  selectedStampText = txt;
  renderAtelierStampView();
}

function dismantleStamp(idx) {
  if (!aiStamps[idx]) return;
  if (!confirm('このスタンプを分解して 50 GEM を獲得しますか？\n（画像データそのものが完全に消去されます）')) return;

  const targetStamp = aiStamps[idx];
  const targetImg = typeof targetStamp === 'string' ? targetStamp : targetStamp.img;
  const targetPrompt = (targetStamp && typeof targetStamp === 'object' && targetStamp.prompt) ? String(targetStamp.prompt) : '';

  if (typeof markAssetAsDismantled === 'function') {
    markAssetAsDismantled(targetImg, targetPrompt);
  }
  if (targetStamp && typeof targetStamp === 'object') {
    targetStamp.img = '';
    targetStamp.prompt = '';
  }

  aiStamps.splice(idx, 1);
  gem += 50;
  if (typeof updateUI === 'function') updateUI();
  renderAtelierStampView();
  if (typeof saveToLocalOnly === 'function') saveToLocalOnly();
  if (typeof syncSaveToCloud === 'function') syncSaveToCloud(true, false);
  else if (typeof triggerAutoSave === 'function') triggerAutoSave(true);

  showToast('スタンプを完全に消去し、50 GEMを獲得しました！');
}

async function generateAiStamp() {
  if (isGeneratingAsset) return;
  const spName = getSelectedAtelierSpecies();
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(spName) : { name: spName, img: '', elem: '無', desc: '' };
  const activeUrl = typeof getActiveSpeciesSkin === 'function' ? getActiveSpeciesSkin(spName) : sp.img;
  const text = selectedStampText || 'よろしく！';
  const moodInp = document.getElementById('stamp-mood-input');
  const mood = moodInp ? moodInp.value.trim() : '';
  const cost = 300;
  if (gem < cost) return alert(`ジェムが不足しています（必要: ${cost} GEM）`);

  const statusEl = document.getElementById('stamp-gen-status');
  const btn = document.getElementById('btn-gen-stamp');
  isGeneratingAsset = true;
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.innerHTML = '<span style="color:#ef6c00;font-weight:bold;">💬 AIが可愛いスタンプを描画中...</span>';

  try {
    let baseImageBase64 = '';
    if (activeUrl && activeUrl.startsWith('data:image')) {
      baseImageBase64 = activeUrl;
    } else if (activeUrl) {
      baseImageBase64 = await urlToBase64DataUrl(activeUrl);
    }

    const res = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'stamp',
        speciesName: sp.name,
        stampText: text,
        userPrompt: mood,
        baseImage: baseImageBase64
      })
    });
    const data = await res.json();
    if (!res.ok || !data.image) throw new Error(data.error || 'スタンプ生成に失敗しました');

    const transparentStamp = await makeWhiteBackgroundTransparent(data.image);
    gem -= cost;
    if (!Array.isArray(aiStamps)) aiStamps = [];
    aiStamps.push({ img: transparentStamp, species: sp.name, text, createdAt: Date.now() });

    if (moodInp) moodInp.value = '';
    if (statusEl) statusEl.innerHTML = '<span style="color:#00897b;font-weight:bold;">✨ 新しいスタンプが完成しました！チャットで使えます！</span>';
    if (typeof updateUI === 'function') updateUI();
    renderAtelierStampView();
    if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    showToast('AIスタンプを生成しました！');
  } catch (e) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#c62828;">⚠️ エラー: ${e.message}</span>`;
  } finally {
    isGeneratingAsset = false;
    if (btn) btn.disabled = false;
  }
}

function renderAtelierIconView() {
  const spSel = document.getElementById('icon-species-select');
  if (spSel) {
    const list = getAllUnlockedSpeciesList();
    spSel.innerHTML = `<option value="デフォルト" ${iconConfig.species === 'デフォルト' ? 'selected' : ''}>デフォルト（パーティ先頭自動）</option>` +
      list.map(m => `<option value="${m.name}" ${iconConfig.species === m.name ? 'selected' : ''}>${m.name}</option>`).join('');
  }
  const bgSel = document.getElementById('icon-bg-select');
  if (bgSel) {
    bgSel.innerHTML = `<option value="-1" ${iconConfig.bgIdx === -1 ? 'selected' : ''}>デフォルトグラデーション</option>` +
      (aiBackgrounds || []).map((bg, i) => `<option value="${i}" ${iconConfig.bgIdx === i ? 'selected' : ''}>AI背景 #${i + 1} (${(bg.prompt || '').slice(0, 12)})</option>`).join('');
  }

  const scaleSlider = document.getElementById('icon-scale-slider');
  if (scaleSlider) scaleSlider.value = iconConfig.scale || 1.0;
  const rotSlider = document.getElementById('icon-rotate-slider');
  if (rotSlider) rotSlider.value = iconConfig.rotate || 0;

  updateIconPreview(false);
}

function selectIconBg(idx) {
  iconConfig.bgIdx = idx;
  renderAtelierBgView();
  updateIconPreview(true);
  showToast('プロフィールアイコン背景に設定しました！');
}

function onIconConfigChange() {
  const spSel = document.getElementById('icon-species-select');
  const bgSel = document.getElementById('icon-bg-select');
  const scaleSlider = document.getElementById('icon-scale-slider');
  const rotSlider = document.getElementById('icon-rotate-slider');
  if (spSel) iconConfig.species = spSel.value;
  if (bgSel) iconConfig.bgIdx = Number(bgSel.value);
  if (scaleSlider) iconConfig.scale = Number(scaleSlider.value) || 1.0;
  if (rotSlider) iconConfig.rotate = Number(rotSlider.value) || 0;
  updateIconPreview(true);
}

function resetIconPosition() {
  iconConfig.x = 0;
  iconConfig.y = 0;
  iconConfig.scale = 1.0;
  iconConfig.rotate = 0;
  const scaleSlider = document.getElementById('icon-scale-slider');
  if (scaleSlider) scaleSlider.value = 1.0;
  const rotSlider = document.getElementById('icon-rotate-slider');
  if (rotSlider) rotSlider.value = 0;
  updateIconPreview(true);
}

function getProfileIconHtml(sizePx = 42, customConfig = null, fallbackSpeciesName = null) {
  const cfg = customConfig || iconConfig || { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 };
  let targetSp = cfg.species;
  if (!targetSp || targetSp === 'デフォルト') {
    if (fallbackSpeciesName) {
      targetSp = fallbackSpeciesName;
    } else {
      const lead = (typeof party !== 'undefined' && Array.isArray(party)) ? party.find(Boolean) : null;
      targetSp = lead ? lead.name : 'スライム';
    }
  }
  const imgUrl = typeof getActiveSpeciesSkin === 'function' ? getActiveSpeciesSkin(targetSp) : '';
  const bgObj = (cfg.bgIdx >= 0 && Array.isArray(aiBackgrounds) && aiBackgrounds[cfg.bgIdx]) ? aiBackgrounds[cfg.bgIdx] : null;
  const bgStyle = bgObj
    ? `background-image:url('${bgObj.img}');background-size:cover;background-position:center;`
    : `background:linear-gradient(135deg,#e0f7fa,#b2ebf2);`;

  const ratio = sizePx / 120;
  const tx = (cfg.x || 0) * ratio;
  const ty = (cfg.y || 0) * ratio;
  const sc = cfg.scale || 1.0;
  const rot = cfg.rotate || 0;

  return `
    <div style="width:${sizePx}px;height:${sizePx}px;border-radius:10px;overflow:hidden;position:relative;${bgStyle}border:1.5px solid #80deea;flex-shrink:0;display:inline-block;">
      <img src="${imgUrl}" style="width:100%;height:100%;object-fit:contain;position:absolute;left:0;top:0;transform:translate(${tx}px, ${ty}px) scale(${sc}) rotate(${rot}deg);transform-origin:center center;pointer-events:none;">
    </div>
  `;
}

function updateIconPreview(shouldSave = false) {
  const box = document.getElementById('icon-editor-canvas');
  if (box) {
    box.innerHTML = getProfileIconHtml(120, iconConfig);
  }
  const scaleVal = document.getElementById('icon-scale-val');
  if (scaleVal) scaleVal.textContent = `${Math.round((iconConfig.scale || 1) * 100)}%`;
  const rotVal = document.getElementById('icon-rotate-val');
  if (rotVal) rotVal.textContent = `${iconConfig.rotate || 0}°`;

  const hudAvatar = document.getElementById('hud-avatar');
  if (hudAvatar) {
    hudAvatar.innerHTML = getProfileIconHtml(42, iconConfig);
  }
  if (shouldSave && typeof triggerAutoSave === 'function') {
    triggerAutoSave(true);
  }
}

function initIconDragEvents() {
  const box = document.getElementById('icon-editor-canvas');
  if (!box || box._dragBound) return;
  box._dragBound = true;

  const onStart = (clientX, clientY) => {
    iconDragState = { active: true, startX: clientX, startY: clientY, origX: iconConfig.x || 0, origY: iconConfig.y || 0 };
  };
  const onMove = (clientX, clientY) => {
    if (!iconDragState.active) return;
    const dx = clientX - iconDragState.startX;
    const dy = clientY - iconDragState.startY;
    iconConfig.x = Math.max(-70, Math.min(70, Math.round(iconDragState.origX + dx)));
    iconConfig.y = Math.max(-70, Math.min(70, Math.round(iconDragState.origY + dy)));
    updateIconPreview(false);
  };
  const onEnd = () => {
    if (iconDragState.active) {
      iconDragState.active = false;
      if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
    }
  };

  box.addEventListener('mousedown', e => { e.preventDefault(); onStart(e.clientX, e.clientY); });
  window.addEventListener('mousemove', e => onMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', onEnd);

  box.addEventListener('touchstart', e => { if (e.touches[0]) onStart(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  window.addEventListener('touchmove', e => { if (iconDragState.active && e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  window.addEventListener('touchend', onEnd);
}

function urlToBase64DataUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('ベース画像の読み込みに失敗しました'));
    img.src = url;
  });
}

function makeWhiteBackgroundTransparent(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        const w = canvas.width;
        const h = canvas.height;

        const isNearWhite = (idx) => {
          const r = d[idx], g = d[idx + 1], b = d[idx + 2];
          return r >= 232 && g >= 232 && b >= 232;
        };

        const visited = new Uint8Array(w * h);
        const stack = [];
        for (let x = 0; x < w; x++) {
          stack.push(x, (h - 1) * w + x);
        }
        for (let y = 0; y < h; y++) {
          stack.push(y * w, y * w + (w - 1));
        }

        while (stack.length > 0) {
          const p = stack.pop();
          if (visited[p]) continue;
          visited[p] = 1;
          const idx = p * 4;
          if (!isNearWhite(idx)) continue;
          d[idx + 3] = 0;
          const px = p % w;
          const py = (p - px) / w;
          if (px > 0) stack.push(p - 1);
          if (px < w - 1) stack.push(p + 1);
          if (py > 0) stack.push(p - w);
          if (py < h - 1) stack.push(p + w);
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function applyOfficialMonHistoryToSkins(monMap, latestMap = null, shouldSave = false) {
  if (!monMap || typeof monMap !== 'object') return false;
  if (typeof speciesSkins === 'undefined') window.speciesSkins = {};
  if (typeof claimedOfficialAssets === 'undefined') window.claimedOfficialAssets = {};
  let changed = false;

  Object.keys(monMap).forEach(rawSpName => {
    const spName = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawSpName) : rawSpName;
    const rawList = Array.isArray(monMap[rawSpName]) ? monMap[rawSpName] : [];
    const urls = Array.from(new Set(rawList.filter(u => typeof u === 'string' && u.length > 0)));
    if (urls.length === 0) return;

    if (!speciesSkins[spName]) speciesSkins[spName] = { list: [], activeIdx: -1 };
    const entry = speciesSkins[spName];

    urls.forEach((url, idx) => {
      const promptKey = `official:${spName}#${idx + 1}`;
      if (typeof isAssetDismantled === 'function' && isAssetDismantled(url, promptKey)) {
        return;
      }

      const existIdx = entry.list.findIndex(item => {
        if (!item) return false;
        if (typeof item === 'string') return item === url;
        return item.img === url || item.prompt === promptKey;
      });
      if (existIdx >= 0) {
        const curItem = entry.list[existIdx];
        if (typeof curItem === 'object' && curItem.img !== url) {
          curItem.img = url;
          changed = true;
        }
      } else if (!claimedOfficialAssets[promptKey]) {
        claimedOfficialAssets[promptKey] = true;
        entry.list.push({
          img: url,
          prompt: promptKey,
          createdAt: Date.now() + idx
        });
        changed = true;
      }
    });

    if (latestMap && latestMap[rawSpName]) {
      const latestUrl = latestMap[rawSpName];
      if (typeof isAssetDismantled !== 'function' || !isAssetDismantled(latestUrl)) {
        const latestIdx = entry.list.findIndex(item => (typeof item === 'string' ? item : item.img) === latestUrl);
        if (latestIdx >= 0 && entry.activeIdx !== latestIdx) {
          entry.activeIdx = latestIdx;
          changed = true;
        }
      }
    }
  });

  if (changed && shouldSave && typeof triggerAutoSave === 'function') {
    triggerAutoSave(true);
  }
  return changed;
}

async function fetchAndApplyOfficialAssets(silent = true) {
  try {
    const res = await fetch('/api/assets?_t=' + Date.now());
    if (!res.ok) return;
    const data = await res.json();
    if (!data || !data.assets) return;

    const latestMonMap = {};
    const historyMonMap = {};
    const bgList = [];

    data.assets.forEach(item => {
      if (!item || !item.img_data) return;
      if (item.category === 'monster') {
        const spKey = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(item.target_key) : item.target_key;
        if (!historyMonMap[spKey]) historyMonMap[spKey] = [];
        historyMonMap[spKey].push(item.img_data);
        latestMonMap[spKey] = item.img_data;
      } else if (item.category === 'background') {
        bgList.push(item);
      }
    });

    window._lastOfficialAssetsMap = historyMonMap;
    window._lastOfficialLatestMonMap = latestMonMap;

    const prevLatest = window._appliedOfficialLatestMonMap || {};
    const changedLatestMap = {};
    Object.keys(latestMonMap).forEach(sp => {
      if (prevLatest[sp] !== latestMonMap[sp]) {
        changedLatestMap[sp] = latestMonMap[sp];
      }
    });
    window._appliedOfficialLatestMonMap = { ...latestMonMap };

    const skinChanged = applyOfficialMonHistoryToSkins(
      historyMonMap,
      Object.keys(changedLatestMap).length > 0 ? changedLatestMap : null,
      true
    );

    if (bgList.length > 0) {
      window.OFFICIAL_STAGE_BG_OVERRIDE = bgList[bgList.length - 1].img_data;
      if (typeof renderStageBackground === 'function') renderStageBackground();
    }

    populateAtelierSpeciesSelects();
    if (skinChanged) {
      if (typeof renderParty === 'function') renderParty();
      if (typeof renderCaptured === 'function') renderCaptured();
      if (typeof renderTraining === 'function') renderTraining();
      if (typeof renderCafe === 'function') renderCafe();
      if (typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof updateIconPreview === 'function') updateIconPreview();
      if (typeof renderAtelierSkinView === 'function' && atelierSubTab === 'skin') {
        renderAtelierSkinView();
      }
    }

    if (!silent) {
      showToast('公式デフォルトアセットを最新状態に同期しました！');
    }
  } catch (e) {
    if (!silent) showToast('同期エラー: ' + e.message);
  }
}

function initAtelierAutoSync() {
  initIconDragEvents();
  populateAtelierSpeciesSelects();
  renderAtelierSkinView();
  fetchAndApplyOfficialAssets(true);

  // ★game.js 側のタブ切り替え後に確実にプルダウンを構築
  setTimeout(() => {
    populateAtelierSpeciesSelects();
    renderAtelierSkinView();
  }, 500);
  setTimeout(() => {
    populateAtelierSpeciesSelects();
    renderAtelierSkinView();
  }, 1500);

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button, [onclick]') : null;
    if (!btn) return;
    const txt = (btn.textContent || '').trim();
    const onclickStr = btn.getAttribute('onclick') || '';
    if (txt.includes('アトリエ') || onclickStr.includes('atelier')) {
      setTimeout(() => {
        populateAtelierSpeciesSelects();
        renderAtelierSkinView();
      }, 30);
    }
  }, true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAtelierAutoSync);
} else {
  initAtelierAutoSync();
}
window.addEventListener('load', () => {
  populateAtelierSpeciesSelects();
  renderAtelierSkinView();
});

setInterval(() => {
  fetchAndApplyOfficialAssets(true);
}, 30000);
