// functions/api/dev-agent.js
export async function onRequestPost({ request, env }) {
  const encoder = new TextEncoder();

  function createSseStream() {
    let controllerRef = null;
    const stream = new ReadableStream({
      start(controller) {
        controllerRef = controller;
      }
    });
    const send = async (obj) => {
      if (!controllerRef) return;
      try {
        controllerRef.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      } catch (_) {}
    };
    const close = () => {
      if (!controllerRef) return;
      try {
        controllerRef.close();
      } catch (_) {}
      controllerRef = null;
    };
    return { stream, send, close };
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { action, adminSecret } = body || {};
  const expectedSecret = env.ADMIN_SECRET || env.DEV_SECRET || 'treasure_admin_2025';
  if (!adminSecret || adminSecret !== expectedSecret) {
    return new Response(JSON.stringify({ ok: false, error: '認証エラー: 管理者シークレットが一致しません' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const ghToken = env.GITHUB_TOKEN || env.GH_TOKEN;
  const ghOwner = env.GITHUB_OWNER || env.GH_OWNER;
  const ghRepo = env.GITHUB_REPO || env.GH_REPO;
  const geminiKey = env.GEMINI_API_KEY;

  if (!ghToken || !ghOwner || !ghRepo) {
    return new Response(JSON.stringify({ ok: false, error: 'GitHub環境変数 (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO) が未設定です' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const ghHeaders = {
    'Authorization': `Bearer ${ghToken}`,
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'TreasureGame-DevConsole'
  };

  async function fetchRepoFiles() {
    const repoRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}`, { headers: ghHeaders });
    if (!repoRes.ok) throw new Error(`GitHubリポジトリ取得失敗: HTTP ${repoRes.status}`);
    const repoInfo = await repoRes.json();
    const defaultBranch = repoInfo.default_branch || 'main';

    const treeRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/trees/${defaultBranch}?recursive=1`, { headers: ghHeaders });
    if (!treeRes.ok) throw new Error(`GitHubファイル一覧取得失敗: HTTP ${treeRes.status}`);
    const treeData = await treeRes.json();

    const targetExtensions = ['.js', '.html', '.css', '.json', '.md'];
    const validFiles = (treeData.tree || []).filter(item =>
      item.type === 'blob' &&
      targetExtensions.some(ext => item.path.endsWith(ext)) &&
      !item.path.includes('node_modules/') &&
      !item.path.includes('package-lock.json')
    );

    const fileContents = await Promise.all(
      validFiles.map(async (f) => {
        const blobRes = await fetch(f.url, { headers: ghHeaders });
        if (!blobRes.ok) return { path: f.path, sha: f.sha, content: '' };
        const blobData = await blobRes.json();
        const binStr = atob((blobData.content || '').replace(/\n/g, ''));
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const content = new TextDecoder('utf-8').decode(bytes);
        return { path: f.path, sha: f.sha, content };
      })
    );

    return { defaultBranch, files: fileContents };
  }

  // Action: list_files
  if (action === 'list_files') {
    try {
      const { files } = await fetchRepoFiles();
      return new Response(JSON.stringify({ ok: true, files }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: e.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // Action: commit_batch
  if (action === 'commit_batch') {
    try {
      const { filesToCommit, commitMessage } = body;
      if (!Array.isArray(filesToCommit) || filesToCommit.length === 0) {
        return new Response(JSON.stringify({ ok: false, error: 'コミット対象ファイルが空です' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const repoRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}`, { headers: ghHeaders });
      const repoInfo = await repoRes.json();
      const defaultBranch = repoInfo.default_branch || 'main';

      const refRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/ref/heads/${defaultBranch}`, { headers: ghHeaders });
      if (!refRes.ok) throw new Error(`ブランチ参照取得失敗: HTTP ${refRes.status}`);
      const refData = await refRes.json();
      const prevCommitSha = refData.object.sha;

      const commitRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/commits/${prevCommitSha}`, { headers: ghHeaders });
      const commitData = await commitRes.json();
      const baseTreeSha = commitData.tree.sha;

      const treeItems = [];
      for (const item of filesToCommit) {
        const bytes = new TextEncoder().encode(item.content);
        let binStr = '';
        for (let i = 0; i < bytes.length; i++) binStr += String.fromCharCode(bytes[i]);
        const base64Content = btoa(binStr);

        const blobRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/blobs`, {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: base64Content, encoding: 'base64' })
        });
        if (!blobRes.ok) throw new Error(`Blob作成失敗 (${item.path}): HTTP ${blobRes.status}`);
        const blobData = await blobRes.json();
        treeItems.push({
          path: item.path,
          mode: '100644',
          type: 'blob',
          sha: blobData.sha
        });
      }

      const newTreeRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/trees`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
      });
      if (!newTreeRes.ok) throw new Error(`Tree作成失敗: HTTP ${newTreeRes.status}`);
      const newTreeData = await newTreeRes.json();

      const newCommitRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/commits`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMessage || 'Update via AI Dev Console',
          tree: newTreeData.sha,
          parents: [prevCommitSha]
        })
      });
      if (!newCommitRes.ok) throw new Error(`Commit作成失敗: HTTP ${newCommitRes.status}`);
      const newCommitData = await newCommitRes.json();

      const updateRefRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/refs/heads/${defaultBranch}`, {
        method: 'PATCH',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: newCommitData.sha })
      });
      if (!updateRefRes.ok) throw new Error(`ブランチ更新失敗: HTTP ${updateRefRes.status}`);

      const commitHistory = [{
        branch: defaultBranch,
        prevSha: prevCommitSha,
        newSha: newCommitData.sha,
        files: filesToCommit.map(f => f.path),
        timestamp: Date.now()
      }];

      return new Response(JSON.stringify({
        ok: true,
        commitSha: newCommitData.sha,
        commitHistory
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: e.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // Action: revert_commit
  if (action === 'revert_commit') {
    try {
      const { revertTargets } = body;
      if (!Array.isArray(revertTargets) || revertTargets.length === 0) {
        return new Response(JSON.stringify({ ok: false, error: '取り消し対象のコミット履歴がありません' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      const target = revertTargets[revertTargets.length - 1];
      const branch = target.branch || 'main';
      if (!target.prevSha) {
        return new Response(JSON.stringify({ ok: false, error: '復元先のコミットSHAが見つかりません' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const updateRefRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}/git/refs/heads/${branch}`, {
        method: 'PATCH',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: target.prevSha, force: true })
      });
      if (!updateRefRes.ok) {
        throw new Error(`コミット取り消し失敗: HTTP ${updateRefRes.status}`);
      }

      return new Response(JSON.stringify({ ok: true, revertedTo: target.prevSha }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: e.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // Action: consult or generate (SSE Streaming)
  if (action === 'consult' || action === 'generate') {
    if (!geminiKey) {
      return new Response(JSON.stringify({ ok: false, error: 'GEMINI_API_KEY が未設定です' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { stream, send, close } = createSseStream();

    const runPipeline = async () => {
      const keepAliveTimer = setInterval(() => {
        send({ type: 'keepalive', ts: Date.now() });
      }, 4000);

      try {
        const {
          prompt,
          selectedFiles,
          cachedFiles,
          history,
          model,
          thinkingLevel,
          useSearch,
          images,
          resumeContext
        } = body;

        await send({ type: 'status', text: 'リポジトリのソースコードを読み込んでいます...' });

        let allFiles = Array.isArray(cachedFiles) && cachedFiles.length > 0
          ? cachedFiles
          : (await fetchRepoFiles()).files;

        let targetFiles = allFiles;
        if (Array.isArray(selectedFiles) && selectedFiles.length > 0) {
          targetFiles = allFiles.filter(f => selectedFiles.includes(f.path));
        }

        const alreadyGenerated = Array.isArray(resumeContext?.alreadyGenerated)
          ? resumeContext.alreadyGenerated
          : [];

        const isConsult = action === 'consult';
        const resolvedThinkingLevel = ['low', 'medium', 'high'].includes(thinkingLevel)
          ? thinkingLevel
          : 'medium';

        const fileContextText = targetFiles.map(f =>
          `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`
        ).join('\n\n');

        let systemInstruction = '';
        if (isConsult) {
          systemInstruction = [
            'あなたはWebゲーム開発のシニアエンジニア兼アーキテクトです。',
            '提供されたソースコードを正確に読み取り、ユーザーの質問・相談・設計検討に対して具体的かつ簡潔に日本語で回答してください。',
            '指示されていないコードの勝手な仕様変更は提案しないでください。',
            '回答の最後に、修正や実装に関与するファイルパスがあれば、以下の形式で1行だけ列挙してください（該当なしの場合は不要）:',
            'TARGET_FILES: file1.js, file2.js'
          ].join('\n');
        } else {
          systemInstruction = [
            'あなたは指示された箇所のみを正確に修正するシニアエンジニアです。',
            '指示された箇所以外の既存ロジック・変数名・UI文言・スタイルは1文字も変更しないでください。勝手なリファクタリングや機能追加は厳禁です。',
            '出力は必ず以下の差分パッチ形式のみで返してください（ファイル全文の出力は禁止。変更箇所の前後3〜5行を含めて一意に特定できるようにしてください）。',
            '',
            '<<<FILE: パス/ファイル名>>>',
            '<<<SEARCH>>>',
            '変更前の既存コード（インデント・改行を含め完全一致させること）',
            '<<<REPLACE>>>',
            '変更後のコード',
            '<<<END>>>',
            '',
            alreadyGenerated.length > 0
              ? `※以下のファイルはすでに生成完了しているため、絶対に出力しないでください: ${alreadyGenerated.join(', ')}`
              : ''
          ].filter(Boolean).join('\n');
        }

        const conversationText = Array.isArray(history) && history.length > 0
          ? history.slice(-6).map(h => `[${h.role === 'user' ? 'ユーザー' : 'AI'}]: ${h.text}`).join('\n\n')
          : '';

        const userPromptBlock = [
          systemInstruction,
          '',
          '【対象ソースコード】',
          fileContextText,
          conversationText ? `\n【直近の会話履歴】\n${conversationText}` : '',
          `\n【今回の指示】\n${prompt || ''}`
        ].join('\n');

        const parts = [{ text: userPromptBlock }];
        if (Array.isArray(images)) {
          for (const img of images) {
            if (img && img.base64 && img.mimeType) {
              parts.push({
                inlineData: {
                  mimeType: img.mimeType,
                  data: img.base64
                }
              });
            }
          }
        }

        const fallbackModels = [
          'gemini-4-hydrogen',
          'gemini-3.8-flash',
          'gemini-3.6-flash',
          'gemini-3-flash',
          'gemini-3.5-flash-lite'
        ];

        const modelsToTry = (model && model !== 'auto')
          ? [model]
          : fallbackModels;

        let finalOutputText = '';
        let usedModel = '';
        const attemptErrors = [];
        const emittedPartialFiles = new Set(alreadyGenerated);

        for (const targetModel of modelsToTry) {
          const maxTransientRetries = 2;
          let succeeded = false;

          for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
            await send({
              type: 'status',
              text: `${targetModel} でストリーミング生成中... (試行 ${attempt + 1})`
            });

            const geminiPayload = {
              contents: [{ parts }],
              generationConfig: {
                maxOutputTokens: 32768,
                temperature: isConsult ? 0.35 : 0.1,
                thinkingConfig: { thinkingLevel: resolvedThinkingLevel }
              }
            };

            if (useSearch === true) {
              geminiPayload.tools = [{ googleSearch: {} }];
            }

            // streamGenerateContent?alt=sse を使用して100秒タイムアウト(524)を防止
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse&key=${encodeURIComponent(geminiKey)}`;

            let geminiRes;
            try {
              geminiRes = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(geminiPayload)
              });
            } catch (fetchErr) {
              attemptErrors.push(`${targetModel}:NetworkError(${fetchErr.message})`);
              break;
            }

            if (!geminiRes.ok) {
              const errText = await geminiRes.text().catch(() => '');
              if (geminiRes.status === 503) {
                if (attempt < maxTransientRetries) {
                  const waitMs = Math.pow(2, attempt + 1) * 1000 + Math.floor(Math.random() * 600);
                  await send({
                    type: 'status',
                    text: `${targetModel} が混雑しています (HTTP 503)。${(waitMs / 1000).toFixed(1)}秒後に自動再試行します...`
                  });
                  await new Promise(r => setTimeout(r, waitMs));
                  continue;
                }
                attemptErrors.push(`${targetModel}:HTTP 503`);
                break;
              }
              if (geminiRes.status === 429) {
                attemptErrors.push(`${targetModel}:HTTP 429`);
                break;
              }
              attemptErrors.push(`${targetModel}:HTTP ${geminiRes.status} ${errText.slice(0, 120)}`);
              break;
            }

            // SSEストリームを逐次読み取りながらクライアントへ進捗を流す
            const reader = geminiRes.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let sseBuffer = '';
            let assembledText = '';
            let chunkCount = 0;

            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                sseBuffer += decoder.decode(value, { stream: true });

                const lines = sseBuffer.split('\n');
                sseBuffer = lines.pop() || '';

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith('data:')) continue;
                  const jsonStr = trimmed.slice(5).trim();
                  if (!jsonStr || jsonStr === '[DONE]') continue;

                  try {
                    const parsed = JSON.parse(jsonStr);
                    const candParts = parsed?.candidates?.[0]?.content?.parts || [];
                    for (const p of candParts) {
                      if (typeof p.text === 'string' && !p.thought) {
                        assembledText += p.text;
                        chunkCount++;
                        if (chunkCount % 8 === 0) {
                          await send({
                            type: 'status',
                            text: `${targetModel} 受信中... (${assembledText.length}文字)`
                          });
                        }
                      }
                    }

                    // パッチ生成時、完了した <<<END>>> ブロックがあれば逐次 partial_file を送信
                    if (!isConsult) {
                      const blockRegex = /<<<FILE:\s*([^>]+?)>>>\s*<<<SEARCH>>>([\s\S]*?)<<<REPLACE>>>([\s\S]*?)<<<END>>>/g;
                      let m;
                      while ((m = blockRegex.exec(assembledText)) !== null) {
                        const fPath = m[1].trim();
                        if (!emittedPartialFiles.has(fPath)) {
                          const origObj = allFiles.find(f => f.path === fPath);
                          if (origObj) {
                            const sCode = m[2].replace(/^\n|\n$/g, '');
                            const rCode = m[3].replace(/^\n|\n$/g, '');
                            if (origObj.content.includes(sCode)) {
                              const patchedContent = origObj.content.replace(sCode, rCode);
                              emittedPartialFiles.add(fPath);
                              await send({
                                type: 'partial_file',
                                file: fPath,
                                content: patchedContent
                              });
                            }
                          }
                        }
                      }
                    }
                  } catch (_) {}
                }
              }
            } catch (streamReadErr) {
              attemptErrors.push(`${targetModel}:StreamReadError(${streamReadErr.message})`);
              break;
            }

            if (assembledText.trim().length > 0) {
              finalOutputText = assembledText;
              usedModel = targetModel;
              succeeded = true;
              break;
            } else {
              attemptErrors.push(`${targetModel}:EmptyResponse`);
              break;
            }
          }

          if (succeeded) break;
        }

        if (!finalOutputText) {
          const has429 = attemptErrors.some(e => e.includes('429'));
          const errMsg = `生成に失敗しました (${attemptErrors.join(', ')})`;
          await send({ type: 'error', status: has429 ? 429 : 503, error: errMsg });
          return;
        }

        if (isConsult) {
          let suggestedFiles = [];
          const targetMatch = finalOutputText.match(/TARGET_FILES:\s*(.+)/);
          if (targetMatch) {
            suggestedFiles = targetMatch[1]
              .split(',')
              .map(s => s.trim())
              .filter(p => allFiles.some(f => f.path === p));
          }
          const cleanReply = finalOutputText.replace(/TARGET_FILES:\s*.+/g, '').trim();

          await send({
            type: 'done',
            ok: true,
            mode: 'consult',
            model: usedModel,
            reply: cleanReply,
            suggestedFiles
          });
          return;
        }

        // パッチ適用処理
        const blockRegex = /<<<FILE:\s*([^>]+?)>>>\s*<<<SEARCH>>>([\s\S]*?)<<<REPLACE>>>([\s\S]*?)<<<END>>>/g;
        const fileBlocks = new Map();
        let match;
        while ((match = blockRegex.exec(finalOutputText)) !== null) {
          const filePath = match[1].trim();
          const searchBlock = match[2].replace(/^\n|\n$/g, '');
          const replaceBlock = match[3].replace(/^\n|\n$/g, '');
          if (!fileBlocks.has(filePath)) fileBlocks.set(filePath, []);
          fileBlocks.get(filePath).push({ search: searchBlock, replace: replaceBlock });
        }

        const updatedFiles = [];
        const skippedFiles = [];

        for (const [filePath, patches] of fileBlocks.entries()) {
          const orig = allFiles.find(f => f.path === filePath);
          if (!orig) {
            skippedFiles.push(`${filePath} (対象ファイル未検出)`);
            continue;
          }
          let currentContent = orig.content;
          let appliedCount = 0;

          for (const p of patches) {
            if (currentContent.includes(p.search)) {
              currentContent = currentContent.replace(p.search, p.replace);
              appliedCount++;
            } else {
              const normContent = currentContent.replace(/\r\n/g, '\n');
              const normSearch = p.search.replace(/\r\n/g, '\n');
              if (normContent.includes(normSearch)) {
                currentContent = normContent.replace(normSearch, p.replace.replace(/\r\n/g, '\n'));
                appliedCount++;
              }
            }
          }

          if (appliedCount > 0) {
            updatedFiles.push({
              path: filePath,
              originalContent: orig.content,
              newContent: currentContent,
              appliedPatches: appliedCount,
              totalPatches: patches.length
            });
          } else {
            skippedFiles.push(`${filePath} (SEARCHブロック不一致)`);
          }
        }

        await send({
          type: 'done',
          ok: true,
          mode: 'generate',
          model: usedModel,
          updatedFiles,
          skippedFiles,
          rawOutput: finalOutputText
        });
      } catch (err) {
        await send({
          type: 'error',
          status: 500,
          error: `サーバー処理エラー: ${err.message}`
        });
      } finally {
        clearInterval(keepAliveTimer);
        close();
      }
    };

    runPipeline();

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }
    });
  }

  return new Response(JSON.stringify({ ok: false, error: `未知のアクション: ${action}` }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' }
  });
}
