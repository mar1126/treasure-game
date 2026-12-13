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
    const sourceImg = String(body.source_img || body.sourceImg || '').trim();

    if (!prompt && type !== 'stamp') {
      return jsonRes({ error: 'プロンプトが空です' }, 400, corsHeaders);
    }

    const translatedTags = await translatePromptToEnglish(env, type, species, prompt, stampText, sourceImg);
    const fallbackSpecies = species ? (SPECIES_EN_MAP[species] || species) : '';

    let finalPrompt = prompt;
    let negativePrompt = 'low quality, worst quality, shadow, ground, 3d render, realistic photo, multiple characters';
    if (type === 'monster') {
      const subjectAndDetails = translatedTags || [fallbackSpecies, prompt].filter(Boolean).join(', ');
      finalPrompt = `masterpiece, best quality, 2d game monster illustration, cute anime style, ${subjectAndDetails}, single character, full body, centered, solid white background`;
    } else if (type === 'bg') {
      const bgDetails = translatedTags || prompt;
      finalPrompt = `masterpiece, best quality, 2d fantasy game background art, ${bgDetails}, beautiful scenery`;
      negativePrompt = 'characters, people, text, watermark';
    } else if (type === 'stamp') {
      const stampDetails = translatedTags || [fallbackSpecies, prompt].filter(Boolean).join(', ');
      finalPrompt = `masterpiece, best quality, cute chibi sticker, ${stampDetails}${stampText ? `, text "${stampText}"` : ''}, solid white background, thick white border`;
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
  'コボルト': 'dog-headed kobold creature',
  'ウィスプ': 'glowing floating magical spirit wisp',
  'ケイブラット': 'cave rat monster creature',
  'キラービー': 'giant fantasy hornet bee monster with stinger',
  'ブラックパンサー': 'sleek black panther fantasy monster',
  'ボッグリーチ': 'swamp leech monster creature',
  'スワンプトータス': 'giant swamp tortoise monster with mossy shell',
  'ミストジェリー': 'glowing misty jellyfish fantasy creature',
  'ゲイザー': 'floating one-eyed gazer monster',
  'バジリスク': 'dark basilisk drake monster',
  'ファントムホース': 'spectral phantom horse monster',
  'マグマスライム': 'glowing molten lava slime blob creature',
  'アクアスライム': 'water aqua slime blob creature',
  'フロストスライム': 'icy frost slime blob creature',
  'クラウドスライム': 'fluffy sky cloud slime blob creature'
};

async function translatePromptToEnglish(env, type, species, rawPrompt, stampText, sourceImg) {
  if (!env || !env.GEMINI_API_KEY) return '';
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) return '';

  const systemInstruction = type === 'bg'
    ? 'You are an expert Japanese-to-English visual prompt translator for JRPG 2D fantasy background scenery. Output ONLY a concise comma-separated list of English visual tags (max 40 words).'
    : type === 'stamp'
    ? 'You are an expert Japanese-to-English visual prompt translator for cute chibi sticker illustrations. Output ONLY a concise comma-separated list of English visual tags (max 40 words).'
    : 'You are an expert Japanese-to-English visual prompt translator for Japanese anime style 2D fantasy game monster art. The user is creating a variation skin of an existing official monster design. Reference the provided reference image (official default design) for character identity, colors, and key features, while incorporating the user customization prompt. Output ONLY a concise comma-separated list of English visual tags (max 40 words).';

  const userLines = [];
  if (species && type !== 'bg') userLines.push(`Monster Species: ${species}`);
  if (rawPrompt) userLines.push(`User Customization Prompt: ${rawPrompt}`);
  if (stampText && type === 'stamp') userLines.push(`Caption context: ${stampText}`);
  const userPrompt = userLines.join('\n');

  const parts = [];
  if (sourceImg && sourceImg.startsWith('data:image')) {
    const matches = sourceImg.match(/^data:([^;]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      parts.push({
        inlineData: {
          mimeType: matches[1],
          data: matches[2]
        }
      });
    }
  }
  parts.push({ text: `${systemInstruction}\n\n${userPrompt}` });

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  for (const model of models) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }]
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
