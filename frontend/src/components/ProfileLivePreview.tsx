import { localizeEnglishText, localizeProfileFieldValue } from "../localization";
import { FIELD_LABELS } from "../constants/fields";

type ProfileLivePreviewProps = {
  extractedProfile: Record<string, string | number>;
  fieldConfidence: Record<string, number>;
  completenessScore: number;
  extractionMode?: string;
  extractionNote?: string | null;
  lowConfidenceFields?: string[];
};


const FIELD_ORDER = [
  "major",
  "grade",
  "learning_goal",
  "foundation_level",
  "weak_points",
  "learning_preference",
  "weekly_hours",
  "coding_ability",
  "preferred_modality",
  "practice_preference",
  "current_focus",
];

function confidenceColor(confidence: number): string {
  if (confidence >= 0.8) return "bg-emerald-500";
  if (confidence >= 0.6) return "bg-amber-500";
  return "bg-rose-500";
}

function confidenceLabel(confidence: number): string {
  if (confidence >= 0.8) return "高";
  if (confidence >= 0.6) return "中";
  return "低";
}

function confidenceTextColor(confidence: number): string {
  if (confidence >= 0.8) return "text-emerald-700";
  if (confidence >= 0.6) return "text-amber-700";
  return "text-rose-700";
}

function formatFieldValue(field: string, value: string | number): string {
  if (field === "foundation_level") {
    return localizeProfileFieldValue("foundation_level", String(value));
  }
  if (field === "weekly_hours") {
    return `${value} 小时`;
  }
  return localizeEnglishText(String(value));
}

export function ProfileLivePreview({
  extractedProfile,
  fieldConfidence,
  completenessScore,
  extractionMode,
  extractionNote,
  lowConfidenceFields,
}: ProfileLivePreviewProps) {
  const fieldsToShow = FIELD_ORDER.filter((field) => extractedProfile[field] !== undefined && extractedProfile[field] !== "");

  if (fieldsToShow.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center">
        <p className="text-sm text-slate-500">开始对话后，这里会实时显示抽取的画像字段。</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 完整度进度条 */}
      <div className="rounded-2xl bg-slate-50 p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-700">画像完整度</p>
          <span className="text-sm font-semibold text-emerald-700">{completenessScore}%</span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-slate-200">
          <div
            className="h-2 rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${completenessScore}%` }}
          />
        </div>
      </div>

      {/* 抽取模式标签 */}
      {(extractionMode || extractionNote) && (
        <div className="flex items-center gap-3 flex-wrap rounded-2xl bg-slate-50 px-4 py-2">
          {extractionMode === "llm" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 border border-emerald-200">
              🤖 LLM 智能抽取
            </span>
          )}
          {extractionMode === "rules_fallback" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 border border-amber-200">
              📋 规则兜底抽取
            </span>
          )}
          {!extractionMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 border border-slate-200">
              未知抽取模式
            </span>
          )}
          {extractionNote && (
            <span className="text-xs text-slate-500 italic">{extractionNote}</span>
          )}
        </div>
      )}

      {/* 字段列表 */}
      <div className="space-y-2">
        {fieldsToShow.map((field) => {
          const value = extractedProfile[field];
          const confidence = fieldConfidence[field] ?? 0.5;
          const label = FIELD_LABELS[field] ?? field;
          const displayValue = formatFieldValue(field, value);
          const isLowConfidence = lowConfidenceFields?.includes(field) ?? false;

          return (
            <div
              key={field}
              className={`rounded-xl border bg-white p-3 transition-all duration-300 hover:border-emerald-200 ${isLowConfidence ? "border-l-2 border-l-rose-400 border-t-slate-100 border-r-slate-100 border-b-slate-100" : "border-slate-100"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500">{label}</p>
                <div className="flex items-center gap-2">
                  <div className={`h-1.5 w-1.5 rounded-full ${confidenceColor(confidence)}`} />
                  <span className={`text-xs ${confidenceTextColor(confidence)}`}>
                    {confidenceLabel(confidence)} {Math.round(confidence * 100)}%
                  </span>
                </div>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-800">{displayValue}</p>
              {/* 置信度进度条 */}
              <div className="mt-2 h-1 rounded-full bg-slate-100">
                <div
                  className={`h-1 rounded-full transition-all duration-500 ${confidenceColor(confidence)}`}
                  style={{ width: `${Math.round(confidence * 100)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
