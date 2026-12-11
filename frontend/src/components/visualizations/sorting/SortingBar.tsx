import type { CSSProperties } from "react";

import type { AnimationStep } from "../types";

interface Props {
  value: number;
  index: number;
  maxValue: number;
  step: AnimationStep;
}

function includesPair(pair: [number, number] | undefined, index: number) {
  return pair ? pair[0] === index || pair[1] === index : false;
}

export function SortingBar({ value, index, maxValue, step }: Props) {
  const heightPercent = Math.max(12, (value / Math.max(maxValue, 1)) * 100);
  const isCompared = includesPair(step.compared, index);
  const isSwapped = includesPair(step.swapped, index);
  const isSorted = step.sorted?.includes(index) ?? false;
  const isHighlighted = step.highlights.includes(index);
  const fill = isSorted ? "#22c55e" : isSwapped ? "#f97316" : isCompared ? "#f59e0b" : isHighlighted ? "#38bdf8" : "#0ea5e9";
  const swapOffset = step.swapped
    ? step.swapped[0] === index
      ? "28px"
      : step.swapped[1] === index
        ? "-28px"
        : "0px"
    : "0px";
  const barClassName = [
    "viz-bar w-full max-w-12 rounded-t-xl shadow-sm",
    isHighlighted || isCompared ? "viz-bar-active" : "",
    isCompared ? "viz-bar-compared" : "",
    isSwapped ? "viz-bar-swapped" : "",
    isSorted ? "viz-bar-sorted" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const barStyle = {
    height: `${heightPercent}%`,
    backgroundColor: fill,
    "--viz-swap-x": swapOffset,
  } as CSSProperties;

  return (
    <div className="viz-bar-shell flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-2">
      <div className="text-xs font-semibold text-slate-600">{value}</div>
      <div className="flex h-full min-h-[10rem] w-full items-end justify-center rounded-2xl bg-slate-50 px-1">
        <div
          className={barClassName}
          style={barStyle}
          title={`data[${index}] = ${value}`}
        />
      </div>
      <div className="text-xs text-slate-400">{index}</div>
    </div>
  );
}
