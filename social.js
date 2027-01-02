// チャット・スタンプリアクション・ランキング・アイコン設定・タブ切替 (social.js)
let chatPollTimer = null;
let lastChatId = 0;
let currentChatChannel = 'all';
let currentShipTopTab = 'party';
let chatStampDrawerOpen = false;
let chatReactTargetId = null;
let chatReactTargetName = '';
let chatLoading = false;
let chatRefreshCooldownUntil = 0;
let chatRefreshTimer = null;

function isChatAdmin() {
  return typeof isAdminUser === 'function' && isAdminUser();
}

function updateChatAdminControls() {
  const clearBtn = document.getElementById('ship-chat-clear-btn');
  if (!clearBtn) return;
  const show = currentShipTopTab !== 'party' && currentChatChannel !== 'guild' && isChatAdmin();
  clearBtn.style.display = show ? 'inline-block' : 'none';
}

function updateChatRefreshBtnState() {
  const btn = document.getElementById('ship-chat-refresh-btn');
  if (!btn) return;
  const remainMs = chatRefreshCooldownUntil - Date.now();
  if (chatLoading) {
    btn.disabled = true;
    btn.textContent = '更新中...';
    btn.style.opacity = '0.6';
    btn.style.cursor = 'not-allowed';
  } else if (remainMs > 0) {
    const sec = Math.ceil(remainMs / 1000);
    btn.disabled = true;
    btn.textContent = `更新(${sec})`;
    btn.style.opacity = '0.6';
    btn.style.cursor = 'not-allowed';
  } else {
    btn.disabled = false;
    btn.textContent = '更新';
    btn.style.opacity = '1';
    btn.style.cursor = 'pointer';
    if (chatRefreshTimer) {
      clearInterval(chatRefreshTimer);
      chatRefreshTimer = null;
    }
  }
}

function refreshChatManual() {
  if (chatLoading || Date.now() < chatRefreshCooldownUntil) return;
  chatRefreshCooldownUntil = Date.now() + 5000;
  if (chatRefreshTimer) clearInterval(chatRefreshTimer);
  chatRefreshTimer = setInterval(updateChatRefreshBtnState, 250);
  updateChatRefreshBtnState();
  loadChat(false);
}
window.refreshChatManual = refreshChatManual;

async function deleteChatMessage(msgId) {
  if (!isChatAdmin() || !msgId) return;
  if (!confirm('このメッセージを削除しますか？')) return;
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete',
        message_id: msgId,
        user_id: userId
      })
    });
    if (!res.ok) throw new Error();
    showToast('メッセージを削除しました');
    loadChat(false);
  } catch (e) {
    showToast('削除に失敗しました');
  }
}
window.deleteChatMessage = deleteChatMessage;

async function clearChatChannel() {
  if (!isChatAdmin() || currentChatChannel === 'guild') return;
  const label = currentChatChannel === 'question' ? '質問' : '全体';
  if (!confirm(`「${label}」チャットのメッセージをすべて削除しますか？`)) return;
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'clear',
        channel: currentChatChannel,
        user_id: userId
      })
    });
    if (!res.ok) throw new Error();
    lastChatId = 0;
    showToast(`${label}チャットを全削除しました`);
    loadChat(false);
  } catch (e) {
    showToast('全削除に失敗しました');
  }
}
window.clearChatChannel = clearChatChannel;

function switchShipTopTab(tab) {
  currentShipTopTab = (tab === 'all' || tab === 'question' || tab === 'guild') ? tab : 'party';
  document.querySelectorAll('#ship-top-tabs .chat-ch-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shipTab === currentShipTopTab);
  });

  const partyBox = document.getElementById('ship-party-container');
  const chatHost = document.getElementById('ship-chat-host');
  const refreshBtn = document.getElementById('ship-chat-refresh-btn');
  const clearBtn = document.getElementById('ship-chat-clear-btn');
  const chatPanel = document.getElementById('chat-panel-box');
  const chatInnerHeader = document.getElementById('chat-inner-header');

  if (currentShipTopTab === 'party') {
    cancelChatReaction();
    if (partyBox) partyBox.style.display = 'block';
    if (chatHost) chatHost.style.display = 'none';
    if (refreshBtn) refreshBtn.style.display = 'none';
    if (clearBtn) clearBtn.style.display = 'none';
    return;
  }

  if (partyBox) partyBox.style.display = 'none';
  if (chatHost) chatHost.style.display = 'block';
  if (refreshBtn) refreshBtn.style.display = 'inline-block';
  if (chatPanel && chatHost && chatPanel.parentElement !== chatHost) {
    chatHost.appendChild(chatPanel);
  }
  if (chatInnerHeader) chatInnerHeader.style.display = 'none';

  renderChatStampBar();
  switchChatChannel(currentShipTopTab);
  updateChatAdminControls();
  updateChatRefreshBtnState();
  if (!chatPollTimer) chatPollTimer = setInterval(() => loadChat(true), 5000);
}
window.switchShipTopTab = switchShipTopTab;

function switchTab(tabName, btn) {
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  const target = document.getElementById('tab-' + tabName);
  if (target) target.classList.add('active');
  if (btn) btn.classList.add('active');

  if (tabName === 'ship') {
    switchShipTopTab(currentShipTopTab);
  } else if (tabName === 'cafe') {
    if (typeof renderCafe === 'function') renderCafe();
  } else if (tabName === 'shop') {
    if (typeof renderShop === 'function') renderShop();
  } else if (tabName === 'bag') {
    if (typeof renderBag === 'function') renderBag();
  } else if (tabName === 'ai') {
    if (typeof refreshAiSpeciesSelects === 'function') refreshAiSpeciesSelects();
    if (typeof renderSpeciesGallery === 'function') renderSpeciesGallery();
    if (typeof renderBgGallery === 'function') renderBgGallery();
    if (typeof renderStampBuilderUI === 'function') renderStampBuilderUI();
    if (typeof renderStamps === 'function') renderStamps();
  } else if (tabName === 'chat') {
    const chatTabPane = document.getElementById('tab-chat');
    const chatPanel = document.getElementById('chat-panel-box');
    const chatInnerHeader = document.getElementById('chat-inner-header');
    if (chatPanel && chatTabPane && chatPanel.parentElement !== chatTabPane) {
      chatTabPane.appendChild(chatPanel);
    }
    if (chatInnerHeader) chatInnerHeader.style.display = 'flex';
    renderChatStampBar();
    loadChat(false);
    if (!chatPollTimer) chatPollTimer = setInterval(() => loadChat(true), 5000);
  } else if (tabName === 'rank') {
    updateIconPreview(false);
    updateHomeBookCount();
    const isAdmin = typeof isAdminUser === 'function' && isAdminUser();
    const skillAdminBtn = document.getElementById('home-open-skill-admin-btn');
    if (skillAdminBtn) skillAdminBtn.style.display = isAdmin ? 'flex' : 'none';
    const uiAdminBtn = document.getElementById('home-open-ui-admin-btn');
    if (uiAdminBtn) uiAdminBtn.style.display = isAdmin ? 'flex' : 'none';
    loadRanking();
  }
}
window.switchTab = switchTab;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function renderMiniIconHtml(cfg) {
  const c = cfg || { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 };
  const spName = (!c.species || c.species === 'デフォルト') ? 'スライム' : c.species;
  const disp = typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(spName) : 'EMBLEM:water:ス';
  const bgObj = (typeof c.bgIdx === 'number' && c.bgIdx >= 0 && Array.isArray(aiBackgrounds)) ? aiBackgrounds[c.bgIdx] : null;
  const bgUrl = bgObj ? (typeof bgObj === 'string' ? bgObj : bgObj.img) : '';
  const bgStyle = bgUrl ? `background-image:url(${bgUrl});background-color:#ffffff;` : 'background:#ffffff;';
  const tx = Math.round((c.x || 0) * 0.3);
  const ty = Math.round((c.y || 0) * 0.3);
  return `<div style="width:44px;height:44px;flex-shrink:0;border-radius:0;border:1.5px solid #cbd5e1;${bgStyle}background-size:cover;background-position:center;display:flex;align-items:center;justify-content:center;overflow:hidden;">
    <div style="transform:translate(${tx}px,${ty}px) scale(${c.scale || 1}) rotate(${c.rotate || 0}deg);display:flex;align-items:center;justify-content:center;">${renderSprite(disp, 32, '6px')}</div>
  </div>`;
}

function toggleChatStampDrawer() {
  chatStampDrawerOpen = !chatStampDrawerOpen;
  const drawer = document.getElementById('chat-stamp-drawer');
  const btn = document.getElementById('chat-stamp-toggle-btn');
  if (drawer) drawer.style.display = chatStampDrawerOpen ? 'block' : 'none';
  if (btn) {
    btn.style.background = chatStampDrawerOpen ? '#fff3e0' : '#f8fafc';
    btn.style.borderColor = chatStampDrawerOpen ? '#ff7043' : '#cbd5e1';
    btn.style.color = chatStampDrawerOpen ? '#ff7043' : '#64748b';
  }
  if (chatStampDrawerOpen) renderChatStampBar();
}

function startChatReaction(msgId, senderName) {
  chatReactTargetId = msgId;
  chatReactTargetName = senderName || 'ハンター';
  const banner = document.getElementById('chat-react-banner');
  const nameEl = document.getElementById('chat-react-target-name');
  if (nameEl) nameEl.textContent = `${chatReactTargetName} にスタンプで反応`;
  if (banner) banner.style.display = 'flex';
  if (!chatStampDrawerOpen) toggleChatStampDrawer();
}

function cancelChatReaction() {
  chatReactTargetId = null;
  chatReactTargetName = '';
  const banner = document.getElementById('chat-react-banner');
  if (banner) banner.style.display = 'none';
}
async function sendChatReaction(msgId, stampImg) {
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'react',
        message_id: msgId,
        user_id: userId,
        stamp_img: stampImg
      })
    });

    if (!res.ok) throw new Error();
    cancelChatReaction();
    loadChat(false);
  } catch (e) {
    showToast('リアクションの送信に失敗しました');
  }
}

function onSelectChatStamp(idx) {
  const st = Array.isArray(aiStamps) ? aiStamps[idx] : null;
  if (!st) return;
  const imgUrl = typeof st === 'string' ? st : (st.img || '');
  if (!imgUrl) return;
  if (chatReactTargetId) {
    sendChatReaction(chatReactTargetId, imgUrl);
  } else {
    sendChat(imgUrl);
  }
}

function renderReactionBadges(msgId, rawReactions) {
  let list = [];
  try {
    list = Array.isArray(rawReactions) ? rawReactions : (rawReactions ? JSON.parse(rawReactions) : []);
  } catch (e) { list = []; }
  if (!Array.isArray(list) || list.length === 0) return '';

  const grouped = [];
  list.forEach(r => {
    if (!r || !r.img) return;
    const found = grouped.find(g => g.img === r.img);
    if (found) found.count += 1;
    else grouped.push({ img: r.img, count: 1 });
  });

  return `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">` +
    grouped.map(g => `
      <button onclick="event.stopPropagation();sendChatReaction(${msgId}, '${g.img.replace(/'/g, "\\'")}')" style="display:inline-flex;align-items:center;gap:3px;padding:2px 6px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;font-size:10px;font-weight:bold;color:#475569;">
        <img src="${g.img}" style="width:16px;height:16px;object-fit:contain;">
        <span>${g.count}</span>
      </button>
    `).join('') +
  `</div>`;
}

function onChatScroll() {
  const box = document.getElementById('chat-messages');
  const btn = document.getElementById('chat-latest-btn');
  if (!box || !btn) return;
  const distFromBottom = box.scrollHeight - box.scrollTop - box.clientHeight;
  btn.style.display = distFromBottom > 70 ? 'block' : 'none';
}

function scrollChatToBottom() {
  const box = document.getElementById('chat-messages');
  const btn = document.getElementById('chat-latest-btn');
  if (box) box.scrollTop = box.scrollHeight;
  if (btn) btn.style.display = 'none';
}

function switchChatChannel(ch) {
  currentChatChannel = (ch === 'question' || ch === 'guild') ? ch : 'all';
  document.querySelectorAll('.chat-ch-btn[data-ch]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ch === currentChatChannel);
  });

  const isGuild = currentChatChannel === 'guild';
  const shipInpRow = document.getElementById('ship-chat-input-row');
  const shipInp = document.getElementById('ship-chat-input');
  const chatInpBar = document.getElementById('chat-input-bar');
  const chatInp = document.getElementById('chat-input');
  const drawer = document.getElementById('chat-stamp-drawer');

  if (shipInpRow) shipInpRow.style.display = isGuild ? 'none' : 'flex';
  if (chatInpBar) chatInpBar.style.display = isGuild ? 'none' : 'flex';
  if (isGuild && drawer) {
    chatStampDrawerOpen = false;
    drawer.style.display = 'none';
  }
  if (!isGuild) {
    const label = currentChatChannel === 'question' ? '質問チャットに発言...' : '全体チャットに発言...';
    if (shipInp) shipInp.placeholder = label;
    if (chatInp) chatInp.placeholder = currentChatChannel === 'question' ? '質問を140字以内で入力' : '140字以内';
  }

  cancelChatReaction();
  updateChatAdminControls();
  lastChatId = 0;
  loadChat(false);
}
window.switchChatChannel = switchChatChannel;

function openChatTabFromBar() {
  const navBtn = Array.from(document.querySelectorAll('.nav-item')).find(b => {
    const attr = b.getAttribute('onclick') || '';
    return attr.includes("'chat'");
  });
  switchTab('chat', navBtn || null);
}
window.openChatTabFromBar = openChatTabFromBar;

function renderShipChatFeed(list) {
  const feed = document.getElementById('ship-chat-feed');
  if (!feed) return;
  if (currentChatChannel === 'guild') {
    feed.innerHTML = '<div style="color:#64748b;font-size:10.5px;text-align:center;padding:8px 0;">🏰 ギルド機能は今後実装予定です</div>';
    return;
  }
  if (!Array.isArray(list) || list.length === 0) {
    feed.innerHTML = '<div style="color:#94a3b8;font-size:10.5px;text-align:center;padding:8px 0;">まだメッセージはありません</div>';
    return;
  }
  const recent = list.slice(-3);
  feed.innerHTML = recent.map(m => {
    const safeName = escapeHtml(m.user_name || 'ハンター');
    const body = m.stamp_img ? '[スタンプ]' : escapeHtml(m.message || '');
    return `<div class="ship-chat-row"><b>${safeName}</b>${body}</div>`;
  }).join('');
  feed.scrollTop = feed.scrollHeight;
}

async function sendShipChat() {
  if (currentChatChannel === 'guild') return;
  const inp = document.getElementById('ship-chat-input');
  const text = inp ? inp.value.trim() : '';
  if (!text) return;
  if (inp) inp.value = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: userId,
        user_name: playerName,
        icon_json: JSON.stringify(iconConfig),
        channel: currentChatChannel,
        message: text,
        stamp_img: ''
      })
    });
    if (!res.ok) throw new Error();
    loadChat(false);
  } catch (e) {
    showToast('チャット送信に失敗しました');
  }
}
window.sendShipChat = sendShipChat;

async function loadChat(silent = false) {
  const box = document.getElementById('chat-messages');
  const feed = document.getElementById('ship-chat-feed');
  if (!box && !feed) return;
  if (chatLoading && silent) return;

  if (currentChatChannel === 'guild') {
    updateChatAdminControls();
    renderShipChatFeed([]);
    if (box) {
      box.innerHTML = '<div style="color:#64748b;text-align:center;padding:44px 16px;font-size:13px;font-weight:bold;">🏰 ギルド機能は今後実装予定です</div>';
    }
    return;
  }

  const wasNearBottom = box ? (box.scrollHeight - box.scrollTop - box.clientHeight) < 80 : true;
  chatLoading = true;
  if (!silent) updateChatRefreshBtnState();
  try {
    const res = await fetch('/api/chat?channel=' + encodeURIComponent(currentChatChannel));
    if (!res.ok) throw new Error();
    const list = await res.json();
    renderShipChatFeed(list);

    if (!box) return;
    if (!Array.isArray(list) || list.length === 0) {
      box.innerHTML = '<div style="color:#94a3b8;text-align:center;padding:24px;font-size:12px;">まだメッセージはありません</div>';
      return;
    }
    const maxId = list[list.length - 1].id || 0;
    const hasNew = maxId > lastChatId;
    lastChatId = maxId;
    const adminMode = isChatAdmin();

    box.innerHTML = list.map(m => {
      let cfg = null;
      try { cfg = typeof m.icon_json === 'string' ? JSON.parse(m.icon_json) : m.icon_json; } catch (e) {}
      const d = m.created_at ? new Date(m.created_at) : null;
      const timeStr = d && !isNaN(d) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
      const safeName = escapeHtml(m.user_name || 'ハンター');
      const bodyHtml = m.stamp_img
        ? `<div style="margin-top:3px;"><img src="${m.stamp_img}" style="width:88px;height:88px;object-fit:contain;border-radius:8px;"></div>`
        : `<div style="font-size:13px;color:#1e293b;line-height:1.45;word-break:break-all;">${escapeHtml(m.message)}</div>`;
      const deleteBtnHtml = adminMode
        ? `<button onclick="event.stopPropagation();deleteChatMessage(${m.id})" style="margin-left:auto;background:#ffebee;color:#c62828;border:1px solid #ef9a9a;border-radius:5px;padding:1px 6px;font-size:10px;font-weight:bold;cursor:pointer;line-height:1.4;">削除</button>`
        : '';

      return `
        <div onclick="startChatReaction(${m.id}, '${safeName.replace(/'/g, "\\'")}')" style="display:flex;align-items:flex-start;gap:9px;padding:9px 4px;border-bottom:1px solid #f1f5f9;cursor:pointer;">
          ${renderMiniIconHtml(cfg)}
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
              <span style="font-size:12px;font-weight:bold;color:#1e293b;">${safeName}</span>
              <span style="font-size:10px;color:#94a3b8;">${timeStr}</span>
              ${deleteBtnHtml}
            </div>
            ${bodyHtml}
            ${renderReactionBadges(m.id, m.reactions)}
          </div>
        </div>
      `;

    }).join('');

    if (!silent || wasNearBottom) {
      scrollChatToBottom();
    } else if (hasNew) {
      const btn = document.getElementById('chat-latest-btn');
      if (btn) btn.style.display = 'block';
    }
  } catch (e) {
    if (!silent && box) box.innerHTML = '<div style="color:#94a3b8;text-align:center;padding:20px;font-size:12px;">チャットを読み込めませんでした</div>';
    if (!silent && feed) feed.innerHTML = '<div style="color:#94a3b8;font-size:10.5px;text-align:center;padding:8px 0;">チャットを読み込めませんでした</div>';
  } finally {
    chatLoading = false;
    updateChatRefreshBtnState();
    updateChatAdminControls();
  }
}

async function sendChat(stampImg = null) {
  if (currentChatChannel === 'guild') return;
  const inp = document.getElementById('chat-input');
  const text = stampImg ? '' : (inp ? inp.value.trim() : '');
  if (!stampImg && !text) return;
  if (inp && !stampImg) inp.value = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: userId,
        user_name: playerName,
        icon_json: JSON.stringify(iconConfig),
        channel: currentChatChannel,
        message: text,
        stamp_img: stampImg || ''
      })
    });
    if (!res.ok) throw new Error();
    loadChat(false);
  } catch (e) {
    alert('チャット送信に失敗しました');
  }
}
function renderChatStampBar() {
  const bar = document.getElementById('chat-stamp-bar');
  if (!bar) return;
  const list = Array.isArray(aiStamps) ? aiStamps : [];
  if (list.length === 0) {
    bar.innerHTML = '<div style="grid-column:1/-1;font-size:11px;color:#94a3b8;text-align:center;padding:12px;">「アトリエ」タブでスタンプを作るとここに横5列で並びます</div>';
  } else {
    bar.innerHTML = list.map((st, idx) => {
      const imgUrl = typeof st === 'string' ? st : (st.img || '');
      return `
        <div onclick="onSelectChatStamp(${idx})" style="aspect-ratio:1/1;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;display:flex;align-items:center;justify-content:center;padding:2px;cursor:pointer;overflow:hidden;">
          <img src="${imgUrl}" style="width:100%;height:100%;object-fit:contain;">
        </div>
      `;
    }).join('');
  }
}

async function loadRanking() {
  const box = document.getElementById('ranking-list');
  if (!box) return;
  box.innerHTML = '読み込み中...';
  try {
    const res = await fetch('/api/ranking');
    if (!res.ok) throw new Error();
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      box.innerHTML = 'ランキングデータがありません';
      return;
    }
    box.innerHTML = list.map((r, idx) => `
      <div style="display:flex;justify-content:space-between;padding:6px 4px;border-bottom:1px solid #eceff1;">
        <span><b>${idx + 1}位</b> ${escapeHtml(r.user_name || 'ハンター')}</span>
        <span style="color:#ff7043;font-weight:bold;">Stage${r.max_stage || 1}-${r.max_floor || 1}</span>
      </div>
    `).join('');
  } catch (e) {
    box.innerHTML = 'ランキングを取得できませんでした';
  }
}

function changePlayerName() {
  const inp = document.getElementById('player-name');
  if (!inp) return;
  const val = inp.value.trim();
  if (val === 'testgem') {
    inp.value = playerName || 'ハンター';
    gem += 10000;
    updateUI();
    triggerAutoSave(true);
    showToast('テスト用 +10,000 GEM を追加しました！');
    return;
  }
  playerName = val || 'ハンター';
  if (document.getElementById('hud-name')) document.getElementById('hud-name').textContent = playerName;
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast('プレイヤー名を変更しました');
}


function updateIconPreview(shouldSave = true) {
  const selChar = document.getElementById('icon-char-sel');
  const selBg = document.getElementById('icon-bg-sel');
  if (selChar && selChar.options.length <= 1 && typeof ALL_MONSTER_SPECIES !== 'undefined') {
    selChar.innerHTML = `<option value="デフォルト">デフォルト（スライム）</option>` +
      ALL_MONSTER_SPECIES.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
    if (iconConfig && iconConfig.species) selChar.value = iconConfig.species;
  }
  if (selBg && Array.isArray(aiBackgrounds)) {
    const curVal = selBg.value;
    selBg.innerHTML = `<option value="-1">デフォルト背景</option>` +
      aiBackgrounds.map((b, i) => `<option value="${i}">AI背景 #${i + 1}</option>`).join('');
    if (iconConfig && typeof iconConfig.bgIdx === 'number' && iconConfig.bgIdx >= -1) {
      selBg.value = String(iconConfig.bgIdx);
    } else {
      selBg.value = curVal;
    }
  }

  if (!iconConfig) iconConfig = { species: 'デフォルト', bgIdx: -1, scale: 1.0, x: 0, y: 0, rotate: 0 };
  iconConfig.species = selChar ? selChar.value : (iconConfig.species || 'デフォルト');
  iconConfig.bgIdx = selBg ? Number(selBg.value) : -1;
  iconConfig.scale = Number(document.getElementById('icon-scale')?.value || 1.0);
  iconConfig.x = Number(document.getElementById('icon-x')?.value || 0);
  iconConfig.y = Number(document.getElementById('icon-y')?.value || 0);
  iconConfig.rotate = Number(document.getElementById('icon-rot')?.value || 0);

  const spName = iconConfig.species === 'デフォルト' ? 'スライム' : iconConfig.species;
  const disp = typeof getSpeciesDisplay === 'function' ? getSpeciesDisplay(spName) : 'EMBLEM:water:ス';
  const charLayer = document.getElementById('icon-char-layer');
  const previewBox = document.getElementById('icon-preview-box');
  const miniHud = document.getElementById('hud-my-icon');

  if (charLayer) {
    charLayer.innerHTML = renderSprite(disp, 64, '10px');
    charLayer.style.transform = `translate(${iconConfig.x}px, ${iconConfig.y}px) scale(${iconConfig.scale}) rotate(${iconConfig.rotate}deg)`;
  }
  const bgObj = (iconConfig.bgIdx >= 0 && Array.isArray(aiBackgrounds)) ? aiBackgrounds[iconConfig.bgIdx] : null;
  const bgUrl = bgObj ? (typeof bgObj === 'string' ? bgObj : bgObj.img) : '';
  if (previewBox) {
    previewBox.style.backgroundImage = bgUrl ? `url(${bgUrl})` : 'none';
    previewBox.style.backgroundColor = '#ffffff';
  }
  if (miniHud) {
    miniHud.innerHTML = `
      <div style="transform:translate(${Math.round(iconConfig.x * 0.3)}px,${Math.round(iconConfig.y * 0.3)}px) scale(${iconConfig.scale}) rotate(${iconConfig.rotate}deg);display:flex;align-items:center;justify-content:center;">
        ${renderSprite(disp, 30, '6px')}
      </div>
    `;
    miniHud.style.backgroundImage = bgUrl ? `url(${bgUrl})` : 'none';
    miniHud.style.backgroundColor = '#ffffff';
  }
  if (shouldSave && typeof triggerAutoSave === 'function') triggerAutoSave();
}

function openProfileEditModal() {
  updateIconPreview(false);
  const modal = document.getElementById('profile-edit-modal');
  if (modal) modal.style.display = 'flex';
}
window.openProfileEditModal = openProfileEditModal;

function closeProfileEditModal() {
  const modal = document.getElementById('profile-edit-modal');
  if (modal) modal.style.display = 'none';
}
window.closeProfileEditModal = closeProfileEditModal;

let currentBookStage = 1;
let currentBookDetailSpeciesName = '';

function getDiscoveredSpeciesSet() {
  const set = new Set();
  const validSpeciesSet = (typeof ALL_MONSTER_SPECIES !== 'undefined' && Array.isArray(ALL_MONSTER_SPECIES))
    ? new Set(ALL_MONSTER_SPECIES.map(sp => sp.name))
    : null;
  const addIfValid = (rawName) => {
    if (!rawName) return;
    const nm = typeof normalizeSpeciesName === 'function' ? normalizeSpeciesName(rawName) : rawName;
    if (!validSpeciesSet || validSpeciesSet.has(nm)) {
      set.add(nm);
    }
  };
  if (typeof discoveredSpecies === 'object' && discoveredSpecies) {
    Object.keys(discoveredSpecies).forEach(k => {
      if (discoveredSpecies[k]) addIfValid(k);
    });
  }
  if (Array.isArray(captured)) {
    captured.forEach(m => {
      if (m && m.name) addIfValid(m.name);
    });
  }
  if (typeof speciesSkins === 'object' && speciesSkins) {
    Object.keys(speciesSkins).forEach(k => {
      const sk = speciesSkins[k];
      if (sk && Array.isArray(sk.list) && sk.list.length > 0) {
        addIfValid(k);
      }
    });
  }
  return set;
}

function updateHomeBookCount() {
  const el = document.getElementById('home-book-count');
  if (!el) return;
  const set = getDiscoveredSpeciesSet();
  el.textContent = String(set.size);
}
window.updateHomeBookCount = updateHomeBookCount;

function openMonsterBookModal() {
  const modal = document.getElementById('monster-book-modal');
  if (!modal) return;

  const list = (typeof ALL_MONSTER_SPECIES !== 'undefined' && Array.isArray(ALL_MONSTER_SPECIES)) ? ALL_MONSTER_SPECIES : [];
  const discovered = getDiscoveredSpeciesSet();
  const ratioEl = document.getElementById('book-discovered-ratio');
  if (ratioEl) ratioEl.textContent = `${discovered.size}/${list.length || 100}`;

  renderMonsterBookGrid();
  modal.style.display = 'flex';
}
window.openMonsterBookModal = openMonsterBookModal;

function closeMonsterBookModal() {
  const modal = document.getElementById('monster-book-modal');
  if (modal) modal.style.display = 'none';
}
window.closeMonsterBookModal = closeMonsterBookModal;

function renderMonsterBookGrid() {
  const container = document.getElementById('book-grid');
  if (!container) return;

  const discovered = getDiscoveredSpeciesSet();
  const isAdmin = typeof isAdminUser === 'function' && isAdminUser();

  let html = '';
  for (let s = 1; s <= 10; s++) {
    const list = (typeof STAGE_MONSTERS !== 'undefined' && Array.isArray(STAGE_MONSTERS[s]))
      ? STAGE_MONSTERS[s]
      : ((typeof ALL_MONSTER_SPECIES !== 'undefined') ? ALL_MONSTER_SPECIES.filter(m => m.stage === s) : []);

    if (list.length === 0) continue;

    const stageInfo = typeof getStageInfo === 'function' ? getStageInfo(s) : { name: `ステージ${s}` };
    const discCount = list.filter(sp => discovered.has(sp.name)).length;

    html += `
      <div style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;background:#f0f9ff;border-left:4px solid #0288d1;padding:5px 8px;border-radius:4px;margin-bottom:6px;">
          <span style="font-size:12px;font-weight:bold;color:#0288d1;">Stage ${s} ${escapeHtml(stageInfo.name || '')}</span>
          <span style="font-size:10px;font-weight:bold;color:#64748b;">${discCount} / ${list.length}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;">
    `;

    html += list.map(sp => {
      const isFound = isAdmin || discovered.has(sp.name);
      const vis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp.name) : '/images/mon_slime.png';
      const elemInfo = typeof getElementInfo === 'function' ? getElementInfo(sp.elem) : { color: '#546e7a' };
      const safeName = escapeHtml(sp.name);
      const argName = sp.name.replace(/'/g, "\\'");

      if (!isFound) {
        return `
          <div style="aspect-ratio:1/1.08;border:1.5px dashed #cbd5e1;border-radius:8px;background:#f1f5f9;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:3px;opacity:0.7;">
            <div style="font-size:18px;color:#94a3b8;font-weight:bold;">？</div>
            <div style="font-size:8px;color:#94a3b8;margin-top:2px;">未発見</div>
          </div>
        `;
      }

      return `
        <div onclick="openBookDetailModal('${argName}')" style="aspect-ratio:1/1.08;border:1.5px solid #cbd5e1;border-radius:8px;background:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:3px;cursor:pointer;position:relative;overflow:hidden;">
          <span style="position:absolute;top:2px;right:3px;width:6px;height:6px;border-radius:50%;background:${elemInfo.color || '#546e7a'};"></span>
          <div style="flex:1;width:100%;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;">
            ${renderSprite(vis, 44, '10px')}
          </div>
          <div style="font-size:8px;font-weight:bold;color:#334155;width:100%;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${safeName}</div>
        </div>
      `;
    }).join('');

    html += `
        </div>
      </div>
    `;
  }

  container.innerHTML = html || '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:24px;">データがありません</div>';
}
window.renderMonsterBookGrid = renderMonsterBookGrid;

function openBookDetailModal(speciesName) {
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(speciesName) : null;
  if (!sp) return;
  currentBookDetailSpeciesName = sp.name;

  const modal = document.getElementById('book-detail-modal');
  if (!modal) return;

  const vis = typeof getDefaultMonsterVisual === 'function' ? getDefaultMonsterVisual(sp.name) : '/images/mon_slime.png';
  const stageInfo = typeof getStageInfo === 'function' ? getStageInfo(sp.stage) : { name: '' };
  const elemInfo = typeof getElementInfo === 'function' ? getElementInfo(sp.elem) : { name: '無', color: '#546e7a', bg: '#eceff1' };
  const sk = typeof getSkillById === 'function' ? getSkillById(sp.innateSkill) : null;
  const tr = typeof getMonsterTrait === 'function' ? getMonsterTrait(sp.innateTrait) : null;

  const spriteEl = document.getElementById('book-detail-sprite');
  if (spriteEl) spriteEl.innerHTML = renderSprite(vis, 84, '16px');

  const stageEl = document.getElementById('book-detail-stage');
  if (stageEl) stageEl.textContent = `Stage ${sp.stage} ${stageInfo.name || ''}`;

  const nameEl = document.getElementById('book-detail-name');
  if (nameEl) nameEl.textContent = sp.name;

  const elemEl = document.getElementById('book-detail-elem-badge');
  if (elemEl) {
    elemEl.textContent = `${elemInfo.name || '無'}属性`;
    elemEl.style.color = elemInfo.color || '#546e7a';
    elemEl.style.background = elemInfo.bg || '#eceff1';
  }

  const hpEl = document.getElementById('book-detail-hp');
  if (hpEl) hpEl.textContent = String(sp.baseHp || 0);

  const atkEl = document.getElementById('book-detail-atk');
  if (atkEl) atkEl.textContent = String(sp.baseAtk || 0);

  const defEl = document.getElementById('book-detail-def');
  if (defEl) defEl.textContent = String(sp.baseDef || 0);

  const ctEl = document.getElementById('book-detail-ct');
  if (ctEl) ctEl.textContent = `${Number(sp.ct || 2.0).toFixed(2)} 秒`;

  const skillEl = document.getElementById('book-detail-skill');
  if (skillEl) {
    skillEl.innerHTML = sk
      ? `<b>${escapeHtml(sk.name)}</b><div style="font-size:10px;color:#607d8b;font-weight:normal;">${escapeHtml(sk.desc || '')}</div>`
      : escapeHtml(sp.innateSkill || '-');
  }

  const traitEl = document.getElementById('book-detail-trait');
  if (traitEl) {
    traitEl.innerHTML = tr
      ? `<b>${escapeHtml(tr.name)}</b><div style="font-size:10px;color:#607d8b;font-weight:normal;">${escapeHtml(tr.desc || '')}</div>`
      : escapeHtml(sp.innateTrait || '-');
  }

  const adminBox = document.getElementById('book-admin-editor-section');
  const isAdmin = typeof isAdminUser === 'function' && isAdminUser();
  if (adminBox) {
    adminBox.style.display = isAdmin ? 'block' : 'none';
    if (isAdmin) {
      const nameInp = document.getElementById('book-admin-name-inp');
      const elemSel = document.getElementById('book-admin-elem-sel');
      const skillSel = document.getElementById('book-admin-skill-sel');
      if (nameInp) nameInp.value = sp.name;
      if (elemSel) elemSel.value = sp.elem || 'none';
      if (skillSel && typeof MONSTER_SKILLS !== 'undefined' && Array.isArray(MONSTER_SKILLS)) {
        skillSel.innerHTML = MONSTER_SKILLS.map(s => `<option value="${s.id}">${escapeHtml(s.name)} (${s.elem})</option>`).join('');
        skillSel.value = sp.innateSkill || 'tackle';
      }
      const traitSel = document.getElementById('book-admin-trait-sel');
      if (traitSel && typeof MONSTER_TRAITS !== 'undefined' && Array.isArray(MONSTER_TRAITS)) {
        traitSel.innerHTML = MONSTER_TRAITS.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
        traitSel.value = sp.innateTrait || 'valor';
      }
    }
  }

  modal.style.display = 'flex';
}
window.openBookDetailModal = openBookDetailModal;

function closeBookDetailModal() {
  const modal = document.getElementById('book-detail-modal');
  if (modal) modal.style.display = 'none';
}
window.closeBookDetailModal = closeBookDetailModal;

function saveAdminSpeciesOverride() {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  if (!currentBookDetailSpeciesName) return;

  const newName = document.getElementById('book-admin-name-inp')?.value.trim() || '';
  const newElem = document.getElementById('book-admin-elem-sel')?.value || '';
  const newSkillId = document.getElementById('book-admin-skill-sel')?.value || '';
  const newTraitId = document.getElementById('book-admin-trait-sel')?.value || '';

  const targetSpeciesName = currentBookDetailSpeciesName;
  if (typeof applySpeciesMasterOverride === 'function') {
    applySpeciesMasterOverride(targetSpeciesName, newName, newElem, newSkillId, newTraitId);
  }
  const updatedName = newName || targetSpeciesName;
  currentBookDetailSpeciesName = updatedName;

  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof updateUI === 'function') updateUI();
  renderMonsterBookGrid();
  openBookDetailModal(updatedName);
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
  showToast('種族デフォルトを更新しました');
}
window.saveAdminSpeciesOverride = saveAdminSpeciesOverride;

let currentSkillAdminTab = 'skill';

function openSkillAdminModal() {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  const modal = document.getElementById('skill-admin-modal');
  if (!modal) return;
  const searchInp = document.getElementById('skill-admin-search');
  if (searchInp) searchInp.value = '';
  switchSkillAdminTab(currentSkillAdminTab);
  modal.style.display = 'flex';
}
window.openSkillAdminModal = openSkillAdminModal;

function closeSkillAdminModal() {
  const modal = document.getElementById('skill-admin-modal');
  if (modal) modal.style.display = 'none';
}
window.closeSkillAdminModal = closeSkillAdminModal;

function renderUiAdminPreview(overrideW, overrideH) {
  const box = document.getElementById('ui-admin-start-btn-preview');
  if (!box) return;
  const cfg = typeof getStartBattleBtnConfig === 'function' ? getStartBattleBtnConfig() : { width: 156, height: 48 };
  const w = Number(overrideW) || cfg.width;
  const h = Number(overrideH) || cfg.height;
  const imgUrl = (typeof officialAssets === 'object' && officialAssets) ? officialAssets['ui:start_battle_btn'] : '';
  if (imgUrl && (String(imgUrl).startsWith('data:image') || String(imgUrl).startsWith('http') || String(imgUrl).startsWith('/'))) {
    box.innerHTML = `<img src="${escapeHtml(imgUrl)}" style="width:${w}px;height:${h}px;object-fit:contain;flex-shrink:0;">`;
  } else {
    box.textContent = '未設定（テキストボタン表示）';
  }
}
window.renderUiAdminPreview = renderUiAdminPreview;

function onUiAdminSizeInput() {
  const w = Number(document.getElementById('admin-start-btn-w')?.value) || 156;
  const h = Number(document.getElementById('admin-start-btn-h')?.value) || 48;
  const wVal = document.getElementById('admin-start-btn-w-val');
  const hVal = document.getElementById('admin-start-btn-h-val');
  if (wVal) wVal.textContent = String(w);
  if (hVal) hVal.textContent = String(h);
  renderUiAdminPreview(w, h);
  if (typeof updateStartBattleBtnArt === 'function') {
    updateStartBattleBtnArt({ width: w, height: h });
  }
}
window.onUiAdminSizeInput = onUiAdminSizeInput;

async function saveUiAdminStartBtnSize(btnEl) {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  const w = Math.min(280, Math.max(60, Number(document.getElementById('admin-start-btn-w')?.value) || 156));
  const h = Math.min(120, Math.max(24, Number(document.getElementById('admin-start-btn-h')?.value) || 48));
  const statusEl = document.getElementById('ui-admin-status');
  if (statusEl) statusEl.textContent = 'サイズを保存中...';
  const ok = await persistAdminMetaOverride('meta:ui_start_btn_config', JSON.stringify({ width: w, height: h }), btnEl);
  if (!ok) {
    if (statusEl) statusEl.textContent = 'サイズの保存に失敗しました';
    return;
  }
  if (typeof updateStartBattleBtnArt === 'function') updateStartBattleBtnArt();
  renderUiAdminPreview(w, h);
  if (statusEl) statusEl.textContent = `サイズ保存完了（${w}×${h}px / 全プレイヤーに反映）`;
  showToast('【管理者】戦闘開始ボタンのサイズを保存しました！');
}
window.saveUiAdminStartBtnSize = saveUiAdminStartBtnSize;

function openUiAdminModal() {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  const modal = document.getElementById('ui-admin-modal');
  if (!modal) return;
  const statusEl = document.getElementById('ui-admin-status');
  if (statusEl) statusEl.textContent = '';
  const cfg = typeof getStartBattleBtnConfig === 'function' ? getStartBattleBtnConfig() : { width: 156, height: 48 };
  const wInp = document.getElementById('admin-start-btn-w');
  const hInp = document.getElementById('admin-start-btn-h');
  const wVal = document.getElementById('admin-start-btn-w-val');
  const hVal = document.getElementById('admin-start-btn-h-val');
  if (wInp) wInp.value = String(cfg.width);
  if (hInp) hInp.value = String(cfg.height);
  if (wVal) wVal.textContent = String(cfg.width);
  if (hVal) hVal.textContent = String(cfg.height);
  renderUiAdminPreview(cfg.width, cfg.height);
  modal.style.display = 'flex';
}
window.openUiAdminModal = openUiAdminModal;

function closeUiAdminModal() {
  const modal = document.getElementById('ui-admin-modal');
  if (modal) modal.style.display = 'none';
  if (typeof updateStartBattleBtnArt === 'function') updateStartBattleBtnArt();
}
window.closeUiAdminModal = closeUiAdminModal;

function switchSkillAdminTab(tab) {
  currentSkillAdminTab = tab === 'trait' ? 'trait' : 'skill';
  const skBtn = document.getElementById('skill-admin-tab-skill');
  const trBtn = document.getElementById('skill-admin-tab-trait');
  if (skBtn) {
    const active = currentSkillAdminTab === 'skill';
    skBtn.classList.toggle('active', active);
    skBtn.style.background = active ? '#e1f5fe' : '#f1f5f9';
    skBtn.style.color = active ? '#0277bd' : '#475569';
    skBtn.style.borderColor = active ? '#4fc3f7' : '#cbd5e1';
  }
  if (trBtn) {
    const active = currentSkillAdminTab === 'trait';
    trBtn.classList.toggle('active', active);
    trBtn.style.background = active ? '#e1f5fe' : '#f1f5f9';
    trBtn.style.color = active ? '#0277bd' : '#475569';
    trBtn.style.borderColor = active ? '#4fc3f7' : '#cbd5e1';
  }
  renderSkillAdminList();
}
window.switchSkillAdminTab = switchSkillAdminTab;

function renderSkillAdminList() {
  const box = document.getElementById('skill-admin-list');
  if (!box) return;
  const q = String(document.getElementById('skill-admin-search')?.value || '').trim().toLowerCase();
  const isSkill = currentSkillAdminTab === 'skill';
  const rawList = isSkill
    ? (typeof MONSTER_SKILLS !== 'undefined' && Array.isArray(MONSTER_SKILLS) ? MONSTER_SKILLS : [])
    : (typeof MONSTER_TRAITS !== 'undefined' && Array.isArray(MONSTER_TRAITS) ? MONSTER_TRAITS : []);

  const filtered = rawList.filter(item => {
    if (!q) return true;
    const noStr = `no.${String(item.no || 0).padStart(3, '0')} ${item.no || ''}`;
    return noStr.includes(q)
      || String(item.name || '').toLowerCase().includes(q)
      || String(item.desc || '').toLowerCase().includes(q)
      || String(item.id || '').toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:24px;">該当する項目がありません</div>';
    return;
  }

  box.innerHTML = filtered.map(item => {
    const noLabel = `No.${String(item.no || 0).padStart(3, '0')}`;
    const safeId = escapeHtml(item.id);
    const argId = String(item.id || '').replace(/'/g, "\\'");
    const safeName = escapeHtml(item.name || '');
    const safeDesc = escapeHtml(item.desc || '');
    const saveFn = isSkill ? 'saveAdminSkillName' : 'saveAdminTraitName';
    const subTag = isSkill
      ? `${escapeHtml(item.type || 'attack')} / ${escapeHtml(item.elem || 'none')}`
      : escapeHtml(item.cat || '');

    return `
      <div style="border:1px solid #cbd5e1;border-radius:10px;padding:8px 10px;margin-bottom:8px;background:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span style="font-size:10.5px;font-weight:bold;color:#0288d1;font-family:monospace;">${noLabel}</span>
          <span style="font-size:9.5px;color:#64748b;background:#e2e8f0;padding:1px 6px;border-radius:6px;">${subTag}</span>
        </div>
        <div style="font-size:10px;color:#475569;margin-bottom:6px;line-height:1.35;">${safeDesc}</div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input class="inp" id="skill-admin-inp-${safeId}" value="${safeName}" maxlength="24" style="margin-bottom:0;flex:1;padding:6px 8px;font-size:12.5px;">
          <button class="btn-blue" style="width:auto;padding:6px 12px;font-size:11.5px;flex-shrink:0;" onclick="${saveFn}('${argId}', this)">保存</button>
        </div>
      </div>
    `;
  }).join('');
}
window.renderSkillAdminList = renderSkillAdminList;

async function persistAdminMetaOverride(assetKey, nextJson, btnEl) {
  const prevText = btnEl ? btnEl.textContent : '保存';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = '保存中...';
  }
  try {
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: userId,
        asset_key: assetKey,
        image_data: nextJson
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'save_failed');
    }
    if (typeof officialAssets !== 'object' || !officialAssets) officialAssets = {};
    officialAssets[assetKey] = nextJson;
    try {
      localStorage.setItem('ff_official_assets_cache', JSON.stringify(officialAssets));
      localStorage.setItem('ff_official_assets_updated_at', Date.now().toString());
    } catch (e) {}
    return true;
  } catch (e) {
    showToast('サーバー保存に失敗しました');
    return false;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = prevText;
    }
  }
}

async function saveAdminSkillName(skillId, btnEl) {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  const inp = document.getElementById(`skill-admin-inp-${skillId}`);
  const trimmed = String(inp ? inp.value : '').trim();
  if (!trimmed) {
    showToast('空欄では保存できません');
    if (inp) inp.focus();
    return;
  }
  const baseMap = (typeof skillOverrides === 'object' && skillOverrides && !Array.isArray(skillOverrides)) ? { ...skillOverrides } : {};
  baseMap[skillId] = trimmed;
  const ok = await persistAdminMetaOverride('meta:skill_overrides', JSON.stringify(baseMap), btnEl);
  if (!ok) return;
  if (typeof setSkillNameOverride === 'function') setSkillNameOverride(skillId, trimmed);
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof updateUI === 'function') updateUI();
  renderMonsterBookGrid();
  if (currentBookDetailSpeciesName && document.getElementById('book-detail-modal')?.style.display === 'flex') {
    openBookDetailModal(currentBookDetailSpeciesName);
  }
  showToast(`「${trimmed}」に更新しました（全プレイヤー共通）`);
}
window.saveAdminSkillName = saveAdminSkillName;

async function saveAdminTraitName(traitId, btnEl) {
  if (typeof isAdminUser !== 'function' || !isAdminUser()) return;
  const inp = document.getElementById(`skill-admin-inp-${traitId}`);
  const trimmed = String(inp ? inp.value : '').trim();
  if (!trimmed) {
    showToast('空欄では保存できません');
    if (inp) inp.focus();
    return;
  }
  const baseMap = (typeof traitOverrides === 'object' && traitOverrides && !Array.isArray(traitOverrides)) ? { ...traitOverrides } : {};
  baseMap[traitId] = trimmed;
  const ok = await persistAdminMetaOverride('meta:trait_overrides', JSON.stringify(baseMap), btnEl);
  if (!ok) return;
  if (typeof setTraitNameOverride === 'function') setTraitNameOverride(traitId, trimmed);
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof updateUI === 'function') updateUI();
  renderMonsterBookGrid();
  if (currentBookDetailSpeciesName && document.getElementById('book-detail-modal')?.style.display === 'flex') {
    openBookDetailModal(currentBookDetailSpeciesName);
  }
  showToast(`「${trimmed}」に更新しました（全プレイヤー共通）`);
}
window.saveAdminTraitName = saveAdminTraitName;

function initShipChatBar() {
  loadChat(false);
  if (!chatPollTimer) chatPollTimer = setInterval(() => loadChat(true), 5000);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initShipChatBar);
} else {
  initShipChatBar();
}
