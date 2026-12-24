import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAC_XATTR,
  STORAGE_KEY,
  assertTag,
  contentHashUnchanged,
  controlledTags,
  getAllTags,
  getTagLibrary,
  parseMacUserTags,
  setTagLibrary,
  sidecarPath,
} from "./tagLibrary.ts";
import type { Library } from "./tagLibrary.ts";

describe("lock-free tag library", () => {
  it("isolates workspaces and keeps earlier workspaces in the stored JSON", () => {
    assert.equal(STORAGE_KEY, "evosimTagLibrary");
    assert.equal(MAC_XATTR, "未接入");

    const store: Record<string, string> = { unrelated: "keep" };
    const beta: Library = {
      workspaceId: "beta",
      groups: [{ title: "pack", tags: [{ name: "系统", color: "#00aa00" }] }],
    };
    const alpha: Library = {
      workspaceId: "alpha",
      groups: [
        {
          title: "core",
          tags: [
            { name: "需求", color: "#ff0000" },
            { name: "风险", color: "#000000" },
          ],
        },
        {
          title: "api",
          tags: [{ name: "接口", color: "#0000ff" }],
        },
      ],
    };

    setTagLibrary(store, beta);
    setTagLibrary(store, alpha);

    const raw = store[STORAGE_KEY] ?? "";
    assert.equal(store.unrelated, "keep");
    assert.match(raw, /"beta"/);
    assert.match(raw, /系统/);
    assert.match(raw, /"alpha"/);

    const gotAlpha = getTagLibrary(store, "alpha");
    const gotBeta = getTagLibrary(store, "beta");
    assert.deepEqual(gotAlpha, alpha);
    assert.deepEqual(gotBeta, beta);
    assert.deepEqual(getAllTags(gotAlpha), ["需求", "风险", "接口"]);
    assert.deepEqual(getAllTags(gotBeta), ["系统"]);
    assert.equal(getAllTags(gotAlpha).includes("系统"), false);
    assert.equal(getAllTags(gotBeta).includes("需求"), false);

    const other = getTagLibrary(store, "gamma");
    assert.deepEqual(other, { workspaceId: "gamma", groups: [] });
    assert.deepEqual(getAllTags(other), []);

    assert.deepEqual(getTagLibrary({}, "missing"), {
      workspaceId: "missing",
      groups: [],
    });
    assert.equal(STORAGE_KEY in {}, false);
    assert.deepEqual(getTagLibrary({ [STORAGE_KEY]: "{not-json" }, "alpha"), {
      workspaceId: "alpha",
      groups: [],
    });
    assert.deepEqual(getTagLibrary({ [STORAGE_KEY]: "[]" }, "alpha"), {
      workspaceId: "alpha",
      groups: [],
    });

    const untouched: Record<string, string> = {};
    getTagLibrary(untouched, "alpha");
    assert.equal(STORAGE_KEY in untouched, false);
  });

  it("rejects tags outside the controlled vocabulary", () => {
    assert.deepEqual(controlledTags(), ["需求", "系统", "接口", "风险"]);
    for (const name of controlledTags()) {
      assert.doesNotThrow(() => assertTag(name));
    }
    assert.throws(
      () => assertTag("幻觉"),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.equal(err.message, "标签不在受控词表");
        return true;
      },
    );
    assert.throws(() => assertTag(""), { message: "标签不在受控词表" });
  });

  it("places the sidecar beside the source without replacing it", () => {
    const source = "gdd/pay.md";
    const sidecar = sidecarPath(source);
    assert.equal(sidecar, "gdd/.ts/pay.md.json");
    assert.notEqual(sidecar, source);
    assert.equal(sidecarPath("notes/spec.txt"), "notes/.ts/spec.txt.json");
    assert.equal(sidecarPath("pay.md"), ".ts/pay.md.json");
    for (const path of [source, "pay.md", "a/b/c.md", "gdd/.ts/pay.md.json"]) {
      assert.notEqual(sidecarPath(path), path);
    }
  });

  it("reports the original hash input unchanged when tagging uses another path", () => {
    const bytes = "original-gdd-bytes";
    const source = "gdd/pay.md";
    assert.notEqual(sidecarPath(source), source);
    assert.equal(contentHashUnchanged(bytes, bytes), true);
    assert.equal(contentHashUnchanged(bytes, `${bytes}\n`), false);
  });

  it("parses mac tags and drops unknown names", () => {
    assert.deepEqual(
      parseMacUserTags("<string>需求</string><string>系统</string>"),
      ["需求", "系统"],
    );
    assert.deepEqual(parseMacUserTags("需求,系统"), ["需求", "系统"]);
    assert.deepEqual(
      parseMacUserTags(
        "<string>需求</string><string>幻觉</string><string>接口</string>",
      ),
      ["需求", "接口"],
    );
    assert.deepEqual(parseMacUserTags("需求,未知,风险"), ["需求", "风险"]);
    assert.deepEqual(
      parseMacUserTags("<plist><array>\n<string>系统</string>\n<string>nope</string>\n</array></plist>"),
      ["系统"],
    );
    assert.deepEqual(parseMacUserTags(""), []);
    assert.deepEqual(parseMacUserTags("   "), []);
    assert.deepEqual(parseMacUserTags("不存在"), []);
    assert.deepEqual(parseMacUserTags("<string>不存在</string>"), []);
  });
});
