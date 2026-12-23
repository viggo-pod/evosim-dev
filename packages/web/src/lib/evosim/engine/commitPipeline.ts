export type Props = Record<string, string>;

export type Snap = {
  id: string;
  props: Props;
};

export type FieldChange = {
  key: string;
  from: string;
  to: string;
};

export type Provenance = {
  at: string;
  node: string;
  delta: string;
  actor: string;
};

export type CommitSummary = {
  changedNodes: number;
  changedFields: number;
};

export type CommitResult = {
  steps: ["影响范围", "结构校验", "缺口", "变更摘要", "索引同步"];
  provenance: Provenance[];
  summary: CommitSummary;
};

function valueOf(props: Props, key: string): string {
  return props[key] ?? "";
}

export function canonicalDelta(before: Snap, after: Snap): FieldChange[] {
  const keys = new Set<string>([...Object.keys(before.props), ...Object.keys(after.props)]);
  const delta: FieldChange[] = [];
  for (const key of [...keys].sort()) {
    const from = valueOf(before.props, key);
    const to = valueOf(after.props, key);
    if (from !== to) delta.push({ key, from, to });
  }
  return delta;
}

function snapOrEmpty(snap: Snap | undefined, id: string): Snap {
  return snap ?? { id, props: {} };
}

export function commitChanges(input: {
  before: Snap[];
  after: Snap[];
  actor: string;
  at: string;
}): CommitResult {
  const beforeById = new Map(input.before.map((snap) => [snap.id, snap]));
  const afterById = new Map(input.after.map((snap) => [snap.id, snap]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort();

  const provenance: Provenance[] = [];
  let changedFields = 0;
  for (const id of ids) {
    const fields = canonicalDelta(snapOrEmpty(beforeById.get(id), id), snapOrEmpty(afterById.get(id), id));
    if (fields.length === 0) continue;
    changedFields += fields.length;
    provenance.push({
      at: input.at,
      node: id,
      delta: fields.map((field) => `${field.key}:${field.from}->${field.to}`).join(", "),
      actor: input.actor,
    });
  }

  return {
    steps: ["影响范围", "结构校验", "缺口", "变更摘要", "索引同步"],
    provenance,
    summary: { changedNodes: provenance.length, changedFields },
  };
}
