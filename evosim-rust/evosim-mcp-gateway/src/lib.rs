//! MCP bind policy and call limits. This crate does not open a socket.

use std::collections::{HashMap, HashSet};
use tokio_util::sync::CancellationToken;

pub const HEADER_PREFIX: &str = "x-evosim-";
const SESSIONS_PER_GRANT: u32 = 4;
const INFLIGHT_PER_GRANT: u32 = 4;
const GLOBAL_INFLIGHT: u32 = 32;
const BURST: f64 = 30.0;
const REFILL_PER_SEC: f64 = 10.0;
const BYTE_BUDGET: u64 = 256 * 1024 * 1024;
const HOUR_MS: u64 = 60 * 60 * 1000;
const TIMEOUT_MS: u64 = 30_000;
const FAILURES: usize = 20;
const LOCK_MS: u64 = 5 * 60 * 1000;
const MINUTE_MS: u64 = 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GateError {
    EmptyBind,
    Wildcard,
    TlsRequired,
    Sessions,
    Inflight,
    Global,
    Rate,
    Bytes,
    Timeout,
    Locked,
    Grep,
    StaleEpoch,
    Superseded,
    Challenge,
}

impl GateError {
    pub fn reason(self) -> &'static str {
        match self {
            Self::EmptyBind => "绑定地址为空。",
            Self::Wildcard => "拒绝绑定 0.0.0.0 / ::。",
            Self::TlsRequired => "非 loopback 监听必须启用 TLS。",
            Self::Sessions => "该授权的会话数已满。",
            Self::Inflight => "该授权的并发数已满。",
            Self::Global => "全局并发已满。",
            Self::Rate => "超过令牌桶速率。",
            Self::Bytes => "超过每小时字节预算。",
            Self::Timeout => "调用超过 30 秒。",
            Self::Locked => "认证失败过多，暂时锁定。",
            Self::Grep => "已有 grep 在执行。",
            Self::StaleEpoch => "授权纪元已过期。",
            Self::Superseded => "授权已被更新的纪元取代。",
            Self::Challenge => "需要 Bearer 令牌。",
        }
    }
}

pub const CHALLENGE_HEADER: &str = "Bearer realm=\"evosim\"";

/// Fail closed unless `Authorization` is a non-empty Bearer token.
/// This check does not verify a signature. `accept_issued` does that.
pub fn bearer_challenge(authorization: Option<&str>) -> Result<(), GateError> {
    let Some(value) = authorization.map(str::trim).filter(|item| !item.is_empty()) else {
        return Err(GateError::Challenge);
    };
    let Some(token) = value.strip_prefix("Bearer ") else {
        return Err(GateError::Challenge);
    };
    if token.is_empty() || token.chars().any(char::is_whitespace) {
        return Err(GateError::Challenge);
    }
    Ok(())
}

/// Local keyed token. Not an OAuth authorization server, and it does not listen.
pub fn issue_token(secret: &[u8], subject: &str, expires_at: u64) -> Result<String, GateError> {
    if secret.is_empty() || !subject_ok(subject) {
        return Err(GateError::Challenge);
    }
    let body = format!("{subject}.{expires_at}");
    Ok(format!("{body}.{}", mac(secret, body.as_bytes())))
}

pub fn accept_issued(secret: &[u8], authorization: Option<&str>, now: u64) -> Result<String, GateError> {
    bearer_challenge(authorization)?;
    let value = authorization.unwrap_or("").trim();
    let token = value.strip_prefix("Bearer ").unwrap_or("");
    let (body, signature) = token.rsplit_once('.').ok_or(GateError::Challenge)?;
    let (subject, expires) = body.rsplit_once('.').ok_or(GateError::Challenge)?;
    let expires_at: u64 = expires.parse().map_err(|_| GateError::Challenge)?;
    if now >= expires_at || !subject_ok(subject) {
        return Err(GateError::Challenge);
    }
    let expected = mac(secret, body.as_bytes());
    if signature.len() != expected.len() || !same_bytes(signature.as_bytes(), expected.as_bytes()) {
        return Err(GateError::Challenge);
    }
    Ok(subject.to_string())
}

fn subject_ok(subject: &str) -> bool {
    !subject.is_empty()
        && subject.len() <= 64
        && subject.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
}

fn mac(secret: &[u8], body: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(secret);
    hasher.update([0]);
    hasher.update(body);
    hex_encode(&hasher.finalize())
}

fn hex_encode(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(DIGITS[(byte >> 4) as usize] as char);
        out.push(DIGITS[(byte & 0x0f) as usize] as char);
    }
    out
}

fn same_bytes(left: &[u8], right: &[u8]) -> bool {
    let mut diff = 0u8;
    for (a, b) in left.iter().zip(right.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

pub fn bind_address(bind: &str, tls: bool) -> Result<(), GateError> {
    let host = host_of(bind);
    if host.is_empty() {
        return Err(GateError::EmptyBind);
    }
    if host == "0.0.0.0" || host == "::" || host == "::0" {
        return Err(GateError::Wildcard);
    }
    let loopback = host == "127.0.0.1" || host == "::1" || host == "localhost";
    if !loopback && !tls {
        return Err(GateError::TlsRequired);
    }
    Ok(())
}

fn host_of(bind: &str) -> String {
    let raw = bind.trim().to_ascii_lowercase();
    if let Some(rest) = raw.strip_prefix('[') {
        let host = rest.split(']').next().unwrap_or("");
        return host.to_string();
    }
    if let Some((host, port)) = raw.rsplit_once(':') {
        if !host.is_empty() && port.chars().all(|ch| ch.is_ascii_digit()) && !host.contains(':') {
            return host.to_string();
        }
    }
    raw
}

struct Bucket {
    tokens: f64,
    updated_ms: u64,
}

impl Bucket {
    fn take(&mut self, now: u64) -> bool {
        let elapsed = now.saturating_sub(self.updated_ms) as f64 / 1000.0;
        self.tokens = (self.tokens + elapsed * REFILL_PER_SEC).min(BURST);
        self.updated_ms = now;
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

struct Grant {
    epoch: u64,
    sessions: HashSet<u64>,
    next_session: u64,
    inflight: u32,
    bucket: Bucket,
    bytes: Vec<(u64, u64)>,
    failures: Vec<u64>,
    locked_until: u64,
}

impl Grant {
    fn new(now: u64) -> Self {
        Self {
            epoch: 1,
            sessions: HashSet::new(),
            next_session: 1,
            inflight: 0,
            bucket: Bucket { tokens: BURST, updated_ms: now },
            bytes: Vec::new(),
            failures: Vec::new(),
            locked_until: 0,
        }
    }
}

pub struct Gateway {
    now_ms: u64,
    grants: HashMap<String, Grant>,
    inflight: u32,
    grep: bool,
}

impl Gateway {
    pub fn new() -> Self {
        Self { now_ms: 0, grants: HashMap::new(), inflight: 0, grep: false }
    }

    pub fn advance(&mut self, ms: u64) {
        self.now_ms = self.now_ms.saturating_add(ms);
    }

    pub fn set_epoch(&mut self, grant: &str, epoch: u64) {
        self.grants.entry(grant.to_string()).or_insert_with(|| Grant::new(self.now_ms)).epoch = epoch;
    }

    pub fn open_session(&mut self, grant: &str) -> Result<u64, GateError> {
        let state = self.grants.entry(grant.to_string()).or_insert_with(|| Grant::new(self.now_ms));
        if state.sessions.len() >= SESSIONS_PER_GRANT as usize {
            return Err(GateError::Sessions);
        }
        let id = state.next_session;
        state.next_session = state.next_session.saturating_add(1);
        state.sessions.insert(id);
        Ok(id)
    }

    pub fn close_session(&mut self, grant: &str, id: u64) -> bool {
        if let Some(state) = self.grants.get_mut(grant) {
            state.sessions.remove(&id)
        } else {
            false
        }
    }

    pub fn fail_auth(&mut self, grant: &str) {
        let now = self.now_ms;
        let state = self.grants.entry(grant.to_string()).or_insert_with(|| Grant::new(now));
        state.failures.retain(|at| now.saturating_sub(*at) < MINUTE_MS);
        state.failures.push(now);
        if state.failures.len() >= FAILURES {
            state.locked_until = now.saturating_add(LOCK_MS);
            state.failures.clear();
        }
    }

    pub fn begin(&mut self, grant: &str, epoch: u64, bytes: u64, elapsed_ms: u64, grep: bool) -> Result<(), GateError> {
        if elapsed_ms > TIMEOUT_MS {
            return Err(GateError::Timeout);
        }
        let now = self.now_ms;
        let state = self.grants.entry(grant.to_string()).or_insert_with(|| Grant::new(now));
        if epoch < state.epoch {
            return Err(GateError::StaleEpoch);
        }
        if epoch > state.epoch {
            return Err(GateError::Superseded);
        }
        if now < state.locked_until {
            return Err(GateError::Locked);
        }
        if state.inflight >= INFLIGHT_PER_GRANT {
            return Err(GateError::Inflight);
        }
        if self.inflight >= GLOBAL_INFLIGHT {
            return Err(GateError::Global);
        }
        if !state.bucket.take(now) {
            return Err(GateError::Rate);
        }
        state.bytes.retain(|(at, _)| now.saturating_sub(*at) < HOUR_MS);
        let used: u64 = state.bytes.iter().map(|(_, size)| *size).sum();
        if used.saturating_add(bytes) > BYTE_BUDGET {
            return Err(GateError::Bytes);
        }
        if grep && self.grep {
            return Err(GateError::Grep);
        }
        state.bytes.push((now, bytes));
        state.inflight += 1;
        self.inflight += 1;
        if grep {
            self.grep = true;
        }
        Ok(())
    }

    pub fn end(&mut self, grant: &str, grep: bool) {
        if let Some(state) = self.grants.get_mut(grant) {
            state.inflight = state.inflight.saturating_sub(1);
        }
        self.inflight = self.inflight.saturating_sub(1);
        if grep {
            self.grep = false;
        }
    }
}

impl Default for Gateway {
    fn default() -> Self {
        Self::new()
    }
}

/// Identity record for a future MCP server. Building it does not bind or serve.
#[derive(Debug, Clone, Copy)]
pub struct OfflineServer;

impl OfflineServer {
    /// `ServerInfo` is the 3.9 name for the initialize payload. Deprecated alias of `ServerConfig`.
    #[allow(deprecated)]
    pub fn info() -> rmcp::model::ServerInfo {
        rmcp::model::ServerInfo::new(rmcp::model::ServerCapabilities::builder().build())
            .with_server_info(rmcp::model::Implementation::new(
                "evosim-mcp-gateway",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions("This crate does not open a socket.")
    }
}

/// In-memory MCP server. `get_info` is the initialize payload. No socket is opened.
#[derive(Debug, Clone, Copy)]
pub struct PipeServer;

impl rmcp::ServerHandler for PipeServer {
    fn get_info(&self) -> rmcp::model::ServerConfig {
        rmcp::model::ServerConfig::new(rmcp::model::ServerCapabilities::builder().build())
            .with_server_info(rmcp::model::Implementation::new(
                "evosim-mcp-gateway",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions("In-memory duplex. No socket.")
    }
}

/// Speaks MCP initialize over a tokio duplex. Returns the server name from the handshake.
pub async fn handshake_over_duplex() -> Result<String, String> {
    let (server_io, client_io) = tokio::io::duplex(8 * 1024);
    let server = tokio::spawn(async move { rmcp::serve_server(PipeServer, server_io).await });
    let client = rmcp::serve_client((), client_io).await.map_err(|error| error.to_string())?;
    let name = client
        .peer_info()
        .and_then(|info| info.server_info.clone())
        .map(|info| info.name)
        .unwrap_or_default();
    drop(client);
    let _ = server.await;
    if name.is_empty() {
        return Err("缺少服务名".to_string());
    }
    Ok(name)
}
pub fn cancel_on_timeout(token: &CancellationToken, elapsed_ms: u64, timeout_ms: u64) -> bool {
    if elapsed_ms > timeout_ms {
        token.cancel();
    }
    token.is_cancelled()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_wildcard_and_cleartext_public_binds() {
        assert_eq!(bind_address("0.0.0.0", true), Err(GateError::Wildcard));
        assert_eq!(bind_address("[::]", false), Err(GateError::Wildcard));
        assert_eq!(bind_address("10.0.0.8", false), Err(GateError::TlsRequired));
        assert_eq!(bind_address("10.0.0.8:7331", true), Ok(()));
        assert_eq!(bind_address("127.0.0.1", false), Ok(()));
        assert_eq!(bind_address("[::1]", false), Ok(()));
        assert_eq!(HEADER_PREFIX, "x-evosim-");
        assert_eq!(bearer_challenge(None), Err(GateError::Challenge));
        assert_eq!(bearer_challenge(Some("Basic abc")), Err(GateError::Challenge));
        assert_eq!(bearer_challenge(Some("Bearer ")), Err(GateError::Challenge));
        assert_eq!(bearer_challenge(Some("Bearer a b")), Err(GateError::Challenge));
        assert_eq!(bearer_challenge(Some("Bearer token")), Ok(()));
        assert_eq!(CHALLENGE_HEADER, "Bearer realm=\"evosim\"");
        assert!(issue_token(b"", "agent", 10).is_err());
        let token = issue_token(b"secret", "agent", 10).unwrap();
        let header = format!("Bearer {token}");
        assert_eq!(accept_issued(b"secret", Some(&header), 9).unwrap(), "agent");
        assert_eq!(accept_issued(b"secret", Some(&header), 10), Err(GateError::Challenge));
        assert_eq!(accept_issued(b"other", Some(&header), 9), Err(GateError::Challenge));
    }

    #[test]
    fn session_pool_ids_are_distinct_and_close_frees_one_slot() {
        let mut gate = Gateway::new();
        let first = gate.open_session("agent").unwrap();
        let second = gate.open_session("agent").unwrap();
        assert_ne!(first, second);
        for _ in 0..2 {
            gate.open_session("agent").unwrap();
        }
        assert_eq!(gate.open_session("agent"), Err(GateError::Sessions));
        assert!(!gate.close_session("agent", 0));
        assert_eq!(gate.open_session("agent"), Err(GateError::Sessions));
        assert!(gate.close_session("agent", first));
        assert!(gate.open_session("agent").is_ok());
        assert_eq!(gate.open_session("agent"), Err(GateError::Sessions));
    }

    #[test]
    fn caps_sessions_inflight_and_bytes() {
        let mut gate = Gateway::new();
        for _ in 0..4 {
            gate.open_session("agent").unwrap();
        }
        assert_eq!(gate.open_session("agent"), Err(GateError::Sessions));
        for _ in 0..4 {
            gate.begin("agent", 1, 1, 0, false).unwrap();
        }
        assert_eq!(gate.begin("agent", 1, 1, 0, false), Err(GateError::Inflight));
        assert_eq!(gate.begin("agent", 1, 1, 30_001, false), Err(GateError::Timeout));
        let mut global = Gateway::new();
        for index in 0..8 {
            for _ in 0..4 {
                global.begin(&format!("g{index}"), 1, 0, 0, false).unwrap();
            }
        }
        assert_eq!(global.begin("overflow", 1, 0, 0, false), Err(GateError::Global));
        let mut heavy = Gateway::new();
        heavy.begin("agent", 1, BYTE_BUDGET, 0, false).unwrap();
        heavy.end("agent", false);
        assert_eq!(heavy.begin("agent", 1, 1, 0, false), Err(GateError::Bytes));
    }

    #[test]
    fn rate_lock_epoch_and_grep_are_fail_closed() {
        let mut gate = Gateway::new();
        for _ in 0..30 {
            gate.begin("agent", 1, 0, 0, false).unwrap();
            gate.end("agent", false);
        }
        assert_eq!(gate.begin("agent", 1, 0, 0, false), Err(GateError::Rate));
        gate.advance(1_000);
        gate.begin("agent", 1, 0, 0, false).unwrap();
        gate.end("agent", false);

        for _ in 0..20 {
            gate.fail_auth("agent");
        }
        assert_eq!(gate.begin("agent", 1, 0, 0, false), Err(GateError::Locked));
        gate.advance(LOCK_MS);
        gate.begin("agent", 1, 0, 0, false).unwrap();
        gate.end("agent", false);
        assert_eq!(gate.begin("agent", 0, 0, 0, false), Err(GateError::StaleEpoch));

        gate.begin("agent", 1, 0, 0, true).unwrap();
        assert_eq!(gate.begin("other", 1, 0, 0, true), Err(GateError::Grep));
        gate.end("agent", true);
        gate.begin("other", 1, 0, 0, true).unwrap();
    }

    #[test]
    #[allow(deprecated)]
    fn offline_server_info_names_this_crate_and_does_not_listen() {
        let info = OfflineServer::info();
        assert_eq!(info.server_info.name, "evosim-mcp-gateway");
        assert_eq!(info.server_info.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(
            info.instructions.as_deref(),
            Some("This crate does not open a socket.")
        );
        assert!(info.capabilities.tools.is_none());
    }

    #[tokio::test]
    async fn initialize_travels_over_an_in_memory_duplex() {
        let name = handshake_over_duplex().await.unwrap();
        assert_eq!(name, "evosim-mcp-gateway");
    }

    #[test]
    fn cancellation_token_trips_only_after_the_timeout() {
        let token = CancellationToken::new();
        assert!(!cancel_on_timeout(&token, TIMEOUT_MS, TIMEOUT_MS));
        assert!(!token.is_cancelled());
        assert!(cancel_on_timeout(&token, TIMEOUT_MS + 1, TIMEOUT_MS));
        assert!(token.is_cancelled());
        assert!(token.child_token().is_cancelled());
        let fresh = CancellationToken::new();
        assert!(!cancel_on_timeout(&fresh, 0, TIMEOUT_MS));
    }
}
