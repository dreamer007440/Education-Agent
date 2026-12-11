import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { CodeTracePanel } from "./CodeTracePanel";
import type { AnimationStep } from "./types";

interface Props {
  steps: AnimationStep[];
  speed: number;
  onSpeedChange: (speed: number) => void;
  children: (step: AnimationStep) => ReactNode;
  codeLines?: string[];
  fill?: boolean;
}

export function AnimationContainer({ steps, speed, onSpeedChange, children, codeLines, fill = false }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const currentStep = steps[currentIndex] ?? steps[0];

  const stopTimer = useCallback(() => {
    if (intervalRef.current != null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isPlaying && steps.length > 1) {
      stopTimer();
      intervalRef.current = setInterval(() => {
        setCurrentIndex((prev) => {
          if (prev >= steps.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 1000 / speed);
    } else {
      stopTimer();
    }
    return stopTimer;
  }, [isPlaying, speed, steps.length, stopTimer]);

  useEffect(() => {
    stopTimer();
    setIsPlaying(false);
    setCurrentIndex(0);
  }, [steps, stopTimer]);

  function handleReset() {
    stopTimer();
    setIsPlaying(false);
    setCurrentIndex(0);
  }

  function handlePrev() {
    setIsPlaying(false);
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }

  function handleNext() {
    setIsPlaying(false);
    setCurrentIndex((prev) => Math.min(steps.length - 1, prev + 1));
  }

  function handlePlayPause() {
    if (currentIndex >= steps.length - 1) {
      setCurrentIndex(0);
    }
    setIsPlaying((prev) => !prev);
  }

  if (!currentStep) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
        暂无动画步骤
      </div>
    );
  }

  return (
    <div className={`flex ${fill ? "h-full min-h-0 flex-col gap-3" : "flex-col gap-4"}`}>
      <div
        className={
          codeLines
            ? `grid min-h-0 ${fill ? "flex-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_340px]" : "gap-4 lg:grid-cols-[minmax(0,1fr)_360px]"}`
            : fill
              ? "min-h-0 flex-1"
              : ""
        }
      >
        <div className={`rounded-2xl border border-slate-200 bg-white p-4 ${fill ? "flex min-h-[14rem] flex-col" : ""}`}>
          {children(currentStep)}
        </div>
        {codeLines ? (
          <CodeTracePanel codeLines={codeLines} fill={fill} currentLine={currentStep.codeLine} variables={currentStep.variables} />
        ) : null}
      </div>

      <div className="shrink-0 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <span className="mr-2 inline-block rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
          {currentIndex + 1}/{steps.length}
        </span>
        {currentStep.description}
      </div>

      {/* 控制栏 */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50"
          onClick={handleReset}
          type="button"
        >
          重置
        </button>
        <button
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
          disabled={currentIndex <= 0}
          onClick={handlePrev}
          type="button"
        >
          上一步
        </button>
        <button
          className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-500"
          onClick={handlePlayPause}
          type="button"
        >
          {isPlaying ? "暂停" : currentIndex >= steps.length - 1 ? "重播" : "播放"}
        </button>
        <button
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
          disabled={currentIndex >= steps.length - 1}
          onClick={handleNext}
          type="button"
        >
          下一步
        </button>

        <div className="ml-auto flex gap-1">
          {[0.5, 1, 2, 4].map((s) => (
            <button
              key={s}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                speed === s
                  ? "bg-emerald-600 text-white"
                  : "border border-slate-200 text-slate-500 hover:bg-slate-50"
              }`}
              onClick={() => onSpeedChange(s)}
              type="button"
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span className="w-16 text-right text-xs text-slate-400">
          {currentIndex + 1} / {steps.length}
        </span>
        <input
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-emerald-600"
          max={steps.length - 1}
          min={0}
          onChange={(e) => {
            setIsPlaying(false);
            setCurrentIndex(Number(e.target.value));
          }}
          type="range"
          value={currentIndex}
        />
      </div>
    </div>
  );
}
