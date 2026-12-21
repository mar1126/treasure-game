function makeAssetFingerprint(imgStr) {
  if (!imgStr || typeof imgStr !== 'string') return '';
  if (imgStr.length <= 120) return imgStr;
  return `fp:${imgStr.length}:${imgStr.slice(0, 48)}:${imgStr.slice(-48)}`;
}

function buildExistingAssetLookup(existingObj) {
  const map = new Map();
  if (!existingObj || typeof existingObj !== 'object') return map;

  if (existingObj.speciesSkins && typeof existingObj.speciesSkins === 'object') {
    Object.values(existingObj.speciesSkins).forEach(entry => {
      if (entry && Array.isArray(entry.list)) {
        entry.list.forEach(item => {
          const img = typeof item === 'string' ? item : item?.img;
          if (img && !img.startsWith('__REF__:')) {
            map.set(makeAssetFingerprint(img), img);
          }
        });
      }
    });
  }
  if (Array.isArray(existingObj.aiBackgrounds)) {
    existingObj.aiBackgrounds.forEach(bg => {
      const img = typeof bg === 'string' ? bg : bg?.img;
      if (img && !img.startsWith('__REF__:')) {
        map.set(makeAssetFingerprint(img), img);
      }
    });
  }
  if (Array.isArray(existingObj.aiStamps)) {
    existingObj.aiStamps.forEach(st => {
      const img = typeof st === 'string' ? st : st?.img;
      if (img && !img.startsWith('__REF__:')) {
        map.set(makeAssetFingerprint(img), img);
      }
    });
  }
  return map;
}

function resolveAssetRefs(incomingObj, assetMap) {
  let missingRef = false;
  const resolveImg = (val) => {
    if (typeof val === 'string' && val.startsWith('__REF__:')) {
      const fp = val.slice('__REF__:'.length);
      const found = assetMap.get(fp);
      if (!found) {
        missingRef = true;
        return null;
      }
      return found;
    }
    return val;
  };

  if (incomingObj.speciesSkins && typeof incomingObj.speciesSkins === 'object') {
    Object.keys(incomingObj.speciesSkins).forEach(spName => {
      const entry = incomingObj.speciesSkins[spName];
      if (!entry || !Array.isArray(entry.list)) return;
      entry.list = entry.list.map(item => {
        if (typeof item === 'string') {
          return resolveImg(item);
        }
        if (item && typeof item === 'object') {
          return { ...item, img: resolveImg(item.img) };
        }
        return item;
      }).filter(item => {
        if (!item) return false;
        if (typeof item === 'object' && !item.img) return false;
        return true;
      });
    });
  }

  if (Array.isArray(incomingObj.aiBackgrounds)) {
    incomingObj.aiBackgrounds = incomingObj.aiBackgrounds.map(bg => {
      if (typeof bg === 'string') return resolveImg(bg);
      if (bg && typeof bg === 'object') return { ...bg, img: resolveImg(bg.img) };
      return bg;
    }).filter(bg => bg && (typeof bg === 'string' || bg.img));
  }

  if (Array.isArray(incomingObj.aiStamps)) {
    incomingObj.aiStamps = incomingObj.aiStamps.map(st => {
      if (typeof st === 'string') return resolveImg(st);
      if (st && typeof st === 'object') return { ...st, img: resolveImg(st.img) };
      return st;
    }).filter(st => st && (typeof st === 'string' || st.img));
  }

  delete incomingObj._assetRefMode;
  return missingRef;
}

let _saveTableReady = false;

async function ensureSaveTable(db) {
  if (_saveTableReady) return;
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

  _saveTableReady = true;
}

async function loadChunkedJson(db, userId) {
  const { results } = await db.prepare(
    'SELECT chunk_index, chunk_data FROM save_chunks WHERE user_id = ? ORDER BY chunk_index ASC'
  ).bind(userId).all();
  if (!results || results.length === 0) return null;
  const fullStr = results.map(r => r.chunk_data || '').join('');
  if (!fullStr) return null;
  try {
    return JSON.parse(fullStr);
  } catch (e) {
    return null;
  }
}

async function saveAssetsToChunks(db, userId, assetsObj) {
  const CHUNK_SIZE = 200000;
  const assetsStr = JSON.stringify({
    speciesSkins: (assetsObj && assetsObj.speciesSkins) ? assetsObj.speciesSkins : {},
    aiBackgrounds: (assetsObj && Array.isArray(assetsObj.aiBackgrounds)) ? assetsObj.aiBackgrounds : [],
    aiStamps: (assetsObj && Array.isArray(assetsObj.aiStamps)) ? assetsObj.aiStamps : []
  });
  await db.prepare('DELETE FROM save_chunks WHERE user_id = ?').bind(userId).run();
  const totalChunks = Math.ceil(assetsStr.length / CHUNK_SIZE);
  const stmts = [];
  for (let i = 0; i < totalChunks; i++) {
    const part = assetsStr.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    stmts.push(
      db.prepare('INSERT INTO save_chunks (user_id, chunk_index, chunk_data) VALUES (?, ?, ?)')
        .bind(userId, i, part)
    );
  }
  for (let i = 0; i < stmts.length; i += 5) {
    await db.batch(stmts.slice(i, i + 5));
  }
  return totalChunks;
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
    } else if (row.save_json) {
      try {
        const parsed = JSON.parse(row.save_json);
        if (parsed && parsed._assetsChunked) {
          const assetsObj = await loadChunkedJson(db, userId);
          parsed.speciesSkins = (assetsObj && assetsObj.speciesSkins) ? assetsObj.speciesSkins : {};
          parsed.aiBackgrounds = (assetsObj && Array.isArray(assetsObj.aiBackgrounds)) ? assetsObj.aiBackgrounds : [];
          parsed.aiStamps = (assetsObj && Array.isArray(assetsObj.aiStamps)) ? assetsObj.aiStamps : [];
          delete parsed._assetsChunked;
          row.save_json = JSON.stringify(parsed);
        }
      } catch (e) {}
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
    const resolvedName = (user_name && user_name !== 'ハンター' && user_name !== '冒険者') ? user_name : user_id;

    const existingRow = await db.prepare(
      'SELECT save_json FROM saves WHERE user_id = ?'
    ).bind(user_id).first();

    let existingSavedAt = 0;
    let existingInlineObj = null;
    if (existingRow && existingRow.save_json && !existingRow.save_json.startsWith('__CHUNKED__:')) {
      try {
        const parsed = JSON.parse(existingRow.save_json);
        existingSavedAt = Number(parsed && parsed.savedAt) || 0;
        if (parsed && !parsed._assetsChunked) {
          existingInlineObj = parsed;
        }
      } catch (e) {}
    }

    // 古いパケットによるロールバック上書き防止
    if (existingSavedAt && incomingObj && incomingObj.savedAt) {
      if (Number(incomingObj.savedAt) < existingSavedAt) {
        return new Response(JSON.stringify({ ok: true, skipped_older: true }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    // ★高速パス: アセット未変更（_omitAssets / is_delta）時はsave_chunksに一切触れず進行データのみ更新
    if (is_delta || incomingObj._omitAssets) {
      if (existingInlineObj) {
        const hasInlineAssets = Boolean(
          (existingInlineObj.speciesSkins && Object.keys(existingInlineObj.speciesSkins).length > 0) ||
          (Array.isArray(existingInlineObj.aiBackgrounds) && existingInlineObj.aiBackgrounds.length > 0) ||
          (Array.isArray(existingInlineObj.aiStamps) && existingInlineObj.aiStamps.length > 0)
        );
        if (hasInlineAssets) {
          await saveAssetsToChunks(db, user_id, existingInlineObj);
        }
      }

      delete incomingObj.speciesSkins;
      delete incomingObj.aiBackgrounds;
      delete incomingObj.aiStamps;
      delete incomingObj._omitAssets;
      delete incomingObj._assetRefMode;
      incomingObj._assetsChunked = true;

      const metaJsonStr = JSON.stringify(incomingObj);
      await db.prepare(
        `INSERT INTO saves (user_id, user_name, max_stage, max_floor, save_json, updated_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET
           user_name = excluded.user_name,
           max_stage = excluded.max_stage,
           max_floor = excluded.max_floor,
           save_json = excluded.save_json,
           updated_at = CURRENT_TIMESTAMP`
      ).bind(user_id, resolvedName, Number(max_stage) || 1, Number(max_floor) || 1, metaJsonStr).run();

      return new Response(JSON.stringify({ ok: true, fast_path: true }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // ★画像フィンガープリント参照モード（スキン追加・分解・並び替え等）
    if (incomingObj._assetRefMode) {
      const existingAssetsObj = existingInlineObj || await loadChunkedJson(db, user_id) || {};
      if (existingAssetsObj && existingAssetsObj.savedAt && incomingObj && incomingObj.savedAt) {
        if (Number(incomingObj.savedAt) < Number(existingAssetsObj.savedAt)) {
          return new Response(JSON.stringify({ ok: true, skipped_older: true }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }
      const assetMap = buildExistingAssetLookup(existingAssetsObj);
      const missingRef = resolveAssetRefs(incomingObj, assetMap);
      if (missingRef) {
        return new Response(JSON.stringify({ ok: false, need_full_assets: true }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }
    } else if (existingRow && existingRow.save_json && existingRow.save_json.startsWith('__CHUNKED__:')) {
      const existingObj = await loadChunkedJson(db, user_id);
      if (existingObj && existingObj.savedAt && incomingObj && incomingObj.savedAt) {
        if (Number(incomingObj.savedAt) < Number(existingObj.savedAt)) {
          return new Response(JSON.stringify({ ok: true, skipped_older: true }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }
    }

    // 分解済みリストにある画像を裏のデータ（全スキン・背景・スタンプ・参照データ）から完全に消去
    if (incomingObj.dismantledAssets && typeof incomingObj.dismantledAssets === 'object') {
      const dMap = incomingObj.dismantledAssets;
      const isDead = (img) => {
        if (!img) return true;
        const fp = makeAssetFingerprint(img);
        return Boolean(dMap[fp] || dMap[img]);
      };
      if (incomingObj.speciesSkins) {
        Object.keys(incomingObj.speciesSkins).forEach(sp => {
          const entry = incomingObj.speciesSkins[sp];
          if (entry && Array.isArray(entry.list)) {
            entry.list = entry.list.filter(item => {
              const url = typeof item === 'string' ? item : item?.img;
              return !isDead(url);
            });
            if (entry.activeIdx >= entry.list.length) {
              entry.activeIdx = entry.list.length > 0 ? 0 : -1;
            }
          }
        });
      }
      if (Array.isArray(incomingObj.aiBackgrounds)) {
        incomingObj.aiBackgrounds = incomingObj.aiBackgrounds.filter(bg => {
          const url = typeof bg === 'string' ? bg : bg?.img;
          return !isDead(url);
        });
      }
      if (Array.isArray(incomingObj.aiStamps)) {
        incomingObj.aiStamps = incomingObj.aiStamps.filter(st => {
          const url = typeof st === 'string' ? st : st?.img;
          return !isDead(url);
        });
      }
    }

    // 画像アセットのみをsave_chunksへ分離保存
    await saveAssetsToChunks(db, user_id, {
      speciesSkins: incomingObj.speciesSkins || {},
      aiBackgrounds: incomingObj.aiBackgrounds || [],
      aiStamps: incomingObj.aiStamps || []
    });

    // 進行データ本体のみをsavesへ軽量保存
    delete incomingObj.speciesSkins;
    delete incomingObj.aiBackgrounds;
    delete incomingObj.aiStamps;
    delete incomingObj._omitAssets;
    delete incomingObj._assetRefMode;
    incomingObj._assetsChunked = true;

    const metaJsonStr = JSON.stringify(incomingObj);
    await db.prepare(
      `INSERT INTO saves (user_id, user_name, max_stage, max_floor, save_json, updated_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         user_name = excluded.user_name,
         max_stage = excluded.max_stage,
         max_floor = excluded.max_floor,
         save_json = excluded.save_json,
         updated_at = CURRENT_TIMESTAMP`
    ).bind(user_id, resolvedName, Number(max_stage) || 1, Number(max_floor) || 1, metaJsonStr).run();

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
