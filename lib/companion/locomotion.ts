/**
 * How the pup moves, by simple real-world rules (pure maths, no DOM, so it can be tested):
 *
 * - The page is the floor it walks on: it can go anywhere on it, in any direction.
 * - It speeds up and slows down gradually (acceleration and braking limits), and brakes in time to
 *   stop where it is going instead of overshooting.
 * - Its gait follows its speed, like a real dog: walk → trot → gallop.
 * - To go the other way it first slows to a stop, then turns around, then sets off.
 * - A jump (to paw at something, or for joy) is a real jump: a crouch, a launch, an arc under
 *   gravity, and a landing that absorbs the impact.
 */

export type Gait = "walk" | "trot" | "gallop";

/** Speeds in px/s for a ~170 px pup: a brisk walk, a trot, a gallop. */
export const GAITS: Record<Gait, { speed: number; accel: number }> = {
  walk: { speed: 210, accel: 560 },
  trot: { speed: 430, accel: 980 },
  gallop: { speed: 700, accel: 1450 },
};
/** Distance covered by one full leg cycle at each gait (longer strides when faster). */
const STRIDE: Record<Gait, number> = { walk: 128, trot: 205, gallop: 300 };
/** Braking deceleration, px/s². */
const BRAKE = 1150;
/** Gravity, px/s² (stylised for the pup's size, so a jump reads as a real jump). */
export const GRAVITY = 2600;

export type Phase = "ground" | "turn" | "crouch" | "air" | "land";

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  phase: Phase;
  /** Seconds left in the current turn, crouch or landing. */
  timer: number;
  /** The jump being made (or about to be): where it lands and how high it goes. */
  jump: { toX: number; toY: number; height: number } | null;
  /** Leg-cycle position, advanced by distance travelled, so the feet never slide. */
  stride: number;
  /** The gait the legs show right now (from the actual speed). */
  gait: Gait;
  /** True from the moment it arrives until it is sent somewhere else. */
  settled: boolean;
}

export interface Goal {
  x: number;
  y: number;
  /** The fastest gait this trip may use. */
  gait: Gait;
}

export function newBody(x: number, y: number, facing: 1 | -1): Body {
  return { x, y, vx: 0, vy: 0, facing, phase: "ground", timer: 0, jump: null, stride: 0, gait: "walk", settled: false };
}

/** Jump straight up and back down where it stands (to paw at something above). */
export function hopInPlace(b: Body, height: number) {
  if (b.phase === "air" || b.phase === "crouch") return;
  b.jump = { toX: b.x, toY: b.y, height };
  b.phase = "crouch";
  b.timer = 0.16;
}

const TURN_SECS = 0.34;
export const CROUCH_SECS = 0.17;
export const LAND_SECS = 0.22;

/** The gait the legs use at a given speed. */
export function gaitForSpeed(speed: number): Gait {
  const s = Math.abs(speed);
  return s > 540 ? "gallop" : s > 300 ? "trot" : "walk";
}

/** Advance the body by `dt` seconds toward the goal. Returns "arrived" on the frame it comes to rest there. */
export function stepBody(b: Body, goal: Goal, dt: number): "arrived" | null {
  const wasSettled = b.settled;
  switch (b.phase) {
    case "air": {
      const j = b.jump!;
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.vy > 0 && b.y >= j.toY) {
        b.y = j.toY;
        b.x = j.toX;
        b.vy = 0;
        b.vx *= 0.25; // the legs absorb most of the momentum
        b.phase = "land";
        b.timer = LAND_SECS;
        b.jump = null;
      }
      break;
    }
    case "land":
    case "turn": {
      b.vx = approach(b.vx, 0, BRAKE * 1.6 * dt);
      if (b.phase === "turn") b.vy = approach(b.vy, 0, BRAKE * 1.6 * dt);
      b.x += b.vx * dt;
      b.y += b.phase === "turn" ? b.vy * dt : 0;
      b.timer -= dt;
      if (b.timer <= 0) b.phase = "ground";
      break;
    }
    case "crouch": {
      // Anticipation: it stops and sinks down before springing up.
      b.vx = approach(b.vx, 0, BRAKE * 2 * dt);
      b.vy = approach(b.vy, 0, BRAKE * 2 * dt);
      b.x += b.vx * dt;
      b.timer -= dt;
      if (b.timer <= 0) launch(b);
      break;
    }
    case "ground": {
      // The page is the floor it walks on: it can go anywhere on it, in any direction.
      const dx = goal.x - b.x;
      const dy = goal.y - b.y;
      const d = Math.hypot(dx, dy);
      const speed = Math.hypot(b.vx, b.vy);
      if (d < 2 && speed < 12) {
        b.vx = 0;
        b.vy = 0;
        b.x = goal.x;
        b.y = goal.y;
        b.settled = true;
        break;
      }
      b.settled = false;
      const ux = dx / d;
      const uy = dy / d;
      const side = (Math.sign(dx) || b.facing) as 1 | -1;
      // Going back the way it came: brake to a stop first.
      if (speed > 10 && b.vx * ux + b.vy * uy < 0) {
        const k = Math.max(0, speed - BRAKE * dt) / speed;
        b.vx *= k;
        b.vy *= k;
      } else if (side !== b.facing && Math.abs(dx) > 26) {
        // Has to face the other way: slow to a stop, then turn around, then set off.
        if (speed < 10) {
          startTurn(b, side);
          break;
        }
        const k = Math.max(0, speed - BRAKE * dt) / speed;
        b.vx *= k;
        b.vy *= k;
      } else {
        const g = GAITS[goal.gait];
        // Never faster than it can still brake from before the stop.
        const cap = Math.min(g.speed, Math.sqrt(2 * BRAKE * 0.85 * d) + 8);
        const wx = ux * cap - b.vx;
        const wy = uy * cap - b.vy;
        const want = Math.hypot(wx, wy);
        const rate = (cap > speed ? g.accel : BRAKE) * dt;
        if (want > 0) {
          const k = Math.min(1, rate / want);
          b.vx += wx * k;
          b.vy += wy * k;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // Never step past the spot it is heading for.
      if ((goal.x - b.x) * ux + (goal.y - b.y) * uy < 0) {
        b.x = goal.x;
        b.y = goal.y;
        b.vx = 0;
        b.vy = 0;
      }
      break;
    }
  }
  const moved = Math.hypot(b.vx, b.phase === "air" ? 0 : b.vy);
  b.gait = gaitForSpeed(moved);
  b.stride += (moved * dt) / STRIDE[b.gait];
  return !wasSettled && b.settled ? "arrived" : null;
}


function startTurn(b: Body, dir: 1 | -1) {
  b.facing = dir;
  b.phase = "turn";
  b.timer = TURN_SECS;
}

/** Ballistic jump: rise to `height` above the take-off point, come down on the landing spot. */
function launch(b: Body) {
  const j = b.jump!;
  const apexY = Math.min(b.y, j.toY) - Math.max(30, j.height - Math.max(0, b.y - j.toY));
  const rise = Math.max(10, b.y - apexY);
  const fall = Math.max(10, j.toY - apexY);
  const vy0 = -Math.sqrt(2 * GRAVITY * rise);
  const t = Math.sqrt((2 * rise) / GRAVITY) + Math.sqrt((2 * fall) / GRAVITY);
  b.vy = vy0;
  b.vx = (j.toX - b.x) / t;
  if (Math.abs(b.vx) > 1) b.facing = (Math.sign(b.vx) as 1 | -1);
  b.phase = "air";
  b.settled = false;
}

function approach(v: number, target: number, maxStep: number) {
  return v < target ? Math.min(target, v + maxStep) : Math.max(target, v - maxStep);
}
