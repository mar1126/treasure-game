// AIアトリエ画像生成 API（Hugging Face Router 同期実行版）
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json();
    const rawPrompt = String(body.prompt || '').trim().slice(0, 500);
    const type = String(body.type || 'monster');
    const species = String(body.species || '').trim();
    const stampText = String(body.stamp_text || body.stampText || '').trim().slice(0, 20);

    if (!rawPrompt) {
      return jsonRes({ error: 'プロンプトが空です' }, 400);
    }
    if (!env.HUGGINGFACE_API_KEY) {
      return jsonRes({ error: 'HUGGINGFACE_API_KEY が未設定です' }, 500);
    }

    let optimizedPrompt = '';
    if (env.GEMINI_API_KEY) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
        const systemInstruction = type === 'bg'
          ? "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D fantasy background scenery art. Output ONLY a comma-separated list of concrete English visual tags for landscape, scenery, and environment (max 60 words, no characters, no text)."
          : type === 'stamp'
          ? "You are an expert Japanese-to-English visual prompt translator for chibi sticker illustrations. Output ONLY a comma-separated list of concrete English visual tags for a cute expressive sticker (max 60 words)."
          : "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D anime character illustration. Output ONLY a comma-separated list of concrete English visual tags (max 60 words, no sentences).";

        const userPrompt = `Japanese User Prompt: ${rawPrompt}${stampText ? ` (Caption text: ${stampText})` : ''}`;

        const geminiRes = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemInstruction}\n\n${userPrompt}` }] }]
          })
        });
        if (geminiRes.ok) {
          const gemData = await geminiRes.json();
          const translated = gemData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (translated) {
            optimizedPrompt = translated.trim().replace(/^["']|["']$/g, '');
          }
        }
      } catch (e) {}
    }

    let finalPrompt = '';
    if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${optimizedPrompt || rawPrompt}, vibrant colors, detailed digital painting, no text`;
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, cute chibi sticker illustration, expressive pose, ${optimizedPrompt || rawPrompt}${stampText ? `, text "${stampText}"` : ''}, thick white outline, solid pure white background`;
    } else {
      finalPrompt = `masterpiece, best quality, cute vibrant 2d game character illustration, ${optimizedPrompt || rawPrompt}, clean background, high quality, JRPG anime art style`;
    }

    let base64Str = '';
    try {
      const hfRes = await fetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.HUGGINGFACE_API_KEY.trim()}`,
          'Content-Type': 'application/json',
          'x-wait-for-model': 'true'
        },
        body: JSON.stringify({ inputs: finalPrompt })
      });
      if (!hfRes.ok) {
        const errText = await hfRes.text();
        throw new Error(`Hugging Face API error (${hfRes.status}): ${errText}`);
      }
      const buf = await hfRes.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      base64Str = btoa(binary);
    } catch (e) {
      return jsonRes({ error: '画像生成エラー: ' + e.message }, 500);
    }

    return jsonRes({
      ok: true,
      image: `data:image/png;base64,${base64Str}`,
      type,
      species,
      stamp_text: stampText
    });
  } catch (e) {
    return jsonRes({ error: 'AI生成エラー: ' + (e && e.message ? e.message : String(e)) }, 500);
  }
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
