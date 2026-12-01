// Hugging Face Serverless Inference API (FLUX.1-schnell) + R2 / D1 自動保存
export async function onRequestPost(context) {
  const { request, env } = context;

  const jsonRes = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });

  try {
    const body = await request.json().catch(() => ({}));
    const rawPrompt = String(body.prompt || '').trim();
    const type = String(body.type || 'monster').trim(); // 'monster' | 'bg' | 'stamp'
    const userId = String(body.userId || '').trim();

    if (!rawPrompt) {
      return jsonRes({ error: 'プロンプトが空です' }, 400);
    }

    const apiKey = env.HF_TOKEN || env.HUGGINGFACE_API_KEY;
    if (!apiKey) {
      return jsonRes({ error: 'HF_TOKEN / HUGGINGFACE_API_KEY が未設定です' }, 500);
    }

    // タイプ別プロンプト構築（キャラクター・スタンプは単体・白背景指定で透過しやすくする）
    let finalPrompt = rawPrompt;
    let width = 512;
    let height = 512;

    if (type === 'bg') {
      width = 768;
      height = 512;
      finalPrompt = `${rawPrompt}, fantasy game battle background scenery, wide landscape view, high quality anime background art, detailed environment, no characters, no text, no UI`;
    } else if (type === 'stamp') {
      finalPrompt = `${rawPrompt}, cute chibi anime game sticker illustration, single character centered, expressive face, bold clean outlines, solid pure white background #FFFFFF, isolated on white background, no text, no watermark`;
    } else {
      finalPrompt = `${rawPrompt}, fantasy RPG monster character sprite, full body single character centered, dynamic pose, clean anime game art style, solid pure white background #FFFFFF, isolated on pure white background, no scenery, no text`;
    }

    // Hugging Face 現行公式エンドポイント (FLUX.1-schnell)
    const modelUrl = 'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell';

    const hfRes = await fetch(modelUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'x-wait-for-model': 'true'
      },
      body: JSON.stringify({
        inputs: finalPrompt,
        parameters: {
          width,
          height,
          num_inference_steps: 4
        }
      })
    });

    if (!hfRes.ok) {
      const errText = await hfRes.text().catch(() => '');
      return jsonRes({
        error: `Hugging Face APIエラー (${hfRes.status}): ${errText.slice(0, 200)}`
      }, 502);
    }

    const imgBuffer = await hfRes.arrayBuffer();
    const contentType = hfRes.headers.get('content-type') || 'image/png';

    // Base64 データURL生成（クライアント側で白背景透過処理を行うためにも返却）
    const bytes = new Uint8Array(imgBuffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    const dataUrl = `data:${contentType};base64,${base64}`;

    // R2バケットがバインドされている場合は保存して公開URLも生成
    let r2Url = null;
    if (env.R2_BUCKET) {
      try {
        const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'png';
        const key = `ai/${type}/${userId || 'guest'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
        await env.R2_BUCKET.put(key, imgBuffer, {
          httpMetadata: { contentType }
        });
        if (env.R2_PUBLIC_URL) {
          r2Url = `${env.R2_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
        }
      } catch (r2Err) {
        console.warn('R2 upload skipped:', r2Err);
      }
    }

    return jsonRes({
      ok: true,
      imageUrl: dataUrl,
      r2Url,
      type,
      model: 'FLUX.1-schnell'
    });
  } catch (e) {
    return jsonRes({ error: `生成処理エラー: ${e.message}` }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
