import type { FixedEvalSummary } from "./types";

export function getKnowledgeVersion(summary: FixedEvalSummary | null) {
  return summary?.knowledge_version ?? "--";
}

export function getImportBatch(summary: FixedEvalSummary | null) {
  return summary?.import_batch ?? "--";
}

export function formatFixedEvalTime(value: string | null | undefined, _language: "zh") {
  if (!value) {
    return "--";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString("zh-CN", { hour12: false });
}
