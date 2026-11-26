import { usePondStore } from '../store/pondStore';
import type { AtmospherePreset } from '../types';
import './HUD.css';

const ATMOSPHERES: Array<{ id: AtmospherePreset; kanji: string; label: string }> = [
  { id: 'dawn', kanji: '曙', label: 'Dawn' },
  { id: 'noon', kanji: '昼', label: 'Noon' },
  { id: 'dusk', kanji: '夕', label: 'Dusk' },
  { id: 'night', kanji: '夜', label: 'Night' },
  { id: 'rain', kanji: '雨', label: 'Rain' },
];

export function IdentityBadge() {
  const isAmbientMode = usePondStore((s) => s.isAmbientMode);

  return (
    <div className={`identity-badge ${isAmbientMode ? 'ambient-hidden' : ''}`} aria-hidden="true">
      <div className="identity-kanji">和</div>
      <div className="identity-copy">
        <span className="identity-name">Living Pond</span>
        <span className="identity-tagline">Autonomous Koi Ecology</span>
      </div>
    </div>
  );
}

export function AtmosphereQuickBar() {
  const isAmbientMode = usePondStore((s) => s.isAmbientMode);
  const atmosphere = usePondStore((s) => s.settings.atmosphere);
  const updateSetting = usePondStore((s) => s.updateSetting);

  if (isAmbientMode) return null;

  return (
    <div className="atmosphere-quick-bar" role="group" aria-label="Quick atmosphere switcher">
      {ATMOSPHERES.map((atm) => (
        <button
          key={atm.id}
          className={`atm-quick-btn ${atmosphere === atm.id ? 'active' : ''}`}
          onClick={() => updateSetting('atmosphere', atm.id)}
          title={`Switch to ${atm.label}`}
          aria-pressed={atmosphere === atm.id}
        >
          <span className="atm-kanji">{atm.kanji}</span>
          <span className="atm-text">{atm.label}</span>
        </button>
      ))}
    </div>
  );
}

export function InteractionHint() {
  const showHint = usePondStore((s) => s.settings.showHint);
  const isAmbientMode = usePondStore((s) => s.isAmbientMode);

  if (!showHint || isAmbientMode) return null;

  return (
    <div className="interaction-hint" aria-hidden="true">
      <span>Touch pond to interact · Select any koi to inspect</span>
    </div>
  );
}

export function AmbientRevealHint() {
  const isAmbientMode = usePondStore((s) => s.isAmbientMode);
  if (!isAmbientMode) return null;

  return (
    <div className="ambient-reveal-hint" aria-live="polite">
      Press H or Tab to exit ambient view
    </div>
  );
}
