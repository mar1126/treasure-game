// AIアトリエ画像生成 API（gemini-4-hydrogen 純粋タグ変換 ＋ cagliostrolab/animagine-xl-4.0 ZeroGPU無料枠専用版）
export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) {
      return jsonRes({ error: "環境変数 GEMINI_API_KEY が未設定です" }, 500);
    }
    if (!env.HF_TOKEN) {
      return jsonRes({ error: "環境変数 HF_TOKEN（Hugging Face トークン）が Cloudflare Pages に未設定です" }, 500);
    }

    const body = await request.json();
    const type = String(body.type || "monster");
    const species = String(body.species || "").trim();
    const rawPrompt = String(body.prompt || "").trim().slice(0, 500);
    const stampText = String(body.stamp_text || "").trim().slice(0, 20);

    if (type === "monster" && !species) {
      return jsonRes({ error: "モンスターの種族が指定されていません" }, 400);
    }

    const apiKey = env.GEMINI_API_KEY.trim();
    const hfToken = env.HF_TOKEN.trim();

    // ステップ1: gemini-4-hydrogen リレーでユーザーの入力を Animagine XL 4.0 専用の英語Danbooruタグに忠実変換
    const danbooruTags = await translateToAnimagineTags(apiKey, type, species, rawPrompt, stampText);

    // ステップ2: Animagine XL 4.0 の品質タグ・構図タグ・ネガティブプロンプトを組み立て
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

    // ステップ3: Hugging Face Space (Asahina2K/animagine-xl-4.0 ZeroGPU 無料枠 Gradio API) で画像生成
    const dataUrl = await generateWithAnimagineSpace(hfToken, positivePrompt, negativePrompt, width, height);

    return jsonRes({
      ok: true,
      image: dataUrl,
      type,
      species,
      stamp_text: stampText,
      used_tags: danbooruTags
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
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite"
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
async function generateWithAnimagineSpace(hfToken, positivePrompt, negativePrompt, width, height) {
  const spaceBase = "https://hf.space";
  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${hfToken}`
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

  // 1. /gradio_api/info または /info から named_endpoints と unnamed_endpoints の両方を自動検出
  const candidateCalls = [];
  let infoDebug = "";

  for (const infoPath of ["/gradio_api/info", "/info"]) {
    try {
      const infoRes = await fetch(`${spaceBase}${infoPath}`, {
        headers: { "Authorization": `Bearer ${hfToken}` }
      });
      if (infoRes.ok) {
        const info = await infoRes.json();
        const named = (info && info.named_endpoints) || {};
        const unnamed = (info && info.unnamed_endpoints) || {};
        const allEntries = [
          ...Object.entries(named),
          ...Object.entries(unnamed)
        ];
        infoDebug = allEntries.map(([k]) => k).join(", ");

        for (const [epName, epDef] of allEntries) {
          const cleanEp = String(epName).replace(/^\/+/, "");
          const params = Array.isArray(epDef && epDef.parameters) ? epDef.parameters : [];
          const builtArgs = params.length > 0
            ? params.map((p, idx) => (idx < fullArgs.length ? fullArgs[idx] : (p && p.parameter_default !== undefined ? p.parameter_default : null)))
            : fullArgs;

          candidateCalls.push({ url: `${spaceBase}/gradio_api/call/${cleanEp}`, args: builtArgs });
          candidateCalls.push({ url: `${spaceBase}/call/${cleanEp}`, args: builtArgs });
        }
        if (candidateCalls.length > 0) break;
      } else {
        infoDebug = `info(${infoRes.status})`;
      }
    } catch (e) {
      infoDebug = `infoErr(${e && e.message ? e.message : "err"})`;
    }
  }

  // 2. 予備の標準エンドポイント候補
  const fallbackPaths = [
    "/gradio_api/call/infer",
    "/call/infer",
    "/gradio_api/call/predict",
    "/call/predict",
    "/gradio_api/call/txt2img",
    "/call/txt2img",
    "/gradio_api/call/0",
    "/call/0"
  ];
  for (const p of fallbackPaths) {
    if (!candidateCalls.some(c => c.url === `${spaceBase}${p}`)) {
      candidateCalls.push({ url: `${spaceBase}${p}`, args: fullArgs });
    }
  }

  let lastError = `Animagine XL 4.0 Space に接続できませんでした [${infoDebug}]`;

  for (const cand of candidateCalls) {
    try {
      const callRes = await fetch(cand.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ data: cand.args })
      });

      if (!callRes.ok) {
        const errTxt = await callRes.text();
        if (callRes.status === 429 || errTxt.includes("quota") || errTxt.includes("ZeroGPU")) {
          throw new Error("Animagine XL 4.0 の無料GPU枠（1日5分）の上限に達しました。24時間後に自動回復します。");
        }
        if (callRes.status === 404) {
          lastError = `Space エンドポイント不一致 (404): ${cand.url.replace(spaceBase, "")} [検出: ${infoDebug || "なし"}]`;
          continue;
        }
        lastError = `Space呼び出しエラー (${callRes.status}): ${cleanErrorText(errTxt)}`;
        continue;
      }

      const callJson = await callRes.json();
      const eventId = callJson && callJson.event_id;
      if (!eventId) {
        lastError = "Space から event_id が返却されませんでした";
        continue;
      }

      const resultRes = await fetch(`${cand.url}/${encodeURIComponent(eventId)}`, {
        headers: { "Authorization": `Bearer ${hfToken}` }
      });

      if (!resultRes.ok) {
        lastError = `結果取得エラー (${resultRes.status})`;
        continue;
      }

      const sseText = await resultRes.text();
      if (sseText.includes("event: error")) {
        if (sseText.includes("quota") || sseText.includes("ZeroGPU")) {
          throw new Error("Animagine XL 4.0 の無料GPU枠（1日5分）の上限に達しました。24時間後に自動回復します。");
        }
        const errDataLine = sseText.split("\n").find(l => l.startsWith("data:"));
        const detail = errDataLine ? errDataLine.replace(/^data:\s*/, "") : "Space 側で画像生成エラーが発生しました";
        lastError = `生成エラー: ${cleanErrorText(detail)}`;
        continue;
      }

      const dataLines = sseText.split("\n").filter(l => l.startsWith("data:"));
      if (dataLines.length === 0) {
        lastError = "Space からの画像データ受信がタイムアウトしました";
        continue;
      }

      const lastDataRaw = dataLines.at(-1).replace(/^data:\s*/, "").trim();
      const parsedData = JSON.parse(lastDataRaw);
      const firstOutput = Array.isArray(parsedData) ? parsedData.at(0) : null;
      const imgUrl = typeof firstOutput === "string"
        ? firstOutput
        : (firstOutput && (firstOutput.url || firstOutput.path));

      if (!imgUrl) {
        lastError = "生成画像のURLを抽出できませんでした";
        continue;
      }

      const fullImgUrl = imgUrl.startsWith("http")
        ? imgUrl
        : `${spaceBase}/gradio_api/file=${imgUrl.replace(/^\/+/, "")}`;

      const imgRes = await fetch(fullImgUrl, {
        headers: { "Authorization": `Bearer ${hfToken}` }
      });
      if (!imgRes.ok) {
        lastError = `画像ダウンロード失敗 (${imgRes.status})`;
        continue;
      }

      const arrayBuf = await imgRes.arrayBuffer();
      const mime = imgRes.headers.get("content-type") || "image/png";
      const b64 = arrayBufferToBase64(arrayBuf);
      return `data:${mime};base64,${b64}`;

    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
      if (lastError.includes("無料GPU枠")) throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

function cleanErrorText(txt) {
  const s = String(txt || "").trim();
  if (/^\s*<(!DOCTYPE|html)/i.test(s) || s.includes("<html")) {
    return "HTMLエラーページが返却されました（Spaceがスリープ中またはURL不一致の可能性があります）";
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
