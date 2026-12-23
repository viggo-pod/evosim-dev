export type Scene = "code" | "review" | "plan";

export type CliAdvice = {
  cli: string;
  tag: string;
};

export type RunCliInput = {
  scene: Scene;
  choice?: string;
  failures: number;
};

export type RunCliResult =
  | { ok: true; mode: "multi"; cli: string; attempts: number }
  | { ok: false; mode: "single"; error: "已降级为单代理"; attempts: number };

const ADVICE: Record<Scene, CliAdvice> = {
  code: { cli: "claude-code-cli", tag: "code" },
  review: { cli: "review-cli", tag: "review" },
  plan: { cli: "planner-cli", tag: "plan" },
};

/** Advisory scene routing. Callers may ignore this and pass their own choice. */
export function recommend(scene: Scene): CliAdvice {
  const advice = ADVICE[scene];
  return { cli: advice.cli, tag: advice.tag };
}

function chosenCli(scene: Scene, choice: string | undefined): string {
  if (choice !== undefined && choice.length > 0) return choice;
  return recommend(scene).cli;
}

/**
 * Multi-CLI attempt gate. `failures` is how many times the chosen CLI already failed.
 * Two or more failures degrade to single-agent and must not be reported as success.
 * A negative count is treated as zero.
 */
export function runCli(input: RunCliInput): RunCliResult {
  const attempts = input.failures < 0 ? 0 : input.failures;
  if (attempts >= 2) {
    return { ok: false, mode: "single", error: "已降级为单代理", attempts };
  }
  return { ok: true, mode: "multi", cli: chosenCli(input.scene, input.choice), attempts };
}
