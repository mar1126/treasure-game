// AIアトリエ画像生成 API（Cloudflare Workers AI 同期実行版）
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
    if (!env.AI) {
      return jsonRes({ error: 'AIバインディング(env.AI)が未設定です' }, 500);
    }

    let optimizedPrompt = '';
    if (env.GEMINI_API_KEY) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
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
    let success = false;

    if (env.HUGGINGFACE_API_KEY) {
      try {
        const hfRes = await fetch('https://api-inference.huggingface.co/models/black-forest-labs/FLUX.1-schnell', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${env.HUGGINGFACE_API_KEY.trim()}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ inputs: finalPrompt })
        });
        if (hfRes.ok) {
          const buf = await hfRes.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
          }
          base64Str = btoa(binary);
          success = true;
        }
      } catch (e) {}
    }

    if (!success && env.AI) {
      const aiRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
        prompt: finalPrompt
      });
      if (aiRes && typeof aiRes.image === 'string') {
        base64Str = aiRes.image;
      } else {
        const buf = aiRes instanceof ReadableStream
          ? await new Response(aiRes).arrayBuffer()
          : aiRes;
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        base64Str = btoa(binary);
      }
      success = true;
    }

    if (!success) {
      return jsonRes({ error: '画像生成AIの呼び出しに失敗しました' }, 500);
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
