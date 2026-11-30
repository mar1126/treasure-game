// AIアトリエ画像生成 API（gemini-4-hydrogen 純粋タグ変換 ＋ Animagine XL 4.0 5秒短時間ポーリング対応版）
export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) {
      return jsonRes({ error: "環境変数 GEMINI_API_KEY が未設定です" }, 500);
    }
    if (!env.HF_TOKEN) {
      return jsonRes({ error: "環境変数 HF_TOKEN（Hugging Face トークン）が未設定です" }, 500);
    }

    const body = await request.json();
    const step = String(body.step || "start");
    const hfToken = env.HF_TOKEN.trim();
    const spaceBase = "https://hf.space";
    const spaceRepo = "Asahina2K/animagine-xl-4.0";

    // 【ステップB：完了確認ポーリング（1回あたり最大4.5秒で必ず返却）】
    if (step === "poll") {
      const sessionHash = String(body.sessionHash || "").trim();
      if (!sessionHash) {
        return jsonRes({ error: "sessionHash が不足しています" }, 400);
      }
      const pollResult = await pollAnimagineQueue(spaceBase, hfToken, sessionHash);
      return jsonRes(pollResult);
    }

    // 【ステップA：初回起動確認・タグ変換・ジョブ投入（数秒で即返却）】
    const type = String(body.type || "monster");
    const species = String(body.species || "").trim();
    const rawPrompt = String(body.prompt || "").trim().slice(0, 500);
    const stampText = String(body.stamp_text || "").trim().slice(0, 20);

    if (type === "monster" && !species) {
      return jsonRes({ error: "モンスターの種族が指定されていません" }, 400);
    }

    // 1. Space が起きているか 3.5秒以内でチェック（スリープ中なら起こして即 waking を返す）
    const config = await checkSpaceConfigQuick(spaceBase, spaceRepo, hfToken);
    if (!config) {
      return jsonRes({
        ok: true,
        status: "waking",
        message: "アニメAI（Animagine XL 4.0）を起動中..."
      });
    }

    // 2. gemini-4-hydrogen で日本語を忠実に英語Danbooruタグへ変換
    const apiKey = env.GEMINI_API_KEY.trim();
    const danbooruTags = await translateToAnimagineTags(apiKey, type, species, rawPrompt, stampText);

    // 3. 構図タグ・品質タグを組み立て
    let positivePrompt = "";
    let width = 832;
    let height = 832;

    if (type === "bg") {
      width = 1024;
      height = 768;
      positivePrompt = `masterpiece, best quality, absurdres, newest, highres, scenery, anime background, JRPG fantasy game stage, no humans, ${danbooruTags}`;
    } else if (type === "stamp") {
      width = 768;
      height = 768;
      positivePrompt = `masterpiece, best quality, absurdres, newest, chibi, sticker illustration, simple background, solid pure white background, ${danbooruTags}`;
    } else {
      width = 832;
      height = 832;
      positivePrompt = `masterpiece, best quality, absurdres, newest, anime style, Japanese JRPG monster game sprite, solo, full body, centered, simple background, solid pure white background, clean lineart, ${danbooruTags}`;
    }

    const negativePrompt = type === "bg"
      ? "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, 3d, realistic, photorealistic, western comics, person, human, character, monster"
      : "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, 3d, realistic, photorealistic, western comics, multiple views, character sheet, grid, complex background";

    // 4. Queueへジョブを投入して sessionHash を即返却
    const joinInfo = await joinAnimagineQueue(spaceBase, hfToken, config, positivePrompt, negativePrompt, width, height);

    return jsonRes({
      ok: true,
      status: "pending",
      sessionHash: joinInfo.sessionHash,
      fnIndex: joinInfo.fnIndex,
      used_tags: danbooruTags,
      message: "Animagine XL 4.0 で描画中..."
    });

  } catch (e) {
    return jsonRes({
      error: cleanErrorText(e && e.message ? e.message : e)
    }, 500);
  }
}

async function translateToAnimagineTags(apiKey, type, species, rawPrompt, stampText) {
  const geminiOrigin = ["https://", "generativelanguage.", "googleapis.com"].join("");
  const models = [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.5-flash"
  ];

  const sysLines = [
    "You are a faithful prompt translator for cagliostrolab/animagine-xl-4.0 (Danbooru tag-based anime illustration model).",
    "Convert ONLY what the user specified into a comma-separated list of accurate English Danbooru tags (max 45 tags).",
    "Rules:",
    "- Output ONLY comma-separated English tags. No explanations, no markdown, no sentences.",
    "- Faithfully translate EVERY detail, species, form, color, and design specified by the user without adding unrequested tropes or changing the species.",
    "- If the user specifies a non-human monster/creature without requesting humanization, keep it as that exact creature ('no humans'). Only include human/humanoid tags if the user explicitly asks for them.",
    stampText ? `- Also include expressive chibi reaction tags matching "${stampText}".` : ""
  ].filter(Boolean).join("\n");

  const userLines = [];
  if (type === "bg") {
    userLines.push("Type: Stage Background");
  } else {
    userLines.push(`Type: ${type}`);
    if (species) userLines.push(`Species: ${species}`);
  }
  if (rawPrompt) userLines.push(`User Prompt: ${rawPrompt}`);
  const userText = userLines.join("\n");

  for (const model of models) {
    try {
      const url = `${geminiOrigin}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${sysLines}\n\n${userText}` }] }],
          generationConfig: {
            maxOutputTokens: 256,
            temperature: 0.2,
            ...(model === "gemini-4-hydrogen" ? { thinkingConfig: { thinkingLevel: "low" } } : {})
          }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const candList = Array.isArray(data && data.candidates) ? data.candidates : [];
        const cand0 = candList.at(0);
        const partList = (cand0 && cand0.content && Array.isArray(cand0.content.parts)) ? cand0.content.parts : [];
        const part0 = partList.at(0);
        const txt = part0 && part0.text;
        if (txt && txt.trim().length > 2) {
          return txt.trim().replace(/^["'`]+|["'`]+$/g, "").replace(/\n+/g, ", ");
        }
      }
    } catch (_) {}
  }

  return [species, rawPrompt].filter(Boolean).join(", ");
}
async function checkSpaceConfigQuick(spaceBase, spaceRepo, hfToken) {
  try {
    const res = await fetch(`${spaceBase}/config`, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(3500)
    });
    const txt = await res.text();
    if (res.ok && txt.trim().startsWith("{")) {
      return JSON.parse(txt);
    }
  } catch (_) {}

  // スリープ中の場合はウェイクアップ信号を送信（待たずに即返却）
  try {
    await fetch(`https://huggingface.co{spaceRepo}`, {
      headers: hfToken ? { "Authorization": `Bearer ${hfToken}` } : {},
      signal: AbortSignal.timeout(2500)
    });
  } catch (_) {}

  return null;
}

async function joinAnimagineQueue(spaceBase, hfToken, config, positivePrompt, negativePrompt, width, height) {
  const headers = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    ...(hfToken ? { "X-HF-Authorization": `Bearer ${hfToken}` } : {})
  };

  const seed = Math.floor(Math.random() * 2147483647);
  const fullArgs = [
    positivePrompt,       // 0: prompt
    negativePrompt,       // 1: negative_prompt
    seed,                 // 2: seed
    width,                // 3: width
    height,               // 4: height
    5.0,                  // 5: guidance_scale
    28,                   // 6: num_inference_steps
    "Euler a",            // 7: sampler
    "832 x 832",          // 8: aspect_ratio_selector
    "(None)",             // 9: style_selector
    "Standard v4.0",      // 10: quality_selector
    false,                // 11: use_upscaler
    0.55,                 // 12: strength
    1.5,                  // 13: upscale_by
    true                  // 14: add_quality_tags
  ];

  // /config の dependencies から画像生成関数（inputsが多いもの）の fn_index を自動特定
  const candidateJobs = [];
  if (config && Array.isArray(config.dependencies)) {
    config.dependencies.forEach((dep, idx) => {
      const inputsLen = Array.isArray(dep.inputs) ? dep.inputs.length : 0;
      if (inputsLen >= 2) {
        const fnIdx = typeof dep.id === "number" ? dep.id : idx;
        const args = fullArgs.slice(0, inputsLen);
        while (args.length < inputsLen) args.push(null);
        candidateJobs.push({ fn_index: fnIdx, args, inputsLen });
      }
    });
    candidateJobs.sort((a, b) => b.inputsLen - a.inputsLen);
  }

  if (candidateJobs.length === 0) {
    candidateJobs.push({ fn_index: 0, args: fullArgs, inputsLen: 15 });
    candidateJobs.push({ fn_index: 1, args: fullArgs, inputsLen: 15 });
  }

  let lastError = "Animagine XL 4.0 のキュー登録に失敗しました";

  for (const job of candidateJobs) {
    try {
      const sessionHash = "g_" + Math.random().toString(36).slice(2, 12);
      const joinRes = await fetch(`${spaceBase}/queue/join`, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({
          data: job.args,
          event_data: null,
          fn_index: job.fn_index,
          trigger_id: 1,
          session_hash: sessionHash
        })
      });

      const joinRaw = await joinRes.text();
      if (!joinRes.ok || !joinRaw.trim().startsWith("{")) {
        if (joinRes.status === 429 || joinRaw.includes("quota") || joinRaw.includes("ZeroGPU")) {
          throw new Error("Animagine XL 4.0 の無料GPU枠（1日5分）の上限に達しました。24時間後に自動回復します。");
        }
        lastError = `Queue登録エラー (${joinRes.status}): ${cleanErrorText(joinRaw)}`;
        continue;
      }

      return { sessionHash, fnIndex: job.fn_index };
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      if (lastError.includes("無料GPU枠")) throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

async function pollAnimagineQueue(spaceBase, hfToken, sessionHash) {
  const getHeaders = {
    "Accept": "text/event-stream, application/json",
    ...(hfToken ? { "X-HF-Authorization": `Bearer ${hfToken}` } : {})
  };

  let sseText = "";
  try {
    const res = await fetch(`${spaceBase}/queue/data?session_hash=${encodeURIComponent(sessionHash)}`, {
      headers: getHeaders,
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) {
      return { ok: true, status: "pending", message: `キュー待機中 (${res.status})...` };
    }
    sseText = await res.text();
  } catch (err) {
    // タイムアウト（AbortError）はまだGPU描画中なので正常な pending として返す
    return { ok: true, status: "pending", message: "Animagine XL 4.0 で描画中..." };
  }

  const lines = sseText.split("\n").filter(l => l.startsWith("data:"));
  let completedOutput = null;
  let statusMsg = "Animagine XL 4.0 で描画中...";

  for (const line of lines) {
    try {
      const msg = JSON.parse(line.replace(/^data:\s*/, "").trim());
      if (msg.msg === "estimation" && typeof msg.rank === "number") {
        statusMsg = `順番待ち中（${msg.rank + 1}番目）...`;
      } else if (msg.msg === "process_starts") {
        statusMsg = "GPUでイラストを描画中...";
      } else if (msg.msg === "process_completed") {
        if (msg.success && msg.output && Array.isArray(msg.output.data)) {
          completedOutput = msg.output.data;
          break;
        } else {
          const detail = JSON.stringify(msg.output || msg);
          if (detail.includes("quota") || detail.includes("ZeroGPU")) {
            throw new Error("Animagine XL 4.0 の無料GPU枠（1日5分）の上限に達しました。24時間後に自動回復します。");
          }
          throw new Error(`生成エラー: ${cleanErrorText(detail)}`);
        }
      }
    } catch (e) {
      if (e && e.message && (e.message.includes("無料GPU枠") || e.message.startsWith("生成エラー:"))) {
        throw e;
      }
    }
  }

  if (!completedOutput) {
    return { ok: true, status: "pending", message: statusMsg };
  }

  const firstOutput = completedOutput.at(0);
  const imgUrl = typeof firstOutput === "string"
    ? firstOutput
    : (firstOutput && (firstOutput.url || firstOutput.path));

  if (!imgUrl) {
    throw new Error("生成画像のURLを抽出できませんでした");
  }

  const fullImgUrl = imgUrl.startsWith("http")
    ? imgUrl
    : `${spaceBase}/file=${imgUrl.replace(/^\/+/, "")}`;

  const imgRes = await fetch(fullImgUrl, {
    headers: hfToken ? { "X-HF-Authorization": `Bearer ${hfToken}` } : {},
    signal: AbortSignal.timeout(5000)
  });
  if (!imgRes.ok) {
    throw new Error(`画像ダウンロード失敗 (${imgRes.status})`);
  }

  const arrayBuf = await imgRes.arrayBuffer();
  const mime = imgRes.headers.get("content-type") || "image/png";
  const b64 = arrayBufferToBase64(arrayBuf);

  return {
    ok: true,
    status: "done",
    image: `data:${mime};base64,${b64}`
  };
}

function cleanErrorText(txt) {
  const s = String(txt || "").trim();
  if (/^\s*<(!DOCTYPE|html)/i.test(s) || s.includes("<html")) {
    return "HTMLエラーページが返却されました（Space起動中の場合は数秒待ってから再試行してください）";
  }
  return s.slice(0, 220);
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
