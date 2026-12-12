// バトル進行・ターンCT・ハイクオリティCanvasパーティクルエフェクト・報酬計算 (battle.js)
let battleLoopTimer = null;
let lastTickAt = Date.now();
let fxParticles = [];
let fxBeams = [];
let fxRings = [];
let fxArcs = [];
let fxProjectiles = [];
let fxAnimId = null;

(function injectBattleFxStyles() {
  if (typeof document === 'undefined' || document.getElementById('ff-battle-fx-style')) return;
  const st = document.createElement('style');
  st.id = 'ff-battle-fx-style';
  st.textContent = `
    @keyframes battleAreaShake {
      0%, 100% { transform: translate(0, 0); }
      15% { transform: translate(-5px, 4px); }
      35% { transform: translate(5px, -3px); }
      55% { transform: translate(-4px, -2px); }
      75% { transform: translate(3px, 3px); }
    }
    .battle-area.shake-fx { animation: battleAreaShake 0.3s ease-out; }
    .fx-screen-flash {
      position: absolute; inset: 0; pointer-events: none; z-index: 18;
      animation: fxFlashOut 0.36s ease-out forwards;
    }
    @keyframes fxFlashOut {
      0% { opacity: 0.52; }
      100% { opacity: 0; }
    }
  `;
  document.head.appendChild(st);
})();

function ensureFxCanvas() {
  const layer = document.getElementById('fx-layer');
  if (!layer) return null;
  let cvs = document.getElementById('ff-fx-canvas');
  if (!cvs) {
    cvs = document.createElement('canvas');
    cvs.id = 'ff-fx-canvas';
    cvs.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:21;';
    layer.appendChild(cvs);
  }
  const rect = layer.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0 && (cvs.width !== Math.round(rect.width) || cvs.height !== Math.round(rect.height))) {
    cvs.width = Math.round(rect.width);
    cvs.height = Math.round(rect.height);
  }
  if (!fxAnimId) {
    fxAnimId = requestAnimationFrame(renderFxCanvasLoop);
  }
  return cvs;
}

function renderFxCanvasLoop() {
  const cvs = document.getElementById('ff-fx-canvas');
  if (cvs && cvs.width > 0 && cvs.height > 0) {
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = fxBeams.length - 1; i >= 0; i--) {
      const b = fxBeams[i];
      b.life -= (b.decay || 0.075);
      if (b.life <= 0) { fxBeams.splice(i, 1); continue; }
      ctx.lineCap = 'round';
      // 外側グロー
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = Math.max(0, b.life * 0.65);
      ctx.lineWidth = Math.max(1, b.width * b.life * 1.8);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      // 内側白コア
      ctx.strokeStyle = b.coreColor || '#ffffff';
      ctx.globalAlpha = Math.max(0, b.life);
      ctx.lineWidth = Math.max(0.8, b.width * b.life * 0.65);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    }

    for (let i = fxRings.length - 1; i >= 0; i--) {
      const r = fxRings[i];
      r.life -= (r.decay || 0.055);
      r.radius += r.grow;
      if (r.radius < 1) r.radius = 1;
      if (r.life <= 0) { fxRings.splice(i, 1); continue; }
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.lineWidth = Math.max(1, r.lineWidth * r.life);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      if (r.magicCircle) {
        r.rot = (r.rot || 0) + 0.06;
        const sides = 4;
        ctx.globalAlpha = Math.max(0, r.life * 0.85);
        ctx.lineWidth = Math.max(0.8, r.lineWidth * r.life * 0.55);
        for (let k = 0; k < 2; k++) {
          const offset = r.rot + (k * Math.PI) / 4;
          ctx.beginPath();
          for (let s = 0; s <= sides; s++) {
            const a = offset + (s * Math.PI * 2) / sides;
            const px = r.x + Math.cos(a) * r.radius * 0.92;
            const py = r.y + Math.sin(a) * r.radius * 0.92;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
    }

    for (let i = fxArcs.length - 1; i >= 0; i--) {
      const a = fxArcs[i];
      a.life -= (a.decay || 0.085);
      if (a.life <= 0) { fxArcs.splice(i, 1); continue; }
      a.radius += (a.grow || 0.8);
      a.startAngle += (a.rotSpeed || 0);
      a.endAngle += (a.rotSpeed || 0);
      ctx.lineCap = 'round';
      // 外側属性色グロー
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = Math.max(0, a.life * 0.72);
      ctx.lineWidth = Math.max(1.5, a.width * a.life * 1.9);
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius, a.startAngle, a.endAngle);
      ctx.stroke();
      // 内側白発光ライン
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = Math.max(0, a.life);
      ctx.lineWidth = Math.max(0.8, a.width * a.life * 0.65);
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius, a.startAngle, a.endAngle);
      ctx.stroke();
    }

    for (let i = fxProjectiles.length - 1; i >= 0; i--) {
      const pr = fxProjectiles[i];
      const prevX = pr.sx + (pr.tx - pr.sx) * pr.progress;
      const prevY = pr.sy + (pr.ty - pr.sy) * pr.progress;
      pr.progress += pr.speed;
      const clamped = Math.min(1, pr.progress);
      const curX = pr.sx + (pr.tx - pr.sx) * clamped;
      const curY = pr.sy + (pr.ty - pr.sy) * clamped;

      ctx.lineCap = 'round';
      ctx.strokeStyle = pr.color;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = pr.size * 1.8;
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 1.0;
      ctx.beginPath();
      ctx.arc(curX, curY, pr.size * 0.7, 0, Math.PI * 2);
      ctx.fill();

      if (pr.progress >= 1) {
        if (typeof pr.onImpact === 'function') pr.onImpact();
        fxProjectiles.splice(i, 1);
      }
    }

    for (let i = fxParticles.length - 1; i >= 0; i--) {
      const p = fxParticles[i];
      p.life -= p.decay;
      if (p.life <= 0) { fxParticles.splice(i, 1); continue; }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      if (p.rot !== undefined) p.rot += (p.rotSpeed || 0.12);

      const alpha = Math.max(0, p.life);
      const sz = Math.max(0.8, p.size * p.life);

      if (p.shape === 'line') {
        const tailLen = p.tail || 2.6;
        ctx.lineCap = 'round';
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = alpha * 0.75;
        ctx.lineWidth = Math.max(1, sz * 1.15);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * tailLen, p.y - p.vy * tailLen);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(0.6, sz * 0.45);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * tailLen * 0.7, p.y - p.vy * tailLen * 0.7);
        ctx.stroke();
      } else if (p.shape === 'star') {
        const outer = sz * 2.2;
        const inner = sz * 0.45;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? outer : inner;
          const a = (k * Math.PI) / 4;
          const px = p.x + Math.cos(a) * r;
          const py = p.y + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const rot = p.rot || 0;
        const rx = sz * 1.6;
        const ry = sz * 0.9;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.moveTo(0, -rx);
        ctx.lineTo(ry, 0);
        ctx.lineTo(0, rx);
        ctx.lineTo(-ry, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8;
        ctx.globalAlpha = alpha * 0.9;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 1.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
  fxAnimId = requestAnimationFrame(renderFxCanvasLoop);
}

function getTargetCenterInFxLayer(targetId) {
  const fx = document.getElementById('fx-layer');
  const el = document.getElementById(targetId);
  if (!fx || !el) return null;
  const fRect = fx.getBoundingClientRect();
  const eRect = el.getBoundingClientRect();
  return {
    fx,
    x: (eRect.left - fRect.left) + (eRect.width * 0.5),
    y: (eRect.top - fRect.top) + (eRect.height * 0.52)
  };
}

function triggerScreenFlash(color = 'rgba(255,255,255,0.65)', shake = false, aoeLines = false) {
  const bg = document.getElementById('battle-bg');
  const fx = document.getElementById('fx-layer');
  if (shake && bg) {
    bg.classList.remove('shake-fx');
    void bg.offsetWidth;
    bg.classList.add('shake-fx');
  }
  if (fx) {
    const div = document.createElement('div');
    div.className = 'fx-screen-flash';
    div.style.background = `radial-gradient(circle, ${color} 0%, transparent 76%)`;
    fx.appendChild(div);
    setTimeout(() => div.remove(), 380);

    if (aoeLines) {
      const lines = document.createElement('div');
      lines.className = 'fx-aoe-lines';
      fx.appendChild(lines);
      setTimeout(() => lines.remove(), 400);
    }
  }
}

function addLightningBolt(x1, y1, x2, y2, color, width, branches = 2) {
  const segs = 4;
  let px = x1;
  let py = y1;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const jitter = i === segs ? 0 : (Math.random() - 0.5) * 26;
    const nx = x1 + (x2 - x1) * t + jitter;
    const ny = y1 + (y2 - y1) * t;
    fxBeams.push({ x1: px, y1: py, x2: nx, y2: ny, color, width, life: 1.0, decay: 0.09 });
    if (branches > 0 && i > 0 && i < segs && Math.random() < 0.75) {
      const bx = nx + (Math.random() - 0.5) * 34;
      const by = ny + 14 + Math.random() * 18;
      fxBeams.push({ x1: nx, y1: ny, x2: bx, y2: by, color, width: width * 0.5, life: 0.85, decay: 0.11 });
    }
    px = nx;
    py = ny;
  }
}

function spawnImpactBurst(x, y, elem = 'none', isSkill = false) {
  const count = isSkill ? 36 : 22;
  const scale = isSkill ? 1.35 : 1.0;

  const palettes = {
    fire:  ['#ff3d00', '#ff9100', '#ffd740', '#ffffff'],
    water: ['#00b0ff', '#40c4ff', '#b3e5fc', '#ffffff'],
    wind:  ['#00e676', '#aeea00', '#ffee58', '#ffffff'],
    sky:   ['#00e5ff', '#b2ebf2', '#ffee58', '#ffffff'],
    earth: ['#8d6e63', '#ffb300', '#ffe082', '#ffffff'],
    light: ['#ffd600', '#ffff8d', '#fff9c4', '#ffffff'],
    dark:  ['#aa00ff', '#e040fb', '#7c4dff', '#f8bbd0'],
    tank:  ['#ff3d00', '#ffab00', '#ffd740', '#ffffff'],
    none:  ['#80deea', '#e0f7fa', '#ffd54f', '#ffffff']
  };
  const colors = palettes[elem] || palettes.none;

  fxRings.push({
    x, y,
    radius: 6,
    grow: 3.1 * scale,
    color: colors[0],
    lineWidth: 4.8 * scale,
    life: 1.0,
    magicCircle: elem === 'light' || (isSkill && elem === 'dark')
  });
  if (isSkill || elem === 'tank' || elem === 'light') {
    fxRings.push({ x, y, radius: 3, grow: 2.0 * scale, color: '#ffffff', lineWidth: 3.2 * scale, life: 0.9 });
  }

  if (elem === 'tank') {
    const cvs = document.getElementById('ff-fx-canvas');
    const startX = cvs ? cvs.width * 0.5 : x;
    const startY = cvs ? cvs.height : y + 120;
    fxBeams.push({ x1: startX, y1: startY, x2: x, y2: y, color: '#ff9100', width: 8.5, life: 1.0, decay: 0.07 });
    fxRings.push({ x, y, radius: 10, grow: 4.4, color: '#ffd740', lineWidth: 5, life: 0.95 });
  } else if (elem === 'fire') {
    // 立ち上る火柱
    fxBeams.push({ x1: x, y1: y + 18 * scale, x2: x, y2: y - 46 * scale, color: '#ff3d00', width: 9 * scale, life: 1.0, decay: 0.08 });
    fxArcs.push({ x, y, radius: 14 * scale, startAngle: -Math.PI * 0.85, endAngle: -Math.PI * 0.15, color: '#ff9100', width: 4.5 * scale, life: 0.95, grow: 1.4 });
  } else if (elem === 'water') {
    // 水の斬撃弧と氷晶
    fxArcs.push({ x, y, radius: 16 * scale, startAngle: Math.PI * 0.1, endAngle: Math.PI * 0.95, color: '#00b0ff', width: 4.5 * scale, life: 0.95, grow: 1.2, rotSpeed: 0.08 });
    fxArcs.push({ x, y, radius: 12 * scale, startAngle: -Math.PI * 0.9, endAngle: -Math.PI * 0.15, color: '#b3e5fc', width: 3.5 * scale, life: 0.9, grow: 1.1, rotSpeed: -0.06 });
  } else if (elem === 'wind' || elem === 'sky') {
    // 天からの分岐稲妻＋風の渦アーク
    addLightningBolt(x + (Math.random() - 0.5) * 18, y - 58 * scale, x, y + 16 * scale, '#ffee58', 5.2 * scale, 2);
    fxArcs.push({ x, y, radius: 15 * scale, startAngle: 0, endAngle: Math.PI * 1.15, color: colors[0], width: 4 * scale, life: 0.95, grow: 1.6, rotSpeed: 0.18 });
  } else if (elem === 'earth') {
    fxBeams.push({ x1: x, y1: y + 12 * scale, x2: x, y2: y - 28 * scale, color: '#ffb300', width: 7 * scale, life: 0.9, decay: 0.09 });
  } else if (elem === 'light') {
    // 天からの光の柱＋十字スパーク
    fxBeams.push({ x1: x, y1: y - 64 * scale, x2: x, y2: y + 22 * scale, color: '#fff59d', width: 8 * scale, life: 1.0, decay: 0.065 });
    fxBeams.push({ x1: x - 36 * scale, y1: y, x2: x + 36 * scale, y2: y, color: '#ffd600', width: 4.5 * scale, life: 0.9, decay: 0.08 });
  } else if (elem === 'dark') {
    // 闇の3連爪痕アーク
    for (let k = -1; k <= 1; k++) {
      fxArcs.push({
        x: x + k * 7 * scale,
        y: y - k * 5 * scale,
        radius: 22 * scale,
        startAngle: -Math.PI * 0.78,
        endAngle: -Math.PI * 0.18,
        color: '#e040fb',
        width: 3.8 * scale,
        life: 1.0,
        grow: 0.7
      });
    }
  } else {
    // 通常・無属性の交差スラッシュアーク
    const baseAng = Math.random() * Math.PI;
    fxArcs.push({ x, y, radius: 18 * scale, startAngle: baseAng - 0.95, endAngle: baseAng + 0.95, color: '#80deea', width: 4.8 * scale, life: 1.0, grow: 1.1, rotSpeed: 0.05 });
    if (isSkill) {
      fxArcs.push({ x, y, radius: 16 * scale, startAngle: baseAng + 1.1, endAngle: baseAng + 2.9, color: '#ffd54f', width: 4.2 * scale, life: 0.95, grow: 1.3, rotSpeed: -0.05 });
    }
  }

  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() * 0.45 - 0.22);
    const spd = (1.8 + Math.random() * 4.6) * scale;
    let shape = 'circle';
    if (elem === 'water' || elem === 'earth') shape = i % 2 === 0 ? 'diamond' : 'line';
    else if (elem === 'light') shape = i % 2 === 0 ? 'star' : 'line';
    else if (i % 2 === 0 || elem === 'none' || elem === 'tank' || elem === 'fire') shape = 'line';

    fxParticles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (elem === 'fire' ? 1.6 : 0),
      drag: 0.91,
      gravity: elem === 'water' || elem === 'earth' ? 0.15 : (elem === 'fire' ? -0.1 : 0.03),
      size: (2.2 + Math.random() * 3.0) * scale,
      color: colors[i % colors.length],
      shape,
      tail: 2.4 + Math.random() * 1.4,
      rot: Math.random() * Math.PI,
      rotSpeed: (Math.random() - 0.5) * 0.25,
      life: 1.0,
      decay: 0.032 + Math.random() * 0.025
    });
  }
}

function spawnHitEffect(targetId, elem = 'none', isSkill = false, attackerId = null) {
  ensureFxCanvas();
  const pos = getTargetCenterInFxLayer(targetId);
  if (!pos) return;
  const { x, y } = pos;

  const isRanged = isSkill || elem === 'fire' || elem === 'water' || elem === 'light' || elem === 'dark';
  const attackerPos = attackerId ? getTargetCenterInFxLayer(attackerId) : null;

  if (attackerPos && isRanged && elem !== 'tank') {
    const projColors = {
      fire: '#ff5722',
      water: '#29b6f6',
      wind: '#00e676',
      sky: '#ffee58',
      earth: '#ffb300',
      light: '#fff176',
      dark: '#e040fb',
      none: '#80deea'
    };
    fxProjectiles.push({
      sx: attackerPos.x,
      sy: attackerPos.y,
      tx: x,
      ty: y,
      progress: 0,
      speed: 0.28,
      size: isSkill ? 4.5 : 3.2,
      color: projColors[elem] || '#80deea',
      onImpact: () => spawnImpactBurst(x, y, elem, isSkill)
    });
  } else {
    spawnImpactBurst(x, y, elem, isSkill);
  }
}

function spawnHealEffect(targetId) {
  ensureFxCanvas();
  const pos = getTargetCenterInFxLayer(targetId);
  if (!pos) return;
  const { x, y } = pos;
  fxRings.push({ x, y: y + 8, radius: 8, grow: 1.9, color: '#69f0ae', lineWidth: 3.5, life: 1.0, magicCircle: true });
  fxBeams.push({ x1: x, y1: y + 18, x2: x, y2: y - 38, color: '#b9f6ca', width: 5, life: 0.9, decay: 0.06 });
  const colors = ['#00e676', '#69f0ae', '#b9f6ca', '#ffffff'];
  for (let i = 0; i < 20; i++) {
    fxParticles.push({
      x: x + (Math.random() * 44 - 22),
      y: y + (Math.random() * 24 - 6),
      vx: (Math.random() - 0.5) * 0.8,
      vy: -(1.5 + Math.random() * 2.5),
      drag: 0.96,
      gravity: -0.04,
      size: 2.2 + Math.random() * 2.4,
      color: colors[i % colors.length],
      shape: i % 3 === 0 ? 'star' : 'circle',
      life: 1.0,
      decay: 0.025 + Math.random() * 0.02
    });
  }
}

function spawnDamagePopup(targetId, text, typeClass = '') {
  const pos = getTargetCenterInFxLayer(targetId);
  if (!pos) return;
  const div = document.createElement('div');
  div.className = `dmg-popup ${typeClass}`;
  div.textContent = text;
  div.style.left = `${pos.x + (Math.random() * 16 - 8)}px`;
  div.style.top = `${pos.y - 6}px`;
  pos.fx.appendChild(div);
  setTimeout(() => div.remove(), 820);
}

function triggerUnitMotion(elementId, motionClass) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.classList.remove(motionClass);
  void el.offsetWidth;
  el.classList.add(motionClass);
  setTimeout(() => el.classList.remove(motionClass), 380);
}

function showBattleBanner(msg, duration = 1800) {
  const el = document.getElementById('capture-msg');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, duration);
}

let battleLogOpen = false;

function escapeBattleLogHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderBattleLogDrawer() {
  const countEl = document.getElementById('battle-log-count');
  const logs = (typeof state !== 'undefined' && Array.isArray(state.logs)) ? state.logs : [];
  if (countEl) countEl.textContent = String(logs.length);

  const listEl = document.getElementById('battle-log-list');
  if (!listEl || !battleLogOpen) return;
  if (logs.length === 0) {
    listEl.innerHTML = '<div style="color:#64748b;text-align:center;padding:6px 0;">まだ戦闘ログはありません</div>';
    return;
  }
  listEl.innerHTML = [...logs].reverse().map(item => `
    <div class="battle-log-row ${escapeBattleLogHtml(item.type || 'system')}">
      <span class="battle-log-time">[${escapeBattleLogHtml(item.time || '')}]</span>${escapeBattleLogHtml(item.text || '')}
    </div>
  `).join('');
}

function toggleBattleLogDrawer() {
  battleLogOpen = !battleLogOpen;
  const drawer = document.getElementById('battle-log-drawer');
  const toggleBtn = document.getElementById('battle-log-toggle');
  const logs = (typeof state !== 'undefined' && Array.isArray(state.logs)) ? state.logs : [];
  if (drawer) drawer.classList.toggle('open', battleLogOpen);
  if (toggleBtn) {
    toggleBtn.innerHTML = `📜 ログ (<span id="battle-log-count">${logs.length}</span>) ${battleLogOpen ? '▴' : '▾'}`;
  }
  if (battleLogOpen) renderBattleLogDrawer();
}

function addBattleLog(text, type = 'system') {
  if (typeof state === 'undefined' || !state) return;
  if (!Array.isArray(state.logs)) state.logs = [];
  const d = new Date();
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  state.logs.push({ time, text: String(text || ''), type });
  if (state.logs.length > 50) {
    state.logs.splice(0, state.logs.length - 50);
  }
  renderBattleLogDrawer();
}

function updateBattleActionBar(side, text, isSkill = false) {
  if (side === 'enemy') return;
  const el = document.getElementById('battle-log-ally');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('skill-flash', Boolean(isSkill));
}

function resetBattleActionBar() {
  updateBattleActionBar('ally', '', false);
}

function performAllyTurn(slotIdx) {
  const unit = battleAllies[slotIdx];
  if (!unit || unit.hp <= 0) return;

  const livingEnemies = (state.enemies || []).map((e, i) => ({ e, i })).filter(x => x.e && x.e.hp > 0);
  if (livingEnemies.length === 0) return;

  triggerUnitMotion(`ally-slot-${slotIdx}`, 'atk-motion');

  const skillIds = (unit.monRef && Array.isArray(unit.monRef.skills) && unit.monRef.skills.length > 0)
    ? unit.monRef.skills
    : [unit.skillId || 'tackle'];

  let skill = null;
  let useSkill = false;
  if (typeof rollOneBattleSkill === 'function') {
    skill = rollOneBattleSkill(skillIds, 0);
    useSkill = Boolean(skill);
  } else if (typeof getMonsterSkill === 'function') {
    skill = getMonsterSkill(unit.skillId);
    useSkill = Boolean(skill && skill.type !== 'passive' && Math.random() < (skill.chance || 0.25));
  }

  if (useSkill && skill && skill.type === 'heal') {
    const healVal = Math.max(1, Math.floor(unit.maxHp * (skill.power || 0.2)));
    updateBattleActionBar('ally', `${unit.name}の${skill.name}！`, true);
    triggerScreenFlash('rgba(105, 240, 174, 0.45)', false);
    const healedNames = [];
    battleAllies.forEach((a, idx) => {
      if (a && a.hp > 0) {
        a.hp = Math.min(a.maxHp, a.hp + healVal);
        spawnHealEffect(`ally-slot-${idx}`);
        spawnDamagePopup(`ally-slot-${idx}`, `+${healVal}`, 'crit');
        healedNames.push(a.name);
      }
    });
    addBattleLog(`${unit.name}の${skill.name}！ (${healedNames.join('・')} HP+${healVal})`, 'heal');
    return;
  }

  let baseAtk = unit.atk;
  if (skill && skill.type === 'passive') {
    baseAtk = Math.floor(baseAtk * (skill.atkMul || 1.15));
  }

  const isAoe = Boolean(useSkill && skill && (skill.aoe || skill.type === 'aoe'));
  const targets = isAoe
    ? livingEnemies
    : [livingEnemies[Math.floor(Math.random() * livingEnemies.length)]];

  const atkElem = (useSkill && skill && skill.elem) ? skill.elem : (unit.elem || 'none');

  if (useSkill && skill) {
    updateBattleActionBar('ally', `${unit.name}の${skill.name}！`, true);
  } else {
    updateBattleActionBar('ally', `${unit.name}の攻撃！`, false);
  }

  if (isAoe) {
    const flashColor = atkElem === 'fire' ? 'rgba(255,87,34,0.55)'
      : (atkElem === 'water' ? 'rgba(41,182,246,0.55)'
      : (atkElem === 'wind' || atkElem === 'sky' ? 'rgba(255,238,88,0.55)'
      : (atkElem === 'dark' ? 'rgba(171,71,188,0.55)' : 'rgba(255,241,118,0.6)')));
    triggerScreenFlash(flashColor, true, true);
  }

  let totalDealt = 0;
  const hitDetails = [];
  targets.forEach(({ e, i }) => {
    let dmg = Math.floor(baseAtk * (0.9 + Math.random() * 0.25));
    const elemMult = typeof getElemMultiplier === 'function' ? getElemMultiplier(atkElem, e.elem) : 1.0;
    dmg = Math.floor(dmg * elemMult);
    if (useSkill && skill) dmg = Math.floor(dmg * (skill.mult || skill.power || 1.45));
    dmg = Math.max(1, dmg);
    totalDealt += dmg;

    e.hp = Math.max(0, e.hp - dmg);
    triggerUnitMotion(`enemy-slot-${i}`, 'hit-motion');
    spawnHitEffect(`enemy-slot-${i}`, atkElem, useSkill, `ally-slot-${slotIdx}`);

    const isCrit = useSkill || elemMult > 1;
    const label = elemMult > 1 ? `${dmg} WEAK!` : `${dmg}`;
    spawnDamagePopup(`enemy-slot-${i}`, label, isCrit ? 'crit' : '');
    hitDetails.push(`${e.name}に${dmg}${elemMult > 1 ? '(弱点)' : ''}${e.hp <= 0 ? '[撃破]' : ''}`);
  });

  let drainText = '';
  if (useSkill && skill && skill.drain && totalDealt > 0 && unit.hp > 0) {
    const drainHeal = Math.max(1, Math.floor(totalDealt * skill.drain));
    unit.hp = Math.min(unit.maxHp, unit.hp + drainHeal);
    spawnHealEffect(`ally-slot-${slotIdx}`);
    spawnDamagePopup(`ally-slot-${slotIdx}`, `+${drainHeal}`, 'crit');
    drainText = ` (HP+${drainHeal}吸収)`;
  }

  const actionLabel = (useSkill && skill) ? `${unit.name}の${skill.name}！` : `${unit.name}の攻撃！`;
  addBattleLog(`${actionLabel} ${hitDetails.join(' / ')}${drainText}`, (useSkill && skill) ? 'skill' : 'ally');
}

function performTankTurn() {
  const livingEnemies = (state.enemies || []).map((e, i) => ({ e, i })).filter(x => x.e && x.e.hp > 0);
  if (livingEnemies.length === 0) return;

  const tankSpec = typeof getTankSpec === 'function' ? getTankSpec(landTankTier) : null;
  const tankName = tankSpec ? tankSpec.name : '戦車';
  updateBattleActionBar('ally', `${tankName}の砲撃！`, true);

  const tankAtk = typeof getTankSupportAtk === 'function' ? getTankSupportAtk() : 25;
  triggerScreenFlash('rgba(255, 167, 38, 0.58)', true);

  const hitDetails = [];
  livingEnemies.forEach(({ e, i }) => {
    const dmg = Math.max(1, Math.floor(tankAtk * (0.9 + Math.random() * 0.2)));
    e.hp = Math.max(0, e.hp - dmg);
    triggerUnitMotion(`enemy-slot-${i}`, 'hit-motion');
    spawnHitEffect(`enemy-slot-${i}`, 'tank', true);
    spawnDamagePopup(`enemy-slot-${i}`, `${dmg}`, 'crit');
    hitDetails.push(`${e.name}に${dmg}${e.hp <= 0 ? '[撃破]' : ''}`);
  });
  addBattleLog(`🔫 ${tankName}の砲撃！ ${hitDetails.join(' / ')}`, 'skill');
}

function performEnemyTurn(enemyIdx) {
  const enemy = (state.enemies || [])[enemyIdx];
  if (!enemy || enemy.hp <= 0) return;

  const livingAllies = battleAllies.map((a, i) => ({ a, i })).filter(x => x.a && x.a.hp > 0);
  if (livingAllies.length === 0) return;

  triggerUnitMotion(`enemy-slot-${enemyIdx}`, 'atk-motion');
  const target = livingAllies[Math.floor(Math.random() * livingAllies.length)];

  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(enemy.rawName || enemy.name) : null;
  const innateSkillId = sp && sp.innateSkill ? sp.innateSkill : null;
  const enemySkill = (innateSkillId && typeof getSkillById === 'function' && Math.random() < 0.22)
    ? getSkillById(innateSkillId)
    : null;

  const atkElem = (enemySkill && enemySkill.elem) ? enemySkill.elem : (enemy.elem || 'none');
  const elemMult = typeof getElemMultiplier === 'function' ? getElemMultiplier(atkElem, target.a.elem) : 1.0;
  const skillMul = enemySkill ? 1.15 : 1.0;
  const dmg = Math.max(1, Math.floor(enemy.atk * (0.85 + Math.random() * 0.25) * elemMult * skillMul));

  target.a.hp = Math.max(0, target.a.hp - dmg);
  triggerUnitMotion(`ally-slot-${target.i}`, 'hit-motion');
  spawnHitEffect(`ally-slot-${target.i}`, atkElem, Boolean(enemySkill), `enemy-slot-${enemyIdx}`);
  spawnDamagePopup(`ally-slot-${target.i}`, `-${dmg}`, 'ally-dmg');
  addBattleLog(`${enemy.name}の攻撃 → ${target.a.name}に${dmg}ダメージ${target.a.hp <= 0 ? ' [戦闘不能]' : ''}`, 'enemy');
}

function handleWaveCleared() {
  const isBoss = state.wave >= 5;
  const stageNum = Number(state.stage) || 1;

  const floorNum = Number(state.floor) || 1;
  const mult = Math.pow(1.38, stageNum - 1) * (1 + (floorNum - 1) * 0.14) * (isBoss ? 2.5 : 1);

  const tavernBonus = typeof getTavernRecipeBonus === 'function'
    ? getTavernRecipeBonus()
    : { goldPct: 0, expPct: 0 };

  const goldGain = Math.floor(24 * mult * (1 + (tavernBonus.goldPct || 0) / 100));
  const expGain = Math.floor(18 * mult * (1 + (tavernBonus.expPct || 0) / 100));
  gold += goldGain;

  const lootList = typeof grantBattleLoot === 'function' ? grantBattleLoot(stageNum, floorNum, isBoss) : [];
  const lootSuffix = lootList.length > 0 ? ` ｜ ${lootList.join('・')}` : '';

  const gemChance = isBoss ? 0.55 : 0.18;
  let gemBonus = 0;
  if (Math.random() < gemChance) {
    gemBonus = isBoss ? 15 : 5;
    gem += gemBonus;
    showBattleBanner(`撃破！ +${goldGain}G / +${gemBonus} GEM${lootSuffix}`);
  } else {
    showBattleBanner(`撃破！ +${goldGain}G / EXP +${expGain}${lootSuffix}`);
  }

  addBattleLog(
    `🏆 ${isBoss ? 'BOSS撃破' : 'WAVEクリア'}！ +${goldGain}G / EXP +${expGain}${gemBonus > 0 ? ` / +${gemBonus} GEM` : ''}${lootSuffix}`,
    'reward'
  );

  const partyIds = new Set();
  (party || []).forEach(val => {
    if (val !== null && val !== undefined) {
      const m = (captured || [])[val] || (captured || []).find(x => x && x.id === val);
      if (m) {
        partyIds.add(m.id);
        if (typeof grantExpToMonster === 'function') grantExpToMonster(m, expGain);
      }
    }
  });

  const trainExp = Math.max(1, Math.floor(expGain * 0.1));
  const expGrantedIds = new Set(partyIds);
  (trainingSlots || []).forEach(val => {
    if (val !== null && val !== undefined) {
      const m = (captured || [])[val] || (captured || []).find(x => x && x.id === val);
      if (m && !expGrantedIds.has(m.id) && typeof grantExpToMonster === 'function') {
        expGrantedIds.add(m.id);
        grantExpToMonster(m, trainExp);
      }
    }
  });
  (staff || []).forEach(val => {
    if (val !== null && val !== undefined) {
      const m = (captured || [])[val] || (captured || []).find(x => x && x.id === val);
      if (m && !expGrantedIds.has(m.id) && typeof grantExpToMonster === 'function') {
        expGrantedIds.add(m.id);
        grantExpToMonster(m, trainExp);
      }
    }
  });


  (state.enemies || []).forEach(e => {
    if (e && typeof tryAutoRecruit === 'function') {
      tryAutoRecruit(e);
    }
  });

  // 最高到達階層の記録更新
  if (!state.maxFloorByStage) state.maxFloorByStage = {};
  state.maxFloorByStage[stageNum] = Math.max(Number(state.maxFloorByStage[stageNum]) || 1, floorNum);
  if (stageNum > (Number(state.maxStage) || 1)) state.maxStage = stageNum;
  if (floorNum > (Number(state.maxFloor) || 1)) state.maxFloor = floorNum;

  if (isBoss) {
    if (floorNum >= 20) {
      if (stageNum < 10) {
        state.stage = stageNum + 1;
        state.floor = 1;
      } else {
        state.floor = 20;
      }
    } else {
      state.floor = floorNum + 1;
    }
    state.wave = 1;

    // 進んだ後のステージ・階層も最高到達値として確実に更新
    state.maxFloorByStage[state.stage] = Math.max(Number(state.maxFloorByStage[state.stage]) || 1, state.floor);
    if (state.stage > (Number(state.maxStage) || 1)) state.maxStage = state.stage;
    if (state.floor > (Number(state.maxFloor) || 1)) state.maxFloor = state.floor;

    addBattleLog(`🚩 S${stageNum} ${floorNum}F クリア！`, 'system');
    state.enemies = [];
    if (waveStopMode || !autoActive) {
      state.inBattle = false;
      resetBattleActionBar();
      if (typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
      showToast('階層クリア！');
    } else {
      if (typeof resetBattleAllies === 'function') resetBattleAllies();
      if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
    }
  } else {
    state.wave += 1;
    state.enemies = [];
    if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  }

  if (typeof renderStageBackground === 'function') renderStageBackground();
  if (typeof renderParty === 'function') renderParty();
  if (typeof renderCaptured === 'function') renderCaptured();
  if (typeof renderTraining === 'function') renderTraining();
  if (typeof renderBag === 'function') renderBag();
  if (typeof renderTavernRecipesSection === 'function') renderTavernRecipesSection();
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(true);
}

function updateBattleBarsOnly() {
  for (let i = 0; i < 3; i++) {
    const a = battleAllies[i];
    const slot = document.getElementById(`ally-slot-${i}`);
    const hpBar = document.getElementById(`ally-hp-${i}`);
    const ctBar = document.getElementById(`ally-ct-${i}`);
    if (a && a.maxHp > 0) {
      if (slot) slot.classList.toggle('dead', a.hp <= 0);
      if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100))}%`;
      if (ctBar) ctBar.style.width = `${Math.max(0, Math.min(100, ((a.ct || 0) / (a.ctMax || 2.0)) * 100))}%`;
      const hpTxt = slot ? slot.querySelector('.hp-text') : null;
      if (hpTxt) hpTxt.textContent = `${a.name} ${a.hp}/${a.maxHp}`;
    }

    const e = (state.enemies || [])[i];
    const eSlot = document.getElementById(`enemy-slot-${i}`);
    if (e && eSlot) {
      eSlot.classList.toggle('dead', e.hp <= 0);
      const eHp = eSlot.querySelector('.e-hp-fill');
      const eCt = eSlot.querySelector('.e-ct-fill');
      const eNm = eSlot.querySelector('.e-name');
      if (eHp) eHp.style.width = `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%`;
      if (eCt) eCt.style.width = `${Math.max(0, Math.min(100, ((e.ct || 0) / (e.ctMax || 2.5)) * 100))}%`;
      if (eNm) eNm.textContent = `${e.name} (${e.hp})`;
    }
  }
}

function tickBattleLoop() {
  if (typeof isGameTabBlocked === 'function' && isGameTabBlocked()) return;
  const now = Date.now();
  const dt = Math.min(0.25, (now - lastTickAt) / 1000);
  lastTickAt = now;

  if (!state || !state.inBattle) return;

  if (!Array.isArray(battleAllies) || battleAllies.length === 0) {
    if (typeof resetBattleAllies === 'function') resetBattleAllies();
  }
  if (!Array.isArray(state.enemies) || state.enemies.length === 0) {
    if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  }

  const speedMult = (typeof speed2xUnlocked !== 'undefined' && speed2xUnlocked && speed2xActive) ? 2.0 : 1.0;
  const step = dt * speedMult;

  battleAllies.forEach((a, idx) => {
    if (!a || a.hp <= 0) return;
    a.ct = (a.ct || 0) + step;
    if (a.ct >= (a.ctMax || 2.0)) {
      a.ct = 0;
      performAllyTurn(idx);
    }
  });

  if ((state.enemies || []).length > 0 && state.enemies.every(e => !e || e.hp <= 0)) {
    handleWaveCleared();
    return;
  }

  if (typeof landTankTier !== 'undefined' && Number(landTankTier) > 0) {
    state.tankCt = (state.tankCt || 0) + step;
    const tankIv = typeof getTankInterval === 'function' ? getTankInterval() : 3.2;
    if (state.tankCt >= tankIv) {
      state.tankCt = 0;
      performTankTurn();
      if (state.enemies.every(e => !e || e.hp <= 0)) {
        handleWaveCleared();
        return;
      }
    }
  }

  (state.enemies || []).forEach((e, idx) => {
    if (!e || e.hp <= 0) return;
    e.ct = (e.ct || 0) + step;
    if (e.ct >= (e.ctMax || 2.5)) {
      e.ct = 0;
      performEnemyTurn(idx);
    }
  });

  if (battleAllies.some(Boolean) && battleAllies.every(a => !a || a.hp <= 0)) {
    addBattleLog('💀 パーティが全滅してしまった…', 'enemy');
    state.inBattle = false;
    state.wave = 1;
    state.enemies = [];
    resetBattleActionBar();
    if (typeof resetBattleAllies === 'function') resetBattleAllies();
    if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
    if (typeof updateUI === 'function') updateUI();
    showToast('全滅してしまった…体制を立て直そう！');
    return;
  }

  updateBattleBarsOnly();
}

function startBattleLoop() {
  if (battleLoopTimer) clearInterval(battleLoopTimer);
  lastTickAt = Date.now();
  battleLoopTimer = setInterval(tickBattleLoop, 60);
}

function startBattle(ev) {
  if (ev && ev.cancelable) ev.preventDefault();
  if (typeof isGameTabBlocked === 'function' && isGameTabBlocked()) return;
  if (state.inBattle) return;

  const hasMember = Array.isArray(party) && party.some(val =>
    val !== null && val !== undefined && ((captured || [])[val] || (captured || []).some(m => m && m.id === val))
  );
  if (!hasMember) {
    alert('パーティにモンスターを1体以上編成してください！');
    return;
  }

  if (stamina < 1) {
    alert('スタミナが足りません（1回復するまでお待ちください）');
    return;
  }

  stamina -= 1;
  staminaUpdatedAt = Date.now();
  state.inBattle = true;
  state.wave = 1;
  state.enemies = [];
  resetBattleActionBar();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  if (typeof updateUI === 'function') updateUI();
  startBattleLoop();
}

function retreatBattle(ev) {
  if (ev && ev.cancelable) ev.preventDefault();
  if (!state.inBattle) return;
  addBattleLog('🏃 バトルから退却しました', 'system');
  state.inBattle = false;
  state.wave = 1;
  state.enemies = [];
  resetBattleActionBar();
  if (typeof resetBattleAllies === 'function') resetBattleAllies();
  if (typeof ensureWaveEnemies === 'function') ensureWaveEnemies();
  if (typeof updateUI === 'function') updateUI();
  showToast('バトルから退却しました');
}

function toggleWaveStopMode(ev) {
  if (ev && ev.cancelable) ev.preventDefault();
  waveStopMode = !waveStopMode;
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
  showToast(waveStopMode ? '1階層ごとに停止するモードにしました' : '階層連戦モードにしました');
}

function toggleAutoMode(ev) {
  if (ev && ev.cancelable) ev.preventDefault();
  if (!autoUnlocked) return;
  autoActive = !autoActive;
  if (autoActive) waveStopMode = false;
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
  showToast(autoActive ? '自動周回 ON' : '自動周回 OFF');
}

function toggleSpeedMode(ev) {
  if (ev && ev.cancelable) ev.preventDefault();
  if (!speed2xUnlocked) return;
  speed2xActive = !speed2xActive;
  if (typeof updateUI === 'function') updateUI();
  if (typeof triggerAutoSave === 'function') triggerAutoSave(false);
  showToast(speed2xActive ? '戦闘速度 2倍速' : '戦闘速度 通常(1x)');
}

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    ensureFxCanvas();
    startBattleLoop();
  });
}