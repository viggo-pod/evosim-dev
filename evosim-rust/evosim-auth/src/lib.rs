//! Role clearance and fail-closed writes. No cache.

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
}
