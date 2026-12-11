import { localizeEnglishText } from "../localization";
import type { ProfileUpdateTimelineItem } from "../types";

type ProfileUpdateTimelineProps = {
  items: ProfileUpdateTimelineItem[];
  maxItems?: number;
};

function formatTime(timestamp: string) {
  try {
    const date = new Date(timestamp);
    return date.toLocaleString("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return timestamp;
  }
}

function eventTypeLabel(eventType: string) {
  const labels: Record<string, string> = {
    lesson_complete: "完成课程",
    practice_complete: "完成练习",
    quiz_submit: "提交测验",
    qa_interaction: "问答互动",
    reflection_note: "反思笔记",
    resource_open: "打开资源",
    resource_export: "导出资源",
    diagram_generate: "生成图解",
    video_draft_generate: "生成视频草稿",
  };
  return labels[eventType] ?? eventType;
}

function eventTypeIcon(eventType: string) {
  if (eventType.includes("quiz") || eventType.includes("practice")) return "🎯";
  if (eventType.includes("lesson") || eventType.includes("resource")) return "📖";
  if (eventType.includes("diagram") || eventType.includes("video")) return "🎨";
  return "📝";
}

export function ProfileUpdateTimeline({ items, maxItems = 10 }: ProfileUpdateTimelineProps) {
  const displayItems = items.slice(0, maxItems);

  if (displayItems.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center">
        <p className="text-sm text-slate-500">暂无更新记录</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {displayItems.map((item, index) => (
        <div
          key={`${item.timestamp}-${index}`}
          className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-white p-4 transition hover:border-emerald-200"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-lg">
            {eventTypeIcon(item.event_type)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-900">
                {eventTypeLabel(item.event_type)}
              </p>
              <span className="text-xs text-slate-500">{formatTime(item.timestamp)}</span>
            </div>
            <p className="mt-1 text-sm text-slate-600">{localizeEnglishText(item.summary)}</p>
            {item.changed_fields.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.changed_fields.map((field) => (
                  <span
                    key={field}
                    className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700"
                  >
                    {field}
                  </span>
                ))}
              </div>
            )}
            {item.score !== null && (
              <p className="mt-1 text-xs text-slate-500">
                得分：{item.score}%
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
