use std::path::Path;
use std::str::FromStr;

use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{Connection, Row, SqliteConnection};

use crate::{assert_quiescent, SnapshotError};

pub struct Store {
    conn: SqliteConnection,
    blockers: Vec<String>,
}

impl Store {
    pub async fn open_file(path: &Path) -> Result<Self, SnapshotError> {
        if path.exists() {
            return Err(SnapshotError::Database("数据库文件已存在".to_string()));
        }
        let text = path.to_str().ok_or_else(|| SnapshotError::Database("路径不是 UTF-8".to_string()))?;
        let options = SqliteConnectOptions::from_str(&format!("sqlite:{text}"))
            .map_err(db)?
            .create_if_missing(true);
        let mut conn = SqliteConnection::connect_with(&options).await.map_err(db)?;
        migrate(&mut conn).await?;
        Ok(Self { conn, blockers: Vec::new() })
    }

    pub async fn open_existing(path: &Path) -> Result<Self, SnapshotError> {
        if !path.exists() {
            return Err(SnapshotError::Database("数据库文件不存在".to_string()));
        }
        let text = path.to_str().ok_or_else(|| SnapshotError::Database("路径不是 UTF-8".to_string()))?;
        let options = SqliteConnectOptions::from_str(&format!("sqlite:{text}")).map_err(db)?;
        let mut conn = SqliteConnection::connect_with(&options).await.map_err(db)?;
        migrate(&mut conn).await?;
        Ok(Self { conn, blockers: Vec::new() })
    }

    pub async fn schema_version(&mut self) -> Result<i64, SnapshotError> {
        sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) FROM schema_migrations")
            .fetch_one(&mut self.conn)
            .await
            .map_err(db)
    }

    pub fn set_blockers(&mut self, active: &[&str]) {
        self.blockers = active.iter().map(|item| (*item).to_string()).collect();
    }

    pub async fn replace_docs(&mut self, docs: &[(&str, &str, &str)]) -> Result<(), SnapshotError> {
        sqlx::query("DELETE FROM objects").execute(&mut self.conn).await.map_err(db)?;
        let mut rows: Vec<_> = docs.to_vec();
        rows.sort_by(|left, right| left.0.cmp(right.0));
        for (index, (id, title, body)) in rows.into_iter().enumerate() {
            sqlx::query("INSERT INTO objects (rowid, object_id, title, body) VALUES (?, ?, ?, ?)")
                .bind((index as i64) + 1)
                .bind(id)
                .bind(title)
                .bind(body)
                .execute(&mut self.conn)
                .await
                .map_err(db)?;
        }
        rebuild_fts(&mut self.conn).await
    }

    pub async fn snapshot_to(&mut self, dest: &Path) -> Result<(), SnapshotError> {
        let active: Vec<&str> = self.blockers.iter().map(String::as_str).collect();
        assert_quiescent(&active)?;
        if dest.exists() {
            return Err(SnapshotError::Database("快照文件已存在".to_string()));
        }
        let path = dest.to_str().ok_or_else(|| SnapshotError::Database("路径不是 UTF-8".to_string()))?;
        if path.contains('\'') {
            return Err(SnapshotError::Database("路径含有非法引号".to_string()));
        }
        let statement = format!("VACUUM INTO '{path}'");
        sqlx::query(sqlx::AssertSqlSafe(statement))
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        check_snapshot(dest).await
    }
}

const MIGRATION_1: [&str; 3] = [
    "CREATE TABLE objects (
        rowid INTEGER PRIMARY KEY,
        object_id TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        body TEXT NOT NULL
    )",
    "CREATE VIRTUAL TABLE fts_title USING fts5(
        title,
        content='objects',
        content_rowid='rowid',
        tokenize='unicode61'
    )",
    "CREATE VIRTUAL TABLE fts_body USING fts5(
        body,
        content='objects',
        content_rowid='rowid',
        tokenize='trigram'
    )",
];

const MIGRATION_2: [&str; 1] = ["ALTER TABLE objects ADD COLUMN revision INTEGER NOT NULL DEFAULT 0"];

const MIGRATION_3: [&str; 4] = [
    "ALTER TABLE objects ADD COLUMN kind TEXT NOT NULL DEFAULT 'Document'",
    "ALTER TABLE objects ADD COLUMN byte_size INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE objects ADD COLUMN sampled_hash TEXT",
    "ALTER TABLE objects ADD COLUMN integrity_hash TEXT",
];

const MIGRATION_4: [&str; 2] = [
    "CREATE TABLE grants (
        grant_id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        epoch INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    )",
    "CREATE TABLE audit_events (
        id INTEGER PRIMARY KEY,
        grant_id TEXT NOT NULL,
        action TEXT NOT NULL,
        accepted INTEGER NOT NULL,
        at_ms INTEGER NOT NULL
    )",
];

const MIGRATION_5: [&str; 1] = [
    "CREATE TABLE workflow_runs (
        run_id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        digest TEXT NOT NULL,
        status TEXT NOT NULL
    )",
];

const MIGRATIONS: [&'static [&'static str]; 5] = [
    &MIGRATION_1,
    &MIGRATION_2,
    &MIGRATION_3,
    &MIGRATION_4,
    &MIGRATION_5,
];

async fn migrate(conn: &mut SqliteConnection) -> Result<(), SnapshotError> {
    sqlx::query("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)")
        .execute(&mut *conn)
        .await
        .map_err(db)?;
    let current: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) FROM schema_migrations")
        .fetch_one(&mut *conn)
        .await
        .map_err(db)?;
    let latest = MIGRATIONS.len() as i64;
    if current > latest {
        return Err(SnapshotError::Database("数据库版本过新".to_string()));
    }
    for (index, statements) in MIGRATIONS.iter().enumerate() {
        let version = (index as i64) + 1;
        if current >= version {
            continue;
        }
        for statement in statements.iter().copied() {
            sqlx::query(statement).execute(&mut *conn).await.map_err(db)?;
        }
        sqlx::query("INSERT INTO schema_migrations (version) VALUES (?)")
            .bind(version)
            .execute(&mut *conn)
            .await
            .map_err(db)?;
    }
    Ok(())
}

async fn rebuild_fts(conn: &mut SqliteConnection) -> Result<(), SnapshotError> {
    sqlx::query("INSERT INTO fts_title(fts_title) VALUES('rebuild')")
        .execute(&mut *conn)
        .await
        .map_err(db)?;
    sqlx::query("INSERT INTO fts_body(fts_body) VALUES('rebuild')")
        .execute(&mut *conn)
        .await
        .map_err(db)?;
    Ok(())
}

pub async fn check_snapshot(path: &Path) -> Result<(), SnapshotError> {
    let text = path.to_str().ok_or_else(|| SnapshotError::Database("路径不是 UTF-8".to_string()))?;
    let options = SqliteConnectOptions::from_str(&format!("sqlite:{text}")).map_err(db)?;
    let mut conn = SqliteConnection::connect_with(&options).await.map_err(db)?;
    let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_one(&mut conn)
        .await
        .map_err(db)?;
    if integrity != "ok" {
        return Err(SnapshotError::Integrity);
    }
    rebuild_fts(&mut conn).await?;
    let rows = sqlx::query(
        "SELECT o.rowid, o.object_id, t.rowid, b.rowid
         FROM objects o
         LEFT JOIN fts_title t ON t.rowid = o.rowid
         LEFT JOIN fts_body b ON b.rowid = o.rowid
         ORDER BY o.rowid",
    )
    .fetch_all(&mut conn)
    .await
    .map_err(db)?;
    if rows.is_empty() {
        return Err(SnapshotError::Misaligned { id: String::new() });
    }
    for row in rows {
        let object_rowid: i64 = row.try_get(0).map_err(db)?;
        let id: String = row.try_get(1).map_err(db)?;
        let title_rowid: Option<i64> = row.try_get(2).map_err(db)?;
        let body_rowid: Option<i64> = row.try_get(3).map_err(db)?;
        if title_rowid != Some(object_rowid) || body_rowid != Some(object_rowid) {
            return Err(SnapshotError::Misaligned { id });
        }
    }
    Ok(())
}

fn db(err: impl std::fmt::Display) -> SnapshotError {
    SnapshotError::Database(err.to_string())
}

#[cfg(test)]
mod tests {
    use std::time::{SystemTime, UNIX_EPOCH};

    use super::*;
    use crate::SnapshotError;

    fn dest(name: &str) -> std::path::PathBuf {
        let tick = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("evosim-{name}-{tick}.sqlite"))
    }

    #[tokio::test]
    async fn vacuum_writes_an_aligned_snapshot() {
        let source = dest("src");
        let mut store = Store::open_file(&source).await.unwrap();
        store
            .replace_docs(&[("pay", "支付", "支付网关"), ("order", "订单", "订单服务")])
            .await
            .unwrap();
        let path = dest("snap");
        store.snapshot_to(&path).await.unwrap();
        check_snapshot(&path).await.unwrap();
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(&source);
    }

    #[tokio::test]
    async fn an_active_blocker_does_not_create_a_file() {
        let source = dest("src");
        let mut store = Store::open_file(&source).await.unwrap();
        store.replace_docs(&[("pay", "支付", "支付网关")]).await.unwrap();
        store.set_blockers(&["agent_run"]);
        let path = dest("snap");
        let error = store.snapshot_to(&path).await.unwrap_err();
        assert_eq!(error, SnapshotError::Active("agent_run".into()));
        assert!(!path.exists());
        let _ = std::fs::remove_file(&source);
    }

    #[tokio::test]
    async fn migrations_apply_once_and_reject_a_newer_database() {
        let path = dest("mig");
        let mut store = Store::open_file(&path).await.unwrap();
        assert_eq!(store.schema_version().await.unwrap(), 5);
        drop(store);
        let mut again = Store::open_existing(&path).await.unwrap();
        assert_eq!(again.schema_version().await.unwrap(), 5);
        drop(again);
        let options = SqliteConnectOptions::from_str(&format!("sqlite:{}", path.display())).unwrap();
        let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
        sqlx::query("INSERT INTO schema_migrations (version) VALUES (99)")
            .execute(&mut conn)
            .await
            .unwrap();
        drop(conn);
        match Store::open_existing(&path).await {
            Err(error) => assert_eq!(error, SnapshotError::Database("数据库版本过新".into())),
            Ok(_) => panic!("newer database was opened"),
        }
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn a_version_two_database_keeps_its_rows() {
        let path = dest("old");
        let options = SqliteConnectOptions::from_str(&format!("sqlite:{}", path.display()))
            .unwrap()
            .create_if_missing(true);
        let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
        for statement in MIGRATION_1.iter().chain(MIGRATION_2.iter()).copied() {
            sqlx::query(statement).execute(&mut conn).await.unwrap();
        }
        sqlx::query("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY)")
            .execute(&mut conn)
            .await
            .unwrap();
        sqlx::query("INSERT INTO schema_migrations (version) VALUES (1), (2)")
            .execute(&mut conn)
            .await
            .unwrap();
        sqlx::query("INSERT INTO objects (rowid, object_id, title, body, revision) VALUES (1, 'pay', '支付', '支付网关', 4)")
            .execute(&mut conn)
            .await
            .unwrap();
        drop(conn);

        let mut store = Store::open_existing(&path).await.unwrap();
        assert_eq!(store.schema_version().await.unwrap(), 5);
        let row: (String, i64, String) = sqlx::query_as("SELECT title, revision, kind FROM objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(row, ("支付".into(), 4, "Document".into()));
        let tables: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE name IN ('grants', 'audit_events', 'workflow_runs')",
        )
        .fetch_one(&mut store.conn)
        .await
        .unwrap();
        assert_eq!(tables, 3);
        drop(store);
        let _ = std::fs::remove_file(&path);
    }
}
