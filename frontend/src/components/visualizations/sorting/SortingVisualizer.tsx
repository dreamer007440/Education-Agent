import type { AnimationStep } from "../types";
import { SortingBar } from "./SortingBar";

interface Props {
  step: AnimationStep;
}

export function SortingVisualizer({ step }: Props) {
  const maxValue = Math.max(...step.data, 1);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex shrink-0 flex-wrap gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-500" />普通</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-500" />比较</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-orange-500" />交换/写入</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-green-500" />已归位</span>
      </div>
      <div className="flex min-h-0 flex-1 items-end gap-2 overflow-x-auto pb-2">
        {step.data.map((value, index) => (
          <SortingBar key={index} index={index} maxValue={maxValue} step={step} value={value} />
        ))}
      </div>
    </div>
  );
}
