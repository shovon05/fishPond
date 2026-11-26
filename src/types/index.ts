// Core type definitions for Living Pond (Nagomi-grade architecture)

export interface Vec2 {
  x: number;
  y: number;
}

export type FishMotionState = 'cruise' | 'glide' | 'turn' | 'burst' | 'hover' | 'investigate' | 'feed';

export interface FishTarget {
  position: Vec2;
  type: 'food' | 'attraction' | 'orbit';
  strength: number;
  expiresAt: number;
}

export interface MinnowState {
  id: number;
  position: Vec2;
  velocity: Vec2;
  heading: number;
  speed: number;
}

export interface FishState {
  id: number;
  position: Vec2;
  velocity: Vec2;
  heading: number;        // radians
  speed: number;
  depth: number;          // 0 = surface, 1 = deep
  size: number;
  preferredSpeed: number;
  turnResponsiveness: number;
  wanderPhase: number;
  personalitySeed: number;
  motionState: FishMotionState;
  stateTimer: number;
  target?: FishTarget;
  // Spine chain (16 joints for high-fidelity fluid bend)
  spine: Vec2[];
  spineAngles: number[];
  // Tail dynamics
  tailPhase: number;
  tailAmplitude: number;
  // Japanese variety style
  colorPalette: number;   // 0: Kohaku, 1: Showa, 2: Yamabuki, 3: Shiro, 4: Asagi, 5: Tancho
  patchSeed: number;
  bodyLength: number;
  bodyWidth: number;
  depthTarget: number;
  depthChangeTimer: number;
}

export interface RippleState {
  id: number;
  position: Vec2;
  radius: number;
  maxRadius: number;
  opacity: number;
  birthTime: number;
  lifetime: number;
  type: 'tap' | 'fish' | 'rain' | 'food' | 'blossom';
}

export interface FoodParticle {
  id: number;
  position: Vec2;
  velocity: Vec2;
  opacity: number;
  birthTime: number;
  lifetime: number;
  eaten: boolean;
}

export interface BlossomParticle {
  id: number;
  position: Vec2;
  velocity: Vec2;
  rotation: number;
  rotationSpeed: number;
  scale: number;
  color: number;
  birthTime: number;
  lifetime: number;
}

export type AtmospherePreset = 'dawn' | 'noon' | 'dusk' | 'night' | 'rain';

export interface KoiVarietyInfo {
  name: string;
  kanji: string;
  romaji: string;
  description: string;
  baseColor: number;
  accentColor: number;
}

export const KOI_VARIETIES: KoiVarietyInfo[] = [
  {
    name: 'Kohaku',
    kanji: '紅白',
    romaji: 'Kōhaku',
    description: 'White body with radiant vermilion Hi patterns. The grand matriarch of koi.',
    baseColor: 0xfffcf7,
    accentColor: 0xd62828,
  },
  {
    name: 'Showa',
    kanji: '昭和三色',
    romaji: 'Shōwa Sanshoku',
    description: 'Jet black sumi base wrapped in crimson and snow white markings.',
    baseColor: 0x1a1a1a,
    accentColor: 0xcc2900,
  },
  {
    name: 'Yamabuki',
    kanji: '山吹黄金',
    romaji: 'Yamabuki Ōgon',
    description: 'Lustrous, pure metallic gold scales that shimmer in sunlit water.',
    baseColor: 0xf9a825,
    accentColor: 0xffd54f,
  },
  {
    name: 'Shiro Utsuri',
    kanji: '白写り',
    romaji: 'Shiro Utsuri',
    description: 'Striking black and white checkerboard patterns with deep ink contrast.',
    baseColor: 0xffffff,
    accentColor: 0x111113,
  },
  {
    name: 'Asagi',
    kanji: '浅黄',
    romaji: 'Asagi',
    description: 'Ancient lineage with pale indigo diamond net scales and vermilion fins.',
    baseColor: 0x546e7a,
    accentColor: 0xd84315,
  },
  {
    name: 'Tancho',
    kanji: '丹頂',
    romaji: 'Tanchō',
    description: 'Pure pristine white body with a solitary, perfect round crimson sun on the crown.',
    baseColor: 0xfafafa,
    accentColor: 0xcc1100,
  },
];

export interface PondSettings {
  fishCount: number;
  minnowCount: number;
  motionIntensity: number;   // 0–1
  visualQuality: 'low' | 'medium' | 'high' | 'auto';
  soundEnabled: boolean;
  soundVolume: number;       // 0–1
  atmosphere: AtmospherePreset;
  reducedMotion: boolean;
  ambientMode: boolean;
  showHint: boolean;
  debugSpine: boolean;
}

export const DEFAULT_SETTINGS: PondSettings = {
  fishCount: 14,
  minnowCount: 28,
  motionIntensity: 0.55,
  visualQuality: 'auto',
  soundEnabled: false,
  soundVolume: 0.5,
  atmosphere: 'noon',
  reducedMotion: false,
  ambientMode: false,
  showHint: true,
  debugSpine: false,
};

export interface SimulationConfig {
  worldWidth: number;
  worldHeight: number;
  fixedDt: number;
  maxFish: number;
  wanderWeight: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  boundaryWeight: number;
  separationRadius: number;
  alignmentRadius: number;
  cohesionRadius: number;
  boundaryMargin: number;
  minSpeed: number;
  maxSpeed: number;
  maxForce: number;
  maxTurnRate: number;
}

export const DEFAULT_SIM_CONFIG: SimulationConfig = {
  worldWidth: 2.6,
  worldHeight: 2.0,
  fixedDt: 1 / 60,
  maxFish: 50,
  wanderWeight: 0.72,
  separationWeight: 2.45,
  alignmentWeight: 0.34,
  cohesionWeight: 0.12,
  boundaryWeight: 2.6,
  separationRadius: 0.30,
  alignmentRadius: 0.45,
  cohesionRadius: 0.55,
  boundaryMargin: 0.2,
  minSpeed: 0.04,
  maxSpeed: 0.46,
  maxForce: 0.62,
  maxTurnRate: Math.PI * 0.85,
};
