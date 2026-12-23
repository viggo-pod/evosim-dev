export type IndexedDoc = { id: string; title: string; body: string };

export type SearchRow = { rowid: number; id: string; title: string; body: string };

export type SearchIndex = { unicode61: SearchRow[]; trigram: SearchRow[] };

export type AlignResult = { ok: true } | { ok: false; error: "索引错位" | "完整性失败"; id?: string };

export function reindexSearch(docs: readonly IndexedDoc[]): SearchIndex {
  const ordered = [...docs].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const rows = ordered.map((doc, index) => ({
    rowid: index + 1,
    id: doc.id,
    title: doc.title,
    body: doc.body,
  }));
  return { unicode61: rows.map((row) => ({ ...row })), trigram: rows.map((row) => ({ ...row })) };
}

export function assertSearchAligned(index: SearchIndex, integrityOk: boolean): AlignResult {
  if (!integrityOk) return { ok: false, error: "完整性失败" };
  if (index.unicode61.length !== index.trigram.length) return { ok: false, error: "索引错位" };
  for (let i = 0; i < index.unicode61.length; i += 1) {
    const title = index.unicode61[i];
    const body = index.trigram[i];
    if (!title || !body) return { ok: false, error: "索引错位" };
    if (title.rowid !== body.rowid || title.id !== body.id || title.rowid !== i + 1) {
      return { ok: false, error: "索引错位", id: title.id };
    }
  }
  return { ok: true };
}

export function vacuumSnapshot(input: { blockers: readonly string[]; docs: readonly IndexedDoc[]; integrityOk: boolean }):
  | { ok: true; index: SearchIndex }
  | { ok: false; error: "未静默"; blocker: string }
  | AlignResult {
  const blocker = input.blockers[0];
  if (blocker) return { ok: false, error: "未静默", blocker };
  const index = reindexSearch(input.docs);
  const aligned = assertSearchAligned(index, input.integrityOk);
  if (!aligned.ok) return aligned;
  return { ok: true, index };
}
