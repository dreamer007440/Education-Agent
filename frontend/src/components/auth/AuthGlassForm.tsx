import { useState } from "react";
import { api } from "../../api";
import type { UserRole } from "../../types";
import { ZhixueLogo } from "../brand/ZhixueLogo";

const ROLE_COLORS: Record<UserRole, { btn: string; ring: string; tab: string; focusBorder: string }> = {
  student: {
    btn: "bg-emerald-600 hover:bg-emerald-500 shadow-[0_8px_24px_rgba(16,185,129,0.25)]",
    ring: "focus:ring-emerald-500/20 focus:border-emerald-400",
    tab: "bg-emerald-600",
    focusBorder: "border-emerald-400",
  },
  teacher: {
    btn: "bg-blue-600 hover:bg-blue-500 shadow-[0_8px_24px_rgba(59,130,246,0.25)]",
    ring: "focus:ring-blue-500/20 focus:border-blue-400",
    tab: "bg-blue-600",
    focusBorder: "border-blue-400",
  },
  admin: {
    btn: "bg-violet-600 hover:bg-violet-500 shadow-[0_8px_24px_rgba(124,58,237,0.25)]",
    ring: "focus:ring-violet-500/20 focus:border-violet-400",
    tab: "bg-violet-600",
    focusBorder: "border-violet-400",
  },
};

const ROLE_LABELS: Array<{ key: UserRole; label: string }> = [
  { key: "student", label: "学生" },
  { key: "teacher", label: "教师" },
  { key: "admin", label: "管理员" },
];

type AuthGlassFormProps = {
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  onSubmit: (data: { mode: "login" | "register"; username: string; password: string; displayName: string }) => void;
  submitting: boolean;
  error: string;
  onPasswordFocusChange: (focused: boolean) => void;
  onInputFocusChange: (focused: boolean) => void;
};

export function AuthGlassForm({
  role,
  onRoleChange,
  onSubmit,
  submitting,
  error,
  onPasswordFocusChange,
  onInputFocusChange,
}: AuthGlassFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [dialogType, setDialogType] = useState<"privacy" | "compliance" | null>(null);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetUsername, setResetUsername] = useState("");
  const [resetNewPwd, setResetNewPwd] = useState("");
  const [resetConfirmPwd, setResetConfirmPwd] = useState("");
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetResult, setResetResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const colors = ROLE_COLORS[role];

  const handleSubmit = () => {
    onSubmit({ mode, username, password, displayName });
  };

  const inputClass = `w-full rounded-xl border border-slate-200/80 bg-white/70 px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition-all duration-200 focus:ring-2 ${colors.ring} backdrop-blur-sm`;

  let fieldIndex = 0;

  const staggerStyle = () => {
    const i = fieldIndex++;
    return { animationDelay: `${300 + i * 80}ms` } as React.CSSProperties;
  };

  return (
    <>
      <div className="relative flex h-full flex-col justify-center px-8 py-10 lg:px-12 xl:px-16">
        <div className="mx-auto w-full max-w-sm">
          {/* Logo */}
          <div className="auth-stagger-item mb-8" style={staggerStyle()}>
            <ZhixueLogo role={role} iconSize={40} />
          </div>

          {/* 主标题 + 副标题 */}
          <div className="auth-stagger-item" style={staggerStyle()}>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 lg:text-4xl">
              {mode === "login" ? "欢迎回来" : "创建账号"}
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {mode === "login" ? "请登录您的账号以进入系统" : "填写信息即可开始使用"}
            </p>
          </div>

          {/* 登录/注册 Tab */}
          <div className="auth-stagger-item mt-7" style={staggerStyle()}>
            <div className="flex rounded-full bg-slate-100/80 p-1 backdrop-blur-sm">
              <button
                className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-all duration-300 ${
                  mode === "login" ? `${colors.tab} text-white shadow-md` : "text-slate-500 hover:text-slate-700"
                }`}
                onClick={() => setMode("login")}
                type="button"
              >
                登录
              </button>
              <button
                className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-all duration-300 ${
                  mode === "register" ? `${colors.tab} text-white shadow-md` : "text-slate-500 hover:text-slate-700"
                }`}
                onClick={() => setMode("register")}
                type="button"
              >
                注册
              </button>
            </div>
          </div>

          {/* 角色标签 */}
          <div className="auth-stagger-item mt-5 flex gap-2" style={staggerStyle()}>
            {ROLE_LABELS.map((r) => (
              <button
                key={r.key}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-300 ${
                  role === r.key
                    ? `${colors.tab} text-white shadow-md`
                    : "bg-slate-100/80 text-slate-500 hover:bg-slate-200/80 hover:text-slate-700"
                }`}
                onClick={() => onRoleChange(r.key)}
                type="button"
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* 表单 */}
          <div className="mt-6 space-y-4">
            {mode === "register" && (
              <label className="auth-mode-field block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">显示名称</span>
                <input
                  className={inputClass}
                  placeholder="请输入姓名或昵称"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  onFocus={() => onInputFocusChange(true)}
                  onBlur={() => onInputFocusChange(false)}
                />
              </label>
            )}
            <label className="auth-stagger-item block" style={staggerStyle()}>
              <span className="mb-1.5 block text-xs font-medium text-slate-600">账号</span>
              <input
                className={inputClass}
                placeholder="请输入账号"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onFocus={() => onInputFocusChange(true)}
                onBlur={() => onInputFocusChange(false)}
              />
            </label>
            <label className="auth-stagger-item block" style={staggerStyle()}>
              <span className="mb-1.5 block text-xs font-medium text-slate-600">密码</span>
              <input
                className={inputClass}
                placeholder="请输入密码"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => onPasswordFocusChange(true)}
                onBlur={() => onPasswordFocusChange(false)}
              />
            </label>
          </div>

          {/* 错误提示 */}
          {error && (
            <p className="mt-3 rounded-lg bg-rose-50/90 px-3 py-2 text-sm text-rose-600 auth-form-shake">
              {error}
            </p>
          )}

          {/* 提交按钮 */}
          <div className="auth-stagger-item mt-6" style={staggerStyle()}>
            <button
              className={`w-full rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all duration-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none ${colors.btn}`}
              disabled={submitting}
              onClick={handleSubmit}
              type="button"
            >
              {submitting ? "提交中…" : mode === "login" ? "进入系统" : "创建账号"}
            </button>
          </div>

          {/* 忘记密码 */}
          {mode === "login" && (
            <div className="auth-stagger-item mt-4 text-center" style={staggerStyle()}>
              <button
                type="button"
                className="text-xs text-slate-400 transition hover:text-slate-600"
                onClick={() => {
                  setResetUsername(username);
                  setResetNewPwd("");
                  setResetConfirmPwd("");
                  setResetResult(null);
                  setShowResetModal(true);
                }}
              >
                忘记密码？
              </button>
            </div>
          )}

          {/* 底部链接 */}
          <div className="auth-stagger-item mt-8 text-center text-xs text-slate-400" style={staggerStyle()}>
            <span>© 智学多体</span>
            <span className="mx-2 text-slate-300">·</span>
            <button className="transition hover:text-slate-600" onClick={() => setDialogType("privacy")} type="button">
              隐私政策
            </button>
            <span className="mx-2 text-slate-300">·</span>
            <button className="transition hover:text-slate-600" onClick={() => setDialogType("compliance")} type="button">
              合规说明
            </button>
          </div>
        </div>
      </div>

      {/* 忘记密码弹窗 */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
          onClick={() => setShowResetModal(false)}
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-xl font-semibold text-slate-900">重置密码</h3>
                <p className="mt-1 text-sm text-slate-500">输入账号和新密码即可重置</p>
              </div>
              <button
                className="rounded-full border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-colors"
                onClick={() => setShowResetModal(false)}
                type="button"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {resetResult ? (
              <div className="text-center py-6">
                <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${resetResult.ok ? "bg-emerald-50" : "bg-rose-50"}`}>
                  {resetResult.ok ? (
                    <svg className="h-7 w-7 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  ) : (
                    <svg className="h-7 w-7 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 100 18 9 9 0 000-18z" /></svg>
                  )}
                </div>
                <p className={`text-base font-medium ${resetResult.ok ? "text-emerald-700" : "text-rose-700"}`}>{resetResult.msg}</p>
                <button
                  type="button"
                  className={`mt-6 rounded-xl px-8 py-2.5 text-sm font-medium text-white transition-colors ${resetResult.ok ? `${colors.btn}` : "bg-slate-600 hover:bg-slate-500"}`}
                  onClick={() => {
                    setShowResetModal(false);
                    if (resetResult.ok) setPassword("");
                  }}
                >
                  {resetResult.ok ? "去登录" : "关闭"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">当前角色</span>
                  <div className="flex gap-2">
                    {ROLE_LABELS.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                          role === r.key
                            ? `${colors.tab} text-white shadow-md`
                            : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                        }`}
                        onClick={() => onRoleChange(r.key)}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">账号</span>
                  <input
                    className={inputClass}
                    placeholder="请输入您的账号"
                    value={resetUsername}
                    onChange={(e) => setResetUsername(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">新密码</span>
                  <input
                    className={inputClass}
                    type="password"
                    placeholder="请输入新密码（至少6位）"
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">确认新密码</span>
                  <input
                    className={inputClass}
                    type="password"
                    placeholder="请再次输入新密码"
                    value={resetConfirmPwd}
                    onChange={(e) => setResetConfirmPwd(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className={`w-full rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all duration-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none ${colors.btn}`}
                  disabled={resetSubmitting || !resetUsername.trim() || resetNewPwd.length < 6 || resetNewPwd !== resetConfirmPwd}
                  onClick={async () => {
                    if (resetNewPwd !== resetConfirmPwd) {
                      setResetResult({ ok: false, msg: "两次输入的密码不一致" });
                      return;
                    }
                    setResetSubmitting(true);
                    try {
                      await api.resetPassword({ username: resetUsername.trim(), role, new_password: resetNewPwd });
                      setResetResult({ ok: true, msg: "密码重置成功！请使用新密码登录" });
                    } catch (err: any) {
                      const msg = err?.message || err?.detail || "重置失败，请稍后重试";
                      setResetResult({ ok: false, msg });
                    } finally {
                      setResetSubmitting(false);
                    }
                  }}
                >
                  {resetSubmitting ? "提交中…" : "重置密码"}
                </button>
                {resetNewPwd.length > 0 && resetNewPwd.length < 6 && (
                  <p className="text-xs text-amber-600">密码至少需要6个字符</p>
                )}
                {resetConfirmPwd.length > 0 && resetNewPwd !== resetConfirmPwd && (
                  <p className="text-xs text-rose-500">两次密码输入不一致</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 对话框 */}
      {dialogType && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          onClick={() => setDialogType(null)}
          role="presentation"
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">智学多体</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">
                  {dialogType === "privacy" ? "隐私政策" : "合规说明"}
                </h3>
              </div>
              <button
                className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600 hover:bg-slate-50"
                onClick={() => setDialogType(null)}
                type="button"
              >
                关闭
              </button>
            </div>
            {dialogType === "privacy" ? (
              <div className="mt-5 space-y-4 text-sm leading-7 text-slate-700">
                <div className="rounded-xl bg-slate-50 p-5">
                  本系统仅在学习场景中收集必要信息，用于画像构建、学习路径推荐、资源生成与效果评估，不用于与学习无关的用途。
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">数据保护</p>
                    <p className="mt-2">传输采用 TLS 1.3，存储采用加密策略，用户画像使用匿名化处理，学习行为仅用于个性化推荐。</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">用户权利</p>
                    <p className="mt-2">用户可查看、更正、删除个人相关数据，系统不共享个人数据，不收集 14 岁以下未成年人信息。</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4 text-sm leading-7 text-slate-700">
                <div className="rounded-xl bg-slate-50 p-5">
                  本项目为中国软件杯 A3 赛题参赛作品，统一采用 UTF-8 编码，登录页展示的合规摘要参见设计规范。
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">开源与工具使用</p>
                    <p className="mt-2">项目使用 React、TypeScript、TailwindCSS、FastAPI 等开源组件，并在开发阶段使用 AI Coding 工具辅助编码与调试。</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">模型与安全机制</p>
                    <p className="mt-2">系统支持大模型、多智能体协作、内容审核、防幻觉与安全拦截机制，所有演示数据均用于比赛展示场景。</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">版权与数据来源</p>
                    <p className="mt-2">开源组件版权归原作者所有，课程知识库数据为公开资料整理，仅用于比赛演示，不用于商业用途。</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-5">
                    <p className="font-medium text-slate-900">合规覆盖</p>
                    <p className="mt-2">系统已覆盖开源组件标注、AI 能力说明、隐私策略、内容安全、编码规范与版权声明等合规项。</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
