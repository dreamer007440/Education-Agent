import type { UserRole } from "../../types";
import { StudentScene } from "./scenes/StudentScene";
import { TeacherScene } from "./scenes/TeacherScene";
import { AdminScene } from "./scenes/AdminScene";

type AuthScenePanelProps = {
  role: UserRole;
  passwordFocused: boolean;
  inputFocused: boolean;
};

export function AuthScenePanel({ role, passwordFocused, inputFocused }: AuthScenePanelProps) {
  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Student Scene */}
      <div
        className="absolute inset-0 transition-all duration-[600ms] ease-out"
        style={{
          opacity: role === "student" ? 1 : 0,
          transform: role === "student" ? "scale(1)" : "scale(1.04)",
          pointerEvents: role === "student" ? "auto" : "none",
        }}
      >
        <StudentScene passwordFocused={passwordFocused} inputFocused={inputFocused} />
      </div>

      {/* Teacher Scene */}
      <div
        className="absolute inset-0 transition-all duration-[600ms] ease-out"
        style={{
          opacity: role === "teacher" ? 1 : 0,
          transform: role === "teacher" ? "scale(1)" : "scale(1.04)",
          pointerEvents: role === "teacher" ? "auto" : "none",
        }}
      >
        <TeacherScene passwordFocused={passwordFocused} />
      </div>

      {/* Admin Scene */}
      <div
        className="absolute inset-0 transition-all duration-[600ms] ease-out"
        style={{
          opacity: role === "admin" ? 1 : 0,
          transform: role === "admin" ? "scale(1)" : "scale(1.04)",
          pointerEvents: role === "admin" ? "auto" : "none",
        }}
      >
        <AdminScene passwordFocused={passwordFocused} />
      </div>
    </div>
  );
}
