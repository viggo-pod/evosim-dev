use std::path::Path;
#[cfg(test)]
use std::str::FromStr;

use evosim_auth::{authorize_write, OpAuth, Role, WriteDeny};
use evosim_content_id::identity_from_bytes;
use evosim_fs_guard::protection_reason;
use evosim_judge::{judge_t1, judge_t3, Subject, Verdict};
use evosim_ontology::{apply_close_gap, OntologyObject};
use evosim_vector_index::{IndexError, LanceStore};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{Connection, Row, SqliteConnection};

use crate::{assert_quiescent, SnapshotError};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredHit {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StoredJudgment {
    pub verdict: String,
    pub aggregate: f64,
    pub note: String,
    pub winner_id: Option<String>,
}

pub struct Store {
    conn: SqliteConnection,
    blockers: Vec<String>,
    lance: LanceStore,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContentIdentity {
    pub kind: String,
    pub byte_size: i64,
    pub sampled_hash: String,
    pub integrity_hash: String,
}

impl Store {
    pub async fn open_file(path: &Path) -> Result<Self, SnapshotError> {
        reject_symlink_database(path)?;
        if path.exists() {
            return Err(SnapshotError::Database("数据库文件已存在".to_string()));
        }
        let options = SqliteConnectOptions::new().filename(path).create_if_missing(true);
        let mut conn = SqliteConnection::connect_with(&options).await.map_err(db)?;
        migrate(&mut conn).await?;
        let lance = open_lance(path).await?;
        Ok(Self { conn, blockers: Vec::new(), lance })
    }

    pub async fn open_existing(path: &Path) -> Result<Self, SnapshotError> {
        reject_symlink_database(path)?;
        if !path.exists() {
            return Err(SnapshotError::Database("数据库文件不存在".to_string()));
        }
        let options = SqliteConnectOptions::new().filename(path);
        let mut conn = SqliteConnection::connect_with(&options).await.map_err(db)?;
        migrate(&mut conn).await?;
        let lance = open_lance(path).await?;
        Ok(Self { conn, blockers: Vec::new(), lance })
    }

    pub async fn schema_version(&mut self) -> Result<i64, SnapshotError> {
        sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) FROM schema_migrations")
            .fetch_one(&mut self.conn)
            .await
            .map_err(db)
    }

    pub async fn set_identity(&mut self, object_id: &str, identity: &ContentIdentity) -> Result<(), SnapshotError> {
        let updated = sqlx::query(
            "UPDATE objects SET kind = ?, byte_size = ?, sampled_hash = ?, integrity_hash = ? WHERE object_id = ?",
        )
        .bind(&identity.kind)
        .bind(identity.byte_size)
        .bind(&identity.sampled_hash)
        .bind(&identity.integrity_hash)
        .bind(object_id)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        if updated.rows_affected() != 1 {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        }
        Ok(())
    }

    pub async fn identity(&mut self, object_id: &str) -> Result<Option<ContentIdentity>, SnapshotError> {
        let row = sqlx::query(
            "SELECT kind, byte_size, sampled_hash, integrity_hash FROM objects WHERE object_id = ?",
        )
        .bind(object_id)
        .fetch_optional(&mut self.conn)
        .await
        .map_err(db)?;
        let Some(row) = row else { return Ok(None) };
        Ok(Some(ContentIdentity {
            kind: row.try_get(0).map_err(db)?,
            byte_size: row.try_get(1).map_err(db)?,
            sampled_hash: row.try_get::<Option<String>, _>(2).map_err(db)?.unwrap_or_default(),
            integrity_hash: row.try_get::<Option<String>, _>(3).map_err(db)?.unwrap_or_default(),
        }))
    }

    pub async fn save_grant(&mut self, grant_id: &str, role: &str, epoch: i64, expires_at: i64) -> Result<(), SnapshotError> {
        sqlx::query(
            "INSERT INTO grants (grant_id, role, epoch, expires_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(grant_id) DO UPDATE SET role = excluded.role, epoch = excluded.epoch, expires_at = excluded.expires_at",
        )
        .bind(grant_id)
        .bind(role)
        .bind(epoch)
        .bind(expires_at)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        Ok(())
    }

    pub async fn commit_revision(
        &mut self,
        object_id: &str,
        revision: i64,
        grant_id: &str,
        at_ms: i64,
    ) -> Result<(), SnapshotError> {
        self.commit_authorized(object_id, revision, grant_id, OpAuth::Full, true, at_ms).await
    }

    pub async fn commit_authorized(
        &mut self,
        object_id: &str,
        revision: i64,
        grant_id: &str,
        op: OpAuth,
        confirmed: bool,
        at_ms: i64,
    ) -> Result<(), SnapshotError> {
        if grant_id.trim().is_empty() {
            return Err(SnapshotError::Database("审计落盘失败，请求被拒绝。".into()));
        }
        let mut tx = self.conn.begin().await.map_err(db)?;
        let role: Option<String> = sqlx::query_scalar(
            "SELECT role FROM grants WHERE grant_id = ? AND expires_at > ?",
        )
        .bind(grant_id)
        .bind(at_ms)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?;
        let denial = match role {
            Some(name) => authorize_write(parse_role(&name), op, true, confirmed).err().map(deny_reason),
            None => Some("授权不存在或已过期。"),
        };
        let object_exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM objects WHERE object_id = ? AND revision < ?")
            .bind(object_id)
            .bind(revision)
            .fetch_one(&mut *tx)
            .await
            .map_err(db)?;
        let accepted = i64::from(denial.is_none() && object_exists == 1);
        sqlx::query("INSERT INTO audit_events (grant_id, action, accepted, at_ms) VALUES (?, 'commit', ?, ?)")
            .bind(grant_id)
            .bind(accepted)
            .bind(at_ms)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        if accepted == 1 {
            sqlx::query("UPDATE objects SET revision = ? WHERE object_id = ?")
                .bind(revision)
                .bind(object_id)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        tx.commit().await.map_err(db)?;
        if accepted == 0 {
            return Err(SnapshotError::Database(denial.unwrap_or("对象不存在或版本已过期。").into()));
        }
        Ok(())
    }

    pub async fn save_run(&mut self, run_id: &str, key: &str, digest: &str, status: &str) -> Result<bool, SnapshotError> {
        let existing: Option<(String,)> = sqlx::query_as("SELECT digest FROM workflow_runs WHERE idempotency_key = ?")
            .bind(key)
            .fetch_optional(&mut self.conn)
            .await
            .map_err(db)?;
        if let Some((found,)) = existing {
            return if found == digest { Ok(true) } else { Err(SnapshotError::Database("摘要不一致".to_string())) };
        }
        sqlx::query("INSERT INTO workflow_runs (run_id, idempotency_key, digest, status) VALUES (?, ?, ?, ?)")
            .bind(run_id)
            .bind(key)
            .bind(digest)
            .bind(status)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        Ok(false)
    }

    pub async fn workflow_state(&mut self, id: &str) -> Result<Option<(String, String, i64)>, SnapshotError> {
        sqlx::query_as("SELECT plan, outputs, revision FROM local_workflows WHERE id = ?")
            .bind(id).fetch_optional(&mut self.conn).await.map_err(db)
    }

    // 首次写入和断点推进均在单个 SQL 语句内校验，避免不同进程覆盖已有结果。
    pub async fn checkpoint_step(&mut self, id: &str, plan: &str, outputs: &str, revision: i64) -> Result<bool, SnapshotError> {
        let result = if revision == 0 {
            sqlx::query("INSERT INTO local_workflows VALUES (?, ?, ?, 1) ON CONFLICT(id) DO NOTHING")
                .bind(id).bind(plan).bind(outputs).execute(&mut self.conn).await
        } else {
            sqlx::query("UPDATE local_workflows SET outputs = ?, revision = revision+1 WHERE id = ? AND revision = ? AND plan = ?")
                .bind(outputs).bind(id).bind(revision).bind(plan).execute(&mut self.conn).await
        }.map_err(db)?;
        Ok(result.rows_affected() == 1)
    }

    pub async fn save_compiled_run(
        &mut self,
        run_id: &str,
        key: &str,
        digest: &str,
        order: &[String],
    ) -> Result<bool, SnapshotError> {
        let existing: Option<(String, String)> = sqlx::query_as(
            "SELECT run_id, digest FROM workflow_runs WHERE idempotency_key = ?",
        )
        .bind(key)
        .fetch_optional(&mut self.conn)
        .await
        .map_err(db)?;
        if let Some((saved_id, found)) = existing {
            let steps = self.step_rows(&saved_id).await?;
            if found != digest || !steps.iter().map(|(_, id, _)| id).eq(order.iter()) {
                return Err(SnapshotError::Database("摘要不一致".into()));
            }
            return Ok(true);
        }
        let mut tx = self.conn.begin().await.map_err(db)?;
        sqlx::query("INSERT INTO workflow_runs (run_id, idempotency_key, digest, status) VALUES (?, ?, ?, 'pending')")
            .bind(run_id)
            .bind(key)
            .bind(digest)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        for (position, step_id) in order.iter().enumerate() {
            sqlx::query("INSERT INTO workflow_steps (run_id, position, step_id, status) VALUES (?, ?, ?, 'pending')")
                .bind(run_id)
                .bind(position as i64)
                .bind(step_id)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        tx.commit().await.map_err(db)?;
        Ok(false)
    }

    pub async fn interrupt_run(&mut self, key: &str, after_id: &str) -> Result<(), SnapshotError> {
        let Some(run_id) = self.run_id_for(key).await? else {
            return Err(SnapshotError::Database("没有这个运行".to_string()));
        };
        let steps = self.step_rows(&run_id).await?;
        let Some(index) = steps.iter().position(|(_, step_id, _)| step_id == after_id) else {
            return Err(SnapshotError::Database("没有这个步骤".into()));
        };
        if steps.get(index + 1).is_some_and(|(_, _, status)| status == "success") {
            return Ok(());
        }
        let mut tx = self.conn.begin().await.map_err(db)?;
        for (position, _, _) in steps.iter().take(index + 1) {
            sqlx::query("UPDATE workflow_steps SET status = 'success' WHERE run_id = ? AND position = ?")
                .bind(&run_id)
                .bind(position)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        if let Some((position, _, _)) = steps.get(index + 1) {
            sqlx::query("UPDATE workflow_steps SET status = 'failed' WHERE run_id = ? AND position = ?")
                .bind(&run_id)
                .bind(position)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        sqlx::query("UPDATE workflow_runs SET status = ? WHERE run_id = ?")
            .bind(if index + 1 == steps.len() { "success" } else { "interrupted" })
            .bind(&run_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        tx.commit().await.map_err(db)?;
        Ok(())
    }

    pub async fn resume_run(&mut self, key: &str) -> Result<Vec<String>, SnapshotError> {
        let Some(run_id) = self.run_id_for(key).await? else {
            return Err(SnapshotError::Database("没有这个运行".to_string()));
        };
        let steps = self.step_rows(&run_id).await?;
        let mut ran = Vec::new();
        let mut tx = self.conn.begin().await.map_err(db)?;
        for (position, step_id, status) in &steps {
            if status == "success" {
                continue;
            }
            sqlx::query("UPDATE workflow_steps SET status = 'success' WHERE run_id = ? AND position = ?")
                .bind(&run_id)
                .bind(position)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            ran.push(step_id.clone());
        }
        sqlx::query("UPDATE workflow_runs SET status = 'success' WHERE run_id = ?")
            .bind(&run_id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        tx.commit().await.map_err(db)?;
        Ok(ran)
    }

    async fn run_id_for(&mut self, key: &str) -> Result<Option<String>, SnapshotError> {
        sqlx::query_scalar("SELECT run_id FROM workflow_runs WHERE idempotency_key = ?")
            .bind(key)
            .fetch_optional(&mut self.conn)
            .await
            .map_err(db)
    }

    async fn step_rows(&mut self, run_id: &str) -> Result<Vec<(i64, String, String)>, SnapshotError> {
        let rows = sqlx::query("SELECT position, step_id, status FROM workflow_steps WHERE run_id = ? ORDER BY position")
            .bind(run_id)
            .fetch_all(&mut self.conn)
            .await
            .map_err(db)?;
        let mut steps = Vec::with_capacity(rows.len());
        for row in rows {
            steps.push((row.try_get(0).map_err(db)?, row.try_get(1).map_err(db)?, row.try_get(2).map_err(db)?));
        }
        Ok(steps)
    }

    pub async fn set_subject(
        &mut self,
        object_id: &str,
        summary: &str,
        source: Option<&str>,
        targets: &[&str],
    ) -> Result<(), SnapshotError> {
        let updated = sqlx::query("UPDATE objects SET summary = ?, source = ? WHERE object_id = ?")
            .bind(summary)
            .bind(source)
            .bind(object_id)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        if updated.rows_affected() != 1 {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        }
        sqlx::query("DELETE FROM relations WHERE from_id = ?")
            .bind(object_id)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        for target in targets {
            sqlx::query("INSERT INTO relations (from_id, to_id) VALUES (?, ?)")
                .bind(object_id)
                .bind(*target)
                .execute(&mut self.conn)
                .await
                .map_err(db)?;
        }
        Ok(())
    }

    pub async fn judge_saved(&mut self, object_id: &str) -> Result<StoredJudgment, SnapshotError> {
        let subjects = self.subjects().await?;
        if !subjects.iter().any(|item| item.id == object_id) {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        }
        let subject = subjects.iter().find(|item| item.id == object_id).expect("刚确认过对象存在");
        let judgment = judge_t1(subject, &subjects);
        let verdict = match judgment.verdict {
            Verdict::Passed => "passed",
            Verdict::PassedWithWarnings => "warning",
            Verdict::Failed => "failed",
        };
        sqlx::query("INSERT INTO judgments (object_id, kind, aggregate, verdict, note) VALUES (?, 'T1', ?, ?, ?)")
            .bind(object_id)
            .bind(judgment.aggregate)
            .bind(verdict)
            .bind(&judgment.note)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        Ok(StoredJudgment {
            verdict: verdict.to_string(),
            aggregate: judgment.aggregate,
            note: judgment.note,
            winner_id: None,
        })
    }

    pub async fn judge_pair(&mut self, left_id: &str, right_id: &str) -> Result<StoredJudgment, SnapshotError> {
        if left_id == right_id {
            return Err(SnapshotError::Database("不能和自己比".to_string()));
        }
        let subjects = self.subjects().await?;
        let Some(left) = subjects.iter().find(|item| item.id == left_id).cloned() else {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        };
        let Some(right) = subjects.iter().find(|item| item.id == right_id).cloned() else {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        };
        let judgment = judge_t3(&left, &right, &subjects);
        let verdict = match judgment.verdict {
            Verdict::Passed => "passed",
            Verdict::PassedWithWarnings => "warning",
            Verdict::Failed => "failed",
        };
        let winner_id = judgment.winner_id.clone();
        sqlx::query(
            "INSERT INTO judgments (object_id, kind, aggregate, verdict, note, winner_id) VALUES (?, 'T3', ?, ?, ?, ?)",
        )
        .bind(left_id)
        .bind(judgment.aggregate)
        .bind(verdict)
        .bind(&judgment.note)
        .bind(&winner_id)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        Ok(StoredJudgment {
            verdict: verdict.to_string(),
            aggregate: judgment.aggregate,
            note: judgment.note,
            winner_id,
        })
    }

    pub async fn upsert_vector(&mut self, object_id: &str, vector: &[f32]) -> Result<(), SnapshotError> {
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM objects WHERE object_id = ?")
            .bind(object_id)
            .fetch_one(&mut self.conn)
            .await
            .map_err(db)?;
        if exists != 1 {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        }
        let encoded = serde_json::to_string(vector).map_err(|_| SnapshotError::Database("向量损坏".to_string()))?;
        sqlx::query(
            "INSERT INTO vectors (object_id, values_json) VALUES (?, ?)
             ON CONFLICT(object_id) DO UPDATE SET values_json = excluded.values_json",
        )
        .bind(object_id)
        .bind(encoded)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        self.lance.upsert(object_id, vector).await.map_err(index_reason)?;
        Ok(())
    }

    pub async fn search_vectors(&mut self, query: &[f32], k: usize) -> Result<Vec<(String, f32)>, SnapshotError> {
        let hits = self.lance.search(query, k).await.map_err(index_reason)?;
        Ok(hits.into_iter().map(|hit| (hit.id, hit.score)).collect())
    }

    async fn subjects(&mut self) -> Result<Vec<Subject>, SnapshotError> {
        let rows = sqlx::query("SELECT object_id, title, summary, source FROM objects ORDER BY object_id")
            .fetch_all(&mut self.conn)
            .await
            .map_err(db)?;
        let links = sqlx::query("SELECT from_id, to_id FROM relations")
            .fetch_all(&mut self.conn)
            .await
            .map_err(db)?;
        let mut targets: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
        for link in links {
            let from_id: String = link.try_get(0).map_err(db)?;
            let to_id: String = link.try_get(1).map_err(db)?;
            targets.entry(from_id).or_default().push(to_id);
        }
        let mut subjects = Vec::with_capacity(rows.len());
        for row in rows {
            let id: String = row.try_get(0).map_err(db)?;
            subjects.push(Subject {
                title: row.try_get(1).map_err(db)?,
                summary: row.try_get(2).map_err(db)?,
                source: row.try_get(3).map_err(db)?,
                targets: targets.remove(&id).unwrap_or_default(),
                id,
            });
        }
        Ok(subjects)
    }

    pub async fn bind_file(&mut self, object_id: &str, path: &str, bytes: &[u8]) -> Result<(), SnapshotError> {
        if let Some(reason) = protection_reason(path) {
            return Err(SnapshotError::Database(reason));
        }
        let identity = identity_from_bytes(path, bytes).map_err(|_| SnapshotError::Database("空文件".to_string()))?;
        self.set_identity(
            object_id,
            &ContentIdentity {
                kind: identity.kind.as_str().to_string(),
                byte_size: identity.size as i64,
                sampled_hash: identity.sampled_hash,
                integrity_hash: identity.integrity_hash,
            },
        )
        .await
    }

    pub async fn search_text(&mut self, query: &str) -> Result<Vec<StoredHit>, SnapshotError> {
        let query = query.trim();
        if query.is_empty() {
            return Ok(Vec::new());
        }
        // 正文按字面短语匹配，标题独立检索，避免正文命中时丢失标题结果。
        if query.chars().count() >= 3 {
            let phrase = format!("\"{}\"", query.replace('"', "\"\""));
            let rows = sqlx::query(
                r"SELECT object_id, title FROM objects WHERE title LIKE ? ESCAPE '\'
                 UNION
                 SELECT o.object_id, o.title FROM fts_body
                 JOIN objects o ON o.rowid = fts_body.rowid
                 WHERE fts_body MATCH ? ORDER BY 1",
            )
            .bind(like_pattern(query))
            .bind(phrase)
            .fetch_all(&mut self.conn)
            .await
            .map_err(db)?;
            return rows_to_hits(rows);
        }
        let pattern = like_pattern(query);
        let rows = sqlx::query(
            "SELECT object_id, title FROM objects
             WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\'
             ORDER BY object_id",
        )
        .bind(&pattern)
        .bind(&pattern)
        .fetch_all(&mut self.conn)
        .await
        .map_err(db)?;
        rows_to_hits(rows)
    }

    pub fn set_blockers(&mut self, active: &[&str]) {
        self.blockers = active.iter().map(|item| (*item).to_string()).collect();
    }

    pub async fn replace_docs(&mut self, docs: &[(&str, &str, &str)]) -> Result<(), SnapshotError> {
        let mut tx = self.conn.begin().await.map_err(db)?;
        sqlx::query("DELETE FROM objects").execute(&mut *tx).await.map_err(db)?;
        let mut rows: Vec<_> = docs.to_vec();
        rows.sort_by(|left, right| left.0.cmp(right.0));
        for (index, (id, title, body)) in rows.into_iter().enumerate() {
            sqlx::query("INSERT INTO objects (rowid, object_id, title, body) VALUES (?, ?, ?, ?)")
                .bind((index as i64) + 1)
                .bind(id)
                .bind(title)
                .bind(body)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        rebuild_fts(&mut tx).await?;
        tx.commit().await.map_err(db)
    }

    pub async fn snapshot_to(&mut self, dest: &Path) -> Result<(), SnapshotError> {
        let active: Vec<&str> = self.blockers.iter().map(String::as_str).collect();
        assert_quiescent(&active)?;
        reject_symlink_database(dest)?;
        if dest.exists() {
            return Err(SnapshotError::Database("快照文件已存在".to_string()));
        }
        let path = dest.to_str().ok_or_else(|| SnapshotError::Database("路径不是 UTF-8".to_string()))?;
        sqlx::query("VACUUM INTO ?")
            .bind(path)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        check_snapshot(dest).await
    }

    pub async fn save_ontology(
        &mut self,
        object_id: &str,
        object_type: &str,
        domain: &str,
        title: &str,
        properties_json: &str,
        source_path: Option<&str>,
        integrity_hash: Option<&str>,
        access: &str,
    ) -> Result<(), SnapshotError> {
        sqlx::query(
            "INSERT INTO ontology_objects (
                object_id, object_type, domain, title, properties_json, source_path, integrity_hash, access
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(object_id) DO UPDATE SET
                object_type = excluded.object_type,
                domain = excluded.domain,
                title = excluded.title,
                properties_json = excluded.properties_json,
                source_path = excluded.source_path,
                integrity_hash = excluded.integrity_hash,
                access = excluded.access",
        )
        .bind(object_id)
        .bind(object_type)
        .bind(domain)
        .bind(title)
        .bind(properties_json)
        .bind(source_path)
        .bind(integrity_hash)
        .bind(access)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        Ok(())
    }

    /// Writes assignedTo, priority, and dueDate onto the stored ontology object.
    pub async fn close_gap_object(
        &mut self,
        object_id: &str,
        assigned_to: &str,
        priority: &str,
        due_date: &str,
    ) -> Result<String, SnapshotError> {
        let row = sqlx::query(
            "SELECT object_type, domain, title, properties_json, source_path, integrity_hash, access
             FROM ontology_objects WHERE object_id = ?",
        )
        .bind(object_id)
        .fetch_optional(&mut self.conn)
        .await
        .map_err(db)?;
        let Some(row) = row else {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        };
        let object_type: String = row.try_get(0).map_err(db)?;
        let domain: String = row.try_get(1).map_err(db)?;
        let title: String = row.try_get(2).map_err(db)?;
        let properties_json: String = row.try_get(3).map_err(db)?;
        let source_path: Option<String> = row.try_get(4).map_err(db)?;
        let integrity_hash: Option<String> = row.try_get(5).map_err(db)?;
        let access: String = row.try_get(6).map_err(db)?;
        let parsed: serde_json::Value = serde_json::from_str(&properties_json)
            .map_err(|_| SnapshotError::Database("本体属性不是对象".to_string()))?;
        let Some(map) = parsed.as_object() else {
            return Err(SnapshotError::Database("本体属性不是对象".to_string()));
        };
        let mut properties = Vec::new();
        for (key, value) in map {
            let text = match value {
                serde_json::Value::String(text) => text.clone(),
                other => other.to_string(),
            };
            properties.push((key.clone(), text));
        }
        let mut object = OntologyObject {
            id: object_id.to_string(),
            object_type,
            domain,
            title,
            properties,
            relations: Vec::new(),
            source_path,
            integrity_hash,
            access,
        };
        apply_close_gap(&mut object, assigned_to, priority, due_date)
            .map_err(|reason| SnapshotError::Database(reason.to_string()))?;
        let mut written = serde_json::Map::new();
        for (key, value) in object.properties {
            written.insert(key, serde_json::Value::String(value));
        }
        let encoded = serde_json::Value::Object(written).to_string();
        sqlx::query("UPDATE ontology_objects SET properties_json = ? WHERE object_id = ?")
            .bind(&encoded)
            .bind(object_id)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        Ok(encoded)
    }

    pub async fn link_ontology(&mut self, from_id: &str, kind: &str, to_id: &str) -> Result<(), SnapshotError> {
        const KINDS: &[&str] = &[
            "related",
            "depends-on",
            "implements",
            "cites",
            "part-of",
            "derived-from",
            "same-as",
            "contradicts",
            "supports",
            "supersedes",
        ];
        if !KINDS.contains(&kind) {
            return Err(SnapshotError::Database("关系类型不存在".to_string()));
        }
        sqlx::query(
            "INSERT INTO relations (from_id, to_id, kind) VALUES (?, ?, ?)
             ON CONFLICT(from_id, to_id) DO UPDATE SET kind = excluded.kind",
        )
        .bind(from_id)
        .bind(to_id)
        .bind(kind)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        Ok(())
    }

    pub async fn rebind_ontology(&mut self, object_id: &str, new_path: &str, new_hash: &str) -> Result<(), SnapshotError> {
        let row = sqlx::query("SELECT integrity_hash FROM ontology_objects WHERE object_id = ?")
            .bind(object_id)
            .fetch_optional(&mut self.conn)
            .await
            .map_err(db)?;
        let Some(row) = row else {
            return Err(SnapshotError::Database("对象不存在".to_string()));
        };
        let stored_hash: Option<String> = row.try_get(0).map_err(db)?;
        if stored_hash.as_deref().is_some_and(|stored| stored != new_hash) {
            return Err(SnapshotError::Database("哈希不一致".to_string()));
        }
        sqlx::query("UPDATE ontology_objects SET source_path = ?, integrity_hash = ? WHERE object_id = ?")
            .bind(new_path)
            .bind(new_hash)
            .bind(object_id)
            .execute(&mut self.conn)
            .await
            .map_err(db)?;
        Ok(())
    }

    pub async fn save_session(&mut self, session_id: &str, tabs_json: &str, active_tab: &str) -> Result<(), SnapshotError> {
        if session_id.is_empty() {
            return Err(SnapshotError::Database("会话缺少标识".to_string()));
        }
        sqlx::query(
            "INSERT INTO workspace_sessions (session_id, tabs_json, active_tab) VALUES (?, ?, ?)
             ON CONFLICT(session_id) DO UPDATE SET tabs_json = excluded.tabs_json, active_tab = excluded.active_tab",
        )
        .bind(session_id)
        .bind(tabs_json)
        .bind(active_tab)
        .execute(&mut self.conn)
        .await
        .map_err(db)?;
        Ok(())
    }

    pub async fn load_session(&mut self, session_id: &str) -> Result<Option<(String, String)>, SnapshotError> {
        if session_id.is_empty() {
            return Err(SnapshotError::Database("会话缺少标识".to_string()));
        }
        let row = sqlx::query("SELECT tabs_json, active_tab FROM workspace_sessions WHERE session_id = ?")
            .bind(session_id)
            .fetch_optional(&mut self.conn)
            .await
            .map_err(db)?;
        let Some(row) = row else { return Ok(None) };
        Ok(Some((row.try_get(0).map_err(db)?, row.try_get(1).map_err(db)?)))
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

const MIGRATION_6: [&str; 1] = [
    "CREATE TABLE workflow_steps (
        run_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        step_id TEXT NOT NULL,
        status TEXT NOT NULL,
        PRIMARY KEY (run_id, position)
    )",
];

const MIGRATION_7: [&str; 4] = [
    "ALTER TABLE objects ADD COLUMN summary TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE objects ADD COLUMN source TEXT",
    "CREATE TABLE relations (from_id TEXT NOT NULL, to_id TEXT NOT NULL, PRIMARY KEY (from_id, to_id))",
    "CREATE TABLE judgments (
        id INTEGER PRIMARY KEY,
        object_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        aggregate REAL NOT NULL,
        verdict TEXT NOT NULL,
        note TEXT NOT NULL
    )",
];

const MIGRATION_8: [&str; 1] = ["ALTER TABLE judgments ADD COLUMN winner_id TEXT"];

const MIGRATION_9: [&str; 1] = [
    "CREATE TABLE vectors (object_id TEXT PRIMARY KEY, values_json TEXT NOT NULL)",
];

const MIGRATION_10: [&str; 2] = [
    "CREATE TABLE ontology_objects (
        object_id TEXT PRIMARY KEY,
        object_type TEXT NOT NULL,
        domain TEXT NOT NULL,
        title TEXT NOT NULL,
        properties_json TEXT NOT NULL,
        source_path TEXT,
        integrity_hash TEXT,
        access TEXT NOT NULL
    )",
    "ALTER TABLE relations ADD COLUMN kind TEXT NOT NULL DEFAULT 'related'",
];

const MIGRATION_11: [&str; 1] = [
    "CREATE TABLE workspace_sessions (session_id TEXT PRIMARY KEY, tabs_json TEXT NOT NULL, active_tab TEXT NOT NULL)",
];

const MIGRATIONS: [&'static [&'static str]; 12] = [
    &MIGRATION_1,
    &MIGRATION_2,
    &MIGRATION_3,
    &MIGRATION_4,
    &MIGRATION_5,
    &MIGRATION_6,
    &MIGRATION_7,
    &MIGRATION_8,
    &MIGRATION_9,
    &MIGRATION_10,
    &MIGRATION_11,
    &["CREATE TABLE local_workflows (id TEXT PRIMARY KEY, plan TEXT NOT NULL, outputs TEXT NOT NULL, revision INTEGER NOT NULL)"],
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
    reject_symlink_database(path)?;
    let options = SqliteConnectOptions::new().filename(path);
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

fn reject_symlink_database(path: &Path) -> Result<(), SnapshotError> {
    if path.symlink_metadata().is_ok_and(|meta| meta.file_type().is_symlink()) {
        return Err(SnapshotError::Database("拒绝符号链接数据库".into()));
    }
    Ok(())
}

fn like_pattern(query: &str) -> String {
    let mut pattern = String::from("%");
    for ch in query.chars() {
        if matches!(ch, '%' | '_' | '\\') {
            pattern.push('\\');
        }
        pattern.push(ch);
    }
    pattern.push('%');
    pattern
}

fn rows_to_hits(rows: Vec<sqlx::sqlite::SqliteRow>) -> Result<Vec<StoredHit>, SnapshotError> {
    let mut hits = Vec::with_capacity(rows.len());
    for row in rows {
        hits.push(StoredHit {
            id: row.try_get(0).map_err(db)?,
            title: row.try_get(1).map_err(db)?,
        });
    }
    Ok(hits)
}

fn parse_role(value: &str) -> Role {
    match value {
        "designer" => Role::Designer,
        "member" => Role::Member,
        "auditor" => Role::Auditor,
        "developer" => Role::Developer,
        "admin" => Role::Admin,
        _ => Role::Guest,
    }
}

fn deny_reason(deny: WriteDeny) -> &'static str {
    match deny {
        WriteDeny::AuditFailed => "审计落盘失败，请求被拒绝。",
        WriteDeny::Role => "当前角色不能写。",
        WriteDeny::PlanOnly => "仅规划档不允许写入。",
        WriteDeny::NeedsConfirm => "逐次确认档需要显式确认。",
    }
}

fn index_reason(error: IndexError) -> SnapshotError {
    match error {
        IndexError::Empty => SnapshotError::Database("向量不能是空的".to_string()),
        IndexError::Dimension { .. } => SnapshotError::Database("向量维度不一致".to_string()),
        IndexError::Store(message) => SnapshotError::Database(message),
    }
}

fn db(err: impl std::fmt::Display) -> SnapshotError {
    SnapshotError::Database(err.to_string())
}

fn lance_path(path: &Path) -> std::path::PathBuf {
    let mut owned = path.as_os_str().to_os_string();
    owned.push(".lance");
    std::path::PathBuf::from(owned)
}

async fn open_lance(path: &Path) -> Result<LanceStore, SnapshotError> {
    LanceStore::open(&lance_path(path)).await.map_err(SnapshotError::Database)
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
        let path = dest("snap's");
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
        assert_eq!(store.schema_version().await.unwrap(), 12);
        drop(store);
        let mut again = Store::open_existing(&path).await.unwrap();
        assert_eq!(again.schema_version().await.unwrap(), 12);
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
        assert_eq!(store.schema_version().await.unwrap(), 12);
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

    #[tokio::test]
    async fn identity_audit_and_runs_use_the_migrated_tables() {
        let path = dest("rows");
        let mut store = Store::open_file(&path).await.unwrap();
        store.replace_docs(&[("pay", "支付", "支付网关")]).await.unwrap();
        store
            .set_identity(
                "pay",
                &ContentIdentity {
                    kind: "Markdown".into(),
                    byte_size: 3,
                    sampled_hash: "abc".into(),
                    integrity_hash: "abc".into(),
                },
            )
            .await
            .unwrap();
        let stored = store.identity("pay").await.unwrap().unwrap();
        assert_eq!(stored.kind, "Markdown");
        assert_eq!(stored.integrity_hash, "abc");

        let before = store.commit_revision("pay", 2, "", 1).await.unwrap_err();
        assert_eq!(before, SnapshotError::Database("审计落盘失败，请求被拒绝。".into()));
        store.save_grant("dev", "developer", 1, 9).await.unwrap();
        store.commit_revision("pay", 2, "dev", 2).await.unwrap();
        let revision: i64 = sqlx::query_scalar("SELECT revision FROM objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(revision, 2);
        store.commit_revision("pay", 9, "stranger", 3).await.unwrap_err();
        let unchanged: i64 = sqlx::query_scalar("SELECT revision FROM objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(unchanged, 2);
        let rejected: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM audit_events WHERE accepted = 0")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(rejected, 1);

        assert!(!store.save_run("run:pay", "pay", "abc", "success").await.unwrap());
        assert!(store.save_run("run:pay", "pay", "abc", "success").await.unwrap());
        assert_eq!(
            store.save_run("run:other", "pay", "zzz", "success").await.unwrap_err(),
            SnapshotError::Database("摘要不一致".into())
        );
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn file_bytes_and_role_checks_go_through_the_store() {
        let path = dest("bind");
        let mut store = Store::open_file(&path).await.unwrap();
        store.replace_docs(&[("pay", "支付", "支付网关")]).await.unwrap();
        assert_eq!(
            store.bind_file("pay", "gdd/pay.md", b"").await.unwrap_err(),
            SnapshotError::Database("空文件".into())
        );
        store.bind_file("pay", "gdd/pay.md", b"pay").await.unwrap();
        let stored = store.identity("pay").await.unwrap().unwrap();
        assert_eq!(stored.kind, "Markdown");
        assert_eq!(stored.byte_size, 3);
        assert_eq!(stored.sampled_hash, stored.integrity_hash);

        store.save_grant("guest", "guest", 1, 9).await.unwrap();
        let denied = store
            .commit_authorized("pay", 2, "guest", OpAuth::Full, true, 1)
            .await
            .unwrap_err();
        assert_eq!(denied, SnapshotError::Database("当前角色不能写。".into()));
        store.save_grant("dev", "developer", 1, 9).await.unwrap();
        store
            .commit_authorized("pay", 3, "dev", OpAuth::ConfirmEach, false, 2)
            .await
            .unwrap_err();
        store.commit_authorized("pay", 4, "dev", OpAuth::ConfirmEach, true, 3).await.unwrap();
        let revision: i64 = sqlx::query_scalar("SELECT revision FROM objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(revision, 4);
        assert!(store.commit_revision("pay", 3, "dev", 4).await.is_err());
        assert!(store.commit_revision("pay", 5, "guest", 4).await.is_err());
        assert!(store.commit_revision("pay", 5, "dev", 9).await.is_err());
        let rejected: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM audit_events WHERE accepted = 0")
            .fetch_one(&mut store.conn).await.unwrap();
        assert_eq!(rejected, 5);
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn failed_replacement_preserves_title_and_body_matches() {
        let path = dest("100%25");
        let mut store = Store::open_file(&path).await.unwrap();
        assert!(path.exists());
        store.replace_docs(&[("a", "C++", "aaa"), ("b", "bbb", "C++ OR")]).await.unwrap();
        assert!(store.replace_docs(&[("x", "", ""), ("x", "", "")]).await.is_err());
        let hits = store.search_text("C++").await.unwrap();
        assert_eq!(hits.iter().map(|hit| hit.id.as_str()).collect::<Vec<_>>(), ["a", "b"]);
        assert_eq!(store.search_text("C++ OR").await.unwrap().len(), 1);
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn protected_paths_are_refused_and_text_search_hits_the_body() {
        let path = dest("find");
        let mut store = Store::open_file(&path).await.unwrap();
        store
            .replace_docs(&[("pay", "支付", "支付网关"), ("order", "订单", "订单服务")])
            .await
            .unwrap();
        let hits = store.search_text("支付网").await.unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "pay");
        assert!(store.search_text("没有这个词").await.unwrap().is_empty());
        let blocked = store.bind_file("pay", "AGENTS.md", b"pay").await.unwrap_err();
        assert!(matches!(blocked, SnapshotError::Database(reason) if reason.contains("受保护")));
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn interrupt_then_resume_only_the_remaining_steps() {
        let path = dest("run");
        let mut store = Store::open_file(&path).await.unwrap();
        let order = vec!["a".into(), "b".into(), "c".into()];
        assert!(!store.save_compiled_run("run:pay", "pay", "abc", &order).await.unwrap());
        assert!(store.save_compiled_run("run:pay", "pay", "abc", &order).await.unwrap());
        assert_eq!(
            store.save_compiled_run("run:other", "pay", "zzz", &order).await.unwrap_err(),
            SnapshotError::Database("摘要不一致".into())
        );
        assert!(store.save_compiled_run("run:pay", "pay", "abc", &order[1..]).await.is_err());
        assert!(store.interrupt_run("pay", "missing").await.is_err());
        store.interrupt_run("pay", "a").await.unwrap();
        assert_eq!(store.resume_run("pay").await.unwrap(), vec!["b".to_string(), "c".to_string()]);
        store.interrupt_run("pay", "a").await.unwrap();
        assert!(store.resume_run("pay").await.unwrap().is_empty());
        assert_eq!(
            store.resume_run("missing").await.unwrap_err(),
            SnapshotError::Database("没有这个运行".into())
        );
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn a_saved_subject_keeps_its_t1_verdict() {
        let path = dest("judge");
        let mut store = Store::open_file(&path).await.unwrap();
        store.replace_docs(&[("pay", "支付", "支付"), ("order", "订单", "订单")]).await.unwrap();
        store
            .set_subject("pay", "支付网关负责把订单结算到商户账户，并保留对账记录。", Some("gdd/pay.md"), &["order"])
            .await
            .unwrap();
        let judgment = store.judge_saved("pay").await.unwrap();
        assert_eq!(judgment.verdict, "warning");
        assert!((judgment.aggregate - 77.333).abs() < 0.001);
        let bare = store.judge_saved("order").await.unwrap();
        assert_eq!(bare.verdict, "failed");
        let compared = store.judge_pair("pay", "order").await.unwrap();
        assert_eq!(compared.verdict, "passed");
        assert_eq!(compared.winner_id.as_deref(), Some("pay"));
        assert_eq!(
            store.judge_pair("pay", "pay").await.unwrap_err(),
            SnapshotError::Database("不能和自己比".into())
        );
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn stored_vectors_search_by_cosine() {
        let path = dest("vector");
        let mut store = Store::open_file(&path).await.unwrap();
        store.replace_docs(&[("pay", "支付", "支付"), ("order", "订单", "订单")]).await.unwrap();
        store.upsert_vector("pay", &[1.0, 0.0]).await.unwrap();
        store.upsert_vector("order", &[0.0, 1.0]).await.unwrap();
        let hits = store.search_vectors(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].0, "pay");
        drop(store);
        let mut store = Store::open_existing(&path).await.unwrap();
        let reopened = store.search_vectors(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(reopened[0].0, "pay");
        assert_eq!(
            store.upsert_vector("pay", &[1.0]).await.unwrap_err(),
            SnapshotError::Database("向量维度不一致".into())
        );
        let still = store.search_vectors(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(still[0].0, "pay");
        drop(store);
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_dir_all(super::lance_path(&path));
    }

    #[tokio::test]
    async fn ontology_objects_link_and_rebind_only_when_the_hash_matches() {
        let path = dest("onto");
        let mut store = Store::open_file(&path).await.unwrap();
        assert_eq!(store.schema_version().await.unwrap(), 12);
        store
            .save_ontology("pay", "spec", "document", "支付", "{}", Some("gdd/pay.md"), Some("abc"), "read")
            .await
            .unwrap();
        store
            .save_ontology("order", "spec", "document", "订单", "{}", Some("gdd/order.md"), Some("def"), "read")
            .await
            .unwrap();
        store.link_ontology("pay", "depends-on", "order").await.unwrap();
        let kind: String = sqlx::query_scalar("SELECT kind FROM relations WHERE from_id = 'pay' AND to_id = 'order'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(kind, "depends-on");

        store.rebind_ontology("pay", "gdd/pay-v2.md", "abc").await.unwrap();
        let moved: String = sqlx::query_scalar("SELECT source_path FROM ontology_objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(moved, "gdd/pay-v2.md");

        assert_eq!(
            store.rebind_ontology("pay", "gdd/pay-v3.md", "zzz").await.unwrap_err(),
            SnapshotError::Database("哈希不一致".into())
        );
        let stayed: String = sqlx::query_scalar("SELECT source_path FROM ontology_objects WHERE object_id = 'pay'")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(stayed, "gdd/pay-v2.md");
        assert_eq!(
            store.link_ontology("pay", "owns", "order").await.unwrap_err(),
            SnapshotError::Database("关系类型不存在".into())
        );
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn workspace_sessions_round_trip_and_reject_an_empty_id() {
        let path = dest("session");
        let mut store = Store::open_file(&path).await.unwrap();
        assert_eq!(store.schema_version().await.unwrap(), 12);
        store.save_session("main", r#"[{"id":"a"}]"#, "a").await.unwrap();
        assert_eq!(
            store.load_session("main").await.unwrap(),
            Some((r#"[{"id":"a"}]"#.into(), "a".into()))
        );
        store.save_session("main", r#"[{"id":"b"}]"#, "b").await.unwrap();
        assert_eq!(
            store.load_session("main").await.unwrap(),
            Some((r#"[{"id":"b"}]"#.into(), "b".into()))
        );
        assert_eq!(
            store.save_session("", "[]", "").await.unwrap_err(),
            SnapshotError::Database("会话缺少标识".into())
        );
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM workspace_sessions WHERE session_id = ''")
            .fetch_one(&mut store.conn)
            .await
            .unwrap();
        assert_eq!(count, 0);
        assert_eq!(store.load_session("missing").await.unwrap(), None);
        let _ = std::fs::remove_file(&path);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn rejects_a_symlink_database() {
        let target = dest("target");
        std::fs::write(&target, b"not-a-database").unwrap();
        let link = dest("link");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        match Store::open_file(&link).await {
            Err(error) => assert_eq!(error, SnapshotError::Database("拒绝符号链接数据库".into())),
            Ok(_) => panic!("符号链接不应打开"),
        }
        match Store::open_existing(&link).await {
            Err(error) => assert_eq!(error, SnapshotError::Database("拒绝符号链接数据库".into())),
            Ok(_) => panic!("符号链接不应打开"),
        }
        let _ = std::fs::remove_file(&link);
        let _ = std::fs::remove_file(&target);
    }

    #[tokio::test]
    async fn close_gap_writes_properties_and_rejects_a_blank_assignee() {
        let path = dest("gap");
        let mut store = Store::open_file(&path).await.unwrap();
        store
            .save_ontology("pay", "spec", "document", "支付", r#"{"status":"open"}"#, None, None, "read")
            .await
            .unwrap();
        let written = store.close_gap_object("pay", "ada", "high", "2026-12-31").await.unwrap();
        assert!(written.contains("\"assignedTo\":\"ada\""), "{written}");
        assert!(written.contains("\"status\":\"open\""), "{written}");
        let replaced = store.close_gap_object("pay", "grace", "low", "2027-01-01").await.unwrap();
        assert!(replaced.contains("\"assignedTo\":\"grace\""), "{replaced}");
        assert_eq!(replaced.matches("assignedTo").count(), 1, "{replaced}");
        match store.close_gap_object("pay", "  ", "high", "today").await {
            Err(error) => assert_eq!(error, SnapshotError::Database("参数不合法".into())),
            Ok(value) => panic!("空负责人应拒绝: {value}"),
        }
        match store.close_gap_object("missing", "ada", "high", "today").await {
            Err(error) => assert_eq!(error, SnapshotError::Database("对象不存在".into())),
            Ok(value) => panic!("缺少对象应拒绝: {value}"),
        }
        drop(store);
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_dir_all(super::lance_path(&path));
    }
}
