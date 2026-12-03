// Cloudflare Pages Function: /api/generate (Hugging Face Space: Animagine XL 4.0 ZeroGPU 対応版)
export async function onRequestPost(context) {
  const { request, env } = context;
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  try {
    const body = await request.json();
    const prompt = String(body.prompt || body.cleanPrompt || '').trim();
    const type = String(body.type || 'monster').trim();
    const stampText = String(body.stamp_text || body.stampText || '').trim().slice(0, 20);

    if (!prompt && type !== 'stamp') {
      return jsonRes({ error: 'プロンプトが空です' }, 400, corsHeaders);
    }

    let finalPrompt = prompt;
    let negativePrompt = 'shadow, ground, floor, platform, pedestal, earth, grass, dirt, gradient background, drop shadow, vignette, framing, multiple characters, 3d render, realistic photo';
    if (type === 'monster') {
      finalPrompt = `masterpiece, best quality, highly detailed, japanese anime style, 16-bit retro pixel art, dot art, cute 2d anime game monster character sprite, ${prompt}, crisp pixel art edges, vibrant colors, solid pure white background, isolated on white, absolutely NO ground shadow, NO shadow underneath, NO floor, NO ground, completely flat lighting, cutout character, floating in center`;
    } else if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${prompt}, vibrant colors, detailed digital painting, no text`;
      negativePrompt = 'characters, people, text, watermark';
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, ${prompt}${stampText ? `, text "${stampText}"` : ''}, solid pure white background, thick white outline, absolutely NO ground shadow, NO shadow underneath`;
    }

    if (!env.AI) {
      return jsonRes({ error: 'AIバインディング(env.AI)が未設定です' }, 500, corsHeaders);
    }

    const aiRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: finalPrompt,
      negative_prompt: negativePrompt
    });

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
    const resultImageUrl = `data:image/png;base64,${base64Str}`;
    return jsonRes({ image: resultImageUrl, imageUrl: resultImageUrl, url: resultImageUrl }, 200, corsHeaders);
  } catch (err) {
    return jsonRes({ error: `サーバー例外: ${err && err.message ? err.message : String(err)}` }, 500, corsHeaders);
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    }
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function jsonRes(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}
