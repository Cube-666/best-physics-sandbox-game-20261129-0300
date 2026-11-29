// Tumbleyard physics engine — written from scratch for this entry.
// Verlet particles + distance constraints. Bodies are circles (one particle)
// or boxes (four corner particles with edge + diagonal constraints).
// Collision: particle-vs-segment for box edges and static segments,
// circle-vs-circle for round bodies, plus floor and walls.

export const DT = 1 / 60;

let nextBodyId = 1;

/** A point mass. invMass 0 means pinned in place. */
export class Particle {
  constructor(x, y, invMass, radius = 2) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.invMass = invMass;
    this.radius = radius;
    this.pinned = invMass === 0;
  }
  get vx() { return this.x - this.px; }
  get vy() { return this.y - this.py; }
  pin() { this.pinned = true; this.invMass = 0; this.px = this.x; this.py = this.y; }
  unpin(invMass) { this.pinned = false; this.invMass = invMass; }
}

/** Keeps two particles at a fixed distance. stiffness 1 = rigid, <1 = soft (spring). */
export class Constraint {
  constructor(a, b, rest, stiffness = 1) {
    this.a = a;
    this.b = b;
    this.rest = rest;
    this.stiffness = stiffness;
    this.strain = 0;
  }
  solve() {
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const d = Math.hypot(dx, dy);
    if (d === 0) { this.strain = 0; return; }
    const diff = (d - this.rest) / d;
    this.strain = Math.abs(d - this.rest) / this.rest;
    const w = this.a.invMass + this.b.invMass;
    if (w === 0) return;
    const k = this.stiffness * diff;
    const ax = dx * k * (this.a.invMass / w);
    const ay = dy * k * (this.a.invMass / w);
    const bx = dx * k * (this.b.invMass / w);
    const by = dy * k * (this.b.invMass / w);
    this.a.x += ax; this.a.y += ay;
    this.b.x -= bx; this.b.y -= by;
  }
}

/** A physical object: a circle body or a box body built from particles. */
export class Body {
  constructor(kind, particles, material, opts = {}) {
    this.id = nextBodyId++;
    this.kind = kind; // 'circle' | 'box'
    this.particles = particles;
    for (const p of particles) p.body = this;
    this.material = material;
    this.constraints = [];
    this.radius = opts.radius || 0; // circles
    this.w = opts.w || 0; // boxes
    this.h = opts.h || 0;
    this.label = opts.label || kind;
    this.dead = false;
    this.maxStrain = 0;
    this.angle = 0;
    this.marker = opts.marker || null; // extra particle showing rotation (wheels)
    this.fuse = opts.fuse ?? null; // seconds left for bombs
    this.exploded = false;
    this.bornAt = 0;
    this.trail = []; // recent centers, for motion trails
  }
  center() {
    let x = 0, y = 0;
    for (const p of this.particles) { x += p.x; y += p.y; }
    const n = this.particles.length;
    return { x: x / n, y: y / n };
  }
  // Box corner positions in order: TL, TR, BR, BL.
  corners() { return this.particles.map((p) => ({ x: p.x, y: p.y })); }
  /** Edge endpoint pairs as the live particles, not copies — the
   *  two-way edge collision moves the endpoints, so it needs the real
   *  particle objects. */
  edges() {
    const p = this.particles;
    return [[p[0], p[1]], [p[1], p[2]], [p[2], p[3]], [p[3], p[0]]];
  }
  topY() {
    let m = Infinity;
    for (const p of this.particles) m = Math.min(m, p.y);
    return m;
  }
  pinAll() { for (const p of this.particles) p.pin(); }
  unpinAll(invMass) { for (const p of this.particles) p.unpin(invMass); }
  get pinned() { return this.particles.every((p) => p.pinned); }
}

/** A static line segment (floor, platform, ramp, goal post). */
export class Segment {
  constructor(x1, y1, x2, y2, opts = {}) {
    this.x1 = x1; this.y1 = y1; this.x2 = x2; this.y2 = y2;
    this.thick = opts.thick ?? 10;
    this.kind = opts.kind || 'ground'; // ground | platform | ramp | goal | pivot
    this.color = opts.color || '#5b4632';
  }
}

export class World {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.bodies = [];
    this.constraints = []; // free constraints (ropes, springs, axles)
    this.segments = [];
    this.gravity = { x: 0, y: 1500 }; // px/s^2
    this.wind = 0; // -1..1, horizontal accel factor
    this.airDamping = 0.999;
    this.time = 0;
    this.shake = 0;
    this.events = []; // {type, x, y, power} collision sounds etc.
  }

  addBody(b) { this.bodies.push(b); return b; }
  removeBody(b) {
    b.dead = true;
    this.bodies = this.bodies.filter((x) => x !== b);
    this.constraints = this.constraints.filter((c) => !b.particles.includes(c.a) && !b.particles.includes(c.b));
  }
  addSegment(s) { this.segments.push(s); return s; }
  clearSegments(kind) {
    if (kind) this.segments = this.segments.filter((s) => s.kind !== kind);
    else this.segments = [];
  }

  step() {
    this.stepCount = (this.stepCount ?? 0) + 1;
    // Snapshot each particle's velocity at the start of the step. The
    // collision filters below must use this, not the live (x - px):
    // positional pushes made during the step move particles without
    // moving their previous positions, so the live difference points
    // the wrong way after a push and a resting contact would be skipped.
    for (const b of this.bodies) {
      for (const p of b.particles) {
        p.svx = p.x - p.px;
        p.svy = p.y - p.py;
      }
    }
    const dt2 = DT * DT;
    const gx = (this.gravity.x + this.wind * 420) * dt2;
    const gy = this.gravity.y * dt2;
    // Integrate all particles (verlet).
    for (const b of this.bodies) {
      for (const p of b.particles) {
        if (p.pinned) { p.px = p.x; p.py = p.y; continue; }
        const vx = (p.x - p.px) * this.airDamping;
        const vy = (p.y - p.py) * this.airDamping;
        p.px = p.x; p.py = p.y;
        p.x += vx + gx;
        p.y += vy + gy;
      }
    }
    // Solve constraints + collisions, several passes for stable stacking.
    for (let pass = 0; pass < 5; pass++) {
      for (const b of this.bodies) for (const c of b.constraints) c.solve();
      for (const c of this.constraints) c.solve();
      this.collide();
    }
    for (const b of this.bodies) for (const c of b.constraints) c.solve();
    for (const c of this.constraints) c.solve();
    this.collide();
    // Track strain + wheel angles + trails.
    for (const b of this.bodies) {
      let s = 0;
      for (const c of b.constraints) s = Math.max(s, c.strain);
      b.maxStrain = s;
      if (b.marker) {
        const c = b.center();
        b.angle = Math.atan2(b.marker.y - c.y, b.marker.x - c.x);
      } else if (b.kind === 'box' && b.particles.length >= 2) {
        const a = b.particles[0], d = b.particles[1];
        b.angle = Math.atan2(d.y - a.y, d.x - a.x);
      }
      const c = b.center();
      b.trail.push({ x: c.x, y: c.y });
      if (b.trail.length > 14) b.trail.shift();
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.6);
    this.time += DT;
  }

  collide() {
    // Bodies joined by a free constraint (axles, ropes, springs) never
    // collide with each other: a wheel overlaps its own chassis by design,
    // and colliding them would blow the joint apart.
    const linked = new Set();
    for (const c of this.constraints) {
      const a = c.a.body, b = c.b.body;
      if (a && b && a !== b) linked.add(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`);
    }
    // Particle vs bounds + static segments (ghost particles, like a
    // wheel's rotation marker, never collide: they ride inside a body).
    for (const b of this.bodies) {
      for (const p of b.particles) {
        if (p.ghost) continue;
        const r = b.kind === 'circle' ? b.radius : p.radius;
        this.collideParticleBounds(p, r, b.material);
        for (const s of this.segments) this.collideParticleSegment(p, r, s, b.material);
      }
    }
    // Body vs body: particle-vs-edge and circle-vs-circle.
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (linked.has(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`)) continue;
        this.collideBodies(a, b);
      }
    }
  }

  collideParticleBounds(p, r, mat) {
    const rest = mat.restitution;
    if (p.x < r) { this.bounceAxis(p, 'x', r, rest); }
    if (p.x > this.width - r) { this.bounceAxis(p, 'x', this.width - r, rest); }
    if (p.y < r) { this.bounceAxis(p, 'y', r, rest); }
    if (p.y > this.height - r) { this.bounceAxis(p, 'y', this.height - r, rest); }
  }

  bounceAxis(p, axis, at, rest) {
    const v = axis === 'x' ? p.x - p.px : p.y - p.py;
    if (axis === 'x') { p.x = at; p.px = p.x + v * rest; }
    else { p.y = at; p.py = p.y + v * rest; }
    // Friction: damp the other axis a little on a hard hit.
    if (Math.abs(v) > 6) {
      if (axis === 'x') p.py = p.y - (p.y - p.py) * 0.92;
      else p.px = p.x - (p.x - p.px) * 0.92;
    }
    if (Math.abs(v) > 9) this.events.push({ type: 'thud', x: p.x, y: p.y, power: Math.min(1, Math.abs(v) / 22) });
  }

  collideParticleSegment(p, r, s, mat) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return;
    if (p.invMass === 0) return;
    const len = Math.sqrt(len2);
    // One of the segment line's two normals (for the floor and ramps this
    // is the upper side). The particle belongs on the side its previous
    // position was on — that side is recovered even after a hard hit or a
    // constraint solve dragged it under the line.
    const n0x = dy / len, n0y = -dx / len;
    const sideOf = (x, y) => {
      const sd = (x - s.x1) * n0x + (y - s.y1) * n0y;
      return sd > 0.25 ? 1 : sd < -0.25 ? -1 : 0;
    };
    let side = sideOf(p.px, p.py);
    if (side === 0) {
      // Previous position exactly on the line: it came from the n0 side
      // (up for the floor, out for a box edge). Do NOT infer the side
      // from the velocity: positional pushes made during this step move
      // the particle without moving its previous position, so the
      // apparent velocity points the wrong way after a push.
      side = 1;
    }
    // Only resolve a segment the particle is actually moving toward
    // (step-start velocity — the live difference is corrupted by pushes
    // made earlier in this step).
    const vn = p.svx * n0x + p.svy * n0y;
    if (vn >= 0) return;
    const closest = (x, y) => {
      let t = ((x - s.x1) * dx + (y - s.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      return { x: s.x1 + dx * t, y: s.y1 + dy * t };
    };
    const c = closest(p.x, p.y);
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    const minD = r + s.thick / 2;
    if (d >= minD) {
      // Out of reach — unless it ended up on the wrong side of the line
      // after coming from the right side (a corner dragged under the
      // floor by a stack). Then it is pushed back, not left underneath.
      if (sideOf(p.x, p.y) === -1 && side === 1) {
        p.x = c.x + n0x * minD;
        p.y = c.y + n0y * minD;
        this.bounceOff(p, n0x, n0y, mat);
      }
      return;
    }
    // Push to minD on the side it came from, whatever side it is on now.
    p.x = c.x + n0x * side * minD;
    p.y = c.y + n0y * side * minD;
    this.bounceOff(p, n0x * side, n0y * side, mat);
  }

  /** Reflect a particle's velocity off a surface with normal (mx, my).
   *  Uses the step-start velocity (p.svx/p.svy): the live difference is
   *  corrupted by the positional push that just moved this particle, and
   *  reflecting that reads the push itself as incoming velocity.
   *  Friction is applied at most once per step per particle: bounceOff
   *  runs in every solver pass, and applying friction in all 5 passes
   *  brakes a rolling wheel to a halt in a few steps. */
  bounceOff(p, mx, my, mat) {
    const vx = p.svx ?? (p.x - p.px), vy = p.svy ?? (p.y - p.py);
    const vn = vx * mx + vy * my;
    if (vn >= 0) return;
    const rest = mat.restitution;
    let nvx = vx - mx * vn * (1 + rest);
    let nvy = vy - my * vn * (1 + rest);
    // Friction damps the tangential part of the velocity.
    const tx = -my, ty = mx;
    const vt = nvx * tx + nvy * ty;
    const vn2 = nvx * mx + nvy * my;
    if (p.frictionStep !== this.stepCount) {
      const f = 1 - mat.friction * 0.12;
      nvx = mx * vn2 + tx * vt * f;
      nvy = my * vn2 + ty * vt * f;
      p.frictionStep = this.stepCount;
    } else {
      nvx = mx * vn2 + tx * vt;
      nvy = my * vn2 + ty * vt;
    }
    p.px = p.x - nvx;
    p.py = p.y - nvy;
    if (-vn > 9) this.events.push({ type: 'thud', x: p.x, y: p.y, power: Math.min(1, -vn / 22) });
  }

  collideBodies(a, b) {
    // Circle vs circle.
    if (a.kind === 'circle' && b.kind === 'circle') {
      const pa = a.particles[0], pb = b.particles[0];
      this.collideParticlePair(pa, a.radius, pb, b.radius, a.material, b.material);
      return;
    }
    // A particle that ended up INSIDE the other body is pushed out along
    // the shortest exit. Edge-only contact cannot catch this: once a
    // corner sinks past an edge's 2px reach it is out of range and would
    // fall straight through the box. Gated on actually being inside the
    // box (not just past one edge's line), or two boxes push each other
    // apart by passing through one another.
    if (b.kind === 'box') for (const p of a.particles) { if (!p.ghost) this.pushOutOfBox(p, a.kind === 'circle' ? a.radius : p.radius, b, a.material); }
    if (a.kind === 'box') for (const p of b.particles) { if (!p.ghost) this.pushOutOfBox(p, b.kind === 'circle' ? b.radius : p.radius, a, b.material); }
    // Every particle of one body against every edge of the other.
    for (const p of a.particles) {
      if (p.ghost) continue;
      const r = a.kind === 'circle' ? a.radius : p.radius;
      if (b.kind === 'circle') {
        this.collideParticlePair(p, r, b.particles[0], b.radius, a.material, b.material);
      } else {
        for (const [e1, e2] of b.edges()) this.collideParticleEdge(p, r, e1, e2, a.material, b.material);
      }
    }
    for (const p of b.particles) {
      if (p.ghost) continue;
      const r = b.kind === 'circle' ? b.radius : p.radius;
      if (a.kind === 'circle') {
        this.collideParticlePair(p, r, a.particles[0], a.radius, b.material, a.material);
      } else {
        for (const [e1, e2] of a.edges()) this.collideParticleEdge(p, r, e1, e2, b.material, a.material);
      }
    }
  }

  collideParticlePair(pa, ra, pb, rb, ma, mb) {
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    const d = Math.hypot(dx, dy);
    const minD = ra + rb;
    if (d >= minD || d === 0) return;
    const nx = dx / d, ny = dy / d;
    const push = minD - d;
    const w = pa.invMass + pb.invMass;
    if (w === 0) return;
    // The bounce impulse MUST use the step-start velocities (p.svx/p.svy),
    // not the live (x - px): positional pushes made earlier in this step
    // move particles without moving their previous positions, so the live
    // difference reads the pushes themselves as approach velocity, and
    // over the solver's passes that feeds energy back in until stacked
    // boxes launch each other.
    const rest = Math.max(ma.restitution, mb.restitution);
    const rvx = (pb.svx ?? (pb.x - pb.px)) - (pa.svx ?? (pa.x - pa.px));
    const rvy = (pb.svy ?? (pb.y - pb.py)) - (pa.svy ?? (pa.y - pa.py));
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const j = -(1 + rest) * vn / w;
      pa.px = pa.x - ((pa.x - pa.px) + nx * j * pa.invMass);
      pa.py = pa.y - ((pa.y - pa.py) + ny * j * pa.invMass);
      pb.px = pb.x - ((pb.x - pb.px) - nx * j * pb.invMass);
      pb.py = pb.y - ((pb.y - pb.py) - ny * j * pb.invMass);
      if (-vn > 10) this.events.push({ type: 'thud', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, power: Math.min(1, -vn / 24) });
    }
    pa.x -= nx * push * (pa.invMass / w);
    pa.y -= ny * push * (pa.invMass / w);
    pb.x += nx * push * (pb.invMass / w);
    pb.y += ny * push * (pb.invMass / w);
  }

  collideParticleEdge(p, r, e1, e2, matP, matE) {
    const dx = e2.x - e1.x, dy = e2.y - e1.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return;
    if (p.invMass === 0) return;
    const len = Math.sqrt(len2);
    // The edge line's OUTWARD normal (corners are ordered TL, TR, BR,
    // BL, so for the top edge this points up, out of the box). A particle
    // touching a box always belongs outside it, so the push is along this
    // normal — never along the side the particle happened to be on last
    // step, or two overlapping boxes push each other apart by passing
    // straight through one another.
    const n0x = dy / len, n0y = -dx / len;
    // No moving-toward filter here. It was added to stop the side edge
    // from shoving a resting corner sideways, but with the always-outward
    // normal the side edge cannot do that (a corner resting on the top
    // edge is exactly r from the side edge's closest point, so d >= r
    // returns). The filter instead broke the top-edge contact: a push
    // leaves the corner with an apparent upward velocity, so the filter
    // saw it moving away and skipped the contact, and the stack slowly
    // sank.
    let t = ((p.x - e1.x) * dx + (p.y - e1.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = e1.x + dx * t, cy = e1.y + dy * t;
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d >= r) return;
    // Push to r outside the box along the outward normal. One-way: the
    // edge is treated as a wall the particle cannot cross. (A two-way
    // push that also moves the edge's endpoints was tried and made
    // stacks explode — the mutual pushing feeds back through the shape
    // constraints. Wide planks on narrow boxes are avoided instead.)
    p.x = cx + n0x * r;
    p.y = cy + n0y * r;
    this.bounceOff(p, n0x, n0y, matP);
  }

  /** Push a particle out of a box it is inside, along the shortest exit.
   *  An edge the particle already sits on (within half a pixel of its
   *  line) does not count as an exit: a stacked corner sits exactly on
   *  the side edge's line, and counting it would shove the corner
   *  sideways instead of up out of the box it sank into. */
  pushOutOfBox(p, r, box, mat) {
    const c = box.corners();
    if (!pointInQuad(p.x, p.y, c)) return;
    let best = null;
    for (let i = 0; i < 4; i++) {
      const e1 = c[i], e2 = c[(i + 1) % 4];
      const dx = e2.x - e1.x, dy = e2.y - e1.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) continue;
      // Outward normal of this edge (corners are ordered TL, TR, BR, BL).
      const ox = dy / len, oy = -dx / len;
      const sd = (p.x - e1.x) * ox + (p.y - e1.y) * oy; // negative inside
      if (sd > -0.5) continue; // already on (or outside) this edge's line
      const exit = -sd + r;
      if (best === null || exit < best.exit) best = { exit, ox, oy };
    }
    if (!best) return;
    p.x += best.ox * best.exit;
    p.y += best.oy * best.exit;
    this.bounceOff(p, best.ox, best.oy, mat);
  }

  // Radial blast: push every particle away from (x, y).
  explode(x, y, radius, power) {
    for (const b of this.bodies) {
      for (const p of b.particles) {
        if (p.pinned) continue;
        const dx = p.x - x, dy = p.y - y;
        const d = Math.hypot(dx, dy);
        if (d > radius || d === 0) continue;
        const f = (1 - d / radius) * power;
        const nx = dx / d, ny = dy / d;
        p.px -= nx * f; p.py -= ny * f;
      }
    }
    this.shake = Math.max(this.shake, 16);
    this.events.push({ type: 'explosion', x, y, power: 1 });
  }
}

/** Whether (x, y) is inside the quad given by four {x, y} corners. */
function pointInQuad(x, y, corners) {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const xi = corners[i].x, yi = corners[i].y;
    const xj = corners[j].x, yj = corners[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

/** Deterministic RNG (mulberry32) for poses and effects that must reproduce. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
