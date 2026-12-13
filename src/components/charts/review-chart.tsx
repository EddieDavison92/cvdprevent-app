import { useState } from 'react';
import { NHS_COLORS } from '@/lib/constants/colors';
import type { ReviewPoint } from '@/lib/utils/period-review';

const percent = (value: number) => `${Number(value.toFixed(2))}%`;

export function ReviewChart({ points }: { points: ReviewPoint[] }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const active = cursor === null ? null : points[cursor];
  const values = points.flatMap(p => [p.area, p.baseline]).filter((v): v is number => v !== null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25].find(n => (max - min) <= 4 * n) ?? 25;
  const bottom = Math.max(0, Math.min(100 - 2 * step, Math.floor(min / step) * step));
  const top = Math.min(100, Math.max(bottom + 2 * step, Math.ceil(max / step) * step));
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
  const x = (index: number) => `${index * 100 / (points.length - 1)}%`;
  const y = (value: number) => `${100 * (top - value) / (top - bottom || 1)}%`;

  return (
    <div className="relative mb-9 ml-14 mr-7 mt-5 h-36 text-[11px] tabular-nums text-slate-600">
      {ticks.map(tick => (
        <div key={tick} className="absolute w-full border-t border-slate-200" style={{ top: y(tick) }}>
          <span className="absolute right-full mr-2 -translate-y-1/2">{percent(tick)}</span>
        </div>
      ))}
      {points.map(({ label }, i) => i % 2 === 0 && (
        <span key={label} style={{ left: x(i) }} className={`absolute top-full mt-2 -translate-x-1/2 whitespace-nowrap ${i % 4 ? 'hidden sm:block' : ''}`}>
          {label}
        </span>
      ))}
      <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        {points.map(({ label, area }, i) => {
          if (area === null) return null;
          const previous = points[i - 1]?.area;
          return (
            <g key={label} stroke={NHS_COLORS.blue} strokeWidth={2}>
              {previous != null && <line x1={x(i - 1)} x2={x(i)} y1={y(previous)} y2={y(area)} />}
              <circle cx={x(i)} cy={y(area)} r={i === cursor ? 4.5 : 2.5} fill={NHS_COLORS.blue} />
            </g>
          );
        })}
      </svg>
      <input type="range" min={0} max={points.length - 1} value={cursor ?? points.length - 1}
        aria-label="England results by quarter" aria-valuetext={describe(active ?? points.at(-1)!)}
        className="absolute inset-0 m-0 h-full w-full cursor-crosshair opacity-0"
        onChange={event => setCursor(Number(event.target.value))}
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          setCursor(Math.max(0, Math.min(points.length - 1, Math.round((event.clientX - box.left) / box.width * (points.length - 1)))));
        }}
        onPointerLeave={event => { if (event.pointerType === 'mouse') setCursor(null); }}
        onFocus={() => setCursor(current => current ?? points.length - 1)}
        onBlur={() => setCursor(null)}
        onKeyDown={event => { if (event.key === 'Escape') setCursor(null); }}
      />
      {active && cursor !== null && (
        <div style={{ left: x(cursor) }} className="pointer-events-none absolute inset-y-0 border-l border-dashed border-nhs-mid-grey">
          <div role="tooltip" className={`absolute top-2 rounded-md border bg-white p-2 text-xs whitespace-nowrap text-nhs-dark-grey shadow-md ${cursor >= points.length / 2 ? 'right-2' : 'left-2'}`}>
            <strong className="block">{active.label}</strong>
            England {active.area == null ? 'unavailable' : percent(active.area)}
          </div>
        </div>
      )}
    </div>
  );
}

function describe(point: ReviewPoint) {
  return `${point.label}, ${point.area == null ? 'unavailable' : percent(point.area)}`;
}
