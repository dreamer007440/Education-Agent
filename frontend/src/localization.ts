const PHRASE_REPLACEMENTS: Array<[string, string]> = [
  ["Data Structures", "数据结构"],
  ["Software Engineering", "软件工程"],
  ["Computer Science", "计算机科学"],
  ["Artificial Intelligence", "人工智能"],
  ["Junior", "大三"],
  ["Sophomore", "大二"],
  ["Freshman", "大一"],
  ["Senior", "大四"],
  ["Personalized Data Structures Plan for Junior", "面向大三学生的个性化数据结构学习路径"],
  ["Personalized 数据结构 Plan for 大三", "面向大三学生的个性化数据结构学习路径"],
  ["数据结构 Personalized Learning Path", "数据结构个性化学习路径"],
  ["Foundation Refresh", "基础巩固"],
  ["Focused Repair:", "专项修复："],
  ["Focused Repair", "专项修复"],
  ["Mock Practice and Reflection", "模拟练习与反思"],
  ["Core Concepts", "核心概念"],
  ["Problem Solving", "问题求解"],
  ["Foundation: intermediate", "知识基础：中级"],
  ["Foundation: beginner", "知识基础：初级"],
  ["Foundation: advanced", "知识基础：高级"],
  ["Stabilize intermediate knowledge with a quick review of arrays, linked lists, stacks, and queues.", "通过快速复习数组、链表、栈与队列，巩固当前中级基础知识。"],
  ["Stabilize 中级 knowledge with a quick review of 数组、链表、栈与队列.", "通过快速复习数组、链表、栈与队列，巩固当前中级基础知识。"],
  ["Explain core concepts in your own words", "能够用自己的话讲出核心概念"],
  ["Finish one quick recap task", "完成一个快速复盘任务"],
  ["Explain the concept clearly", "能够清晰讲出核心概念"],
  ["Mark one misconception as fixed", "完成一个误区修正记录"],
  ["Read the guided lesson note, review the mindmap, and write one misconception fix.", "先阅读引导讲义，再复盘思维导图，并写下一条误区修正记录。"],
  ["Start from the lesson note and mindmap, then verify understanding with recap questions.", "先阅读引导讲义和思维导图，再通过复盘题验证理解。"],
  [
    "Support the goal 'prepare for the final exam and improve coding interview confidence' with weekly study time of 8 hours and targeted reinforcement on tree traversal, graph shortest path, sorting complexity analysis. Knowledge focus: tree traversal, graph shortest path, sorting complexity analysis.",
    "围绕“准备期末考试并提升编程面试信心”这一目标，结合每周 8 小时学习投入，重点强化二叉树遍历、图最短路径和排序复杂度分析。",
  ],
  [
    "Support 'prepare for the final exam and improve coding interview confidence' for a junior learner. Focus on tree traversal, graph shortest path, sorting complexity analysis with 8 weekly hours and modality text + diagrams.",
    "围绕“准备期末考试并提升编程面试信心”为当前学生制定学习安排，结合每周 8 小时投入，重点修复二叉树遍历、图最短路径和排序复杂度分析，并采用“文字+图解”的学习形式。",
  ],
  ["prepare for the final exam and improve coding interview confidence", "准备期末考试并提升编程面试信心"],
  ["prepare for the final exam and consolidate core concepts", "准备期末考试并巩固核心概念"],
  ["prepare for coding interviews and strengthen problem-solving confidence", "准备编程面试并增强问题求解信心"],
  ["support course projects with stronger implementation ability", "支撑课程项目并提升实现能力"],
  ["tree traversal, graph shortest path, sorting complexity analysis", "二叉树遍历、图最短路径、排序复杂度分析"],
  ["tree traversal, graph shortest path", "二叉树遍历、图最短路径"],
  ["tree traversal and graph practice", "二叉树遍历与图论练习"],
  ["tree traversal", "二叉树遍历"],
  ["graph shortest path", "图最短路径"],
  ["sorting complexity analysis", "排序复杂度分析"],
  ["sorting complexity", "排序复杂度分析"],
  ["example-driven and visual explanations", "例题驱动与可视化讲解"],
  ["example-driven and step-by-step explanations", "例题驱动与分步讲解"],
  ["visual explanations and structured diagrams", "可视化讲解与结构化图解"],
  ["code-driven and practice-first learning", "代码驱动与实操优先"],
  ["structured and example-driven", "结构化与例题驱动"],
  ["Structured + example-driven", "结构化 + 例题驱动"],
  ["visual and structure-first", "视觉优先与结构先行"],
  ["example-first", "例题优先"],
  ["basic to intermediate", "基础到中级"],
  ["intermediate to advanced", "中级到高级"],
  ["text + diagram", "文字+图解"],
  ["text + diagrams", "文字+图解"],
  ["diagram + card", "图解+卡片"],
  ["code + walkthrough", "代码+讲解"],
  ["progressive practice", "渐进式练习"],
  ["hands-on debugging", "动手调试"],
  ["mixing recursion base cases and misunderstanding time complexity", "混淆递归边界条件、误解时间复杂度"],
  ["mixing recursion base cases", "混淆递归边界条件"],
  ["confusing pointers, recursion exits, and boundary conditions", "混淆指针、递归出口与边界条件"],
  ["misjudging time complexity and choosing the wrong algorithm pattern", "误判时间复杂度并选错算法模式"],
  ["30-40 minutes", "30-40分钟"],
  ["20-30 minutes", "20-30分钟"],
  ["45-60 minutes", "45-60分钟"],
  ["intermediate", "中级"],
  ["beginner", "初级"],
  ["advanced", "高级"],
  ["active", "进行中"],
  ["high", "高"],
  ["medium", "中"],
  ["low", "低"],
  ["grounded_verified", "已核验命中"],
  ["grounded_limited", "命中但证据有限"],
  ["grounded", "已命中"],
  ["verified", "已核验"],
  ["limited_evidence", "证据有限"],
  ["insufficient_context", "上下文不足"],
  ["blocked_by_safety_output", "已被安全拦截"],
  ["blocked_by_safety", "已被安全拦截"],
  ["reject", "拒答"],
  ["unknown", "未知"],
  ["Tree Traversal引导讲解讲义", "二叉树遍历引导讲解讲义"],
  ["Tree Traversal Guided Lesson Note", "二叉树遍历引导讲解讲义"],
  ["Tree Traversal", "二叉树遍历"],
  ["arrays, linked lists, stacks, and queues", "数组、链表、栈与队列"],
  ["Stage 1", "第 1 阶段"],
  ["Stage 2", "第 2 阶段"],
  ["Stage 3", "第 3 阶段"],
  ["Stage 4", "第 4 阶段"],
  [
    "Keep the learning loop centered on ",
    "围绕「",
  ],
  [
    ": explain first, then practice, then verify with a short quiz.",
    "」保持学习闭环：先讲解，再练习，最后用简短测验验证。",
  ],
  [
    "Split the weekly ",
    "将每周 ",
  ],
  [
    " hours into short sessions matching the learner's attention span (",
    " 小时拆分为与专注时长（",
  ],
  [
    "Prioritize resources in ",
    "优先使用",
  ],
  [
    " and keep practice style aligned with ",
    "形式资源，并保持与",
  ],
  [
    "The learner currently benefits most from ",
    "当前学习「",
  ],
  [
    " when studying ",
    "」时，采用",
  ],
  [
    ". Recommended pacing is ",
    "形式效果最佳。建议以",
  ],
  [
    " practice.",
    "持续巩固。",
  ],
  ["Learning Progress", "学习进度"],
  ["Practice Accuracy", "练习正确率"],
  ["Participation", "学习参与度"],
  ["Original weak points:", "初始薄弱点："],
  ["Current focus:", "当前学习重点："],
  ["repair ", "专项修复"],
  ["type_lesson_note", "讲义"],
  ["type_exercise", "习题"],
  ["type_mindmap", "思维导图"],
  ["type_reading", "阅读材料"],
  ["type_code_case", "代码示例"],
  ["type_quiz", "测验"],
  ["type_ppt_outline", "PPT大纲"],
  ["type_practice_project", "实践项目"],
];

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function localizeEnglishText(value: string) {
  if (!value) {
    return value;
  }

  let next = value;
  for (const [source, target] of PHRASE_REPLACEMENTS) {
    next = next.replace(new RegExp(escapeRegExp(source), "gi"), target);
  }
  return next;
}

export function localizeProfileFieldValue(field: string, value: string) {
  const localized = localizeEnglishText(value);

  if (field === "foundation_level") {
    if (value === "beginner") return "初级";
    if (value === "intermediate") return "中级";
    if (value === "advanced") return "高级";
  }

  return localized;
}

export function localizePathStatus(status: string) {
  if (status === "active") return "进行中";
  return localizeEnglishText(status);
}

export function localizeEngagementLevel(level: string) {
  if (level === "high") return "高";
  if (level === "medium") return "中";
  if (level === "low") return "低";
  return localizeEnglishText(level);
}
