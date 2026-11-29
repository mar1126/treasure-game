// ゲーム内AI開発コンソール API（全26ファイル完全読み込み＋差分パッチ高速合体版）
const ADMIN_USER_IDS = ['H-ORM8PM4M'];

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();
    const {
      action,
      mode,
      instruction,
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

    if (action === 'generate_batch' || action === 'chat') {
      if (!env.GEMINI_API_KEY) return jsonRes({ error: 'GEMINI_API_KEY が未設定です' }, 500);

      const targetExts = ['.html', '.js', '.css', '.json', '.sql', '.md', '.toml'];
      const validFiles = [];

      for (const repo of allRepos) {
        const repoUrl = ghApi('/repos/' + repo);
        const repoInfoRes = await fetch(repoUrl, { headers: ghHeaders });
        if (!repoInfoRes.ok) {
          const errTxt = await repoInfoRes.text();
          return jsonRes({ error: repoUrl + ' 取得失敗 (' + repoInfoRes.status + '): ' + errTxt.slice(0, 120) }, 400);
        }
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const treeUrl = ghApi('/repos/' + repo + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1');
        const treeRes = await fetch(treeUrl, { headers: ghHeaders });
        if (!treeRes.ok) continue;
        const treeData = await treeRes.json();

        const blobs = (treeData.tree || []).filter(item =>
          item.type === 'blob' &&
          targetExts.some(ext => item.path.toLowerCase().endsWith(ext)) &&
          !item.path.startsWith('.')
        );

        const repoFiles = await Promise.all(blobs.map(async (blob) => {
          const fileUrl = ghApi('/repos/' + repo + '/contents/' + blob.path + '?ref=' + encodeURIComponent(branch));
          const res = await fetch(fileUrl, { headers: ghHeaders });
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
      const promptLines = [
        'あなたはWebブラウザRPG（フロントエンド: ' + mainRepo + ' / セーブ・通信サーバー: ' + (extraRepos.join(', ') || 'なし') + '）の熟練エンジニアです。',
        '全リポジトリ内の全' + validFiles.length + 'ファイル、会話履歴、添付画像・添付ファイルをすべて踏まえて回答してください。',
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
          '【現在のモード：高速差分パッチ生成モード】',
          '- ファイル全文は出力せず、変更する箇所だけを以下の差分パッチ形式で出力してください。',
          '- 既存のUI、CSS、計算式、関数名、変数名を勝手に変更・削除しないこと。',
          '- <<<SEARCH>>> には元ファイルに存在するコードと一字一句完全に一致する箇所（前後数行を含む）を記載すること。',
          '- 1ファイル内に複数箇所の変更がある場合は <<<PATCH>>> ... <<<END_PATCH>>> を複数並べること。',
          '- 新規ファイル作成時のみ <<<NEW_FILE>>> の中に全文を書くこと。',
          '- JSONは使わず、必ず以下の専用ブロック形式のみで出力すること（マークダウンのコードブロックは付けない）：',
          '',
          '<<<SUMMARY>>>',
          '全体の変更要約（日本語）',
          '<<<END_SUMMARY>>>',
          '<<<FILE:' + mainRepo + ':ファイルパス>>>',
          '<<<REASON>>>このファイルの変更理由<<<END_REASON>>>',
          '<<<PATCH>>>',
          '<<<SEARCH>>>',
          '元ファイルの該当コード（完全一致）',
          '<<<REPLACE>>>',
          '修正後のコード',
          '<<<END_PATCH>>>',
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
        '【全リポジトリの全ファイル群（全' + validFiles.length + 'ファイル）】',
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
      const models = ['gemini-1.5-pro', 'gemini-1.5-flash', 'gemini-2.0-flash-exp'];
      let aiJson = null;
      let lastErr = '';

      for (const model of models) {
        const geminiUrl = geminiOrigin + '/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY.trim());
        for (let attempt = 0; attempt < 2; attempt++) {
          const aiRes = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                maxOutputTokens: 8192,
                temperature: 0.2
              }
            })
          });

          if (aiRes.ok) {
            aiJson = await aiRes.json();
            break;
          }
          lastErr = await aiRes.text();
          if (aiRes.status === 503 || aiRes.status === 429 || aiRes.status === 404) {
            await new Promise(r => setTimeout(r, 800));
            continue;
          }
          break;
        }
        if (aiJson) break;
      }


      if (!aiJson) {
        return jsonRes({ error: 'Gemini APIが混み合っています（少し時間を置いて再試行してください）: ' + lastErr.slice(0, 150) }, 500);
      }

      const candList = Array.isArray(aiJson.candidates) ? aiJson.candidates : [];
      const cand0 = candList.length > 0 ? candList.at(0) : null;
      const partList = (cand0 && cand0.content && Array.isArray(cand0.content.parts)) ? cand0.content.parts : [];
      const part0 = partList.length > 0 ? partList.at(0) : null;
      const rawText = (part0 && typeof part0.text === 'string') ? part0.text : '';

      if (isConsult) {
        return jsonRes({
          ok: true,
          scannedCount: validFiles.length,
          reply: rawText.trim()
        });
      }

      const sumMatch = rawText.match(/<<<SUMMARY>>>([\s\S]*?)(?:<<<END_SUMMARY>>>|<<<FILE)/);
      const summary = sumMatch ? sumMatch.at(1).trim() : '一括修正案を作成しました';

      const resultFiles = [];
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
        const rMatch = bodyText.match(/<<<REASON>>>([\s\S]*?)<<<END_REASON>>>/);
        if (rMatch) {
          reason = rMatch.at(1).trim();
          bodyText = bodyText.replace(rMatch.at(0), '');
        }

        const origObj = validFiles.find(vf => vf.repo === fRepo && vf.path === fPath);
        const newFileMatch = bodyText.match(/<<<NEW_FILE>>>([\s\S]*?)(?:<<<END_NEW_FILE>>>|$)/);

        if (newFileMatch) {
          const cleanNew = newFileMatch.at(1).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
          if (cleanNew) resultFiles.push({ repo: fRepo, path: fPath, reason, code: cleanNew });
          continue;
        }

        if (origObj) {
          let mergedCode = origObj.content;
          const patchRegex = /<<<PATCH>>>([\s\S]*?)<<<END_PATCH>>>/g;
          let pm;
          let appliedCount = 0;
          while ((pm = patchRegex.exec(bodyText)) !== null) {
            const pBlock = String(pm.at(1) || '');
            const srMatch = pBlock.match(/<<<SEARCH>>>\r?\n?([\s\S]*?)\r?\n?<<<REPLACE>>>\r?\n?([\s\S]*)$/);
            if (srMatch) {
              const searchTxt = srMatch.at(1);
              const replaceTxt = srMatch.at(2);
              if (searchTxt && mergedCode.includes(searchTxt)) {
                mergedCode = mergedCode.replace(searchTxt, replaceTxt);
                appliedCount++;
              }
            }
          }
          if (appliedCount > 0) {
            resultFiles.push({ repo: fRepo, path: fPath, reason, code: mergedCode });
          } else {
            const fallbackCode = bodyText.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
            if (fallbackCode && !fallbackCode.includes('<<<PATCH>>>')) {
              resultFiles.push({ repo: fRepo, path: fPath, reason, code: fallbackCode });
            }
          }
        }
      }

      return jsonRes({
        ok: true,
        scannedCount: validFiles.length,
        summary,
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
        const repoInfoRes = await fetch(ghApi('/repos/' + repo), { headers: ghHeaders });
        if (!repoInfoRes.ok) return jsonRes({ error: repo + ' の情報取得に失敗しました' }, 500);
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const refRes = await fetch(ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch)), { headers: ghHeaders });
        if (!refRes.ok) return jsonRes({ error: repo + ' のブランチ取得に失敗しました' }, 500);
        const refData = await refRes.json();
        const latestCommitSha = refData.object.sha;

        const commitRes = await fetch(ghApi('/repos/' + repo + '/git/commits/' + latestCommitSha), { headers: ghHeaders });
        const commitData = await commitRes.json();
        const baseTreeSha = commitData.tree.sha;

        const treeItems = repoChanges.map(ch => ({
          path: ch.path,
          mode: '100644',
          type: 'blob',
          content: ch.code
        }));

        const treeRes = await fetch(ghApi('/repos/' + repo + '/git/trees'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
        });
        if (!treeRes.ok) return jsonRes({ error: repo + ' のGit Tree作成に失敗しました' }, 500);
        const newTreeData = await treeRes.json();

        const newCommitRes = await fetch(ghApi('/repos/' + repo + '/git/commits'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: commitMessage || 'AI DevConsole Batch (' + repoChanges.map(c => c.path).join(', ') + ')',
            tree: newTreeData.sha,
            parents: [latestCommitSha]
          })
        });
        if (!newCommitRes.ok) return jsonRes({ error: repo + ' のコミット作成に失敗しました' }, 500);
        const newCommitData = await newCommitRes.json();

        const updateRefRes = await fetch(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: newCommitData.sha })
        });
        if (!updateRefRes.ok) return jsonRes({ error: repo + ' のブランチ更新に失敗しました' }, 500);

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
      const geminiOrigin = ['https://', 'generativelanguage.', 'googleapis.com'].join('');
      const models = [
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-3.6-flash'
      ];
      let aiJson = null;
      let lastErr = '';

      for (const model of models) {
        const geminiUrl = geminiOrigin + '/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY.trim());
        for (let attempt = 0; attempt < 2; attempt++) {
          const aiRes = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                maxOutputTokens: 8192,
                temperature: 0.2
              }
            })
          });

          if (aiRes.ok) {
            aiJson = await aiRes.json();
            break;
          }
          lastErr = await aiRes.text();
          if (aiRes.status === 404) {
            break;
          }
          if (aiRes.status === 429 || aiRes.status === 500 || aiRes.status === 503) {
            await new Promise(r => setTimeout(r, 800));
            continue;
          }
          break;
        }
        if (aiJson) break;
      }

      if (!aiJson) {
        return jsonRes({ error: 'Gemini APIエラー: ' + lastErr.slice(0, 220) }, 502);
      }

      const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) {
        return jsonRes({ error: 'AIからの応答が空でした' }, 502);
      }

      if (isConsult) {
        return jsonRes({
          reply: rawText.trim(),
          summary: rawText.trim(),
          changes: [],
          loadedCount: validFiles.length
        });
      }

      // パッチ形式を高速パースして元ファイルに安全に合体
      const summaryMatch = rawText.match(/<<<SUMMARY>>>([\s\S]*?)<<<END_SUMMARY>>>/);
      const summary = summaryMatch ? summaryMatch[1].trim() : '修正パッチを作成しました';

      const fileMap = new Map();
      validFiles.forEach(f => fileMap.set(f.repo + ':' + f.path, f.content));

      const changesList = [];
      const fileRegex = /<<<FILE:([^:>]+):([^>]+)>>>([\s\S]*?)<<<END_FILE>>>/g;
      let fMatch;

      while ((fMatch = fileRegex.exec(rawText)) !== null) {
        const targetRepo = fMatch[1].trim() || mainRepo;
        const targetPath = fMatch[2].trim();
        const blockBody = fMatch[3];

        const reasonMatch = blockBody.match(/<<<REASON>>>([\s\S]*?)<<<END_REASON>>>/);
        const reason = reasonMatch ? reasonMatch[1].trim() : 'コードを修正';

        const newFileMatch = blockBody.match(/<<<NEW_FILE>>>([\s\S]*?)(?:<<<END_NEW_FILE>>>|$)/);
        const origKey = targetRepo + ':' + targetPath;
        const hasOrig = fileMap.has(origKey);

        if (newFileMatch && !hasOrig) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: newFileMatch[1].replace(/^\n+|\n+$/g, '') + '\n'
          });
          continue;
        }

        if (!hasOrig) continue;
        let updatedContent = fileMap.get(origKey);
        let patchApplied = false;

        const patchRegex = /<<<PATCH>>>[\s\S]*?<<<SEARCH>>>\n?([\s\S]*?)\n?<<<REPLACE>>>\n?([\s\S]*?)\n?<<<END_PATCH>>>/g;
        let pMatch;
        while ((pMatch = patchRegex.exec(blockBody)) !== null) {
          const searchStr = pMatch[1];
          const replaceStr = pMatch[2];
          if (searchStr && updatedContent.includes(searchStr)) {
            updatedContent = updatedContent.replace(searchStr, replaceStr);
            patchApplied = true;
          }
        }

        if (patchApplied) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: updatedContent
          });
        }
      }

      // もしAIがパッチ形式を守らず通常テキストで返した場合もエラーにせず返信として表示
      if (changesList.length === 0 && !summaryMatch) {
        return jsonRes({
          reply: rawText.trim(),
          summary: 'AIからの提案メッセージ',
          changes: [],
          loadedCount: validFiles.length
        });
      }

      return jsonRes({
        summary,
        changes: changesList,
        loadedCount: validFiles.length
      });
    }
      const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) {
        return jsonRes({ error: 'AIからの応答が空でした' }, 502);
      }

      if (isConsult) {
        return jsonRes({
          reply: rawText.trim(),
          summary: rawText.trim(),
          changes: [],
          loadedCount: validFiles.length
        });
      }

      // パッチ形式を高速パースして元ファイルに安全に合体
      const summaryMatch = rawText.match(/<<<SUMMARY>>>([\s\S]*?)<<<END_SUMMARY>>>/);
      const summary = summaryMatch ? summaryMatch[1].trim() : '修正パッチを作成しました';

      const fileMap = new Map();
      validFiles.forEach(f => fileMap.set(f.repo + ':' + f.path, f.content));

      const changesList = [];
      const fileRegex = /<<<FILE:([^:>]+):([^>]+)>>>([\s\S]*?)<<<END_FILE>>>/g;
      let fMatch;

      while ((fMatch = fileRegex.exec(rawText)) !== null) {
        const targetRepo = fMatch[1].trim() || mainRepo;
        const targetPath = fMatch[2].trim();
        const blockBody = fMatch[3];

        const reasonMatch = blockBody.match(/<<<REASON>>>([\s\S]*?)<<<END_REASON>>>/);
        const reason = reasonMatch ? reasonMatch[1].trim() : 'コードを修正';

        const newFileMatch = blockBody.match(/<<<NEW_FILE>>>([\s\S]*?)(?:<<<END_NEW_FILE>>>|$)/);
        const origKey = targetRepo + ':' + targetPath;
        const hasOrig = fileMap.has(origKey);

        if (newFileMatch && !hasOrig) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: newFileMatch[1].replace(/^\n+|\n+$/g, '') + '\n'
          });
          continue;
        }

        if (!hasOrig) continue;
        let updatedContent = fileMap.get(origKey);
        let patchApplied = false;

        const patchRegex = /<<<PATCH>>>[\s\S]*?<<<SEARCH>>>\n?([\s\S]*?)\n?<<<REPLACE>>>\n?([\s\S]*?)\n?<<<END_PATCH>>>/g;
        let pMatch;
        while ((pMatch = patchRegex.exec(blockBody)) !== null) {
          const searchStr = pMatch[1];
          const replaceStr = pMatch[2];
          if (searchStr && updatedContent.includes(searchStr)) {
            updatedContent = updatedContent.replace(searchStr, replaceStr);
            patchApplied = true;
          }
        }

        if (patchApplied) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: updatedContent
          });
        }
      }

      // もしAIがパッチ形式を守らず通常テキストで返した場合もエラーにせず返信として表示
      if (changesList.length === 0 && !summaryMatch) {
        return jsonRes({
          reply: rawText.trim(),
          summary: 'AIからの提案メッセージ',
          changes: [],
          loadedCount: validFiles.length
        });
      }

      return jsonRes({
        summary,
        changes: changesList,
        loadedCount: validFiles.length
      });
    }

    if (action === 'commit_batch') {
      if (!Array.isArray(changes) || changes.length === 0) {
        return jsonRes({ error: 'コミットする変更がありません' }, 400);
      }

      const byRepo = {};
      changes.forEach(c => {
        const r = cleanRepo(c.repo || mainRepo);
        if (!byRepo[r]) byRepo[r] = [];
        byRepo[r].push(c);
      });

      const results = [];
      for (const [repo, repoChanges] of Object.entries(byRepo)) {
        const repoInfoRes = await fetch(ghApi('/repos/' + repo), { headers: ghHeaders });
        if (!repoInfoRes.ok) throw new Error(repo + ' 情報取得失敗');
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const refRes = await fetch(ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch)), { headers: ghHeaders });
        if (!refRes.ok) throw new Error(repo + ' ブランチ参照失敗');
        const refData = await refRes.json();
        const baseCommitSha = refData.object.sha;

        const commitRes = await fetch(ghApi('/repos/' + repo + '/git/commits/' + baseCommitSha), { headers: ghHeaders });
        const commitData = await commitRes.json();
        const baseTreeSha = commitData.tree.sha;

        const treeItems = [];
        for (const ch of repoChanges) {
          const blobRes = await fetch(ghApi('/repos/' + repo + '/git/blobs'), {
            method: 'POST',
            headers: ghHeaders,
            body: JSON.stringify({ content: ch.newContent, encoding: 'utf-8' })
          });
          if (!blobRes.ok) throw new Error(ch.path + ' Blob作成失敗');
          const blobData = await blobRes.json();
          treeItems.push({
            path: ch.path,
            mode: '100644',
            type: 'blob',
            sha: blobData.sha
          });
        }

        const newTreeRes = await fetch(ghApi('/repos/' + repo + '/git/trees'), {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
        });
        if (!newTreeRes.ok) throw new Error(repo + ' Tree作成失敗');
        const newTreeData = await newTreeRes.json();

        const newCommitRes = await fetch(ghApi('/repos/' + repo + '/git/commits'), {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            message: commitMessage || 'AI Dev Agent による一括アップデート',
            tree: newTreeData.sha,
            parents: [baseCommitSha]
          })
        });
        if (!newCommitRes.ok) throw new Error(repo + ' Commit作成失敗');
        const newCommitData = await newCommitRes.json();

        const updateRefRes = await fetch(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: newCommitData.sha })
        });
        if (!updateRefRes.ok) throw new Error(repo + ' ブランチ更新失敗');

        results.push({ repo, sha: newCommitData.sha, count: repoChanges.length });
      }

      return jsonRes({ success: true, results });
    }

    return jsonRes({ error: '不明なアクションです' }, 400);
  } catch (err) {
    return jsonRes({ error: err.message || 'サーバー内部エラーが発生しました' }, 500);
  }
}

function decodeBase64Utf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}
      // パッチ形式を高速パースして元ファイルに安全に合体
      const summaryMatch = rawText.match(/<<<SUMMARY>>>([\s\S]*?)<<<END_SUMMARY>>>/);
      const summary = summaryMatch ? summaryMatch.at(1).trim() : '修正パッチを作成しました';

      const fileMap = new Map();
      validFiles.forEach(f => fileMap.set(f.repo + ':' + f.path, f.content));

      const changesList = [];
      const fileRegex = /<<<FILE:([^:>]+):([^>]+)>>>([\s\S]*?)<<<END_FILE>>>/g;
      let fMatch;

      while ((fMatch = fileRegex.exec(rawText)) !== null) {
        const targetRepo = (fMatch.at(1) || '').trim() || mainRepo;
        const targetPath = (fMatch.at(2) || '').trim();
        const blockBody = fMatch.at(3) || '';

        const reasonMatch = blockBody.match(/<<<REASON>>>([\s\S]*?)<<<END_REASON>>>/);
        const reason = reasonMatch ? reasonMatch.at(1).trim() : 'コードを修正';

        const newFileMatch = blockBody.match(/<<<NEW_FILE>>>([\s\S]*?)(?:<<<END_NEW_FILE>>>|$)/);
        const origKey = targetRepo + ':' + targetPath;
        const hasOrig = fileMap.has(origKey);

        if (newFileMatch && !hasOrig) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: newFileMatch.at(1).replace(/^\n+|\n+$/g, '') + '\n'
          });
          continue;
        }

        if (!hasOrig) continue;
        let updatedContent = fileMap.get(origKey);
        let patchApplied = false;

        const patchRegex = /<<<PATCH>>>[\s\S]*?<<<SEARCH>>>\n?([\s\S]*?)\n?<<<REPLACE>>>\n?([\s\S]*?)\n?<<<END_PATCH>>>/g;
        let pMatch;
        while ((pMatch = patchRegex.exec(blockBody)) !== null) {
          const searchStr = pMatch.at(1);
          const replaceStr = pMatch.at(2);
          if (searchStr && updatedContent.includes(searchStr)) {
            updatedContent = updatedContent.replace(searchStr, replaceStr);
            patchApplied = true;
          }
        }

        if (patchApplied) {
          changesList.push({
            repo: targetRepo,
            path: targetPath,
            reason,
            newContent: updatedContent
          });
        }
      }

      // もしAIがパッチ形式を守らず通常テキストで返した場合もエラーにせず返信として表示
      if (changesList.length === 0 && !summaryMatch) {
        return jsonRes({
          reply: rawText.trim(),
          summary: 'AIからの提案メッセージ',
          changes: [],
          loadedCount: validFiles.length
        });
      }

      return jsonRes({
        summary,
        changes: changesList,
        loadedCount: validFiles.length
      });
    }

    if (action === 'commit_batch') {
      if (!Array.isArray(changes) || changes.length === 0) {
        return jsonRes({ error: 'コミットする変更がありません' }, 400);
      }

      const byRepo = {};
      changes.forEach(c => {
        const r = cleanRepo(c.repo || mainRepo);
        if (!byRepo[r]) byRepo[r] = [];
        byRepo[r].push(c);
      });

      const results = [];
      for (const [repo, repoChanges] of Object.entries(byRepo)) {
        const repoInfoRes = await fetch(ghApi('/repos/' + repo), { headers: ghHeaders });
        if (!repoInfoRes.ok) throw new Error(repo + ' 情報取得失敗');
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const refRes = await fetch(ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch)), { headers: ghHeaders });
        if (!refRes.ok) throw new Error(repo + ' ブランチ参照失敗');
        const refData = await refRes.json();
        const baseCommitSha = refData.object.sha;

        const commitRes = await fetch(ghApi('/repos/' + repo + '/git/commits/' + baseCommitSha), { headers: ghHeaders });
        const commitData = await commitRes.json();
        const baseTreeSha = commitData.tree.sha;

        const treeItems = [];
        for (const ch of repoChanges) {
          const blobRes = await fetch(ghApi('/repos/' + repo + '/git/blobs'), {
            method: 'POST',
            headers: ghHeaders,
            body: JSON.stringify({ content: ch.newContent, encoding: 'utf-8' })
          });
          if (!blobRes.ok) throw new Error(ch.path + ' Blob作成失敗');
          const blobData = await blobRes.json();
          treeItems.push({
            path: ch.path,
            mode: '100644',
            type: 'blob',
            sha: blobData.sha
          });
        }

        const newTreeRes = await fetch(ghApi('/repos/' + repo + '/git/trees'), {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
        });
        if (!newTreeRes.ok) throw new Error(repo + ' Tree作成失敗');
        const newTreeData = await newTreeRes.json();

        const newCommitRes = await fetch(ghApi('/repos/' + repo + '/git/commits'), {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            message: commitMessage || 'AI Dev Agent による一括アップデート',
            tree: newTreeData.sha,
            parents: [baseCommitSha]
          })
        });
        if (!newCommitRes.ok) throw new Error(repo + ' Commit作成失敗');
        const newCommitData = await newCommitRes.json();

        const updateRefRes = await fetch(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: ghHeaders,
          body: JSON.stringify({ sha: newCommitData.sha })
        });
        if (!updateRefRes.ok) throw new Error(repo + ' ブランチ更新失敗');

        results.push({ repo, sha: newCommitData.sha, count: repoChanges.length });
      }

      return jsonRes({ success: true, results });
    }

    return jsonRes({ error: '不明なアクションです' }, 400);
  } catch (err) {
    return jsonRes({ error: err.message || 'サーバー内部エラーが発生しました' }, 500);
  }
}

function decodeBase64Utf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}
