const HUMANOID_SPECIES = [
  "ゴブリン", "ゴブリン弓兵", "オーク", "コボルト", "リザードマン",
  "スケルトン", "ゾンビ", "マミー", "バンパイア", "ヴァンパイア",
  "ゴーレム", "ガーゴイル", "ミノタウロス", "ケンタウロス", "ハーピー",
  "サキュバス", "インプ", "デーモン", "魔王", "ダークエルフ",
  "エルフ", "ドワーフ", "フェアリー", "ピクシー", "ヴァルキリー",
  "騎士", "パラディン", "魔女", "ネクロマンサー", "ニンジャ", "サムライ"
];

async function fetchJapaneseWebContext(queryText) {
  try {
    const q = String(queryText || "").replace(/[!！@][^\s]+\s*/g, "").trim().slice(0, 40);
    if (!q) return "";
    const url = `https://ja.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=2`;
    const res = await fetch(url, { headers: { "User-Agent": "FantasyFrontierGame/1.0" } });
    if (!res.ok) return "";
    const data = await res.json();
    const hits = (data && data.query && Array.isArray(data.query.search)) ? data.query.search : [];
    const snippets = hits
      .map(h => String(h.snippet || "").replace(/<[^>]+>/g, ""))
      .filter(Boolean)
      .join(" / ");
    return snippets.slice(0, 220);
  } catch (e) {
    return "";
  }
}

async function fetchWikipediaImageUrl(queryText) {
  try {
    const q = String(queryText || "").replace(/[!！@][^\s]+\s*/g, "").trim().slice(0, 40);
    if (!q) return null;
    const searchUrl = `https://ja.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=1`;
    const sRes = await fetch(searchUrl, { headers: { "User-Agent": "FantasyFrontierGame/1.0" } });
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const page = sData?.query?.search?.[0];
    if (!page || !page.title) return null;

    const imgUrl = `https://ja.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(page.title)}&prop=pageimages&pithumbsize=500&format=json`;
    const iRes = await fetch(imgUrl, { headers: { "User-Agent": "FantasyFrontierGame/1.0" } });
    if (!iRes.ok) return null;
    const iData = await iRes.json();
    const pages = iData?.query?.pages || {};
    const pageId = Object.keys(pages)[0];
    if (pageId && pages[pageId]?.thumbnail?.source) {
      const thumbSrc = pages[pageId].thumbnail.source;
      const imgFetch = await fetch(thumbSrc);
      if (imgFetch.ok) {
        const buf = await imgFetch.arrayBuffer();
        return Array.from(new Uint8Array(buf));
      }
    }
  } catch (e) {}
  return null;
}


async function understandJapanesePromptWithAI(ai, type, species, rawPrompt, webContext) {
  const isHumanize = /擬人化|美少女|美女|イケメン|女の子|男の子|人型|メイド|巫女/.test(rawPrompt);
  const isHumanoidSpecies = HUMANOID_SPECIES.some(h => String(species || "").includes(h));
  const isBg = (type === 'bg');

  const MONSTER_VISUAL_DICTS = {
    "ホブゴブリン": "muscular humanoid goblin warrior, green or brown skin, pointy ears, rugged leather armor, heroic JRPG fantasy art style",
    "ゴブリン": "small clever goblin rogue, pointy ears, crude dagger, JRPG fantasy art style",
    "オーク": "large muscular orc warrior, tusks, green skin, heavy iron armor, JRPG fantasy art style",
    "リザードマン": "humanoid lizard warrior, reptilian humanoid, scales, spear, JRPG fantasy art style",
    "スケルトン": "animated skeleton warrior, glowing eyes, rusty armor, fantasy RPG art style",
    "スライム": "cute bouncy gelatinous slime creature, translucent, glossy, friendly JRPG fantasy mascot style"
  };

  try {
    const presetVisual = isBg ? "" : (MONSTER_VISUAL_DICTS[species] || "");
    const sys = isBg
      ? "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D fantasy background scenery art. " +
        "CRITICAL: You must translate the user's Japanese scenery/background instructions into concrete English visual tags. " +
        "Output ONLY a comma-separated list of concrete English visual tags for landscape, scenery, and environment (max 75 words, no characters, no monsters, no text)."
      : "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D anime illustration. " +
        "CRITICAL: You must faithfully and prominently translate and incorporate the user's specific Japanese instructions into concrete English visual tags. Do not ignore user details. " +
        "Output ONLY a comma-separated list of concrete English visual tags (max 75 words, no sentences). " +
        "Mandatory Rules: " +
        "1. Style: JRPG 2D anime illustration, clean bold outlines, vibrant colors. " +
        "2. User Prompt Priority: The user's specific instructions ('Japanese User Prompt') must take highest priority and be fully detailed in the tags. " +
        (presetVisual ? `3. Species Base for '${species}': ${presetVisual}\n` : "");

    const userMsg = isBg
      ? `Task Type: ${type}\n` +
        `Japanese User Prompt (Scenery/Background): ${rawPrompt}\n` +
        (webContext ? `Reference Info: ${webContext}` : "")
      : `Task Type: ${type}\n` +
        `Monster Species: ${species}\n` +
        `Japanese User Prompt (MUST INCORPORATE): ${rawPrompt}\n` +
        (webContext ? `Reference Info: ${webContext}` : "");

    const res = await ai.run("@cf/qwen/qwen2.5-7b-instruct", {
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userMsg }
      ],
      max_tokens: 160,
      temperature: 0.2
    });

    const out = (res && typeof res.response === "string") ? res.response.trim() : "";
    if (out && out.length > 3) {
      return `${rawPrompt}, ${out.replace(/^["']|["']$/g, "")}`;
    }
  } catch (e) {}

  const dictFallback = isBg ? `scenic landscape, fantasy background art` : (MONSTER_VISUAL_DICTS[species] || `${species}, JRPG fantasy art style`);
  return `${rawPrompt}, ${dictFallback}`;
}




async function extractDetailedFaceAndOutfit(ai, imgBytes) {
  try {
    const visionRes = await ai.run("@cf/llava-hf/llava-1.5-7b-hf", {
      image: imgBytes,
      prompt: "List exact character identity details in 45 words: eye color and shape, facial features, hair color, bangs/hairstyle, hair accessories/ears/horns, and exact outfit colors and design.",
      max_tokens: 95
    });
    return (visionRes && visionRes.description) ? String(visionRes.description).trim() : "";
  } catch (e) {
    return "";
  }
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({
        error: "環境変数 GEMINI_API_KEY が未設定です"
      }), { status: 500, headers: { "Content-Type": "application/json" } });
    }

    const body = await request.json();
    const type = String(body.type || "monster");
    const species = String(body.species || "スライム");
    const rawPrompt = String(body.prompt || "").slice(0, 500);
    const stampText = String(body.stamp_text || "").slice(0, 20);

    const apiKey = env.GEMINI_API_KEY.trim();

    // ステップ1: Gemini 1.5 Flash によるプロンプト最適化
    let optimizedPrompt = rawPrompt;
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const sysInstruction = type === 'bg'
        ? "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D fantasy background scenery art. Output ONLY a comma-separated list of concrete English visual tags for landscape, scenery, and environment (max 60 words, no characters, no text)."
        : type === 'stamp'
        ? "You are an expert Japanese-to-English visual prompt translator for chibi sticker illustrations. Output ONLY a comma-separated list of concrete English visual tags for a cute expressive sticker (max 60 words)."
        : "You are an expert Japanese-to-English visual prompt translator for high quality JRPG 2D anime character illustration. Output ONLY a comma-separated list of concrete English visual tags (max 60 words, no sentences).";

      const userPrompt = `Japanese User Prompt: ${rawPrompt}${stampText ? ` (Caption text: ${stampText})` : ''} (Species: ${species})`;

      const geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${sysInstruction}\n\n${userPrompt}` }] }]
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

    // ステップ2: Imagen 3 による画像生成
    let finalPrompt = '';
    if (type === 'bg') {
      finalPrompt = `masterpiece, best quality, beautiful 2d fantasy game background art, ${optimizedPrompt || rawPrompt}, vibrant colors, detailed digital painting, no text`;
    } else if (type === 'stamp') {
      finalPrompt = `masterpiece, best quality, cute chibi sticker illustration, expressive pose, ${optimizedPrompt || rawPrompt}${stampText ? `, text "${stampText}"` : ''}, thick white outline, solid pure white background`;
    } else {
      finalPrompt = `masterpiece, best quality, cute vibrant 2d game character illustration, ${optimizedPrompt || rawPrompt}, solid pure white background`;
    }

    const imagenUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
    const imagenRes = await fetch(imagenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [
          { prompt: finalPrompt }
        ],
        parameters: {
          sampleCount: 1,
          aspectRatio: "1:1",
          outputMimeType: "image/jpeg"
        }
      })
    });

    if (!imagenRes.ok) {
      const errText = await imagenRes.text();
      throw new Error(`Imagen 3 APIエラー: ${errText.slice(0, 150)}`);
    }

    const imagenData = await imagenRes.json();
    const base64Bytes = imagenData?.predictions?.[0]?.bytesBase64Encoded;
    if (!base64Bytes) {
      throw new Error('Imagen 3 からの画像データ取得に失敗しました');
    }

    return new Response(JSON.stringify({
      ok: true,
      image: `data:image/jpeg;base64,${base64Bytes}`,
      type,
      species,
      stamp_text: stampText
    }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({
      error: "詳細エラー: " + String(e && e.message ? e.message : e)
    }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
}

