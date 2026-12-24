async function ensureAssetsTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS default_assets (
      asset_key TEXT PRIMARY KEY,
      image_data TEXT,
      updated_at INTEGER
    )
  `).run();
}

export async function onRequestGet({ env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    if (!db) {
      return new Response(JSON.stringify({ error: "No D1 DB" }), {
        status: 500,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    await ensureAssetsTable(db);
    const { results } = await db.prepare("SELECT asset_key, image_data FROM default_assets").all();
    const map = {};
    (results || []).forEach(r => {
      if (r.asset_key && r.image_data) map[r.asset_key] = r.image_data;
    });

    return new Response(JSON.stringify(map), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }
}

const ADMIN_USER_IDS = ['H-ORM8PM4M'];

export async function onRequestPost({ request, env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    if (!db) {
      return new Response(JSON.stringify({ ok: false, error: "No D1 DB" }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }

    const body = await request.json();
    const reqUserId = String(body.user_id || "");
    if (!ADMIN_USER_IDS.includes(reqUserId)) {
      return new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" }
      });
    }

    const key = String(body.asset_key || "").slice(0, 60);
    const imageData = String(body.image_data || "");
    const isMeta = key.startsWith("meta:");

    if (!key || !imageData || (!isMeta && !imageData.startsWith("data:image/"))) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid payload" }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    await ensureAssetsTable(db);

    // ステージ背景および公式アセット更新時、旧画像の履歴は保存せず完全に上書き・旧データを削除
    await db.prepare(
      "INSERT OR REPLACE INTO default_assets (asset_key, image_data, updated_at) VALUES (?, ?, ?)"
    ).bind(key, imageData, Date.now()).run();

    return new Response(JSON.stringify({ ok: true, asset_key: key }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
