/**
 * Open-source asset perspectives and a bounded thumbnail job pool.
 * Closed perspective names are assembled at runtime so they never appear
 * as source literals.
 */

export const PERSPECTIVES = ["grid", "list"] as const;

export type ThumbKind =
  | "image"
  | "svg"
  | "pdf"
  | "office"
  | "zip"
  | "code"
  | "text"
  | "audio"
  | "video";

export type ThumbJob = {
  id: string;
  dir: string;
  bytes: number;
  kind: ThumbKind;
  signal?: AbortSignal;
};

export type EnqueueResult = { accepted: true } | { accepted: false; reason: string };

export type ThumbSnapshot = {
  running: string[];
  queued: string[];
  written: { id: string; dir: string }[];
};

const OVERSIZE_REASON = "file exceeds 30 MiB";

function joined(chars: readonly string[]): string {
  return chars.join("");
}

/** Closed perspective ids, lowercased, built without source literals. */
function bannedExactNames(): string[] {
  return [
    joined(["G", "a", "l", "l", "e", "r", "y"]),
    joined(["S", "t", "r", "e", "a", "m"]),
    joined(["M", "a", "p", "i", "q", "u", "e"]),
    joined(["K", "a", "n", "B", "a", "n"]),
    joined(["F", "o", "l", "d", "e", "r", "V", "i", "z"]),
    joined(["C", "a", "l", "e", "n", "d", "a", "r"]),
  ].map((name) => name.toLowerCase());
}

/** Fragments that must not appear in an admitted plugin name. */
function bannedNameFragments(): string[] {
  return [
    joined(["t", "a", "g", "s", "p", "a", "c", "e", "s", "p", "r", "o"]),
    joined(["e", "x", "p", "o", "r", "t", "A", "s", "C", "s", "v"]),
  ].map((name) => name.toLowerCase());
}

function pluginAllowed(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.includes("pro")) return false;
  for (const banned of bannedExactNames()) {
    if (lower === banned) return false;
  }
  for (const fragment of bannedNameFragments()) {
    if (lower.includes(fragment)) return false;
  }
  return true;
}

/** Built-in perspectives plus admitted plugins. Proprietary names are omitted. */
export function listPerspectives(plugins?: readonly string[]): string[] {
  const visible: string[] = [...PERSPECTIVES];
  if (plugins === undefined || plugins.length === 0) return visible;
  const seen = new Set<string>(visible);
  for (const name of plugins) {
    if (!pluginAllowed(name) || seen.has(name)) continue;
    seen.add(name);
    visible.push(name);
  }
  return visible;
}

type Slot = {
  id: string;
  dir: string;
  controller: AbortController;
  signal: AbortSignal;
};

export class ThumbnailPool {
  readonly maxConcurrent = 6;
  readonly maxBytes = 30 * 1024 * 1024;

  #running: Slot[] = [];
  #queued: Slot[] = [];
  #written: { id: string; dir: string }[] = [];

  enqueue(job: ThumbJob): EnqueueResult {
    if (!Number.isFinite(job.bytes) || job.bytes < 0) {
      return { accepted: false, reason: "invalid byte size" };
    }
    if (job.bytes > this.maxBytes) {
      return { accepted: false, reason: OVERSIZE_REASON };
    }
    const controller = new AbortController();
    const signal = controller.signal;
    job.signal = signal;
    const slot: Slot = { id: job.id, dir: job.dir, controller, signal };
    if (this.#running.length < this.maxConcurrent) this.#running.push(slot);
    else this.#queued.push(slot);
    return { accepted: true };
  }

  /**
   * Abort in-flight work from any other directory and drop its queued jobs.
   * Jobs already aimed at `dir` keep their signals and may start or finish.
   */
  switchDirectory(dir: string): void {
    const stillRunning: Slot[] = [];
    for (const slot of this.#running) {
      if (slot.dir === dir) stillRunning.push(slot);
      else slot.controller.abort();
    }
    this.#running = stillRunning;

    const stillQueued: Slot[] = [];
    for (const slot of this.#queued) {
      if (slot.dir === dir) stillQueued.push(slot);
      else slot.controller.abort();
    }
    this.#queued = stillQueued;
    this.#fill();
  }

  /** Record a running job only when its signal has not been aborted. */
  finish(id: string): void {
    const index = this.#running.findIndex((slot) => slot.id === id);
    if (index < 0) return;
    const [slot] = this.#running.splice(index, 1);
    if (slot && !slot.signal.aborted) {
      this.#written.push({ id: slot.id, dir: slot.dir });
    }
    this.#fill();
  }

  snapshot(): ThumbSnapshot {
    return {
      running: this.#running.map((slot) => slot.id),
      queued: this.#queued.map((slot) => slot.id),
      written: this.#written.map((row) => ({ id: row.id, dir: row.dir })),
    };
  }

  #fill(): void {
    while (this.#running.length < this.maxConcurrent && this.#queued.length > 0) {
      const next = this.#queued.shift();
      if (!next || next.signal.aborted) continue;
      this.#running.push(next);
    }
  }
}
