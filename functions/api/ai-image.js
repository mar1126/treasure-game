export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json();
    const rawPrompt = String(body.prompt || '').trim().slice(0, 500);
    const type = String(body.type || 'monster');
    const stampText = String(body.stampText || '').trim().slice(0, 12);

    if (!rawPrompt) {
      return Response.json({ error: 'プロンプトが空です' }, { status: 400 });
    }
    if (!env.AI) {
      return Response.json({ error: 'AIバインディング(env.AI)が未設定です' }, { status: 500 });
    }

    let optimizedPrompt = '';
    if (env.GEMINI_API_KEY) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
        const systemInstruction = type === 'bg'
          ? "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D fantasy background scenery art. Output ONLY a comma-separated list of concrete English visual tags for landscape, scenery, and environment (max 60 words, no characters, no text)."
          : type === 'stamp'
          ? "You are an expert Japanese-to-English visual prompt translator for chibi sticker illustrations. Output ONLY a comma-separated list of concrete English visual tags for a cute expressive sticker (max 60 words)."
          : "You are an expert Japanese-to-English visual prompt translator for Japanese anime style 16-bit retro pixel art game monster sprites. Describe ONLY the single character itself. Do NOT include any background, ground, floor, shadow, or surrounding objects. Output ONLY a comma-separated list of concrete English visual tags (max 50 words, no sentences).";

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
    let negativePrompt = 'shadow, ground, floor, platform, pedestal, earth, grass, dirt, gradient background, drop shadow, vignette, framing, multiple characters, 3d render, realistic photo';
    if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${optimizedPrompt || rawPrompt}, vibrant colors, detailed digital painting, no text`;
      negativePrompt = 'characters, people, text, watermark';
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, expressive pose, ${optimizedPrompt || rawPrompt}${stampText ? `, text "${stampText}"` : ''}, thick white outline, solid pure white background, absolutely NO ground shadow, NO shadow underneath`;
    } else {
      finalPrompt = `masterpiece, best quality, highly detailed, japanese anime style, 16-bit retro pixel art, dot art sprite, cute 2d monster, ${optimizedPrompt || rawPrompt}, single character only, centered, isolated on solid pure white background, completely blank white background, absolutely NO background, NO scenery, NO objects, NO props, NO ground, NO floor, NO platform, NO shadow, NO ground shadow, NO drop shadow, NO pedestal, crisp pixel edges, dark distinct outline, cutout character`;
    }

    const aiRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: finalPrompt
    });


    // バイナリ(ReadableStream / Uint8Array)とJSON({ image })の両方に対応
    let base64Str = '';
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

    return Response.json({ image: `data:image/png;base64,${base64Str}` });
  } catch (e) {
    return Response.json({ error: 'AI生成エラー: ' + e.message }, { status: 500 });
  }
}
