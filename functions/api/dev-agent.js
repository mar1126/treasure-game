// ゲーム内AI開発コンソール API（ファイル指定読み込み＋503リトライ＋4段階モデルリレー＋REASON完全除去版）
const ADMIN_USER_IDS = ['H-ORM8PM4M'];

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();
    const {
      action,
      mode,
      instruction,
      targetFiles,
      chatHistory,
      images,
      attachments,
      changes,
      commitMessage,
      userId,
      user_id
    } = body;

    const reqUserId = String(userId || user_id || '').trim();
    if (!ADMIN_USER_IDS.includes(reqUserId)) {
      return jsonRes({ error: 'アクセスが拒否されました（管理者権限が必要です）' }, 403);
    }

    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
      return jsonRes({ error: 'Cloudflareに GITHUB_TOKEN または GITHUB_REPO が設定されていません' }, 500);
    }

    const cleanRepo = s => String(s || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');

    const mainRepo = cleanRepo(env.GITHUB_REPO);
    const extraRepos = (env.GITHUB_EXTRA_REPOS || '')
      .split(',')
      .map(cleanRepo)
      .filter(Boolean);
    const allRepos = [mainRepo, ...extraRepos];

    const ghOrigin = ['https://', 'api.', 'github.com'].join('');
    const ghApi = (path) => ghOrigin + path;
    const ghHeaders = {
      'Authorization': 'Bearer ' + env.GITHUB_TOKEN.trim(),
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Cloudflare-Pages-DevAgent'
    };

    const targetExts = ['.html', '.js', '.css', '.json', '.sql', '.md', '.toml'];

    // 軽量ファイル一覧取得（ファイル指定UI用）
    if (action === 'list_files') {
      const fileList = [];
      for (const repo of allRepos) {
        const repoInfoRes = await fetchWithRetry(ghApi('/repos/' + repo), { headers: ghHeaders });
        if (!repoInfoRes.ok) {
          return jsonRes({ error: repo + ' 取得失敗 (' + repoInfoRes.status + ')' }, repoInfoRes.status);
        }
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const treeUrl = ghApi('/repos/' + repo + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1');
        const treeRes = await fetchWithRetry(treeUrl, { headers: ghHeaders });
        if (!treeRes.ok) continue;
        const treeData = await treeRes.json();

        (treeData.tree || []).forEach(item => {
          if (
            item.type === 'blob' &&
            targetExts.some(ext => item.path.toLowerCase().endsWith(ext)) &&
            !item.path.startsWith('.')
          ) {
            fileList.push({
              key: repo + ':' + item.path,
              repo,
              path: item.path,
              isMain: repo === mainRepo
            });
          }
        });
      }
      return jsonRes({ ok: true, mainRepo, files: fileList });
    }

    if (action === 'generate_batch' || action === 'chat') {
      if (!env.GEMINI_API_KEY) return jsonRes({ error: 'GEMINI_API_KEY が未設定です' }, 500);

      const selectedSet = Array.isArray(targetFiles) && targetFiles.length > 0
        ? new Set(targetFiles.map(s => String(s || '').trim()))
        : null;

      const validFiles = [];

      for (const repo of allRepos) {
        const repoUrl = ghApi('/repos/' + repo);
        const repoInfoRes = await fetchWithRetry(repoUrl, { headers: ghHeaders });
        if (!repoInfoRes.ok) {
          return jsonRes({ error: repo + ' 情報取得失敗 (HTTP ' + repoInfoRes.status + ')' }, repoInfoRes.status);
        }
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const treeUrl = ghApi('/repos/' + repo + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1');
        const treeRes = await fetchWithRetry(treeUrl, { headers: ghHeaders });
        if (!treeRes.ok) continue;
        const treeData = await treeRes.json();

        const blobs = (treeData.tree || []).filter(item => {
          if (item.type !== 'blob') return false;
          if (!targetExts.some(ext => item.path.toLowerCase().endsWith(ext))) return false;
          if (item.path.startsWith('.')) return false;
          if (selectedSet) {
            const fullKey = repo + ':' + item.path;
            return selectedSet.has(fullKey) || selectedSet.has(item.path);
          }
          return true;
        });

        const repoFiles = await Promise.all(blobs.map(async (blob) => {
          const fileUrl = ghApi('/repos/' + repo + '/contents/' + blob.path + '?ref=' + encodeURIComponent(branch));
          const res = await fetchWithRetry(fileUrl, { headers: ghHeaders });
          if (!res.ok) return null;
          const data = await res.json();
          return {
            repo,
            path: blob.path,
            content: decodeBase64Utf8(data.content)
          };
        }));

        repoFiles.filter(Boolean).forEach(f => validFiles.push(f));
      }

      if (validFiles.length === 0) {
        return jsonRes({ error: '指定されたファイルが見つかりませんでした。ファイル選択を確認してください。' }, 400);
      }

      const filesBlock = validFiles
        .map(f => '=== REPO: ' + f.repo + ' | FILE: ' + f.path + ' ===\n' + f.content + '\n=== END FILE ===')
        .join('\n\n');

      const attachBlock = Array.isArray(attachments) && attachments.length > 0
        ? '\n【ユーザー添付ファイル】\n' + attachments.map(a => '--- ' + a.name + ' ---\n' + a.content).join('\n\n')
        : '';

      const historyBlock = Array.isArray(chatHistory) && chatHistory.length > 0
        ? '\n【これまでの会話履歴】\n' + chatHistory.slice(-4).map(h => (h.role === 'user' ? 'ユーザー: ' : 'AI: ') + h.text).join('\n')
        : '';

      const isConsult = action === 'chat' || mode === 'consult';
      const scopeDesc = selectedSet
        ? 'ユーザーが指定した対象' + validFiles.length + 'ファイル（' + validFiles.map(f => f.path).join(', ') + '）'
        : '全リポジトリ内の全' + validFiles.length + 'ファイル';

      const promptLines = [
        'あなたはWebブラウザRPG（フロントエンド: ' + mainRepo + ' / セーブ・通信サーバー: ' + (extraRepos.join(', ') || 'なし') + '）の熟練エンジニアです。',
        scopeDesc + '、会話履歴、添付画像・添付ファイルを踏まえて回答してください。',
        ''
      ];

      if (isConsult) {
        promptLines.push(
          '【現在のモード：相談・設計対話モード】',
          '- 今回はまだファイル修正コードは出力せず、ユーザーの質問や相談・添付画像に対して分かりやすく日本語で回答・提案してください。',
          '- どのファイルのどの部分をどう直すべきか具体的に説明してください。'
        );
      } else {
        promptLines.push(
          '【現在のモード：ハイブリッド高速生成モード】',
          '- index.html や .css ファイルはパッチ（<<<PATCH>>>）を使わず、<<<FILE:' + mainRepo + ':index.html>>> の直下に、先頭から末尾まで省略なしの純粋なコードのみをそのまま出力すること。',
          '- <REASON> や <<<REASON>>> などの理由タグはコード内に絶対に出力しないこと（変更理由は <<<SUMMARY>>> の中にのみ書くこと）。',
          '- index.html を出力する際は <script src="/dev-console.js..."></script> を絶対に消さないこと。',
          '- .js ファイルのみ、変更箇所を <<<PATCH>>> <<<SEARCH>>> ... <<<REPLACE>>> ... <<<END_PATCH>>> の形式で出力すること。',
          '- 【絶対厳守】<<<SEARCH>>> の中には「// ...」「/* 省略 */」などの省略記号を絶対に書かないこと！元ファイルに実在する連続した3〜6行を一字一句そのままコピーして貼ること。',
          '- 【絶対厳守】提供されたファイル以外のファイルは出力しないこと。既存関数や変数を勝手に削除しないこと。',
          '- 必ず以下の専用ブロック形式で出力すること：',
          '',
          '<<<SUMMARY>>>',
          '全体の変更要約と各ファイルの変更理由（日本語）',
          '<<<END_SUMMARY>>>',
          '<<<FILE:' + mainRepo + ':ファイルパス>>>',
          '（index.html/cssなら完全な全文コード、.jsなら<<<PATCH>>>ブロック）',
          '<<<END_FILE>>>'
        );
      }

      promptLines.push(
        historyBlock,
        attachBlock,
        '',
        '【今回のユーザー指示】',
        instruction,
        '',
        '【対象ファイル群（' + validFiles.length + 'ファイル）】',
        filesBlock
      );

      const parts = [{ text: promptLines.join('\n') }];
      if (Array.isArray(images)) {
        images.forEach(img => {
          if (img && img.data) {
            parts.push({
              inline_data: {
                mime_type: img.mimeType || 'image/jpeg',
                data: img.data
              }
            });
          }
        });
      }
      const geminiOrigin = ['https://', 'generativelanguage.', 'googleapis.com'].join('');
      const models = [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash',
        'gemini-3.5-flash-lite'
      ];
      let aiJson = null;
      let usedModel = '';
      const skipNotes = [];
      let lastErr = '';

      for (const model of models) {
        const geminiUrl = geminiOrigin + '/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY.trim());
        const aiRes = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              maxOutputTokens: 32768,
              ...(model === 'gemini-4-hydrogen' ? { thinkingConfig: { thinkingLevel: 'low' } } : {})
            }
          })
        });

        if (aiRes.ok) {
          aiJson = await aiRes.json();
          usedModel = model;
          break;
        }
        lastErr = await aiRes.text();
        skipNotes.push(model + '(' + aiRes.status + ')');
      }

      if (!aiJson) {
        return jsonRes({ error: 'Gemini APIエラー (' + skipNotes.join(' -> ') + '): ' + lastErr.slice(0, 180) }, 500);
      }

      const modelBadge = skipNotes.length > 0
        ? '【使用モデル: ' + usedModel + ' / スキップ: ' + skipNotes.join(', ') + '】'
        : '【使用モデル: ' + usedModel + '】';

      const candList = Array.isArray(aiJson.candidates) ? aiJson.candidates : [];
      const cand0 = candList.length > 0 ? candList.at(0) : null;
      const partList = (cand0 && cand0.content && Array.isArray(cand0.content.parts)) ? cand0.content.parts : [];
      const part0 = partList.length > 0 ? partList.at(0) : null;
      const rawText = (part0 && typeof part0.text === 'string') ? part0.text : '';

      if (isConsult) {
        return jsonRes({
          ok: true,
          scannedCount: validFiles.length,
          usedModel,
          reply: rawText.trim() + '\n\n' + modelBadge
        });
      }

      const sumMatch = rawText.match(/<<<SUMMARY>>>([\s\S]*?)(?:<<<END_SUMMARY>>>|<<<FILE)/);
      const summary = (sumMatch ? sumMatch.at(1).trim() : '一括修正案を作成しました') + ' ' + modelBadge;

      const resultFiles = [];
      const failedFiles = [];
      const fileRegex = /<<<FILE\s*:\s*([^:>]+?)\s*:\s*([^>]+?)\s*>>>([\s\S]*?)(?:<<<END_FILE>>>|(?=<<<FILE\s*:)|$)/g;
      let m;
      while ((m = fileRegex.exec(rawText)) !== null) {
        const rawRepoStr = String(m.at(1) || '').trim();
        const fPath = String(m.at(2) || '').trim();
        if (!rawRepoStr || !fPath || rawRepoStr.includes('リポジトリ名') || rawRepoStr.includes('+') || fPath.includes('ファイルパス')) {
          continue;
        }
        const fRepo = cleanRepo(rawRepoStr) || mainRepo;
        let bodyText = String(m.at(3) || '');
        let reason = '';
        const rMatch = bodyText.match(/<{1,3}REASON>{1,3}([\s\S]*?)<{1,3}\/?(?:END_)?REASON>{1,3}/i);
        if (rMatch) {
          reason = rMatch.at(1).trim();
          bodyText = bodyText.replace(rMatch.at(0), '');
        }
        bodyText = bodyText.replace(/<{1,3}\/?(?:END_)?REASON>{1,3}/gi, '');

        const origObj = validFiles.find(vf => vf.repo === fRepo && vf.path === fPath);
        const newFileMatch = bodyText.match(/<<<NEW_FILE>>>([\s\S]*?)(?:<<<END_NEW_FILE>>>|$)/);

        if (newFileMatch) {
          const cleanNew = stripMdFence(newFileMatch.at(1));
          if (cleanNew && !hasBrokenMarkers(cleanNew)) {
            resultFiles.push({ repo: fRepo, path: fPath, reason, code: cleanNew });
          }
          continue;
        }

        if (origObj) {
          let mergedCode = origObj.content;
          const patchRegex = /<<<PATCH>>>([\s\S]*?)(?:<<<END_PATCH>>>|(?=<<<PATCH>>>)|$)/g;
          let pm;
          let appliedCount = 0;
          let totalPatches = 0;

          while ((pm = patchRegex.exec(bodyText)) !== null) {
            totalPatches++;
            const pBlock = String(pm.at(1) || '');
            const srMatch = pBlock.match(/<<<SEARCH>>>\r?\n?([\s\S]*?)\r?\n?<<<REPLACE>>>\r?\n?([\s\S]*)$/);
            if (srMatch) {
              const searchTxt = stripMdFence(srMatch.at(1));
              const replaceTxt = stripMdFence(srMatch.at(2));
              if (searchTxt) {
                const patched = applyFuzzyPatch(mergedCode, searchTxt, replaceTxt);
                if (patched !== null) {
                  mergedCode = patched;
                  appliedCount++;
                }
              }
            }
          }

          if (appliedCount > 0 && !hasBrokenMarkers(mergedCode)) {
            resultFiles.push({ repo: fRepo, path: fPath, reason, code: mergedCode });
          } else if (totalPatches === 0) {
            const fallbackCode = stripMdFence(bodyText);
            if (fallbackCode && !hasBrokenMarkers(fallbackCode)) {
              resultFiles.push({ repo: fRepo, path: fPath, reason, code: fallbackCode });
            } else {
              failedFiles.push(fPath);
            }
          } else {
            failedFiles.push(fPath);
          }
        }
      }
      if (resultFiles.length === 0) {
        const fence = '```';
        const mdBlockRegex = new RegExp(
          '(?:^|\\n)(?:#+\\s*|\\*\\*|`|【)?(?:([a-zA-Z0-9_-]+\\/[a-zA-Z0-9_.-]+)\\/)?([a-zA-Z0-9_.\\/-]+\\.(?:js|html|css|json|sql|md|toml))(?:`|\\*\\*|】)?[^\\n]*\\n+' +
            fence + '[a-zA-Z0-9_-]*\\r?\\n([\\s\\S]*?)\\r?\\n' + fence,
          'g'
        );
        let mdm;
        while ((mdm = mdBlockRegex.exec(rawText)) !== null) {
          const mdRepo = cleanRepo(mdm.at(1)) || '';
          const mdPath = String(mdm.at(2) || '').trim();
          const mdCode = String(mdm.at(3) || '').replace(/^\r?\n/, '').replace(/\r?\n$/, '');
          if (!mdPath || !mdCode || hasBrokenMarkers(mdCode)) continue;
          const matchedOrig = validFiles.find(vf =>
            (mdRepo ? vf.repo === mdRepo : true) &&
            (vf.path === mdPath || vf.path.endsWith('/' + mdPath))
          );
          const targetRepo = matchedOrig ? matchedOrig.repo : (mdRepo || mainRepo);
          const targetPath = matchedOrig ? matchedOrig.path : mdPath;
          if (!resultFiles.some(rf => rf.repo === targetRepo && rf.path === targetPath)) {
            resultFiles.push({
              repo: targetRepo,
              path: targetPath,
              reason: 'マークダウン形式の出力から自動抽出しました',
              code: mdCode
            });
          }
        }
      }

      if (resultFiles.length === 0 && failedFiles.length > 0) {
        return jsonRes({
          error: '差分パッチの照合または構文安全チェックで弾かれたため反映を中止しました（対象: ' + failedFiles.join(', ') + ' ' + modelBadge + '）。もう一度生成するか、対象を絞って再試行してください。'
        }, 422);
      }

      return jsonRes({
        ok: true,
        scannedCount: validFiles.length,
        usedModel,
        summary: failedFiles.length > 0
          ? summary + '\n（※安全チェック不一致のためスキップ: ' + failedFiles.join(', ') + '）'
          : summary,
        files: resultFiles
      });
    }

    if (action === 'commit_batch') {
      if (!Array.isArray(changes) || changes.length === 0) {
        return jsonRes({ error: '保存する変更ファイルがありません' }, 400);
      }

      const byRepo = {};
      changes.forEach(ch => {
        const r = cleanRepo(ch.repo) || mainRepo;
        if (!byRepo[r]) byRepo[r] = [];
        byRepo[r].push(ch);
      });

      const savedList = [];
      for (const [repo, repoChanges] of Object.entries(byRepo)) {
        const repoInfoRes = await fetchWithRetry(ghApi('/repos/' + repo), { headers: ghHeaders });
        if (!repoInfoRes.ok) return jsonRes({ error: repo + ' の情報取得に失敗しました (HTTP ' + repoInfoRes.status + ')' }, 500);
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const refRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch)), { headers: ghHeaders });
        if (!refRes.ok) return jsonRes({ error: repo + ' のブランチ取得に失敗しました (HTTP ' + refRes.status + ')' }, 500);
        const refData = await refRes.json();
        const latestCommitSha = refData.object.sha;

        const commitRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/commits/' + latestCommitSha), { headers: ghHeaders });
        const commitData = await commitRes.json();
        const baseTreeSha = commitData.tree.sha;

        const treeItems = repoChanges.map(ch => ({
          path: ch.path,
          mode: '100644',
          type: 'blob',
          content: ch.code
        }));

        const treeRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/trees'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
        });
        if (!treeRes.ok) return jsonRes({ error: repo + ' のGit Tree作成に失敗しました (HTTP ' + treeRes.status + ')' }, 500);
        const newTreeData = await treeRes.json();

        const newCommitRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/commits'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: commitMessage || 'AI DevConsole Batch (' + repoChanges.map(c => c.path).join(', ') + ')',
            tree: newTreeData.sha,
            parents: [latestCommitSha]
          })
        });
        if (!newCommitRes.ok) return jsonRes({ error: repo + ' のコミット作成に失敗しました (HTTP ' + newCommitRes.status + ')' }, 500);
        const newCommitData = await newCommitRes.json();

        const updateRefRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: newCommitData.sha })
        });
        if (!updateRefRes.ok) return jsonRes({ error: repo + ' のブランチ更新に失敗しました (HTTP ' + updateRefRes.status + ')' }, 500);

        repoChanges.forEach(c => savedList.push(repo + '/' + c.path));
      }

      return jsonRes({
        ok: true,
        message: savedList.length + 'ファイル（' + savedList.join(', ') + '）をGitHubへ一括保存しました！約30秒後に自動反映されます。'
      });
    }

    return jsonRes({ error: '不明なactionです' }, 400);
  } catch (e) {
    return jsonRes({ error: e.message || 'サーバーエラーが発生しました' }, 500);
  }
}

// GitHub / 通信の一時的な 502 / 503 / 504 エラーを自動リトライするヘルパー
async function fetchWithRetry(url, options, maxRetries = 2) {
  let lastRes = null;
  for (let i = 0; i <= maxRetries; i++) {
    lastRes = await fetch(url, options);
    if (lastRes.ok) return lastRes;
    if ((lastRes.status === 502 || lastRes.status === 503 || lastRes.status === 504) && i < maxRetries) {
      await new Promise(r => setTimeout(r, 700 * (i + 1)));
      continue;
    }
    break;
  }
  return lastRes;
}

function applyFuzzyPatch(sourceCode, searchBlock, replaceBlock) {
  const normSource = String(sourceCode || '').replace(/\r\n/g, '\n');
  const normSearch = String(searchBlock || '').replace(/\r\n/g, '\n');
  const normReplace = String(replaceBlock || '').replace(/\r\n/g, '\n');

  if (!normSearch.trim()) return null;

  if (normSource.includes(normSearch)) {
    return normSource.replace(normSearch, normReplace);
  }

  const srcLines = normSource.split('\n');
  const schLines = normSearch.split('\n');
  while (schLines.length > 0 && schLines.at(0).trim() === '') schLines.shift();
  while (schLines.length > 0 && schLines.at(-1).trim() === '') schLines.pop();
  if (schLines.length === 0) return null;

  const normLine = l => l.trim().replace(/\s+/g, ' ');
  const trimmedSch = schLines.map(normLine);

  for (let i = 0; i <= srcLines.length - trimmedSch.length; i++) {
    let matched = true;
    for (let j = 0; j < trimmedSch.length; j++) {
      if (normLine(srcLines[i + j]) !== trimmedSch[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return [...srcLines.slice(0, i), normReplace, ...srcLines.slice(i + trimmedSch.length)].join('\n');
    }
  }

  if (trimmedSch.length >= 4) {
    const head1 = trimmedSch.at(0), head2 = trimmedSch.at(1);
    const tail1 = trimmedSch.at(-2), tail2 = trimmedSch.at(-1);
    for (let i = 0; i < srcLines.length - 3; i++) {
      if (normLine(srcLines[i]) === head1 && normLine(srcLines[i + 1]) === head2) {
        for (let k = i + 2; k < Math.min(srcLines.length - 1, i + trimmedSch.length + 25); k++) {
          if (normLine(srcLines[k]) === tail1 && normLine(srcLines[k + 1]) === tail2) {
            return [...srcLines.slice(0, i), normReplace, ...srcLines.slice(k + 2)].join('\n');
          }
        }
      }
    }
  }
  return null;
}

function hasBrokenMarkers(code) {
  const c = String(code || '');
  return (
    c.includes('<<<') ||
    c.includes('>>>') ||
    c.includes('=== END FILE ===') ||
    /<<[a-zA-Z!/]/.test(c)
  );
}

function stripMdFence(txt) {
  const cleaned = String(txt || '')
    .replace(/\r\n/g, '\n')
    .replace(/<{1,3}REASON>{1,3}[\s\S]*?<{1,3}\/?(?:END_)?REASON>{1,3}/gi, '')
    .replace(/<{1,3}\/?(?:END_)?REASON>{1,3}/gi, '');
  const lines = cleaned.split('\n');
  while (lines.length > 0 && lines.at(0).trim() === '') lines.shift();
  while (lines.length > 0 && lines.at(-1).trim() === '') lines.pop();
  if (lines.length > 0 && lines.at(0).trim().startsWith('```')) lines.shift();
  if (lines.length > 0 && lines.at(-1).trim() === '```') lines.pop();
  return lines.join('\n');
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function decodeBase64Utf8(b64) {
  const clean = b64.replace(/\s/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}
