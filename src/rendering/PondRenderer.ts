// Three.js renderer for Living Pond — Nagomi-grade procedural koi, organic water caustics,
// botanical lily pads with lotus blooms, drifting blossoms, and soft underwater depth.

import * as THREE from 'three';
import type {
  FishState, MinnowState, RippleState, FoodParticle, BlossomParticle, AtmospherePreset,
  PondSettings,
} from '../types';
import { SPINE_COUNT } from '../simulation/fishFactory';
import { seededRandom } from '../utils/math';

interface KoiStyle {
  name: string;
  baseColor: string;
  patternColor: string;
  patternColor2?: string;
  finColor: string;
  shininess: number;
}

const KOI_STYLES: KoiStyle[] = [
  {
    name: 'Kohaku',
    baseColor: '#fbf7ef',
    patternColor: '#d93122',
    patternColor2: '#eb5c28',
    finColor: '#fcf8f2',
    shininess: 65,
  },
  {
    name: 'Showa',
    baseColor: '#1a1c20',
    patternColor: '#d43020',
    patternColor2: '#f6f3ec',
    finColor: '#2c3038',
    shininess: 55,
  },
  {
    name: 'Yamabuki',
    baseColor: '#f2ac24',
    patternColor: '#ffd966',
    patternColor2: '#de8314',
    finColor: '#ffe08a',
    shininess: 85,
  },
  {
    name: 'Shiro Utsuri',
    baseColor: '#f7f5f0',
    patternColor: '#17191d',
    finColor: '#f0eee8',
    shininess: 60,
  },
  {
    name: 'Asagi',
    baseColor: '#567382',
    patternColor: '#364d59',
    patternColor2: '#e25c2d',
    finColor: '#f0784d',
    shininess: 55,
  },
  {
    name: 'Tancho',
    baseColor: '#fcfaf5',
    patternColor: '#d62222',
    finColor: '#fcfaf5',
    shininess: 70,
  },
];

const ATMOSPHERE: Record<AtmospherePreset, {
  waterDeep: number;
  waterShallow: number;
  ambientColor: number;
  ambientIntensity: number;
  sunColor: number;
  sunIntensity: number;
  causticColor: number;
  causticIntensity: number;
}> = {
  noon: {
    waterDeep: 0x05242b,
    waterShallow: 0x115862,
    ambientColor: 0xc2e6f2,
    ambientIntensity: 0.92,
    sunColor: 0xfff8eb,
    sunIntensity: 1.35,
    causticColor: 0x9de8f5,
    causticIntensity: 0.11,
  },
  dawn: {
    waterDeep: 0x0c1b29,
    waterShallow: 0x1c4a61,
    ambientColor: 0xffd6d6,
    ambientIntensity: 0.8,
    sunColor: 0xffbe5c,
    sunIntensity: 1.1,
    causticColor: 0xffd78a,
    causticIntensity: 0.09,
  },
  dusk: {
    waterDeep: 0x0f1224,
    waterShallow: 0x293b4a,
    ambientColor: 0xf2ac7e,
    ambientIntensity: 0.72,
    sunColor: 0xeb7a53,
    sunIntensity: 1.0,
    causticColor: 0xf4a975,
    causticIntensity: 0.045,
  },
  night: {
    waterDeep: 0x020a12,
    waterShallow: 0x092030,
    ambientColor: 0x3b5978,
    ambientIntensity: 0.58,
    sunColor: 0x9acae6,
    sunIntensity: 0.55,
    causticColor: 0x5696ba,
    causticIntensity: 0.055,
  },
  rain: {
    waterDeep: 0x091b22,
    waterShallow: 0x183c48,
    ambientColor: 0x9bb0b8,
    ambientIntensity: 0.74,
    sunColor: 0xd8e2e6,
    sunIntensity: 0.78,
    causticColor: 0xb6c7ce,
    causticIntensity: 0.08,
  },
};

type WaterUniforms = {
  [key: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uHighlightColor: THREE.IUniform<THREE.Color>;
  uReflectColor: THREE.IUniform<THREE.Color>;
  uIntensity: THREE.IUniform<number>;
};

// Reusable unit ring geometry for zero-allocation ripple updates
const UNIT_RIPPLE_GEO = new THREE.RingGeometry(0.92, 1.0, 48);

// Shared procedural textures (created lazily once)
let cachedShadowTex: THREE.CanvasTexture | null = null;
function getSoftShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 6, 10, 0.72)');
  grad.addColorStop(0.45, 'rgba(0, 6, 10, 0.36)');
  grad.addColorStop(0.8, 'rgba(0, 6, 10, 0.08)');
  grad.addColorStop(1, 'rgba(0, 6, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedShadowTex = tex;
  return tex;
}

const cachedFinTextures = new Map<string, THREE.CanvasTexture>();
function normalizePlanarUVs(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return;
  const dx = Math.max(1e-5, bb.max.x - bb.min.x);
  const dy = Math.max(1e-5, bb.max.y - bb.min.y);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / dx;
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / dy;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function getFinTexture(colorHex: string): THREE.CanvasTexture {
  const cached = cachedFinTextures.get(colorHex);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);

  // Soft translucent membrane fading gracefully toward outer edges
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(0.55, colorHex);
  grad.addColorStop(1, "rgba(255,255,255,0)");

  ctx.globalAlpha = 0.88;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Delicate translucent fin rays
  ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
  ctx.lineWidth = 1.4;
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(64, 18);
    ctx.lineTo(64 + i * 11, 122);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFinTextures.set(colorHex, tex);
  return tex;
}

function createKoiPatternTexture(fish: FishState, style: KoiStyle): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRandom(fish.patchSeed);

  // Base body coat
  ctx.fillStyle = style.baseColor;
  ctx.fillRect(0, 0, 128, 256);

  // Asagi reticulated indigo scale diamond lattice on back
  if (style.name === 'Asagi') {
    ctx.strokeStyle = 'rgba(22, 42, 54, 0.45)';
    ctx.lineWidth = 1.5;
    for (let y = 24; y < 220; y += 14) {
      for (let x = 24; x < 104; x += 14) {
        const ox = (Math.floor(y / 14) % 2) * 7;
        ctx.beginPath();
        ctx.arc(x + ox, y, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Warm persimmon cheeks & lower flanks
    const flankGradL = ctx.createLinearGradient(0, 0, 38, 0);
    flankGradL.addColorStop(0, style.patternColor2 || '#e25c2d');
    flankGradL.addColorStop(1, 'rgba(226, 92, 45, 0)');
    ctx.fillStyle = flankGradL;
    ctx.fillRect(0, 30, 42, 180);

    const flankGradR = ctx.createLinearGradient(128, 0, 90, 0);
    flankGradR.addColorStop(0, style.patternColor2 || '#e25c2d');
    flankGradR.addColorStop(1, 'rgba(226, 92, 45, 0)');
    ctx.fillStyle = flankGradR;
    ctx.fillRect(86, 30, 42, 180);
  } else if (style.name === 'Tancho') {
    // Classic single jewel-like crimson crown disc on snout/head
    const rad = ctx.createRadialGradient(64, 38, 2, 64, 38, 20);
    rad.addColorStop(0, style.patternColor);
    rad.addColorStop(0.8, style.patternColor);
    rad.addColorStop(1, 'rgba(214, 34, 34, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(64, 38, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Organic layered blotches (Kohaku, Showa, Yamabuki, Shiro Utsuri)
    const patchCount = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < patchCount; i++) {
      const px = 20 + rng() * 88;
      const py = 24 + rng() * 188;
      const rx = 18 + rng() * 26;
      const ry = 24 + rng() * 34;
      const rot = (rng() - 0.5) * 0.9;
      const col =
        style.patternColor2 && rng() > 0.58
          ? style.patternColor2
          : style.patternColor;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle secondary sumi spots for Showa/Kohaku accent
    if (style.name === 'Showa') {
      ctx.fillStyle = '#0c0d10';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(25 + rng() * 78, 30 + rng() * 170, 12 + rng() * 16, 16 + rng() * 20, rng(), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Subtle dorsal crest shading + lateral curvature gradient so body reads smoothly rounded
  const bodyShade = ctx.createLinearGradient(0, 0, 128, 0);
  bodyShade.addColorStop(0, 'rgba(0, 10, 16, 0.30)');
  bodyShade.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
  bodyShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
  bodyShade.addColorStop(0.72, 'rgba(255, 255, 255, 0.04)');
  bodyShade.addColorStop(1, 'rgba(0, 10, 16, 0.30)');
  ctx.fillStyle = bodyShade;
  ctx.fillRect(0, 0, 128, 256);

  // Subtle gill line curve behind head
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(64, 48, 34, 0.35, 1.15);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 48, 34, Math.PI - 1.15, Math.PI - 0.35);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLilyPadTexture(hue: number, lightness: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  ctx.clearRect(0, 0, 256, 256);

  // Organic radial gradient from sunlit jade center to deeper olive rim
  const grad = ctx.createRadialGradient(cx - 12, cy - 12, 8, cx, cy, 122);
  grad.addColorStop(0, `hsl(${hue * 360}, 52%, ${Math.round((lightness + 0.12) * 100)}%)`);
  grad.addColorStop(0.65, `hsl(${hue * 360}, 55%, ${Math.round(lightness * 100)}%)`);
  grad.addColorStop(0.95, `hsl(${hue * 360 + 8}, 48%, ${Math.round((lightness - 0.07) * 100)}%)`);
  grad.addColorStop(1, 'rgba(20, 45, 25, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, 120, 0.22, Math.PI * 1.92);
  ctx.closePath();
  ctx.fill();

  // Delicate leaf venation lines radiating from center
  ctx.strokeStyle = 'rgba(180, 230, 155, 0.22)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 14; i++) {
    const angle = 0.32 + (i / 13) * (Math.PI * 1.52);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const ex = cx + Math.cos(angle) * 108;
    const ey = cy + Math.sin(angle) * 108;
    ctx.quadraticCurveTo(
      cx + Math.cos(angle + 0.08) * 58,
      cy + Math.sin(angle + 0.08) * 58,
      ex,
      ey
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class PondRenderer {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private canvas: HTMLCanvasElement;
  private disposed = false;

  private pondBed!: THREE.Mesh;
  private waterSurface!: THREE.Mesh;
  private fishMeshes: Map<number, FishMeshGroup> = new Map();
  private minnowInstanced!: THREE.InstancedMesh;
  private rippleMeshes: Map<number, THREE.Mesh> = new Map();
  private foodMeshes: Map<number, THREE.Mesh> = new Map();
  private blossomMeshes: Map<number, THREE.Mesh> = new Map();
  private lilies: THREE.Group[] = [];
  private lilyTextures: THREE.CanvasTexture[] = [];
  private waterUniforms!: WaterUniforms;

  private ambientLight!: THREE.AmbientLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  private atmosphere: AtmospherePreset = 'noon';
  private targetAtmosphere: AtmospherePreset = 'noon';
  private atmosphereT = 1;
  private debugSpine = false;
  private selectedFishId: number | null = null;
  private quality: PondSettings['visualQuality'] = 'auto';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  init(atmosphere: AtmospherePreset = 'noon'): boolean {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      this.scene = new THREE.Scene();
      this.atmosphere = atmosphere;
      this.targetAtmosphere = atmosphere;
      this.atmosphereT = 1;

      this.setupCamera();
      this.setupLighting(atmosphere);
      this.buildPondBed();
      this.buildMinnows();
      this.buildWaterSurface();
      this.buildVegetation();

      return true;
    } catch {
      return false;
    }
  }

  private setupCamera(): void {
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight || 1;
    const halfH = 1.0;
    const halfW = halfH * aspect;
    this.camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 100);
    this.camera.position.set(0, 0, 10);
    this.camera.lookAt(0, 0, 0);
  }

  private setupLighting(atm: AtmospherePreset): void {
    const p = ATMOSPHERE[atm];
    this.ambientLight = new THREE.AmbientLight(p.ambientColor, p.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(p.sunColor, p.sunIntensity);
    this.sunLight.position.set(0.6, 1.2, 3.5);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0xa5d6a7, 0.32);
    this.rimLight.position.set(-1.0, -0.8, 2.2);
    this.scene.add(this.rimLight);
  }

  private buildPondBed(): void {
    const p = ATMOSPHERE[this.atmosphere];
    const geo = new THREE.PlaneGeometry(6.5, 4.5, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color(p.waterDeep) },
        uShallowColor: { value: new THREE.Color(p.waterShallow) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        varying vec2 vUv;

        vec2 hash22(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(dot(hash22(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
                dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
            mix(dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
                dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 uv = (vUv - 0.5) * vec2(1.44, 1.0);
          float radial = length(uv);

          // Tranquil deep-center to misty bank vignette
          float centerGlow = smoothstep(0.95, 0.05, radial);

          // Fine river-sand & smooth mineral bed texture
          float sandRipples = noise(uv * 10.0 + vec2(sin(uv.y * 8.0) * 0.2, 0.0)) * 0.5 + 0.5;
          float finePebbles = noise(uv * 48.0) * 0.035 + noise(uv * 95.0) * 0.02;
          float drift = noise(uv * 3.5 + vec2(uTime * 0.015, -uTime * 0.012)) * 0.08;

          vec3 baseCol = mix(uDeepColor, uShallowColor, centerGlow * 0.68 + drift);
          baseCol += sandRipples * 0.022 * uShallowColor;
          baseCol += finePebbles;

          // Subtle darker pond perimeter framing
          float vignette = smoothstep(1.1, 0.35, radial);
          baseCol = mix(uDeepColor * 0.45, baseCol, 0.45 + 0.55 * vignette);

          gl_FragColor = vec4(baseCol, 1.0);
        }
      `,
    });

    this.pondBed = new THREE.Mesh(geo, mat);
    this.pondBed.position.z = -0.5;
    this.scene.add(this.pondBed);
  }

  private buildMinnows(): void {
    // Sleek organic teardrop minnow silhouette
    const shape = new THREE.Shape();
    shape.moveTo(0.016, 0);
    shape.quadraticCurveTo(0.006, 0.0042, -0.012, 0.0012);
    shape.lineTo(-0.02, 0.0038);
    shape.lineTo(-0.016, 0);
    shape.lineTo(-0.02, -0.0038);
    shape.lineTo(-0.012, -0.0012);
    shape.quadraticCurveTo(0.006, -0.0042, 0.016, 0);

    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x99d1db,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
    });
    this.minnowInstanced = new THREE.InstancedMesh(geo, mat, 50);
    this.minnowInstanced.position.z = 0.06;
    this.scene.add(this.minnowInstanced);
  }

  private buildWaterSurface(): void {
    const p = ATMOSPHERE[this.atmosphere];
    const geo = new THREE.PlaneGeometry(6.5, 4.5, 1, 1);
    const uniforms: WaterUniforms = {
      uTime: { value: 0 },
      uHighlightColor: { value: new THREE.Color(p.causticColor) },
      uReflectColor: { value: new THREE.Color(0xffffff) },
      uIntensity: { value: p.causticIntensity },
    };
    this.waterUniforms = uniforms;

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uHighlightColor;
        uniform vec3 uReflectColor;
        uniform float uIntensity;
        varying vec2 vUv;

        vec2 hash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453);
        }

        float voronoiEdge(vec2 x) {
          vec2 n = floor(x);
          vec2 f = fract(x);
          float f1 = 8.0;
          float f2 = 8.0;
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec2 g = vec2(float(i), float(j));
              vec2 o = hash2(n + g);
              o = 0.5 + 0.42 * sin(uTime * 0.55 + 6.2831 * o);
              vec2 r = g - f + o;
              float d = dot(r, r);
              if (d < f1) {
                f2 = f1;
                f1 = d;
              } else if (d < f2) {
                f2 = d;
              }
            }
          }
          // Smooth organic light ribbons rather than hard polygon edges
          float edge = sqrt(f2) - sqrt(f1);
          float soft = smoothstep(0.34, 0.0, edge);
          return soft * soft;
        }

        void main() {
          vec2 uv = (vUv - 0.5) * vec2(2.6, 1.8);
          float radial = length(uv);
          float mask = smoothstep(1.65, 0.25, radial);

          // Gentle fluid domain warp so caustics ripple organically
          vec2 warp = vec2(
            sin(uv.y * 2.8 + uTime * 0.45) * 0.11 + cos(uv.x * 2.1 - uTime * 0.32) * 0.08,
            cos(uv.x * 2.6 - uTime * 0.40) * 0.11 + sin(uv.y * 2.3 + uTime * 0.28) * 0.08
          );

          float web1 = voronoiEdge((uv + warp) * 3.4 + vec2(uTime * 0.045, uTime * 0.03));
          float web2 = voronoiEdge((uv - warp * 0.7) * 5.2 - vec2(uTime * 0.035, uTime * 0.05));

          float causticNet = web1 * 0.55 + web2 * 0.45 + (web1 * web2) * 0.5;
          float alpha = causticNet * uIntensity * mask;
          vec3 col = mix(uHighlightColor, uReflectColor, web1 * web2 * 0.55);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.waterSurface = new THREE.Mesh(geo, mat);
    this.waterSurface.position.z = 0.5;
    this.scene.add(this.waterSurface);
  }

  private buildVegetation(): void {
    const rng = seededRandom(108);

    // Arrange 6 natural lily clusters around pond edges so center remains open for koi
    const clusters = [
      { x: -0.95, y: 0.52, flower: true },
      { x: 0.92, y: 0.46, flower: false },
      { x: 0.85, y: -0.58, flower: true },
      { x: -0.88, y: -0.54, flower: false },
      { x: 0.18, y: 0.78, flower: false },
      { x: -0.52, y: -0.76, flower: true },
    ];

    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const lilyGroup = this.makeLilyGroup(rng, c.flower);
      lilyGroup.position.set(
        c.x + (rng() - 0.5) * 0.14,
        c.y + (rng() - 0.5) * 0.12,
        0.42
      );
      this.scene.add(lilyGroup);
      this.lilies.push(lilyGroup);
    }
  }

  private makeLilyGroup(rng: () => number, hasFlower: boolean): THREE.Group {
    const group = new THREE.Group();
    const count = 2 + Math.floor(rng() * 2);
    const shadowTex = getSoftShadowTexture();

    for (let j = 0; j < count; j++) {
      const radius = 0.085 + rng() * 0.05;
      const greenHue = 0.28 + rng() * 0.06;
      const lightness = 0.28 + rng() * 0.09;
      const tex = createLilyPadTexture(greenHue, lightness);
      this.lilyTextures.push(tex);

      const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
      const mat = new THREE.MeshLambertMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(geo, mat);
      const px = (rng() - 0.5) * 0.12;
      const py = (rng() - 0.5) * 0.12;
      pad.position.set(px, py, j * 0.004);
      pad.rotation.z = rng() * Math.PI * 2;

      // Soft Gaussian blurred underwater shadow
      const shadowGeo = new THREE.PlaneGeometry(radius * 2.35, radius * 2.35);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.set(px + 0.025, py - 0.028, -0.55);
      group.add(shadow);

      group.add(pad);
    }

    if (hasFlower) {
      const flowerGroup = new THREE.Group();
      const outerMat = new THREE.MeshPhongMaterial({
        color: 0xffeef2,
        shininess: 25,
        side: THREE.DoubleSide,
      });
      const innerMat = new THREE.MeshPhongMaterial({
        color: 0xffc2d1,
        shininess: 25,
        side: THREE.DoubleSide,
      });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

      const petalShape = new THREE.Shape();
      petalShape.moveTo(0, 0);
      petalShape.quadraticCurveTo(0.011, 0.018, 0, 0.036);
      petalShape.quadraticCurveTo(-0.011, 0.018, 0, 0);
      const petalGeo = new THREE.ShapeGeometry(petalShape);
      petalGeo.computeVertexNormals();

      for (let p = 0; p < 8; p++) {
        const petal = new THREE.Mesh(petalGeo, outerMat);
        petal.rotation.z = (p / 8) * Math.PI * 2;
        petal.rotation.x = 0.25;
        flowerGroup.add(petal);
      }
      for (let p = 0; p < 6; p++) {
        const petal = new THREE.Mesh(petalGeo, innerMat);
        petal.scale.setScalar(0.75);
        petal.rotation.z = (p / 6) * Math.PI * 2 + 0.26;
        petal.rotation.x = 0.45;
        petal.position.z = 0.004;
        flowerGroup.add(petal);
      }

      const core = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 12), coreMat);
      core.position.z = 0.01;
      flowerGroup.add(core);

      flowerGroup.position.set(0, 0, 0.02);
      group.add(flowerGroup);
    }

    return group;
  }

  setSelectedFishId(id: number | null): void {
    this.selectedFishId = id;
  }

  setVisualQuality(q: PondSettings['visualQuality']): void {
    if (this.quality === q) return;
    this.quality = q;
    const maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  }

  syncFish(fishList: FishState[]): void {
    const activeIds = new Set(fishList.map((f) => f.id));

    for (const [id, group] of this.fishMeshes) {
      if (!activeIds.has(id)) {
        group.dispose(this.scene);
        this.fishMeshes.delete(id);
      }
    }

    const bedColor = ATMOSPHERE[this.targetAtmosphere].waterDeep;
    for (const fish of fishList) {
      if (!this.fishMeshes.has(fish.id)) {
        const group = new FishMeshGroup(fish);
        group.addToScene(this.scene);
        this.fishMeshes.set(fish.id, group);
      }
      const isSelected = this.selectedFishId === fish.id;
      this.fishMeshes.get(fish.id)!.update(fish, this.debugSpine, isSelected, bedColor);
    }
  }

  syncMinnows(minnows: MinnowState[]): void {
    const count = Math.min(minnows.length, 50);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const m = minnows[i];
      dummy.position.set(m.position.x, m.position.y, 0.06);
      dummy.rotation.z = m.heading;
      dummy.updateMatrix();
      this.minnowInstanced.setMatrixAt(i, dummy.matrix);
    }
    this.minnowInstanced.count = count;
    this.minnowInstanced.instanceMatrix.needsUpdate = true;
  }

  syncRipples(ripples: RippleState[]): void {
    const activeIds = new Set(ripples.map((r) => r.id));

    for (const [id, mesh] of this.rippleMeshes) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.rippleMeshes.delete(id);
      }
    }

    for (const ripple of ripples) {
      if (!this.rippleMeshes.has(ripple.id)) {
        const mat = new THREE.MeshBasicMaterial({
          color: ripple.type === 'food' ? 0xf2d3a8 : 0xdff6ff,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(UNIT_RIPPLE_GEO, mat);
        mesh.position.z = 0.48;
        this.scene.add(mesh);
        this.rippleMeshes.set(ripple.id, mesh);
      }

      const mesh = this.rippleMeshes.get(ripple.id)!;
      mesh.position.set(ripple.position.x, ripple.position.y, 0.48);
      const rad = Math.max(0.004, ripple.radius);
      mesh.scale.set(rad, rad, 1);
      (mesh.material as THREE.MeshBasicMaterial).opacity = ripple.opacity;
    }
  }

  syncFood(foodList: FoodParticle[]): void {
    const activeIds = new Set(foodList.map((f) => f.id));

    for (const [id, mesh] of this.foodMeshes) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        mesh.geometry.dispose();
        this.foodMeshes.delete(id);
      }
    }

    for (const food of foodList) {
      if (!this.foodMeshes.has(food.id)) {
        const geo = new THREE.CircleGeometry(0.01, 10);
        const mat = new THREE.MeshLambertMaterial({
          color: 0xd99b52,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.z = 0.45;
        this.scene.add(mesh);
        this.foodMeshes.set(food.id, mesh);
      }

      const mesh = this.foodMeshes.get(food.id)!;
      mesh.position.set(food.position.x, food.position.y, 0.45);
      (mesh.material as THREE.MeshLambertMaterial).opacity = food.opacity;
    }
  }

  syncBlossoms(blossoms: BlossomParticle[]): void {
    const activeIds = new Set(blossoms.map((b) => b.id));

    for (const [id, mesh] of this.blossomMeshes) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        mesh.geometry.dispose();
        this.blossomMeshes.delete(id);
      }
    }

    for (const b of blossoms) {
      if (!this.blossomMeshes.has(b.id)) {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.quadraticCurveTo(0.011, 0.014, 0.007, 0.026);
        shape.quadraticCurveTo(0, 0.022, -0.007, 0.026);
        shape.quadraticCurveTo(-0.011, 0.014, 0, 0);

        const geo = new THREE.ShapeGeometry(shape);
        geo.computeVertexNormals();
        const mat = new THREE.MeshLambertMaterial({
          color: b.color,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.z = 0.46;
        this.scene.add(mesh);
        this.blossomMeshes.set(b.id, mesh);
      }

      const mesh = this.blossomMeshes.get(b.id)!;
      mesh.position.set(b.position.x, b.position.y, 0.46);
      mesh.rotation.z = b.rotation;
      mesh.scale.set(b.scale, b.scale, 1);
    }
  }

  setDebugSpine(enabled: boolean): void {
    this.debugSpine = enabled;
  }

  render(time: number): void {
    if (this.disposed) return;

    const t = time * 0.001;
    (this.pondBed.material as THREE.ShaderMaterial).uniforms['uTime'].value = t;
    this.waterUniforms['uTime'].value = t;

    for (let i = 0; i < this.lilies.length; i++) {
      const lily = this.lilies[i];
      lily.position.z = 0.42 + Math.sin(t * 0.6 + i * 1.4) * 0.003;
      lily.rotation.z += 0.00025 * Math.sin(t * 0.25 + i);
    }

    if (this.atmosphereT < 1) {
      this.atmosphereT = Math.min(1, this.atmosphereT + 0.016 / 2.2);
      this.applyAtmosphereBlend();
    }

    this.renderer.render(this.scene, this.camera);
  }

  setAtmosphere(preset: AtmospherePreset): void {
    if (preset === this.atmosphere && this.atmosphereT >= 1) return;
    this.targetAtmosphere = preset;
    this.atmosphereT = 0;
  }

  private applyAtmosphereBlend(): void {
    const from = ATMOSPHERE[this.atmosphere];
    const to = ATMOSPHERE[this.targetAtmosphere];
    const t = this.atmosphereT;

    const lerpVal = (a: number, b: number) => a + (b - a) * t;

    const ambientColor = new THREE.Color(from.ambientColor).lerp(new THREE.Color(to.ambientColor), t);
    this.ambientLight.color = ambientColor;
    this.ambientLight.intensity = lerpVal(from.ambientIntensity, to.ambientIntensity);

    const sunColor = new THREE.Color(from.sunColor).lerp(new THREE.Color(to.sunColor), t);
    this.sunLight.color = sunColor;
    this.sunLight.intensity = lerpVal(from.sunIntensity, to.sunIntensity);

    const deepColor = new THREE.Color(from.waterDeep).lerp(new THREE.Color(to.waterDeep), t);
    const shallowColor = new THREE.Color(from.waterShallow).lerp(new THREE.Color(to.waterShallow), t);

    const bedMat = this.pondBed.material as THREE.ShaderMaterial;
    bedMat.uniforms['uDeepColor'].value = deepColor;
    bedMat.uniforms['uShallowColor'].value = shallowColor;

    const causticColor = new THREE.Color(from.causticColor).lerp(new THREE.Color(to.causticColor), t);
    this.waterUniforms['uHighlightColor'].value = causticColor;
    this.waterUniforms['uIntensity'].value = lerpVal(from.causticIntensity, to.causticIntensity);

    if (t >= 1) {
      this.atmosphere = this.targetAtmosphere;
    }
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.renderer.setSize(width, height, false);
    const maxDpr = this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    const aspect = width / height;
    const halfH = 1.0;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  screenToWorld(cssX: number, cssY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const nx = (cssX - rect.left) / rect.width * 2 - 1;
    const ny = -((cssY - rect.top) / rect.height * 2 - 1);
    const aspect = rect.width / rect.height;
    return { x: nx * aspect, y: ny };
  }

  dispose(): void {
    this.disposed = true;
    for (const [, group] of this.fishMeshes) group.dispose(this.scene);
    this.fishMeshes.clear();
    for (const [, mesh] of this.rippleMeshes) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
    this.rippleMeshes.clear();
    for (const [, mesh] of this.foodMeshes) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      mesh.geometry.dispose();
    }
    this.foodMeshes.clear();
    for (const [, mesh] of this.blossomMeshes) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      mesh.geometry.dispose();
    }
    this.blossomMeshes.clear();
    for (const lily of this.lilies) {
      this.scene.remove(lily);
    }
    this.lilies = [];
    for (const tex of this.lilyTextures) tex.dispose();
    this.lilyTextures = [];
    this.pondBed.geometry.dispose();
    (this.pondBed.material as THREE.Material).dispose();
    this.waterSurface.geometry.dispose();
    (this.waterSurface.material as THREE.Material).dispose();
    this.minnowInstanced.geometry.dispose();
    (this.minnowInstanced.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}

class FishMeshGroup {
  private group: THREE.Group;
  private bodyMesh: THREE.Mesh;
  private bodyTexture: THREE.CanvasTexture;
  private shadowMesh: THREE.Mesh;
  private leftFinMesh: THREE.Mesh;
  private rightFinMesh: THREE.Mesh;
  private leftPelvicMesh: THREE.Mesh;
  private rightPelvicMesh: THREE.Mesh;
  private tailFinMesh: THREE.Mesh;
  private dorsalFinMesh: THREE.Mesh;
  private leftEyeMesh: THREE.Mesh;
  private rightEyeMesh: THREE.Mesh;
  private selectionRingMesh: THREE.Mesh;
  private spineLineMesh: THREE.Line;
  private style: KoiStyle;
  private tintColor: THREE.Color = new THREE.Color(0xffffff);
  private waterTint: THREE.Color = new THREE.Color(0x05242b);

  constructor(fish: FishState) {
    this.style = KOI_STYLES[fish.colorPalette % KOI_STYLES.length];
    this.group = new THREE.Group();

    // Soft blurred elliptical underwater shadow (no sharp rectangle!)
    const shadowGeo = new THREE.PlaneGeometry(fish.bodyLength * fish.size * 1.45, fish.bodyWidth * fish.size * 2.6);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getSoftShadowTexture(),
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.z = -0.35;
    this.group.add(this.shadowMesh);

    // Sculpted 3D Koi Body with procedural CanvasTexture markings
    this.bodyTexture = createKoiPatternTexture(fish, this.style);
    const bodyGeo = this.buildBodyGeometry(fish);
    const bodyMat = new THREE.MeshPhongMaterial({
      map: this.bodyTexture,
      shininess: this.style.shininess,
      specular: 0x666666,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    this.bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.bodyMesh.frustumCulled = false;
    this.group.add(this.bodyMesh);

    // Eyes: Glossy black lateral eyes tucked neatly behind snout
    const eyeRadius = Math.max(0.0028, fish.bodyWidth * fish.size * 0.085);
    const eyeGeo = new THREE.SphereGeometry(eyeRadius, 10, 10);
    const eyeMat = new THREE.MeshPhongMaterial({
      color: 0x090a0d,
      shininess: 100,
      specular: 0xffffff,
    });
    this.leftEyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
    this.rightEyeMesh = new THREE.Mesh(eyeGeo, eyeMat.clone());
    this.group.add(this.leftEyeMesh);
    this.group.add(this.rightEyeMesh);

    // Silk-like translucent fins with feathering
    const finTex = getFinTexture(this.style.finColor);
    const finMat = new THREE.MeshLambertMaterial({
      map: finTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const pecGeo = this.buildPectoralFinGeometry(fish, true);
    this.leftFinMesh = new THREE.Mesh(pecGeo, finMat);
    this.group.add(this.leftFinMesh);

    const pecGeoR = this.buildPectoralFinGeometry(fish, false);
    this.rightFinMesh = new THREE.Mesh(pecGeoR, finMat.clone());
    this.group.add(this.rightFinMesh);

    const pelGeoL = this.buildPelvicFinGeometry(fish, true);
    this.leftPelvicMesh = new THREE.Mesh(pelGeoL, finMat.clone());
    this.group.add(this.leftPelvicMesh);

    const pelGeoR = this.buildPelvicFinGeometry(fish, false);
    this.rightPelvicMesh = new THREE.Mesh(pelGeoR, finMat.clone());
    this.group.add(this.rightPelvicMesh);

    // Flowing caudal tail fin
    const tailGeo = this.buildTailFinGeometry(fish);
    const tailMat = new THREE.MeshLambertMaterial({
      map: finTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.tailFinMesh = new THREE.Mesh(tailGeo, tailMat);
    this.group.add(this.tailFinMesh);

    // Subtle undulating dorsal ridge fin
    const dorsalGeo = this.buildDorsalFinGeometry(fish);
    const dorsalMat = new THREE.MeshLambertMaterial({
      map: finTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dorsalFinMesh = new THREE.Mesh(dorsalGeo, dorsalMat);
    this.dorsalFinMesh.frustumCulled = false;
    this.group.add(this.dorsalFinMesh);

    // Selection aura ring
    const selectGeo = new THREE.RingGeometry(
      fish.bodyLength * fish.size * 0.36,
      fish.bodyLength * fish.size * 0.39,
      40
    );
    const selectMat = new THREE.MeshBasicMaterial({
      color: 0x78a89f,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionRingMesh = new THREE.Mesh(selectGeo, selectMat);
    this.selectionRingMesh.position.z = -0.02;
    this.selectionRingMesh.visible = false;
    this.group.add(this.selectionRingMesh);

    // Spine skeleton debug
    const lineGeo = new THREE.BufferGeometry();
    const linePositions = new Float32Array(SPINE_COUNT * 3);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x00ffcc });
    this.spineLineMesh = new THREE.Line(lineGeo, lineMat);
    this.spineLineMesh.position.z = 0.05;
    this.spineLineMesh.frustumCulled = false;
    this.spineLineMesh.visible = false;
    this.group.add(this.spineLineMesh);
  }

  private getBodyProfile(t: number): number {
    // Organic koi silhouette: rounded snout (0..0.14), muscular shoulder (0.24), graceful taper to peduncle (0.24..1.0)
    if (t < 0.22) {
      return Math.sin((t / 0.22) * (Math.PI / 2)) * 0.96 + 0.06;
    }
    const u = (t - 0.22) / 0.78;
    return Math.max(0.09, Math.pow(Math.cos(u * Math.PI * 0.48), 1.35) * 1.02);
  }

  private buildBodyGeometry(fish: FishState): THREE.BufferGeometry {
    const spine = fish.spine;
    const count = spine.length;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const seg = spine[i];
      const profile = this.getBodyProfile(t);
      const halfW = profile * (fish.bodyWidth * 0.56) * fish.size;
      const dorsalZ = profile * (fish.bodyWidth * 0.34) * fish.size;

      const angle = fish.spineAngles[i] ?? fish.heading;
      const perpX = -Math.sin(angle);
      const perpY = Math.cos(angle);

      positions.push(
        seg.x + perpX * halfW, seg.y + perpY * halfW, 0,
        seg.x, seg.y, dorsalZ,
        seg.x - perpX * halfW, seg.y - perpY * halfW, 0
      );

      normals.push(
        perpX * 0.55, perpY * 0.55, 0.84,
        0, 0, 1.0,
        -perpX * 0.55, -perpY * 0.55, 0.84
      );

      // UV: u = left(0) -> center(0.5) -> right(1), v = snout(1) -> tail(0)
      const v = 1 - t;
      uvs.push(0, v, 0.5, v, 1, v);
    }

    for (let i = 0; i < count - 1; i++) {
      const l0 = i * 3;
      const c0 = i * 3 + 1;
      const r0 = i * 3 + 2;
      const l1 = (i + 1) * 3;
      const c1 = (i + 1) * 3 + 1;
      const r1 = (i + 1) * 3 + 2;

      indices.push(l0, l1, c0, c0, l1, c1);
      indices.push(c0, c1, r0, r0, c1, r1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private buildPectoralFinGeometry(fish: FishState, isLeft: boolean): THREE.BufferGeometry {
    const finLen = fish.bodyLength * fish.size * 0.17;
    const finSpread = fish.bodyWidth * fish.size * 0.92;
    const sign = isLeft ? -1 : 1;

    // Rounded leaf/fan fin swept gracefully backward
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(
      sign * finSpread * 0.55, finLen * 0.12,
      sign * finSpread * 1.05, -finLen * 0.35,
      sign * finSpread * 0.65, -finLen * 0.95
    );
    shape.bezierCurveTo(
      sign * finSpread * 0.3, -finLen * 1.08,
      sign * finSpread * 0.08, -finLen * 0.72,
      0, -finLen * 0.25
    );
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 10);
    normalizePlanarUVs(geo);
    geo.computeVertexNormals();
    return geo;
  }

  private buildPelvicFinGeometry(fish: FishState, isLeft: boolean): THREE.BufferGeometry {
    const finLen = fish.bodyLength * fish.size * 0.10;
    const finSpread = fish.bodyWidth * fish.size * 0.58;
    const sign = isLeft ? -1 : 1;

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(
      sign * finSpread * 0.6, -finLen * 0.1,
      sign * finSpread * 0.85, -finLen * 0.65,
      sign * finSpread * 0.35, -finLen
    );
    shape.quadraticCurveTo(sign * finSpread * 0.05, -finLen * 0.6, 0, -finLen * 0.2);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 8);
    normalizePlanarUVs(geo);
    geo.computeVertexNormals();
    return geo;
  }

  private buildDorsalFinGeometry(fish: FishState): THREE.BufferGeometry {
    const segCount = 6; // spans spine joints 4..9
    const positions = new Float32Array(segCount * 2 * 3);
    const normals = new Float32Array(segCount * 2 * 3);
    const uvs = new Float32Array(segCount * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < segCount; i++) {
      const t = i / (segCount - 1);
      uvs[i * 4] = 0.5;
      uvs[i * 4 + 1] = 1 - t;
      uvs[i * 4 + 2] = 0.5;
      uvs[i * 4 + 3] = 0.1;

      normals[i * 6 + 2] = 1;
      normals[i * 6 + 5] = 1;
    }

    for (let i = 0; i < segCount - 1; i++) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    void fish;
    return geo;
  }

  private buildTailFinGeometry(fish: FishState): THREE.BufferGeometry {
    const tailLen = fish.bodyLength * fish.size * 0.24;
    const tailSpread = fish.bodyWidth * fish.size * 0.85;

    // Graceful bilobed veil tail
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(
      -tailSpread * 0.55, -tailLen * 0.25,
      -tailSpread * 1.0, -tailLen * 0.72,
      -tailSpread * 0.72, -tailLen
    );
    shape.bezierCurveTo(
      -tailSpread * 0.35, -tailLen * 0.92,
      -tailSpread * 0.14, -tailLen * 0.62,
      0, -tailLen * 0.58
    );
    shape.bezierCurveTo(
      tailSpread * 0.14, -tailLen * 0.62,
      tailSpread * 0.35, -tailLen * 0.92,
      tailSpread * 0.72, -tailLen
    );
    shape.bezierCurveTo(
      tailSpread * 1.0, -tailLen * 0.72,
      tailSpread * 0.55, -tailLen * 0.25,
      0, 0
    );

    const geo = new THREE.ShapeGeometry(shape, 12);
    normalizePlanarUVs(geo);
    geo.computeVertexNormals();
    return geo;
  }

  update(fish: FishState, showSpine: boolean, isSelected: boolean, waterColorHex: number): void {
    const geo = this.bodyMesh.geometry;
    const posAttr = geo.attributes['position'] as THREE.BufferAttribute;
    const normAttr = geo.attributes['normal'] as THREE.BufferAttribute;
    const count = fish.spine.length;

    if (posAttr.count < count * 3) {
      this.bodyMesh.geometry.dispose();
      this.bodyMesh.geometry = this.buildBodyGeometry(fish);
      return;
    }

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const seg = fish.spine[i];
      const profile = this.getBodyProfile(t);
      const halfW = profile * (fish.bodyWidth * 0.56) * fish.size;
      const dorsalZ = profile * (fish.bodyWidth * 0.34) * fish.size;

      const angle = fish.spineAngles[i] ?? fish.heading;
      const perpX = -Math.sin(angle);
      const perpY = Math.cos(angle);

      const li = i * 3;
      const ci = i * 3 + 1;
      const ri = i * 3 + 2;

      posAttr.setXYZ(li, seg.x + perpX * halfW, seg.y + perpY * halfW, 0);
      posAttr.setXYZ(ci, seg.x, seg.y, dorsalZ);
      posAttr.setXYZ(ri, seg.x - perpX * halfW, seg.y - perpY * halfW, 0);

      // Update surface normals dynamically as fish turns
      normAttr.setXYZ(li, perpX * 0.55, perpY * 0.55, 0.84);
      normAttr.setXYZ(ci, 0, 0, 1.0);
      normAttr.setXYZ(ri, -perpX * 0.55, -perpY * 0.55, 0.84);
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    geo.computeBoundingSphere();

    // Depth tint & translucency (deep koi take on subtle teal water veil)
    this.waterTint.setHex(waterColorHex).lerp(new THREE.Color(0x0f5b66), 0.35);
    this.tintColor.setHex(0xffffff).lerp(this.waterTint, fish.depth * 0.52);
    const bodyMat = this.bodyMesh.material as THREE.MeshPhongMaterial;
    bodyMat.color.copy(this.tintColor);
    bodyMat.opacity = 1.0 - fish.depth * 0.24;

    // Eyes nestled on snout flanks
    const headIdx = 1;
    const headPos = fish.spine[headIdx];
    const headAngle = fish.spineAngles[headIdx];
    const eyeSpread = fish.bodyWidth * fish.size * 0.30;
    const eyeZ = fish.bodyWidth * fish.size * 0.18;
    const headPerpX = -Math.sin(headAngle);
    const headPerpY = Math.cos(headAngle);

    this.leftEyeMesh.position.set(
      headPos.x + headPerpX * eyeSpread,
      headPos.y + headPerpY * eyeSpread,
      eyeZ
    );
    this.rightEyeMesh.position.set(
      headPos.x - headPerpX * eyeSpread,
      headPos.y - headPerpY * eyeSpread,
      eyeZ
    );

    // Pectoral Fins at shoulder
    const shoulderIdx = 3;
    const shoulderPos = fish.spine[shoulderIdx];
    const shoulderAngle = fish.spineAngles[shoulderIdx];
    const finFlutter = Math.sin(fish.tailPhase * 1.4) * 0.14;
    const shoulderSpread = fish.bodyWidth * fish.size * 0.30;
    const shPerpX = -Math.sin(shoulderAngle);
    const shPerpY = Math.cos(shoulderAngle);

    this.leftFinMesh.position.set(
      shoulderPos.x + shPerpX * shoulderSpread,
      shoulderPos.y + shPerpY * shoulderSpread,
      0.004
    );
    this.leftFinMesh.rotation.z = shoulderAngle - Math.PI / 2 + finFlutter;

    this.rightFinMesh.position.set(
      shoulderPos.x - shPerpX * shoulderSpread,
      shoulderPos.y - shPerpY * shoulderSpread,
      0.004
    );
    this.rightFinMesh.rotation.z = shoulderAngle - Math.PI / 2 - finFlutter;

    // Pelvic Fins at belly
    const pelvicIdx = 7;
    const pelvicPos = fish.spine[pelvicIdx];
    const pelvicAngle = fish.spineAngles[pelvicIdx];
    const pelSpread = fish.bodyWidth * fish.size * 0.20;
    const pelPerpX = -Math.sin(pelvicAngle);
    const pelPerpY = Math.cos(pelvicAngle);

    this.leftPelvicMesh.position.set(
      pelvicPos.x + pelPerpX * pelSpread,
      pelvicPos.y + pelPerpY * pelSpread,
      0.002
    );
    this.leftPelvicMesh.rotation.z = pelvicAngle - Math.PI / 2 - finFlutter * 0.6;

    this.rightPelvicMesh.position.set(
      pelvicPos.x - pelPerpX * pelSpread,
      pelvicPos.y - pelPerpY * pelSpread,
      0.002
    );
    this.rightPelvicMesh.rotation.z = pelvicAngle - Math.PI / 2 + finFlutter * 0.6;

    // Dorsal Fin ribbon waving gently along spine 4..9
    const dorsalAttr = this.dorsalFinMesh.geometry.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < 6; i++) {
      const idx = 4 + i;
      const seg = fish.spine[idx];
      const ang = fish.spineAngles[idx];
      const sway = Math.sin(fish.tailPhase - i * 0.45) * fish.bodyWidth * fish.size * 0.14;
      const px = -Math.sin(ang);
      const py = Math.cos(ang);
      const ridgeZ = this.getBodyProfile(idx / (count - 1)) * fish.bodyWidth * fish.size * 0.35;
      dorsalAttr.setXYZ(i * 2, seg.x, seg.y, ridgeZ);
      dorsalAttr.setXYZ(i * 2 + 1, seg.x + px * sway, seg.y + py * sway, ridgeZ + fish.bodyWidth * fish.size * 0.16);
    }
    dorsalAttr.needsUpdate = true;

    // Tail Fin at caudal peduncle
    const tailIdx = count - 1;
    const tailPos = fish.spine[tailIdx];
    const tailAngle = fish.spineAngles[tailIdx];
    const tailWag = Math.sin(fish.tailPhase - Math.PI * 2.3) * 0.22;
    this.tailFinMesh.position.set(tailPos.x, tailPos.y, 0.005);
    this.tailFinMesh.rotation.z = tailAngle - Math.PI / 2 + tailWag;

    // Sync fin depth transparency with fish depth
    const finOpacity = (1.0 - fish.depth * 0.35) * 0.78;
    (this.leftFinMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity;
    (this.rightFinMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity;
    (this.leftPelvicMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity * 0.85;
    (this.rightPelvicMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity * 0.85;
    (this.tailFinMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity * 1.05;
    (this.dorsalFinMesh.material as THREE.MeshLambertMaterial).opacity = finOpacity * 0.72;

    // Soft Gaussian shadow below fish
    const midPos = fish.spine[5];
    const shadowOffset = 0.025 + fish.depth * 0.035;
    this.shadowMesh.position.set(
      midPos.x + shadowOffset,
      midPos.y - shadowOffset,
      -0.38
    );
    this.shadowMesh.rotation.z = fish.spineAngles[4] ?? fish.heading;
    const shadowScale = 1.0 + fish.depth * 0.25;
    this.shadowMesh.scale.set(shadowScale, shadowScale, 1);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity =
      0.42 * (1.0 - fish.depth * 0.35);

    // Selection ring tracking center of fish
    this.selectionRingMesh.visible = isSelected;
    if (isSelected) {
      this.selectionRingMesh.position.set(midPos.x, midPos.y, 0.01);
      this.selectionRingMesh.rotation.z += 0.015;
    }

    // Procedural Spine Debug View
    this.spineLineMesh.visible = showSpine;
    if (showSpine) {
      const lineAttr = this.spineLineMesh.geometry.attributes['position'] as THREE.BufferAttribute;
      for (let j = 0; j < count; j++) {
        lineAttr.setXYZ(j, fish.spine[j].x, fish.spine[j].y, 0.035);
      }
      lineAttr.needsUpdate = true;
    }

    // Depth layer between pond bed (-0.5) and water surface (0.5)
    this.group.position.z = 0.1 + (1 - fish.depth) * 0.28;
  }

  addToScene(scene: THREE.Scene): void {
    scene.add(this.group);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.bodyMesh.geometry.dispose();
    (this.bodyMesh.material as THREE.Material).dispose();
    this.bodyTexture.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.leftFinMesh.geometry.dispose();
    (this.leftFinMesh.material as THREE.Material).dispose();
    this.rightFinMesh.geometry.dispose();
    (this.rightFinMesh.material as THREE.Material).dispose();
    this.leftPelvicMesh.geometry.dispose();
    (this.leftPelvicMesh.material as THREE.Material).dispose();
    this.rightPelvicMesh.geometry.dispose();
    (this.rightPelvicMesh.material as THREE.Material).dispose();
    this.tailFinMesh.geometry.dispose();
    (this.tailFinMesh.material as THREE.Material).dispose();
    this.dorsalFinMesh.geometry.dispose();
    (this.dorsalFinMesh.material as THREE.Material).dispose();
    this.leftEyeMesh.geometry.dispose();
    (this.leftEyeMesh.material as THREE.Material).dispose();
    this.rightEyeMesh.geometry.dispose();
    (this.rightEyeMesh.material as THREE.Material).dispose();
    this.selectionRingMesh.geometry.dispose();
    (this.selectionRingMesh.material as THREE.Material).dispose();
    this.spineLineMesh.geometry.dispose();
    (this.spineLineMesh.material as THREE.Material).dispose();
  }
}
