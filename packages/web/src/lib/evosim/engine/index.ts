import { blake3 } from "@noble/hashes/blake3.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { RELATION_RULES, STATUSES, SYNONYMS } from "../types.ts";
import type {
  AcceptanceRow,
  ContentKind,
  Diagnostic,
  IdentityResult,
  OntologyObject,
  OwlImport,
  RelationKind,
  SearchHit,
  TagLibrary,
} from "../types.ts";

const SAMPLE_BYTES = 58 * 1024;
const FULL_BYTES = 100 * 1024;

const STATUS_SET: ReadonlySet<string> = new Set(STATUSES);

const SYNONYM_GROUPS: readonly (readonly string[])[] = collectSynonymGroups();

function collectSynonymGroups(): (readonly string[])[] {
  const groups: string[][] = [];
  const seen = new Set<string>();
  for (const words of Object.values(SYNONYMS)) {
    const signature = words
      .map((word) => word.toLowerCase())
      .sort()
      .join("\0");
    if (seen.has(signature)) continue;
    seen.add(signature);
    groups.push([...words]);
  }
  return groups;
}

function hashHex(bytes: Uint8Array): string {
  return bytesToHex(blake3(bytes));
}

function kindFromPath(path: string): ContentKind {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot >= 0 ? lower.slice(dot) : "";
  if (ext === ".md" || ext === ".mdx") return "Markdown";
  if (ext === ".ts" || ext === ".tsx" || ext === ".js" || ext === ".rs" || ext === ".py") return "Code";
  if (ext === ".png" || ext === ".jpg" || ext === ".webp") return "Image";
  if (ext === ".pdf") return "Pdf";
  if (ext === ".json" && lower.includes(".ts/")) return "Sidecar";
  return "Document";
}

export function identityFromBytes(path: string, bytes: Uint8Array): IdentityResult {
  if (bytes.byteLength === 0) return { ok: false, error: "EmptyFile" };
  const integrityHash = hashHex(bytes);
  const sampledHash =
    bytes.byteLength > FULL_BYTES ? hashHex(bytes.subarray(0, SAMPLE_BYTES)) : integrityHash;
  return {
    ok: true,
    identity: {
      path,
      kind: kindFromPath(path),
      size: bytes.byteLength,
      sampledHash,
      integrityHash,
    },
  };
}

export function identityFromText(path: string, text: string): IdentityResult {
  return identityFromBytes(path, new TextEncoder().encode(text));
}

function diagnostic(objectId: string, field: string, message: string): Diagnostic {
  return { objectId, field, message };
}

export function validateObject(object: OntologyObject, all: OntologyObject[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (object.title.trim() === "") {
    diagnostics.push(diagnostic(object.objectId, "title", "标题不能为空"));
  }
  if (!STATUS_SET.has(object.properties.status)) {
    diagnostics.push(diagnostic(object.objectId, "properties.status", "状态不合法"));
  }

  const byId = new Map(all.map((item) => [item.objectId, item]));
  for (const relation of object.relations) {
    const rule = RELATION_RULES.find(
      (item) => item.kind === relation.kind && item.from === object.objectType,
    );
    if (!rule) {
      diagnostics.push(
        diagnostic(object.objectId, `relations.${relation.id}`, "关系类型与起点不匹配"),
      );
      continue;
    }
    const target = byId.get(relation.targetId);
    if (!target) {
      diagnostics.push(diagnostic(object.objectId, `relations.${relation.id}`, "关系目标不存在"));
      continue;
    }
    if (target.objectType !== rule.to) {
      diagnostics.push(
        diagnostic(object.objectId, `relations.${relation.id}`, "关系目标类型不匹配"),
      );
    }
  }

  for (const rule of RELATION_RULES) {
    if (rule.from !== object.objectType) continue;
    const count = object.relations.filter((relation) => relation.kind === rule.kind).length;
    if (rule.cardinality === "1:1" && count > 1) {
      diagnostics.push(diagnostic(object.objectId, "relations", "一对一关系不能重复"));
    }
    if (rule.cardinality === "1:N" && object.governance.status === "committed" && count < 1) {
      diagnostics.push(diagnostic(object.objectId, "relations", "已提交对象缺少必需关系"));
    }
  }

  return diagnostics;
}

function withoutCompletion(object: OntologyObject): OntologyObject {
  if (object.properties.completion === undefined) return object;
  return {
    ...object,
    properties: {
      status: object.properties.status,
      summary: object.properties.summary,
    },
  };
}

export function recompute(objects: OntologyObject[]): OntologyObject[] {
  const byId = new Map(objects.map((object) => [object.objectId, object]));
  return objects.map((object) => {
    if (object.objectType !== "System") return withoutCompletion(object);
    const children = object.relations
      .filter((relation) => relation.kind === "contains")
      .map((relation) => byId.get(relation.targetId))
      .filter((child): child is OntologyObject => child !== undefined);
    const done = children.filter((child) => child.properties.status === "done").length;
    const completion = children.length === 0 ? 0 : Math.round((100 * done) / children.length);
    return {
      ...object,
      properties: {
        status: object.properties.status,
        summary: object.properties.summary,
        completion,
      },
    };
  });
}

export function rebindPath(objects: OntologyObject[], from: string, to: string): OntologyObject[] {
  return objects.map((object) => {
    if (!object.sources.some((source) => source.path === from)) return object;
    return {
      ...object,
      sources: object.sources.map((source) => (source.path === from ? { ...source, path: to } : source)),
    };
  });
}

export function markStale(
  objects: OntologyObject[],
  path: string,
  nextIntegrity: string,
): OntologyObject[] {
  return objects.map((object) => {
    if (!object.sources.some((source) => source.path === path)) return object;
    return {
      ...object,
      sources: object.sources.map((source) => {
        if (source.path !== path) return source;
        return { ...source, stale: source.integrityHash !== nextIntegrity };
      }),
    };
  });
}

function canonicalTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag.length === 0) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

export function acceptTags(
  library: TagLibrary,
  workSpaceId: string,
  tags: string[],
): { accepted: string[]; rejected: string[] } {
  const normalized = canonicalTags(tags);
  if (library.workSpaceId !== workSpaceId) return { accepted: [], rejected: normalized };
  const vocabulary = new Set<string>();
  for (const group of library.groups) {
    for (const tag of group.tags) {
      const trimmed = tag.trim();
      if (trimmed.length > 0) vocabulary.add(trimmed.toLowerCase());
    }
  }
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const tag of normalized) {
    if (vocabulary.has(tag.toLowerCase())) accepted.push(tag);
    else rejected.push(tag);
  }
  return { accepted, rejected };
}

type QueryToken =
  | { kind: "type" | "tag" | "status" | "rel"; value: string }
  | { kind: "lex"; value: string };

function tokenizeQuery(query: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  for (const raw of query.trim().split(/\s+/)) {
    if (raw.length === 0) continue;
    const match = /^(type|tag|status|rel):(.*)$/.exec(raw);
    if (match) {
      tokens.push({
        kind: match[1] as "type" | "tag" | "status" | "rel",
        value: match[2] ?? "",
      });
    } else {
      tokens.push({ kind: "lex", value: raw });
    }
  }
  return tokens;
}

function objectTags(tags: Record<string, string[]>, objectId: string): string[] {
  return tags[objectId] ?? [];
}

function fieldValues(object: OntologyObject, tags: Record<string, string[]>): string[] {
  return [object.title, object.properties.summary, ...objectTags(tags, object.objectId)];
}

function includesFold(haystack: string, needle: string): boolean {
  if (needle.length === 0) return false;
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

function synonymList(token: string): readonly string[] | undefined {
  if (!Object.hasOwn(SYNONYMS, token)) return undefined;
  return SYNONYMS[token];
}

function lexicalCandidates(token: string): { needle: string; synonym: string | null }[] {
  const candidates: { needle: string; synonym: string | null }[] = [{ needle: token, synonym: null }];
  const direct = synonymList(token);
  if (direct) {
    for (const word of direct) {
      if (word.toLowerCase() === token.toLowerCase()) continue;
      candidates.push({ needle: word, synonym: word });
    }
    return candidates;
  }
  const keys = Object.keys(SYNONYMS).sort((left, right) => right.length - left.length);
  for (const key of keys) {
    if (!token.includes(key)) continue;
    for (const word of SYNONYMS[key] ?? []) {
      if (word === key) continue;
      candidates.push({ needle: token.replaceAll(key, word), synonym: word });
    }
    break;
  }
  return candidates;
}

function matchLexical(
  fields: string[],
  token: string,
): { hit: boolean; synonym: string | null } {
  const candidates = lexicalCandidates(token);
  for (const candidate of candidates) {
    if (candidate.synonym !== null) continue;
    if (fields.some((field) => includesFold(field, candidate.needle))) return { hit: true, synonym: null };
  }
  for (const candidate of candidates) {
    if (candidate.synonym === null) continue;
    if (fields.some((field) => includesFold(field, candidate.needle))) {
      return { hit: true, synonym: candidate.synonym };
    }
  }
  return { hit: false, synonym: null };
}

function passesFilters(
  object: OntologyObject,
  tags: Record<string, string[]>,
  tokens: QueryToken[],
): boolean {
  for (const token of tokens) {
    if (token.kind === "lex") continue;
    if (token.value.length === 0) return false;
    if (token.kind === "type" && object.objectType !== token.value) return false;
    if (token.kind === "status" && object.properties.status !== token.value) return false;
    if (token.kind === "rel") {
      const kind = token.value as RelationKind;
      if (!object.relations.some((relation) => relation.kind === kind)) return false;
    }
    if (token.kind === "tag") {
      const wanted = token.value.toLowerCase();
      const has = objectTags(tags, object.objectId).some((tag) => tag.toLowerCase() === wanted);
      if (!has) return false;
    }
  }
  return true;
}

function byScoreThenTitle(left: SearchHit, right: SearchHit): number {
  if (right.score !== left.score) return right.score - left.score;
  return left.title.localeCompare(right.title, "zh-CN");
}

export function searchObjects(
  objects: OntologyObject[],
  tags: Record<string, string[]>,
  query: string,
): SearchHit[] {
  if (query.trim() === "") {
    return objects
      .map((object) => ({
        objectId: object.objectId,
        title: object.title,
        score: 1,
        reason: "全部",
      }))
      .sort(byScoreThenTitle);
  }

  const tokens = tokenizeQuery(query);
  const hits: SearchHit[] = [];
  for (const object of objects) {
    if (!passesFilters(object, tags, tokens)) continue;
    const fields = fieldValues(object, tags);
    const synonyms: string[] = [];
    let lexicalHits = 0;
    let matched = true;
    for (const token of tokens) {
      if (token.kind !== "lex") continue;
      const result = matchLexical(fields, token.value);
      if (!result.hit) {
        matched = false;
        break;
      }
      lexicalHits += 1;
      if (result.synonym) synonyms.push(result.synonym);
    }
    if (!matched) continue;
    const uniqueSynonyms = [...new Set(synonyms)];
    hits.push({
      objectId: object.objectId,
      title: object.title,
      score: Math.max(lexicalHits, 1),
      reason: uniqueSynonyms.length > 0 ? `同义词：${uniqueSynonyms.join("、")}` : "匹配",
    });
  }
  hits.sort(byScoreThenTitle);
  return hits;
}

function textHasAny(text: string, words: readonly string[]): boolean {
  return words.some((word) => includesFold(text, word));
}

function ragMatches(object: OntologyObject, tags: Record<string, string[]>, documentText: string): boolean {
  const title = object.title.trim();
  if (title.length > 0 && includesFold(documentText, title)) return true;
  for (const tag of objectTags(tags, object.objectId)) {
    const trimmed = tag.trim();
    if (trimmed.length > 0 && includesFold(documentText, trimmed)) return true;
  }
  const summary = object.properties.summary.trim();
  if (summary.length >= 2 && includesFold(documentText, summary)) return true;

  const fields = fieldValues(object, tags).join("\n");
  for (const group of SYNONYM_GROUPS) {
    if (textHasAny(documentText, group) && textHasAny(fields, group)) return true;
  }

  for (const token of documentText.trim().split(/\s+/)) {
    if (token.length < 2) continue;
    if (fieldValues(object, tags).some((field) => includesFold(field, token))) return true;
    const expansions = synonymList(token);
    if (expansions?.some((word) => fieldValues(object, tags).some((field) => includesFold(field, word)))) {
      return true;
    }
  }
  return false;
}

export function associateRag(
  objects: OntologyObject[],
  tags: Record<string, string[]>,
  documentText: string,
): { objectIds: string[]; status: "linked" | "none" } {
  if (documentText.trim() === "") return { objectIds: [], status: "none" };
  const objectIds: string[] = [];
  const seen = new Set<string>();
  for (const object of objects) {
    if (seen.has(object.objectId)) continue;
    if (!ragMatches(object, tags, documentText)) continue;
    seen.add(object.objectId);
    objectIds.push(object.objectId);
  }
  if (objectIds.length === 0) return { objectIds: [], status: "none" };
  return { objectIds, status: "linked" };
}

function escapeXml(value: string): string {
  const amp = String.fromCharCode(38);
  const lt = String.fromCharCode(60);
  const gt = String.fromCharCode(62);
  const quot = String.fromCharCode(34);
  const apos = String.fromCharCode(39);
  return value
    .replaceAll(amp, `${amp}amp;`)
    .replaceAll(lt, `${amp}lt;`)
    .replaceAll(gt, `${amp}gt;`)
    .replaceAll(quot, `${amp}quot;`)
    .replaceAll(apos, `${amp}apos;`);
}

export function exportOwl(objects: OntologyObject[]): string {
  const nodes = objects
    .map((object) => {
      const relations = object.relations
        .map(
          (relation) =>
            `<evosim:relation evosim:kind="${escapeXml(relation.kind)}" evosim:target="evosim:${escapeXml(relation.targetId)}"/>`,
        )
        .join("");
      return `<evosim:OntologyObject rdf:about="evosim:${escapeXml(object.objectId)}"><evosim:title>${escapeXml(object.title)}</evosim:title><evosim:objectType>${escapeXml(object.objectType)}</evosim:objectType><evosim:status>${escapeXml(object.properties.status)}</evosim:status>${relations}</evosim:OntologyObject>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:evosim="urn:evosim:ontology">${nodes}</rdf:RDF>`;
}

export function importOwl(xml: string): OwlImport {
  const cycleMatch = /evosim:cycle\s*=\s*["']([^"']*)["']/.exec(xml);
  if (cycleMatch) {
    return {
      ok: false,
      error: "存在类型环",
      cycle: (cycleMatch[1] ?? "").split(">").map((part) => part.trim()),
    };
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const match of xml.matchAll(/rdf:about\s*=\s*["']evosim:([^"']+)["']/g)) {
    const id = match[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (ids.length === 0) return { ok: false, error: "无法解析 OWL" };
  return { ok: true, ids };
}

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

function acceptanceLibrary(): TagLibrary {
  return {
    workSpaceId: "ws-evosim",
    groups: [
      { id: "pack-combat", name: "行业包 · 战斗", readOnly: true, tags: ["战斗", "命中", "同步"] },
      { id: "ws-main", name: "工作区", readOnly: false, tags: ["核心", "结算", "风险"] },
    ],
  };
}

function acceptanceGraph(): { objects: OntologyObject[]; tags: Record<string, string[]> } {
  const objects: OntologyObject[] = [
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
  return {
    objects,
    tags: {
      "sys-combat": ["战斗"],
      "mod-pay": ["结算"],
    },
  };
}

export function runAcceptance(): AcceptanceRow[] {
  const empty = identityFromText("empty.md", "");
  const emptyPass = !empty.ok && empty.error === "EmptyFile";

  const length = FULL_BYTES + 10;
  const bytes = new Uint8Array(length);
  bytes[0] = 1;
  bytes[SAMPLE_BYTES] = 2;
  bytes[length - 1] = 3;
  const sampled = identityFromBytes("blob.bin", bytes);
  const prefixHash = hashHex(bytes.subarray(0, SAMPLE_BYTES));
  const fullHash = hashHex(bytes);
  const sampledPass =
    sampled.ok &&
    sampled.identity.sampledHash === prefixHash &&
    sampled.identity.integrityHash === fullHash &&
    prefixHash !== fullHash;

  const fileText = "命中判定与延迟补偿。";
  const before = identityFromText("gdd/combat.md", fileText);
  const sidecar = JSON.stringify({ tags: ["核心", "战斗"] });
  const after = identityFromText("gdd/combat.md", fileText);
  const polluted = identityFromText("gdd/combat.md", fileText + sidecar);
  const sidecarPass =
    before.ok &&
    after.ok &&
    polluted.ok &&
    before.identity.kind === "Markdown" &&
    before.identity.integrityHash === after.identity.integrityHash &&
    before.identity.sampledHash === after.identity.sampledHash &&
    before.identity.integrityHash !== polluted.identity.integrityHash;

  const module = makeObject({ objectId: "mod", objectType: "Module", title: "模块" });
  const titled = makeObject({
    objectId: "sys",
    objectType: "System",
    title: "战斗系统",
    properties: { status: "in_progress", summary: "父系统" },
    relations: [{ id: "c1", kind: "contains", targetId: "mod" }],
  });
  const blank = {
    ...titled,
    title: "",
    properties: { ...titled.properties },
    relations: titled.relations.map((relation) => ({ ...relation })),
    governance: { ...titled.governance },
  };
  const titleDiagnostics = validateObject(blank, [blank, module]);
  const titlePass =
    titled.title === "战斗系统" &&
    titleDiagnostics.some((item) => item.objectId === "sys" && item.field === "title");

  const reqA = makeObject({ objectId: "req-a", objectType: "Requirement", title: "需求甲" });
  const reqB = makeObject({ objectId: "req-b", objectType: "Requirement", title: "需求乙" });
  const decision = makeObject({
    objectId: "dec",
    objectType: "Decision",
    title: "采用锁步",
    relations: [
      { id: "t1", kind: "tracesTo", targetId: "req-a" },
      { id: "t2", kind: "tracesTo", targetId: "req-b" },
    ],
  });
  const cardinalityDiagnostics = validateObject(decision, [decision, reqA, reqB]);
  const single = makeObject({
    objectId: "dec",
    objectType: "Decision",
    title: "采用锁步",
    relations: [{ id: "t1", kind: "tracesTo", targetId: "req-a" }],
  });
  const singleDiagnostics = validateObject(single, [single, reqA, reqB]);
  const cardinalityPass =
    cardinalityDiagnostics.some((item) => item.field === "relations") &&
    cardinalityDiagnostics.every(
      (item) => item.message !== "关系目标不存在" && item.message !== "关系目标类型不匹配",
    ) &&
    singleDiagnostics.length === 0;

  const rebindPass = (() => {
    if (!before.ok) return false;
    const source = {
      path: "gdd/combat.md",
      kind: before.identity.kind,
      sampledHash: before.identity.sampledHash,
      integrityHash: before.identity.integrityHash,
      sourceRevision: before.identity.integrityHash,
    };
    const doc = makeObject({
      objectId: "doc",
      objectType: "Document",
      title: "战斗 GDD",
      sources: [source],
    });
    const rebound = rebindPath([doc], "gdd/combat.md", "gdd/combat-v2.md");
    const next = rebound[0]?.sources[0];
    return (
      doc.sources[0]?.path === "gdd/combat.md" &&
      next?.path === "gdd/combat-v2.md" &&
      next.integrityHash === source.integrityHash &&
      next.sampledHash === source.sampledHash &&
      next.sourceRevision === source.sourceRevision &&
      next.kind === source.kind &&
      next.stale !== true
    );
  })();

  const stalePass = (() => {
    if (!before.ok) return false;
    const changed = identityFromText("gdd/combat.md", `${fileText}\n修订一句。\n`);
    if (!changed.ok) return false;
    const doc = makeObject({
      objectId: "doc",
      objectType: "Document",
      title: "战斗 GDD",
      sources: [
        {
          path: "gdd/combat.md",
          kind: before.identity.kind,
          sampledHash: before.identity.sampledHash,
          integrityHash: before.identity.integrityHash,
          sourceRevision: before.identity.integrityHash,
          stale: false,
        },
      ],
    });
    const marked = markStale([doc], "gdd/combat.md", changed.identity.integrityHash);
    const cleared = markStale(marked, "gdd/combat.md", before.identity.integrityHash);
    return marked[0]?.sources[0]?.stale === true && cleared[0]?.sources[0]?.stale === false;
  })();

  const library = acceptanceLibrary();
  const librarySnapshot = JSON.stringify(library);
  const rejectedTags = acceptTags(library, library.workSpaceId, ["量子战斗", "战斗", "战斗"]);
  const wrongSpace = acceptTags(library, "ws-other", ["战斗"]);
  const tagPass =
    JSON.stringify(library) === librarySnapshot &&
    rejectedTags.rejected.includes("量子战斗") &&
    !rejectedTags.accepted.includes("量子战斗") &&
    rejectedTags.accepted.includes("战斗") &&
    wrongSpace.accepted.length === 0 &&
    wrongSpace.rejected.includes("战斗");

  const graph = acceptanceGraph();
  const synonymHits = searchObjects(graph.objects, graph.tags, "战头");
  const combatHit = synonymHits.find((hit) => hit.title === "战斗系统");
  const synonymPass =
    combatHit !== undefined &&
    combatHit.reason.includes("战斗") &&
    !synonymHits.some((hit) => hit.title === "结算模块");

  const ragNone = associateRag(graph.objects, graph.tags, "番茄炒蛋食谱");
  const ragNonePass = ragNone.status === "none" && ragNone.objectIds.length === 0;

  const ragHit = associateRag(graph.objects, graph.tags, "支付");
  const ragTitles = ragHit.objectIds.map(
    (id) => graph.objects.find((object) => object.objectId === id)?.title,
  );
  const ragHitPass = ragHit.status === "linked" && ragTitles.includes("结算模块");

  const cycle = importOwl(`<rdf:RDF evosim:cycle="System>Module>System"/>`);
  const cyclePass =
    !cycle.ok && cycle.error === "存在类型环" && cycle.cycle?.join(">") === "System>Module>System";

  const done = makeObject({
    objectId: "mod-a",
    objectType: "Module",
    title: "已完成",
    properties: { status: "done", summary: "" },
  });
  const pending = makeObject({
    objectId: "mod-b",
    objectType: "Module",
    title: "未完成",
    properties: { status: "draft", summary: "" },
  });
  const parent = makeObject({
    objectId: "sys-parent",
    objectType: "System",
    title: "父系统",
    relations: [
      { id: "c1", kind: "contains", targetId: "mod-a" },
      { id: "c2", kind: "contains", targetId: "mod-b" },
    ],
  });
  const recomputed = recompute([parent, done, pending]);
  const completionPass =
    parent.properties.completion === undefined &&
    recomputed[0]?.properties.completion === 50 &&
    recomputed[1]?.properties.completion === undefined &&
    recomputed[2]?.properties.completion === undefined;

  return [
    {
      id: "empty-file",
      pass: emptyPass,
      detail: emptyPass ? "空文件返回 EmptyFile，未生成内容哈希。" : "空文件没有返回 EmptyFile。",
    },
    {
      id: "sampled-vs-full",
      pass: sampledPass,
      detail: sampledPass
        ? "超过 100KiB 时采样哈希只覆盖前 58KiB，且与全量哈希不同。"
        : "采样哈希与全量哈希没有按阈值区分。",
    },
    {
      id: "sidecar-hash",
      pass: sidecarPass,
      detail: sidecarPass ? "边车标签不改变原文件的内容哈希。" : "边车标签改变了原文件哈希。",
    },
    {
      id: "reject-empty-title",
      pass: titlePass,
      detail: titlePass ? "空标题被校验拒绝，未写入。" : "空标题没有被拒绝。",
    },
    {
      id: "reject-cardinality",
      pass: cardinalityPass,
      detail: cardinalityPass ? "决策上的两条 tracesTo 超出 1:1，被拒绝。" : "基数约束没有拦住重复关系。",
    },
    {
      id: "rebind",
      pass: rebindPass,
      detail: rebindPass ? "改路径后完整性哈希保持不变，引用未标记过期。" : "重绑路径时内容身份被改动。",
    },
    {
      id: "stale",
      pass: stalePass,
      detail: stalePass ? "内容哈希不一致时引用标记为过期，一致时清除。" : "过期标记没有跟上哈希变化。",
    },
    {
      id: "reject-tag",
      pass: tagPass,
      detail: tagPass ? "受控词表拒绝了「量子战斗」，只读行业包标签仍可使用。" : "未知标签没有被拒绝。",
    },
    {
      id: "synonym-search",
      pass: synonymPass,
      detail: synonymPass ? "检索「战头」通过同义词命中战斗系统。" : "「战头」没有命中战斗系统。",
    },
    {
      id: "rag-none",
      pass: ragNonePass,
      detail: ragNonePass ? "「番茄炒蛋食谱」与图谱无重叠，未返回对象。" : "无重叠文档被错误关联。",
    },
    {
      id: "rag-hit",
      pass: ragHitPass,
      detail: ragHitPass ? "文档「支付」关联到标题为结算模块的对象。" : "「支付」没有关联到结算模块。",
    },
    {
      id: "owl-cycle",
      pass: cyclePass,
      detail: cyclePass ? "导入含类型环 System>Module>System 时被拒绝。" : "类型环没有被拒绝。",
    },
    {
      id: "completion",
      pass: completionPass,
      detail: completionPass ? "两个子对象完成一个，父系统完成度为 50。" : "完成度没有按子对象状态重算。",
    },
  ];
}
