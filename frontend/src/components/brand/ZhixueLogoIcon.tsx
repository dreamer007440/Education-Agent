import type { UserRole } from "../../types";

type ZhixueLogoIconProps = {
  role?: UserRole;
  size?: number;
  className?: string;
};

export function ZhixueLogoIcon({ role, size = 40, className = "" }: ZhixueLogoIconProps) {
  const arcData: Array<{ role: UserRole; color: string; start: number; end: number }> = [
    { role: "student", color: "#10b981", start: 0, end: 120 },
    { role: "teacher", color: "#3b82f6", start: 120, end: 240 },
    { role: "admin", color: "#8b5cf6", start: 240, end: 360 },
  ];

  const cx = 20, cy = 20;

  const arcPath = (r: number, startDeg: number, endDeg: number) => {
    const toRad = (d: number) => (d - 90) * (Math.PI / 180);
    const s = toRad(startDeg);
    const e = toRad(endDeg);
    const x1 = cx + r * Math.cos(s);
    const y1 = cy + r * Math.sin(s);
    const x2 = cx + r * Math.cos(e);
    const y2 = cy + r * Math.sin(e);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  const dotPos = (r: number, deg: number) => {
    const rad = (deg - 90) * (Math.PI / 180);
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} fill="none">
      {/* 中心圆 */}
      <circle cx={cx} cy={cy} r={5.5} fill={role ? arcData.find((a) => a.role === role)!.color : "#64748b"} opacity={0.9} />
      <circle cx={cx} cy={cy} r={3} fill="white" opacity={0.9} />

      {/* 三段弧 */}
      {arcData.map((arc, i) => {
        const r = 13 + i * 0.5;
        const active = !role || arc.role === role;
        const mid = (arc.start + arc.end) / 2;
        const dot = dotPos(r, arc.end - 10);
        return (
          <g key={arc.role}>
            <path
              d={arcPath(r, arc.start + 8, arc.end - 8)}
              stroke={arc.color}
              strokeWidth={2.2}
              strokeLinecap="round"
              opacity={active ? 1 : 0.25}
              style={{ transition: "opacity 0.3s" }}
            />
            <circle
              cx={dot.x} cy={dot.y} r={2.2}
              fill={arc.color}
              opacity={active ? 1 : 0.25}
              style={{ transition: "opacity 0.3s" }}
            />
            {active && !role && (
              <circle
                cx={dotPos(r, mid).x} cy={dotPos(r, mid).y} r={1.2}
                fill={arc.color} opacity={0.4}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
