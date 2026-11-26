import { useState, useEffect, useRef, useCallback } from 'react';
import { PondCanvas, type InteractionMode } from './components/PondCanvas';
import { ControlDock } from './components/ControlDock';
import { SettingsPanel } from './components/SettingsPanel';
import { KoiInspector } from './components/KoiInspector';
import { IdentityBadge, AtmosphereQuickBar, InteractionHint, AmbientRevealHint } from './components/HUD';
import { usePondStore } from './store/pondStore';
import { pondAudio } from './utils/audio';
import type { FishState, AtmospherePreset } from './types';
import './App.css';

export default function App() {
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('attract');
  const [selectedFish, setSelectedFish] = useState<FishState | null>(null);
  const beckonRef = useRef<((fishId: number) => void) | null>(null);

  const registerBeckon = useCallback((fn: (fishId: number) => void) => {
    beckonRef.current = fn;
  }, []);

  const toggleAmbientMode = usePondStore((s) => s.toggleAmbientMode);
  const isAmbientMode = usePondStore((s) => s.isAmbientMode);
  const togglePause = usePondStore((s) => s.togglePause);
  const toggleSettingsPanel = usePondStore((s) => s.toggleSettingsPanel);
  const soundEnabled = usePondStore((s) => s.settings.soundEnabled);
  const soundVolume = usePondStore((s) => s.settings.soundVolume);
  const hasUserGesture = usePondStore((s) => s.hasUserGesture);
  const fishCount = usePondStore((s) => s.settings.fishCount);
  const debugSpine = usePondStore((s) => s.settings.debugSpine);
  const updateSetting = usePondStore((s) => s.updateSetting);
  const resetToDefaults = usePondStore((s) => s.resetToDefaults);

  // Sound sync (also re-attempts resume cleanly after first user gesture)
  useEffect(() => {
    if (soundEnabled) {
      pondAudio.start(soundVolume);
    } else {
      pondAudio.stop();
    }
  }, [soundEnabled, soundVolume, hasUserGesture]);

  // Keyboard shortcuts matching Nagomi conventions + Living Pond
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          // Space: Scatter fish
          setInteractionMode('scatter');
          break;
        case 'Tab':
        case 'h':
        case 'H':
          e.preventDefault();
          // Hide / Show UI (Ambient mode)
          toggleAmbientMode();
          break;
        case 'Escape':
          if (selectedFish) {
            setSelectedFish(null);
          }
          break;
        case 'd':
        case 'D':
          // Toggle procedural spine debug view
          updateSetting('debugSpine', !debugSpine);
          break;
        case '[':
          // Decrease fish count
          updateSetting('fishCount', Math.max(4, fishCount - 1));
          break;
        case ']':
          // Increase fish count
          updateSetting('fishCount', Math.min(32, fishCount + 1));
          break;
        case 'r':
        case 'R':
          if (!e.ctrlKey && !e.metaKey) {
            resetToDefaults();
          }
          break;
        case 'a':
        case 'A':
          setInteractionMode('attract');
          break;
        case 's':
        case 'S':
          if (!e.ctrlKey && !e.metaKey) {
            setInteractionMode('scatter');
          }
          break;
        case 'f':
        case 'F':
          setInteractionMode('feed');
          break;
        case 'b':
        case 'B':
          setInteractionMode('blossom');
          break;
        case 'p':
        case 'P':
          togglePause();
          break;
        case ',':
          toggleSettingsPanel();
          break;
        case '1':
          updateSetting('atmosphere', 'dawn' as AtmospherePreset);
          break;
        case '2':
          updateSetting('atmosphere', 'noon' as AtmospherePreset);
          break;
        case '3':
          updateSetting('atmosphere', 'dusk' as AtmospherePreset);
          break;
        case '4':
          updateSetting('atmosphere', 'night' as AtmospherePreset);
          break;
        case '5':
          updateSetting('atmosphere', 'rain' as AtmospherePreset);
          break;
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    togglePause,
    toggleAmbientMode,
    toggleSettingsPanel,
    fishCount,
    debugSpine,
    updateSetting,
    resetToDefaults,
    selectedFish,
  ]);

  return (
    <div className="app" aria-label="Living Pond application">
      <PondCanvas
        mode={interactionMode}
        selectedFishId={selectedFish?.id ?? null}
        onFishSelected={setSelectedFish}
        onRegisterBeckon={registerBeckon}
      />
      <IdentityBadge />
      <AtmosphereQuickBar />
      <InteractionHint />
      <AmbientRevealHint />
      {!isAmbientMode && (
        <KoiInspector
          fish={selectedFish}
          onClose={() => setSelectedFish(null)}
          onBeckon={(id) => beckonRef.current?.(id)}
        />
      )}
      <ControlDock mode={interactionMode} onModeChange={setInteractionMode} />
      <SettingsPanel />
    </div>
  );
}
