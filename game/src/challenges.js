// Tumbleyard challenges — four missions with stars and score.
// Each challenge sets up its own yard, watches a win condition every
// frame, and awards 1–3 stars (faster / fewer parts = more stars).

import { Segment } from './engine.js';
import { FLOOR_Y, makeBall, makeBox, resetYard } from './world.js';

export const CHALLENGES = [
  { id: 'tower', name: 'Tower Up', desc: 'Stack crates and planks into a tower 6 blocks high.', icon: '▦' },
  { id: 'knockdown', name: 'Knockdown', desc: 'Knock the golden crate off its platform.', icon: '◎' },
  { id: 'goal', name: 'Goal Shot', desc: 'Get a ball into the goal on the right.', icon: '⚽' },
  { id: 'balance', name: 'Balance Beam', desc: 'Keep the beam level on the pivot for 3 seconds.', icon: '⚖' },
];

const BOX_H = 56;

function starsFor(partsUsed, timeSec, limits) {
  if (timeSec <= limits.fast && partsUsed <= limits.few) return 3;
  if (timeSec <= limits.mid && partsUsed <= limits.some) return 2;
  return 1;
}

export function startChallenge(state, id) {
  resetYard(state);
  state.mode = 'challenge';
  const world = state.world;
  const ch = { id, startedAt: world.time, partsUsed: 0, won: false, stars: 0, balanceTime: 0 };
  state.challenge = ch;

  if (id === 'tower') {
    ch.check = () => {
      // Highest box/plank top inside the build zone.
      let top = FLOOR_Y;
      for (const b of world.bodies) {
        if (b.kind !== 'box') continue;
        const c = b.center();
        if (c.x < 260 || c.x > 1020) continue;
        top = Math.min(top, b.topY());
      }
      const height = FLOOR_Y - top;
      ch.progress = Math.min(1, height / (6 * BOX_H));
      ch.hint = `Tower height: ${Math.floor(height / BOX_H)} / 6 blocks`;
      return height >= 6 * BOX_H - 4;
    };
    ch.limits = { fast: 45, mid: 90, few: 8, some: 14 };
    // A starter base so the player is not starting from nothing
    // (placed at rest heights: the floor's contact offset is 13px).
    world.addBody(makeBox(640, FLOOR_Y - 41, BOX_H, BOX_H, 'wood', 0));
    world.addBody(makeBox(640, FLOOR_Y - 99, BOX_H, BOX_H, 'wood', 0));
    ch.partsUsed = 2;
  }

  if (id === 'knockdown') {
    const plat = new Segment(880, 420, 1080, 420, { kind: 'platform', thick: 12, color: '#7d5426' });
    world.addSegment(plat);
    world.addSegment(new Segment(880, 420, 880, FLOOR_Y, { kind: 'platform', thick: 10, color: '#7d5426' }));
    world.addSegment(new Segment(1080, 420, 1080, FLOOR_Y, { kind: 'platform', thick: 10, color: '#7d5426' }));
    const target = makeBox(980, 420 - 28, BOX_H, BOX_H, 'metal', 0, { label: 'target' });
    target.isTarget = true;
    world.addBody(target);
    ch.target = target;
    ch.check = () => {
      const c = target.center();
      const off = c.y > 470 || c.x < 860 || c.x > 1100;
      ch.progress = off ? 1 : Math.max(0, 1 - Math.abs(c.x - 980) / 200);
      ch.hint = off ? 'Target is down!' : 'Knock the golden crate off the platform';
      return off;
    };
    ch.limits = { fast: 30, mid: 60, few: 4, some: 8 };
  }

  if (id === 'goal') {
    // Goal mouth on the right: two posts + crossbar, open on the left.
    world.addSegment(new Segment(1150, 470, 1150, FLOOR_Y, { kind: 'goal', thick: 12, color: '#e8e8e8' }));
    world.addSegment(new Segment(1150, 470, 1230, 470, { kind: 'goal', thick: 12, color: '#e8e8e8' }));
    world.addSegment(new Segment(1230, 470, 1230, FLOOR_Y, { kind: 'goal', thick: 12, color: '#e8e8e8' }));
    ch.goal = { x1: 1150, x2: 1230, y1: 470, y2: FLOOR_Y };
    // A ball to start with, plus a ramp to launch from.
    world.addSegment(new Segment(240, FLOOR_Y, 520, FLOOR_Y - 170, { kind: 'ramp', thick: 12, color: '#7d5426' }));
    world.addBody(makeBall(300, FLOOR_Y - 220, 26, 'rubber'));
    ch.partsUsed = 1;
    ch.check = () => {
      for (const b of world.bodies) {
        if (b.kind !== 'circle' || b.label === 'bomb') continue;
        const c = b.center();
        if (c.x > ch.goal.x1 + 8 && c.x < ch.goal.x2 - 8 && c.y > ch.goal.y1 + 8 && c.y < ch.goal.y2) {
          ch.progress = 1;
          ch.hint = 'GOAL!';
          return true;
        }
      }
      ch.progress = 0;
      ch.hint = 'Roll or launch a ball into the goal';
      return false;
    };
    ch.limits = { fast: 25, mid: 50, few: 3, some: 6 };
  }

  if (id === 'balance') {
    // A pivot post with a long beam resting on it.
    world.addSegment(new Segment(640, 560, 640, FLOOR_Y, { kind: 'pivot', thick: 16, color: '#7d5426' }));
    world.addSegment(new Segment(560, 560, 720, 560, { kind: 'pivot', thick: 10, color: '#7d5426' }));
    const beam = makeBox(640, 560 - 12, 320, 18, 'wood', 0, { label: 'beam' });
    world.addBody(beam);
    ch.beam = beam;
    ch.check = () => {
      const ang = Math.abs(((beam.angle + Math.PI) % (2 * Math.PI)) - Math.PI);
      const c = beam.center();
      const centred = Math.abs(c.x - 640) < 90 && c.y > 480 && c.y < 600;
      if (ang < 0.14 && centred) {
        ch.balanceTime += 1 / 60;
      } else {
        ch.balanceTime = Math.max(0, ch.balanceTime - 2 / 60);
      }
      ch.progress = Math.min(1, ch.balanceTime / 3);
      ch.hint = ch.balanceTime > 0 ? `Holding level… ${ch.balanceTime.toFixed(1)}s / 3s` : 'Balance the beam — add weight to the light side';
      return ch.balanceTime >= 3;
    };
    ch.limits = { fast: 30, mid: 60, few: 4, some: 8 };
  }

  return ch;
}

export function updateChallenge(state) {
  const ch = state.challenge;
  if (!ch || ch.won) return;
  const world = state.world;
  const timeSec = world.time - ch.startedAt;
  if (ch.check()) {
    ch.won = true;
    const parts = world.bodies.length;
    ch.stars = starsFor(Math.max(ch.partsUsed, parts), timeSec, ch.limits);
    state.stars += ch.stars;
    state.score += ch.stars * 100 + Math.max(0, 120 - Math.floor(timeSec)) * 2;
    const def = CHALLENGES.find((c) => c.id === ch.id);
    state.banner = { title: `${def.name} complete!`, sub: `${'★'.repeat(ch.stars)}${'☆'.repeat(3 - ch.stars)}  ·  +${ch.stars * 100} points` };
    state.bannerAt = world.time;
    world.events.push({ type: 'win', x: 640, y: 300, power: 1 });
  }
}

export function quitChallenge(state) {
  resetYard(state);
  state.mode = 'sandbox';
}
