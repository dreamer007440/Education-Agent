export type ResourceReviewDisplay = {
  label: string;
  tone: string;
  needsAttention: boolean;
};

export function isPendingTeacherReview(reviewStatus: string) {
  const normalized = reviewStatus.toLowerCase();
  if (normalized === "teacher_approved" || normalized === "teacher_rejected" || normalized.includes("blocked")) {
    return false;
  }
  if (normalized === "pending_teacher_review") {
    return true;
  }
  if (normalized.includes("grounded")) {
    return false;
  }
  return false;
}

export function getResourceReviewDisplay(reviewStatus: string): ResourceReviewDisplay {
  const normalized = reviewStatus.toLowerCase();

  if (normalized === "pending_teacher_review") {
    return {
      label: "待教师审核",
      tone: "bg-violet-50 text-violet-700 border-violet-200",
      needsAttention: false,
    };
  }

  if (normalized === "teacher_rejected") {
    return {
      label: "需修改",
      tone: "bg-amber-50 text-amber-800 border-amber-200",
      needsAttention: true,
    };
  }

  if (normalized === "teacher_approved") {
    return {
      label: "教师已通过",
      tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
      needsAttention: false,
    };
  }

  if (normalized.includes("blocked")) {
    return {
      label: "安全拦截",
      tone: "bg-rose-50 text-rose-700 border-rose-200",
      needsAttention: true,
    };
  }

  if (normalized.includes("grounded")) {
    return {
      label: "已审核",
      tone: "bg-slate-50 text-slate-600 border-slate-200",
      needsAttention: false,
    };
  }

  return {
    label: "审核中",
    tone: "bg-slate-50 text-slate-600 border-slate-200",
    needsAttention: false,
  };
}
