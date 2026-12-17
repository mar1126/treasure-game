async function ensureSaveTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS saves (
      user_id TEXT PRIMARY KEY,
      user_name TEXT,
      max_stage INTEGER,
      max_floor INTEGER,
      save_json TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run();

  try { await db.prepare('ALTER TABLE saves ADD COLUMN max_stage INTEGER DEFAULT 1').run(); } catch (e) {}
  try { await db.prepare('ALTER TABLE saves ADD COLUMN max_floor INTEGER DEFAULT 1').run(); } catch (e) {}
  try { await db.prepare('ALTER TABLE saves ADD COLUMN user_name TEXT').run(); } catch (e) {}
  try { await db.prepare('ALTER TABLE saves ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP').run(); } catch (e) {}

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS save_chunks (
      user_id TEXT,
      chunk_index INTEGER,
      chunk_data TEXT,
      PRIMARY KEY (user_id, chunk_index)
    )
  `).run();
}

async function loadExistingFullSaveJson(db, userId) {
  const row = await db.prepare(
    'SELECT save_json FROM saves WHERE user_id = ?'
  ).bind(userId).first();
  if (!row || !row.save_json) return null;

  let rawStr = row.save_json;
  if (rawStr.startsWith('__CHUNKED__:')) {
    const { results } = await db.prepare(
      'SELECT chunk_index, chunk_data FROM save_chunks WHERE user_id = ? ORDER BY chunk_index ASC'
    ).bind(userId).all();
    rawStr = (results || []).map(r => r.chunk_data || '').join('');
  }
  try {
    return JSON.parse(rawStr);
  } catch (e) {
    return null;
  }
}

export async function onRequestGet({ request, env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    if (!db) {
      return new Response(JSON.stringify({ error: 'DB not bound' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }
    await ensureSaveTable(db);

    const url = new URL(request.url);
    const userId = url.searchParams.get('user_id');
    if (!userId) {
      return new Response(JSON.stringify({ error: 'user_id is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const row = await db.prepare(
      'SELECT user_id, user_name, save_json, updated_at FROM saves WHERE user_id = ?'
    ).bind(userId).first();

    if (!row) {
      return new Response(JSON.stringify({}), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (row.save_json && row.save_json.startsWith('__CHUNKED__:')) {
      const { results } = await db.prepare(
        'SELECT chunk_index, chunk_data FROM save_chunks WHERE user_id = ? ORDER BY chunk_index ASC'
      ).bind(userId).all();
      const fullJson = (results || []).map(r => r.chunk_data || '').join('');
      row.save_json = fullJson;
    }

    return new Response(JSON.stringify(row), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const db = env.DB || env.TREASURE_DB || env.DATABASE || Object.values(env).find(v => v && typeof v.prepare === 'function');
    if (!db) {
      return new Response(JSON.stringify({ error: 'DB not bound' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }
    await ensureSaveTable(db);

    const body = await request.json();
    const { user_id, user_name, max_stage, max_floor, save_json, is_delta } = body;
    if (!user_id || !save_json) {
      return new Response(JSON.stringify({ error: 'Invalid payload' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let incomingObj = typeof save_json === 'string' ? JSON.parse(save_json) : save_json;
    const existingObj = await loadExistingFullSaveJson(db, user_id);

    // ★古いパケットによるロールバック上書き防止（既存の savedAt より古いデータは拒否）
    if (existingObj && existingObj.savedAt && incomingObj && incomingObj.savedAt) {
      if (Number(incomingObj.savedAt) < Number(existingObj.savedAt)) {
        return new Response(JSON.stringify({ ok: true, skipped_older: true }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    // ★軽量差分保存（_omitAssets）時は、DB側の既存画像アセットを保持してマージする
    if ((is_delta || incomingObj._omitAssets) && existingObj) {
      incomingObj.speciesSkins = existingObj.speciesSkins || {};
      incomingObj.aiBackgrounds = existingObj.aiBackgrounds || [];
      incomingObj.aiStamps = existingObj.aiStamps || [];
      delete incomingObj._omitAssets;
    } else if (incomingObj._omitAssets) {
      delete incomingObj._omitAssets;
    }

    const resolvedName = (user_name && user_name !== 'ハンター' && user_name !== '冒険者') ? user_name : user_id;
    const jsonStr = JSON.stringify(incomingObj);
    const CHUNK_SIZE = 250000;

    if (jsonStr.length <= CHUNK_SIZE) {
      await db.prepare('DELETE FROM save_chunks WHERE user_id = ?').bind(user_id).run();
      await db.prepare(
        `INSERT INTO saves (user_id, user_name, max_stage, max_floor, save_json, updated_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET
           user_name = excluded.user_name,
           max_stage = excluded.max_stage,
           max_floor = excluded.max_floor,
           save_json = excluded.save_json,
           updated_at = CURRENT_TIMESTAMP`
      ).bind(user_id, resolvedName, Number(max_stage) || 1, Number(max_floor) || 1, jsonStr).run();
    } else {
      const totalChunks = Math.ceil(jsonStr.length / CHUNK_SIZE);
      await db.prepare('DELETE FROM save_chunks WHERE user_id = ?').bind(user_id).run();

      const stmts = [];
      for (let i = 0; i < totalChunks; i++) {
        const part = jsonStr.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        stmts.push(
          db.prepare('INSERT INTO save_chunks (user_id, chunk_index, chunk_data) VALUES (?, ?, ?)')
            .bind(user_id, i, part)
        );
      }
      stmts.push(
        db.prepare(
          `INSERT INTO saves (user_id, user_name, max_stage, max_floor, save_json, updated_at)
           VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(user_id) DO UPDATE SET
             user_name = excluded.user_name,
             max_stage = excluded.max_stage,
             max_floor = excluded.max_floor,
             save_json = excluded.save_json,
             updated_at = CURRENT_TIMESTAMP`
        ).bind(user_id, resolvedName, Number(max_stage) || 1, Number(max_floor) || 1, `__CHUNKED__:${totalChunks}`)
      );

      await db.batch(stmts);
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
