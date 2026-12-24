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
}
