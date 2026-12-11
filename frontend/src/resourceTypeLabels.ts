import {
  BookOpen,
  Pencil,
  Map,
  FileText,
  Code,
  HelpCircle,
  Presentation,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface ResourceTypeConfig {
  label: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
}

export const RESOURCE_TYPE_CONFIG: Record<string, ResourceTypeConfig> = {
  lesson_note: {
    label: "讲义",
    icon: BookOpen,
    color: "text-blue-500",
    bgColor: "bg-blue-50",
  },
  exercise: {
    label: "习题",
    icon: Pencil,
    color: "text-green-500",
    bgColor: "bg-green-50",
  },
  mindmap: {
    label: "思维导图",
    icon: Map,
    color: "text-purple-500",
    bgColor: "bg-purple-50",
  },
  reading: {
    label: "阅读材料",
    icon: FileText,
    color: "text-orange-500",
    bgColor: "bg-orange-50",
  },
  code_case: {
    label: "代码示例",
    icon: Code,
    color: "text-cyan-500",
    bgColor: "bg-cyan-50",
  },
  quiz: {
    label: "测验",
    icon: HelpCircle,
    color: "text-red-500",
    bgColor: "bg-red-50",
  },
  ppt_outline: {
    label: "PPT大纲",
    icon: Presentation,
    color: "text-yellow-500",
    bgColor: "bg-yellow-50",
  },
  practice_project: {
    label: "实践项目",
    icon: Wrench,
    color: "text-pink-500",
    bgColor: "bg-pink-50",
  },
};

export const RESOURCE_TYPES = Object.keys(RESOURCE_TYPE_CONFIG) as string[];

export function getResourceTypeLabel(type: string, _language: "zh", t: (key: string) => string) {
  const translated = t(`type_${type}`);
  if (translated !== `type_${type}`) {
    return translated;
  }
  return RESOURCE_TYPE_CONFIG[type]?.label ?? type;
}

export function getResourceTypeLabelZh(type: string) {
  return RESOURCE_TYPE_CONFIG[type]?.label ?? type;
}

export function getResourceTypeIcon(type: string) {
  return RESOURCE_TYPE_CONFIG[type]?.icon ?? null;
}

export function getResourceTypeColor(type: string) {
  return RESOURCE_TYPE_CONFIG[type]?.color ?? "text-slate-500";
}

export function getResourceTypeBgColor(type: string) {
  return RESOURCE_TYPE_CONFIG[type]?.bgColor ?? "bg-slate-50";
}
