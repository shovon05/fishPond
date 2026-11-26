// Main simulation engine for Living Pond (supporting Koi, Minnow schools, Ripples, Food, Blossoms, and Weather)

import type {
  FishState, MinnowState, RippleState, FoodParticle, BlossomParticle, Vec2, SimulationConfig,
} from '../types';
import { DEFAULT_SIM_CONFIG } from '../types';
import { createSchool, createFish, createMinnows, SPINE_COUNT } from './fishFactory';
import { computeSteering } from './steering';
import {
  add, sub, scale, normalize, lengthSq, distSq,
  lerp, clamp, rotateToward, wrapAngle, angleDiff, seededRandom,
} from '../utils/math';

const FOOD_LIFETIME = 20;
const BLOSSOM_LIFETIME = 36;
const RIPPLE_LIFETIME_TAP = 2.6;
const RIPPLE_LIFETIME_FISH = 1.4;

let nextRippleId = 1;
let nextFoodId = 1;
let nextBlossomId = 1;

export class PondSimulation {
  fish: FishState[] = [];
  minnows: MinnowState[] = [];
  ripples: RippleState[] = [];
  food: FoodParticle[] = [];
  blossoms: BlossomParticle[] = [];
  time: number = 0;
  selectedFishId: number | null = null;

  private cfg: SimulationConfig;
  private seed: number;
  private disturbance?: { position: Vec2; strength: number; expiresAt: number };
  private rainTimer: number = 0;
  private blossomTimer: number = 0;
  public onNibble?: () => void;

  constructor(seed = 42, cfg: Partial<SimulationConfig> = {}) {
    this.seed = seed;
    this.cfg = { ...DEFAULT_SIM_CONFIG, ...cfg };
  }

  init(fishCount: number, minnowCount = 28): void {
    this.fish = createSchool(fishCount, this.seed);
    this.minnows = createMinnows(minnowCount, this.seed);
    this.ripples = [];
    this.food = [];
    this.blossoms = [];
    this.time = 0;
    this.selectedFishId = null;

    // Seed initial drifting blossoms
    const rng = seededRandom(this.seed + 777);
    for (let i = 0; i < 7; i++) {
      this.blossoms.push({
        id: nextBlossomId++,
        position: { x: (rng() - 0.5) * 1.8, y: (rng() - 0.5) * 1.5 },
        velocity: { x: (rng() - 0.5) * 0.008, y: (rng() - 0.5) * 0.008 },
        rotation: rng() * Math.PI * 2,
        rotationSpeed: (rng() - 0.5) * 0.25,
        scale: 0.8 + rng() * 0.45,
        color: rng() > 0.35 ? 0xffccd5 : 0xf4845f,
        birthTime: 0,
        lifetime: BLOSSOM_LIFETIME * (0.8 + rng() * 0.6),
      });
    }
  }

  resize(fishCount: number): void {
    const current = this.fish.length;
    if (fishCount > current) {
      const rng = seededRandom(this.seed + current * 999);
      for (let i = current; i < fishCount; i++) {
        const pos: Vec2 = {
          x: (rng() - 0.5) * 1.6,
          y: (rng() - 0.5) * 1.4,
        };
        this.fish.push(createFish(i, pos, this.seed + i));
      }
    } else if (fishCount < current) {
      this.fish = this.fish.slice(0, fishCount);
      if (this.selectedFishId !== null && !this.fish.some((f) => f.id === this.selectedFishId)) {
        this.selectedFishId = null;
      }
    }
  }

  resizeMinnows(count: number): void {
    const current = this.minnows.length;
    if (count > current) {
      const added = createMinnows(count - current, this.seed + current);
      this.minnows.push(...added);
    } else if (count < current) {
      this.minnows = this.minnows.slice(0, count);
    }
  }

  getFishById(id: number | null): FishState | null {
    if (id === null) return null;
    return this.fish.find((f) => f.id === id) ?? null;
  }

  getFishAt(worldPos: Vec2, maxDistance = 0.09): FishState | null {
    let closest: FishState | null = null;
    let closestDistSq = maxDistance * maxDistance;

    for (const f of this.fish) {
      // Check joints along the head and torso for accurate clicking
      for (let i = 0; i < f.spine.length; i += 2) {
        const dSq = distSq(f.spine[i], worldPos);
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closest = f;
        }
      }
    }
    return closest;
  }

  step(dt: number, motionIntensity: number, isRaining = false, reducedMotion = false): void {
    this.time += dt;
    const now = this.time;
    const effectiveIntensity = reducedMotion ? Math.min(0.28, motionIntensity * 0.45) : motionIntensity;

    if (isRaining) {
      this.rainTimer += dt;
      if (this.rainTimer > (reducedMotion ? 0.24 : 0.09)) {
        this.rainTimer = 0;
        const rx = (Math.random() - 0.5) * 2.2;
        const ry = (Math.random() - 0.5) * 1.7;
        this.addRipple({ x: rx, y: ry }, 'rain');
      }
    }

    // Occasional gentle blossom drift
    this.blossomTimer += dt;
    if (this.blossomTimer > 10 && this.blossoms.length < 14) {
      this.blossomTimer = 0;
      const angle = Math.random() * Math.PI * 2;
      const r = 1.05;
      this.dropBlossom({ x: Math.cos(angle) * r, y: Math.sin(angle) * r * 0.8 }, false);
    }

    this.updateFish(dt, effectiveIntensity);
    this.updateMinnows(dt, effectiveIntensity);
    this.updateRipples(now);
    this.updateFood(dt, now);
    this.updateBlossoms(dt, now, reducedMotion);
    this.updateDisturbance(now);
  }

  attractToPoint(pos: Vec2, strength = 1.9, radius = 0.72, duration = 4.8): void {
    const expiresAt = this.time + duration;
    for (const fish of this.fish) {
      const dSq = distSq(fish.position, pos);
      if (dSq < radius * radius) {
        const factor = 0.4 + 0.6 * (1 - Math.sqrt(dSq) / radius);
        fish.target = {
          position: pos,
          type: Math.random() < 0.7 ? 'orbit' : 'attraction',
          strength: strength * factor,
          expiresAt,
        };
        fish.motionState = 'investigate';
        fish.stateTimer = 2.0;
        fish.depthTarget = Math.min(fish.depthTarget, 0.22);
      }
    }

    for (const minnow of this.minnows) {
      const dSq = distSq(minnow.position, pos);
      if (dSq < 0.42 * 0.42) {
        const diff = sub(minnow.position, pos);
        minnow.heading = Math.atan2(diff.y, diff.x);
        minnow.speed = 0.34;
      }
    }

    this.addRipple(pos, 'tap');
  }

  scatter(pos: Vec2, strength = 4.6, radius = 0.95): void {
    const expiresAt = this.time + 2.8;
    for (const fish of this.fish) {
      const diff = sub(fish.position, pos);
      const dSq = lengthSq(diff);
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq);
        const factor = Math.max(0.2, 1 - d / radius);
        const fleeDir = d > 1e-6
          ? scale(diff, 1 / d)
          : { x: Math.random() - 0.5, y: Math.random() - 0.5 };
        fish.target = {
          position: add(fish.position, scale(fleeDir, 0.7)),
          type: 'attraction',
          strength: strength * factor,
          expiresAt,
        };
        fish.motionState = 'burst';
        fish.stateTimer = 0.85;
        fish.depthTarget = Math.min(0.85, fish.depth + 0.25);
      }
    }

    for (const minnow of this.minnows) {
      const diff = sub(minnow.position, pos);
      const dSq = lengthSq(diff);
      if (dSq < radius * radius) {
        minnow.heading = Math.atan2(diff.y, diff.x) + (Math.random() - 0.5) * 0.4;
        minnow.speed = 0.46;
      }
    }

    this.disturbance = { position: pos, strength, expiresAt };
    this.addRipple(pos, 'tap');
  }

  feed(pos: Vec2): void {
    const now = this.time;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
      const r = 0.02 + Math.random() * 0.08;
      const foodPos: Vec2 = {
        x: pos.x + Math.cos(angle) * r,
        y: pos.y + Math.sin(angle) * r,
      };
      this.food.push({
        id: nextFoodId++,
        position: foodPos,
        velocity: { x: (Math.random() - 0.5) * 0.014, y: (Math.random() - 0.5) * 0.014 },
        opacity: 1,
        birthTime: now,
        lifetime: FOOD_LIFETIME,
        eaten: false,
      });
    }

    const expiresAt = now + 10;
    for (const fish of this.fish) {
      const dSq = distSq(fish.position, pos);
      if (dSq < 1.25 * 1.25) {
        fish.target = {
          position: pos,
          type: 'food',
          strength: 3.4,
          expiresAt,
        };
        fish.motionState = 'feed';
        fish.stateTimer = 3.0;
        fish.depthTarget = 0.05;
      }
    }

    this.addRipple(pos, 'food');
  }

  dropBlossom(pos: Vec2, withRipple = true): void {
    const rng = Math.random;
    this.blossoms.push({
      id: nextBlossomId++,
      position: { ...pos },
      velocity: { x: (rng() - 0.5) * 0.015, y: (rng() - 0.5) * 0.015 },
      rotation: rng() * Math.PI * 2,
      rotationSpeed: (rng() - 0.5) * 0.35,
      scale: 0.8 + rng() * 0.4,
      color: rng() > 0.35 ? 0xffccd5 : 0xf4845f,
      birthTime: this.time,
      lifetime: BLOSSOM_LIFETIME,
    });
    if (withRipple) {
      this.addRipple(pos, 'blossom');
    }
  }

  addRipple(pos: Vec2, type: RippleState['type']): void {
    const isLarge = type === 'tap';
    let maxR = 0.12;
    if (type === 'rain') maxR = 0.075;
    else if (type === 'tap') maxR = 0.32;
    else if (type === 'food' || type === 'blossom') maxR = 0.16;

    this.ripples.push({
      id: nextRippleId++,
      position: { ...pos },
      radius: 0.005,
      maxRadius: maxR,
      opacity: type === 'rain' ? 0.4 : 0.78,
      birthTime: this.time,
      lifetime: isLarge ? RIPPLE_LIFETIME_TAP : RIPPLE_LIFETIME_FISH,
      type,
    });

    if (this.ripples.length > 42) {
      this.ripples.splice(0, this.ripples.length - 42);
    }
  }

  private updateFish(dt: number, motionIntensity: number): void {
    const cfg = this.cfg;

    for (const fish of this.fish) {
      fish.stateTimer -= dt;
      if (fish.stateTimer <= 0) {
        this.transitionState(fish);
      }

      // If feeding and pellets exist, redirect toward nearest uneaten pellet
      if (fish.motionState === 'feed' && this.food.length > 0) {
        let nearest: FoodParticle | null = null;
        let minD = 0.75 * 0.75;
        for (const p of this.food) {
          const dSq = distSq(fish.position, p.position);
          if (dSq < minD) {
            minD = dSq;
            nearest = p;
          }
        }
        if (nearest) {
          fish.target = {
            position: nearest.position,
            type: 'food',
            strength: 3.8,
            expiresAt: this.time + 2.0,
          };
        }
      }

      fish.depthChangeTimer -= dt;
      if (fish.depthChangeTimer <= 0) {
        fish.depthTarget = 0.06 + Math.random() * 0.62;
        fish.depthChangeTimer = 4 + Math.random() * 8;
      }
      fish.depth = lerp(fish.depth, fish.depthTarget, dt * 0.4);

      const { desiredHeading, desiredSpeed } = computeSteering(
        fish, this.fish, cfg, dt, motionIntensity, this.time
      );

      let extraForce: Vec2 = { x: 0, y: 0 };
      if (this.disturbance && this.time < this.disturbance.expiresAt) {
        const diff = sub(fish.position, this.disturbance.position);
        const dSq = lengthSq(diff);
        const fleeR = 0.65;
        if (dSq < fleeR * fleeR && dSq > 1e-9) {
          const factor = 1 - Math.sqrt(dSq) / fleeR;
          extraForce = scale(normalize(diff), factor * this.disturbance.strength);
        }
      }

      const maxTurn = cfg.maxTurnRate * fish.turnResponsiveness * dt;
      fish.heading = rotateToward(fish.heading, desiredHeading, maxTurn);

      fish.speed = lerp(fish.speed, desiredSpeed, dt * 3.0);
      fish.speed = clamp(fish.speed, cfg.minSpeed, cfg.maxSpeed);

      const targetVel = {
        x: Math.cos(fish.heading) * fish.speed + extraForce.x * dt,
        y: Math.sin(fish.heading) * fish.speed + extraForce.y * dt,
      };
      fish.velocity = {
        x: lerp(fish.velocity.x, targetVel.x, dt * 5.0),
        y: lerp(fish.velocity.y, targetVel.y, dt * 5.0),
      };

      fish.position = {
        x: fish.position.x + fish.velocity.x * dt,
        y: fish.position.y + fish.velocity.y * dt,
      };

      const hw = cfg.worldWidth / 2 - 0.05;
      const hh = cfg.worldHeight / 2 - 0.05;
      fish.position.x = clamp(fish.position.x, -hw, hw);
      fish.position.y = clamp(fish.position.y, -hh, hh);

      this.updateSpine(fish, dt);

      const tailSpeed = 2.4 + (fish.speed / fish.preferredSpeed) * 2.2;
      fish.tailPhase += tailSpeed * dt * (0.7 + motionIntensity * 0.8);

      // Surface wake ripple when fish bursts near surface
      if (fish.speed > 0.24 && fish.depth < 0.22 && Math.random() < 0.025) {
        this.addRipple(fish.position, 'fish');
      }
    }
  }

  private updateMinnows(dt: number, motionIntensity: number): void {
    const hw = 1.15;
    const hh = 0.92;
    const n = this.minnows.length;

    for (let i = 0; i < n; i++) {
      const m = this.minnows[i];
      let alignX = 0;
      let alignY = 0;
      let cohX = 0;
      let cohY = 0;
      let sepX = 0;
      let sepY = 0;
      let neighbors = 0;

      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = this.minnows[j];
        const dx = o.position.x - m.position.x;
        const dy = o.position.y - m.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < 0.22 * 0.22) {
          alignX += Math.cos(o.heading);
          alignY += Math.sin(o.heading);
          cohX += o.position.x;
          cohY += o.position.y;
          neighbors++;
          if (dSq < 0.055 * 0.055 && dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            sepX -= (dx / d) * (1 - d / 0.055);
            sepY -= (dy / d) * (1 - d / 0.055);
          }
        }
      }

      let desiredX = Math.cos(m.heading) * 0.6 + sepX * 1.8;
      let desiredY = Math.sin(m.heading) * 0.6 + sepY * 1.8;
      if (neighbors > 0) {
        desiredX += (alignX / neighbors) * 0.8 + ((cohX / neighbors) - m.position.x) * 0.7;
        desiredY += (alignY / neighbors) * 0.8 + ((cohY / neighbors) - m.position.y) * 0.7;
      }

      // Soft boundary steering
      if (m.position.x < -hw) desiredX += 1.5;
      else if (m.position.x > hw) desiredX -= 1.5;
      if (m.position.y < -hh) desiredY += 1.5;
      else if (m.position.y > hh) desiredY -= 1.5;

      // Evade koi heads
      for (const k of this.fish) {
        const dSq = distSq(m.position, k.position);
        if (dSq < 0.16 * 0.16 && dSq > 1e-8) {
          const diff = sub(m.position, k.position);
          const d = Math.sqrt(dSq);
          desiredX += (diff.x / d) * 2.5;
          desiredY += (diff.y / d) * 2.5;
          m.speed = Math.max(m.speed, 0.28);
        }
      }

      const desiredHeading = Math.atan2(desiredY, desiredX) + (Math.random() - 0.5) * 0.18 * motionIntensity;
      m.heading = rotateToward(m.heading, desiredHeading, Math.PI * 2.2 * dt);
      m.speed = lerp(m.speed, 0.13 + motionIntensity * 0.05, dt * 1.8);

      m.velocity.x = Math.cos(m.heading) * m.speed;
      m.velocity.y = Math.sin(m.heading) * m.speed;

      m.position.x += m.velocity.x * dt;
      m.position.y += m.velocity.y * dt;
    }
  }

  private transitionState(fish: FishState): void {
    const rng = Math.random();
    if (fish.motionState === 'burst') {
      fish.motionState = 'glide';
      fish.stateTimer = 1.2 + Math.random() * 1.6;
    } else if (rng < 0.45) {
      fish.motionState = 'cruise';
      fish.stateTimer = 2.5 + Math.random() * 4.5;
    } else if (rng < 0.7) {
      fish.motionState = 'glide';
      fish.stateTimer = 1.4 + Math.random() * 2.2;
    } else if (rng < 0.82) {
      fish.motionState = 'hover';
      fish.stateTimer = 0.7 + Math.random() * 1.4;
    } else {
      fish.motionState = 'turn';
      fish.stateTimer = 0.5 + Math.random() * 0.9;
    }
  }

  private updateSpine(fish: FishState, dt: number): void {
    const spine = fish.spine;
    const angles = fish.spineAngles;
    const segLen = (fish.bodyLength * fish.size) / (SPINE_COUNT - 1);

    spine[0] = { ...fish.position };
    angles[0] = fish.heading;

    const speedRatio = clamp(fish.speed / Math.max(0.05, fish.preferredSpeed), 0.4, 2.0);
    const followRate = Math.min(1, dt * 18);

    for (let i = 1; i < SPINE_COUNT; i++) {
      const prev = spine[i - 1];
      const prevAngle = angles[i - 1];
      const t = i / (SPINE_COUNT - 1);

      const prevBack = wrapAngle(prevAngle + Math.PI);
      const waveOffset =
        Math.sin(fish.tailPhase - t * Math.PI * 2.15) *
        (0.025 + 0.11 * t) *
        speedRatio;

      const dx = spine[i].x - prev.x;
      const dy = spine[i].y - prev.y;
      const currDist = Math.hypot(dx, dy);
      const currBack = currDist > 1e-6 ? Math.atan2(dy, dx) : prevBack;

      const targetBack = wrapAngle(prevBack + waveOffset);
      let backAngle = wrapAngle(currBack + angleDiff(currBack, targetBack) * followRate);

      const maxBend = 0.08 + t * 0.06;
      const diffFromPrev = angleDiff(prevBack, backAngle);
      if (Math.abs(diffFromPrev) > maxBend) {
        backAngle = wrapAngle(prevBack + Math.sign(diffFromPrev) * maxBend);
      }

      spine[i] = {
        x: prev.x + Math.cos(backAngle) * segLen,
        y: prev.y + Math.sin(backAngle) * segLen,
      };
      angles[i] = wrapAngle(backAngle - Math.PI);
    }
  }

  private updateRipples(now: number): void {
    this.ripples = this.ripples.filter((r) => {
      const age = now - r.birthTime;
      if (age >= r.lifetime) return false;
      const t = age / r.lifetime;
      // Ease-out expansion
      const eased = 1 - Math.pow(1 - t, 2.2);
      r.radius = r.maxRadius * eased;
      r.opacity = Math.pow(1 - t, 1.5) * (r.type === 'rain' ? 0.38 : 0.72);
      return true;
    });
  }

  private updateFood(dt: number, now: number): void {
    this.food = this.food.filter((p) => {
      const age = now - p.birthTime;
      if (age >= p.lifetime || p.eaten) return false;

      p.position = add(p.position, scale(p.velocity, dt));
      p.velocity = scale(p.velocity, 0.985);
      p.opacity = clamp(1 - Math.pow(age / p.lifetime, 2), 0, 1);

      // Check if koi snout eats the pellet
      for (const fish of this.fish) {
        const headPos = fish.spine[0];
        if (distSq(headPos, p.position) < 0.04 * 0.04) {
          p.eaten = true;
          this.addRipple(headPos, 'food');
          this.onNibble?.();
          fish.speed = Math.min(this.cfg.maxSpeed, fish.speed * 1.2);
          return false;
        }
      }
      return true;
    });
  }

  private updateBlossoms(dt: number, now: number, reducedMotion: boolean): void {
    const motionScale = reducedMotion ? 0.3 : 1.0;
    this.blossoms = this.blossoms.filter((b) => {
      const age = now - b.birthTime;
      if (age >= b.lifetime) return false;

      // Gentle circular pond drift
      const toCenter = { x: -b.position.x, y: -b.position.y };
      const currentDir = { x: -toCenter.y * 0.01 * motionScale, y: toCenter.x * 0.01 * motionScale };

      b.position.x += (b.velocity.x * motionScale + currentDir.x) * dt;
      b.position.y += (b.velocity.y * motionScale + currentDir.y) * dt;
      b.rotation += b.rotationSpeed * motionScale * dt;

      for (const fish of this.fish) {
        if (fish.depth < 0.35 && distSq(fish.position, b.position) < 0.08 * 0.08) {
          const flee = sub(b.position, fish.position);
          const push = scale(normalize(flee), 0.04);
          b.position = add(b.position, scale(push, dt));
        }
      }

      return true;
    });
  }

  private updateDisturbance(now: number): void {
    if (this.disturbance && now > this.disturbance.expiresAt) {
      this.disturbance = undefined;
    }
  }
}
