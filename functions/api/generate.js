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
    if (type === 'monster') {
      finalPrompt = `masterpiece, best quality, highly detailed, japanese anime style, 16-bit retro pixel art, dot art, cute 2d anime game monster character sprite, ${prompt}, crisp pixel art edges, vibrant colors, solid pure white background, isolated on white`;
    } else if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${prompt}, vibrant colors, detailed digital painting, no text`;
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, cute chibi sticker illustration, ${prompt}${stampText ? `, text "${stampText}"` : ''}, solid pure white background, thick white outline`;
    }

    // 1. Cloudflare Workers AI (env.AI) が利用可能な場合は超高速・高信頼性生成を優先実行
    if (env.AI) {
      try {
        const aiRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt: finalPrompt });
        let base64Str = '';
        if (aiRes && typeof aiRes.image === 'string') {
          base64Str = aiRes.image;
        } else if (aiRes) {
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
        if (base64Str) {
          const dataUrl = `data:image/png;base64,${base64Str}`;
          return jsonRes({ image: dataUrl, imageUrl: dataUrl, url: dataUrl }, 200, corsHeaders);
        }
      } catch (aiErr) {
        console.warn('Workers AI direct run failed, falling back to HF Space:', aiErr);
      }
    }

    const apiKey = env.HF_TOKEN || env.HUGGINGFACE_API_KEY;
    if (!apiKey) {
      return jsonRes({ error: 'AI生成エンジンが未設定です。Workers AI(env.AI) または HF_TOKEN を設定してください' }, 500, corsHeaders);
    }

    let hfPrompt = prompt;
    if (type === 'monster') {
      hfPrompt = `1character, solo, full body, japanese anime style, retro pixel art, 16-bit dot art, pixelated game sprite, chibi cute anime monster, ${prompt}, solid pure white background, isolated on white, crisp pixel art outline, vibrant anime colors, masterpiece, best quality, highly detailed`;
    } else if (type === 'bg') {
      hfPrompt = `fantasy rpg battle background scenery, ${prompt}, no characters, no humans, detailed environment art, vibrant anime background, masterpiece, best quality`;
    } else if (type === 'stamp') {
      hfPrompt = `cute chibi anime character reaction sticker, ${prompt}, expressive face, solid pure white background, clean outline, vibrant colors, masterpiece, best quality`;
    }

    const negativePrompt = 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, artist name, multiple views, grid, frame, border, dark background, complex background, 3d render, realistic, photorealistic';

    const spaceBase = 'https://asahina2k-animagine-xl-4-0.hf.space';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };

    const width = type === 'bg' ? 1024 : 832;
    const height = type === 'bg' ? 576 : 832;

    // まず /gradio_api/info から実際のエンドポイント名と引数構成を自動取得
    let endpointName = 'run';
    let payloadData = [
      finalPrompt,
      negativePrompt,
      Math.floor(Math.random() * 2147483647),
      width,
      height,
      5.0,
      28,
      'Euler a',
      '832 x 1216',
      'Standard v3.1',
      false,
      0.55,
      1.5,
      true
    ];

    try {
      const infoRes = await fetch(`${spaceBase}/gradio_api/info`, {
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      if (infoRes.ok) {
        const infoJson = await infoRes.json();
        const endpoints = infoJson && infoJson.named_endpoints ? infoJson.named_endpoints : {};
        const keys = Object.keys(endpoints);
        if (keys.length > 0) {
          const picked = keys.find(k => k.includes('infer') || k.includes('run') || k.includes('generate')) || keys[0];
          endpointName = picked.replace(/^\//, '');
          const params = endpoints[picked] && Array.isArray(endpoints[picked].parameters) ? endpoints[picked].parameters : [];
          if (params.length > 0) {
            payloadData = params.map((p, idx) => {
              const pname = String(p.parameter_name || p.label || '').toLowerCase();
              const defVal = p.parameter_default;
              if (idx === 0 || pname.includes('prompt') && !pname.includes('neg')) return finalPrompt;
              if (pname.includes('neg')) return negativePrompt;
              if (pname.includes('seed')) return Math.floor(Math.random() * 2147483647);
              if (pname.includes('random')) return true;
              if (pname === 'width' || pname.includes('width')) return width;
              if (pname === 'height' || pname.includes('height')) return height;
              if (pname.includes('guidance') || pname.includes('cfg')) return 5.0;
              if (pname.includes('step')) return 28;
              return defVal !== undefined ? defVal : null;
            });
          }
        }
      }
    } catch (e) {}

    const callRes = await fetch(`${spaceBase}/gradio_api/call/${endpointName}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payloadData })
    });

    if (!callRes.ok) {
      const errTxt = await callRes.text();
      return jsonRes({ error: `Hugging Face Space 開始エラー (${callRes.status} / ${endpointName}): ${errTxt.slice(0, 200)}` }, 502, corsHeaders);
    }

    const callJson = await callRes.json();
    const eventId = callJson && callJson.event_id;
    if (!eventId) {
      return jsonRes({ error: 'Hugging Face Space の event_id が取得できませんでした' }, 502, corsHeaders);
    }

    const streamRes = await fetch(`${spaceBase}/gradio_api/call/${endpointName}/${eventId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });

    if (!streamRes.ok) {
      const errTxt = await streamRes.text();
      return jsonRes({ error: `Hugging Face Space 結果取得エラー (${streamRes.status}): ${errTxt.slice(0, 200)}` }, 502, corsHeaders);
    }

    const sseText = await streamRes.text();
    const lines = sseText.split('\n');
    let lastEvent = '';
    let resultImageUrl = '';
    let errorDetail = '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        lastEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const rawData = line.slice(5).trim();
        if (lastEvent === 'error') {
          errorDetail = rawData;
        } else if (lastEvent === 'complete') {
          try {
            const parsed = JSON.parse(rawData);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const first = parsed[0];
              if (typeof first === 'string') {
                resultImageUrl = first;
              } else if (first && typeof first.url === 'string') {
                resultImageUrl = first.url;
              } else if (Array.isArray(first) && first[0] && first[0].image && first[0].image.url) {
                resultImageUrl = first[0].image.url;
              } else if (Array.isArray(first) && first[0] && typeof first[0].url === 'string') {
                resultImageUrl = first[0].url;
              }
            }
          } catch (e) {}
        }
      }
    }

    if (errorDetail) {
      return jsonRes({ error: `Animagine XL 4.0 生成エラー: ${errorDetail.slice(0, 220)}` }, 502, corsHeaders);
    }

    if (!resultImageUrl) {
      return jsonRes({ error: `画像URLが取得できませんでした: ${sseText.slice(0, 200)}` }, 502, corsHeaders);
    }

    if (resultImageUrl.startsWith('/')) {
      resultImageUrl = `${spaceBase}${resultImageUrl}`;
    }

    const imgFetch = await fetch(resultImageUrl, {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    if (!imgFetch.ok) {
      return jsonRes({ error: `生成画像のダウンロードに失敗しました (${imgFetch.status})` }, 502, corsHeaders);
    }

    const imgBuffer = await imgFetch.arrayBuffer();
    const base64 = arrayBufferToBase64(imgBuffer);
    const dataUrl = `data:image/png;base64,${base64}`;

    if (env.R2_BUCKET) {
      const key = `ai/${type}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
      await env.R2_BUCKET.put(key, imgBuffer, {
        httpMetadata: { contentType: 'image/png' }
      });
      const publicBase = env.R2_PUBLIC_URL ? String(env.R2_PUBLIC_URL).replace(/\/$/, '') : '';
      if (publicBase) {
        return jsonRes({ imageUrl: `${publicBase}/${key}`, url: `${publicBase}/${key}` }, 200, corsHeaders);
      }
    }

    return jsonRes({ imageUrl: dataUrl, url: dataUrl }, 200, corsHeaders);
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
