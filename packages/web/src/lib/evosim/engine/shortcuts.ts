export type Scope = "canvas" | "input" | "terminal" | "palette" | "ime";

export type Command = "delete-node" | "undo" | "palette" | "escape" | "type";

export type ShortcutHit = {
  command: Command | null;
  scope: Scope;
};

/**
 * Focus stack for canvas shortcuts.
 * Root is always `canvas` and is never popped. `ime` is not a stack frame:
 * composition is reported only for the current key.
 */
export class ShortcutStack {
  #scopes: Scope[] = ["canvas"];

  focus(scope: Scope): void {
    this.#scopes.push(scope);
  }

  blur(): void {
    if (this.#scopes.length > 1) this.#scopes.pop();
  }

  openPalette(): void {
    this.#scopes.push("palette");
  }

  closePalette(): void {
    const top = this.#scopes.length - 1;
    if (top > 0 && this.#scopes[top] === "palette") this.#scopes.pop();
  }

  stack(): Scope[] {
    return this.#scopes.slice();
  }

  handle(key: string, composing: boolean): ShortcutHit {
    if (composing) return { command: null, scope: "ime" };
    const scope = this.#scopes[this.#scopes.length - 1] ?? "canvas";
    return { command: commandFor(scope, key), scope };
  }
}

function commandFor(scope: Scope, key: string): Command | null {
  if (scope === "canvas") {
    if (key === "Delete") return "delete-node";
    if (key === "Ctrl+Z") return "undo";
    if (key === "Ctrl+K" || key === "Meta+K") return "palette";
    return null;
  }
  if (scope === "palette") {
    if (key === "Escape") return "escape";
    return "type";
  }
  return null;
}
