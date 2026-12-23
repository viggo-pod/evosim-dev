/**
 * Shareable workbench hash for command-palette deep links.
 * Wire keys are `layout`, `node`, and `q` (the `query` field).
 */

export type DeepLink = {
  layout?: string;
  node?: string;
  query?: string;
};

function decodeComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function assign(link: DeepLink, key: string, value: string): void {
  if (value === "") return;
  if (key === "layout") link.layout = value;
  else if (key === "node") link.node = value;
  else if (key === "q") link.query = value;
}

export function parseDeepLink(hash: string): DeepLink {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (body === "") return {};
  const link: DeepLink = {};
  for (const part of body.split("&")) {
    if (part === "") continue;
    const eq = part.indexOf("=");
    const rawKey = eq === -1 ? part : part.slice(0, eq);
    const rawValue = eq === -1 ? "" : part.slice(eq + 1);
    assign(link, decodeComponent(rawKey), decodeComponent(rawValue));
  }
  return link;
}

function pushParam(parts: string[], key: string, value: string | undefined): void {
  if (value === undefined || value === "") return;
  parts.push(`${key}=${encodeURIComponent(value)}`);
}

export function formatDeepLink(link: DeepLink): string {
  const parts: string[] = [];
  pushParam(parts, "layout", link.layout);
  pushParam(parts, "node", link.node);
  pushParam(parts, "q", link.query);
  return parts.length === 0 ? "" : `#${parts.join("&")}`;
}
