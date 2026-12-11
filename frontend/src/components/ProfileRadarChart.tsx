type RadarItem = {
  label: string;
  value: number;
};

const MAX_VALUE = 5;
const SIZE = 360;
const CENTER = SIZE / 2;
const RADIUS = 100;

function polarToCartesian(angleIndex: number, radius: number, totalAxes: number) {
  const angle = (-Math.PI / 2) + (angleIndex * (2 * Math.PI)) / totalAxes;
  return {
    x: CENTER + radius * Math.cos(angle),
    y: CENTER + radius * Math.sin(angle),
  };
}

function buildPolygonPoints(values: number[], scale: number, totalAxes: number) {
  return values
    .map((value, index) => {
      const point = polarToCartesian(index, (value / MAX_VALUE) * scale, totalAxes);
      return `${point.x},${point.y}`;
    })
    .join(" ");
}

export function ProfileRadarChart({ items }: { items: RadarItem[] }) {
  const n = items.length;
  const values = items.map((item) => item.value);
  const gridLevels = [1, 2, 3, 4, 5];

  return (
    <div className="mx-auto w-full max-w-[400px]">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-auto w-full" role="img" aria-label="学习画像雷达图">
        <defs>
          <linearGradient id="radarFill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.35" />
          </linearGradient>
        </defs>

        {gridLevels.map((level) => (
          <polygon
            key={level}
            fill="none"
            points={buildPolygonPoints(Array(n).fill(level), RADIUS, n)}
            stroke="#c7d2fe"
            strokeWidth="1"
            strokeDasharray={level === 5 ? undefined : "4 4"}
          />
        ))}

        {items.map((_, index) => {
          const outer = polarToCartesian(index, RADIUS, n);
          return (
            <line
              key={`axis-${index}`}
              x1={CENTER}
              y1={CENTER}
              x2={outer.x}
              y2={outer.y}
              stroke="#dbeafe"
              strokeWidth="1"
            />
          );
        })}

        <polygon
          fill="url(#radarFill)"
          points={buildPolygonPoints(values, RADIUS, n)}
          stroke="#0ea5e9"
          strokeWidth="2"
        />

        {values.map((value, index) => {
          const point = polarToCartesian(index, (value / MAX_VALUE) * RADIUS, n);
          return <circle key={`dot-${index}`} cx={point.x} cy={point.y} r="4" fill="#0284c7" />;
        })}

        {items.map((item, index) => {
          const label = polarToCartesian(index, RADIUS + 28, n);
          return (
            <text
              key={item.label}
              x={label.x}
              y={label.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-600 text-[10px] font-medium"
            >
              {item.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
