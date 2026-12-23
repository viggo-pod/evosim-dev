import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { preflightUndo } from "./undoPreflight.ts";

describe("undo preflight", () => {
  it("allows rollback when the hash still matches and the path is free", () => {
    assert.deepEqual(preflightUndo({ expectedHash: "abc", actualHash: "abc", pathOccupied: false }), { ok: true });
  });

  it("flags external drift as CHANGED and does not roll back", () => {
    assert.deepEqual(preflightUndo({ expectedHash: "abc", actualHash: "zzz", pathOccupied: false }), {
      ok: false,
      flag: "CHANGED",
    });
    assert.deepEqual(preflightUndo({ expectedHash: "abc", actualHash: null, pathOccupied: false }), {
      ok: false,
      flag: "CHANGED",
    });
  });

  it("flags an occupied restore path before checking the hash", () => {
    assert.deepEqual(preflightUndo({ expectedHash: "abc", actualHash: "abc", pathOccupied: true }), {
      ok: false,
      flag: "OCCUPIED",
    });
  });
});
