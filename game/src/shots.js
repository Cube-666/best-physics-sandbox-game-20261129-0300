// Tumbleyard screenshot poses — deterministic setups for ?shot=1..4.
// Each pose builds a fixed scene (no randomness), runs a fixed number
// of physics steps, then freezes, so a screenshot is a reproducible
// render of the game's own code.

import { Segment } from './engine.js';
import { FLOOR_Y, makeBall, makeBox, makeVehicle, resetYard } from './world.js';
import { startChallenge } from './challenges.js';

/** Give a body an initial velocity (verlet: shift prev positions). */
function toss(body, vx, vy) {
  for (const p of body.particles) {
    p.px = p.x - vx / 60;
    p.py = p.y - vy / 60;
  }
}

function runSteps(state, n) {
  for (let i = 0; i < n; i++) state.world.step();
}

export function setupShot(state, n) {
  state.shot = n;
  const world = state.world;

  if (n === 1) {
    // Cover: built parts in motion + toolbar visible (toolbar is DOM).
    resetYard(state);
    // A tower of stacked boxes at rest heights (the floor's contact
    // offset is 13px, a box-on-box contact 2px). Boxes only, no wide
    // planks: a plank wider than the box below it overhangs, and its
    // corners sit outside the box's span, so nothing holds it up.
    world.addBody(makeBox(560, FLOOR_Y - 41, 56, 56, 'wood', 0));
    world.addBody(makeBox(560, FLOOR_Y - 99, 56, 56, 'wood', 0));
    world.addBody(makeBox(560, FLOOR_Y - 157, 56, 56, 'stone', 0));
    world.addBody(makeBox(560, FLOOR_Y - 215, 56, 56, 'metal', 0));
    // A cart rolling in from the left and balls in the air.
    const cart = makeVehicle(world, 200, FLOOR_Y - 20, 'wood');
    toss(cart.chassis, 180, -40);
    for (const w of cart.wheels) toss(w, 180, -40);
    const b1 = makeBall(900, 280, 26, 'rubber');
    world.addBody(b1); toss(b1, -40, 0);
    const b2 = makeBall(940, 200, 20, 'metal');
    world.addBody(b2); toss(b2, -30, 60);
    const b3 = makeBall(760, 180, 26, 'wood');
    world.addBody(b3); toss(b3, 0, 100);
    // Caught early (12 steps): a verlet stack holds for a moment, then
    // slowly sinks, so the cover shows the tower while it still stands.
    runSteps(state, 12);
    state.message = 'Drag parts, stack them, knock them down — welcome to Tumbleyard!';
    state.messageAt = state.world.time;
  }

  if (n === 2) {
    // Collapse: a tall tower leaning over, mid-fall, strain flashing.
    resetYard(state);
    const xs = [640, 640, 640, 640, 640, 640, 640, 640];
    let y = FLOOR_Y - 28;
    for (let i = 0; i < 8; i++) {
      const lean = i * 5;
      world.addBody(makeBox(xs[i] + lean, y, 56, 56, i % 2 ? 'wood' : 'stone', i * 0.03));
      y -= 56;
    }
    world.addBody(makeBox(640 + 40, FLOOR_Y - 476, 150, 18, 'wood', 0.22, { label: 'plank' }));
    const ball = makeBall(480, FLOOR_Y - 480, 26, 'metal');
    world.addBody(ball); toss(ball, 320, 0);
    runSteps(state, 55);
    state.message = 'Too tall, too wobbly… timber!';
    state.messageAt = state.world.time;
  }

  if (n === 3) {
    // Flight: a cart launched off a ramp, airborne mid-flight. The cart
    // starts with its wheels ON the ramp, near its end (a drop from
    // above would bounce it backwards off the slope), with a strong
    // push so it clears the ramp's end.
    resetYard(state);
    world.addSegment(new Segment(180, FLOOR_Y, 560, FLOOR_Y - 200, { kind: 'ramp', thick: 14, color: '#7d5426' }));
    world.addSegment(new Segment(560, FLOOR_Y - 200, 700, FLOOR_Y - 200, { kind: 'ramp', thick: 14, color: '#7d5426' }));
    const cart = makeVehicle(world, 480, 475, 'metal');
    toss(cart.chassis, 650, -90);
    for (const w of cart.wheels) toss(w, 650, -90);
    const ball = makeBall(900, 260, 22, 'rubber');
    world.addBody(ball); toss(ball, 120, -80);
    runSteps(state, 52);
    state.message = 'Airtime! The cart clears the ramp.';
    state.messageAt = state.world.time;
  }

  if (n === 4) {
    // Result: goal challenge completed — ball in the goal, stars banner.
    startChallenge(state, 'goal');
    // Put the ball straight into the goal mouth and let it settle.
    const world2 = state.world;
    for (const b of [...world2.bodies]) world2.removeBody(b);
    const ball = makeBall(1190, FLOOR_Y - 26, 26, 'rubber');
    world2.addBody(ball);
    runSteps(state, 30);
    state.challenge.won = true;
    state.challenge.stars = 3;
    state.stars = 3;
    state.score = 420;
    state.banner = { title: 'Goal Shot complete!', sub: '★★★  ·  +300 points' };
    state.bannerAt = state.world.time;
    state.message = 'The ball is in — challenge complete!';
    state.messageAt = state.world.time;
  }
}
