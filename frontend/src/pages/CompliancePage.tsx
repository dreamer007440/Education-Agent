import { MarkdownBody } from "../components/MarkdownBody";
import { StatusPanel } from "../components/StatusPanel";
import { getComplianceMarkdown } from "../complianceContent";

export function CompliancePage() {
  return (
    <section className="space-y-6">
      <StatusPanel title="合规说明" loading={false} error={null} />
      <div className="panel panel-soft">
        <p className="eyebrow">比赛交付</p>
        <h2 className="mt-3 text-3xl font-semibold text-slate-900">开源与 AI 工具合规说明</h2>
        <p className="mt-3 max-w-3xl text-slate-600">本页用于答辩时快速展示开源组件、AI 能力说明、UTF-8 约束和安全策略。</p>
      </div>
      <div className="panel border-slate-200 bg-white">
        <MarkdownBody content={getComplianceMarkdown()} />
      </div>
    </section>
  );
}
