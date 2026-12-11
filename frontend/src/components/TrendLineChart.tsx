type TrendLineChartProps = {
  values: number[];
  labels?: string[];
};

const WIDTH = 520;
const HEIGHT = 180;
const PADDING = { top: 24, right: 20, bottom: 32, left: 36 };

function buildPoints(values: number[]) {
  if (values.length === 0) return [];

  const min = Math.max(0, Math.min(...values) - 10);
  const max = Math.min(100, Math.max(...values) + 10);
  const range = Math.max(max - min, 1);
  const innerWidth = WIDTH - PADDING.left - PADDING.right;
  const innerHeight = HEIGHT - PADDING.top - PADDING.bottom;

  return values.map((value, index) => {
    const x = PADDING.left + (index / Math.max(values.length - 1, 1)) * innerWidth;
    const y = PADDING.top + innerHeight - ((value - min) / range) * innerHeight;
    return { x, y, value };
  });
}

export function TrendLineChart({ values, labels }: TrendLineChartProps) {
  const points = buildPoints(values);
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area =
    points.length > 0
      ? `${points[0].x},${HEIGHT - PADDING.bottom} ${polyline} ${points[points.length - 1].x},${HEIGHT - PADDING.bottom}`
      : "";

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label="掌握度趋势折线图">
      <defs>
        <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[0, 1, 2, 3].map((line) => {
        const y = PADDING.top + ((HEIGHT - PADDING.top - PADDING.bottom) / 3) * line;
        return (
          <line
            key={line}
            x1={PADDING.left}
            y1={y}
            x2={WIDTH - PADDING.right}
            y2={y}
            stroke="#e2e8f0"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
        );
      })}

      {area ? <polygon fill="url(#trendFill)" points={area} /> : null}
      {polyline ? <polyline fill="none" points={polyline} stroke="#0284c7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /> : null}

      {points.map((point, index) => (
        <g key={`${point.x}-${point.y}`}>
          <circle cx={point.x} cy={point.y} r="5" fill="#ffffff" stroke="#0284c7" strokeWidth="2" />
          <text x={point.x} y={point.y - 12} textAnchor="middle" className="fill-emerald-700 text-[11px] font-semibold">
            {point.value}%
          </text>
          {labels?.[index] ? (
            <text x={point.x} y={HEIGHT - 10} textAnchor="middle" className="fill-slate-500 text-[10px]">
              {labels[index]}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
