import { useCallback, useEffect, useState } from "react";

import { useAuth } from "../auth";
import { AuthGlassForm } from "../components/auth/AuthGlassForm";
import { AuthRoleFab } from "../components/auth/AuthRoleFab";
import { AuthScenePanel } from "../components/auth/AuthScenePanel";
import type { UserRole } from "../types";

const ROLES: UserRole[] = ["student", "teacher", "admin"];

const ROLE_ARIA: Record<string, string> = {
  student: "\u5b66\u751f",
  teacher: "\u6559\u5e08",
  admin: "\u7ba1\u7406\u5458",
};

export function AuthPage() {
  const { login, register } = useAuth();
  const [role, setRole] = useState<UserRole>("student");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [stageVisible, setStageVisible] = useState(false);

  useEffect(() => {
    document.title = "\u667a\u5b66\u591a\u4f53 \u00b7 \u767b\u5f55";
    const timer = setTimeout(() => setStageVisible(true), 50);
    return () => clearTimeout(timer);
  }, []);

  const cycleRole = useCallback(() => {
    setRole((prev) => {
      const idx = ROLES.indexOf(prev);
      return ROLES[(idx + 1) % ROLES.length];
    });
  }, []);

  const handleSubmit = useCallback(
    async (data: { mode: "login" | "register"; username: string; password: string; displayName: string }) => {
      setSubmitting(true);
      setError("");
      try {
        if (data.mode === "login") {
          await login({ username: data.username, password: data.password, role });
        } else {
          await register({
            username: data.username,
            password: data.password,
            display_name: data.displayName,
            role,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "\u63d0\u4ea4\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5");
      } finally {
        setSubmitting(false);
      }
    },
    [login, register, role]
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100/80 p-4 lg:p-6">
      <div
        className={`auth-stage relative h-[calc(100vh-2rem)] w-full max-w-[1600px] overflow-hidden rounded-[2rem] transition-all duration-700 lg:h-[calc(100vh-3rem)] ${
          stageVisible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <div className="absolute inset-0 z-0">
          <AuthScenePanel
            role={role}
            passwordFocused={passwordFocused}
            inputFocused={inputFocused}
          />
        </div>

        <div className="auth-stage-left relative z-10 flex h-full w-full flex-col lg:w-[42%]">
          <AuthGlassForm
            role={role}
            onRoleChange={setRole}
            onSubmit={handleSubmit}
            submitting={submitting}
            error={error}
            onPasswordFocusChange={setPasswordFocused}
            onInputFocusChange={setInputFocused}
          />
        </div>

        <AuthRoleFab role={role} onCycle={cycleRole} />

        <div className="absolute inset-x-0 bottom-5 z-20 flex items-center justify-center gap-3">
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`rounded-full transition-all duration-300 ${
                role === r
                  ? `h-2.5 w-7 ${r === "student" ? "bg-emerald-400" : r === "teacher" ? "bg-blue-400" : "bg-violet-400"}`
                  : "h-2 w-2 bg-white/40 hover:bg-white/60"
              }`}
              aria-label={ROLE_ARIA[r]}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
