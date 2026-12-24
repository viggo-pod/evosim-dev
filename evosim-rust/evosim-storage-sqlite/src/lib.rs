//! Quiescent snapshot gate and SQLite FTS alignment.
//! `VACUUM INTO` runs only after the thirteen blockers are clear.

mod sqlite;

pub use sqlite::{check_snapshot, ContentIdentity, Store, StoredHit, StoredJudgment};

pub const QUIESCENT_BLOCKERS: [&str; 13] = [
    "active_write_turn",
    "uncommitted_draft",
    "search_reindex",
    "agent_run",
    "mcp_stream",
    "undo_journal",
    "fts_rebuild",
    "vacuum",
    "import_job",
    "export_job",
    "lock_held",
    "audit_flush",
    "migration",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchRow {
    pub rowid: u64,
    pub id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchIndex {
    pub unicode61: Vec<SearchRow>,
    pub trigram: Vec<SearchRow>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SnapshotError {
    Active(String),
    Misaligned { id: String },
    Integrity,
    Database(String),
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct MaintenanceLocks {
    pub backup: bool,
    pub vacuum: bool,
    pub reindex: bool,
    pub migrate: bool,
}

impl MaintenanceLocks {
    pub fn held(self) -> Option<&'static str> {
        if self.backup {
            return Some("backup");
        }
        if self.vacuum {
            return Some("vacuum");
        }
        if self.reindex {
            return Some("reindex");
        }
        if self.migrate {
            return Some("migrate");
        }
        None
    }
}

pub fn assert_quiescent(active: &[&str]) -> Result<(), SnapshotError> {
    for blocker in QUIESCENT_BLOCKERS {
        if active.iter().any(|item| *item == blocker) {
            return Err(SnapshotError::Active(blocker.to_string()));
        }
    }
    if let Some(other) = active.first() {
        return Err(SnapshotError::Active((*other).to_string()));
    }
    Ok(())
}

pub fn reindex_search(docs: &[(&str, &str)]) -> SearchIndex {
    let mut ids: Vec<&str> = docs.iter().map(|(id, _)| *id).collect();
    ids.sort_unstable();
    let rows = ids
        .into_iter()
        .enumerate()
        .map(|(index, id)| SearchRow { rowid: (index as u64) + 1, id: id.to_string() })
        .collect::<Vec<_>>();
    SearchIndex { unicode61: rows.clone(), trigram: rows }
}

pub fn assert_search_aligned(index: &SearchIndex, integrity_ok: bool) -> Result<(), SnapshotError> {
    if !integrity_ok {
        return Err(SnapshotError::Integrity);
    }
    if index.unicode61.len() != index.trigram.len() {
        return Err(SnapshotError::Misaligned { id: String::new() });
    }
    for (offset, title) in index.unicode61.iter().enumerate() {
        let body = &index.trigram[offset];
        if title.rowid != body.rowid || title.id != body.id || title.rowid != (offset as u64) + 1 {
            return Err(SnapshotError::Misaligned { id: title.id.clone() });
        }
    }
    Ok(())
}

pub fn vacuum_snapshot(
    active: &[&str],
    docs: &[(&str, &str)],
    integrity_ok: bool,
    locks: &MaintenanceLocks,
) -> Result<SearchIndex, SnapshotError> {
    if let Some(name) = locks.held() {
        return Err(SnapshotError::Active(name.to_string()));
    }
    assert_quiescent(active)?;
    let index = reindex_search(docs);
    assert_search_aligned(&index, integrity_ok)?;
    Ok(index)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_thirteen_blockers_and_stops_on_the_first() {
        assert_eq!(QUIESCENT_BLOCKERS.len(), 13);
        assert_eq!(assert_quiescent(&["agent_run"]), Err(SnapshotError::Active("agent_run".into())));
    }

    #[test]
    fn aligns_both_tables_and_rejects_a_drifted_rowid() {
        let docs = [("pay", "支付"), ("order", "订单")];
        let index = vacuum_snapshot(&[], &docs, true, &MaintenanceLocks::default()).unwrap();
        assert_eq!(index.unicode61[0].id, "order");
        assert_eq!(index.unicode61[0].rowid, 1);
        let mut drifted = index.clone();
        drifted.trigram[0].rowid = 9;
        assert!(matches!(assert_search_aligned(&drifted, true), Err(SnapshotError::Misaligned { .. })));
        assert_eq!(vacuum_snapshot(&[], &docs, false, &MaintenanceLocks::default()), Err(SnapshotError::Integrity));
    }

    #[test]
    fn vacuum_lock_held_returns_active_without_an_index_and_clear_locks_still_snapshot() {
        let docs = [("pay", "支付")];
        let held = MaintenanceLocks { vacuum: true, ..MaintenanceLocks::default() };
        assert_eq!(
            vacuum_snapshot(&[], &docs, true, &held),
            Err(SnapshotError::Active("vacuum".into()))
        );
        let clear = MaintenanceLocks { backup: false, vacuum: false, reindex: false, migrate: false };
        let index = vacuum_snapshot(&[], &docs, true, &clear).unwrap();
        assert_eq!(index.unicode61.len(), 1);
        assert_eq!(index.unicode61[0].id, "pay");
        assert_eq!(index.trigram[0].id, "pay");
    }
}
