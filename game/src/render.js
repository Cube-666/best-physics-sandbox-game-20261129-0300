// Tumbleyard renderer — everything is drawn on one canvas:
// sky, yard, materials (wood grain, metal rivets, rubber tread, stone
// speckle), strain flashes, motion trails, dust, explosions, HUD.

import { FLOOR_Y, H, MATERIALS, W } from './world.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function woodGrain(ctx, w, h, seed) {
  ctx.strokeStyle = 'rgba(93,61,23,0.35)';
  ctx.lineWidth = 1.5;
  const lines = Math.max(2, Math.floor(h / 9));
  for (let i = 0; i < lines; i++) {
    const y = -h / 2 + ((i + 0.5) / lines) * h;
    const wob = Math.sin(seed + i * 2.7) * 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 4, y + wob);
    ctx.bezierCurveTo(-w / 6, y - wob, w / 6, y + wob, w / 2 - 4, y - wob);
    ctx.stroke();
  }
  // Knots.
  ctx.fillStyle = 'rgba(93,61,23,0.4)';
  ctx.beginPath();
  ctx.ellipse(Math.sin(seed * 3) * w * 0.2, Math.cos(seed * 5) * h * 0.2, 4, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function stoneSpeckle(ctx, w, h, seed) {
  ctx.fillStyle = 'rgba(51,51,47,0.35)';
  for (let i = 0; i < Math.floor((w * h) / 260); i++) {
    const x = (Math.sin(seed * 91 + i * 12.9898) * 43758.5453 % 1) * w - w / 2;
    const y = (Math.sin(seed * 57 + i * 78.233) * 12543.1234 % 1) * h - h / 2;
    ctx.beginPath();
    ctx.arc(Math.abs(x), Math.abs(y), 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBoxBody(ctx, body) {
  const c = body.center();
  const mat = body.material;
  const w = body.w, h = body.h;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(body.angle);
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, mat.light);
  grad.addColorStop(0.5, mat.fill);
  grad.addColorStop(1, mat.dark);
  ctx.fillStyle = grad;
  roundRect(ctx, -w / 2, -h / 2, w, h, 4);
  ctx.fill();
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (body.material === MATERIALS.wood) woodGrain(ctx, w, h, body.id * 1.7);
  else if (body.material === MATERIALS.stone) stoneSpeckle(ctx, w, h, body.id * 2.3);
  else if (body.material === MATERIALS.metal) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const [rx, ry] of [[-w / 2 + 7, -h / 2 + 7], [w / 2 - 7, -h / 2 + 7], [-w / 2 + 7, h / 2 - 7], [w / 2 - 7, h / 2 - 7]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Golden target crate.
  if (body.isTarget) {
    ctx.fillStyle = 'rgba(255,215,0,0.85)';
    roundRect(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 3);
    ctx.fill();
    ctx.fillStyle = '#7a5c00';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 1);
  }
  // Strain flash: parts glow red when their constraints are stretched.
  if (body.maxStrain > 0.06) {
    const a = Math.min(0.65, (body.maxStrain - 0.06) * 4);
    ctx.fillStyle = `rgba(255,30,10,${a})`;
    roundRect(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fill();
  }
  ctx.restore();
  if (body.pinned) drawPin(ctx, c.x, c.y - h / 2 - 4);
}

function drawPin(ctx, x, y) {
  ctx.fillStyle = '#e33';
  ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
}

function drawCircleBody(ctx, body) {
  const c = body.center();
  const mat = body.material;
  const r = body.radius;
  if (body.label === 'bomb') {
    const grad = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.3, r * 0.1, c.x, c.y, r);
    grad.addColorStop(0, '#555'); grad.addColorStop(1, '#111');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
    // Fuse + spark, and a shrinking fuse ring.
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(c.x, c.y - r + 2); ctx.quadraticCurveTo(c.x + 8, c.y - r - 10, c.x + 14, c.y - r - 6); ctx.stroke();
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath(); ctx.arc(c.x + 14, c.y - r - 6, 3 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const grad = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
  grad.addColorStop(0, mat.light);
  grad.addColorStop(0.55, mat.fill);
  grad.addColorStop(1, mat.dark);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = mat.dark; ctx.lineWidth = 2; ctx.stroke();
  if (body.marker) {
    // Wheel: hub + spokes, rotating with the marker.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = body.angle + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(c.x - Math.cos(a) * (r - 3), c.y - Math.sin(a) * (r - 3));
      ctx.lineTo(c.x + Math.cos(a) * (r - 3), c.y + Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ddd';
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (body.material === MATERIALS.rubber) {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + body.id;
      ctx.beginPath();
      ctx.moveTo(c.x + Math.cos(a) * (r - 8), c.y + Math.sin(a) * (r - 8));
      ctx.lineTo(c.x + Math.cos(a) * (r - 2), c.y + Math.sin(a) * (r - 2));
      ctx.stroke();
    }
  }
  if (body.pinned) drawPin(ctx, c.x, c.y - r - 4);
}

function drawSegments(ctx, state) {
  for (const s of state.world.segments) {
    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = s.thick;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
    if (s.kind === 'goal' && s.y1 === s.y2) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GOAL', (s.x1 + s.x2) / 2, s.y1 - 24);
    }
  }
}

function drawRopesAndSprings(ctx, state) {
  const world = state.world;
  // Free constraints: ropes (thin brown line) and springs (coil).
  for (const c of world.constraints) {
    if (c.spring) {
      const coils = 7;
      const dx = c.b.x - c.a.x, dy = c.b.y - c.a.y;
      const len = Math.hypot(dx, dy);
      const nx = -dy / (len || 1), ny = dx / (len || 1);
      ctx.strokeStyle = '#5b6673';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      for (let i = 1; i < coils; i++) {
        const t = i / coils;
        const off = (i % 2 === 0 ? 1 : -1) * 8;
        ctx.lineTo(c.a.x + dx * t + nx * off, c.a.y + dy * t + ny * off);
      }
      ctx.lineTo(c.b.x, c.b.y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#8a6d3b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      ctx.lineTo(c.b.x, c.b.y);
      ctx.stroke();
    }
  }
}

function drawBackground(ctx, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#8ec9ee');
  sky.addColorStop(0.6, '#cfe9f7');
  sky.addColorStop(1, '#f6e8c8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(1080, 90, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,77,0.25)';
  ctx.beginPath(); ctx.arc(1080, 90, 62, 0, Math.PI * 2); ctx.fill();
  // Clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [[220, 110, 1], [520, 70, 0.7], [820, 140, 0.85], [150, 210, 0.6]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34 * s, cy + 6 * s, 36 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#a8c98a';
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.quadraticCurveTo(320, FLOOR_Y - 120, 640, FLOOR_Y - 40);
  ctx.quadraticCurveTo(980, FLOOR_Y - 130, W, FLOOR_Y - 30);
  ctx.lineTo(W, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
  // Ground.
  const g = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
  g.addColorStop(0, '#8a6d3b');
  g.addColorStop(1, '#5b4632');
  ctx.fillStyle = g;
  ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
  ctx.fillStyle = '#7cbf4d';
  ctx.fillRect(0, FLOOR_Y - 4, W, 10);
  // Yard fence posts.
  ctx.fillStyle = '#6b4f2a';
  for (let x = 60; x < W; x += 160) ctx.fillRect(x, FLOOR_Y - 44, 8, 44);
  ctx.fillRect(0, FLOOR_Y - 34, W, 6);
}

function drawTrails(ctx, state) {
  for (const b of state.world.bodies) {
    if (b.trail.length < 4) continue;
    const c = b.center();
    const speed = Math.hypot(c.x - b.trail[0].x, c.y - b.trail[0].y);
    if (speed < 30) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.trail[0].x, b.trail[0].y);
    for (const p of b.trail) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

function drawDust(ctx, state) {
  for (const d of state.dust) {
    const a = 1 - d.t / d.life;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.size * (1 + d.t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawExplosions(ctx, state) {
  for (const e of state.explosions) {
    const t = e.t / e.max;
    const r = 20 + t * 150;
    const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
    grad.addColorStop(0, `rgba(255,220,120,${0.9 * (1 - t)})`);
    grad.addColorStop(0.5, `rgba(255,120,40,${0.6 * (1 - t)})`);
    grad.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHud(ctx, state) {
  ctx.textBaseline = 'alphabetic';
  // Score + stars, top-left.
  ctx.fillStyle = 'rgba(20,20,20,0.55)';
  roundRect(ctx, 14, 14, 250, 64, 10);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Score ${state.score}`, 28, 42);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`★ × ${state.stars}`, 28, 68);
  // Challenge progress bar, top-centre.
  const ch = state.challenge;
  if (ch && !ch.won) {
    const def = { name: '' };
    ctx.fillStyle = 'rgba(20,20,20,0.55)';
    roundRect(ctx, W / 2 - 210, 14, 420, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ch.hint || '', W / 2, 40);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    roundRect(ctx, W / 2 - 190, 52, 380, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#7cbf4d';
    roundRect(ctx, W / 2 - 190, 52, 380 * Math.max(0, Math.min(1, ch.progress || 0)), 12, 6);
    ctx.fill();
    void def;
  }
  // Message line, bottom.
  if (state.message && state.world.time - state.messageAt < 4) {
    ctx.fillStyle = 'rgba(20,20,20,0.55)';
    const w = ctx.measureText(state.message).width + 32;
    roundRect(ctx, W / 2 - w / 2, H - 52, w, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.message, W / 2, H - 29);
  }
  // Big banner (challenge complete / shot result).
  if (state.banner && state.world.time - state.bannerAt < 3.5) {
    const a = state.world.time - state.bannerAt < 3 ? 1 : 1 - (state.world.time - state.bannerAt - 3) / 0.5;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = 'rgba(20,20,20,0.6)';
    roundRect(ctx, W / 2 - 260, 240, 520, 120, 16);
    ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner.title, W / 2, 292);
    ctx.fillStyle = '#fff';
    ctx.font = '22px sans-serif';
    ctx.fillText(state.banner.sub, W / 2, 330);
    ctx.globalAlpha = 1;
  }
}

export function draw(ctx, state) {
  ctx.save();
  if (state.world.shake > 0.5) {
    const s = state.world.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawBackground(ctx, state);
  drawTrails(ctx, state);
  drawSegments(ctx, state);
  drawRopesAndSprings(ctx, state);
  for (const b of state.world.bodies) {
    if (b.ropeLink || b.springEnd) continue;
    if (b.kind === 'box') drawBoxBody(ctx, b);
    else drawCircleBody(ctx, b);
  }
  // Rope links as small knots.
  for (const b of state.world.bodies) {
    if (!b.ropeLink) continue;
    const c = b.center();
    ctx.fillStyle = '#8a6d3b';
    ctx.beginPath(); ctx.arc(c.x, c.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  drawDust(ctx, state);
  drawExplosions(ctx, state);
  ctx.restore();
  drawHud(ctx, state);
}
