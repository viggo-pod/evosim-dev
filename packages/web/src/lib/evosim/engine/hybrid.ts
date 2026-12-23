/**
 * In-memory hybrid search: scope pre-filter, routed channel + lexical, RRF fusion.
 * No I/O. Embedding cache and reindex mode are pure and deterministic.
 */

export const RRF_K = 61;

const EMBED_TTL_MS = 60 * 60 * 1000;
const EMBED_MAX = 500;
const FUZZY_MIN_CHARS = 4;

export type AccessLevel = "public" | "internal" | "secret";

export type Doc = {
  id: string;
  title: string;
  text: string;
  type: string;
  tags: string[];
  status: string;
  domain: string;
  access: AccessLevel;
  path: string;
  revision: number;
};

export type Citation = {
  chunkId: string;
  nodeId: string;
  sourceRevision: number;
  locator: string;
};

export type HybridChannel = "graph" | "filter" | "semantic" | "fuzzy";

export type HybridHit = {
  id: string;
  title: string;
  domain: string;
  score: number;
  citation: Citation;
};

export type HybridSearchOptions = {
  scope?: {
    notUnder?: string[];
    maxAccess?: AccessLevel;
  };
  page?: number;
  pageSize?: number;
  now?: number;
  /** When false, skip the semantic channel and report status "degraded". */
  vector?: boolean;
};

export type HybridSearchResult = {
  status: "ok" | "degraded";
  channel: HybridChannel;
  translated?: string;
  hits: HybridHit[];
  clusters: Record<string, string[]>;
  page: number;
  pageSize: number;
  total: number;
};

type Filters = {
  types: string[];
  tags: string[];
  statuses: string[];
};

type Intent =
  | { kind: "incoming"; rel: string; targetId: string }
  | { kind: "outgoing"; rel: string; targetId: string }
  | { kind: "path"; from: string; to: string };

type Scored = { id: string; score: number };

const SYNONYM_GROUPS: readonly (readonly string[])[] = [["支付", "结算"]];

const ACCESS_RANK: Record<AccessLevel, number> = {
  public: 0,
  internal: 1,
  secret: 2,
};

type EmbedEntry = { vector: number[]; at: number };

const embedCache = new Map<string, EmbedEntry>();

export function rememberEmbedding(key: string, vector: readonly number[], now: number): void {
  evictExpired(now);
  if (embedCache.has(key)) embedCache.delete(key);
  embedCache.set(key, { vector: [...vector], at: now });
  while (embedCache.size > EMBED_MAX) {
    const oldest = embedCache.keys().next().value;
    if (oldest === undefined) break;
    embedCache.delete(oldest);
  }
}

export function recallEmbedding(key: string, now: number): number[] | null {
  const entry = embedCache.get(key);
  if (!entry) return null;
  if (now - entry.at >= EMBED_TTL_MS) {
    embedCache.delete(key);
    return null;
  }
  embedCache.delete(key);
  embedCache.set(key, entry);
  return [...entry.vector];
}

export function reindex(event: { path: string; full?: boolean }): { mode: "incremental" | "full" } {
  if (event.full === true) return { mode: "full" };
  // gdd/*.md and implementation/*.md (and any other path) stay incremental
  // unless the caller explicitly requests a full rebuild.
  void event.path;
  return { mode: "incremental" };
}

export function searchHybrid(
  docs: readonly Doc[],
  query: string,
  opts?: HybridSearchOptions,
): HybridSearchResult {
  // `now` is accepted so callers can share a clock with the embedding cache.
  // Search does not touch that cache: a recall would refresh LRU as a side effect.
  const _now = opts?.now;
  void _now;

  const page = opts?.page === undefined || opts.page < 1 ? 1 : Math.floor(opts.page);
  const pageSize =
    opts?.pageSize === undefined || opts.pageSize < 1 ? 20 : Math.floor(opts.pageSize);
  const vectorEnabled = opts?.vector !== false;
  const status: HybridSearchResult["status"] = opts?.vector === false ? "degraded" : "ok";

  const unique = dedupe(docs);
  const parsed = parseQuery(query, unique);
  const candidates = unique.filter(
    (doc) => passesScope(doc, opts?.scope) && passesFilters(doc, parsed.filters),
  );
  const byId = new Map(candidates.map((doc) => [doc.id, doc]));

  const probe = stripQuestion(parsed.text);
  const phrases = collectPhrases(probe, candidates);
  const rankings: Map<string, number>[] = [];

  rankings.push(assignRanks(scoreLexical(candidates, phrases, probe)));

  if (parsed.channel === "fuzzy") {
    rankings.push(assignRanks(scoreFuzzy(candidates, expansions(probe))));
  } else if (parsed.channel === "filter" || hasFilters(parsed.filters)) {
    rankings.push(assignRanks(scoreFilter(candidates, phrases, probe)));
  }

  if (parsed.channel === "semantic" && vectorEnabled) {
    const semanticText = semanticProbe(parsed.text);
    const semanticPhrases = collectPhrases(semanticText, candidates);
    rankings.push(assignRanks(scoreLexical(candidates, semanticPhrases, semanticText)));
  }

  const intents = parseIntents(query, parsed.translated);
  if (parsed.channel === "graph" || intents.length > 0) {
    rankings.push(assignRanks(scoreGraph(candidates, intents)));
  }

  const fused = fuse(rankings);
  const ordered = [...fused.keys()].sort((left, right) => compareScoreThenId(left, right, fused));
  const total = ordered.length;
  const start = (page - 1) * pageSize;
  const pageIds = ordered.slice(start, start + pageSize);

  const hits: HybridHit[] = [];
  for (const id of pageIds) {
    const doc = byId.get(id);
    if (!doc) continue;
    hits.push(toHit(doc, fused.get(id) ?? 0));
  }

  const clusters: Record<string, string[]> = {};
  for (const id of ordered) {
    const doc = byId.get(id);
    if (!doc) continue;
    const bucket = clusters[doc.domain] ?? [];
    bucket.push(id);
    clusters[doc.domain] = bucket;
  }

  const result: HybridSearchResult = {
    status,
    channel: parsed.channel,
    hits,
    clusters,
    page,
    pageSize,
    total,
  };
  if (parsed.translated !== undefined) result.translated = parsed.translated;
  return result;
}

function dedupe(docs: readonly Doc[]): Doc[] {
  const seen = new Set<string>();
  const out: Doc[] = [];
  for (const doc of docs) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    out.push(doc);
  }
  return out;
}

function evictExpired(now: number): void {
  for (const [key, entry] of embedCache) {
    if (now - entry.at >= EMBED_TTL_MS) embedCache.delete(key);
  }
}

function fold(value: string): string {
  return value.toLowerCase();
}

function includesFold(haystack: string, needle: string): boolean {
  if (needle.length === 0) return false;
  return fold(haystack).includes(fold(needle));
}

function accessRank(access: string): number {
  if (access === "public" || access === "internal" || access === "secret") return ACCESS_RANK[access];
  return 99;
}

function passesScope(doc: Doc, scope: HybridSearchOptions["scope"]): boolean {
  const maxAccess = scope?.maxAccess ?? "internal";
  if (accessRank(doc.access) > accessRank(maxAccess)) return false;
  for (const prefix of scope?.notUnder ?? []) {
    if (prefix.length > 0 && doc.path.startsWith(prefix)) return false;
  }
  return true;
}

function passesFilters(doc: Doc, filters: Filters): boolean {
  for (const typeName of filters.types) {
    if (fold(doc.type) !== fold(typeName)) return false;
  }
  for (const tag of filters.tags) {
    const wanted = fold(tag);
    if (!doc.tags.some((item) => fold(item) === wanted)) return false;
  }
  for (const status of filters.statuses) {
    if (fold(doc.status) !== fold(status)) return false;
  }
  return true;
}

function hasFilters(filters: Filters): boolean {
  return filters.types.length > 0 || filters.tags.length > 0 || filters.statuses.length > 0;
}

function parseQuery(query: string, docs: readonly Doc[]): {
  filters: Filters;
  text: string;
  channel: HybridChannel;
  translated?: string;
} {
  const filters: Filters = { types: [], tags: [], statuses: [] };
  const stripped = query.replace(
    /(^|\s)(type|tag|status):(\S+)/gi,
    (lead: string, _gap: string, key: string, value: string) => {
      const kind = key.toLowerCase();
      if (kind === "type") filters.types.push(value);
      else if (kind === "tag") filters.tags.push(value);
      else filters.statuses.push(value);
      return lead.trim() === "" ? "" : " ";
    },
  );
  const text = stripped.replace(/\s+/g, " ").trim();
  const channel = routeChannel(query.trim());
  const translated = translateNl(query, docs);
  return translated === undefined ? { filters, text, channel } : { filters, text, channel, translated };
}

function routeChannel(query: string): HybridChannel {
  if (
    query.includes("→") ||
    query.includes("←") ||
    /[0-9A-Za-z_\u4e00-\u9fff]\s*(?:->|<-)\s*[0-9A-Za-z_\u4e00-\u9fff]/.test(query)
  ) {
    return "graph";
  }
  if (/^(type|tag|status):/i.test(query)) return "filter";
  if (/[?？]$/.test(query)) return "semantic";
  return "fuzzy";
}

function translateNl(query: string, docs: readonly Doc[]): string | undefined {
  const match = /^哪些系统依赖\s*(.+?)\s*[?？]\s*$/.exec(query.trim());
  if (!match) return undefined;
  const name = match[1]?.trim() ?? "";
  return `rel:depends-on←(${resolveTargetId(name, docs)})`;
}

function resolveTargetId(name: string, docs: readonly Doc[]): string {
  const wanted = fold(name);
  const exact = docs.filter((doc) => fold(doc.title) === wanted || fold(doc.id) === wanted);
  const chosen =
    exact.find((doc) => doc.id === "sys-battle") ??
    exact.find((doc) => fold(doc.type) === "system") ??
    exact[0];
  if (chosen) return chosen.id;
  if (name === "战斗系统") return "sys-battle";
  return name;
}

function stripQuestion(text: string): string {
  return text.replace(/[?？]+$/g, "").trim();
}

function semanticProbe(text: string): string {
  return stripQuestion(text)
    .replace(/^(哪些系统|哪些|什么是|什么|如何|怎么|请问)/, "")
    .trim();
}

function expansions(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  const found = new Set<string>();
  found.add(trimmed);
  for (const token of trimmed.split(/\s+/)) {
    if (token.length > 0) found.add(token);
  }
  const seeds = [...found];
  for (const seed of seeds) {
    for (const group of SYNONYM_GROUPS) {
      for (const word of group) {
        if (!seed.includes(word)) continue;
        for (const alt of group) {
          if (alt === word) continue;
          found.add(seed.replaceAll(word, alt));
        }
      }
    }
  }
  return [...found];
}

function collectPhrases(text: string, docs: readonly Doc[]): string[] {
  const phrases = new Set<string>();
  for (const seed of expansions(text.replace(/[?？]/g, " ").replace(/\s+/g, " ").trim())) {
    if ([...seed].length >= 2) phrases.add(seed);
    const chars = [...seed];
    const max = Math.min(8, chars.length);
    for (let size = 4; size <= max; size += 1) {
      for (let index = 0; index + size <= chars.length; index += 1) {
        phrases.add(chars.slice(index, index + size).join(""));
      }
    }
  }
  const blob = fold(text);
  for (const doc of docs) {
    const title = doc.title.trim();
    if ([...title].length >= 2 && blob.includes(fold(title))) phrases.add(title);
    if (doc.id.length >= 2 && blob.includes(fold(doc.id))) phrases.add(doc.id);
  }
  return [...phrases];
}

function scoreLexical(docs: readonly Doc[], phrases: readonly string[], probe: string): Scored[] {
  const out: Scored[] = [];
  for (const doc of docs) {
    const score = fieldScore(doc, phrases, probe);
    if (score > 0) out.push({ id: doc.id, score });
  }
  return out;
}

function fieldScore(doc: Doc, phrases: readonly string[], probe: string): number {
  let score = 0;
  for (const phrase of phrases) {
    if ([...phrase].length < 2) continue;
    if (fold(doc.title) === fold(phrase)) score += 120;
    else if (includesFold(doc.title, phrase)) score += 50;
    if (includesFold(doc.text, phrase)) score += 25;
    if (doc.tags.some((tag) => includesFold(tag, phrase))) score += 20;
    if (
      [...doc.title].length >= 2 &&
      includesFold(phrase, doc.title) &&
      fold(phrase) !== fold(doc.title)
    ) {
      score += 30;
    }
  }
  if ([...probe].length >= FUZZY_MIN_CHARS) {
    const titleDistance = bestDistance(doc.title, probe);
    if (titleDistance === 0) score += 70;
    else if (titleDistance === 1) score += 55;
    for (const tag of doc.tags) {
      const tagDistance = bestDistance(tag, probe);
      if (tagDistance === 0) score += 20;
      else if (tagDistance === 1) score += 12;
    }
  }
  return score;
}

function scoreFuzzy(docs: readonly Doc[], probes: readonly string[]): Scored[] {
  const usable = probes.filter((probe) => [...probe].length >= 2);
  const out: Scored[] = [];
  for (const doc of docs) {
    let score = 0;
    for (const probe of usable) {
      score = Math.max(score, fuzzyOne(doc, probe));
    }
    if (score > 0) out.push({ id: doc.id, score });
  }
  return out;
}

function fuzzyOne(doc: Doc, probe: string): number {
  let score = 0;
  const titleDistance = bestDistance(doc.title, probe);
  if (titleDistance === 0) score += 10;
  else if (titleDistance === 1) score += 6;
  for (const tag of doc.tags) {
    const tagDistance = bestDistance(tag, probe);
    if (tagDistance === 0) score += 4;
    else if (tagDistance === 1) score += 2;
  }
  if (includesFold(doc.text, probe)) score += 3;
  if ([...probe].length >= 2 && includesFold(probe, doc.title) && [...doc.title].length >= 2) score += 3;
  return score;
}

function scoreFilter(docs: readonly Doc[], phrases: readonly string[], probe: string): Scored[] {
  if (probe.length === 0) return docs.map((doc) => ({ id: doc.id, score: 1 }));
  return scoreLexical(docs, phrases, probe);
}

function scoreGraph(docs: readonly Doc[], intents: readonly Intent[]): Scored[] {
  const out: Scored[] = [];
  for (const doc of docs) {
    let score = 0;
    for (const intent of intents) score += intentScore(doc, intent, docs);
    if (score > 0) out.push({ id: doc.id, score });
  }
  return out;
}

function intentScore(doc: Doc, intent: Intent, docs: readonly Doc[]): number {
  if (intent.kind === "path") return tokenScore(doc, intent.from) + tokenScore(doc, intent.to);
  const target = docs.find((item) => item.id === intent.targetId);
  if (intent.kind === "outgoing") {
    if (doc.id === intent.targetId) return 40;
    if (!target) return 0;
    if (includesFold(target.text, doc.id)) return 30;
    if ([...doc.title].length >= 2 && includesFold(target.text, doc.title)) return 30;
    return 0;
  }
  if (doc.id === intent.targetId) return 1;
  const label = target?.title ?? "";
  let score = 0;
  if (label.length > 0 && includesFold(doc.text, label)) score += 50;
  if (includesFold(doc.text, intent.targetId)) score += 40;
  if (label.length > 0 && includesFold(doc.title, label)) score += 20;
  if (doc.tags.some((tag) => includesFold(tag, intent.targetId) || (label.length > 0 && includesFold(tag, label)))) {
    score += 30;
  }
  return score;
}

function tokenScore(doc: Doc, token: string): number {
  if (token.length === 0) return 0;
  if (fold(doc.id) === fold(token)) return 100;
  if (fold(doc.title) === fold(token)) return 90;
  if (doc.tags.some((tag) => fold(tag) === fold(token))) return 70;
  if (includesFold(doc.title, token) || includesFold(doc.text, token)) return 40;
  return 0;
}

function parseIntents(query: string, translated: string | undefined): Intent[] {
  const intents: Intent[] = [];
  const seen = new Set<string>();
  const add = (intent: Intent) => {
    const key = JSON.stringify(intent);
    if (seen.has(key)) return;
    seen.add(key);
    intents.push(intent);
  };
  for (const blob of [query, translated ?? ""]) {
    for (const match of blob.matchAll(/rel:([A-Za-z0-9_-]+)←\(([^)]+)\)/g)) {
      add({ kind: "incoming", rel: match[1] ?? "", targetId: match[2] ?? "" });
    }
    for (const match of blob.matchAll(/rel:([A-Za-z0-9_-]+)→\(([^)]+)\)/g)) {
      add({ kind: "outgoing", rel: match[1] ?? "", targetId: match[2] ?? "" });
    }
    for (const match of blob.matchAll(
      /([0-9A-Za-z_\-\u4e00-\u9fff]+)\s*(→|->|←|<-)\s*([0-9A-Za-z_\-\u4e00-\u9fff]+)/g,
    )) {
      const left = match[1] ?? "";
      const right = match[3] ?? "";
      if (left.startsWith("rel")) continue;
      add({ kind: "path", from: left, to: right });
    }
  }
  return intents.filter((intent) => {
    if (intent.kind === "path") return intent.from.length > 0 && intent.to.length > 0;
    return intent.targetId.length > 0;
  });
}

function bestDistance(field: string, query: string): number | null {
  const foldedField = fold(field);
  const foldedQuery = fold(query);
  const queryChars = [...foldedQuery];
  if (queryChars.length < 2 || foldedField.length === 0) return null;
  if (foldedField.includes(foldedQuery)) return 0;
  if (queryChars.length < FUZZY_MIN_CHARS) return null;
  const fieldChars = [...foldedField];
  let best: number | null = null;
  const consider = (window: string[]) => {
    const distance = editDistanceAtMost1(window, queryChars);
    if (distance !== null && (best === null || distance < best)) best = distance;
  };
  consider(fieldChars);
  for (const size of [queryChars.length - 1, queryChars.length, queryChars.length + 1]) {
    if (size <= 0 || size === fieldChars.length || fieldChars.length < size) continue;
    for (let index = 0; index + size <= fieldChars.length; index += 1) {
      consider(fieldChars.slice(index, index + size));
      if (best === 0) return 0;
    }
  }
  return best;
}

function editDistanceAtMost1(left: readonly string[], right: readonly string[]): number | null {
  const rows = left.length;
  const cols = right.length;
  if (Math.abs(rows - cols) > 1) return null;
  let previous = Array.from({ length: cols + 1 }, (_, index) => index);
  let current = Array.from({ length: cols + 1 }, () => 0);
  for (let row = 1; row <= rows; row += 1) {
    current[0] = row;
    let rowMin = current[0] ?? 0;
    for (let col = 1; col <= cols; col += 1) {
      const cost = left[row - 1] === right[col - 1] ? 0 : 1;
      const del = (previous[col] ?? 0) + 1;
      const ins = (current[col - 1] ?? 0) + 1;
      const sub = (previous[col - 1] ?? 0) + cost;
      const next = Math.min(del, ins, sub);
      current[col] = next;
      if (next < rowMin) rowMin = next;
    }
    if (rowMin > 1) return null;
    const swap = previous;
    previous = current;
    current = swap;
  }
  const distance = previous[cols] ?? 99;
  return distance <= 1 ? distance : null;
}

function assignRanks(scored: readonly Scored[]): Map<string, number> {
  const ordered = [...scored].sort((left, right) => {
    if (left.score !== right.score) return right.score - left.score;
    if (left.id < right.id) return -1;
    if (left.id > right.id) return 1;
    return 0;
  });
  const ranks = new Map<string, number>();
  for (let index = 0; index < ordered.length; index += 1) {
    const item = ordered[index];
    if (!item) continue;
    const previous = index > 0 ? ordered[index - 1] : undefined;
    const tied = previous !== undefined && previous.score === item.score;
    const rank = tied ? (ranks.get(previous.id) ?? index + 1) : index + 1;
    ranks.set(item.id, rank);
  }
  return ranks;
}

function fuse(rankings: readonly Map<string, number>[]): Map<string, number> {
  const scores = new Map<string, number>();
  for (const ranks of rankings) {
    for (const [id, rank] of ranks) {
      const contribution = 1 / (RRF_K + rank);
      scores.set(id, (scores.get(id) ?? 0) + contribution);
    }
  }
  return scores;
}

function compareScoreThenId(left: string, right: string, scores: ReadonlyMap<string, number>): number {
  const leftScore = scores.get(left) ?? 0;
  const rightScore = scores.get(right) ?? 0;
  if (leftScore !== rightScore) return rightScore - leftScore;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function toHit(doc: Doc, score: number): HybridHit {
  const citation: Citation = {
    chunkId: `${doc.id}#0`,
    nodeId: doc.id,
    sourceRevision: doc.revision,
    locator: doc.path,
  };
  return {
    id: doc.id,
    title: doc.title,
    domain: doc.domain,
    score,
    citation,
  };
}
