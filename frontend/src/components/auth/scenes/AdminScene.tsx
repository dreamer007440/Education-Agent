import { useCallback, useEffect, useRef, useState } from "react";

type AdminSceneProps = {
  passwordFocused: boolean;
};

export function AdminScene({ passwordFocused }: AdminSceneProps) {
  const [lightPos, setLightPos] = useState({ x: 50, y: 50 });
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (reducedMotion.current) return;
    setLightPos({
      x: (e.clientX / window.innerWidth) * 100,
      y: (e.clientY / window.innerHeight) * 100,
    });
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [handleMouseMove]);

  const hexPoints = (cx: number, cy: number, r: number) => {
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 3) * i - Math.PI / 6;
      return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`;
    }).join(" ");
  };

  const gridCells: Array<{ cx: number; cy: number; delay: number; dist: number }> = [];
  const hexR = 30;
  const hexH = hexR * Math.sqrt(3);
  const centerX = 250, centerY = 200;
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 12; col++) {
      const cx = col * hexR * 1.5 + (row % 2 === 0 ? 0 : hexR * 0.75);
      const cy = row * hexH * 0.5;
      const dist = Math.sqrt((cx - centerX) ** 2 + (cy - centerY) ** 2);
      gridCells.push({ cx, cy, delay: dist / 80, dist });
    }
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#0f0a1a] via-[#1a1040] to-[#0d0620]">
      {/* 六边形网格（从中心扩散动画） */}
      <svg viewBox="0 0 500 400" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="hex-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </radialGradient>
        </defs>
        {gridCells.map((cell, i) => (
          <polygon
            key={i}
            points={hexPoints(cell.cx, cell.cy, hexR * 0.42)}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth={cell.dist < 120 ? "0.8" : "0.4"}
            opacity={cell.dist < 120 ? 0.35 : 0.15}
            className="auth-scene-hex-pulse"
            style={{ animationDelay: `${cell.delay}s` }}
          />
        ))}
        {/* 内圈高亮格子 */}
        {gridCells
          .filter((c) => c.dist < 80)
          .map((cell, i) => (
            <polygon
              key={`inner-${i}`}
              points={hexPoints(cell.cx, cell.cy, hexR * 0.42)}
              fill="url(#hex-glow)"
              className="auth-scene-hex-pulse"
              style={{ animationDelay: `${cell.delay + 0.5}s` }}
            />
          ))}
      </svg>

      {/* 扫描线 */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="auth-scene-scan-line absolute left-0 right-0 h-px bg-gradient-to-r from-transparent via-violet-400/50 to-transparent" />
      </div>

      {/* 雷达感高光（跟鼠标） */}
      <div
        className="pointer-events-none absolute h-[300px] w-[300px] rounded-full transition-all duration-700"
        style={{
          left: `${lightPos.x}%`,
          top: `${lightPos.y}%`,
          transform: "translate(-50%, -50%)",
          background: `radial-gradient(circle, rgba(139,92,246,${passwordFocused ? 0.03 : 0.12}) 0%, transparent 60%)`,
          filter: "blur(30px)",
        }}
      />

      {/* 中心核心 orb */}
      <div className="relative z-10 flex items-center justify-center">
        <div
          className="h-32 w-32 rounded-full transition-all duration-700"
          style={{
            background: passwordFocused
              ? "radial-gradient(circle, rgba(124,58,237,0.12) 0%, transparent 70%)"
              : `radial-gradient(circle at ${50 + (lightPos.x - 50) * 0.15}% ${50 + (lightPos.y - 50) * 0.15}%, rgba(196,181,253,0.45) 0%, rgba(139,92,246,0.18) 35%, transparent 65%)`,
            boxShadow: passwordFocused
              ? "0 0 20px rgba(124,58,237,0.08)"
              : "0 0 80px rgba(139,92,246,0.3), 0 0 160px rgba(124,58,237,0.1)",
            transform: passwordFocused ? "scale(0.65)" : "scale(1)",
          }}
        />

        {/* 护盾环（密码态） */}
        <svg
          viewBox="0 0 200 200"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-500"
          style={{
            width: passwordFocused ? "220px" : "120px",
            height: passwordFocused ? "220px" : "120px",
            opacity: passwordFocused ? 1 : 0,
          }}
        >
          {/* 六边形护盾 */}
          <polygon
            points={hexPoints(100, 100, 85)}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth={passwordFocused ? "2" : "0"}
            opacity={passwordFocused ? 0.7 : 0}
            style={{ transition: "all 0.5s" }}
          />
          <polygon
            points={hexPoints(100, 100, 75)}
            fill="none"
            stroke="#a78bfa"
            strokeWidth={passwordFocused ? "1" : "0"}
            opacity={passwordFocused ? 0.4 : 0}
            style={{ transition: "all 0.7s" }}
          />
        </svg>

        {/* 圆形护盾 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all duration-500"
          style={{
            width: passwordFocused ? "180px" : "100px",
            height: passwordFocused ? "180px" : "100px",
            borderColor: passwordFocused ? "rgba(139,92,246,0.5)" : "rgba(139,92,246,0)",
            boxShadow: passwordFocused
              ? "0 0 40px rgba(139,92,246,0.15), inset 0 0 40px rgba(139,92,246,0.08)"
              : "none",
          }}
        />

        {/* 轨道粒子 */}
        {!passwordFocused &&
          [0, 120, 240].map((deg) => (
            <div
              key={deg}
              className="absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-full bg-violet-400/80 auth-scene-orbit"
              style={{
                transformOrigin: "0 0",
                animationDelay: `${(deg / 360) * 3}s`,
                ["--orbit-radius" as string]: "64px",
              }}
            />
          ))}
      </div>

      {/* 扩散脉冲环 */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="h-72 w-72 rounded-full border border-violet-500/10 auth-scene-ring-expand" />
        <div className="absolute inset-0 h-72 w-72 rounded-full border border-violet-500/5 auth-scene-ring-expand" style={{ animationDelay: "1.5s" }} />
        <div className="absolute inset-0 h-72 w-72 rounded-full border border-violet-400/3 auth-scene-ring-expand" style={{ animationDelay: "3s" }} />
      </div>

      {/* 底部渐变 */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0f0a1a]/80 to-transparent" />
    </div>
  );
}
