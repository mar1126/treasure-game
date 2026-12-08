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
          ? "You are an expert Japanese-to-English visual prompt translator for JRPG 2D fantasy background scenery. Output ONLY a concise comma-separated list of English visual tags (max 40 words)."
          : type === 'stamp'
          ? "You are an expert Japanese-to-English visual prompt translator for cute chibi sticker illustrations. Output ONLY a concise comma-separated list of English visual tags (max 40 words)."
          : "You are an expert Japanese-to-English visual prompt translator for Japanese anime style 2D fantasy game monster art. Output ONLY a concise comma-separated list of English visual tags (max 40 words).";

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
    let negativePrompt = 'low quality, worst quality, shadow, ground, 3d render, realistic photo, multiple characters';
    if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, 2d fantasy game background art, ${optimizedPrompt || rawPrompt}, beautiful scenery`;
      negativePrompt = 'characters, people, text, watermark';
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, cute chibi sticker, ${optimizedPrompt || rawPrompt}${stampText ? `, text "${stampText}"` : ''}, solid white background, thick white border`;
    } else {
      finalPrompt = `masterpiece, best quality, 2d game monster illustration, cute anime style, ${optimizedPrompt || rawPrompt}, single character, full body, centered, solid white background`;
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
