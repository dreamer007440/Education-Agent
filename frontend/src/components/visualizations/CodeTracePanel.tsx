interface Props {
  codeLines: string[];
  currentLine: number;
  variables?: Record<string, string>;
  fill?: boolean;
}

export function CodeTracePanel({ codeLines, currentLine, variables, fill = false }: Props) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 bg-white ${fill ? "flex h-full min-h-0 flex-col" : ""}`}>
      <div className="border-b border-slate-100 px-4 py-2">
        <p className="text-xs font-medium tracking-[0.2em] text-slate-400">伪代码追踪</p>
      </div>
      <div className={`overflow-y-auto p-4 font-mono text-sm leading-6 ${fill ? "min-h-0 flex-1" : ""}`}>
        {codeLines.map((line, index) => (
          <div
            key={index}
            className={`flex gap-3 rounded px-2 py-0.5 ${
              index + 1 === currentLine
                ? "-ml-1 border-l-4 border-emerald-500 bg-emerald-50 pl-3"
                : ""
            }`}
          >
            <span className="w-6 select-none text-right text-slate-400">{index + 1}</span>
            <span className="text-slate-800">{line}</span>
          </div>
        ))}
      </div>
      {variables && Object.keys(variables).length > 0 ? (
        <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-4 py-3">
          <p className="mb-2 text-xs font-medium text-slate-500">变量状态</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(variables).map(([key, value]) => (
              <span
                key={key}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
              >
                <span className="text-slate-500">{key}</span>
                <span className="mx-1">=</span>
                <span className="font-semibold text-emerald-700">{value}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
