export type LockResult = { ok: true } | { ok: false; error: "子树已锁定" };

export type GenerateResult =
  | { ok: true }
  | { ok: false; error: "合并队列未清空"; files: string[] };

export type Session = {
  lock(agent: string, nodes: string[]): LockResult;
  worktree(agent: string): string;
  touch(agent: string, file: string): void;
  overlap(): string[];
  canGenerate(): GenerateResult;
  clear(file: string): void;
  release(agent: string): void;
};

export function createSession(): Session {
  const locks = new Map<string, string>();
  const worktrees = new Map<string, string>();
  const touched = new Map<string, Set<string>>();

  function overlap(): string[] {
    const files: string[] = [];
    for (const [file, agents] of touched) {
      if (agents.size > 1) files.push(file);
    }
    files.sort();
    return files;
  }

  return {
    lock(agent: string, nodes: string[]): LockResult {
      for (const node of nodes) {
        const holder = locks.get(node);
        if (holder !== undefined && holder !== agent) {
          return { ok: false, error: "子树已锁定" };
        }
      }
      for (const node of nodes) locks.set(node, agent);
      return { ok: true };
    },

    worktree(agent: string): string {
      const recorded = worktrees.get(agent);
      if (recorded !== undefined) return recorded;
      const path = `worktree/${agent}`;
      worktrees.set(agent, path);
      return path;
    },

    touch(agent: string, file: string): void {
      let agents = touched.get(file);
      if (agents === undefined) {
        agents = new Set<string>();
        touched.set(file, agents);
      }
      agents.add(agent);
    },

    overlap,

    canGenerate(): GenerateResult {
      const files = overlap();
      if (files.length > 0) return { ok: false, error: "合并队列未清空", files };
      return { ok: true };
    },

    clear(file: string): void {
      touched.delete(file);
    },

    release(agent: string): void {
      for (const [node, holder] of locks) {
        if (holder === agent) locks.delete(node);
      }
    },
  };
}
