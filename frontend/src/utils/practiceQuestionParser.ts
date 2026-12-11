export type QuestionType = "choice" | "blank" | "judge" | "short";

export type PracticeQuestion = {
  id: number;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex: number | null;
  referenceAnswer: string;
  explanation: string;
};

export type ParsedPracticeContent = {
  referenceDoc: string;
  questions: PracticeQuestion[];
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  choice: "选择题",
  blank: "填空题",
  judge: "判断题",
  short: "简答题",
};

export const ALL_QUESTION_TYPES: QuestionType[] = ["choice", "blank", "judge", "short"];

const SECTION_RULES: Array<{ pattern: RegExp; type: QuestionType }> = [
  { pattern: /(?:^|\n)\s*(?:#{1,3}\s*)?[一二三四五六\d]+[、.．]\s*选择[题]?/i, type: "choice" },
  { pattern: /(?:^|\n)\s*(?:#{1,3}\s*)?[一二三四五六\d]+[、.．]\s*填空[题]?/i, type: "blank" },
  { pattern: /(?:^|\n)\s*(?:#{1,3}\s*)?[一二三四五六\d]+[、.．]\s*判断[题]?/i, type: "judge" },
  { pattern: /(?:^|\n)\s*(?:#{1,3}\s*)?[一二三四五六\d]+[、.．]\s*(?:简答|应用|论述)[题]?/i, type: "short" },
];

function normalizeText(value: string) {
  return value.trim().replace(/\r\n/g, "\n");
}

function extractReferenceDocument(content: string): { referenceDoc: string; questionBody: string } {
  const text = normalizeText(content);

  const structuredMarkers = [
    /(?:^|\n)\s*##\s*知识点讲解/i,
    /(?:^|\n)\s*##\s*[一二三四五六\d]+[、.．]\s*(?:选择|填空|判断|简答|应用)/i,
    /(?:^|\n)\s*[一二三四五六\d]+[、.．]\s*(?:选择|填空|判断|简答|应用)/i,
  ];

  for (const marker of structuredMarkers) {
    const match = marker.exec(text);
    if (match && typeof match.index === "number") {
      const isKnowledgeHeading = /知识点讲解/i.test(match[0]);
      if (isKnowledgeHeading) {
        continue;
      }
      if (match.index > 0) {
        return {
          referenceDoc: text.slice(0, match.index).trim(),
          questionBody: text.slice(match.index).trim(),
        };
      }
    }
  }

  const knowledgeSectionMatch = text.match(
    /(?:^|\n)\s*##\s*知识点讲解\s*\n([\s\S]*?)(?=(?:^|\n)\s*##\s*[一二三四五六\d]+[、.．]\s*(?:选择|填空|判断|简答|应用))/i
  );
  if (knowledgeSectionMatch) {
    const prefix = text.slice(0, knowledgeSectionMatch.index).trim();
    const knowledge = knowledgeSectionMatch[0].trim();
    const referenceDoc = [prefix, knowledge].filter(Boolean).join("\n\n").trim();
    const questionStart = (knowledgeSectionMatch.index ?? 0) + knowledgeSectionMatch[0].length;
    return {
      referenceDoc,
      questionBody: text.slice(questionStart).trim(),
    };
  }

  const firstQuestionSection = text.search(
    /(?:^|\n)\s*##\s*[一二三四五六\d]+[、.．]\s*(?:选择|填空|判断|简答|应用)/i
  );
  if (firstQuestionSection > 0) {
    return {
      referenceDoc: text.slice(0, firstQuestionSection).trim(),
      questionBody: text.slice(firstQuestionSection).trim(),
    };
  }

  return { referenceDoc: "", questionBody: text };
}

function splitSections(questionBody: string): Array<{ type: QuestionType | null; content: string }> {
  const matches: Array<{ index: number; type: QuestionType; length: number }> = [];
  for (const rule of SECTION_RULES) {
    const regex = new RegExp(rule.pattern.source, `${rule.pattern.flags}g`);
    let match = regex.exec(questionBody);
    while (match) {
      if (typeof match.index === "number") {
        matches.push({ index: match.index, type: rule.type, length: match[0].length });
      }
      match = regex.exec(questionBody);
    }
  }

  matches.sort((a, b) => a.index - b.index);
  if (matches.length === 0) {
    return [{ type: null, content: questionBody }];
  }

  const sections: Array<{ type: QuestionType | null; content: string }> = [];
  for (let index = 0; index < matches.length; index += 1) {
    const current = matches[index];
    const next = matches[index + 1];
    const start = current.index + current.length;
    const end = next ? next.index : questionBody.length;
    sections.push({
      type: current.type,
      content: questionBody.slice(start, end).trim(),
    });
  }
  return sections.filter((item) => item.content.length > 0);
}

function splitQuestionItems(sectionContent: string): string[] {
  const numbered = sectionContent
    .split(/\n(?=\d+[\.\)、]\s)/)
    .map((item) => item.replace(/^\d+[\.\)、]\s*/, "").trim())
    .filter(Boolean);
  if (numbered.length > 0) {
    return numbered.slice(0, 20);
  }

  return sectionContent
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter((item) => item.length > 12)
    .slice(0, 20);
}

function extractAnswerAndExplanation(block: string): {
  prompt: string;
  referenceAnswer: string;
  explanation: string;
} {
  let prompt = block.trim();
  let referenceAnswer = "";
  let explanation = "";

  const explanationMatch = prompt.match(/(?:^|\n)\s*(?:解析|解题思路|Explanation)[:：]\s*([\s\S]+)$/i);
  if (explanationMatch && typeof explanationMatch.index === "number") {
    explanation = explanationMatch[1].trim();
    prompt = prompt.slice(0, explanationMatch.index).trim();
  }

  const answerMatch = prompt.match(/(?:^|\n)\s*(?:参考答案|正确答案|答案|Answer)[:：]\s*([\s\S]+)$/i);
  if (answerMatch && typeof answerMatch.index === "number") {
    referenceAnswer = answerMatch[1].trim();
    prompt = prompt.slice(0, answerMatch.index).trim();
  }

  return { prompt, referenceAnswer, explanation };
}

function parseOptions(block: string): { stem: string; options: string[]; correctOptionIndex: number | null } {
  const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
  const options: string[] = [];
  const stemLines: string[] = [];

  for (const line of lines) {
    const optionMatch = line.match(/^([A-Da-d])[\.\)、]\s*(.+)$/);
    if (optionMatch) {
      options.push(optionMatch[2].trim());
      continue;
    }
    if (options.length === 0) {
      stemLines.push(line);
    }
  }

  let correctOptionIndex: number | null = null;
  const answerLetterMatch = block.match(/(?:正确答案|正确选项|答案)[:：]\s*([A-Da-d])/i);
  if (answerLetterMatch && options.length > 0) {
    correctOptionIndex = answerLetterMatch[1].toUpperCase().charCodeAt(0) - "A".charCodeAt(0);
    if (correctOptionIndex < 0 || correctOptionIndex >= options.length) {
      correctOptionIndex = null;
    }
  }

  return {
    stem: stemLines.join("\n").trim() || block.trim(),
    options,
    correctOptionIndex,
  };
}

function inferQuestionType(block: string, sectionType: QuestionType | null): QuestionType {
  if (sectionType) {
    return sectionType;
  }
  const tagged = block.match(/^\s*【(选择题|填空题|判断题|简答题)】/);
  if (tagged) {
    const map: Record<string, QuestionType> = {
      选择题: "choice",
      填空题: "blank",
      判断题: "judge",
      简答题: "short",
    };
    return map[tagged[1]] ?? "short";
  }

  const { options } = parseOptions(block);
  if (options.length >= 2) {
    return "choice";
  }
  if (/_{3,}|（\s*）|\(\s*\)/.test(block)) {
    return "blank";
  }
  if (/(?:判断题|对错|正确|错误)/.test(block.slice(0, 80)) && block.length < 160 && !/^[A-Da-d][\.、\)]/.test(block)) {
    return "judge";
  }
  return "short";
}

function cleanPrompt(block: string, type: QuestionType): string {
  let prompt = block
    .replace(/^\s*【(?:选择题|填空题|判断题|简答题)】\s*/, "")
    .replace(/(?:^|\n)\s*(?:解析|解题思路|Explanation)[:：][\s\S]+$/i, "")
    .replace(/(?:^|\n)\s*(?:参考答案|正确答案|答案|Answer)[:：][\s\S]+$/i, "")
    .trim();

  if (type === "choice") {
    const parsed = parseOptions(prompt);
    prompt = parsed.stem;
  }

  return prompt;
}

function buildQuestion(block: string, sectionType: QuestionType | null, id: number): PracticeQuestion | null {
  const type = inferQuestionType(block, sectionType);
  const { referenceAnswer, explanation } = extractAnswerAndExplanation(block);
  const { options, correctOptionIndex } = parseOptions(block);
  const prompt = cleanPrompt(block, type);

  if (!prompt || prompt.length < 4) {
    return null;
  }

  return {
    id,
    type,
    prompt,
    options: type === "choice" ? options : [],
    correctOptionIndex: type === "choice" ? correctOptionIndex : null,
    referenceAnswer,
    explanation,
  };
}

export function parsePracticeContent(content: string): ParsedPracticeContent {
  const { referenceDoc, questionBody } = extractReferenceDocument(content);
  const sections = splitSections(questionBody);
  const questions: PracticeQuestion[] = [];
  let nextId = 0;

  for (const section of sections) {
    for (const item of splitQuestionItems(section.content)) {
      const question = buildQuestion(item, section.type, nextId);
      if (question) {
        questions.push(question);
        nextId += 1;
      }
    }
  }

  if (questions.length === 0 && questionBody.trim()) {
    for (const item of splitQuestionItems(questionBody)) {
      const question = buildQuestion(item, null, nextId);
      if (question) {
        questions.push(question);
        nextId += 1;
      }
    }
  }

  const cleanedReference =
    referenceDoc ||
    (questions.length > 0
      ? normalizeText(content)
          .split(/\n(?=\d+[\.\)、]\s|[一二三四五六][、.．]\s*(?:选择|填空|判断|简答|应用))/)[0]
          ?.trim() ?? ""
      : normalizeText(content));

  return {
    referenceDoc: cleanedReference.replace(/^作答前请先参考以下知识依据[:：]?\s*/i, "").trim(),
    questions: questions.slice(0, 20),
  };
}

export function parsePracticeQuestions(content: string): PracticeQuestion[] {
  return parsePracticeContent(content).questions;
}

export function countQuestionsByType(questions: PracticeQuestion[]): Record<QuestionType, number> {
  return ALL_QUESTION_TYPES.reduce<Record<QuestionType, number>>((acc, type) => {
    acc[type] = questions.filter((item) => item.type === type).length;
    return acc;
  }, {} as Record<QuestionType, number>);
}

export function filterQuestions(
  questions: PracticeQuestion[],
  selectedTypes: QuestionType[],
  limit: number
): PracticeQuestion[] {
  const filtered = questions.filter((item) => selectedTypes.includes(item.type));
  return filtered.slice(0, Math.max(1, limit));
}

export function scoreTextAnswer(userAnswer: string, referenceAnswer: string): { score: number; feedback: string } {
  const normalizedUser = userAnswer.trim().toLowerCase();
  if (!normalizedUser) {
    return { score: 0, feedback: "还没有填写答案，可以先写出关键步骤或概念再提交。" };
  }
  if (!referenceAnswer.trim()) {
    return {
      score: normalizedUser.length >= 8 ? 70 : 50,
      feedback: "本题暂无标准答案，请结合知识点讲解自行核对。",
    };
  }

  const referenceTokens = referenceAnswer
    .toLowerCase()
    .split(/[\s,，。；;、]+/)
    .filter((token) => token.length >= 2);
  const uniqueTokens = Array.from(new Set(referenceTokens));
  const hitCount = uniqueTokens.filter((token) => normalizedUser.includes(token)).length;
  const ratio = uniqueTokens.length > 0 ? hitCount / uniqueTokens.length : 0;

  if (ratio >= 0.55) {
    return { score: 100, feedback: "回答覆盖了主要要点，掌握不错。" };
  }
  if (ratio >= 0.3) {
    return { score: 65, feedback: "答中了部分要点，建议结合解析再补全思路。" };
  }
  return { score: 35, feedback: "与参考要点重合较少，建议回看知识点讲解后重新作答。" };
}

function normalizeJudgeAnswer(value: string) {
  const normalized = value.trim().toLowerCase();
  if (["正确", "对", "true", "t", "yes", "√", "是"].includes(normalized)) {
    return "正确";
  }
  if (["错误", "错", "false", "f", "no", "×", "否"].includes(normalized)) {
    return "错误";
  }
  return value.trim();
}

export function evaluateQuestionAnswer(
  question: PracticeQuestion,
  payload: { textAnswer?: string; selectedOption?: number | null; judgeAnswer?: string | null }
): { score: number; feedback: string; isCorrect: boolean; userAnswer: string } {
  if (question.type === "choice") {
    if (payload.selectedOption == null) {
      return { score: 0, feedback: "请先选择一个选项。", isCorrect: false, userAnswer: "" };
    }
    const userAnswer = question.options[payload.selectedOption] ?? "";
    if (question.correctOptionIndex != null) {
      const isCorrect = payload.selectedOption === question.correctOptionIndex;
      return {
        score: isCorrect ? 100 : 0,
        feedback: isCorrect
          ? "回答正确。"
          : `回答不正确，正确选项是 ${String.fromCharCode(65 + question.correctOptionIndex)}。`,
        isCorrect,
        userAnswer,
      };
    }
    const scored = scoreTextAnswer(userAnswer, question.referenceAnswer);
    return { ...scored, isCorrect: scored.score >= 65, userAnswer };
  }

  if (question.type === "judge") {
    if (!payload.judgeAnswer) {
      return { score: 0, feedback: "请先选择“正确”或“错误”。", isCorrect: false, userAnswer: "" };
    }
    const userAnswer = normalizeJudgeAnswer(payload.judgeAnswer);
    const expected = normalizeJudgeAnswer(question.referenceAnswer || "正确");
    const isCorrect = userAnswer === expected;
    return {
      score: isCorrect ? 100 : 0,
      feedback: isCorrect ? "判断正确。" : `判断不正确，正确答案为「${expected}」。`,
      isCorrect,
      userAnswer,
    };
  }

  const textAnswer = (payload.textAnswer ?? "").trim();
  const scored = scoreTextAnswer(textAnswer, question.referenceAnswer);
  return {
    ...scored,
    isCorrect: scored.score >= 65,
    userAnswer: textAnswer,
  };
}

export function buildQuestionCountOptions(total: number): number[] {
  if (total <= 1) {
    return [1];
  }
  return [1, 2, 3, 5, total].filter((value, index, array) => value <= total && array.indexOf(value) === index);
}
