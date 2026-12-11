import { useState } from "react";

type FeedbackEntryProps = {
  accent?: "sky" | "amber" | "blue" | "emerald" | "violet";
  roleLabel: string;
};

export function FeedbackEntry({ accent = "sky", roleLabel }: FeedbackEntryProps) {
  const [open, setOpen] = useState(false);
  const [useful, setUseful] = useState<"有帮助" | "待改进" | "">("");
  const [issue, setIssue] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const toneMap: Record<string, { button: string; primary: string; chip: string }> = {
    amber: {
      button: "border-amber-200 bg-white text-amber-700 shadow-[0_16px_36px_rgba(245,158,11,0.18)] hover:bg-amber-50",
      primary: "bg-amber-500 hover:bg-amber-600",
      chip: "bg-amber-100 text-amber-700",
    },
    blue: {
      button: "border-blue-200 bg-white text-blue-700 shadow-[0_16px_36px_rgba(37,99,235,0.18)] hover:bg-blue-50",
      primary: "bg-blue-600 hover:bg-blue-700",
      chip: "bg-blue-100 text-blue-700",
    },
    emerald: {
      button: "border-emerald-200 bg-white text-emerald-700 shadow-[0_16px_36px_rgba(5,150,105,0.18)] hover:bg-emerald-50",
      primary: "bg-emerald-600 hover:bg-emerald-500",
      chip: "bg-emerald-100 text-emerald-700",
    },
    sky: {
      button: "border-sky-200 bg-white text-sky-700 shadow-[0_16px_36px_rgba(14,165,233,0.18)] hover:bg-sky-50",
      primary: "bg-sky-600 hover:bg-sky-700",
      chip: "bg-sky-100 text-sky-700",
    },
    violet: {
      button: "border-violet-200 bg-white text-violet-700 shadow-[0_16px_36px_rgba(124,58,237,0.18)] hover:bg-violet-50",
      primary: "bg-violet-600 hover:bg-violet-500",
      chip: "bg-violet-100 text-violet-700",
    },
  };
  const tone = toneMap[accent] ?? toneMap.sky;
  const buttonTone = tone.button;
  const primaryTone = tone.primary;
  const chipActiveTone = tone.chip;

  function resetForm() {
    setUseful("");
    setIssue("");
    setSuggestion("");
    setSubmitted(false);
  }

  function handleClose() {
    setOpen(false);
    resetForm();
  }

  function handleSubmit() {
    setSubmitted(true);
  }

  return (
    <>
      <button
        className={`fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full border px-4 py-3 text-sm font-medium transition ${buttonTone}`}
        onClick={() => setOpen(true)}
        type="button"
      >
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-r from-fuchsia-200 to-violet-200 text-xs">◉</span>
        反馈
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-end bg-slate-950/35 p-4 md:items-center md:justify-center" onClick={handleClose} role="presentation">
          <div
            className="w-full max-w-md rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm tracking-[0.25em] text-slate-500">{roleLabel}</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-900">用户反馈</h3>
              </div>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600" onClick={handleClose} type="button">
                关闭
              </button>
            </div>

            {submitted ? (
              <div className="mt-5 rounded-[1.5rem] bg-slate-50 p-5 text-sm leading-7 text-slate-700">
                <p className="font-medium text-slate-900">已收到你的反馈</p>
                <p className="mt-2">我们会结合使用体验持续优化产品能力。</p>
                <button className={`mt-4 rounded-full px-4 py-2 text-sm text-white ${primaryTone}`} onClick={handleClose} type="button">
                  完成
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div>
                  <p className="text-sm font-medium text-slate-700">这个功能有用吗？</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(["有帮助", "待改进"] as const).map((item) => (
                      <button
                        key={item}
                        className={`rounded-full px-4 py-2 text-sm transition ${
                          useful === item ? chipActiveTone : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                        onClick={() => setUseful(item)}
                        type="button"
                      >
                        {item === "有帮助" ? "👍 有帮助" : "👎 待改进"}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">遇到什么问题？</span>
                  <textarea
                    className="min-h-24 w-full rounded-[1.25rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none"
                    onChange={(event) => setIssue(event.target.value)}
                    placeholder="例如：页面不够清晰、操作步骤较多、结果不符合预期"
                    value={issue}
                  />
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">希望增加什么功能？</span>
                  <textarea
                    className="min-h-24 w-full rounded-[1.25rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none"
                    onChange={(event) => setSuggestion(event.target.value)}
                    placeholder="例如：希望补充导出、筛选、提醒、对比等能力"
                    value={suggestion}
                  />
                </label>

                <div className="flex gap-3">
                  <button className={`rounded-full px-4 py-2 text-sm text-white ${primaryTone}`} onClick={handleSubmit} type="button">
                    提交反馈
                  </button>
                  <button className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-700" onClick={handleClose} type="button">
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
