import { FIELD_LABELS } from "../constants/fields";

type SmartFollowUpProps = {
  suggestions: string[];
  lowConfidenceFields: string[];
  extractionMode?: string;
  extractionNote?: string | null;
  onSelectSuggestion: (suggestion: string) => void;
};

export function SmartFollowUp({
  suggestions,
  lowConfidenceFields,
  extractionMode,
  extractionNote,
  onSelectSuggestion,
}: SmartFollowUpProps) {
  if (suggestions.length === 0 && lowConfidenceFields.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {/* 低置信度字段提示 */}
      {lowConfidenceFields.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-medium text-amber-700">
            以下字段置信度较低，建议补充信息：
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {lowConfidenceFields.map((field) => (
              <span
                key={field}
                className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700"
              >
                {FIELD_LABELS[field] ?? field}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 追问建议 */}
      {suggestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">你可以这样回答：</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((suggestion, index) => (
              <button
                key={index}
                className="rounded-full border border-emerald-200 bg-white px-3 py-2 text-xs text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                onClick={() => onSelectSuggestion(suggestion)}
                type="button"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
