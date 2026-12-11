import { useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../auth";

function guideStorageKey(username?: string) {
  return `first-learn-guide-dismissed:${username ?? "student"}`;
}

type FirstLearnGuideProps = {
  hasPath: boolean;
  hasResources: boolean;
};

const steps = [
  {
    title: "查看学习路径",
    description: "了解当前阶段目标与各阶段安排，按路径循序渐进。",
    to: "/path",
    cta: "去路径",
    tone: "border-emerald-100 bg-emerald-50/60",
    accent: "text-emerald-700",
  },
  {
    title: "开始学习资源",
    description: "阅读讲义、完成练习与测验，标记完成以追踪进度。",
    to: "/resources",
    cta: "去资源",
    tone: "border-emerald-100 bg-emerald-50/60",
    accent: "text-emerald-700",
  },
  {
    title: "向智能助手提问",
    description: "遇到难点可即时答疑，或请助手整理重点与练习题。",
    to: "/agents",
    cta: "去提问",
    tone: "border-indigo-100 bg-indigo-50/60",
    accent: "text-indigo-700",
  },
] as const;

export function FirstLearnGuide({ hasPath, hasResources }: FirstLearnGuideProps) {
  const { user } = useAuth();
  const storageKey = guideStorageKey(user?.username);
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(storageKey) === "true";
  });

  if (dismissed || (!hasPath && !hasResources)) {
    return null;
  }

  function dismiss() {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storageKey, "true");
    }
    setDismissed(true);
  }

  return (
    <div className="rounded-[2rem] border border-slate-200/80 bg-white/95 p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm  tracking-[0.25em] text-slate-500">新手引导</p>
          <h3 className="mt-2 text-xl font-semibold text-slate-900">三步开始你的个性化学习</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">画像已就绪，按下面顺序操作即可快速进入学习状态。</p>
        </div>
        <button
          className="shrink-0 rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-500 transition hover:border-slate-300 hover:text-slate-700"
          onClick={dismiss}
          type="button"
        >
          我知道了
        </button>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        {steps.map((step, index) => (
          <div key={step.title} className={`rounded-2xl border p-4 ${step.tone}`}>
            <p className={`text-xs font-medium  tracking-[0.2em] ${step.accent}`}>步骤 {index + 1}</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{step.title}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
            <Link
              className={`mt-4 inline-flex text-sm font-medium ${step.accent} hover:underline`}
              onClick={dismiss}
              to={step.to}
            >
              {step.cta} →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
