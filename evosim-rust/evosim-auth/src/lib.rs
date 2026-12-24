//! Role clearance and fail-closed writes. No cache.

use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Guest,
    Designer,
    Member,
    Auditor,
    Developer,
    Admin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccessLevel {
    Public,
    Internal,
    Confidential,
    Restricted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpAuth {
    ConfirmEach,
    PlanOnly,
    AutoEdit,
    SmartApprove,
    Full,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WriteDeny {
    AuditFailed,
    Role,
    PlanOnly,
    NeedsConfirm,
}

fn clearance(role: Role) -> u8 {
    match role {
        Role::Guest => 0,
        Role::Designer | Role::Member => 1,
        Role::Auditor => 2,
        Role::Developer | Role::Admin => 3,
    }
}

fn rank(level: AccessLevel) -> u8 {
    match level {
        AccessLevel::Public => 0,
        AccessLevel::Internal => 1,
        AccessLevel::Confidential => 2,
        AccessLevel::Restricted => 3,
    }
}

pub fn can_see(role: Role, level: AccessLevel) -> bool {
    rank(level) <= clearance(role)
}

pub fn authorize_write(role: Role, op: OpAuth, audit_ok: bool, confirmed: bool) -> Result<(), WriteDeny> {
    if !audit_ok {
        return Err(WriteDeny::AuditFailed);
    }
    if matches!(role, Role::Guest | Role::Auditor) {
        return Err(WriteDeny::Role);
    }
    if op == OpAuth::PlanOnly {
        return Err(WriteDeny::PlanOnly);
    }
    if op == OpAuth::ConfirmEach && !confirmed {
        return Err(WriteDeny::NeedsConfirm);
    }
    Ok(())
}

pub struct Epoch {
    pub current: u64,
}

impl Epoch {
    pub fn new(current: u64) -> Self {
        Self { current }
    }

    pub fn retire(&mut self) {
        self.current += 1;
    }

    pub fn fence(&self, grant_epoch: u64) -> Result<(), &'static str> {
        if grant_epoch != self.current {
            Err("纪元已退役")
        } else {
            Ok(())
        }
    }
}

pub const RETENTION_ROWS: usize = 1_000_000;
pub const RETENTION_DAYS: i64 = 30;

struct AuditRow {
    count: u64,
    // First message recorded for this minute. Later calls only bump `count`.
    #[allow(dead_code)]
    message: String,
}

/// Minute → tally, kept in ascending minute order. One row per minute.
pub struct AuditLog {
    rows: BTreeMap<i64, AuditRow>,
}

impl AuditLog {
    pub fn new() -> Self {
        Self {
            rows: BTreeMap::new(),
        }
    }

    pub fn record(&mut self, minute: i64, message: &str) {
        if let Some(row) = self.rows.get_mut(&minute) {
            row.count += 1;
        } else {
            self.rows.insert(
                minute,
                AuditRow {
                    count: 1,
                    message: message.to_owned(),
                },
            );
        }
    }

    pub fn minute_count(&self, minute: i64) -> u64 {
        self.rows.get(&minute).map(|row| row.count).unwrap_or(0)
    }

    pub fn len(&self) -> usize {
        self.rows.len()
    }

    pub fn trim(&mut self, today: i64, max_rows: usize, retention_days: i64) {
        let oldest_kept_day = today - retention_days;
        self.rows
            .retain(|&minute, _| minute / 1440 >= oldest_kept_day);
        while self.rows.len() > max_rows {
            let oldest = self.rows.keys().next().copied().expect("len > 0");
            self.rows.remove(&oldest);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guest_cannot_see_internal_objects() {
        assert!(can_see(Role::Guest, AccessLevel::Public));
        assert!(!can_see(Role::Guest, AccessLevel::Internal));
        assert!(can_see(Role::Developer, AccessLevel::Restricted));
    }

    #[test]
    fn audit_failure_rejects_before_the_role_check() {
        assert_eq!(
            authorize_write(Role::Admin, OpAuth::Full, false, true),
            Err(WriteDeny::AuditFailed)
        );
        assert_eq!(
            authorize_write(Role::Guest, OpAuth::Full, true, true),
            Err(WriteDeny::Role)
        );
        assert_eq!(
            authorize_write(Role::Developer, OpAuth::ConfirmEach, true, false),
            Err(WriteDeny::NeedsConfirm)
        );
        assert_eq!(authorize_write(Role::Developer, OpAuth::Full, true, false), Ok(()));
    }

    #[test]
    fn fence_rejects_a_grant_issued_before_retire() {
        let mut epoch = Epoch::new(4);
        let grant_epoch = epoch.current;
        assert_eq!(epoch.fence(grant_epoch), Ok(()));
        epoch.retire();
        assert_eq!(epoch.current, 5);
        assert_eq!(epoch.fence(grant_epoch), Err("纪元已退役"));
        assert_eq!(epoch.fence(epoch.current), Ok(()));
    }

    #[test]
    fn same_minute_records_count_as_two_and_len_stays_one() {
        let mut log = AuditLog::new();
        log.record(10, "first");
        log.record(10, "second");
        assert_eq!(log.minute_count(10), 2);
        assert_eq!(log.len(), 1);
        assert_eq!(log.rows.get(&10).unwrap().message, "first");
        log.record(11, "other");
        assert_eq!(log.len(), 2);
        assert_eq!(log.minute_count(11), 1);
        assert_eq!(log.minute_count(9), 0);
    }

    #[test]
    fn trim_drops_a_row_31_days_old_and_keeps_today() {
        let mut log = AuditLog::new();
        let today: i64 = 100;
        let stale = (today - 31) * 1440;
        let fresh = today * 1440;
        log.record(stale, "old");
        log.record(fresh, "today");
        log.trim(today, RETENTION_ROWS, RETENTION_DAYS);
        assert_eq!(log.len(), 1);
        assert_eq!(log.minute_count(stale), 0);
        assert_eq!(log.minute_count(fresh), 1);
    }

    #[test]
    fn trim_with_max_rows_1_keeps_only_the_newest_minute() {
        let mut log = AuditLog::new();
        log.record(1, "oldest");
        log.record(2, "middle");
        log.record(3, "newest");
        log.trim(10, 1, RETENTION_DAYS);
        assert_eq!(log.len(), 1);
        assert_eq!(log.minute_count(3), 1);
        assert_eq!(log.minute_count(1), 0);
        assert_eq!(log.minute_count(2), 0);
    }
}
