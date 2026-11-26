// usePond — hook running the pond simulation, minnows, blossoms, and Three.js renderer loop

import { useEffect, useRef, useCallback, useState } from 'react';
import { PondSimulation } from '../simulation/PondSimulation';
import { PondRenderer } from '../rendering/PondRenderer';
import { SimClock } from '../simulation/SimClock';
import { usePondStore } from '../store/pondStore';
import { pondAudio } from '../utils/audio';
import type { FishState } from '../types';

export interface PondInteractions {
  attractToPoint: (cssX: number, cssY: number) => void;
  scatter: (cssX: number, cssY: number) => void;
  feed: (cssX: number, cssY: number) => void;
  dropBlossom: (cssX: number, cssY: number) => void;
  wakeRipple: (cssX: number, cssY: number) => void;
  selectFishAt: (cssX: number, cssY: number) => FishState | null;
  hasFishAt: (cssX: number, cssY: number) => boolean;
  beckonFish: (fishId: number) => void;
}

function snapshotFish(f: FishState): FishState {
  return {
    ...f,
    position: { ...f.position },
    velocity: { ...f.velocity },
  };
}

export function usePond(
  canvasRef: React.RefObject<HTMLCanvasElement>,
  onFishSelected?: (fish: FishState | null) => void,
  selectedFishId?: number | null
): {
  interactions: PondInteractions;
  webglAvailable: boolean;
} {
  const sim = useRef<PondSimulation | null>(null);
  const renderer = useRef<PondRenderer | null>(null);
  const clock = useRef<SimClock>(new SimClock(1 / 60));
  const rafId = useRef<number>(0);
  const [webglAvailable, setWebglAvailable] = useState(true);

  const settings = usePondStore((s) => s.settings);
  const isPaused = usePondStore((s) => s.isPaused);
  const settingsRef = useRef(settings);
  const isPausedRef = useRef(isPaused);
  const selectedFishIdRef = useRef<number | null>(selectedFishId ?? null);
  const onFishSelectedRef = useRef(onFishSelected);

  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);
  useEffect(() => { selectedFishIdRef.current = selectedFishId ?? null; }, [selectedFishId]);
  useEffect(() => { onFishSelectedRef.current = onFishSelected; }, [onFishSelected]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const s = new PondSimulation(42);
    s.init(settingsRef.current.fishCount, settingsRef.current.minnowCount);
    s.onNibble = () => {
      pondAudio.playNibble();
    };
    sim.current = s;

    const r = new PondRenderer(canvas);
    const ok = r.init(settingsRef.current.atmosphere);
    setWebglAvailable(ok);
    renderer.current = r;

    if (!ok) {
      return () => {
        r.dispose();
        sim.current = null;
        renderer.current = null;
      };
    }

    r.setVisualQuality(settingsRef.current.visualQuality);
    r.setDebugSpine(settingsRef.current.debugSpine);
    r.setSelectedFishId(selectedFishIdRef.current);

    if (isPausedRef.current) {
      clock.current.pause();
    } else {
      clock.current.resume();
    }

    const resize = () => {
      const { innerWidth: w, innerHeight: h } = window;
      r.resize(w, h);
    };
    resize();

    let lastInspectorSync = 0;

    const loop = (now: number) => {
      rafId.current = requestAnimationFrame(loop);

      const cfg = settingsRef.current;
      const isRaining = cfg.atmosphere === 'rain';

      if (!isPausedRef.current) {
        const steps = clock.current.tick(now / 1000);
        for (let i = 0; i < steps; i++) {
          s.step(1 / 60, cfg.motionIntensity, isRaining, cfg.reducedMotion);
        }
      }

      r.setVisualQuality(cfg.visualQuality);
      r.setDebugSpine(cfg.debugSpine);
      r.syncFish(s.fish);
      r.syncMinnows(s.minnows);
      r.syncRipples(s.ripples);
      r.syncFood(s.food);
      r.syncBlossoms(s.blossoms);
      r.render(now);

      // Throttled (~10 Hz) live telemetry update when a koi is inspected
      const activeId = selectedFishIdRef.current;
      if (activeId !== null && now - lastInspectorSync >= 100 && onFishSelectedRef.current) {
        lastInspectorSync = now;
        const liveFish = s.getFishById(activeId);
        onFishSelectedRef.current(liveFish ? snapshotFish(liveFish) : null);
      }
    };
    rafId.current = requestAnimationFrame(loop);

    const ro = new ResizeObserver(resize);
    ro.observe(document.documentElement);

    const onVisChange = () => {
      if (document.hidden) {
        clock.current.pause();
      } else if (!isPausedRef.current) {
        clock.current.resume();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelAnimationFrame(rafId.current);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      r.dispose();
      sim.current = null;
      renderer.current = null;
    };
  }, [canvasRef]);

  // Sync selected fish ID
  useEffect(() => {
    renderer.current?.setSelectedFishId(selectedFishId ?? null);
    if (sim.current) {
      sim.current.selectedFishId = selectedFishId ?? null;
    }
  }, [selectedFishId]);

  // Fish count changes
  useEffect(() => {
    sim.current?.resize(settings.fishCount);
  }, [settings.fishCount]);

  // Minnow count changes
  useEffect(() => {
    sim.current?.resizeMinnows(settings.minnowCount);
  }, [settings.minnowCount]);

  // Atmosphere changes
  useEffect(() => {
    renderer.current?.setAtmosphere(settings.atmosphere);
  }, [settings.atmosphere]);

  // Visual quality changes
  useEffect(() => {
    renderer.current?.setVisualQuality(settings.visualQuality);
  }, [settings.visualQuality]);

  // Debug spine
  useEffect(() => {
    renderer.current?.setDebugSpine(settings.debugSpine);
  }, [settings.debugSpine]);

  // Pause/resume
  useEffect(() => {
    if (isPaused) {
      clock.current.pause();
    } else if (!document.hidden) {
      clock.current.resume();
    }
  }, [isPaused]);

  const interactions: PondInteractions = {
    attractToPoint: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return;
      const world = r.screenToWorld(cssX, cssY);
      s.attractToPoint(world, 3.2, 0.95, 6);
      pondAudio.playDrop(390, 0.85);
    }, []),

    scatter: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return;
      const world = r.screenToWorld(cssX, cssY);
      s.scatter(world);
      pondAudio.playSplash(1.1);
    }, []),

    feed: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return;
      const world = r.screenToWorld(cssX, cssY);
      s.feed(world);
      pondAudio.playDrop(520, 1.0);
    }, []),

    dropBlossom: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return;
      const world = r.screenToWorld(cssX, cssY);
      s.dropBlossom(world);
      pondAudio.playDrop(440, 0.75);
    }, []),

    wakeRipple: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return;
      const world = r.screenToWorld(cssX, cssY);
      s.addRipple(world, 'fish');
      s.attractToPoint(world, 1.6, 0.48, 2.2);
    }, []),

    selectFishAt: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return null;
      const world = r.screenToWorld(cssX, cssY);
      const clicked = s.getFishAt(world, 0.12);
      if (onFishSelectedRef.current) {
        onFishSelectedRef.current(clicked ? snapshotFish(clicked) : null);
      }
      return clicked;
    }, []),

    hasFishAt: useCallback((cssX: number, cssY: number) => {
      const r = renderer.current;
      const s = sim.current;
      if (!r || !s) return false;
      const world = r.screenToWorld(cssX, cssY);
      return s.getFishAt(world, 0.12) !== null;
    }, []),

    beckonFish: useCallback((fishId: number) => {
      const s = sim.current;
      if (!s) return;
      const fish = s.getFishById(fishId);
      if (!fish) return;
      // Gently surface and draw the selected koi toward the center of the pond
      const targetPos = { x: fish.position.x * 0.4, y: fish.position.y * 0.4 };
      fish.target = {
        position: targetPos,
        type: 'orbit',
        strength: 2.8,
        expiresAt: s.time + 5.0,
      };
      fish.motionState = 'investigate';
      fish.stateTimer = 2.6;
      fish.depthTarget = 0.04;
      s.addRipple(fish.position, 'tap');
      pondAudio.playDrop(460, 0.9);
      if (onFishSelectedRef.current) {
        onFishSelectedRef.current(snapshotFish(fish));
      }
    }, []),
  };

  return {
    interactions,
    webglAvailable,
  };
}
