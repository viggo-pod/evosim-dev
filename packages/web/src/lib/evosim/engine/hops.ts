export type HopNode = {
  objectId: string;
  relations: readonly { targetId: string }[];
};

/** Seed ids first, then each following relation target that has not been seen. */
export function relationHops(objects: readonly HopNode[], seedIds: readonly string[]): string[][] {
  const byId = new Map(objects.map((object) => [object.objectId, object]));
  const seen = new Set<string>();
  const first: string[] = [];
  for (const id of seedIds) {
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    first.push(id);
  }
  if (first.length === 0) return [];
  const hops: string[][] = [first];
  let frontier = first;
  for (;;) {
    const next: string[] = [];
    for (const id of frontier) {
      const object = byId.get(id);
      if (!object) continue;
      for (const relation of object.relations) {
        if (seen.has(relation.targetId) || !byId.has(relation.targetId)) continue;
        seen.add(relation.targetId);
        next.push(relation.targetId);
      }
    }
    if (next.length === 0) return hops;
    hops.push(next);
    frontier = next;
  }
}

/** Ids from hop 0 through `step`. A negative step is empty. Past the end is the full closure. */
export function highlightThrough(hops: readonly (readonly string[])[], step: number): string[] {
  if (step < 0 || hops.length === 0) return [];
  const last = Math.min(step, hops.length - 1);
  const ids: string[] = [];
  for (let index = 0; index <= last; index += 1) {
    const hop = hops[index];
    if (hop) ids.push(...hop);
  }
  return ids;
}
