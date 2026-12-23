export type SnapNode = {
  id: string;
  title: string;
  summary: string;
};

const NODES_PER_PAGE = 8;
const EMPTY_TITLE = "空图";

const AMP = String.fromCharCode(38);
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const QUOT = String.fromCharCode(34);

function compareId(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll(AMP, `${AMP}amp;`)
    .replaceAll(LT, `${AMP}lt;`)
    .replaceAll(GT, `${AMP}gt;`)
    .replaceAll(QUOT, `${AMP}quot;`);
}

function sortedNodes(nodes: readonly SnapNode[]): SnapNode[] {
  return [...nodes].sort((left, right) => compareId(left.id, right.id));
}

function pageCount(count: number): number {
  if (count <= NODES_PER_PAGE) return 1;
  return Math.ceil(count / NODES_PER_PAGE);
}

function outlineTree(nodes: readonly SnapNode[]): string {
  return nodes.map((node) => `- ${node.title}\n  ${node.summary}`).join("\n");
}

function htmlDocument(nodes: readonly SnapNode[], title: string): string {
  const articles = nodes
    .map((node) => {
      const id = escapeHtml(node.id);
      const heading = escapeHtml(node.title);
      const summary = escapeHtml(node.summary);
      return `<article data-id="${id}"><h2>${heading}</h2><p>${summary}</p></article>`;
    })
    .join("");
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${articles}</body></html>`;
}

/** Text receipts only. `pdf` is page metadata, not an embedded PDF or PNG. */
export function snapshotReceipts(nodes: readonly SnapNode[]): {
  html: string;
  outline: string;
  pdf: { pages: number; title: string };
} {
  const ordered = sortedNodes(nodes);
  const title = ordered[0]?.title ?? EMPTY_TITLE;
  return {
    html: htmlDocument(ordered, title),
    outline: outlineTree(ordered),
    pdf: {
      pages: pageCount(nodes.length),
      title,
    },
  };
}
