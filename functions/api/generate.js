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
    const species = String(body.species || '').trim().slice(0, 40);
    const stampText = String(body.stamp_text || body.stampText || '').trim().slice(0, 20);

    if (!prompt && type !== 'stamp') {
      return jsonRes({ error: 'プロンプトが空です' }, 400, corsHeaders);
    }

    const translatedTags = await translatePromptToEnglish(env, type, species, prompt, stampText);
    const fallbackSpecies = species ? (SPECIES_EN_MAP[species] || species) : '';

    let finalPrompt = prompt;
    let negativePrompt = 'shadow, ground, floor, platform, pedestal, earth, grass, dirt, gradient background, drop shadow, vignette, framing, multiple characters, 3d render, realistic photo';
    if (type === 'monster') {
      const subjectAndDetails = translatedTags || [fallbackSpecies, prompt].filter(Boolean).join(', ');
      finalPrompt = `masterpiece, best quality, highly detailed, japanese anime style, 16-bit retro pixel art, dot art, cute 2d game character sprite of ${subjectAndDetails}, crisp pixel art edges, vibrant colors, solid pure white background, isolated on white, single character, centered, absolutely NO ground shadow, NO shadow underneath, NO floor, NO ground, completely flat lighting, cutout character`;
    } else if (type === 'bg') {
      const bgDetails = translatedTags || prompt;
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${bgDetails}, vibrant colors, detailed digital painting, no text`;
      negativePrompt = 'characters, people, text, watermark';
    } else if (type === 'stamp') {
      const stampDetails = translatedTags || [fallbackSpecies, prompt].filter(Boolean).join(', ');
      finalPrompt = `masterpiece, best quality, cute chibi sticker illustration of ${stampDetails}${stampText ? `, text "${stampText}"` : ''}, solid pure white background, thick white outline, absolutely NO ground shadow, NO shadow underneath`;
    }

    if (!env.AI) {
      return jsonRes({ error: 'AIバインディング(env.AI)が未設定です' }, 500, corsHeaders);
    }

    const aiRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: finalPrompt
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

const SPECIES_EN_MAP = {
  'スライム': 'cute blue gel slime blob creature, round squishy body',
  'プチバット': 'small cute purple bat creature with wings',
  'マンドラゴラ': 'cute plant mandrake root creature with leaves on head',
  'フォレストウルフ': 'forest wolf creature',
  'ゴブリン': 'small green goblin',
  'コボルト': 'dog-headed kobold warrior',
  'ウィスプ': 'glowing floating magical spirit wisp',
  'シャドウラット': 'dark shadow rat creature',
  'アクアスライム': 'water aqua slime blob creature',
  'フロストスライム': 'icy frost slime blob creature'
};

async function translatePromptToEnglish(env, type, species, rawPrompt, stampText) {
  if (!env || !env.GEMINI_API_KEY) return '';
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) return '';

  const systemInstruction = type === 'bg'
    ? 'You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D fantasy background scenery art. Output ONLY a comma-separated list of concrete English visual tags for landscape, scenery, and environment (max 60 words, no characters, no text).'
    : type === 'stamp'
    ? 'You are an expert Japanese-to-English visual prompt translator for chibi sticker illustrations. Based on the given monster species and pose/expression, output ONLY a comma-separated list of concrete English visual tags describing that specific creature in a cute expressive sticker pose (max 60 words, no sentences).'
    : 'You are an expert Japanese-to-English visual prompt translator for Japanese anime style 16-bit retro pixel art game character sprites. You MUST preserve the exact base creature type of the given Monster Species (for example: Slime must be a round gel slime blob, Wolf must be a wolf, Goblin must be a goblin—never turn it into a generic lizard unless the species is a lizard/dragon) and apply the user customization prompt to its outfit, color, accessories, or pose. Output ONLY a comma-separated list of concrete English visual tags (max 60 words, no sentences).';

  const userLines = [];
  if (species && type !== 'bg') userLines.push(`Monster Species: ${species}`);
  if (rawPrompt) userLines.push(`User Customization Prompt: ${rawPrompt}`);
  if (stampText && type === 'stamp') userLines.push(`Caption context: ${stampText}`);
  const userPrompt = userLines.join('\n');
  if (!userPrompt) return '';

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  for (const model of models) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemInstruction}\n\n${userPrompt}` }] }]
        })
      });
      if (!geminiRes.ok) continue;
      const gemData = await geminiRes.json();
      const translated = gemData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (translated) {
        return translated.trim().replace(/^["']|["']$/g, '').replace(/\r?\n/g, ', ');
      }
    } catch (_) {}
  }
  return '';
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
