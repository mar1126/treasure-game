// ゲーム内AI開発コンソール API（SSEストリーミング524対策・503指数バックオフ・429即時モデル切替対応版）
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
      selectedModel,
      thinkingLevel,
      useSearch,
      cachedFiles,
      chatHistory,
      images,
      attachments,
      changes,
      commitMessage,
      userId,
      user_id,
      resumeContext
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

    // GitHubから対象ファイルを取得する共通処理
    async function loadFilesFromGitHub(fileList) {
      const selectedSet = Array.isArray(fileList) && fileList.length > 0
        ? new Set(fileList.map(s => String(s || '').trim()).filter(Boolean))
        : null;

      const loaded = [];
      for (const repo of allRepos) {
        const repoUrl = ghApi('/repos/' + repo);
        const repoInfoRes = await fetchWithRetry(repoUrl, { headers: ghHeaders });
        if (!repoInfoRes.ok) {
          return { error: repo + ' 情報取得失敗 (HTTP ' + repoInfoRes.status + ')', status: repoInfoRes.status, files: [] };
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

        const rawHeaders = { ...ghHeaders, 'Accept': 'application/vnd.github.raw+json' };
        const chunkSize = 6;
        for (let i = 0; i < blobs.length; i += chunkSize) {
          const chunk = blobs.slice(i, i + chunkSize);
          const repoFiles = await Promise.all(chunk.map(async (blob) => {
            const fileUrl = ghApi('/repos/' + repo + '/contents/' + blob.path + '?ref=' + encodeURIComponent(branch));
            const res = await fetchWithRetry(fileUrl, { headers: rawHeaders });
            if (!res.ok) return null;
            const content = await res.text();
            return {
              repo,
              path: blob.path,
              content
            };
          }));
          repoFiles.filter(Boolean).forEach(f => loaded.push(f));
        }
      }
      return { error: null, status: 200, files: loaded };
    }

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

    if (action === 'fetch_cache') {
      const loaded = await loadFilesFromGitHub(targetFiles);
      if (loaded.error) {
        return jsonRes({ error: loaded.error }, loaded.status);
      }
      if (loaded.files.length === 0) {
        return jsonRes({ error: '先読み対象のファイルが見つかりませんでした。' }, 400);
      }
      return jsonRes({ ok: true, files: loaded.files });
    }

    if (action === 'generate_batch' || action === 'chat') {
      if (!env.GEMINI_API_KEY) return jsonRes({ error: 'GEMINI_API_KEY が未設定です' }, 500);

      const selectedList = Array.isArray(targetFiles) && targetFiles.length > 0
        ? targetFiles.map(s => String(s || '').trim()).filter(Boolean)
        : [];
      const selectedSet = selectedList.length > 0 ? new Set(selectedList) : null;

      const validFiles = [];
      const fetchedFiles = [];
      const seenKeys = new Set();

      if (Array.isArray(cachedFiles) && cachedFiles.length > 0) {
        for (const cf of cachedFiles) {
          if (!cf || typeof cf.path !== 'string' || typeof cf.content !== 'string') continue;
          const repo = cleanRepo(cf.repo) || mainRepo;
          const fullKey = repo + ':' + cf.path;
          if (selectedSet && !selectedSet.has(fullKey) && !selectedSet.has(cf.path)) continue;
          if (!seenKeys.has(fullKey)) {
            seenKeys.add(fullKey);
            validFiles.push({ repo, path: cf.path, content: cf.content });
          }
        }
      }

      if (selectedSet) {
        const missingTargets = selectedList.filter(key => {
          return !validFiles.some(f => (f.repo + ':' + f.path) === key || f.path === key);
        });
        if (missingTargets.length > 0) {
          const loaded = await loadFilesFromGitHub(missingTargets);
          if (loaded.error) {
            return jsonRes({ error: loaded.error }, loaded.status);
          }
          for (const f of loaded.files) {
            const fullKey = f.repo + ':' + f.path;
            if (!seenKeys.has(fullKey)) {
              seenKeys.add(fullKey);
              validFiles.push(f);
              fetchedFiles.push(f);
            }
          }
        }
      } else if (validFiles.length === 0) {
        const loaded = await loadFilesFromGitHub(null);
        if (loaded.error) {
          return jsonRes({ error: loaded.error }, loaded.status);
        }
        for (const f of loaded.files) {
          const fullKey = f.repo + ':' + f.path;
          if (!seenKeys.has(fullKey)) {
            seenKeys.add(fullKey);
            validFiles.push(f);
            fetchedFiles.push(f);
          }
        }
      }

      if (validFiles.length === 0) {
        return jsonRes({ error: '指定されたファイルが見つかりませんでした。ファイル選択を確認してください。' }, 400);
      }

      const repoSummary = allRepos.map(r => (r === mainRepo ? `${r} (メイン)` : `${r} (外部/サーバー)`)).join(', ');
      const contextText = validFiles
        .map(f => `=== REPO: ${f.repo} | FILE: ${f.path} ===\n${f.content}`)
        .join('\n\n');

      const attachText = Array.isArray(attachments) && attachments.length > 0
        ? '\n\n【添付テキスト資料】\n' + attachments.map(a => `--- ${a.name} ---\n${String(a.content || '').slice(0, 15000)}`).join('\n\n')
        : '';

      const historyText = Array.isArray(chatHistory) && chatHistory.length > 0
        ? '\n\n【直近の会話履歴】\n' + chatHistory.slice(-6).map(m => `${m.role === 'user' ? 'ユーザー' : 'AI'}: ${String(m.text || '').slice(0, 1500)}`).join('\n')
        : '';

      const isConsult = action === 'chat' || mode === 'consult';

      const sysPrompt = isConsult
        ? [
            'あなたはWebゲーム開発のシニアエンジニア兼設計パートナーです。',
            `対象リポジトリ: ${repoSummary}`,
            `現在読み込まれているファイル数: ${validFiles.length}件`,
            '提供されたソースコードと添付資料（画像・テキスト）を正確に読み解き、日本語でわかりやすく回答・提案してください。',
            'コード例を示す場合はMarkdownのコードブロック（```js など）を使ってください。',
            '次の差分パッチ生成で修正・確認対象とすべきファイルがある場合は、回答の最後に必ず以下の形式で1行1ファイル（REPO名:ファイルパス）列挙してください（該当なしなら省略可）。',
            '<<<SUGGESTED_FILES>>>',
            mainRepo + ':index.html',
            '<<<END_SUGGESTED_FILES>>>'
          ].join('\n')
        : [
            'あなたはWebゲーム開発のシニアエンジニアです。',
            `対象リポジトリ: ${repoSummary}`,
            `現在読み込まれているファイル数: ${validFiles.length}件`,
            '全リポジトリのコードと添付資料を把握した上で、ユーザーの要望を実現するための差分パッチを生成してください。',
            '【重要ルール】',
            '1. 出力は必ず下記の厳密なブロック形式のみを使用すること（Markdownの ``` 囲みや検索結果の解説文は絶対に使わないこと）。',
            '2. 1回の応答につき、同じファイル（同じREPOとPATH）に対する <<<FILE>>> ブロックは必ず1つだけに厳守すること。同一ファイルに複数箇所の修正が必要な場合は、1つの <<<FILE>>> ブロック内に複数の <<<PATCH>>> を順番に並べるか、1つの <<<PATCH>>> にまとめて出力し、同じファイルを2回出力しないこと。',
            '3. 既存機能やセーブデータ互換性は絶対に壊さないこと。既存変数（var/let/const）の二重宣言や括弧の閉じ忘れなどの構文エラーを絶対に出さないこと。',
            '4. <<<SEARCH>>> ブロックには、対象ファイル内に現在存在する行を前後2〜3行含めて1文字も違わず正確にコピーすること。',
            '5. <<<REPLACE>>> ブロックには、置換後の新しいコードのみを記述すること。',
            '6. <<<REASON>>> ブロックには、変更理由を1行の日本語で記述すること（<<<REASON>>> 閉じタグは書かず、次の <<<PATCH>>> または <<<END_FILE>>> で区切ること）。',
            '',
            '【出力フォーマット】',
            '<<<SUMMARY>>>',
            '変更内容の全体要約',
            '<<<FILE>>>',
            'REPO: 対象リポジトリ名（例: ' + mainRepo + '）',
            'PATH: 対象ファイルパス（例: index.html）',
            '<<<PATCH>>>',
            '<<<SEARCH>>>',
            '元のコード（完全一致）',
            '<<<REPLACE>>>',
            '書き換え後のコード',
            '<<<REASON>>>',
            'この箇所の変更理由（1行）',
            '<<<END_FILE>>>'
          ].join('\n');

      const alreadyList = (resumeContext && Array.isArray(resumeContext.alreadyGenerated))
        ? resumeContext.alreadyGenerated
        : [];
      const resumeNoteText = alreadyList.length > 0
        ? '\n\n【続きから再開：すでにパッチ生成・書き換え完了済みのファイル】\n' + alreadyList.map(f => `- ${f.repo}:${f.path} (${f.reason || ''})`).join('\n') + '\n※上記ファイルはすでにブラウザにキャッシュ済みで完了しています。上記以外の未完了ファイルのみ差分パッチを生成してください。'
        : '';

      const parts = [
        { text: `${sysPrompt}\n\n【対象ソースコード】\n${contextText}${attachText}${historyText}${resumeNoteText}\n\n【ユーザーの指示・質問】\n${instruction}` }
      ];

      if (Array.isArray(images)) {
        images.slice(0, 3).forEach(img => {
          if (img && img.data && img.mimeType) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.data
              }
            });
          }
        });
      }

      const geminiOrigin = ['https://', 'generativelanguage.', 'googleapis.com'].join('');
      const apiKey = env.GEMINI_API_KEY.trim();

      const defaultModels = [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.6-flash',
        'gemini-3-flash',
        'gemini-3.5-flash-lite'
      ];
      const reqModel = String(selectedModel || '').trim();
      const isValidReqModel = reqModel && (defaultModels.includes(reqModel) || reqModel === 'gemini-3.5-flash');
      const modelCandidates = isValidReqModel ? [reqModel] : defaultModels;
      const resolvedThinkingLevel = ['low', 'medium', 'high'].includes(String(thinkingLevel || '').toLowerCase())
        ? String(thinkingLevel).toLowerCase()
        : 'medium';
      const enableGoogleSearch = useSearch === true;

      const encoder = new TextEncoder();
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();

      const sendSse = async (obj) => {
        try {
          await writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch (_) {}
      };

      // Cloudflare 524対策: 2秒ごとに軽量キープアライブコメントを送信
      const keepAliveTimer = setInterval(() => {
        writer.write(encoder.encode(': keepalive\n\n')).catch(() => {});
      }, 2000);

      (async () => {
        let aiText = '';
        let usedModel = '';
        const attemptErrors = [];

        try {
          for (let i = 0; i < modelCandidates.length; i++) {
            const targetModel = modelCandidates[i];
            const maxTransientRetries = 2;

            for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
              const retryLabel = attempt > 0 ? `（混雑再試行 ${attempt}/${maxTransientRetries}）` : '';
              await sendSse({
                type: 'status',
                text: `${targetModel} (${resolvedThinkingLevel}${enableGoogleSearch ? '・検索ON' : ''}) に接続中...${retryLabel}`
              });

              const geminiUrl = `${geminiOrigin}/v1beta/models/${targetModel}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
              const geminiPayload = {
                contents: [{ parts }],
                generationConfig: {
                  maxOutputTokens: 32768,
                  temperature: isConsult ? 0.35 : 0.1,
                  thinkingConfig: { thinkingLevel: resolvedThinkingLevel }
                }
              };
              if (enableGoogleSearch) {
                geminiPayload.tools = [{ googleSearch: {} }];
              }

              let geminiRes;
              try {
                geminiRes = await fetch(geminiUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(geminiPayload)
                });
              } catch (err) {
                attemptErrors.push(`${targetModel}:通信エラー`);
                break;
              }

              // 503（一時混雑）のみ指数バックオフ + ジッターで再試行し、429（上限到達）は即座に次のモデルへ切り替える
              if (geminiRes.status === 503) {
                if (attempt < maxTransientRetries) {
                  const waitMs = Math.pow(2, attempt + 1) * 1000 + Math.floor(Math.random() * 800);
                  await sendSse({
                    type: 'status',
                    text: `${targetModel} が混雑しています (HTTP 503)。${(waitMs / 1000).toFixed(1)}秒後に自動再試行します...`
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

              if (!geminiRes.ok || !geminiRes.body) {
                attemptErrors.push(`${targetModel}:HTTP ${geminiRes.status}`);
                break;
              }

              const reader = geminiRes.body.getReader();
              const decoder = new TextDecoder('utf-8');
              let sseBuffer = '';
              let collectedText = '';
              let lastPhase = '';

              const notifyPhase = async (phaseKey, statusText) => {
                if (lastPhase !== phaseKey) {
                  lastPhase = phaseKey;
                  await sendSse({ type: 'status', text: statusText });
                }
              };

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
                    const dataStr = trimmed.slice(5).trim();
                    if (!dataStr || dataStr === '[DONE]') continue;

                    try {
                      const chunk = JSON.parse(dataStr);
                      const cand0 = Array.isArray(chunk.candidates) ? chunk.candidates.at(0) : null;
                      const partList = (cand0 && cand0.content && Array.isArray(cand0.content.parts)) ? cand0.content.parts : [];
                      for (const p of partList) {
                        if (!p) continue;
                        if (p.thought) {
                          await notifyPhase('thinking', `${targetModel} で思考中...`);
                        } else if (p.text) {
                          collectedText += p.text;
                          await notifyPhase('generating', isConsult ? `${targetModel} で回答を生成中...` : `${targetModel} で差分パッチを生成中...`);
                        }
                      }
                    } catch (_) {}
                  }
                }
              } catch (streamErr) {
                attemptErrors.push(`${targetModel}:ストリーム切断`);
                break;
              }

              if (collectedText) {
                aiText = collectedText;
                usedModel = isValidReqModel
                  ? `${targetModel} (指定モデルで成功)`
                  : `${targetModel} (${i + 1}番目で成功)`;
                break;
              } else {
                attemptErrors.push(`${targetModel}:空応答`);
                break;
              }
            }

            if (aiText) break;
          }

          if (!aiText) {
            const has429 = attemptErrors.some(e => e.includes('429'));
            const errMsg = isValidReqModel
              ? `指定モデルでの生成に失敗しました（${attemptErrors.join(', ')}）。自動（優先順）に戻すか、別のモデルをお試しください。`
              : `全モデルにリクエストしましたが、現在制限または混雑により失敗しました（${attemptErrors.join(' → ')}）。少し待ってからもう一度お試しください。`;
            await sendSse({ type: 'error', status: has429 ? 429 : 503, error: errMsg });
            return;
          }

          if (isConsult) {
            const { cleanReply, suggestedFiles } = extractConsultSuggestions(aiText, validFiles);
            await sendSse({
              type: 'result',
              data: {
                ok: true,
                reply: `${cleanReply}\n\n---\n使用モデル: ${usedModel}（参照: ${validFiles.length}ファイル）`,
                suggestedFiles,
                scannedCount: validFiles.length,
                usedModel,
                fetchedFiles
              }
            });
            return;
          }

          const parsed = parsePatchResponse(aiText, mainRepo);
          const updatedFiles = [];
          const skippedFiles = [];

          for (const fileEdit of parsed.files) {
            const targetRepo = fileEdit.repo || mainRepo;
            const orig = validFiles.find(f => f.repo === targetRepo && f.path === fileEdit.path)
              || validFiles.find(f => f.path === fileEdit.path);

            if (!orig) {
              skippedFiles.push(`${targetRepo}/${fileEdit.path} (対象ファイル未検出)`);
              continue;
            }

            let newContent = orig.content;
            let appliedCount = 0;

            for (const patch of fileEdit.patches) {
              const result = applyFuzzyPatch(newContent, patch.search, patch.replace);
              if (result.ok) {
                newContent = result.content;
                appliedCount++;
              }
            }

            if (appliedCount > 0 && newContent !== orig.content) {
              const fileObj = {
                repo: orig.repo,
                path: orig.path,
                reason: fileEdit.reasons.join(' / ') || '指定箇所の修正',
                code: newContent
              };
              updatedFiles.push(fileObj);
              await sendSse({ type: 'partial_file', file: fileObj });
            } else {
              skippedFiles.push(`${orig.repo}/${orig.path}`);
            }
          }

          if (parsed.files.length > 0 && updatedFiles.length === 0) {
            await sendSse({
              type: 'error',
              status: 422,
              error: `差分パッチの照合で弾かれたため反映を中止しました（対象: ${skippedFiles.join(', ')} 【使用モデル: ${usedModel}】）。もう一度生成するか、対象を絞って再試行してください。`
            });
            return;
          }

          const skipNote = skippedFiles.length > 0 ? `（※照合不一致のためスキップ: ${skippedFiles.join(', ')}）` : '';
          await sendSse({
            type: 'result',
            data: {
              ok: true,
              summary: `${parsed.summary}【使用モデル: ${usedModel}】${skipNote}`,
              files: updatedFiles,
              scannedCount: validFiles.length,
              usedModel,
              fetchedFiles
            }
          });
        } catch (err) {
          await sendSse({
            type: 'error',
            status: 500,
            error: 'サーバーエラー: ' + (err && err.message ? err.message : String(err))
          });
        } finally {
          clearInterval(keepAliveTimer);
          await writer.close().catch(() => {});
        }
      })();

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive'
        }
      });
    }

    if (action === 'commit_batch') {
      if (!Array.isArray(changes) || changes.length === 0) {
        return jsonRes({ error: '保存する変更ファイルがありません' }, 400);
      }

      const byRepo = {};
      changes.forEach(c => {
        const r = cleanRepo(c.repo) || mainRepo;
        if (!byRepo[r]) byRepo[r] = [];
        byRepo[r].push(c);
      });

      const results = [];
      const commitHistory = [];

      for (const [repo, repoChanges] of Object.entries(byRepo)) {
        const repoUrl = ghApi('/repos/' + repo);
        const repoInfoRes = await fetchWithRetry(repoUrl, { headers: ghHeaders });
        if (!repoInfoRes.ok) {
          return jsonRes({ error: repo + ' 取得失敗: HTTP ' + repoInfoRes.status }, repoInfoRes.status);
        }
        const repoInfo = await repoInfoRes.json();
        const branch = repoInfo.default_branch || 'main';

        const refUrl = ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch));
        const refRes = await fetchWithRetry(refUrl, { headers: ghHeaders });
        const refData = await refRes.json();
        const latestCommitSha = refData.object.sha;

        const commitUrl = ghApi('/repos/' + repo + '/git/commits/' + latestCommitSha);
        const commitRes = await fetchWithRetry(commitUrl, { headers: ghHeaders });
        const commitData = await commitRes.json();
        const baseTreeSha = commitData.tree.sha;

        const treeItems = [];
        for (const item of repoChanges) {
          const blobRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/blobs'), {
            method: 'POST',
            headers: { ...ghHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: encodeBase64Utf8(item.code),
              encoding: 'base64'
            })
          });
          const blobData = await blobRes.json();
          if (!blobData.sha) {
            return jsonRes({ error: item.path + ' のBlob作成に失敗しました' }, 500);
          }

          treeItems.push({
            path: item.path,
            mode: '100644',
            type: 'blob',
            sha: blobData.sha
          });
        }

        const newTreeRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/trees'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            base_tree: baseTreeSha,
            tree: treeItems
          })
        });
        const newTreeData = await newTreeRes.json();

        const newCommitRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/commits'), {
          method: 'POST',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: commitMessage || `AI Dev Batch Update (${repoChanges.map(c => c.path).join(', ')})`,
            tree: newTreeData.sha,
            parents: [latestCommitSha]
          })
        });
        const newCommitData = await newCommitRes.json();

        const updateRefRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sha: newCommitData.sha,
            force: false
          })
        });

        if (!updateRefRes.ok) {
          return jsonRes({ error: repo + ' への反映失敗: HTTP ' + updateRefRes.status }, updateRefRes.status);
        }

        results.push(`${repo} (${repoChanges.length}ファイル)`);
        commitHistory.push({
          repo,
          branch,
          prevSha: latestCommitSha,
          newSha: newCommitData.sha
        });
      }

      return jsonRes({
        ok: true,
        message: `${results.join(' / ')} をGitHubへ一括保存しました！約30秒後に自動反映されます。`,
        commitHistory
      });
    }

    if (action === 'revert_commit') {
      const revertTargets = Array.isArray(body.revertTargets) ? body.revertTargets : [];
      if (revertTargets.length === 0) {
        return jsonRes({ error: '元に戻すコミット履歴がありません' }, 400);
      }

      const reverted = [];
      for (const item of revertTargets) {
        const repo = cleanRepo(item.repo) || mainRepo;
        const branch = String(item.branch || 'main').trim();
        const prevSha = String(item.prevSha || '').trim();
        const newSha = String(item.newSha || '').trim();
        if (!prevSha || !newSha) continue;

        const refUrl = ghApi('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch));
        const refRes = await fetchWithRetry(refUrl, { headers: ghHeaders });
        if (!refRes.ok) {
          return jsonRes({ error: repo + ' のブランチ確認に失敗しました (HTTP ' + refRes.status + ')' }, refRes.status);
        }
        const refData = await refRes.json();
        const currentSha = refData && refData.object ? refData.object.sha : '';

        if (currentSha !== newSha) {
          return jsonRes({
            error: `${repo} (${branch}) は一括保存後に別のコミットが追加されているため、安全のため自動ロールバックを中止しました。`
          }, 409);
        }

        const patchRes = await fetchWithRetry(ghApi('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch)), {
          method: 'PATCH',
          headers: { ...ghHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sha: prevSha,
            force: true
          })
        });

        if (!patchRes.ok) {
          return jsonRes({ error: repo + ' のロールバックに失敗しました (HTTP ' + patchRes.status + ')' }, patchRes.status);
        }

        reverted.push(`${repo} (${branch})`);
      }

      return jsonRes({
        ok: true,
        message: `直前のGitHub一括保存を取り消し、保存前の状態に元に戻しました（${reverted.join(' / ')}）。`
      });
    }

    return jsonRes({ error: '不正なアクションです' }, 400);
  } catch (err) {
    return jsonRes({ error: 'サーバーエラー: ' + (err && err.message ? err.message : String(err)) }, 500);
  }
}

async function fetchWithRetry(url, options, maxRetries = 2) {
  let lastRes = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, options);
      lastRes = res;
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
        return res;
      }
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
      }
    } catch (e) {
      if (attempt === maxRetries) throw e;
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return lastRes;
}

function parsePatchResponse(text, defaultRepo) {
  let cleanText = String(text || '').trim();
  cleanText = cleanText.replace(/^```[a-zA-Z]*\r?\n/, '').replace(/\r?\n```$/, '').trim();

  let summary = '一括差分パッチを作成しました';
  const sumMatch = cleanText.match(/<<<SUMMARY>>>([\s\S]*?)(?=<<<FILE>>>|$)/);
  if (sumMatch && sumMatch.at(1)) summary = sumMatch.at(1).trim();

  const fileMap = new Map();
  const fileBlocks = cleanText.split('<<<FILE>>>').slice(1);

  for (const fb of fileBlocks) {
    const endIdx = fb.indexOf('<<<END_FILE>>>');
    const body = endIdx >= 0 ? fb.slice(0, endIdx) : fb;

    const repoMatch = body.match(/REPO:\s*(.+)/);
    const pathMatch = body.match(/PATH:\s*(.+)/);
    if (!pathMatch || !pathMatch.at(1)) continue;

    const repo = repoMatch && repoMatch.at(1) ? repoMatch.at(1).trim() : defaultRepo;
    const path = pathMatch.at(1).trim();

    const patches = [];
    const reasons = [];
    const patchBlocks = body.split('<<<PATCH>>>').slice(1);

    for (const pb of patchBlocks) {
      const sIdx = pb.indexOf('<<<SEARCH>>>');
      const rIdx = pb.indexOf('<<<REPLACE>>>');
      if (sIdx < 0 || rIdx < 0 || rIdx < sIdx) continue;

      const searchCode = pb.slice(sIdx + '<<<SEARCH>>>'.length, rIdx).replace(/^\r?\n|\r?\n$/g, '');
      const afterReplace = pb.slice(rIdx + '<<<REPLACE>>>'.length);
      const reasonIdx = afterReplace.indexOf('<<<REASON>>>');

      let replaceCode = '';
      if (reasonIdx >= 0) {
        replaceCode = afterReplace.slice(0, reasonIdx).replace(/^\r?\n|\r?\n$/g, '');
        let reasonText = afterReplace.slice(reasonIdx + '<<<REASON>>>'.length).trim();
        reasonText = reasonText.replace(/<<<\/REASON>>>/g, '').trim();
        if (reasonText) reasons.push(reasonText);
      } else {
        replaceCode = afterReplace.replace(/^\r?\n|\r?\n$/g, '');
      }

      if (searchCode) {
        patches.push({ search: searchCode, replace: replaceCode });
      }
    }

    if (patches.length > 0) {
      const key = `${repo}::${path}`;
      if (fileMap.has(key)) {
        const existing = fileMap.get(key);
        existing.patches.push(...patches);
        existing.reasons.push(...reasons);
      } else {
        fileMap.set(key, { repo, path, patches, reasons });
      }
    }
  }

  return { summary, files: Array.from(fileMap.values()) };
}

function applyFuzzyPatch(source, search, replace) {
  if (source.includes(search)) {
    return { ok: true, content: source.replace(search, () => replace) };
  }

  const normSource = source.replace(/\r\n/g, '\n');
  const normSearch = search.replace(/\r\n/g, '\n');
  if (normSource.includes(normSearch)) {
    return { ok: true, content: normSource.replace(normSearch, () => replace) };
  }

  const srcLines = normSource.split('\n');
  const schLines = normSearch.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (schLines.length === 0) return { ok: false, content: source };

  for (let i = 0; i <= srcLines.length - schLines.length; i++) {
    let matched = true;
    let endLineIdx = i;
    let sPtr = 0;

    while (sPtr < schLines.length && endLineIdx < srcLines.length) {
      const curTrim = srcLines[endLineIdx].trim();
      if (curTrim === '') {
        endLineIdx++;
        continue;
      }
      if (curTrim !== schLines[sPtr]) {
        matched = false;
        break;
      }
      sPtr++;
      endLineIdx++;
    }

    if (matched && sPtr === schLines.length) {
      const before = srcLines.slice(0, i);
      const after = srcLines.slice(endLineIdx);
      return { ok: true, content: [...before, replace, ...after].join('\n') };
    }
  }

  return { ok: false, content: source };
}

function decodeBase64Utf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function extractConsultSuggestions(aiText, validFiles) {
  let cleanReply = String(aiText || '').trim();
  const rawSuggested = [];

  const tagMatch = cleanReply.match(/<<<SUGGESTED_FILES>>>([\s\S]*?)(?:<<<END_SUGGESTED_FILES>>>|$)/);
  if (tagMatch) {
    const block = tagMatch.at(1) || '';
    block.split(/\r?\n/).forEach(line => {
      const cleaned = line.replace(/^[-*・\s`]+|[`\s]+$/g, '').trim();
      if (cleaned) rawSuggested.push(cleaned);
    });
    cleanReply = cleanReply.replace(/<<<SUGGESTED_FILES>>>[\s\S]*?(?:<<<END_SUGGESTED_FILES>>>|$)/, '').trim();
  }

  const resolvedSet = new Set();
  const findFileKey = (token) => {
    const t = String(token || '').trim();
    if (!t) return null;
    const hit = (validFiles || []).find(f =>
      (f.repo + ':' + f.path) === t ||
      (f.repo + '/' + f.path) === t ||
      f.path === t ||
      f.path.endsWith('/' + t)
    );
    if (hit) return hit.repo + ':' + hit.path;
    if (t.includes(':') && !/\s/.test(t)) return t;
    return null;
  };

  rawSuggested.forEach(item => {
    const key = findFileKey(item);
    if (key) resolvedSet.add(key);
  });

  if (resolvedSet.size === 0 && Array.isArray(validFiles)) {
    validFiles.forEach(f => {
      const fileName = f.path.split('/').pop();
      const escPath = f.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pat = new RegExp(`(?:^|[^a-zA-Z0-9_./-])(?:${escPath}|${escName})(?=$|[^a-zA-Z0-9_.-])`);
      if (pat.test(cleanReply)) {
        resolvedSet.add(f.repo + ':' + f.path);
      }
    });
  }

  return { cleanReply, suggestedFiles: Array.from(resolvedSet) };
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}
