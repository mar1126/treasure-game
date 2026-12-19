// ゲーム内AI一括開発コンソール（ファイル指定読み込み＋503自動リトライ＋日本語エラー解説版）(dev-console.js)
let devBatchFiles = new Array();
let devChatHistory = new Array();
let devAttachments = new Array();
let devRepoFileList = new Array();
let devSelectedFileKeys = new Set();
let devCachedFiles = new Array();
let devCacheLoadedAt = 0;
let devAutoSelectSuggested = true;
let devLastRunState = null;
let devLastCommitHistory = new Array();
const DEV_ADMIN_USER_IDS = ['H-ORM8PM4M'];

function isDevAdminUser() {
  const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');
  return DEV_ADMIN_USER_IDS.includes(String(currentUid || ''));
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDevErrorWithJapaneseHelp(status, rawDetail) {
  const code = Number(status) || 0;
  let detail = String(rawDetail || '').trim();
  if (/^\s*<(!DOCTYPE|html)/i.test(detail)) {
    detail = 'HTMLエラーページが返却されました（サーバー混雑・タイムアウト）';
  } else if (detail.length > 220) {
    detail = detail.slice(0, 220) + '...';
  }

  let help = '';
  if (code === 502 || code === 503 || code === 504) {
    help = 'サーバー（Cloudflare / GitHub / Google API）が一時的に混雑・タイムアウトしています。対象ファイルを1〜2個に絞るか、30秒ほど待ってから再試行してください。';
  } else if (code === 429) {
    help = 'APIの1分間あたりの利用上限（レート制限）に達しました。対象ファイルを絞るか、1分ほど待ってから再試行してください。';
  } else if (code === 401 || code === 403) {
    help = 'APIキーまたはGitHubトークンの認証エラー・アクセス権限不足です。';
  } else if (code === 404) {
    help = '指定されたAPIエンドポイントまたはモデルが見つかりません。';
  } else if (code === 422) {
    help = 'AIが生成した差分パッチの照合または安全チェックで弾かれました。対象ファイルを絞って再試行してください。';
  } else if (code >= 500) {
    help = 'サーバー内部で処理エラーが発生しました（タイムアウトや構文エラーの可能性があります）。';
  }

  const head = code > 0 ? `HTTP ${code}${detail ? ': ' + detail : ''}` : (detail || '通信エラーが発生しました');
  return help ? `${head}\n💡 原因と対処法: ${help}` : head;
}

async function fetchDevAgentWithRetry(payload, statusEl, loadingBaseText) {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0 && loadingBaseText) {
      setDevStatus(`${loadingBaseText}（サーバー混雑のため自動再試行中 ${attempt}/${maxRetries}...）`);
    }
    const res = await fetch('/api/dev-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const rawResp = await res.text();
    let data = {};
    let isJson = false;
    try {
      data = JSON.parse(rawResp);
      isJson = true;
    } catch (_) {}

    if (res.ok && isJson && data.ok) {
      return data;
    }

    // 504/524での二重実行によるトークン無駄遣いを防ぐため、502/503のみ再試行
    if ((res.status === 502 || res.status === 503) && attempt < maxRetries) {
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }

    const errDetail = (isJson && data.error) ? data.error : rawResp;
    throw new Error(formatDevErrorWithJapaneseHelp(res.status, errDetail));
  }
}

async function fetchDevAgentStream(payload, statusEl) {
  const res = await fetch('/api/dev-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const rawResp = await res.text();
    let data = {};
    let isJson = false;
    try {
      data = JSON.parse(rawResp);
      isJson = true;
    } catch (_) {}
    if (!res.ok || !isJson || !data.ok) {
      const errDetail = (isJson && data.error) ? data.error : rawResp;
      throw new Error(formatDevErrorWithJapaneseHelp(res.status, errDetail));
    }

    // 非同期KVジョブが開始された場合は3秒ごとに結果を確認（100秒タイムアウト完全回避）
    if (data.asyncStarted && data.jobId) {
      const startTime = Date.now();
      const maxWaitMs = 300000;
      while (Date.now() - startTime < maxWaitMs) {
        await new Promise(r => setTimeout(r, 3000));
        const sec = Math.floor((Date.now() - startTime) / 1000);
        const pollRes = await fetch('/api/dev-agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'check_job',
            jobId: data.jobId,
            userId: payload.userId
          })
        });
        const pollData = await pollRes.json().catch(() => ({}));
        if (!pollRes.ok) {
          throw new Error(formatDevErrorWithJapaneseHelp(pollRes.status, pollData.error || 'ジョブ確認失敗'));
        }
        if (pollData.status === 'running') {
          setDevStatus(`${pollData.progress || 'バックグラウンド生成中...'}（経過 ${sec}秒）`);
          continue;
        }
        if (pollData.status === 'done') {
          return pollData;
        }
        if (pollData.status === 'error') {
          throw new Error(formatDevErrorWithJapaneseHelp(pollData.httpStatus || 500, pollData.error));
        }
      }
      throw new Error(formatDevErrorWithJapaneseHelp(504, 'バックグラウンド生成が5分を超えたためタイムアウトしました。'));
    }

    return data;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalData = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':') || !trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;

      let evt;
      try {
        evt = JSON.parse(jsonStr);
      } catch (_) {
        continue;
      }

      if (evt.type === 'status' && evt.text) {
        setDevStatus(evt.text);
      } else if (evt.type === 'result' && evt.data) {
        finalData = evt.data;
      } else if (evt.type === 'error') {
        throw new Error(formatDevErrorWithJapaneseHelp(evt.status || 500, evt.error));
      }
    }
  }

  if (!finalData) {
    throw new Error(formatDevErrorWithJapaneseHelp(500, 'サーバーからの完了応答を受信する前に接続が終了しました。'));
  }

  return finalData;
}
function copyDevText(text, btn) {
  if (!text) return;
  const finish = () => {
    if (btn) {
      const orig = btn.getAttribute('data-orig-text') || btn.textContent;
      if (!btn.getAttribute('data-orig-text')) btn.setAttribute('data-orig-text', orig);
      btn.textContent = '✅ コピー完了';
      setTimeout(() => { btn.textContent = orig; }, 1500);
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(finish).catch(() => fallbackCopy(text, finish));
  } else {
    fallbackCopy(text, finish);
  }
}

function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
  if (cb) cb();
}

function copyDevLogMessage(btn) {
  const card = btn.closest('.dev-chat-card');
  if (!card) return;
  const bodyEl = card.querySelector('.dev-msg-body');
  if (bodyEl) {
    copyDevText(bodyEl.innerText || bodyEl.textContent, btn);
  }
}

function copyDevCodeBlock(elementId, btn) {
  const el = document.getElementById(elementId);
  if (el) {
    copyDevText(el.value || el.innerText || el.textContent, btn);
  }
}

function copyDevBatchPrompt(btn) {
  if (!Array.isArray(devBatchFiles) || devBatchFiles.length === 0) {
    alert('コピーする修正案がありません。');
    return;
  }
  const summary = document.getElementById('dev-summary-text')?.textContent || '';
  let promptText = `以下の修正案を反映してください。\n\n【変更要約】\n${summary}\n\n`;
  devBatchFiles.forEach((f, i) => {
    const currentCode = document.getElementById(`dev-batch-code-${i}`)?.value ?? f.code;
    const fileLabel = (f.repo ? f.repo + '/' : '') + f.path;
    promptText += `=== FILE: ${fileLabel} ===\n\`\`\`javascript\n${currentCode}\n\`\`\`\n\n`;
  });
  copyDevText(promptText.trim(), btn);
}

function initDevConsoleButton() {
  const existing = document.getElementById('dev-console-trigger');
  if (!isDevAdminUser()) {
    if (existing) existing.remove();
    return;
  }
  if (existing) return;
  const btn = document.createElement('button');
  btn.id = 'dev-console-trigger';
  btn.textContent = '🛠️ AI開発';
  btn.onclick = openDevConsoleModal;
  btn.style.cssText = 'position:fixed;bottom:64px;right:10px;z-index:9990;padding:6px 10px;border-radius:20px;border:1px solid #334155;background:rgba(15,23,42,0.88);color:#f8fafc;font-size:11px;font-weight:bold;box-shadow:0 2px 8px rgba(0,0,0,0.25);cursor:pointer;';
  document.body.appendChild(btn);
}

let devConsoleFullMode = false;

function toggleDevConsoleFullMode() {
  devConsoleFullMode = !devConsoleFullMode;
  const dialog = document.getElementById('dev-console-dialog');
  const btn = document.getElementById('dev-expand-btn');
  if (dialog) {
    if (devConsoleFullMode) {
      dialog.style.maxWidth = '920px';
      dialog.style.height = '94vh';
      if (btn) btn.textContent = '↙ 小さく戻す';
    } else {
      dialog.style.maxWidth = '480px';
      dialog.style.height = 'auto';
      if (btn) btn.textContent = '⤢ 画面拡大';
    }
  }
}

function setDevPresetInstruction(text) {
  const ta = document.getElementById('dev-instruction');
  if (ta) {
    ta.value = text;
    ta.focus();
  }
}

async function loadDevRepoFileList(forceReload = false) {
  const box = document.getElementById('dev-target-files-box');
  const countBadge = document.getElementById('dev-target-count');
  if (!box) return;
  if (devRepoFileList.length > 0 && !forceReload) {
    renderDevRepoFileChips();
    return;
  }
  box.innerHTML = '<span style="font-size:10px;color:#94a3b8;">⏳ ファイル一覧を取得中...</span>';
  try {
    const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');
    const data = await fetchDevAgentWithRetry({ action: 'list_files', userId: currentUid }, null, null);
    devRepoFileList = Array.isArray(data.files) ? data.files : new Array();
    renderDevRepoFileChips();
    if (countBadge && devSelectedFileKeys.size === 0) {
      countBadge.textContent = `未指定（全${devRepoFileList.length}ファイル対象）`;
    }
  } catch (e) {
    box.innerHTML = '<span style="font-size:10px;color:#f87171;">⚠️ 一覧取得失敗（未指定時は全ファイル対象）</span>';
  }
}

function toggleDevTargetFile(key) {
  if (devSelectedFileKeys.has(key)) {
    devSelectedFileKeys.delete(key);
  } else {
    devSelectedFileKeys.add(key);
  }
  renderDevRepoFileChips();
}

function clearDevTargetFiles() {
  devSelectedFileKeys.clear();
  renderDevRepoFileChips();
}

function renderDevRepoFileChips() {
  const box = document.getElementById('dev-target-files-box');
  const countBadge = document.getElementById('dev-target-count');
  if (!box) return;

  if (countBadge) {
    countBadge.textContent = devSelectedFileKeys.size > 0
      ? `✅ ${devSelectedFileKeys.size}ファイル指定中（高速・軽量）`
      : `未指定（全${devRepoFileList.length || '?'}ファイル対象）`;
    countBadge.style.color = devSelectedFileKeys.size > 0 ? '#4ade80' : '#94a3b8';
  }

  if (devRepoFileList.length === 0) {
    box.innerHTML = '<span style="font-size:10px;color:#94a3b8;">ファイル一覧がありません</span>';
    return;
  }

  box.innerHTML = devRepoFileList.map(f => {
    const active = devSelectedFileKeys.has(f.key);
    const isCached = devCachedFiles.some(cf => (cf.repo + ':' + cf.path) === f.key);
    const shortLabel = f.isMain ? f.path : `[サーバー] ${f.path}`;
    const bg = active ? '#0284c7' : '#0f172a';
    const border = active ? '#38bdf8' : (isCached ? '#15803d' : '#334155');
    const color = active ? '#ffffff' : '#cbd5e1';
    return `<button type="button" onclick="toggleDevTargetFile('${escHtml(f.key)}')" style="background:${bg};color:${color};border:1px solid ${border};border-radius:6px;padding:3px 7px;font-size:10px;font-family:monospace;cursor:pointer;white-space:nowrap;">${active ? '✓ ' : ''}${escHtml(shortLabel)}</button>`;
  }).join('');
  updateDevCacheBadge();
}
function updateDevCacheBadge() {
  const badge = document.getElementById('dev-cache-badge');
  const clearBtn = document.getElementById('dev-cache-clear-btn');
  if (badge) {
    if (devCachedFiles.length > 0) {
      const t = devCacheLoadedAt ? new Date(devCacheLoadedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      badge.textContent = `📦 ${devCachedFiles.length}件キャッシュ済 (${t}・GitHub通信0秒)`;
      badge.style.color = '#4ade80';
    } else {
      badge.textContent = '未読込（初回実行時または「📥 先読み」で保存）';
      badge.style.color = '#94a3b8';
    }
  }
  if (clearBtn) {
    clearBtn.style.display = devCachedFiles.length > 0 ? 'inline-block' : 'none';
  }
}

function mergeIntoDevCache(files) {
  if (!Array.isArray(files) || files.length === 0) return;
  const map = new Map();
  devCachedFiles.forEach(f => {
    if (f && f.path) map.set(`${f.repo || ''}:${f.path}`, f);
  });
  files.forEach(f => {
    if (f && f.path && typeof f.content === 'string') {
      map.set(`${f.repo || ''}:${f.path}`, { repo: f.repo, path: f.path, content: f.content });
    }
  });
  devCachedFiles = Array.from(map.values());
  devCacheLoadedAt = Date.now();
  renderDevRepoFileChips();
}

function setDevStatus(text) {
  const el = document.getElementById('dev-status-box');
  if (!el) return;
  const str = String(text || '').trim();
  if (!str) {
    el.textContent = '';
    el.style.display = 'none';
    return;
  }
  el.textContent = str;
  el.style.display = 'block';
  el.scrollTop = el.scrollHeight;
}

function clearDevRepoCache() {
  devCachedFiles = new Array();
  devCacheLoadedAt = 0;
  renderDevRepoFileChips();
  setDevStatus('🗑️ ブラウザ内のファイルキャッシュをクリアしました。');
}

async function preloadDevRepoCache() {
  if (!isDevAdminUser()) return alert('管理者権限がありません。');
  const btn = document.getElementById('dev-preload-btn');
  const statusEl = document.getElementById('dev-status-box');
  const selectedFiles = Array.from(devSelectedFileKeys);
  if (btn) btn.disabled = true;
  try {
    const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');

    if (selectedFiles.length === 0 && devRepoFileList.length === 0) {
      setDevStatus('📥 ファイル一覧を確認中...');
      await loadDevRepoFileList(false);
    }

    const targetList = selectedFiles.length > 0
      ? selectedFiles
      : devRepoFileList.map(f => f.key);

    if (targetList.length === 0) {
      const loadingText = '📥 全リポジトリのファイルを先読みキャッシュ中...';
      setDevStatus(loadingText);
      const data = await fetchDevAgentWithRetry({
        action: 'fetch_cache',
        targetFiles: new Array(),
        userId: currentUid
      }, statusEl, loadingText);
      const loaded = Array.isArray(data.files) ? data.files : new Array();
      if (loaded.length > 0) mergeIntoDevCache(loaded);
      setDevStatus(`✅ ${loaded.length}ファイルをブラウザにキャッシュしました！次の相談・パッチ生成が高速化されます。`);
      return;
    }

    const chunkSize = 6;
    let totalLoaded = 0;
    for (let i = 0; i < targetList.length; i += chunkSize) {
      const chunk = targetList.slice(i, i + chunkSize);
      const doneCount = Math.min(i + chunk.length, targetList.length);
      const loadingText = `📥 先読みキャッシュ中... (${doneCount}/${targetList.length}件)`;
      setDevStatus(loadingText);
      const data = await fetchDevAgentWithRetry({
        action: 'fetch_cache',
        targetFiles: chunk,
        userId: currentUid
      }, statusEl, loadingText);
      if (Array.isArray(data.files) && data.files.length > 0) {
        mergeIntoDevCache(data.files);
        totalLoaded += data.files.length;
      }
    }

    setDevStatus(`✅ ${totalLoaded}ファイルをブラウザにキャッシュしました！次の相談・パッチ生成が高速化されます。`);
  } catch (e) {
    setDevStatus('❌ 先読みエラー: ' + e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function toggleDevAutoSelectSuggested(chk) {
  devAutoSelectSuggested = Boolean(chk && chk.checked);
}

function openDevConsoleModal() {
  if (!isDevAdminUser()) {
    alert('管理者権限がありません。');
    return;
  }

  let modal = document.getElementById('dev-console-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'dev-console-modal';
    modal.onclick = closeDevConsoleModal;
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.8);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;z-index:9999;padding:10px;';
    modal.innerHTML = `
      <div id="dev-console-dialog" onclick="event.stopPropagation()" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:16px;padding:14px;width:100%;max-width:480px;max-height:94vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;transition:all 0.25s ease;box-shadow:0 20px 40px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:6px;">
          <div style="font-size:14px;font-weight:900;color:#38bdf8;display:flex;align-items:center;gap:6px;">
            <span>🛠️ AI開発コンソール</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button id="dev-expand-btn" onclick="toggleDevConsoleFullMode()" style="background:#1e293b;color:#94a3b8;border:1px solid #334155;border-radius:6px;padding:2px 8px;font-size:10px;font-weight:bold;cursor:pointer;">⤢ 画面拡大</button>
            <button onclick="closeDevConsoleModal()" style="background:#334155;color:#fff;border:none;border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer;">✕</button>
          </div>
        </div>

        <div style="background:#1e293b;border:1px solid #334155;border-radius:10px;padding:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:4px;">
            <div style="font-size:10.5px;font-weight:bold;color:#e2e8f0;">
              📂 読込ファイル指定: <span id="dev-target-count" style="font-weight:normal;color:#94a3b8;">読込中...</span>
            </div>
            <div style="display:flex;gap:4px;align-items:center;">
              <button id="dev-preload-btn" type="button" onclick="preloadDevRepoCache()" style="background:#065f46;color:#ecfdf5;border:1px solid #10b981;border-radius:5px;padding:2px 7px;font-size:9.5px;font-weight:bold;cursor:pointer;">📥 先読み</button>
              <button type="button" onclick="clearDevTargetFiles()" style="background:#0f172a;color:#cbd5e1;border:1px solid #475569;border-radius:5px;padding:2px 6px;font-size:9.5px;cursor:pointer;">全解除</button>
              <button type="button" onclick="loadDevRepoFileList(true)" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:5px;padding:2px 6px;font-size:9.5px;cursor:pointer;">🔄</button>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;padding:3px 6px;background:#0f172a;border-radius:6px;border:1px solid #334155;">
            <span id="dev-cache-badge" style="font-size:9.5px;color:#94a3b8;">未読込（初回実行時または「📥 先読み」で保存）</span>
            <button id="dev-cache-clear-btn" type="button" onclick="clearDevRepoCache()" style="display:none;background:#1e293b;color:#fca5a5;border:1px solid #7f1d1d;border-radius:4px;padding:1px 5px;font-size:9px;cursor:pointer;">🗑️ 破棄</button>
          </div>
          <div id="dev-target-files-box" style="display:flex;flex-wrap:wrap;gap:4px;max-height:86px;overflow-y:auto;"></div>
          <label style="display:flex;align-items:center;gap:5px;margin-top:6px;font-size:10px;color:#cbd5e1;cursor:pointer;">
            <input type="checkbox" checked onchange="toggleDevAutoSelectSuggested(this)" style="accent-color:#38bdf8;">
            <span>🎯 「相談」でAIが特定した対象ファイルを自動でチェックする</span>
          </label>
        </div>

        <div style="background:#1e293b;border:1px solid #334155;border-radius:10px;padding:6px 8px;display:flex;flex-direction:column;gap:6px;">
          <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <label for="dev-model-select" style="font-size:10.5px;font-weight:bold;color:#e2e8f0;white-space:nowrap;">モデル:</label>
              <select id="dev-model-select" style="flex:1;min-width:0;padding:4px 6px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:11px;font-family:monospace;">
                <option value="">自動（優先順6段階）</option>
                <option value="gemini-helium">gemini-helium (1st)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (2nd)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (3rd)</option>
                <option value="gemini-3.6-flash">gemini-3.6-flash (4th)</option>
                <option value="gemini-3-flash">gemini-3-flash (5th)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (6th)</option>
              </select>
            </div>
            <div style="display:flex;align-items:center;gap:4px;">
              <label for="dev-thinking-select" style="font-size:10.5px;font-weight:bold;color:#e2e8f0;white-space:nowrap;">思考:</label>
              <select id="dev-thinking-select" style="padding:4px 5px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:10.5px;">
                <option value="medium" selected>medium (高速・推奨)</option>
                <option value="high">high (精密・低速)</option>
                <option value="low">low (最速)</option>
                <option value="minimal">minimal (最小限)</option>
              </select>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:5px;font-size:10px;color:#cbd5e1;cursor:pointer;">
            <input type="checkbox" id="dev-use-search" style="accent-color:#38bdf8;">
            <span>🔍 Google検索を併用する（Tier 1有料枠向け・初期OFF）</span>
          </label>
        </div>

        <div id="dev-chat-log" style="background:#020617;border:1px solid #334155;border-radius:10px;padding:10px;max-height:200px;min-height:85px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;font-size:11.5px;line-height:1.45;">
          <div style="color:#64748b;font-style:italic;text-align:center;">💡 対象ファイルをタップで絞ると503/429エラーを防いで高速生成できます。</div>
        </div>

        <div id="dev-attachment-list" style="display:none;flex-wrap:wrap;gap:6px;padding:4px;"></div>

        <div style="background:#1e293b;border:1px solid #334155;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <label for="dev-instruction" style="font-size:11px;color:#cbd5e1;font-weight:bold;">指示・質問入力欄:</label>
            <button type="button" onclick="document.getElementById('dev-file-input').click()" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:6px;padding:2px 8px;font-size:10.5px;font-weight:bold;cursor:pointer;">📎 画像・ファイル添付</button>
            <input type="file" id="dev-file-input" multiple accept="image/*,.js,.html,.css,.json,.txt,.md,.sql" style="display:none;" onchange="handleDevFileSelect(event)">
          </div>
        <div id="dev-status-box" style="box-sizing:border-box;width:100%;flex-shrink:0;font-size:11.5px;line-height:1.55;color:#93c5fd;padding:4px 2px;margin:2px 0;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;display:none;"></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;flex-shrink:0;">
          <button id="dev-chat-btn" onclick="runDevChatSubmit('chat')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(37,99,235,0.3);">💬 相談・設計対話<br><span style="font-size:9.5px;font-weight:normal;opacity:0.9;">(コード変更なし)</span></button>
          <button id="dev-gen-btn" onclick="runDevChatSubmit('generate_batch')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(2,132,199,0.3);">差分パッチを一括生成</button>
        </div>
        <button id="dev-resume-btn" onclick="runDevResume()" style="display:none;width:100%;flex-shrink:0;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#78350f;color:#fef3c7;font-size:11.5px;font-weight:bold;cursor:pointer;">▶ 続きから再開（全コンテキストを引き継いで生成）</button>
<<<REPLACE>>>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button id="dev-chat-btn" onclick="runDevChatSubmit('chat')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(37,99,235,0.3);">💬 相談・設計対話<br><span style="font-size:9.5px;font-weight:normal;opacity:0.9;">(コード変更なし)</span></button>
          <button id="dev-gen-btn" onclick="runDevChatSubmit('generate_batch')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(2,132,199,0.3);">差分パッチを一括生成</button>
        </div>
        <button id="dev-resume-btn" onclick="runDevResume()" style="display:none;width:100%;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#78350f;color:#fef3c7;font-size:11.5px;font-weight:bold;cursor:pointer;">▶ 続きから再開（全コンテキストを引き継いで生成）</button>

        <div id="dev-preview-area" style="display:none;border-top:1px solid #334155;padding-top:10px;">
<<<REPLACE>>>
          <textarea id="dev-instruction" rows="3" placeholder="例：〇〇機能の不具合原因を教えて / party.jsの整理ボタンを修正して" style="display:block;width:100%;min-height:72px;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font-size:12px;line-height:1.45;resize:vertical;"></textarea>
        </div>

        <div id="dev-status-box" style="box-sizing:border-box;width:100%;flex-shrink:0;font-size:11.5px;line-height:1.55;color:#93c5fd;padding:4px 2px;margin:2px 0;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;display:none;"></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;flex-shrink:0;">
          <button id="dev-chat-btn" onclick="runDevChatSubmit('chat')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(37,99,235,0.3);">💬 相談・設計対話<br><span style="font-size:9.5px;font-weight:normal;opacity:0.9;">(コード変更なし)</span></button>
          <button id="dev-gen-btn" onclick="runDevChatSubmit('generate_batch')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(2,132,199,0.3);">差分パッチを一括生成</button>
        </div>
        <button id="dev-resume-btn" onclick="runDevResume()" style="display:none;width:100%;flex-shrink:0;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#78350f;color:#fef3c7;font-size:11.5px;font-weight:bold;cursor:pointer;">▶ 続きから再開（全コンテキストを引き継いで生成）</button>

        <div id="dev-preview-area" style="display:none;border-top:1px solid #334155;padding-top:10px;">
<<<REPLACE>>>
        <div id="dev-status-box" style="box-sizing:border-box;width:100%;flex-shrink:0;font-size:11.5px;line-height:1.55;color:#93c5fd;padding:4px 2px;margin:2px 0;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;display:none;"></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;flex-shrink:0;">
          <button id="dev-chat-btn" onclick="runDevChatSubmit('chat')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(37,99,235,0.3);">💬 相談・設計対話<br><span style="font-size:9.5px;font-weight:normal;opacity:0.9;">(コード変更なし)</span></button>
          <button id="dev-gen-btn" onclick="runDevChatSubmit('generate_batch')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(2,132,199,0.3);">差分パッチを一括生成</button>
        </div>
        <button id="dev-resume-btn" onclick="runDevResume()" style="display:none;width:100%;flex-shrink:0;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#78350f;color:#fef3c7;font-size:11.5px;font-weight:bold;cursor:pointer;">▶ 続きから再開（全コンテキストを引き継いで生成）</button>
<<<REPLACE>>>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button id="dev-chat-btn" onclick="runDevChatSubmit('chat')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(37,99,235,0.3);">💬 相談・設計対話<br><span style="font-size:9.5px;font-weight:normal;opacity:0.9;">(コード変更なし)</span></button>
          <button id="dev-gen-btn" onclick="runDevChatSubmit('generate_batch')" style="padding:9px;border-radius:8px;border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:11.5px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(2,132,199,0.3);">差分パッチを一括生成</button>
        </div>
        <button id="dev-resume-btn" onclick="runDevResume()" style="display:none;width:100%;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#78350f;color:#fef3c7;font-size:11.5px;font-weight:bold;cursor:pointer;">▶ 続きから再開（全コンテキストを引き継いで生成）</button>

        <div id="dev-preview-area" style="display:none;border-top:1px solid #334155;padding-top:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <div style="font-size:11px;font-weight:bold;color:#4ade80;">📋 一括修正の要約：</div>
            <button onclick="copyDevBatchPrompt(this)" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:4px;padding:3px 10px;font-size:10px;font-weight:bold;cursor:pointer;">📋 修整案提出プロンプトをコピー</button>
          </div>
          <div id="dev-summary-text" style="background:#1e293b;padding:8px;border-radius:8px;font-size:11.5px;color:#e2e8f0;margin-bottom:8px;"></div>
          <div id="dev-files-list" style="margin-bottom:8px;"></div>

          <button id="dev-ui-preview-btn" onclick="runDevUiPreview()" style="width:100%;padding:9px;border-radius:8px;border:none;background:#8b5cf6;color:#fff;font-size:12px;font-weight:bold;cursor:pointer;margin-bottom:8px;">👁️ 変更後のUI画面をプレビュー確認する</button>
          
          <div id="dev-iframe-container" style="display:none;margin-bottom:10px;text-align:center;">
            <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">📱 スマホ画面プレビュー枠（375px × 600px相当）</div>
            <div id="dev-iframe-wrapper" style="width:375px;height:600px;max-width:100%;margin:0 auto;border:2px solid #475569;border-radius:16px;overflow:hidden;background:#ffffff;box-shadow:0 4px 14px rgba(0,0,0,0.5);"></div>
          </div>

          <div style="display:flex;gap:6px;align-items:stretch;">
            <button id="dev-commit-btn" onclick="runDevBatchCommit()" style="flex:1;padding:10px;border-radius:8px;border:none;background:#16a34a;color:#fff;font-size:12.5px;font-weight:bold;cursor:pointer;">🚀 修正ファイルをGitHubへ一括保存する</button>
            <button id="dev-revert-btn" onclick="runDevRevertCommit()" style="display:none;padding:10px;border-radius:8px;border:1px solid #f87171;background:#991b1b;color:#fef2f2;font-size:11.5px;font-weight:bold;cursor:pointer;white-space:nowrap;">↩ 直前の保存を元に戻す</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const wrap = document.getElementById('dev-iframe-wrapper');
    if (wrap && !document.getElementById('dev-preview-iframe')) {
      const ifr = document.createElement('iframe');
      ifr.id = 'dev-preview-iframe';
      ifr.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      ifr.style.cssText = 'width:100%;height:100%;border:none;background:#ffffff;';
      wrap.appendChild(ifr);
    }
  }
  modal.style.display = 'flex';
  renderDevChatLog();
  loadDevRepoFileList(false);
  updateDevCacheBadge();
  const revertBtn = document.getElementById('dev-revert-btn');
  if (revertBtn) {
    revertBtn.style.display = (Array.isArray(devLastCommitHistory) && devLastCommitHistory.length > 0) ? 'block' : 'none';
  }
}

function closeDevConsoleModal() {
  const modal = document.getElementById('dev-console-modal');
  if (modal) modal.style.display = 'none';
}

async function handleDevFileSelect(event) {
  const files = Array.from(event.target.files || new Array());
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      const resized = await resizeImageFile(file, 1024);
      devAttachments.push({
        type: 'image',
        name: file.name,
        mimeType: resized.mimeType,
        data: resized.data,
        previewUrl: resized.previewUrl
      });
    } else {
      const text = await file.text();
      devAttachments.push({
        type: 'text',
        name: file.name,
        content: text
      });
    }
  }
  event.target.value = '';
  renderDevAttachments();
}
function resizeImageFile(file, maxSide) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) { h = Math.round(h * maxSide / w); w = maxSide; }
          else { w = Math.round(w * maxSide / h); h = maxSide; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, 0.85);
        resolve({
          mimeType,
          data: dataUrl.split(',')[1],
          previewUrl: dataUrl
        });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderDevAttachments() {
  const container = document.getElementById('dev-attachment-list');
  if (!container) return;
  if (devAttachments.length === 0) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }
  container.style.display = 'flex';
  container.innerHTML = devAttachments.map((att, idx) => {
    if (att.type === 'image') {
      return `
        <div style="position:relative;display:inline-flex;align-items:center;background:#0f172a;border:1px solid #475569;border-radius:6px;padding:3px;">
          <img src="${att.previewUrl}" style="width:36px;height:36px;object-fit:cover;border-radius:4px;">
          <span style="font-size:10px;color:#cbd5e1;max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 4px;">${escHtml(att.name)}</span>
          <button onclick="removeDevAttachment(${idx})" style="background:#ef4444;color:#fff;border:none;border-radius:50%;width:16px;height:16px;font-size:10px;line-height:1;cursor:pointer;">✕</button>
        </div>
      `;
    } else {
      return `
        <div style="display:inline-flex;align-items:center;background:#0f172a;border:1px solid #475569;border-radius:6px;padding:4px 6px;gap:4px;">
          <span style="font-size:10.5px;color:#a5f3fc;">📄 ${escHtml(att.name)}</span>
          <button onclick="removeDevAttachment(${idx})" style="background:#ef4444;color:#fff;border:none;border-radius:50%;width:16px;height:16px;font-size:10px;line-height:1;cursor:pointer;">✕</button>
        </div>
      `;
    }
  }).join('');
}

function removeDevAttachment(idx) {
  devAttachments.splice(idx, 1);
  renderDevAttachments();
}

function formatChatMessageHtml(text, msgIdx) {
  let codeCounter = 0;
  const parts = String(text || '').split(/(```[\s\(\S\)]*?```)/g);
  return parts.map(part => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\r?\n/, '');
      const cid = `dev-chat-code-${msgIdx}-${codeCounter++}`;
      return `
        <div style="margin:6px 0;background:#020617;border:1px solid #334155;border-radius:6px;overflow:hidden;">
          <div style="display:flex;justify-content:space-between;align-items:center;background:#1e293b;padding:3px 8px;border-bottom:1px solid #334155;">
            <span style="font-size:9.5px;color:#94a3b8;font-family:monospace;">CODE / PROMPT</span>
            <button onclick="copyDevCodeBlock('${cid}', this)" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:4px;padding:1px 6px;font-size:9.5px;font-weight:bold;cursor:pointer;">📋 コピー</button>
          </div>
          <pre id="${cid}" style="margin:0;padding:6px;font-family:monospace;font-size:10.5px;color:#a5f3fc;overflow-x:auto;white-space:pre-wrap;word-break:break-all;">${escHtml(inner)}</pre>
        </div>
      `;
    }
    return escHtml(part).replace(/\r?\n/g, '<br>');
  }).join('');
}

function renderDevChatLog() {
  const logEl = document.getElementById('dev-chat-log');
  if (!logEl) return;
  if (devChatHistory.length === 0) {
    logEl.innerHTML = '<div style="color:#64748b;font-style:italic;text-align:center;">💡 対象ファイルをタップで絞ると503/429エラーを防いで高速生成できます。</div>';
    return;
  }
  logEl.innerHTML = devChatHistory.map((msg, idx) => {
    const isUser = msg.role === 'user';
    const align = isUser ? 'flex-end' : 'flex-start';
    const bg = isUser ? '#1d4ed8' : '#1e293b';
    const border = isUser ? '#3b82f6' : '#334155';
    const label = isUser ? 'あなた' : '🤖 AIエンジニア';
    const copyBtn = !isUser
      ? `<button onclick="copyDevLogMessage(this)" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:4px;padding:1px 6px;font-size:9.5px;font-weight:bold;cursor:pointer;">📋 回答をコピー</button>`
      : '';
    return `
      <div class="dev-chat-card" style="align-self:${align};max-width:94%;background:${bg};border:1px solid ${border};border-radius:10px;padding:7px 9px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span style="font-size:9.5px;font-weight:bold;color:#93c5fd;">${label}</span>
          ${copyBtn}
        </div>
        <div class="dev-msg-body" style="color:#f8fafc;word-break:break-word;">${formatChatMessageHtml(msg.text, idx)}</div>
      </div>
    `;
  }).join('');
  logEl.scrollTop = logEl.scrollHeight;
}

async function runDevResume() {
  if (!devLastRunState) return alert('再開可能なタスクがありません。');
  const resumeBtn = document.getElementById('dev-resume-btn');
  if (resumeBtn) resumeBtn.style.display = 'none';
  const state = { ...devLastRunState };
  await runDevChatSubmit(state.actionType, true, state);
}

async function runDevChatSubmit(actionType, isResume = false, resumeState = null) {
  if (!isDevAdminUser()) return alert('管理者権限がありません。');

  const inputEl = document.getElementById('dev-instruction');
  const instruction = isResume ? (resumeState?.instruction || '') : inputEl?.value.trim();
  const statusEl = document.getElementById('dev-status-box');
  const chatBtn = document.getElementById('dev-chat-btn');
  const genBtn = document.getElementById('dev-gen-btn');
  const resumeBtn = document.getElementById('dev-resume-btn');
  const previewArea = document.getElementById('dev-preview-area');

  if (!instruction && devAttachments.length === 0 && (!isResume || !resumeState)) {
    return alert('指示文を入力するか、画像・ファイルを添付してください');
  }

  const images = isResume && resumeState?.images ? resumeState.images : devAttachments.filter(a => a.type === 'image').map(a => ({ mimeType: a.mimeType, data: a.data }));
  const attachments = isResume && resumeState?.attachments ? resumeState.attachments : devAttachments.filter(a => a.type === 'text').map(a => ({ name: a.name, content: a.content }));
  const targetFiles = isResume && resumeState?.targetFiles ? resumeState.targetFiles : Array.from(devSelectedFileKeys);
  const selectedModel = isResume && resumeState?.selectedModel !== undefined ? resumeState.selectedModel : (document.getElementById('dev-model-select')?.value || '');
  const thinkingLevel = isResume && resumeState?.thinkingLevel ? resumeState.thinkingLevel : (document.getElementById('dev-thinking-select')?.value || 'medium');
  const useSearch = isResume && resumeState?.useSearch !== undefined ? resumeState.useSearch : Boolean(document.getElementById('dev-use-search')?.checked);

  let cachedPayloadFiles = new Array();
  if (devCachedFiles.length > 0) {
    if (targetFiles.length > 0) {
      const selSet = new Set(targetFiles);
      cachedPayloadFiles = devCachedFiles.filter(f => selSet.has(`${f.repo}:${f.path}`) || selSet.has(f.path));
    } else if (devRepoFileList.length > 0) {
      const cachedKeySet = new Set(devCachedFiles.map(f => `${f.repo}:${f.path}`));
      const allCached = devRepoFileList.every(rf => cachedKeySet.has(rf.key));
      if (allCached) {
        cachedPayloadFiles = devCachedFiles;
      }
    } else {
      cachedPayloadFiles = devCachedFiles;
    }
  }
  const usingCache = cachedPayloadFiles.length > 0;

  const scopeTag = targetFiles.length > 0 ? `\n[対象指定: ${targetFiles.map(k => k.split(':').pop()).join(', ')}]` : '';
  const modelTag = selectedModel ? `\n[モデル指定: ${selectedModel}]` : '';
  const searchTag = useSearch ? '\n[Google検索: ON]' : '';
  const resumeTag = isResume ? '\n[▶ 続きから再開実行]' : '';
  const userDisplay = (instruction || '（添付ファイル送信）') + scopeTag + modelTag + searchTag + resumeTag + (devAttachments.length > 0 ? `\n[添付: ${devAttachments.map(a => a.name).join(', ')}]` : '');
  if (!isResume) {
    devChatHistory.push({ role: 'user', text: userDisplay });
    renderDevChatLog();
    if (inputEl) inputEl.value = '';
  }

  chatBtn.disabled = true;
  genBtn.disabled = true;
  if (resumeBtn) resumeBtn.disabled = true;
  const isConsult = actionType === 'chat';
  const cacheHint = usingCache ? '（キャッシュ利用）' : '';
  const resumeHint = isResume ? '（続きから再開中）' : '';
  const loadingBaseText = isConsult
    ? (targetFiles.length > 0 ? `指定${targetFiles.length}ファイルを参照して回答を作成中${cacheHint}${resumeHint}...` : `全リポジトリを参照して回答を作成中${cacheHint}${resumeHint}...`)
    : (targetFiles.length > 0 ? `指定${targetFiles.length}ファイルを解析して差分パッチを生成中${cacheHint}${resumeHint}...` : `全リポジトリを解析して差分パッチを生成中${cacheHint}${resumeHint}...`);
  setDevStatus(loadingBaseText);
  if (!isConsult && !isResume) {
    previewArea.style.display = 'none';
    const iframeContainer = document.getElementById('dev-iframe-container');
    if (iframeContainer) iframeContainer.style.display = 'none';
  }

  try {
    const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');
    const resumeContext = isResume && Array.isArray(resumeState?.existingBatchFiles) && resumeState.existingBatchFiles.length > 0
      ? {
          alreadyGenerated: resumeState.existingBatchFiles.map(f => ({
            repo: f.repo,
            path: f.path,
            reason: f.reason
          }))
        }
      : undefined;

    const data = await fetchDevAgentStream({
      action: actionType,
      mode: isConsult ? 'consult' : 'generate',
      instruction: instruction || '添付内容を確認してください',
      targetFiles,
      selectedModel,
      model: selectedModel,
      modelName: selectedModel,
      aiModel: selectedModel,
      modelId: selectedModel,
      thinkingLevel,
      thinking: thinkingLevel,
      thoughtLevel: thinkingLevel,
      useSearch,
      asyncJob: true,
      cachedFiles: usingCache ? cachedPayloadFiles : undefined,
      chatHistory: devChatHistory.slice(-6),
      images,
      attachments,
      resumeContext,
      userId: currentUid
    }, statusEl);

    devAttachments = new Array();
    renderDevAttachments();

    if (Array.isArray(data.fetchedFiles) && data.fetchedFiles.length > 0) {
      mergeIntoDevCache(data.fetchedFiles);
    }

    if (isConsult) {
      const replyText = data.reply || '回答を取得しました。';
      devChatHistory.push({ role: 'ai', text: replyText });
      renderDevChatLog();

      let autoNote = '';
      if (devAutoSelectSuggested && Array.isArray(data.suggestedFiles) && data.suggestedFiles.length > 0) {
        if (devRepoFileList.length === 0) {
          await loadDevRepoFileList(false);
        }
        const resolvedKeys = new Array();
        data.suggestedFiles.forEach(sf => {
          const s = String(sf || '').trim();
          if (!s) return;
          const hit = devRepoFileList.find(f => f.key === s || f.path === s || f.path.endsWith('/' + s));
          if (hit) resolvedKeys.push(hit.key);
          else if (s.includes(':')) resolvedKeys.push(s);
        });
        if (resolvedKeys.length > 0) {
          devSelectedFileKeys = new Set(resolvedKeys);
          renderDevRepoFileChips();
          autoNote = ` ｜ 🎯 推奨${resolvedKeys.length}ファイルを自動選択しました`;
        }
      }
      setDevStatus(`✅ ${data.scannedCount || '?'}ファイルを参照して回答しました${usingCache ? '（キャッシュ利用）' : ''}${autoNote}`);
    } else {
      const newFiles = data.files || new Array();
      if (isResume && Array.isArray(resumeState?.existingBatchFiles) && resumeState.existingBatchFiles.length > 0) {
        const mergedMap = new Map();
        resumeState.existingBatchFiles.forEach(f => mergedMap.set((f.repo ? f.repo + ':' : '') + f.path, f));
        newFiles.forEach(f => mergedMap.set((f.repo ? f.repo + ':' : '') + f.path, f));
        devBatchFiles = Array.from(mergedMap.values());
      } else {
        devBatchFiles = newFiles;
      }

      devLastRunState = null;
      if (resumeBtn) resumeBtn.style.display = 'none';

      const summaryText = data.summary || '一括修正案を作成しました';
      devChatHistory.push({ role: 'ai', text: `【修正案を作成しました】\n${summaryText}\n対象ファイル: ${devBatchFiles.map(f => f.path).join(', ') || 'なし'}` });
      renderDevChatLog();

      document.getElementById('dev-summary-text').textContent = summaryText;
      const listEl = document.getElementById('dev-files-list');
      if (devBatchFiles.length === 0) {
        listEl.innerHTML = '<div style="font-size:11px;color:#94a3b8;">変更が必要なファイルはありませんでした。</div>';
      } else {
        listEl.innerHTML = devBatchFiles.map((f, i) => `
          <div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px;margin-bottom:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px;">
              <div style="font-size:11.5px;font-weight:bold;color:#38bdf8;">📄 ${escHtml((f.repo ? f.repo + '/' : '') + f.path)}</div>
              <button onclick="copyDevCodeBlock('dev-batch-code-${i}', this)" style="background:#0f172a;color:#38bdf8;border:1px solid #0284c7;border-radius:4px;padding:2px 8px;font-size:9.5px;font-weight:bold;cursor:pointer;">📋 コードをコピー</button>
            </div>
            <div style="font-size:10.5px;color:#cbd5e1;margin:2px 0 6px;">${escHtml(f.reason)}</div>
            <textarea id="dev-batch-code-${i}" rows="5" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#020617;color:#a5f3fc;font-family:monospace;font-size:10px;">${escHtml(f.code)}</textarea>
          </div>
        `).join('');
      }

      previewArea.style.display = 'block';
      setDevStatus(`✅ ${data.scannedCount || '?'}ファイルを読み込み、${devBatchFiles.length}個の修正案を作成しました！`);
    }
  } catch (e) {
    setDevStatus('❌ エラー: ' + e.message);
    devLastRunState = {
      actionType,
      instruction,
      targetFiles,
      selectedModel,
      model: selectedModel,
      thinkingLevel,
      thinking: thinkingLevel,
      useSearch,
      images,
      attachments,
      existingBatchFiles: [...devBatchFiles]
    };
    if (resumeBtn) {
      resumeBtn.disabled = false;
      resumeBtn.style.display = 'block';
      const countNote = devBatchFiles.length > 0 ? `（${devBatchFiles.length}件生成済・続きから続行）` : '（再試行）';
      resumeBtn.textContent = `▶ 続きから再開${countNote}`;
    }
  } finally {
    chatBtn.disabled = false;
    genBtn.disabled = false;
    if (resumeBtn) resumeBtn.disabled = false;
  }
}
function isServerSideFile(path, code) {
  const p = String(path || '').trim().replace(/^\/+/, '');
  if (p.startsWith('functions/') || p.startsWith('api/') || p.includes('/functions/') || p.includes('worker.js')) {
    return true;
  }
  const c = String(code || '');
  if (/^\s*export\s+(default\s+|async\s+|function\s+|const\s+|let\s+|var\s+|class\s+|\{)/m.test(c)) {
    return true;
  }
  if (/^\s*import\s+[\s\S]*?\s+from\s+['"]/m.test(c)) {
    return true;
  }
  return false;
}

function runDevUiPreview() {
  if (!Array.isArray(devBatchFiles) || devBatchFiles.length === 0) {
    alert('プレビューする変更ファイルがありません。');
    return;
  }

  const container = document.getElementById('dev-iframe-container');
  const iframe = document.getElementById('dev-preview-iframe');
  if (!container || !iframe) return;

  const updatedFiles = devBatchFiles.map((f, i) => ({
    repo: f.repo,
    path: f.path,
    code: document.getElementById(`dev-batch-code-${i}`)?.value ?? f.code
  }));

  let baseHtml = '';
  const htmlFile = updatedFiles.find(f => f.path.endsWith('index.html') || f.path.endsWith('.html'));

  if (htmlFile) {
    baseHtml = htmlFile.code;
  } else {
    const cloneDoc = document.documentElement.cloneNode(true);
    const modal = cloneDoc.querySelector('#dev-console-modal');
    if (modal) modal.remove();
    const trigger = cloneDoc.querySelector('#dev-console-trigger');
    if (trigger) trigger.remove();
    baseHtml = '<!DOCTYPE html>\n' + cloneDoc.outerHTML;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(baseHtml, 'text/html');

  const head = doc.head || doc.getElementsByTagName('head')[0];
  if (head) {
    const existingBase = head.querySelector('base');
    if (existingBase) existingBase.remove();
    const baseTag = doc.createElement('base');
    baseTag.href = window.location.origin + '/';
    head.insertBefore(baseTag, head.firstChild);

    const errScript = doc.createElement('script');
    errScript.textContent = `
      window.addEventListener('error', function(e) {
        const div = document.createElement('div');
        div.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:rgba(220,38,38,0.95);color:#fff;font-size:11px;padding:6px;z-index:99999;font-family:monospace;word-break:break-all;';
        div.textContent = '⚠️ プレビュー内エラー: ' + e.message;
        document.body && document.body.appendChild(div);
      });
    `;
    head.insertBefore(errScript, head.firstChild);
  }

  const targetModal = doc.querySelector('#dev-console-modal');
  if (targetModal) targetModal.remove();
  const targetTrigger = doc.querySelector('#dev-console-trigger');
  if (targetTrigger) targetTrigger.remove();

  updatedFiles.forEach(file => {
    const fileName = file.path.split('/').pop();
    if (!fileName) return;

    if (fileName.endsWith('.css')) {
      const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
      let replaced = false;
      links.forEach(link => {
        const href = link.getAttribute('href') || '';
        if (href.includes(fileName)) {
          const style = doc.createElement('style');
          style.textContent = file.code;
          link.parentNode.replaceChild(style, link);
          replaced = true;
        }
      });
      if (!replaced && head) {
        const style = doc.createElement('style');
        style.textContent = file.code;
        head.appendChild(style);
      }
    } else if (fileName.endsWith('.js') && fileName !== 'dev-console.js') {
      if (isServerSideFile(file.path, file.code)) {
        return;
      }

      const scripts = Array.from(doc.querySelectorAll('script[src]'));
      let replaced = false;
      scripts.forEach(sc => {
        const src = sc.getAttribute('src') || '';
        if (src.includes(fileName)) {
          const inlineSc = doc.createElement('script');
          inlineSc.textContent = file.code;
          sc.parentNode.replaceChild(inlineSc, sc);
          replaced = true;
        }
      });
      if (!replaced && doc.body) {
        const inlineSc = doc.createElement('script');
        inlineSc.textContent = file.code;
        doc.body.appendChild(inlineSc);
      }
    }
  });

  const finalHtml = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  iframe.srcdoc = finalHtml;
  container.style.display = 'block';
  container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function runDevBatchCommit() {
  if (!isDevAdminUser()) return alert('管理者権限がありません。');
  if (!Array.isArray(devBatchFiles) || devBatchFiles.length === 0) return;

  const changes = devBatchFiles.map((f, i) => ({
    repo: f.repo,
    path: f.path,
    code: document.getElementById(`dev-batch-code-${i}`)?.value ?? f.code
  }));

  if (!confirm(`${changes.length}ファイル（${changes.map(c => (c.repo ? c.repo + '/' : '') + c.path).join(', ')}）をGitHubへ一括保存しますか？`)) return;

  const statusEl = document.getElementById('dev-status-box');
  const commitBtn = document.getElementById('dev-commit-btn');
  commitBtn.disabled = true;
  commitBtn.textContent = '⏳ 一括保存中...';

  try {
    const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');
    const data = await fetchDevAgentWithRetry({
      action: 'commit_batch',
      changes,
      userId: currentUid
    }, statusEl, '⏳ 一括保存中...');

    if (devCachedFiles.length > 0) {
      changes.forEach(c => {
        const hit = devCachedFiles.find(cf => (cf.repo === c.repo || !c.repo) && cf.path === c.path);
        if (hit) hit.content = c.code;
      });
      devCacheLoadedAt = Date.now();
      updateDevCacheBadge();
    }

    devLastCommitHistory = Array.isArray(data.commitHistory) ? data.commitHistory : new Array();
    const revertBtn = document.getElementById('dev-revert-btn');
    if (revertBtn) {
      revertBtn.style.display = devLastCommitHistory.length > 0 ? 'block' : 'none';
    }

    setDevStatus('🎉 ' + data.message);
    alert(data.message);
  } catch (e) {
    setDevStatus('❌ 保存エラー: ' + e.message);
  } finally {
    commitBtn.disabled = false;
    commitBtn.textContent = '🚀 修正ファイルをGitHubへ一括保存する';
  }
}

async function runDevRevertCommit() {
  if (!isDevAdminUser()) return alert('管理者権限がありません。');
  if (!Array.isArray(devLastCommitHistory) || devLastCommitHistory.length === 0) {
    return alert('元に戻せる直前の保存履歴がありません。');
  }

  if (!confirm('直前にGitHubへ保存したコミットを取り消し、保存前の状態へ元に戻しますか？')) return;

  const statusEl = document.getElementById('dev-status-box');
  const revertBtn = document.getElementById('dev-revert-btn');
  if (revertBtn) {
    revertBtn.disabled = true;
    revertBtn.textContent = '⏳ 元に戻しています...';
  }

  try {
    const currentUid = (typeof userId !== 'undefined' && userId) ? userId : localStorage.getItem('treasure_uid');
    const data = await fetchDevAgentWithRetry({
      action: 'revert_commit',
      revertTargets: devLastCommitHistory,
      userId: currentUid
    }, statusEl, '⏳ 直前の保存を元に戻しています...');

    devLastCommitHistory = new Array();
    devCachedFiles = new Array();
    devCacheLoadedAt = 0;
    updateDevCacheBadge();
    if (revertBtn) revertBtn.style.display = 'none';

    setDevStatus('↩ ' + (data.message || '直前の保存を元に戻しました。'));
    alert(data.message || '直前の保存を元に戻しました。');
  } catch (e) {
    setDevStatus('❌ ロールバックエラー: ' + e.message);
  } finally {
    if (revertBtn) {
      revertBtn.disabled = false;
      revertBtn.textContent = '↩ 直前の保存を元に戻す';
    }
  }
}

window.triggerAiSelfRepair = async function() {
  if (!isDevAdminUser()) {
    alert('管理者権限がありません。');
    return;
  }
  openDevConsoleModal();
  if (typeof hideSelfRepairBadge === 'function') {
    hideSelfRepairBadge();
  }

  const err = window._lastGameError;
  const ta = document.getElementById('dev-instruction');
  if (!err) {
    if (ta) {
      ta.value = '直近のエラー詳細が見つかりませんでした。コードを点検して不具合がないか確認してください。';
      ta.focus();
    }
    return;
  }

  const actionsText = Array.isArray(err.actions) && err.actions.length > 0
    ? err.actions.join('\n')
    : 'なし';

  const prompt = [
    'ゲーム実行中に以下のエラーが発生しました。原因を特定し、修正パッチを生成してください。',
    `【エラー内容】${err.message || '不明なエラー'}`,
    err.file ? `【発生ファイル】${err.file} (${err.line || '?'}:${err.col || '?'})` : '',
    `【発生時刻】${err.time || ''}`,
    `【スタックトレース】\n${err.stack || 'なし'}`,
    `【直前の操作履歴】\n${actionsText}`
  ].filter(Boolean).join('\n');

  if (ta) ta.value = prompt;

  if (err.file) {
    if (devRepoFileList.length === 0) {
      await loadDevRepoFileList(false);
    }
    const matched = devRepoFileList.find(f => f.path === err.file || f.path.endsWith('/' + err.file));
    if (matched) {
      devSelectedFileKeys.add(matched.key);
      renderDevRepoFileChips();
    }
  }

  runDevChatSubmit('generate_batch');
};

window.addEventListener('DOMContentLoaded', () => {
  initDevConsoleButton();
  setInterval(initDevConsoleButton, 2000);
});
