import { type FishState, KOI_VARIETIES } from '../types';
import './KoiInspector.css';

interface Props {
  fish: FishState | null;
  onClose: () => void;
}

export function KoiInspector({ fish, onClose }: Props) {
  if (!fish) return null;

  const variety = KOI_VARIETIES[fish.colorPalette % KOI_VARIETIES.length];
  const lengthCm = Math.round(fish.bodyLength * 110);
  const speedCms = Math.round(fish.speed * 120);

  const depthLabel =
    fish.depth < 0.2
      ? 'Surface Sunlit'
      : fish.depth < 0.6
      ? 'Mid-depth Current'
      : 'Deep Bottom';

  const motionDescriptions: Record<string, string> = {
    cruise: 'Cruising peacefully along pond current',
    glide: 'Gliding effortlessly with trailing tail waves',
    turn: 'Banking gracefully to redirect path',
    burst: 'Startled burst acceleration',
    hover: 'Hovering gently in tranquil water',
    investigate: 'Curiously investigating surface ripple',
    feed: 'Eagerly surfacing to feed on pellets',
  };

  const stateDesc = motionDescriptions[fish.motionState] || 'Swimming';

  return (
    <aside
      className="koi-inspector"
      role="region"
      aria-label={`Koi Inspector: ${variety.name}`}
    >
      <div className="inspector-header">
        <div className="variety-badge">
          <span className="kanji-glyph">{variety.kanji}</span>
          <div className="variety-names">
            <h4 className="variety-title">{variety.name}</h4>
            <span className="variety-romaji">{variety.romaji}</span>
          </div>
        </div>
        <button
          className="inspector-close"
          onClick={onClose}
          aria-label="Close inspector"
          title="Close (Esc)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <p className="variety-desc">{variety.description}</p>

      <div className="inspector-metrics">
        <div className="metric-item">
          <span className="metric-label">Length</span>
          <span className="metric-val">{lengthCm} <small>cm</small></span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Velocity</span>
          <span className="metric-val">{speedCms} <small>cm/s</small></span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Depth</span>
          <span className="metric-val">{depthLabel}</span>
        </div>
      </div>

      <div className="inspector-status">
        <span className="status-indicator" />
        <span className="status-text">{stateDesc}</span>
      </div>
    </aside>
  );
}
