import type { Course, Profile } from "./types";

export type DemoCaseKey = "beginner" | "exam" | "coding";

export type DemoSelection = {
  profile: Profile | null;
  course: Course | null;
  caseLabel: string | null;
  caseKey: DemoCaseKey;
};

export const DEMO_CASE_OPTIONS: Array<{ key: DemoCaseKey; labelZh: string; labelEn: string }> = [
  { key: "beginner", labelZh: "\u57fa\u7840\u8584\u5f31\u578b", labelEn: "Beginner Repair" },
  { key: "exam", labelZh: "\u8003\u8bd5\u51b2\u523a\u578b", labelEn: "Exam Sprint" },
  { key: "coding", labelZh: "\u4ee3\u7801\u5b9e\u8df5\u578b", labelEn: "Coding Practice" },
];

function scoreProfileForCase(profile: Profile, caseKey: DemoCaseKey) {
  const weakPointsScore = profile.weak_points.trim().length > 0 ? 200 : 0;
  const codingScore =
    profile.coding_ability.toLowerCase().includes("python") || profile.coding_ability.toLowerCase().includes("code")
      ? 250
      : 0;
  const examScore =
    profile.learning_goal.toLowerCase().includes("exam") ||
    profile.learning_goal.includes("\u8003\u8bd5") ||
    profile.current_focus.includes("\u8003\u8bd5")
      ? 250
      : 0;

  if (caseKey === "beginner") {
    const foundationScore =
      profile.foundation_level === "beginner" ? 1000 : profile.foundation_level === "intermediate" ? 600 : 200;
    return foundationScore + weakPointsScore + profile.id;
  }

  if (caseKey === "exam") {
    return examScore + weakPointsScore + profile.weekly_hours * 10 + profile.id;
  }

  return codingScore + weakPointsScore + (profile.practice_preference.includes("\u4ee3\u7801") ? 120 : 0) + profile.id;
}

function buildCaseLabel(profile: Profile, caseKey: DemoCaseKey) {
  const focus = (profile.current_focus || profile.weak_points || profile.learning_goal || "")
    .split(/[，。;,]/)
    .filter(Boolean)[0]
    ?.trim();
  const prefix = caseKey === "beginner" ? "基础" : caseKey === "exam" ? "考试" : "代码";
  return focus ? `${prefix} / ${focus}` : prefix;
}

export function resolveDemoSelection(courses: Course[], profiles: Profile[], caseKey: DemoCaseKey): DemoSelection {
  if (profiles.length === 0) {
    return { profile: null, course: courses[0] ?? null, caseLabel: null, caseKey };
  }

  const sortedProfiles = [...profiles].sort((a, b) => scoreProfileForCase(b, caseKey) - scoreProfileForCase(a, caseKey));
  const profile = sortedProfiles[0] ?? null;
  const course = courses.find((item) => item.id === profile?.course_id) ?? courses[0] ?? null;

  return {
    profile,
    course,
    caseLabel: profile ? buildCaseLabel(profile, caseKey) : null,
    caseKey,
  };
}
