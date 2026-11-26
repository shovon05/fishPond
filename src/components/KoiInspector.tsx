import { type FishState, KOI_VARIETIES } from '../types';
import './KoiInspector.css';

interface Props {
  fish: FishState | null;
  onClose: () => void;
  onBeckon?: (fishId: number) => void;
}

function hexNumToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export function KoiInspector({ fish, onClose, onBeckon }: Props) {
  if (!fish) return null;

  const variety = KOI_VARIETIES[fish.colorPalette % KOI_VARIETIES.length];
  const lengthCm = Math.round(fish.bodyLength * 185 * fish.size);
  const speedCms = Math.round(fish.speed * 140);

  const depthLabel =
    fish.depth < 0.2
      ? 'Surface'
      : fish.depth < 0.55
      ? 'Midwater'
      : 'Deep Bed';

  const motionDescriptions: Record<string, string> = {
    cruise: 'Cruising calmly along the pond current',
    glide: 'Gliding smoothly with trailing tail waves',
    turn: 'Banking gracefully into a new curve',
    burst: 'Darting swiftly from a surface stir',
    hover: 'Poised gently in still water',
    investigate: 'Turning curiously toward surface ripples',
    feed: 'Rising swiftly toward floating pellets',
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
          <span
            className="kanji-glyph"
            style={{
              background: `linear-gradient(135deg, ${hexNumToCss(variety.baseColor)}28, ${hexNumToCss(variety.accentColor)}38)`,
            }}
          >
            {variety.kanji}
            <span
              className="variety-swatch"
              style={{
                background: `linear-gradient(135deg, ${hexNumToCss(variety.baseColor)} 45%, ${hexNumToCss(variety.accentColor)} 55%)`,
              }}
              aria-hidden="true"
            />
          </span>
          <div className="variety-names">
            <h4 className="variety-title">{variety.name}</h4>
            <span className="variety-romaji">{variety.romaji} · #{fish.id + 1}</span>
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
          <span className="metric-label">Speed</span>
          <span className="metric-val">{speedCms} <small>cm/s</small></span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Depth</span>
          <span className="metric-val">{depthLabel}</span>
        </div>
      </div>

      <div className="inspector-footer">
        <div className="inspector-status">
          <span className="status-indicator" />
          <span className="status-text">{stateDesc}</span>
        </div>
        {onBeckon && (
          <button
            className="inspector-beckon-btn"
            onClick={() => onBeckon(fish.id)}
            title="Draw this koi gracefully to the surface"
          >
            Beckon
          </button>
        )}
      </div>
    </aside>
  );
}
