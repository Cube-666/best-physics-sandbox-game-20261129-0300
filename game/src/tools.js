// Tumbleyard tools — the toolbar: spawn parts, drag/throw, pin, bomb,
// gravity flip, wind, delete. Pointer input lives here.

import { Constraint } from './engine.js';
import { makeBall, makeBomb, makeBox, makeRope, makeSpring, makeVehicle } from './world.js';

export const TOOLS = [
  { id: 'ball', name: 'Ball', key: '1', hint: 'Click to drop a ball' },
  { id: 'box', name: 'Box', key: '2', hint: 'Click to drop a crate' },
  { id: 'plank', name: 'Plank', key: '3', hint: 'Click to drop a plank (scroll to rotate)' },
  { id: 'wheel', name: 'Wheel', key: '4', hint: 'Click to drop a wheel' },
  { id: 'vehicle', name: 'Cart', key: '5', hint: 'Click to drop a little cart' },
  { id: 'spring', name: 'Spring', key: '6', hint: 'Click two points to join them with a spring' },
  { id: 'rope', name: 'Rope', key: '7', hint: 'Click to hang a rope' },
  { id: 'bomb', name: 'Bomb', key: '8', hint: 'Click to place a bomb (3s fuse)' },
  { id: 'move', name: 'Move', key: 'M', hint: 'Drag parts to move and throw them' },
  { id: 'pin', name: 'Pin', key: 'P', hint: 'Click a part to pin / unpin it' },
  { id: 'delete', name: 'Delete', key: 'X', hint: 'Click a part to remove it' },
];

const SPAWN_SIZES = {
  ball: 26,
  box: 56,
  plank: { w: 130, h: 18 },
  wheel: 24,
};

/** Find the topmost body whose shape contains (x, y). */
export function bodyAt(state, x, y) {
  const list = state.world.bodies;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    if (b.ropeLink || b.springEnd) continue;
    if (b.kind === 'circle') {
      const c = b.center();
      if (Math.hypot(x - c.x, y - c.y) <= b.radius + 6) return b;
    } else {
      if (pointInQuad(x, y, b.corners())) return b;
    }
  }
  return null;
}

function pointInQuad(x, y, corners) {
  // Ray casting on the 4 corners.
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const xi = corners[i].x, yi = corners[i].y;
    const xj = corners[j].x, yj = corners[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

/** Nearest particle of a body to (x, y) — the grab point for dragging. */
function nearestParticle(body, x, y) {
  let best = null, bd = Infinity;
  for (const p of body.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function setTool(state, id) {
  state.tool = id;
  state.springStart = null;
  const t = TOOLS.find((x) => x.id === id);
  showMessage(state, t ? `${t.name} — ${t.hint}` : '');
}

export function showMessage(state, text) {
  state.message = text;
  state.messageAt = state.world.time;
}

export function spawnAt(state, x, y) {
  const world = state.world;
  const mat = state.material;
  const tool = state.tool;
  let body = null;
  if (tool === 'ball') body = makeBall(x, y, SPAWN_SIZES.ball, mat);
  else if (tool === 'box') body = makeBox(x, y, SPAWN_SIZES.box, SPAWN_SIZES.box, mat, state.angle);
  else if (tool === 'plank') body = makeBox(x, y, SPAWN_SIZES.plank.w, SPAWN_SIZES.plank.h, mat, state.angle, { label: 'plank' });
  else if (tool === 'wheel') body = makeBall(x, y, SPAWN_SIZES.wheel, 'rubber', { wheel: true, label: 'wheel' });
  else if (tool === 'vehicle') { makeVehicle(world, x, y, mat); return; }
  else if (tool === 'rope') { makeRope(world, x, y, 8, 16); return; }
  else if (tool === 'bomb') body = makeBomb(x, y);
  if (!body) return;
  body.bornAt = world.time;
  world.addBody(body);
  return body;
}

export function pointerDown(state, x, y) {
  const world = state.world;
  if (state.tool === 'spring') {
    if (!state.springStart) { state.springStart = { x, y }; showMessage(state, 'Spring: click the second point'); return; }
    makeSpring(world, state.springStart.x, state.springStart.y, x, y);
    state.springStart = null;
    showMessage(state, 'Spring joined');
    return;
  }
  if (state.tool === 'pin') {
    const b = bodyAt(state, x, y);
    if (b) {
      if (b.pinned) { b.unpinAll(1 / 8); showMessage(state, 'Unpinned'); }
      else { b.pinAll(); showMessage(state, 'Pinned in place'); }
    }
    return;
  }
  if (state.tool === 'delete') {
    const b = bodyAt(state, x, y);
    if (b) {
      // Remove ropes/springs attached to it too.
      world.removeBody(b);
      showMessage(state, 'Removed');
    }
    return;
  }
  if (state.tool === 'move') {
    const b = bodyAt(state, x, y);
    if (b) {
      const p = nearestParticle(b, x, y);
      state.drag = { particle: p, body: b, x, y, moved: 0 };
      return;
    }
    return;
  }
  // Spawn tools place a part on click.
  spawnAt(state, x, y);
}

export function pointerMove(state, x, y) {
  if (state.drag) {
    state.drag.x = x;
    state.drag.y = y;
    state.drag.moved++;
  } else {
    state.hover = bodyAt(state, x, y);
  }
}

export function pointerUp(state) {
  state.drag = null;
}

/** Pull the dragged particle toward the pointer each physics step (throw on release). */
export function applyDrag(state) {
  const d = state.drag;
  if (!d) return;
  const p = d.particle;
  if (p.pinned) return;
  p.x += (d.x - p.x) * 0.35;
  p.y += (d.y - p.y) * 0.35;
}

/** A bomb that is armed blows up: blast, particles, shake, sound event. */
export function updateBombs(state) {
  const world = state.world;
  for (const b of [...world.bodies]) {
    if (b.label !== 'bomb' || b.exploded || b.fuse === null) continue;
    b.fuse -= 1 / 60;
    if (b.fuse <= 0) {
      b.exploded = true;
      const c = b.center();
      world.explode(c.x, c.y, 200, 26);
      state.explosions.push({ x: c.x, y: c.y, t: 0, max: 0.45 });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const sp = 120 + (i % 5) * 60;
        state.dust.push({ x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t: 0, life: 0.7, size: 3 + (i % 4), color: i % 3 === 0 ? '#ff9a3c' : '#5a5a5a' });
      }
      world.removeBody(b);
    }
  }
}

export function toggleGravity(state) {
  state.gravityFlipped = !state.gravityFlipped;
  state.world.gravity.y = state.gravityFlipped ? -1500 : 1500;
  showMessage(state, state.gravityFlipped ? 'Gravity flipped — everything falls up!' : 'Gravity back to normal');
}

export function toggleWind(state) {
  state.windOn = !state.windOn;
  state.world.wind = state.windOn ? 1 : 0;
  showMessage(state, state.windOn ? 'Wind blowing right — click again to stop' : 'Wind stopped');
}

export function cycleWind(state) {
  // Wind button cycles: off -> right -> left -> off.
  if (!state.windOn) { state.windOn = true; state.world.wind = 1; showMessage(state, 'Wind blowing right'); }
  else if (state.world.wind > 0) { state.world.wind = -1; showMessage(state, 'Wind blowing left'); }
  else { state.windOn = false; state.world.wind = 0; showMessage(state, 'Wind stopped'); }
}

export { Constraint };
