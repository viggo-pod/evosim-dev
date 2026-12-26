//! Path guard, optimistic writes, and undo preflight.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileSlot {
    pub path: String,
    pub revision: u64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WriteError {
    Protected(String),
    Stale { latest: u64 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PreflightFlag {
    Changed,
    Occupied,
}

pub fn fold_path(input: &str) -> String {
    let mut out = String::new();
    for ch in input.chars() {
        if matches!(ch, '\u{200B}' | '\u{200C}' | '\u{200D}' | '\u{2060}' | '\u{FEFF}') {
            continue;
        }
        out.push(ch);
    }
    let folded = out.replace('\\', "/");
    let mut parts = Vec::new();
    for segment in folded.split('/') {
        let stem = segment.split(':').next().unwrap_or("");
        if !stem.is_empty() {
            parts.push(stem.to_ascii_lowercase());
        }
    }
    parts.join("/")
}

pub fn protection_reason(path: &str) -> Option<String> {
    let folded = fold_path(path);
    let parts: Vec<&str> = folded.split('/').filter(|part| !part.is_empty()).collect();
    if parts.is_empty() {
        return Some("空路径".to_string());
    }
    if parts.iter().any(|part| *part == ".git" || *part == "git~1") {
        return Some("受保护路径：.git".to_string());
    }
    for window in parts.windows(2) {
        if window == [".github", "workflows"] {
            return Some("受保护路径：.github/workflows".to_string());
        }
        if window == [".cursor", "rules"] {
            return Some("受保护路径：.cursor/rules".to_string());
        }
    }
    let base = parts[parts.len() - 1];
    const NAMES: &[&str] = &[".git", "agents.md", "claude.md", "skill.md", "gemini.md", "agent.md"];
    if NAMES.contains(&base) {
        return Some(format!("受保护路径：{base}"));
    }
    if base == ".env" || base.starts_with(".env.") || base.starts_with(".env~") {
        return Some("受保护路径：.env*".to_string());
    }
    if is_short_protected(base) {
        return Some(format!("受保护路径：8.3 短名 {base}"));
    }
    None
}

fn is_short_protected(name: &str) -> bool {
    let Some((stem, rest)) = name.split_once('~') else {
        return false;
    };
    if !(3..=6).contains(&stem.len()) || !stem.chars().all(|ch| ch.is_ascii_alphanumeric()) {
        return false;
    }
    let suffix = rest.split('.').next().unwrap_or("");
    if suffix.is_empty() || !suffix.chars().all(|ch| ch.is_ascii_digit()) {
        return false;
    }
    ["agents", "claude", "skill", "gemini", "agent", "git"]
        .iter()
        .any(|full| full.starts_with(stem))
}

pub fn conflict_name(path: &str, agent_id: &str) -> String {
    let folded = path.replace('\\', "/");
    let (dir, base) = match folded.rfind('/') {
        Some(index) => (&folded[..=index], &folded[index + 1..]),
        None => ("", folded.as_str()),
    };
    let (stem, ext) = match base.rfind('.') {
        Some(index) if index > 0 => (&base[..index], &base[index..]),
        _ => (base, ""),
    };
    let mut safe: String = agent_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '_' || *ch == '-')
        .take(24)
        .collect();
    if safe.is_empty() {
        safe = "agent".to_string();
    }
    format!("{dir}{stem}.conflict-{safe}{ext}")
}

pub fn try_write(file: &FileSlot, path: &str, text: &str, base_revision: u64) -> Result<FileSlot, WriteError> {
    if let Some(reason) = protection_reason(path) {
        return Err(WriteError::Protected(reason));
    }
    if fold_path(path) != fold_path(&file.path) {
        return Err(WriteError::Protected("路径不在当前写槽内。".to_string()));
    }
    if base_revision != file.revision {
        return Err(WriteError::Stale { latest: file.revision });
    }
    Ok(FileSlot {
        path: file.path.clone(),
        revision: file.revision + 1,
        text: text.to_string(),
    })
}

pub fn preflight_undo(expected_hash: &str, actual_hash: Option<&str>, path_occupied: bool) -> Result<(), PreflightFlag> {
    if path_occupied {
        return Err(PreflightFlag::Occupied);
    }
    match actual_hash {
        Some(hash) if hash == expected_hash => Ok(()),
        _ => Err(PreflightFlag::Changed),
    }
}

pub struct WriteTurn {
    holder: Option<String>,
}

impl WriteTurn {
    pub fn new() -> Self {
        Self { holder: None }
    }

    pub fn acquire(&mut self, agent: &str) -> Result<(), &'static str> {
        if agent.is_empty() {
            return Err("写令牌无效");
        }
        if self.holder.is_some() {
            return Err("写令牌被占用");
        }
        self.holder = Some(agent.to_string());
        Ok(())
    }

    pub fn release(&mut self, agent: &str) -> Result<(), &'static str> {
        if agent.is_empty() {
            return Err("写令牌无效");
        }
        match self.holder.as_deref() {
            Some(holder) if holder == agent => {
                self.holder = None;
                Ok(())
            }
            _ => Err("写令牌不属于该代理"),
        }
    }
}

pub fn still_inside(root: &str, path: &str) -> bool {
    let root = fold_path(root);
    let path = fold_path(path);
    // `..` survives fold_path as its own segment; treat that parent hop as an
    // empty segment and refuse it instead of resolving the escape.
    if path.split('/').any(|segment| segment.is_empty() || segment == "..") {
        return false;
    }
    path == root || path.starts_with(&format!("{root}/"))
}

/// Held folded subtree roots. Equal, ancestor, and descendant roots conflict;
/// siblings do not.
pub struct SubtreeLocks {
    roots: Vec<String>,
}

impl SubtreeLocks {
    pub fn new() -> Self {
        Self { roots: Vec::new() }
    }

    pub fn lock_root(&mut self, root: &str) -> Result<(), &'static str> {
        // fold_path does not drop `..` and does not fold it away: fold_path("..")
        // is ".." (not empty). Emptiness therefore misses a parent hop. Reject a
        // raw root that contains `..` before folding — that includes a root that
        // is only dots, such as `..` or `....` — then reject an empty fold and any
        // folded `..` segment (zero-width characters can hide the hop from the
        // raw substring check). A lone `.` is also only dots and is not a subtree.
        if root_is_invalid_subtree(root) {
            return Err("子树无效");
        }
        let folded = fold_path(root);
        if self.roots.iter().any(|held| subtree_overlap(held, &folded)) {
            return Err("子树已锁");
        }
        self.roots.push(folded);
        Ok(())
    }

    pub fn unlock_root(&mut self, root: &str) -> Result<(), &'static str> {
        let folded = fold_path(root);
        let Some(index) = self.roots.iter().position(|held| held == &folded) else {
            return Err("子树未锁");
        };
        self.roots.remove(index);
        Ok(())
    }

    pub fn held(&self) -> &[String] {
        &self.roots
    }
}

fn root_is_invalid_subtree(root: &str) -> bool {
    if root.contains("..") || raw_is_only_dots(root) {
        return true;
    }
    let folded = fold_path(root);
    folded.is_empty() || folded.split('/').any(|segment| segment == ".." || segment_is_only_dots(segment))
}

fn raw_is_only_dots(root: &str) -> bool {
    let mut saw_dot = false;
    for ch in root.chars() {
        match ch {
            '.' => saw_dot = true,
            '/' | '\\' | '\u{200B}' | '\u{200C}' | '\u{200D}' | '\u{2060}' | '\u{FEFF}' => {}
            _ => return false,
        }
    }
    saw_dot
}

fn segment_is_only_dots(segment: &str) -> bool {
    !segment.is_empty() && segment.chars().all(|ch| ch == '.')
}

fn subtree_overlap(left: &str, right: &str) -> bool {
    left == right || is_strict_descendant(left, right) || is_strict_descendant(right, left)
}

fn is_strict_descendant(path: &str, root: &str) -> bool {
    match path.strip_prefix(root) {
        Some(rest) => rest.starts_with('/'),
        None => false,
    }
}

/// `globset` match against a relative path. Does not lock or rewrite a subtree.
pub fn matches_glob(pattern: &str, path: &str) -> Result<bool, String> {
    let glob = globset::Glob::new(pattern).map_err(|err| err.to_string())?;
    Ok(glob.compile_matcher().is_match(path))
}

/// `same_file` identity check. Does not change subtree lock state.
pub fn same_path(left: &std::path::Path, right: &std::path::Path) -> std::io::Result<bool> {
    same_file::is_same_file(left, right)
}

/// Write `bytes` to `conflict_name(path, agent_id)` under `root`, creating parent
/// directories, and append one JSON object (`path`, `agent_id`, `base_revision`)
/// as a line of `<root>/merge-queue.json`. Does not spawn git and does not create
/// a worktree.
pub fn enqueue_conflict(
    root: &std::path::Path,
    path: &str,
    agent_id: &str,
    base_revision: u64,
    bytes: &[u8],
) -> std::io::Result<()> {
    if let Some(reason) = protection_reason(path) {
        return Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, reason));
    }
    let relative = conflict_relative(path, agent_id)?;
    let dest = root.join(&relative);
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&dest, bytes)?;
    let mut queue = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(root.join("merge-queue.json"))?;
    let line = format!(
        "{{\"path\":{},\"agent_id\":{},\"base_revision\":{}}}\n",
        json_string(path),
        json_string(agent_id),
        base_revision
    );
    std::io::Write::write_all(&mut queue, line.as_bytes())?;
    Ok(())
}

/// Directory under `<root>/worktrees/<agent>`. This is not a git worktree and does not spawn git.
pub fn open_worktree(root: &std::path::Path, agent_id: &str) -> std::io::Result<std::path::PathBuf> {
    let safe: String = agent_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '_' || *ch == '-')
        .take(24)
        .collect();
    if safe.is_empty() {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "工作树代理无效"));
    }
    use std::io::{Error, ErrorKind, Write};
    std::fs::create_dir_all(root)?;
    let parent = root.join("worktrees");
    let dest = parent.join(safe);
    for dir in [&parent, &dest] {
        match std::fs::create_dir(dir) {
            Ok(()) => {}
            Err(err) if err.kind() == ErrorKind::AlreadyExists && dir.symlink_metadata()?.is_dir() => {}
            Err(err) => return Err(err),
        }
    }
    // 清洗或截断后的名字可能冲突，不能覆盖另一代理的所有权标记。
    let marker = dest.join("AGENT");
    match std::fs::File::create_new(&marker) {
        Ok(mut file) => file.write_all(agent_id.as_bytes())?,
        Err(err) if err.kind() == ErrorKind::AlreadyExists => {
            if !marker.symlink_metadata()?.is_file() || std::fs::read(&marker)? != agent_id.as_bytes() {
                return Err(Error::new(ErrorKind::AlreadyExists, "工作树已由其他代理占用"));
            }
        }
        Err(err) => return Err(err),
    }
    Ok(dest)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileSnap {
    pub path: String,
    pub fingerprint: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SnapChange {
    Added(String),
    Changed(String),
    Removed(String),
}

/// Relative files under `root`. Symlinks and hidden names are skipped.
/// The fingerprint only detects a byte change. It is not a content identity.
pub fn snapshot_tree(root: &std::path::Path) -> std::io::Result<Vec<FileSnap>> {
    let mut found = Vec::new();
    walk_files(root, root, 0, &mut found)?;
    found.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(found)
}

pub fn diff_snapshots(before: &[FileSnap], after: &[FileSnap]) -> Vec<SnapChange> {
    use std::collections::BTreeMap;
    let left: BTreeMap<&str, u64> = before.iter().map(|item| (item.path.as_str(), item.fingerprint)).collect();
    let right: BTreeMap<&str, u64> = after.iter().map(|item| (item.path.as_str(), item.fingerprint)).collect();
    let mut changes = Vec::new();
    for (path, fingerprint) in &right {
        match left.get(path) {
            None => changes.push(SnapChange::Added((*path).to_string())),
            Some(previous) if previous != fingerprint => changes.push(SnapChange::Changed((*path).to_string())),
            Some(_) => {}
        }
    }
    for path in left.keys() {
        if !right.contains_key(path) {
            changes.push(SnapChange::Removed((*path).to_string()));
        }
    }
    changes.sort_by(|left, right| snap_path(left).cmp(snap_path(right)).then_with(|| snap_rank(left).cmp(&snap_rank(right))));
    changes
}

fn snap_path(change: &SnapChange) -> &str {
    match change {
        SnapChange::Added(path) | SnapChange::Changed(path) | SnapChange::Removed(path) => path,
    }
}

fn snap_rank(change: &SnapChange) -> u8 {
    match change {
        SnapChange::Added(_) => 0,
        SnapChange::Changed(_) => 1,
        SnapChange::Removed(_) => 2,
    }
}

fn walk_files(root: &std::path::Path, dir: &std::path::Path, depth: u32, found: &mut Vec<FileSnap>) -> std::io::Result<()> {
    if depth > 8 {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "目录过深"));
    }
    if found.len() > 1024 {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "目录过大"));
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let meta = std::fs::symlink_metadata(&path)?;
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            walk_files(root, &path, depth + 1, found)?;
            continue;
        }
        if !meta.is_file() {
            continue;
        }
        let bytes = std::fs::read(&path)?;
        let relative = path.strip_prefix(root).unwrap_or(&path);
        found.push(FileSnap {
            path: relative.to_string_lossy().replace('\\', "/"),
            fingerprint: fingerprint(&bytes),
        });
    }
    Ok(())
}

fn fingerprint(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn conflict_relative(path: &str, agent_id: &str) -> std::io::Result<std::path::PathBuf> {
    let name = conflict_name(path, agent_id);
    let relative = std::path::PathBuf::from(&name);
    let inside = !name.is_empty()
        && !relative.is_absolute()
        && relative
            .components()
            .all(|component| matches!(component, std::path::Component::Normal(_)));
    if !inside {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "冲突路径必须位于工作区根内",
        ));
    }
    Ok(relative)
}

fn json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push_str(&format!("\\u{:04x}", u32::from(c))),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;

    #[test]
    fn blocks_protected_and_short_names() {
        assert!(protection_reason("repo/.git/config").unwrap().contains(".git"));
        assert!(protection_reason("AGENTS.md").unwrap().contains("agents.md"));
        assert!(protection_reason(".env.local").unwrap().contains(".env"));
        assert!(protection_reason("AGENT~1.MD").unwrap().contains("8.3"));
        assert!(protection_reason("design/pay.md").is_none());
    }

    #[test]
    fn rejects_a_stale_revision_without_changing_the_file() {
        let file = FileSlot { path: "design/pay.md".into(), revision: 3, text: "old".into() };
        assert_eq!(try_write(&file, "design/pay.md", "new", 2), Err(WriteError::Stale { latest: 3 }));
        let next = try_write(&file, "design/pay.md", "new", 3).unwrap();
        assert_eq!(next.revision, 4);
        assert_eq!(next.text, "new");
    }

    #[test]
    fn names_a_conflict_copy_and_preflights_undo() {
        assert_eq!(conflict_name("design/pay.md", "agent b"), "design/pay.conflict-agentb.md");
        assert_eq!(preflight_undo("abc", Some("abc"), false), Ok(()));
        assert_eq!(preflight_undo("abc", Some("zzz"), false), Err(PreflightFlag::Changed));
        assert_eq!(preflight_undo("abc", Some("abc"), true), Err(PreflightFlag::Occupied));
    }

    #[test]
    fn workspace_manifests_do_not_name_forbidden_hosts() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let mut seen = 0;
        for entry in fs::read_dir(&root).unwrap() {
            let path = entry.unwrap().path().join("Cargo.toml");
            if !path.is_file() {
                continue;
            }
            seen += 1;
            let text = fs::read_to_string(&path).unwrap().to_ascii_lowercase();
            for banned in ["tauri", "sea-orm", "specta", "sd-core"] {
                assert!(!text.contains(banned), "{} mentions {banned}", path.display());
            }
        }
        let workspace = fs::read_to_string(root.join("Cargo.toml")).unwrap().to_ascii_lowercase();
        for banned in ["tauri", "sea-orm", "specta", "sd-core"] {
            assert!(!workspace.contains(banned));
        }
        assert!(seen >= 10);
    }

    #[test]
    fn second_acquire_fails_and_holder_can_still_release() {
        let mut turn = WriteTurn::new();
        turn.acquire("alpha").unwrap();
        assert_eq!(turn.acquire("beta"), Err("写令牌被占用"));
        assert_eq!(turn.acquire("alpha"), Err("写令牌被占用"));
        assert_eq!(turn.acquire(""), Err("写令牌无效"));
        turn.release("alpha").unwrap();
        assert!(turn.holder.is_none());
    }

    #[test]
    fn stranger_cannot_release_write_turn() {
        let mut turn = WriteTurn::new();
        assert_eq!(turn.release("beta"), Err("写令牌不属于该代理"));
        turn.acquire("alpha").unwrap();
        assert_eq!(turn.release("beta"), Err("写令牌不属于该代理"));
        assert_eq!(turn.release(""), Err("写令牌无效"));
        assert_eq!(turn.holder.as_deref(), Some("alpha"));
        turn.release("alpha").unwrap();
    }

    #[test]
    fn still_inside_rejects_dotdot_escape_and_accepts_child() {
        assert!(still_inside("design", "design/pay.md"));
        assert!(still_inside("design", "design"));
        assert!(!still_inside("design", "design/../.git/config"));
        assert!(!still_inside("design", "/etc/passwd"));
    }

    #[test]
    fn subtree_lock_blocks_child_and_parent_but_not_siblings() {
        let mut locks = SubtreeLocks::new();
        locks.lock_root("design").unwrap();
        assert_eq!(locks.lock_root("design/pay"), Err("子树已锁"));
        assert_eq!(locks.lock_root("design"), Err("子树已锁"));
        locks.unlock_root("design").unwrap();

        locks.lock_root("design/pay").unwrap();
        assert_eq!(locks.lock_root("design"), Err("子树已锁"));
        locks.lock_root("design/order").unwrap();
        assert_eq!(
            locks.held(),
            ["design/pay".to_string(), "design/order".to_string()].as_slice()
        );
        locks.unlock_root("DESIGN/PAY").unwrap();
        assert_eq!(locks.held(), ["design/order".to_string()].as_slice());
        assert_eq!(locks.unlock_root("design/pay"), Err("子树未锁"));
    }

    #[test]
    fn subtree_lock_rejects_empty_and_dotdot() {
        // fold_path keeps `..` as a segment; it does not drop it or yield empty.
        assert_eq!(fold_path(""), "");
        assert_eq!(fold_path(".."), "..");
        assert_eq!(fold_path("...."), "....");
        assert_eq!(fold_path("."), ".");

        let mut locks = SubtreeLocks::new();
        assert_eq!(locks.lock_root(""), Err("子树无效"));
        assert_eq!(locks.lock_root(".."), Err("子树无效"));
        assert_eq!(locks.lock_root("...."), Err("子树无效"));
        assert_eq!(locks.lock_root("."), Err("子树无效"));
        assert_eq!(locks.lock_root("design/../pay"), Err("子树无效"));
        assert_eq!(locks.lock_root("///"), Err("子树无效"));
        assert!(locks.held().is_empty());
    }

    #[test]
    fn glob_and_same_file_leave_subtree_locks_alone() {
        assert_eq!(matches_glob("design/*.md", "design/pay.md").unwrap(), true);
        assert_eq!(matches_glob("design/*.md", "design/pay.rs").unwrap(), false);
        assert!(matches_glob("[", "design/pay.md").is_err());
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
        assert!(same_path(&manifest, &manifest).unwrap());
        let mut locks = SubtreeLocks::new();
        locks.lock_root("design").unwrap();
        assert_eq!(locks.held(), ["design".to_string()].as_slice());
        assert!(matches_glob("design/*.md", "design/pay.md").unwrap());
        locks.lock_root("notes").unwrap();
        assert_eq!(locks.lock_root("design/pay"), Err("子树已锁"));
    }

    fn scratch_root(label: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "evosim-fs-guard-{label}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("clock")
                .as_nanos()
        ))
    }

    #[test]
    fn enqueue_conflict_writes_the_copy_and_appends_merge_queue() {
        let root = scratch_root("queue");
        let _ = fs::remove_dir_all(&root);
        let bytes = b"left wins the bytes";
        enqueue_conflict(&root, "design/pay.md", "agent b", 7, bytes).unwrap();
        assert_eq!(fs::read(root.join("design/pay.conflict-agentb.md")).unwrap(), bytes);
        assert!(!root.join("worktree").exists());
        assert!(!root.join(".git").exists());
        let queued = fs::read_to_string(root.join("merge-queue.json")).unwrap();
        assert_eq!(
            queued,
            "{\"path\":\"design/pay.md\",\"agent_id\":\"agent b\",\"base_revision\":7}\n"
        );
        enqueue_conflict(&root, "design/a\"b.md", "agent-c", 8, b"second").unwrap();
        let lines: Vec<_> = fs::read_to_string(root.join("merge-queue.json"))
            .unwrap()
            .lines()
            .map(str::to_string)
            .collect();
        assert_eq!(
            lines,
            vec![
                "{\"path\":\"design/pay.md\",\"agent_id\":\"agent b\",\"base_revision\":7}".to_string(),
                "{\"path\":\"design/a\\\"b.md\",\"agent_id\":\"agent-c\",\"base_revision\":8}".to_string(),
            ]
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn enqueue_conflict_refuses_escape_and_protected_paths() {
        let root = scratch_root("guard");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let outside = std::env::temp_dir().join(format!(
            "evosim-fs-guard-escaped-{}.conflict-agent",
            std::process::id()
        ));
        let _ = fs::remove_file(&outside);
        assert!(enqueue_conflict(
            &root,
            &format!("../evosim-fs-guard-escaped-{}", std::process::id()),
            "agent",
            1,
            b"nope"
        )
        .is_err());
        assert!(!outside.exists());
        assert!(enqueue_conflict(&root, ".git/config", "agent", 1, b"nope").is_err());
        assert!(!root.join(".git").exists());
        assert!(!root.join("merge-queue.json").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn open_worktree_creates_an_agent_directory_and_refuses_a_blank_agent() {
        let root = scratch_root("tree");
        let _ = fs::remove_dir_all(&root);
        let dest = open_worktree(&root, "agent b").unwrap();
        assert_eq!(dest, root.join("worktrees").join("agentb"));
        assert_eq!(fs::read_to_string(dest.join("AGENT")).unwrap(), "agent b");
        assert!(open_worktree(&root, "///").is_err());
        assert!(open_worktree(&root, "agentb").is_err());
        assert_eq!(open_worktree(&root, "agent b").unwrap(), dest);
        assert_eq!(fs::read_to_string(dest.join("AGENT")).unwrap(), "agent b");
        assert!(!root.join(".git").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn snapshot_diff_reports_add_change_and_remove() {
        let root = scratch_root("snap");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("design")).unwrap();
        fs::write(root.join("design/pay.md"), b"one").unwrap();
        fs::write(root.join("design/keep.md"), b"same").unwrap();
        std::os::unix::fs::symlink("pay.md", root.join("design/link.md")).unwrap();
        let before = snapshot_tree(&root).unwrap();
        assert_eq!(
            before.iter().map(|item| item.path.as_str()).collect::<Vec<_>>(),
            vec!["design/keep.md", "design/pay.md"]
        );
        fs::write(root.join("design/pay.md"), b"two").unwrap();
        fs::remove_file(root.join("design/keep.md")).unwrap();
        fs::write(root.join("design/new.md"), b"new").unwrap();
        let after = snapshot_tree(&root).unwrap();
        assert_eq!(
            diff_snapshots(&before, &after),
            vec![
                SnapChange::Removed("design/keep.md".into()),
                SnapChange::Added("design/new.md".into()),
                SnapChange::Changed("design/pay.md".into()),
            ]
        );
        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(unix)]
pub mod project;
