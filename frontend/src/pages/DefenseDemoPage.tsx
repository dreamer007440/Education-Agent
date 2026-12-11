import { useActiveProfile } from "../activeProfile";
import { AgentWorkflowPanel } from "../components/AgentWorkflowPanel";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";

export function DefenseDemoPage() {
  const { activeProfileId } = useActiveProfile();

  return (
    <section className="space-y-6">
      <StatusPanel title="答辩演示" loading={false} error={null} />

      {activeProfileId ? (
        <AgentWorkflowPanel profileId={activeProfileId} />
      ) : (
        <EmptyState
          actionHref="/profile"
          actionLabel="去创建画像"
          description="请先创建或选择一个学生画像，再进行答辩演示。"
          title="答辩演示"
        />
      )}
    </section>
  );
}
