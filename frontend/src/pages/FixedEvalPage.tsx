import { useEffect, useMemo, useState } from "react";

import { api } from "../api";
import { EmptyState } from "../components/EmptyState";
import { StatusPanel } from "../components/StatusPanel";
import { formatFixedEvalTime, getImportBatch, getKnowledgeVersion } from "../fixedEvalUtils";
import { useI18n } from "../i18n";
import { localizeEnglishText } from "../localization";
import type { FixedEvalSummary } from "../types";

export function FixedEvalPage() {
  const { language } = useI18n();
  const [summary, setSummary] = useState<FixedEvalSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const data = await api.getFixedEvalSummary();
        setSummary(data);
        setError(null);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "固定评测汇总加载失败。");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  const generatedAt = useMemo(() => formatFixedEvalTime(summary?.generated_at, language), [language, summary?.generated_at]);
  const metrics = summary
    ? [
        { label: "命中率", value: `${summary.hit_rate}%` },
        { label: "引用率", value: `${summary.citation_rate}%` },
        { label: "正确拒答率", value: `${summary.correct_reject_rate}%` },
        { label: "整体拒答率", value: `${summary.overall_reject_rate}%` },
      ]
    : [];

  return (
    <section className="space-y-6">
      <StatusPanel
        title="固定评测详情"
        loading={loading}
        error={error}
      />

      <div className="panel panel-soft">
        <p className="eyebrow">固定评测集</p>
        <h2 className="mt-3 text-3xl font-semibold text-slate-900">
          逐题证据与知识库版本
        </h2>
        <p className="mt-3 max-w-3xl text-slate-600">
          展示每道固定题的接地状态、引用情况、拒答是否正确，以及本轮评测对应的知识库版本。
        </p>
      </div>

      {summary ? (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            {metrics.map((metric) => (
              <div key={metric.label} className="panel border-slate-200 bg-white">
                <p className="text-sm text-slate-500">{metric.label}</p>
                <p className="mt-3 text-3xl font-semibold text-slate-900">{metric.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-4">
            <div className="panel border-slate-200 bg-white">
              <p className="text-sm text-slate-500">评测时间</p>
              <p className="mt-3 text-lg font-semibold text-slate-900">{generatedAt}</p>
            </div>
            <div className="panel border-slate-200 bg-white">
              <p className="text-sm text-slate-500">知识库版本</p>
              <p className="mt-3 text-lg font-semibold text-slate-900">{getKnowledgeVersion(summary)}</p>
            </div>
            <div className="panel border-slate-200 bg-white">
              <p className="text-sm text-slate-500">导入批次</p>
              <p className="mt-3 text-lg font-semibold text-slate-900">{getImportBatch(summary)}</p>
            </div>
            <div className="panel border-slate-200 bg-white">
              <p className="text-sm text-slate-500">知识库规模</p>
              <p className="mt-3 text-lg font-semibold text-slate-900">
                {(summary.knowledge_document_count ?? 0)}/{summary.knowledge_chunk_count ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">文档数 / 片段数</p>
            </div>
          </div>

          <div className="panel border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">逐题评测</p>
                <h3 className="mt-3 text-2xl font-semibold text-slate-900">{`共 ${summary.items.length} 题`}</h3>
              </div>
            </div>
            <div className="mt-5 space-y-4">
              {summary.items.map((item) => (
                <div key={item.id} className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">{item.id}</span>
                    <span className="rounded-full bg-sky-100 px-3 py-1 text-xs text-sky-700">{localizeEnglishText(item.expected_mode)}</span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        item.grounded ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.grounded ? "已命中知识证据" : "已降级或拒答"}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">
                      引用：{item.cited ? "是" : "否"}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-700">
                      置信度：{item.confidence}
                    </span>
                  </div>
                  <p className="mt-4 text-sm font-medium text-slate-900">
                    {item.question || "未记录题目文本"}
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <div className="rounded-2xl bg-white p-4 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">审核状态</p>
                      <p className="mt-2">{localizeEnglishText(item.review_status)}</p>
                    </div>
                    <div className="rounded-2xl bg-white p-4 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">结果</p>
                      <p className="mt-2">{localizeEnglishText(item.result)}</p>
                    </div>
                    <div className="rounded-2xl bg-white p-4 text-sm text-slate-700">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">证据不足原因</p>
                      <p className="mt-2">{item.insufficiency_reason ? localizeEnglishText(item.insufficiency_reason) : "-"}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          title="固定评测详情"
          description="请先运行固定评测脚本生成结果。"
        />
      )}
    </section>
  );
}
