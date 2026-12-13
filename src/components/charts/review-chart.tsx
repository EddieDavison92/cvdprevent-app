import type { ReviewPoint } from '@/lib/utils/period-review';

const percent = (value: number) => `${Number(value.toFixed(2))}%`;

export function ReviewChart({ points, baselineName }: { points: ReviewPoint[]; baselineName?: string }) {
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
      <svg className="absolute inset-0 h-full w-full overflow-visible" role="img"
        aria-label={points.map(p => `${p.label}: ${p.area == null ? 'unavailable' : percent(p.area)}${baselineName ? `, ${baselineName} ${p.baseline == null ? 'unavailable' : percent(p.baseline)}` : ''}`).join('. ')}>
        {(['baseline', 'area'] as const).map(key => (
          <g key={key} stroke={key === 'area' ? '#005eb8' : '#775096'} strokeWidth={key === 'area' ? 2.75 : 2}>
            {points.map((point, i) => {
              const value = point[key];
              const previous = points[i - 1]?.[key];
              if (value === null) return null;
              return (
                <g key={point.label}>
                  <title>{point.label} · {key === 'area' ? 'Result' : baselineName} {percent(value)}</title>
                  {previous != null && (
                    <line x1={x(i - 1)} x2={x(i)} y1={y(previous)} y2={y(value)}
                      strokeDasharray={key === 'area' ? undefined : '5 4'} />
                  )}
                  <circle cx={x(i)} cy={y(value)} r={i === points.length - 1 ? 4.5 : 3} fill="white" />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
