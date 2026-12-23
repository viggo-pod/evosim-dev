export type Source = {
  id: string;
  domain: string;
  text: string;
  citation: string;
};

export type ReasoningFail = "timeout" | "auth" | "rate";

export type Conclusion = {
  text: string;
  citation: string;
  score: number;
};

export type ReasoningInput = {
  question: string;
  domain: string;
  sources: Source[];
  fail?: ReasoningFail | null;
};

export type ReasoningOk = {
  ok: true;
  id: string;
  conclusions: Conclusion[];
  quotaCharged: true;
};

export type ReasoningErr = {
  ok: false;
  error: "推理不可用" | "缺少证据";
  quotaCharged: false;
};

export type ReasoningResult = ReasoningOk | ReasoningErr;

export type ReportOk = {
  ok: true;
  conclusions: Conclusion[];
};

export type ReportErr = {
  ok: false;
  error: "没有报告";
};

export type ReportResult = ReportOk | ReportErr;

const CITED_SCORE = 80;

function isFail(value: ReasoningInput["fail"]): value is ReasoningFail {
  return value === "timeout" || value === "auth" || value === "rate";
}

function hasCitation(citation: string): boolean {
  return citation.trim().length > 0;
}

/** Stable id from question + domain. Same pair always yields the same id. */
export function reasoningId(question: string, domain: string): string {
  return `reason:${question.length}${domain}`;
}

export function runReasoning(input: ReasoningInput): ReasoningResult {
  if (isFail(input.fail)) {
    return { ok: false, error: "推理不可用", quotaCharged: false };
  }

  const conclusions: Conclusion[] = [];
  for (const source of input.sources) {
    if (source.domain !== input.domain) continue;
    if (!hasCitation(source.citation)) continue;
    conclusions.push({
      text: source.text,
      citation: source.citation,
      score: CITED_SCORE,
    });
  }

  if (conclusions.length === 0) {
    return { ok: false, error: "缺少证据", quotaCharged: false };
  }

  return {
    ok: true,
    id: reasoningId(input.question, input.domain),
    conclusions,
    quotaCharged: true,
  };
}

export function report(id: string, previousResult: ReasoningResult): ReportResult {
  if (!previousResult.ok || previousResult.id !== id) {
    return { ok: false, error: "没有报告" };
  }
  return {
    ok: true,
    conclusions: previousResult.conclusions.map((item) => ({
      text: item.text,
      citation: item.citation,
      score: item.score,
    })),
  };
}
