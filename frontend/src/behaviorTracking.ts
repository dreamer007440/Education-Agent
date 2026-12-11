import { api } from "./api";
import type {
  LearningBehaviorCreateResult,
  LearningBehaviorEventType,
  LearningEngagementLevel,
} from "./types";

type TrackBehaviorInput = {
  profileId: number | null | undefined;
  eventType: LearningBehaviorEventType;
  stage?: number;
  durationMinutes?: number;
  score?: number | null;
  engagementLevel?: LearningEngagementLevel;
  note?: string;
  triggerAdjustment?: boolean;
};

export type CycleUpdateEvent = CustomEvent<LearningBehaviorCreateResult>;

type CycleUpdateListener = (event: CycleUpdateEvent) => void;

const CYCLE_EVENT = "learning-cycle-update";

export function onCycleUpdate(listener: CycleUpdateListener): () => void {
  const handler = listener as EventListener;
  window.addEventListener(CYCLE_EVENT, handler);
  return () => window.removeEventListener(CYCLE_EVENT, handler);
}

function dispatchCycleUpdate(result: LearningBehaviorCreateResult) {
  if (result.profile_update || result.path_update || result.resource_regenerated) {
    window.dispatchEvent(new CustomEvent(CYCLE_EVENT, { detail: result }));
  }
}

export async function trackLearningBehavior(
  input: TrackBehaviorInput,
): Promise<LearningBehaviorCreateResult | null> {
  if (!input.profileId) {
    return null;
  }
  try {
    const result = await api.createLearningBehavior({
      profile_id: input.profileId,
      event_type: input.eventType,
      stage: input.stage ?? 1,
      duration_minutes: Math.max(0, Math.round(input.durationMinutes ?? 0)),
      score: input.score ?? null,
      engagement_level: input.engagementLevel ?? "medium",
      note: input.note ?? "",
      trigger_adjustment: input.triggerAdjustment ?? false,
    });
    dispatchCycleUpdate(result);
    return result;
  } catch {
    return null;
  }
}
