import type { LayoutId, OntologyObject } from "./types";

type Graph = {
  nodes: { id: string; path: string; title: string; integrityHash: string; sampledHash: string }[];
  edges: { id: string; from: string; to: string }[];
  recommended: LayoutId;
};

export async function readProject() {
  const response = await fetch("/project/graph", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!response.ok) throw new Error("项目未配置或索引暂不可用");
  const graph: Graph = await response.json();
  const tags: Record<string, string[]> = {};
  const objects = graph.nodes.map<OntologyObject>((node, i) => {
    const area = node.path.split("/")[0];
    const code = area === "implementation";
    tags[node.id] = [area];
    return {
      objectId: node.id, objectType: "Module", title: node.title,
      properties: { status: "done", summary: node.path },
      governance: { accessLevel: "internal", schemaVersion: "5.0.0", status: "committed" },
      sources: [{ path: node.path, kind: "Markdown", sourceRevision: node.integrityHash,
        sampledHash: node.sampledHash, integrityHash: node.integrityHash }],
      face: { group: code ? "code" : "design", icon: code ? "api" : "doc", subtitle: area, slug: node.path, source: node.path },
      relations: [], x: (i % 5) * 210, y: Math.floor(i / 5) * 104,
    };
  });
  const lookup = new Map(objects.map(object => [object.objectId, object]));
  for (const edge of graph.edges) {
    lookup.get(edge.from)?.relations.push({ id: edge.id, targetId: edge.to, kind: "dependsOn" });
  }
  return { objects, tags, layout: graph.recommended };
}
