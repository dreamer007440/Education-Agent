import { useCallback, useEffect, useRef, useState } from "react";

type TeacherSceneProps = {
  passwordFocused: boolean;
};

export function TeacherScene({ passwordFocused }: TeacherSceneProps) {
  const [lightPos, setLightPos] = useState({ x: 50, y: 40 });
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

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950">
      {/* Ken Burns 慢推背景 —— 模拟摄影景深 */}
      <div className="absolute inset-0 auth-scene-ken-burns">
        {/* 教室窗光叠层 */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_15%,_rgba(59,130,246,0.2),_transparent_45%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_70%,_rgba(99,102,241,0.15),_transparent_50%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,_rgba(147,197,253,0.1),_transparent_40%)]" />
        {/* 书架虚影 */}
        <div className="absolute bottom-0 left-0 right-0 h-2/3 bg-gradient-to-t from-slate-950/40 via-transparent to-transparent" />
      </div>

      {/* 知识网络叠层 */}
      <svg viewBox="0 0 500 500" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        {/* 网络连线 */}
        {[
          [80, 60, 220, 130], [220, 130, 380, 80], [220, 130, 160, 270],
          [160, 270, 320, 300], [320, 300, 420, 200], [380, 80, 420, 200],
          [80, 60, 50, 210], [50, 210, 160, 270], [320, 300, 250, 420],
          [250, 420, 120, 380], [120, 380, 50, 210],
          [250, 420, 400, 400], [400, 400, 420, 200],
          [220, 130, 320, 300],
        ].map(([x1, y1, x2, y2], i) => (
          <line
            key={i}
            x1={x1} y1={y1} x2={x2} y2={y2}
            stroke="#60a5fa"
            strokeWidth="0.8"
            opacity="0.25"
            className="auth-scene-network-line"
            style={{ animationDelay: `${i * 0.3}s` }}
          />
        ))}
        {/* 知识节点 */}
        {[
          [80, 60, 6], [220, 130, 8], [380, 80, 5], [160, 270, 7],
          [320, 300, 6], [420, 200, 5], [50, 210, 4], [250, 420, 6],
          [120, 380, 4], [400, 400, 5],
        ].map(([cx, cy, r], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={r} fill="#3b82f6" opacity={0.5} className="auth-scene-node-pulse" style={{ animationDelay: `${i * 0.4}s` }} />
            <circle cx={cx} cy={cy} r={Number(r) * 2} fill="none" stroke="#3b82f6" strokeWidth="0.8" opacity="0.15" className="auth-scene-node-pulse" style={{ animationDelay: `${i * 0.4 + 0.2}s` }} />
          </g>
        ))}
      </svg>

      {/* 灯塔光柱 */}
      <div className="absolute left-1/2 top-0 h-full w-px bg-gradient-to-b from-blue-400/30 via-blue-400/5 to-transparent" />

      {/* 探照光晕（跟随鼠标） */}
      <div
        className="pointer-events-none absolute h-[400px] w-[400px] rounded-full transition-all duration-1000 ease-out"
        style={{
          left: `${lightPos.x}%`,
          top: `${lightPos.y}%`,
          transform: "translate(-50%, -50%)",
          background: `radial-gradient(circle, rgba(59,130,246,${passwordFocused ? 0.04 : 0.14}) 0%, transparent 65%)`,
          mixBlendMode: "soft-light",
          filter: `blur(${passwordFocused ? 50 : 20}px)`,
        }}
      />

      {/* 中心灯塔 orb */}
      <div className="relative z-10 flex flex-col items-center">
        <div
          className="h-24 w-24 rounded-full transition-all duration-700"
          style={{
            background: passwordFocused
              ? "radial-gradient(circle, rgba(59,130,246,0.15) 0%, rgba(30,64,175,0.05) 100%)"
              : "radial-gradient(circle, rgba(147,197,253,0.45) 0%, rgba(59,130,246,0.15) 50%, transparent 100%)",
            boxShadow: passwordFocused
              ? "0 0 30px rgba(59,130,246,0.08)"
              : "0 0 80px rgba(59,130,246,0.25), 0 0 160px rgba(59,130,246,0.08)",
          }}
        />
        {/* 扩散环 */}
        <div className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-400/15 auth-scene-ring-expand" />
        <div className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-400/8 auth-scene-ring-expand" style={{ animationDelay: "1.2s" }} />
        <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-300/5 auth-scene-ring-expand" style={{ animationDelay: "2.4s" }} />
      </div>

      {/* 密码态遮罩 */}
      <div
        className="pointer-events-none absolute inset-0 bg-slate-950/25 transition-opacity duration-700"
        style={{ opacity: passwordFocused ? 1 : 0 }}
      />

      {/* 底部渐变 */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950/60 to-transparent" />
    </div>
  );
}
