/*
Adapted for EvoSim. AGPL-3.0-only. TagSpaces GmbH copyright applies to the behavior contract of the Core tag library.
Modified: brand prefix evosimTagLibrary, Pro features removed, no geo/date Pro gates.
This is a clean implementation of the EvoSim contract, not a verbatim copy.
*/

export const STORAGE_KEY = "evosimTagLibrary";
/** macOS `xattr` is not called. Tags stay in the sidecar JSON. */
export const MAC_XATTR = "未接入";

export type Tag = { name: string; color: string };

export type Library = {
  workspaceId: string;
  groups: { title: string; tags: Tag[] }[];
};

const CONTROLLED_TAGS = ["需求", "系统", "接口", "风险"] as const;

type Store = Record<string, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyLibrary(workspaceId: string): Library {
  return { workspaceId, groups: [] };
}

function readWorkspaces(store: Store): Record<string, Library> {
  const raw = store[STORAGE_KEY];
  if (typeof raw !== "string" || raw.trim() === "") return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.workspaces)) return {};
    const out: Record<string, Library> = {};
    for (const [key, value] of Object.entries(parsed.workspaces)) {
      if (!isRecord(value) || !Array.isArray(value.groups)) continue;
      if (value.workspaceId !== key) continue;
      out[key] = {
        workspaceId: key,
        groups: value.groups as Library["groups"],
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function getTagLibrary(store: Store, workspaceId: string): Library {
  return readWorkspaces(store)[workspaceId] ?? emptyLibrary(workspaceId);
}

export function setTagLibrary(store: Store, library: Library): void {
  const workspaces = readWorkspaces(store);
  workspaces[library.workspaceId] = {
    workspaceId: library.workspaceId,
    groups: library.groups,
  };
  store[STORAGE_KEY] = JSON.stringify({ workspaces });
}

export function getAllTags(library: Library): string[] {
  return library.groups.flatMap((group) => group.tags.map((tag) => tag.name));
}

export function controlledTags(): string[] {
  return [...CONTROLLED_TAGS];
}

export function assertTag(name: string): void {
  if (!(CONTROLLED_TAGS as readonly string[]).includes(name)) {
    throw new Error("标签不在受控词表");
  }
}

export function sidecarPath(filePath: string): string {
  const parts = filePath.split("/");
  const base = parts.pop() ?? "";
  const fileName = base.length > 0 ? `${base}.json` : "entry.json";
  parts.push(".ts", fileName);
  const next = parts.join("/");
  if (next === filePath) return `${filePath}.sidecar.json`;
  return next;
}

export function contentHashUnchanged(before: string, after: string): boolean {
  return before === after;
}

export function parseMacUserTags(xmlOrText: string): string[] {
  const allowed = new Set<string>(CONTROLLED_TAGS);
  const keep = (names: Iterable<string>): string[] => {
    const out: string[] = [];
    for (const name of names) {
      const trimmed = name.trim();
      if (allowed.has(trimmed)) out.push(trimmed);
    }
    return out;
  };

  if (xmlOrText.includes("<string>")) {
    const names: string[] = [];
    for (const match of xmlOrText.matchAll(/<string>([\s\S]*?)<\/string>/g)) {
      names.push(match[1] ?? "");
    }
    return keep(names);
  }

  if (xmlOrText.trim() === "") return [];
  return keep(xmlOrText.split(","));
}
