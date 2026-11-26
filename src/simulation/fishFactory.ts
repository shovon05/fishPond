// Fish factory — creates initial FishState with deterministic seeded variation

import type { FishState, MinnowState, Vec2 } from '../types';
import { seededRandom } from '../utils/math';

const SPINE_COUNT = 16;

function makeSpine(pos: Vec2, heading: number, bodyLength: number, size: number): Vec2[] {
  const segLen = (bodyLength * size) / (SPINE_COUNT - 1);
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return Array.from({ length: SPINE_COUNT }, (_, i) => ({
    x: pos.x - cos * segLen * i,
    y: pos.y - sin * segLen * i,
  }));
}

export function createFish(id: number, pos: Vec2, globalSeed: number): FishState {
  const rng = seededRandom(globalSeed + id * 7919);
  const r = rng;

  const personalitySeed = (globalSeed + id * 2654435761) >>> 0;

  // Graceful Nagomi-scale koi proportions
  const size = 0.85 + r() * 0.35;           // 0.85–1.20
  const bodyLength = 0.21 + r() * 0.07;     // Balanced, graceful koi length
  const bodyWidth = bodyLength * (0.20 + r() * 0.04);
  const preferredSpeed = 0.08 + r() * 0.06;
  const turnResponsiveness = 0.55 + r() * 0.45;
  const depth = 0.08 + r() * 0.52;
  const colorPalette = Math.floor(r() * 6);  // 0–5 (Kohaku, Showa, Yamabuki, Shiro, Asagi, Tancho)
  const patchSeed = (r() * 0xffffffff) >>> 0;

  const heading = r() * Math.PI * 2;
  const speed = preferredSpeed * (0.85 + r() * 0.35);

  return {
    id,
    position: { x: pos.x, y: pos.y },
    velocity: {
      x: Math.cos(heading) * speed,
      y: Math.sin(heading) * speed,
    },
    heading,
    speed,
    depth,
    size,
    preferredSpeed,
    turnResponsiveness,
    wanderPhase: r() * Math.PI * 2,
    personalitySeed,
    motionState: 'cruise',
    stateTimer: 1 + r() * 3,
    target: undefined,
    spine: makeSpine(pos, heading, bodyLength, size),
    spineAngles: new Array(SPINE_COUNT).fill(heading),
    tailPhase: r() * Math.PI * 2,
    tailAmplitude: 0.08 + r() * 0.04,
    colorPalette,
    patchSeed,
    bodyLength,
    bodyWidth,
    depthTarget: depth,
    depthChangeTimer: 3 + r() * 6,
  };
}

export function createSchool(count: number, seed: number): FishState[] {
  const rng = seededRandom(seed);
  const fish: FishState[] = [];
  const halfW = 1.15;
  const halfH = 0.78;

  for (let i = 0; i < count; i++) {
    const angle = (i / Math.max(1, count)) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const radius = 0.25 + rng() * 0.7;
    const pos: Vec2 = {
      x: Math.cos(angle) * radius * halfW,
      y: Math.sin(angle) * radius * halfH,
    };
    fish.push(createFish(i, pos, seed));
  }

  return fish;
}

export function createMinnows(count: number, seed: number): MinnowState[] {
  const rng = seededRandom(seed + 8888);
  const minnows: MinnowState[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 0.2 + rng() * 0.9;
    const heading = rng() * Math.PI * 2;
    const speed = 0.14 + rng() * 0.08;
    minnows.push({
      id: i,
      position: { x: Math.cos(angle) * r, y: Math.sin(angle) * r },
      velocity: { x: Math.cos(heading) * speed, y: Math.sin(heading) * speed },
      heading,
      speed,
    });
  }
  return minnows;
}

export { SPINE_COUNT };
