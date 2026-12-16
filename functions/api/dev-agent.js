// functions/api/dev-agent.js
export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  try {
    const body = await request.json();
    const {
      action,
      userId,
      prompt,
      mode = 'patch',
      model = 'auto',
      thinkingLevel = 'medium',
      useSearch = false,
      targetFiles = [],
      filesToCommit = [],
      commitMessage = 'AI Dev Console Update',
      revertTargets = [],
      resumeContext = null,
      attachments = []
    } = body;

    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY が設定されていません' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) {
      return new Response(JSON.stringify({ error: 'GitHub環境変数 (GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO) が不足しています' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // 管理者認証（ADMIN_SECRET または KV の userId チェック）
    const authHeader = request.headers.get('Authorization') || '';
    const adminSecret = env.ADMIN_SECRET || '';
    let isAuthorized = false;

    if (adminSecret && authHeader === `Bearer ${adminSecret}`) {
      isAuthorized = true;
    } else if (userId && env.USER_DATA) {
      const userRaw = await env.USER_DATA.get(`user:${userId}`);
      if (userRaw) {
        const userObj = JSON.parse(userRaw);
        if (userObj && (userObj.isAdmin || userObj.role === 'admin')) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return new Response(JSON.stringify({ error: '管理者権限がありません' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    const ghHeaders = {
      'Authorization': `token ${env.GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': 'Cloudflare-Pages-Dev-Agent'
    };
    const repoBase = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}`;

    const repoRes = await fetch(repoBase, { headers: ghHeaders });
    if (!repoRes.ok) {
      const errText = await repoRes.text();
      return new Response(JSON.stringify({ error: `GitHubリポジトリ取得失敗: ${repoRes.status} ${errText}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }
    const repoInfo = await repoRes.json();
    const defaultBranch = repoInfo.default_branch || 'main';

    const allowedExts = ['.js', '.html', '.css', '.json', '.md', '.txt', '.toml'];
    const isAllowedFile = (path) => {
      if (!path || path.startsWith('.git') || path.includes('node_modules/')) return false;
      return allowedExts.some(ext => path.endsWith(ext));
    };

    // 1. ファイル一覧取得
    if (action === 'list_files') {
      const refRes = await fetch(`${repoBase}/git/ref/heads/${defaultBranch}`, { headers: ghHeaders });
      if (!refRes.ok) {
        return new Response(JSON.stringify({ error: 'ブランチ参照の取得に失敗しました' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
      const refData = await refRes.json();
      const treeSha = refData.object.sha;

      const treeRes = await fetch(`${repoBase}/git/trees/${treeSha}?recursive=1`, { headers: ghHeaders });
      if (!treeRes.ok) {
        return new Response(JSON.stringify({ error: 'ファイルツリーの取得に失敗しました' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
      const treeData = await treeRes.json();
      const files = (treeData.tree || [])
        .filter(item => item.type === 'blob' && isAllowedFile(item.path))
        .map(item => item.path)
        .sort();

      return new Response(JSON.stringify({ files, branch: defaultBranch }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // 2. 一括コミット保存（commitHistory を返却）
    if (action === 'commit_batch') {
      if (!Array.isArray(filesToCommit) || filesToCommit.length === 0) {
        return new Response(JSON.stringify({ error: '保存対象のファイルがありません' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      const refRes = await fetch(`${repoBase}/git/ref/heads/${defaultBranch}`, { headers: ghHeaders });
      const refData = await refRes.json();
      const latestCommitSha = refData.object.sha;

      const commitRes = await fetch(`${repoBase}/git/commits/${latestCommitSha}`, { headers: ghHeaders });
      const commitData = await commitRes.json();
      const baseTreeSha = commitData.tree.sha;

      const treeEntries = [];
      for (const f of filesToCommit) {
        if (!f.path || typeof f.content !== 'string') continue;
        const blobRes = await fetch(`${repoBase}/git/blobs`, {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: f.content, encoding: 'utf-8' })
        });
        if (!blobRes.ok) {
          const bErr = await blobRes.text();
          throw new Error(`Blob作成失敗 (${f.path}): ${bErr}`);
        }
        const blobData = await blobRes.json();
        treeEntries.push({
          path: f.path,
          mode: '100644',
          type: 'blob',
          sha: blobData.sha
        });
      }

      const newTreeRes = await fetch(`${repoBase}/git/trees`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
      });
      if (!newTreeRes.ok) {
        const tErr = await newTreeRes.text();
        throw new Error(`Tree作成失敗: ${tErr}`);
      }
      const newTreeData = await newTreeRes.json();

      const newCommitRes = await fetch(`${repoBase}/git/commits`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMessage || 'AI Dev Console Batch Update',
          tree: newTreeData.sha,
          parents: [latestCommitSha]
        })
      });
      if (!newCommitRes.ok) {
        const cErr = await newCommitRes.text();
        throw new Error(`Commit作成失敗: ${cErr}`);
      }
      const newCommitData = await newCommitRes.json();

      const updateRefRes = await fetch(`${repoBase}/git/refs/heads/${defaultBranch}`, {
        method: 'PATCH',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: newCommitData.sha, force: false })
      });
      if (!updateRefRes.ok) {
        const uErr = await updateRefRes.text();
        throw new Error(`Ref更新失敗: ${uErr}`);
      }

      const commitHistory = [{
        branch: defaultBranch,
        prevSha: latestCommitSha,
        newSha: newCommitData.sha,
        files: filesToCommit.map(f => f.path),
        timestamp: Date.now()
      }];

      return new Response(JSON.stringify({
        ok: true,
        commitSha: newCommitData.sha,
        commitHistory
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // 3. 直前コミットのロールバック（revert_commit）
    if (action === 'revert_commit') {
      if (!Array.isArray(revertTargets) || revertTargets.length === 0) {
        return new Response(JSON.stringify({ error: 'ロールバック対象履歴がありません' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      const target = revertTargets[revertTargets.length - 1];
      if (!target || !target.prevSha || !target.newSha) {
        return new Response(JSON.stringify({ error: 'ロールバック情報が不完全です' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      const branchName = target.branch || defaultBranch;
      const refRes = await fetch(`${repoBase}/git/ref/heads/${branchName}`, { headers: ghHeaders });
      const refData = await refRes.json();
      const currentHead = refData?.object?.sha;

      if (currentHead && currentHead !== target.newSha) {
        return new Response(JSON.stringify({
          error: '最新コミットがすでに別の更新で進んでいるため自動ロールバックを中止しました'
        }), {
          status: 409,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      const revertRes = await fetch(`${repoBase}/git/refs/heads/${branchName}`, {
        method: 'PATCH',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: target.prevSha, force: true })
      });
      if (!revertRes.ok) {
        const rErr = await revertRes.text();
        throw new Error(`ロールバック失敗: ${rErr}`);
      }

      return new Response(JSON.stringify({
        ok: true,
        revertedTo: target.prevSha
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // 4. AI相談・差分パッチ生成（SSEストリーミング）
    if (!prompt || typeof prompt !== 'string') {
      return new Response(JSON.stringify({ error: '指示文（prompt）が空です' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    const encoder = new TextEncoder();
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    const sendSse = async (obj) => {
      try {
        await writer.write(encoder.encode(`data: ${JSON.stringify(obj)}

`));
      } catch (_) {}
    };

    context.waitUntil((async () => {
      const heartbeat = setInterval(() => {
        sendSse({ type: 'ping', ts: Date.now() });
      }, 8000);

      try {
        await sendSse({ type: 'status', text: '対象ファイルを取得しています...' });

        const refRes = await fetch(`${repoBase}/git/ref/heads/${defaultBranch}`, { headers: ghHeaders });
        const refData = await refRes.json();
        const treeRes = await fetch(`${repoBase}/git/trees/${refData.object.sha}?recursive=1`, { headers: ghHeaders });
        const treeData = await treeRes.json();

        const allPaths = (treeData.tree || [])
          .filter(item => item.type === 'blob' && isAllowedFile(item.path))
          .map(item => item.path);

        const selectedPaths = (Array.isArray(targetFiles) && targetFiles.length > 0)
          ? allPaths.filter(p => targetFiles.includes(p))
          : allPaths;

        const alreadyGeneratedSet = new Set(
          Array.isArray(resumeContext?.alreadyGenerated) ? resumeContext.alreadyGenerated : []
        );

        const loadedFiles = [];
        for (const filePath of selectedPaths) {
          const rawUrl = `https://raw.githubusercontent.com/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/${defaultBranch}/${filePath}`;
          const fRes = await fetch(rawUrl, { headers: ghHeaders });
          if (fRes.ok) {
            const content = await fRes.text();
            loadedFiles.push({ path: filePath, content });
          }
        }

        const isConsult = mode === 'consult';
        const filesContextText = loadedFiles.map(f => {
          const skipNote = alreadyGeneratedSet.has(f.path) ? ' (※生成済みのため変更不要)' : '';
          return `=== FILE: ${f.path}${skipNote} ===
${f.content}`;
        }).join('

');

        const systemInstructionText = isConsult
          ? [
              'あなたは熟練のWebゲーム開発エンジニアです。',
              '提示されたソースコードと質問を正確に読み解き、日本語で分かりやすく回答してください。',
              '推測や存在しない仕様の作り話はせず、実際のコードに基づいた正確な原因と解決策を示してください。'
            ].join('
')
          : [
              'あなたは正確なコード差分パッチ生成器です。',
              '指示された変更箇所のみを以下の厳密なブロック形式で出力してください。解説文は最小限にしてください。',
              '',
              '<<<FILE>>>',
              '対象ファイルパス（例: dev-console.js）',
              '<<<SEARCH>>>',
              '既存コードと完全に一致する置換前コード（1文字・インデントも完全一致させること）',
              '<<<REPLACE>>>',
              '置換後の新しいコード',
              '<<<END>>>',
              '',
              '制約:',
              '- 指示されていない箇所の勝手なリファクタリング・変数名変更・UI文言変更は厳禁。',
              '- ファイル全文を出力せず、必要な変更ブロックのみを出力すること。',
              alreadyGeneratedSet.size > 0
                ? `- 以下のファイルはすでに生成完了しているため絶対に出力しないこと: ${Array.from(alreadyGeneratedSet).join(', ')}`
                : ''
            ].filter(Boolean).join('
');

        const parts = [{ text: `${systemInstructionText}

【プロジェクトファイル】
${filesContextText}

【ユーザー指示】
${prompt}` }];

        if (Array.isArray(attachments)) {
          for (const att of attachments) {
            if (att && att.data && att.mimeType) {
              const base64Data = att.data.includes(',') ? att.data.split(',')[1] : att.data;
              parts.push({
                inlineData: {
                  mimeType: att.mimeType,
                  data: base64Data
                }
              });
            }
          }
        }

        const fallbackChain = model === 'auto'
          ? ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash', 'gemini-3.5-flash-lite']
          : [model];

        const resolvedThinkingLevel = ['low', 'medium', 'high'].includes(thinkingLevel) ? thinkingLevel : 'medium';
        const attemptErrors = [];
        let fullOutputText = '';
        let succeededModel = '';

        for (const targetModel of fallbackChain) {
          const maxTransientRetries = 2;
          let modelDone = false;

          for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
            await sendSse({ type: 'status', text: `${targetModel} で生成中...` });

            const payload = {
              contents: [{ parts }],
              generationConfig: {
                maxOutputTokens: 32768,
                temperature: isConsult ? 0.35 : 0.1,
                thinkingConfig: { thinkingLevel: resolvedThinkingLevel }
              }
            };

            if (useSearch === true) {
              payload.tools = [{ googleSearch: {} }];
            }

            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse&key=${env.GEMINI_API_KEY}`;

            let geminiRes;
            try {
              geminiRes = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });
            } catch (netErr) {
              attemptErrors.push(`${targetModel}:NETWORK_ERROR`);
              break;
            }

            if (geminiRes.status === 503) {
              if (attempt < maxTransientRetries) {
                const waitMs = Math.pow(2, attempt + 1) * 1000 + Math.floor(Math.random() * 600);
                await sendSse({
                  type: 'status',
                  text: `${targetModel} が混雑しています (HTTP 503)。${(waitMs / 1000).toFixed(1)}秒後に再試行します...`
                });
                await new Promise(r => setTimeout(r, waitMs));
                continue;
              } else {
                attemptErrors.push(`${targetModel}:HTTP 503`);
                break;
              }
            }

            if (geminiRes.status === 429) {
              attemptErrors.push(`${targetModel}:HTTP 429`);
              break;
            }

            if (!geminiRes.ok) {
              attemptErrors.push(`${targetModel}:HTTP ${geminiRes.status}`);
              if (geminiRes.status >= 500 && attempt < maxTransientRetries) {
                await new Promise(r => setTimeout(r, 2000));
                continue;
              }
              break;
            }

            const reader = geminiRes.body.getReader();
            const decoder = new TextDecoder();
            let sseBuffer = '';
            let assembled = '';
            let lastProgressNotify = Date.now();

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              sseBuffer += decoder.decode(value, { stream: true });

              const lines = sseBuffer.split('
');
              sseBuffer = lines.pop() || '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const jsonStr = trimmed.slice(5).trim();
                if (!jsonStr || jsonStr === '[DONE]') continue;

                try {
                  const chunkObj = JSON.parse(jsonStr);
                  const candParts = chunkObj?.candidates?.[0]?.content?.parts || [];
                  for (const p of candParts) {
                    if (typeof p.text === 'string' && !p.thought) {
                      assembled += p.text;
                    }
                  }
                } catch (_) {}
              }

              if (Date.now() - lastProgressNotify > 2500) {
                lastProgressNotify = Date.now();
                await sendSse({
                  type: 'status',
                  text: `${targetModel} で生成中... (${assembled.length}文字受信済み)`
                });
              }
            }

            if (assembled.trim().length > 0) {
              fullOutputText = assembled;
              succeededModel = targetModel;
              modelDone = true;
              break;
            } else {
              attemptErrors.push(`${targetModel}:EMPTY_RESPONSE`);
              break;
            }
          }

          if (modelDone) break;
        }

        if (!fullOutputText) {
          const has429 = attemptErrors.some(e => e.includes('429'));
          await sendSse({
            type: 'error',
            status: has429 ? 429 : 503,
            error: `生成に失敗しました (${attemptErrors.join(', ')})`
          });
          return;
        }

        if (isConsult) {
          await sendSse({
            type: 'done',
            mode: 'consult',
            model: succeededModel,
            reply: fullOutputText
          });
          return;
        }

        const blockRegex = /<<<FILE>>>\s*([\s\S]*?)\s*<<<SEARCH>>>\s*([\s\S]*?)\s*<<<REPLACE>>>\s*([\s\S]*?)\s*<<<END>>>/g;
        const fileMap = new Map(loadedFiles.map(f => [f.path, f.content]));
        const modifiedSet = new Set();
        const skippedFiles = [];
        let match;

        while ((match = blockRegex.exec(fullOutputText)) !== null) {
          const rawPath = match[1].trim();
          const searchBlock = match[2];
          const replaceBlock = match[3];

          if (alreadyGeneratedSet.has(rawPath)) continue;

          if (!fileMap.has(rawPath)) {
            skippedFiles.push({ file: rawPath, reason: '対象ファイル未検出' });
            continue;
          }

          const currentContent = fileMap.get(rawPath);
          if (currentContent.includes(searchBlock)) {
            fileMap.set(rawPath, currentContent.replace(searchBlock, replaceBlock));
            modifiedSet.add(rawPath);
          } else {
            const normCurrent = currentContent.replace(/
/g, '
');
            const normSearch = searchBlock.replace(/
/g, '
');
            if (normCurrent.includes(normSearch)) {
              fileMap.set(rawPath, normCurrent.replace(normSearch, replaceBlock.replace(/
/g, '
')));
              modifiedSet.add(rawPath);
            } else {
              skippedFiles.push({ file: rawPath, reason: 'SEARCHブロック不一致' });
            }
          }
        }

        const updatedFiles = [];
        for (const path of modifiedSet) {
          const orig = loadedFiles.find(f => f.path === path)?.content || '';
          const next = fileMap.get(path);
          updatedFiles.push({
            file: path,
            originalContent: orig,
            content: next
          });
          await sendSse({
            type: 'partial_file',
            file: path,
            originalContent: orig,
            content: next
          });
        }

        await sendSse({
          type: 'done',
          mode: 'patch',
          model: succeededModel,
          reply: fullOutputText,
          updatedFiles,
          skippedFiles
        });
      } catch (err) {
        await sendSse({
          type: 'error',
          status: 500,
          error: `サーバー処理エラー: ${err?.message || String(err)}`
        });
      } finally {
        clearInterval(heartbeat);
        try { await writer.close(); } catch (_) {}
      }
    })());

    return new Response(readable, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        ...corsHeaders
      }
    });
  } catch (outerErr) {
    return new Response(JSON.stringify({ error: `リクエスト解析エラー: ${outerErr?.message || String(outerErr)}` }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}
