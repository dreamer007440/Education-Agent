import type { UserRole } from "../../types";

type AuthRoleFabProps = {
  role: UserRole;
  onCycle: () => void;
};

const ROLE_STYLE: Record<UserRole, { border: string; icon: string; shadow: string }> = {
  student: {
    border: "border-emerald-400",
    icon: "text-emerald-600",
    shadow: "shadow-[0_8px_24px_rgba(16,185,129,0.15)]",
  },
  teacher: {
    border: "border-blue-400",
    icon: "text-blue-600",
    shadow: "shadow-[0_8px_24px_rgba(59,130,246,0.15)]",
  },
  admin: {
    border: "border-violet-400",
    icon: "text-violet-600",
    shadow: "shadow-[0_8px_24px_rgba(124,58,237,0.15)]",
  },
};

export function AuthRoleFab({ role, onCycle }: AuthRoleFabProps) {
  const s = ROLE_STYLE[role];

  return (
    <button
      type="button"
      onClick={onCycle}
      className={`absolute left-[42%] top-1/2 z-20 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-white/95 backdrop-blur-md transition-all duration-300 hover:scale-110 active:scale-95 lg:flex ${s.border} ${s.shadow}`}
      aria-label="切换角色"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 transition-colors duration-300 ${s.icon}`}>
        <polyline points="23 4 23 10 17 10" />
        <polyline points="1 20 1 14 7 14" />
        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
      </svg>
    </button>
  );
}
