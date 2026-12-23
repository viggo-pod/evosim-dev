import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEED_OBJECTS, SEED_TAGS } from "../seed.ts";
import type { OntologyObject, TagLibrary } from "../types.ts";
import {
  acceptTags,
  associateRag,
  exportOwl,
  identityFromBytes,
  identityFromText,
  importOwl,
  markStale,
  rebindPath,
  recompute,
  runAcceptance,
  searchObjects,
  validateObject,
} from "./index.ts";

function makeObject(
  partial: Pick<OntologyObject, "objectId" | "objectType" | "title"> & Partial<OntologyObject>,
): OntologyObject {
  return {
    objectId: partial.objectId,
    objectType: partial.objectType,
    title: partial.title,
    properties: partial.properties ?? { status: "draft", summary: "" },
    relations: partial.relations ?? [],
    sources: partial.sources ?? [],
    governance: partial.governance ?? { schemaVersion: "5.0.0", status: "committed" },
    x: partial.x ?? 0,
    y: partial.y ?? 0,
  };
}

describe("content identity", () => {
  it("rejects an empty file instead of hashing it", () => {
    const fromText = identityFromText("empty.md", "");
    const fromBytes = identityFromBytes("empty.bin", new Uint8Array());
    assert.deepEqual(fromText, { ok: false, error: "EmptyFile" });
    assert.deepEqual(fromBytes, { ok: false, error: "EmptyFile" });
  });

  it("uses the full hash for both layers at or under 100KiB", () => {
    const bytes = new Uint8Array(100 * 1024);
    bytes[0] = 4;
    bytes[bytes.length - 1] = 9;
    const identity = identityFromBytes("notes.md", bytes);
    assert.equal(identity.ok, true);
    if (!identity.ok) return;
    assert.equal(identity.identity.kind, "Markdown");
    assert.equal(identity.identity.size, bytes.byteLength);
    assert.equal(identity.identity.sampledHash, identity.identity.integrityHash);
  });

  it("samples only the first 58KiB past 100KiB", () => {
    const bytes = new Uint8Array(100 * 1024 + 10);
    bytes[0] = 1;
    bytes[58 * 1024] = 2;
    const identity = identityFromBytes("blob.bin", bytes);
    assert.equal(identity.ok, true);
    if (!identity.ok) return;
    assert.notEqual(identity.identity.sampledHash, identity.identity.integrityHash);
    assert.equal(identity.identity.kind, "Document");
  });

  it("classifies a .ts sidecar json separately from code", () => {
    const identity = identityFromText("gdd/combat.md.ts/tags.json", "{\"tags\":[]}");
    assert.equal(identity.ok, true);
    if (!identity.ok) return;
    assert.equal(identity.identity.kind, "Sidecar");
  });
});

describe("ontology validation", () => {
  it("rejects a decision with two tracesTo relations", () => {
    const requirementA = makeObject({ objectId: "req-a", objectType: "Requirement", title: "需求甲" });
    const requirementB = makeObject({ objectId: "req-b", objectType: "Requirement", title: "需求乙" });
    const decision = makeObject({
      objectId: "dec",
      objectType: "Decision",
      title: "采用锁步",
      relations: [
        { id: "t1", kind: "tracesTo", targetId: "req-a" },
        { id: "t2", kind: "tracesTo", targetId: "req-b" },
      ],
    });
    const diagnostics = validateObject(decision, [decision, requirementA, requirementB]);
    assert.ok(diagnostics.some((item) => item.field === "relations"));
    assert.ok(diagnostics.every((item) => item.field.startsWith("relations")));
    assert.equal(decision.relations.length, 2);
  });

  it("rejects an empty title without mutating the object", () => {
    const system = makeObject({
      objectId: "sys",
      objectType: "System",
      title: "  ",
      relations: [{ id: "c1", kind: "contains", targetId: "mod" }],
    });
    const module = makeObject({ objectId: "mod", objectType: "Module", title: "模块" });
    const snapshot = JSON.stringify(system);
    const diagnostics = validateObject(system, [system, module]);
    assert.equal(JSON.stringify(system), snapshot);
    assert.ok(diagnostics.some((item) => item.field === "title"));
  });
});

describe("search and rag", () => {
  const objects = [
    makeObject({
      objectId: "sys-combat",
      objectType: "System",
      title: "战斗系统",
      properties: { status: "in_progress", summary: "实时对战" },
      relations: [{ id: "c1", kind: "contains", targetId: "mod-pay" }],
    }),
    makeObject({
      objectId: "mod-pay",
      objectType: "Module",
      title: "结算模块",
      properties: { status: "draft", summary: "对局奖励" },
    }),
  ];
  const tags = { "sys-combat": ["战斗", "核心"], "mod-pay": ["结算"] };

  it("matches 战头 to 战斗系统 via synonym", () => {
    const hits = searchObjects(objects, tags, "战头");
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.objectId, "sys-combat");
    assert.match(hits[0]?.reason ?? "", /战斗/);
  });

  it("matches 支付 to the settlement module and keeps type filters", () => {
    const hits = searchObjects(objects, tags, "type:Module 支付");
    assert.deepEqual(
      hits.map((hit) => hit.objectId),
      ["mod-pay"],
    );
  });

  it("returns none for an unrelated recipe", () => {
    const result = associateRag(objects, tags, "番茄炒蛋食谱");
    assert.deepEqual(result, { objectIds: [], status: "none" });
  });

  it("links 支付 to 结算模块 and not to an unrelated object", () => {
    const result = associateRag(objects, tags, "支付");
    assert.equal(result.status, "linked");
    assert.deepEqual(result.objectIds, ["mod-pay"]);
  });
});

describe("tags, owl, and acceptance", () => {
  it("rejects unknown tags and keeps read-only vocabulary", () => {
    const library: TagLibrary = {
      workSpaceId: "ws-evosim",
      groups: [
        { id: "pack", name: "行业包", readOnly: true, tags: ["战斗"] },
        { id: "ws", name: "工作区", readOnly: false, tags: ["核心"] },
      ],
    };
    const result = acceptTags(library, "ws-evosim", [" 核心 ", "核心", "量子战斗", "战斗"]);
    assert.deepEqual(result.accepted, ["核心", "战斗"]);
    assert.deepEqual(result.rejected, ["量子战斗"]);
    assert.deepEqual(acceptTags(library, "other", ["战斗"]), {
      accepted: [],
      rejected: ["战斗"],
    });
  });

  it("rejects an OWL type cycle", () => {
    const result = importOwl(`<rdf:RDF evosim:cycle="A>B>A"/>`);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error, "存在类型环");
    assert.deepEqual(result.cycle, ["A", "B", "A"]);
  });

  it("roundtrips object ids through OWL", () => {
    const objects = [
      makeObject({ objectId: "sys-combat", objectType: "System", title: "战斗系统" }),
      makeObject({ objectId: "mod-pay", objectType: "Module", title: "结算 & 模块" }),
    ];
    const xml = exportOwl(objects);
    assert.match(xml, /rdf:about="evosim:sys-combat"/);
    assert.match(xml, /rdf:about="evosim:mod-pay"/);
    assert.ok(xml.includes(`结算 ${String.fromCharCode(38)}amp; 模块`));
    const imported = importOwl(xml);
    assert.deepEqual(imported, { ok: true, ids: ["sys-combat", "mod-pay"] });
    assert.equal(importOwl("<rdf:RDF/>").ok, false);
  });

  it("keeps the integrity hash across rebind and flags stale content", () => {
    const identity = identityFromText("gdd/combat.md", "hello");
    assert.equal(identity.ok, true);
    if (!identity.ok) return;
    const doc = makeObject({
      objectId: "doc",
      objectType: "Document",
      title: "GDD",
      sources: [
        {
          path: identity.identity.path,
          kind: identity.identity.kind,
          sampledHash: identity.identity.sampledHash,
          integrityHash: identity.identity.integrityHash,
          sourceRevision: identity.identity.integrityHash,
        },
      ],
    });
    const rebound = rebindPath([doc], "gdd/combat.md", "gdd/combat-v2.md");
    assert.equal(rebound[0]?.sources[0]?.path, "gdd/combat-v2.md");
    assert.equal(rebound[0]?.sources[0]?.integrityHash, identity.identity.integrityHash);
    assert.notEqual(rebound[0]?.sources[0]?.stale, true);
    const changed = identityFromText("gdd/combat-v2.md", "hello!");
    assert.equal(changed.ok, true);
    if (!changed.ok) return;
    const stale = markStale(rebound, "gdd/combat-v2.md", changed.identity.integrityHash);
    assert.equal(stale[0]?.sources[0]?.stale, true);
  });

  it("recomputes system completion from child status", () => {
    const done = makeObject({
      objectId: "mod-a",
      objectType: "Module",
      title: "已完成",
      properties: { status: "done", summary: "", completion: 9 },
    });
    const pending = makeObject({
      objectId: "mod-b",
      objectType: "Module",
      title: "未完成",
      properties: { status: "draft", summary: "" },
    });
    const parent = makeObject({
      objectId: "sys",
      objectType: "System",
      title: "父系统",
      relations: [
        { id: "c1", kind: "contains", targetId: "mod-a" },
        { id: "c2", kind: "contains", targetId: "mod-b" },
      ],
    });
    const next = recompute([parent, done, pending]);
    assert.equal(next[0]?.properties.completion, 50);
    assert.equal(next[1]?.properties.completion, undefined);
    assert.equal(parent.properties.completion, undefined);
  });

  it("validates the seed graph and finds 支付", () => {
    const objects = recompute(SEED_OBJECTS);
    const diagnostics = objects.flatMap((object) => validateObject(object, objects));
    assert.deepEqual(diagnostics, []);
    assert.equal(objects.find((object) => object.objectId === "sys-combat")?.properties.completion, 50);
    const hits = searchObjects(objects, SEED_TAGS, "支付");
    assert.ok(hits.some((hit) => hit.title === "结算模块"));
    const combat = searchObjects(objects, SEED_TAGS, "战头");
    assert.ok(combat.some((hit) => hit.title === "战斗系统"));
  });

  it("runs every acceptance row for real", () => {
    const rows = runAcceptance();
    assert.deepEqual(
      rows.map((row) => row.id),
      [
        "empty-file",
        "sampled-vs-full",
        "sidecar-hash",
        "reject-empty-title",
        "reject-cardinality",
        "rebind",
        "stale",
        "reject-tag",
        "synonym-search",
        "rag-none",
        "rag-hit",
        "owl-cycle",
        "completion",
      ],
    );
    const failed = rows.filter((row) => !row.pass).map((row) => `${row.id}: ${row.detail}`);
    assert.deepEqual(failed, []);
  });
});
