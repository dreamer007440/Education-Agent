import { useCallback, useEffect, useRef, useState } from "react";

type StudentSceneProps = {
  passwordFocused: boolean;
  inputFocused: boolean;
};

export function StudentScene({ passwordFocused, inputFocused }: StudentSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (passwordFocused || reducedMotion.current) return;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.4;
      const dx = (e.clientX - cx) / rect.width;
      const dy = (e.clientY - cy) / rect.height;
      const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
      setPupilOffset({ x: clamp(dx * 14, 9), y: clamp(dy * 10, 6) });
    },
    [passwordFocused]
  );

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [handleMouseMove]);

  useEffect(() => {
    if (reducedMotion.current) return;
    const blink = () => {
      setBlinking(true);
      setTimeout(() => setBlinking(false), 160);
    };
    const interval = setInterval(blink, 3000 + Math.random() * 2000);
    return () => clearInterval(interval);
  }, []);

  const eyeScaleY = blinking ? 0.08 : 1;
  const bodyShift = inputFocused && !passwordFocused ? -12 : 0;
  const bodyTilt = inputFocused && !passwordFocused ? -5 : 0;

  return (
    <div ref={containerRef} className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900">
      {/* 多层叶片（模拟景深） */}
      <svg className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice">
        {[
          { d: "M-50 580 Q100 500 200 560 Q300 480 400 550 Q500 470 600 540 Q700 460 850 530 L850 650 L-50 650Z", fill: "#059669", opacity: 0.5 },
          { d: "M-50 540 Q150 460 280 520 Q380 440 500 510 Q600 430 750 500 Q850 440 950 490 L950 650 L-50 650Z", fill: "#10b981", opacity: 0.4 },
          { d: "M-50 600 Q80 550 180 590 Q280 530 380 580 Q500 520 650 570 Q780 510 900 560 L900 650 L-50 650Z", fill: "#34d399", opacity: 0.3 },
        ].map((leaf, i) => (
          <path key={i} d={leaf.d} fill={leaf.fill} opacity={leaf.opacity} />
        ))}
        {/* 漂浮叶片 */}
        {Array.from({ length: 8 }).map((_, i) => (
          <ellipse
            key={`leaf-${i}`}
            cx={80 + i * 95}
            cy={60 + (i % 3) * 120}
            rx={20 + i * 4}
            ry={10 + i * 2}
            fill="#34d399"
            opacity={0.12 + (i % 3) * 0.05}
            transform={`rotate(${i * 35 + 15} ${80 + i * 95} ${60 + (i % 3) * 120})`}
            className="auth-scene-breathe"
            style={{ animationDelay: `${i * 0.5}s` }}
          />
        ))}
      </svg>

      {/* 背景光雾 */}
      <div className="absolute left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400/15 blur-[80px] auth-scene-breathe" />
      <div className="absolute right-1/4 top-2/3 h-64 w-64 rounded-full bg-teal-300/10 blur-[60px]" />

      {/* 角色主体 —— 放大到 min(420px, 55vh) */}
      <svg
        viewBox="0 0 240 300"
        className="relative z-10 w-[280px] drop-shadow-[0_20px_40px_rgba(0,0,0,0.25)] transition-all duration-500 lg:w-[340px]"
        style={{
          transform: `translateX(${bodyShift}px) rotate(${bodyTilt}deg)`,
        }}
      >
        {/* 身体 */}
        <ellipse cx="120" cy="215" rx="65" ry="58" fill="#10b981" className="auth-scene-breathe" />
        <ellipse cx="120" cy="210" rx="56" ry="50" fill="#34d399" />

        {/* 头部 */}
        <circle cx="120" cy="108" r="60" fill="#10b981" />
        <circle cx="120" cy="106" r="55" fill="#34d399" />

        {/* 耳朵 */}
        <ellipse cx="68" cy="75" rx="14" ry="20" fill="#10b981" transform="rotate(-15 68 75)" />
        <ellipse cx="70" cy="77" rx="10" ry="15" fill="#34d399" transform="rotate(-15 70 77)" />
        <ellipse cx="172" cy="75" rx="14" ry="20" fill="#10b981" transform="rotate(15 172 75)" />
        <ellipse cx="170" cy="77" rx="10" ry="15" fill="#34d399" transform="rotate(15 170 77)" />

        {/* 脸颊腮红 */}
        <ellipse cx="78" cy="122" rx="12" ry="7" fill="#6ee7b7" opacity="0.5" />
        <ellipse cx="162" cy="122" rx="12" ry="7" fill="#6ee7b7" opacity="0.5" />

        {passwordFocused ? (
          <>
            {/* 捂眼双手 */}
            <g>
              {/* 左手 */}
              <ellipse cx="60" cy="190" rx="16" ry="12" fill="#059669" />
              <path d="M60 178 Q56 160 70 140 Q80 125 90 105 Q95 100 100 102" stroke="#059669" strokeWidth="16" fill="none" strokeLinecap="round" />
              <ellipse cx="98" cy="103" rx="20" ry="16" fill="#059669" />
              {/* 右手 */}
              <ellipse cx="180" cy="190" rx="16" ry="12" fill="#059669" />
              <path d="M180 178 Q184 160 170 140 Q160 125 150 105 Q145 100 140 102" stroke="#059669" strokeWidth="16" fill="none" strokeLinecap="round" />
              <ellipse cx="142" cy="103" rx="20" ry="16" fill="#059669" />
            </g>
            {/* 嘴巴 —— 紧闭 */}
            <path d="M108 136 Q120 130 132 136" stroke="#047857" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            {/* 左眼 */}
            <g>
              <ellipse cx="97" cy="102" rx="16" ry={16 * eyeScaleY} fill="white" style={{ transition: "ry 0.15s" }} />
              <circle cx={97 + pupilOffset.x} cy={102 + pupilOffset.y} r="7" fill="#1e293b" style={{ transition: "cx 0.1s, cy 0.1s" }} />
              <circle cx={94 + pupilOffset.x * 0.4} cy={99 + pupilOffset.y * 0.4} r="3" fill="white" />
            </g>
            {/* 右眼 */}
            <g>
              <ellipse cx="143" cy="102" rx="16" ry={16 * eyeScaleY} fill="white" style={{ transition: "ry 0.15s" }} />
              <circle cx={143 + pupilOffset.x} cy={102 + pupilOffset.y} r="7" fill="#1e293b" style={{ transition: "cx 0.1s, cy 0.1s" }} />
              <circle cx={140 + pupilOffset.x * 0.4} cy={99 + pupilOffset.y * 0.4} r="3" fill="white" />
            </g>
            {/* 嘴巴 */}
            <path d="M108 130 Q120 144 132 130" stroke="#047857" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        )}

        {/* 发冠 */}
        <path d="M80 65 Q100 32 120 58 Q140 32 160 65" fill="#059669" />
        <path d="M86 68 Q105 42 120 60 Q135 42 154 68" fill="#10b981" />

        {/* 脚 */}
        <ellipse cx="95" cy="268" rx="18" ry="8" fill="#059669" />
        <ellipse cx="145" cy="268" rx="18" ry="8" fill="#059669" />
      </svg>

      {/* 底部深色渐变 */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-emerald-950/70 to-transparent" />
    </div>
  );
}
