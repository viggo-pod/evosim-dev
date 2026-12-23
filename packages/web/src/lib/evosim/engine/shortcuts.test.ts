import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ShortcutStack } from "./shortcuts.ts";

describe("shortcut scope stack", () => {
  it("routes canvas Delete, yields it to an input, then restores it on blur", () => {
    const shortcuts = new ShortcutStack();
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.deepEqual(shortcuts.handle("Delete", false), { command: "delete-node", scope: "canvas" });
    assert.deepEqual(shortcuts.handle("Ctrl+Z", false), { command: "undo", scope: "canvas" });
    assert.deepEqual(shortcuts.handle("Ctrl+K", false), { command: "palette", scope: "canvas" });
    assert.deepEqual(shortcuts.handle("Meta+K", false), { command: "palette", scope: "canvas" });
    assert.deepEqual(shortcuts.stack(), ["canvas"]);

    shortcuts.focus("input");
    assert.deepEqual(shortcuts.stack(), ["canvas", "input"]);
    assert.deepEqual(shortcuts.handle("Delete", false), { command: null, scope: "input" });
    assert.deepEqual(shortcuts.handle("Ctrl+Z", false), { command: null, scope: "input" });
    assert.deepEqual(shortcuts.handle("Ctrl+K", false), { command: null, scope: "input" });
    assert.deepEqual(shortcuts.handle("Escape", false), { command: null, scope: "input" });

    shortcuts.blur();
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.deepEqual(shortcuts.handle("Delete", false), { command: "delete-node", scope: "canvas" });
    shortcuts.blur();
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.equal(shortcuts.handle("Delete", false).command, "delete-node");
  });

  it("does not undo from a focused terminal", () => {
    const shortcuts = new ShortcutStack();
    shortcuts.focus("terminal");
    assert.deepEqual(shortcuts.handle("Ctrl+Z", false), { command: null, scope: "terminal" });
    assert.deepEqual(shortcuts.handle("Delete", false), { command: null, scope: "terminal" });
    assert.equal(shortcuts.handle("Ctrl+K", false).command, null);
  });

  it("treats composition as ime without pushing a scope", () => {
    const shortcuts = new ShortcutStack();
    assert.deepEqual(shortcuts.handle("Delete", true), { command: null, scope: "ime" });
    assert.deepEqual(shortcuts.handle("Ctrl+Z", true), { command: null, scope: "ime" });
    assert.deepEqual(shortcuts.handle("Ctrl+K", true), { command: null, scope: "ime" });
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.equal(shortcuts.handle("Delete", false).command, "delete-node");
  });

  it("captures Delete while the palette is open and restores the scope under it", () => {
    const shortcuts = new ShortcutStack();
    shortcuts.openPalette();
    assert.deepEqual(shortcuts.stack(), ["canvas", "palette"]);
    const hit = shortcuts.handle("Delete", false);
    assert.notEqual(hit.command, "delete-node");
    assert.deepEqual(hit, { command: "type", scope: "palette" });
    assert.deepEqual(shortcuts.handle("Escape", false), { command: "escape", scope: "palette" });
    assert.equal(shortcuts.handle("Ctrl+Z", false).command, "type");
    shortcuts.closePalette();
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.deepEqual(shortcuts.handle("Delete", false), { command: "delete-node", scope: "canvas" });

    shortcuts.focus("input");
    shortcuts.openPalette();
    assert.deepEqual(shortcuts.stack(), ["canvas", "input", "palette"]);
    assert.notEqual(shortcuts.handle("Delete", false).command, "delete-node");
    shortcuts.closePalette();
    assert.deepEqual(shortcuts.stack(), ["canvas", "input"]);
    assert.equal(shortcuts.handle("Delete", false).command, null);
  });

  it("does not pop the root when the palette is not open", () => {
    const shortcuts = new ShortcutStack();
    shortcuts.closePalette();
    shortcuts.closePalette();
    assert.deepEqual(shortcuts.stack(), ["canvas"]);
    assert.equal(shortcuts.handle("Delete", false).command, "delete-node");

    shortcuts.focus("terminal");
    shortcuts.closePalette();
    assert.deepEqual(shortcuts.stack(), ["canvas", "terminal"]);
  });
});
