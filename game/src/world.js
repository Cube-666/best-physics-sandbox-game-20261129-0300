// Tumbleyard world — materials, part factories, world state.
// All geometry is created here; the engine only moves it.

import { Body, Constraint, Particle, Segment, World } from './engine.js';

export const W = 1280;
export const H = 720;
export const FLOOR_Y = 660;

export const MATERIALS = {
  wood: { name: 'Wood', density: 1.0, restitution: 0.18, friction: 0.55, fill: '#b07a3f', dark: '#7d5426', light: '#d9a55f', text: '#5d3d17' },
  metal: { name: 'Metal', density: 2.4, restitution: 0.12, friction: 0.35, fill: '#8d9aa8', dark: '#5b6673', light: '#c3cfdb', text: '#2e3742' },
  rubber: { name: 'Rubber', density: 0.9, restitution: 0.78, friction: 0.9, fill: '#c23b2e', dark: '#7e2318', light: '#e8705f', text: '#fff3e8' },
  stone: { name: 'Stone', density: 3.0, restitution: 0.04, friction: 0.8, fill: '#9a9a94', dark: '#6b6b66', light: '#c9c9c2', text: '#33332f' },
};

function particleMass(area, density, count) {
  const mass = Math.max(1, (area / 900) * density);
  return mass / count;
}

function invMassOf(area, density, count) {
  return 1 / particleMass(area, density, count);
}

/** Circle body (ball / wheel / bomb) centred at (x, y). */
export function makeBall(x, y, radius, matName, opts = {}) {
  const mat = MATERIALS[matName];
  const inv = invMassOf(Math.PI * radius * radius, mat.density, 1);
  const p = new Particle(x, y, inv, 2);
  const body = new Body('circle', [p], mat, { radius, label: opts.label || 'ball' });
  if (opts.wheel) {
    // A rim marker particle rides the wheel so render can show rotation.
    // It must be as light as the wheel centre: a heavy marker would act
    // as an anchor and tear the wheel apart. It is a ghost: it never
    // collides with anything, because it rides inside the wheel's own
    // radius — letting it hit the ground would yank the wheel around.
    const m = new Particle(x + radius * 0.62, y, inv, 2);
    m.ghost = true;
    body.marker = m;
    body.particles.push(m);
    body.constraints.push(new Constraint(p, m, radius * 0.62, 1));
  }
  if (opts.bomb) {
    body.label = 'bomb';
    body.fuse = opts.fuse ?? 3;
  }
  return body;
}

/** Box body (crate / plank / beam) centred at (x, y), rotated by angle radians. */
export function makeBox(x, y, w, h, matName, angle = 0, opts = {}) {
  const mat = MATERIALS[matName];
  const inv = invMassOf(w * h, mat.density, 4);
  const hw = w / 2, hh = h / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const at = (lx, ly) => new Particle(x + lx * cos - ly * sin, y + lx * sin + ly * cos, inv, 2);
  const pts = [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
  const body = new Body('box', pts, mat, { w, h, label: opts.label || 'box' });
  const c = (a, b, stiff = 1) => new Constraint(pts[a], pts[b], Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y), stiff);
  body.constraints.push(c(0, 1), c(1, 2), c(2, 3), c(3, 0), c(0, 2), c(1, 3));
  return body;
}

/** A rope: a chain of small particles, first end anchored to (x, y). */
export function makeRope(world, x, y, segments = 8, segLen = 16) {
  const pts = [];
  let prev = null;
  for (let i = 0; i <= segments; i++) {
    const p = new Particle(x, y + i * segLen, i === 0 ? 0 : 1 / 6, 2);
    pts.push(p);
    const body = new Body('circle', [p], MATERIALS.wood, { radius: 2, label: 'rope-link' });
    body.ropeLink = true;
    world.addBody(body);
    if (prev) world.constraints.push(new Constraint(prev, p, segLen, 1));
    prev = p;
  }
  return pts;
}

/** A spring between two points (drawn as a coil). */
export function makeSpring(world, ax, ay, bx, by, rest = null) {
  const a = new Particle(ax, ay, 1 / 8, 2);
  const b = new Particle(bx, by, 1 / 8, 2);
  const bodyA = new Body('circle', [a], MATERIALS.metal, { radius: 3, label: 'spring-end' });
  const bodyB = new Body('circle', [b], MATERIALS.metal, { radius: 3, label: 'spring-end' });
  bodyA.springEnd = true; bodyB.springEnd = true;
  world.addBody(bodyA); world.addBody(bodyB);
  const r = rest ?? Math.hypot(bx - ax, by - ay);
  const c = new Constraint(a, b, r, 0.25);
  c.spring = true;
  world.constraints.push(c);
  return { a, b, c };
}

/** A little two-wheel vehicle: chassis box + two wheels on axle constraints. */
export function makeVehicle(world, x, y, matName = 'wood') {
  const chassis = makeBox(x, y - 26, 110, 22, matName, 0, { label: 'vehicle' });
  world.addBody(chassis);
  const wheels = [];
  for (const dx of [-38, 38]) {
    const wheel = makeBall(x + dx, y, 20, 'rubber', { wheel: true, label: 'wheel' });
    world.addBody(wheel);
    wheels.push(wheel);
    // Axle: wheel centre tied to the chassis corner above it, at its true
    // resting distance (a wrong rest length would shove the cart apart).
    const anchor = chassis.particles[dx < 0 ? 3 : 2];
    const rest = Math.hypot(wheel.particles[0].x - anchor.x, wheel.particles[0].y - anchor.y);
    world.constraints.push(new Constraint(wheel.particles[0], anchor, rest, 0.9));
  }
  return { chassis, wheels };
}

export function makeBomb(x, y) {
  return makeBall(x, y, 17, 'stone', { bomb: true, fuse: 3, label: 'bomb' });
}

/** Fresh world with floor, walls and a clean yard. */
export function createWorld() {
  const world = new World(W, H);
  world.addSegment(new Segment(-40, FLOOR_Y, W + 40, FLOOR_Y, { kind: 'ground', thick: 22, color: '#6b4f2a' }));
  world.addSegment(new Segment(-10, -40, -10, H + 40, { kind: 'ground', thick: 20, color: '#4a4a44' }));
  world.addSegment(new Segment(W + 10, -40, W + 10, H + 40, { kind: 'ground', thick: 20, color: '#4a4a44' }));
  return world;
}

/** The mutable game state shared by tools, challenges and rendering. */
export function createState() {
  return {
    world: createWorld(),
    mode: 'sandbox', // 'sandbox' | 'challenge'
    challenge: null, // active challenge object or null
    score: 0,
    stars: 0,
    tool: 'ball', // active toolbar tool
    material: 'wood',
    angle: 0, // placement rotation (scroll wheel)
    muted: false,
    windOn: false,
    gravityFlipped: false,
    drag: null, // {particle, px, py}
    hover: null, // body under the pointer
    message: '',
    messageAt: 0,
    explosions: [], // {x, y, t, max}
    dust: [], // {x, y, vx, vy, t, size, color}
    banner: null, // {title, sub} big centre text (challenge complete etc.)
    bannerAt: 0,
    shot: null, // 1..4 when rendering a deterministic pose
    shotSteps: 0,
  };
}

/** Remove every dynamic body and challenge segment, keep floor + walls. */
export function resetYard(state) {
  const world = state.world;
  for (const b of [...world.bodies]) world.removeBody(b);
  world.constraints = [];
  world.segments = world.segments.filter((s) => s.kind === 'ground');
  world.wind = 0;
  world.gravity.y = Math.abs(world.gravity.y);
  state.explosions = [];
  state.dust = [];
  state.drag = null;
  state.challenge = null;
  state.banner = null;
  state.gravityFlipped = false;
  state.windOn = false;
}
