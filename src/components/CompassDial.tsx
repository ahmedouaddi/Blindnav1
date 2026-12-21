import { cardinalDirection, clockFaceDirection } from '../utils/geo';

interface CompassDialProps {
  headingDegrees: number | null;
  targetBearingDegrees: number | null;
  distanceLabel?: string;
  onTapDial: () => void;
}

/** Precision accessible compass & relative target clock-face dial */
export function CompassDial({
  headingDegrees,
  targetBearingDegrees,
  distanceLabel,
  onTapDial,
}: CompassDialProps) {
  const hasTarget = targetBearingDegrees !== null && Number.isFinite(targetBearingDegrees);
  const hasHeading = headingDegrees !== null && Number.isFinite(headingDegrees);

  const relativeAngle =
    hasTarget && hasHeading
      ? ((targetBearingDegrees - headingDegrees) % 360 + 360) % 360
      : hasTarget
        ? targetBearingDegrees
        : 0;

  const clockHour =
    hasTarget && hasHeading ? clockFaceDirection(headingDegrees, targetBearingDegrees) : null;

  const onAxis = hasTarget && hasHeading && (relativeAngle <= 25 || relativeAngle >= 335);

  // Cardinal ring rotates opposite user heading so "straight up" always matches where you face
  const ringRotation = hasHeading ? -headingDegrees : 0;

  const ticks = Array.from({ length: 12 }, (_, i) => i * 30);

  return (
    <button
      type="button"
      onClick={onTapDial}
      aria-label={
        hasTarget
          ? `Compass dial. Target ${
              clockHour !== null ? `at ${clockHour} o'clock` : cardinalDirection(targetBearingDegrees)
            }${distanceLabel ? `, ${distanceLabel}` : ''}. Tap to hear directional beacon.`
          : hasHeading
            ? `Compass facing ${cardinalDirection(headingDegrees)} at ${Math.round(
                headingDegrees
              )} degrees. Tap to announce heading.`
            : 'Compass waiting for heading. Tap to announce GPS status.'
      }
      className="group relative w-[112px] h-[112px] shrink-0 rounded-full focus-visible:outline-[3px] focus-visible:outline-[var(--focus)] transition-transform active:scale-95"
    >
      <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
        {/* Outer bezel */}
        <circle
          cx="60"
          cy="60"
          r="56"
          fill="var(--surface)"
          stroke={onAxis ? 'var(--success)' : 'var(--border-strong)'}
          strokeWidth={onAxis ? '3' : '2'}
        />

        {/* Rotating cardinal ring */}
        <g transform={`rotate(${ringRotation} 60 60)`} style={{ transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
          {ticks.map((deg) => {
            const isMajor = deg % 90 === 0;
            return (
              <line
                key={deg}
                x1="60"
                y1={isMajor ? '8' : '11'}
                x2="60"
                y2={isMajor ? '17' : '15'}
                stroke={deg === 0 ? 'var(--danger)' : isMajor ? 'var(--fg)' : 'var(--border-strong)'}
                strokeWidth={isMajor ? '2.5' : '1.5'}
                strokeLinecap="round"
                transform={`rotate(${deg} 60 60)`}
              />
            );
          })}
          <text
            x="60"
            y="28"
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="var(--danger)"
            style={{ fontFamily: 'JetBrains Mono, monospace' }}
          >
            N
          </text>
        </g>

        {/* Relative target bearing needle */}
        {hasTarget && (
          <g transform={`rotate(${relativeAngle} 60 60)`} style={{ transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
            <polygon
              points="60,12 52,27 68,27"
              fill={onAxis ? 'var(--success)' : 'var(--accent)'}
            />
          </g>
        )}

        {/* Inner face */}
        <circle cx="60" cy="60" r="32" fill="var(--surface-elevated)" stroke="var(--border)" strokeWidth="1.5" />
      </svg>

      {/* Center crisp numeric readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        {clockHour !== null ? (
          <>
            <span
              className={`font-mono-num text-lg font-bold leading-none ${
                onAxis ? 'text-[var(--success)]' : 'text-[var(--accent)]'
              }`}
            >
              {clockHour}:00
            </span>
            <span className="mt-0.5 text-[10px] font-bold text-[var(--fg-muted)] tracking-tight">
              {onAxis ? 'Ahead' : 'Clock'}
            </span>
          </>
        ) : hasHeading ? (
          <>
            <span className="font-mono-num text-base font-bold text-[var(--fg)] leading-none">
              {Math.round(headingDegrees)}°
            </span>
            <span className="mt-0.5 text-[10px] font-bold text-[var(--accent)]">
              {cardinalDirection(headingDegrees).slice(0, 2).toUpperCase()}
            </span>
          </>
        ) : (
          <span className="text-[10px] font-bold text-[var(--fg-muted)] leading-tight text-center px-2">
            Tap to<br />ping
          </span>
        )}
      </div>
    </button>
  );
}
