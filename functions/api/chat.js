async function ensureChatSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      user_name TEXT,
      user_icon TEXT,
      message TEXT,
      stamp_img TEXT,
      reactions TEXT,
      channel TEXT DEFAULT 'all',
      created_at INTEGER
    )
  `).run();

  const cols = ["user_icon TEXT", "reactions TEXT", "channel TEXT DEFAULT 'all'"];
  for (const colDef of cols) {
    try {
      await db.prepare(`ALTER TABLE chat_messages ADD COLUMN ${colDef}`).run();
    } catch (e) {}
  }
}

export async function onRequestGet({ request, env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    if (!db) return new Response(JSON.stringify({ error: "No D1 DB" }), { status: 500 });

    const url = new URL(request.url);
    const ch = url.searchParams.get("channel") || "all";
    const channel = ch === "question" ? "question" : "all";

    await ensureChatSchema(db);
    const { results } = await db.prepare(
      "SELECT * FROM chat_messages WHERE COALESCE(channel, 'all') = ? ORDER BY id DESC LIMIT 40"
    ).bind(channel).all();
    return new Response(JSON.stringify((results || []).reverse()), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    const body = await request.json();
    await ensureChatSchema(db);

    if (body.action === "react") {
      const msgId = Number(body.message_id);
      const stampImg = String(body.stamp_img || "");
      const userId = String(body.user_id || "");
      if (!msgId || !stampImg) return new Response(JSON.stringify({ ok: false }), { status: 400 });

      const row = await db.prepare("SELECT reactions FROM chat_messages WHERE id = ?").bind(msgId).first();
      if (!row) return new Response(JSON.stringify({ ok: false }), { status: 404 });

      let list = [];
      try { list = JSON.parse(row.reactions || "[]"); } catch (e) { list = []; }
      if (!Array.isArray(list)) list = [];

      list.push({ user_id: userId, img: stampImg, at: Date.now() });
      if (list.length > 30) list = list.slice(list.length - 30);

      await db.prepare("UPDATE chat_messages SET reactions = ? WHERE id = ?")
        .bind(JSON.stringify(list), msgId).run();

      return new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    if (body.action === "delete" || body.action === "clear") {
      const reqUserId = String(body.user_id || "").trim();
      const adminListRaw = String(env.ADMIN_USER_IDS || env.ADMIN_USER_ID || "").trim();
      if (adminListRaw) {
        const adminIds = adminListRaw.split(",").map(s => s.trim()).filter(Boolean);
        if (!reqUserId || !adminIds.includes(reqUserId)) {
          return new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
            status: 403,
            headers: { "Content-Type": "application/json" }
          });
        }
      } else if (!reqUserId) {
        return new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" }
        });
      }

      if (body.action === "delete") {
        const msgId = Number(body.message_id);
        if (!msgId) {
          return new Response(JSON.stringify({ ok: false, error: "Invalid message_id" }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }
        await db.prepare("DELETE FROM chat_messages WHERE id = ?").bind(msgId).run();
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json" }
        });
      }

      const targetChannel = body.channel === "question" ? "question" : "all";
      await db.prepare("DELETE FROM chat_messages WHERE COALESCE(channel, 'all') = ?")
        .bind(targetChannel).run();
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    const userId = String(body.user_id || "").slice(0, 40);
    const userName = String(body.user_name || "ハンター").slice(0, 20);
    const userIcon = String(body.user_icon || "");
    const message = String(body.message || "").slice(0, 140);
    const stampImg = String(body.stamp_img || "");
    const channel = body.channel === "question" ? "question" : "all";

    if (!message && !stampImg) {
      return new Response(JSON.stringify({ ok: false }), { status: 400 });
    }

    await db.prepare(
      "INSERT INTO chat_messages (user_id, user_name, user_icon, message, stamp_img, reactions, channel, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(userId, userName, userIcon, message, stampImg, "[]", channel, Date.now()).run();

    // 古いチャットログの蓄積を防ぐため、チャンネルごとに最新50件を残して物理削除
    await db.prepare(
      "DELETE FROM chat_messages WHERE COALESCE(channel, 'all') = ? AND id NOT IN (SELECT id FROM chat_messages WHERE COALESCE(channel, 'all') = ? ORDER BY id DESC LIMIT 50)"
    ).bind(channel, channel).run();

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
