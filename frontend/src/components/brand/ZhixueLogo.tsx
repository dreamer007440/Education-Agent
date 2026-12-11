import type { UserRole } from "../../types";
import { ZhixueLogoIcon } from "./ZhixueLogoIcon";

type ZhixueLogoProps = {
  role?: UserRole;
  iconSize?: number;
  showText?: boolean;
  dark?: boolean;
  className?: string;
};

export function ZhixueLogo({ role, iconSize = 36, showText = true, dark = false, className = "" }: ZhixueLogoProps) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <ZhixueLogoIcon role={role} size={iconSize} />
      {showText && (
        <span className={`text-lg font-semibold tracking-tight ${dark ? "text-slate-100" : "text-slate-800"}`}>
          智学多体
        </span>
      )}
    </div>
  );
}
