import { FIELD_LABELS } from "../constants/fields";
import { localizeEnglishText, localizeProfileFieldValue } from "../localization";
import type { Profile } from "../types";

type ProfileComparisonProps = {
  oldProfile: Profile;
  newProfile: Profile;
  onConfirmNew: () => void;
  onKeepOld: () => void;
};

const COMPARE_FIELDS = [
  "major",
  "grade",
  "learning_goal",
  "foundation_level",
  "weak_points",
  "learning_preference",
  "weekly_hours",
  "coding_ability",
  "cognitive_style",
  "attention_span",
  "preferred_modality",
  "practice_preference",
  "current_focus",
];

function getFieldValue(profile: Profile, field: string): string {
  const val = (profile as Record<string, unknown>)[field];
  if (val === undefined || val === null || val === "") return "-";
  if (field === "foundation_level") return localizeProfileFieldValue("foundation_level", String(val));
  if (field === "weekly_hours") return `${val} 小时`;
  return localizeEnglishText(String(val)) || String(val);
}

export function ProfileComparison({ oldProfile, newProfile, onConfirmNew, onKeepOld }: ProfileComparisonProps) {
  const changedFields = COMPARE_FIELDS.filter(
    (field) => getFieldValue(oldProfile, field) !== getFieldValue(newProfile, field)
  );

  return (
    <section className="space-y-6">
      <div className="rounded-[2rem] border border-emerald-100 bg-white/92 p-6 shadow-sm">
        <p className="text-sm tracking-[0.25em] text-emerald-600">画像对比</p>
        <h2 className="mt-2 text-2xl font-semibold text-slate-900">新旧画像对比</h2>
        <p className="mt-1 text-sm text-slate-500">
          旧版 v{oldProfile.profile_version} → 新版 v{newProfile.profile_version} · 共 {changedFields.length} 个字段变化
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-emerald-100">
        <div className="grid grid-cols-3 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
          <span>字段</span>
          <span className="text-center">旧版</span>
          <span className="text-center">新版</span>
        </div>

        {COMPARE_FIELDS.map((field) => {
          const oldValue = getFieldValue(oldProfile, field);
          const newValue = getFieldValue(newProfile, field);
          const changed = oldValue !== newValue;
          const label = FIELD_LABELS[field] ?? field;
          return (
            <div
              key={field}
              className={`grid grid-cols-3 border-t border-slate-100 px-4 py-3 text-sm ${changed ? "bg-amber-50/70" : "bg-white"}`}
            >
              <span className="font-medium text-slate-700">{label}</span>
              <span className={`text-center ${changed ? "text-amber-600 line-through" : "text-slate-600"}`}>{oldValue}</span>
              <span className={`text-center font-medium ${changed ? "text-emerald-700" : "text-slate-600"}`}>
                {newValue}
                {changed ? <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex justify-center gap-4">
        <button
          className="rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
          onClick={onKeepOld}
          type="button"
        >
          保留旧版
        </button>
        <button
          className="rounded-full bg-emerald-600 px-6 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
          onClick={onConfirmNew}
          type="button"
        >
          确认使用新版
        </button>
      </div>
    </section>
  );
}
