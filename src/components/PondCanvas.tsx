import { useRef, useCallback, useState, useEffect } from 'react';
import { usePond } from '../hooks/usePond';
import { usePondStore } from '../store/pondStore';
import type { FishState } from '../types';
import './PondCanvas.css';

export type InteractionMode = 'attract' | 'scatter' | 'feed' | 'blossom';

interface Props {
  mode: InteractionMode;
  onInteract?: () => void;
  selectedFishId: number | null;
  onFishSelected: (fish: FishState | null) => void;
  onRegisterBeckon?: (beckonFn: (fishId: number) => void) => void;
}

export function PondCanvas({
  mode,
  onInteract,
  selectedFishId,
  onFishSelected,
  onRegisterBeckon,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDraggingRef = useRef(false);
  const lastDragTimeRef = useRef(0);
  const lastHoverCheckRef = useRef(0);
  const [hoveringFish, setHoveringFish] = useState(false);

  const setHasUserGesture = usePondStore((s) => s.setHasUserGesture);
  const dismissHint = usePondStore((s) => s.dismissHint);

  const { interactions, webglAvailable } = usePond(
    canvasRef as React.RefObject<HTMLCanvasElement>,
    onFishSelected,
    selectedFishId
  );

  useEffect(() => {
    onRegisterBeckon?.(interactions.beckonFish);
  }, [onRegisterBeckon, interactions.beckonFish]);

  const triggerModeAction = useCallback(
    (x: number, y: number) => {
      switch (mode) {
        case 'attract':
          interactions.attractToPoint(x, y);
          break;
        case 'scatter':
          interactions.scatter(x, y);
          break;
        case 'feed':
          interactions.feed(x, y);
          break;
        case 'blossom':
          interactions.dropBlossom(x, y);
          break;
      }
    },
    [mode, interactions]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      setHasUserGesture();
      dismissHint();
      onInteract?.();

      isDraggingRef.current = true;
      lastDragTimeRef.current = performance.now();

      const { clientX: x, clientY: y } = e;

      // In Attract mode, clicking directly on a koi opens/focuses its Inspector card
      if (mode === 'attract') {
        const clickedFish = interactions.selectFishAt(x, y);
        if (clickedFish) {
          interactions.wakeRipple(x, y);
          return;
        }
      }

      triggerModeAction(x, y);
    },
    [mode, interactions, triggerModeAction, setHasUserGesture, dismissHint, onInteract]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const now = performance.now();
      const { clientX: x, clientY: y } = e;

      if (isDraggingRef.current) {
        const minInterval = mode === 'attract' ? 85 : 165;
        if (now - lastDragTimeRef.current >= minInterval) {
          lastDragTimeRef.current = now;
          if (mode === 'attract') {
            interactions.wakeRipple(x, y);
          } else {
            triggerModeAction(x, y);
          }
        }
        return;
      }

      if (mode === 'attract' && e.pointerType === 'mouse') {
        if (now - lastHoverCheckRef.current >= 70) {
          lastHoverCheckRef.current = now;
          const overFish = interactions.hasFishAt(x, y);
          setHoveringFish(overFish);
        }
      } else if (hoveringFish) {
        setHoveringFish(false);
      }
    },
    [mode, interactions, triggerModeAction, hoveringFish]
  );

  const handlePointerUp = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  if (!webglAvailable) {
    return (
      <div className="webgl-fallback" role="main">
        <div className="pond-icon" aria-hidden="true">和</div>
        <h2>Living Pond needs WebGL</h2>
        <p>
          Your browser doesn&apos;t support WebGL, which is required for the animated pond.
          Try updating your browser or enabling hardware acceleration in your browser settings.
        </p>
      </div>
    );
  }

  return (
    <div className={`pond-canvas-wrapper ${hoveringFish ? 'cursor-koi' : ''}`}>
      <canvas
        ref={canvasRef}
        className="pond-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          isDraggingRef.current = false;
          setHoveringFish(false);
        }}
        aria-label="Living Pond — click or drag to interact with the koi fish"
        role="img"
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
