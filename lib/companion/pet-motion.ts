"use client";

/**
 * A tiny bridge between the pup's physics (run by PetLayer every frame) and code that needs to know
 * where it is: the guide waits until the pup has really walked over before it taps something, and
 * the voice panel opens only once the pup has arrived beside it.
 */

export interface MotionFrame {
  /** Horizontal speed in px/s (signed). */
  vx: number;
  /** Vertical speed in px/s (negative = up the screen / rising). */
  vy: number;
  /** Walking speed in any direction, px/s. */
  speed: number;
  facing: 1 | -1;
  phase: "ground" | "turn" | "crouch" | "air" | "land";
  /** 0..1 progress through the current crouch or landing. */
  phaseT: number;
  gait: "walk" | "trot" | "gallop";
  /** Leg-cycle position (cycles), driven by distance travelled. */
  stride: number;
}

export const petMotion = {
  /** True while the pup stands at the spot it was last sent to. */
  atGoal: true,
  /** Goes up by one every time the pup is sent somewhere new. */
  goalVersion: 0,
  frame: { vx: 0, vy: 0, speed: 0, facing: -1, phase: "ground", phaseT: 0, gait: "walk", stride: 0 } as MotionFrame,
  /** Set by PetLayer: make the pup jump up on the spot; resolves when it has landed. */
  hop: null as ((height: number) => Promise<void>) | null,
};

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Resolves once the pup has arrived where it was just sent (or after `maxMs`). A new destination
 * takes a couple of renders to reach the physics, so first wait (briefly) for it to be picked up;
 * if nothing new comes, the pup was already there.
 */
export async function waitForPet(maxMs = 6_000) {
  const version = petMotion.goalVersion;
  const start = Date.now();
  while (petMotion.goalVersion === version && Date.now() - start < 450) await frame();
  await frame();
  while (!petMotion.atGoal && Date.now() - start < maxMs) await frame();
}

/** Jump up on the spot (e.g. to paw at a link above). Resolves on landing. */
export function petHop(height: number): Promise<void> {
  return petMotion.hop ? petMotion.hop(height) : Promise.resolve();
}
