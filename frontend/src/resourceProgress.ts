import type { LearningBehavior, LearningResource } from "./types";

export type ResourceProgressStatus = "not_started" | "in_progress" | "completed";

export type ResourceProgressEntry = {
  status: ResourceProgressStatus;
  completedAt?: string;
  score?: number;
};

function storageKey(profileId: number) {
  return `resource-progress:${profileId}`;
}

function readStore(profileId: number): Record<number, ResourceProgressEntry> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(storageKey(profileId));
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, ResourceProgressEntry>;
    return Object.fromEntries(
      Object.entries(parsed).map(([id, entry]) => [Number(id), entry])
    );
  } catch {
    return {};
  }
}

function writeStore(profileId: number, store: Record<number, ResourceProgressEntry>) {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(storageKey(profileId), JSON.stringify(store));
}

export function readResourceProgress(profileId: number | null | undefined): Record<number, ResourceProgressEntry> {
  if (!profileId) {
    return {};
  }
  return readStore(profileId);
}

export function setResourceProgress(
  profileId: number,
  resourceId: number,
  entry: ResourceProgressEntry
) {
  const store = readStore(profileId);
  store[resourceId] = entry;
  writeStore(profileId, store);
}

export function getResourceStatus(
  profileId: number | null | undefined,
  resourceId: number,
  behaviors: LearningBehavior[] = []
): ResourceProgressStatus {
  if (!profileId) {
    return "not_started";
  }
  const stored = readStore(profileId)[resourceId];
  if (stored?.status === "completed") {
    return "completed";
  }
  if (stored?.status === "in_progress") {
    return "in_progress";
  }
  const completedByBehavior = behaviors.some((item) => {
    if (item.profile_id !== profileId) {
      return false;
    }
    const note = item.note ?? "";
    return (
      note.includes(`resource_id:${resourceId}`) ||
      note.includes(`resource_complete:${resourceId}`)
    );
  });
  return completedByBehavior ? "completed" : "not_started";
}

export function mergeProgressFromBehaviors(
  profileId: number,
  behaviors: LearningBehavior[]
): Record<number, ResourceProgressEntry> {
  const store = { ...readStore(profileId) };
  behaviors.forEach((item) => {
    if (item.profile_id !== profileId) {
      return;
    }
    const note = item.note ?? "";
    const match = note.match(/resource_(?:id|complete):(\d+)/);
    if (!match) {
      return;
    }
    const resourceId = Number(match[1]);
    if (!Number.isFinite(resourceId)) {
      return;
    }
    store[resourceId] = {
      status: "completed",
      completedAt: item.created_at,
      score: typeof item.score === "number" ? item.score : undefined,
    };
  });
  writeStore(profileId, store);
  return store;
}

export type TodayTask = {
  id: string;
  resourceId: number | null;
  title: string;
  description: string;
  kind: "lesson" | "practice" | "review";
  estimatedMinutes: number;
  status: ResourceProgressStatus;
  href: string;
};

export function buildTodayTasks(
  profileId: number | null | undefined,
  stage: number,
  resources: LearningResource[],
  behaviors: LearningBehavior[] = []
): TodayTask[] {
  const stageResources = resources.filter((item) => item.target_stage === stage);
  const lesson =
    stageResources.find((item) => item.resource_type === "lesson_note") ??
    stageResources.find((item) => item.resource_type === "reading") ??
    stageResources[0] ??
    null;
  const practice =
    stageResources.find((item) => item.resource_type === "exercise") ??
    stageResources.find((item) => item.resource_type === "code_case") ??
    null;
  const review =
    stageResources.find((item) => item.resource_type === "quiz") ??
    stageResources.find((item) => item.resource_type === "mindmap") ??
    null;

  const tasks: TodayTask[] = [];

  if (lesson) {
    tasks.push({
      id: `lesson-${lesson.id}`,
      resourceId: lesson.id,
      title: "阅读核心讲义",
      description: lesson.title,
      kind: "lesson",
      estimatedMinutes: lesson.estimated_minutes || 20,
      status: getResourceStatus(profileId, lesson.id, behaviors),
      href: `/resources?stage=${stage}&resource_type=${lesson.resource_type}`,
    });
  }

  if (practice) {
    tasks.push({
      id: `practice-${practice.id}`,
      resourceId: practice.id,
      title: "完成阶段练习",
      description: practice.title,
      kind: "practice",
      estimatedMinutes: practice.estimated_minutes || 25,
      status: getResourceStatus(profileId, practice.id, behaviors),
      href: `/resources?stage=${stage}&resource_type=${practice.resource_type}`,
    });
  }

  if (review) {
    tasks.push({
      id: `review-${review.id}`,
      resourceId: review.id,
      title: review.resource_type === "quiz" ? "完成阶段测验" : "复盘知识结构",
      description: review.title,
      kind: "review",
      estimatedMinutes: review.estimated_minutes || 15,
      status: getResourceStatus(profileId, review.id, behaviors),
      href: `/resources?stage=${stage}&resource_type=${review.resource_type}`,
    });
  }

  if (tasks.length === 0 && stageResources.length > 0) {
    const fallback = stageResources.slice(0, 3);
    return fallback.map((item, index) => ({
      id: `fallback-${item.id}`,
      resourceId: item.id,
      title: `学习任务 ${index + 1}`,
      description: item.title,
      kind: index === 0 ? "lesson" : index === 1 ? "practice" : "review",
      estimatedMinutes: item.estimated_minutes || 20,
      status: getResourceStatus(profileId, item.id, behaviors),
      href: `/resources?stage=${stage}`,
    }));
  }

  return tasks;
}

export function getStageCompletionMap(
  profileId: number | null | undefined,
  resources: LearningResource[],
  behaviors: LearningBehavior[] = []
) {
  const stages = Array.from(new Set(resources.map((item) => item.target_stage))).sort((a, b) => a - b);
  return stages.reduce<Record<number, { completed: number; total: number; percent: number }>>((acc, stage) => {
    acc[stage] = countStageCompletion(profileId, stage, resources, behaviors);
    return acc;
  }, {});
}

export function countStageCompletion(
  profileId: number | null | undefined,
  stage: number,
  resources: LearningResource[],
  behaviors: LearningBehavior[] = []
) {
  const stageResources = resources.filter((item) => item.target_stage === stage);
  if (stageResources.length === 0) {
    return { completed: 0, total: 0, percent: 0 };
  }
  const completed = stageResources.filter(
    (item) => getResourceStatus(profileId, item.id, behaviors) === "completed"
  ).length;
  return {
    completed,
    total: stageResources.length,
    percent: Math.round((completed / stageResources.length) * 100),
  };
}

export function statusLabel(status: ResourceProgressStatus) {
  if (status === "completed") return "已完成";
  if (status === "in_progress") return "学习中";
  return "未开始";
}

export function statusTone(status: ResourceProgressStatus) {
  if (status === "completed") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "in_progress") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  return "bg-slate-50 text-slate-600 border-slate-200";
}
