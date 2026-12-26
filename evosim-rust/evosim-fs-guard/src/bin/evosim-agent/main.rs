//! 仅供本机受信任的 CLI 使用。子树是协作锁，命令仍以本机账户运行。
mod routing;
use evosim_fs_guard::{fold_path, protection_reason, SubtreeLocks};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, Error},
    path::{Path, PathBuf},
    process::{Command, ExitCode},
};

fn git(root: &Path, args: &[&str]) -> io::Result<PathBuf> {
    let output = Command::new("git").current_dir(root).args(args).output()?;
    if !output.status.success() {
        return Err(Error::other("无法识别 Git 工作树"));
    }
    Ok(PathBuf::from(
        String::from_utf8(output.stdout)
            .map_err(Error::other)?
            .trim_end(),
    )
    .canonicalize()?)
}
fn directory(p: &Path) -> io::Result<()> {
    match fs::create_dir(p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists && p.symlink_metadata()?.is_dir() => {
            Ok(())
        }
        Err(e) => Err(e),
    }
}
fn lock(dir: &Path, name: &str, shared: bool) -> io::Result<File> {
    let path = dir.join(format!("{name}.lock"));
    let f = match File::create_new(&path) {
        Ok(f) => f,
        Err(e)
            if e.kind() == io::ErrorKind::AlreadyExists && path.symlink_metadata()?.is_file() =>
        {
            File::open(path)?
        }
        Err(e) => return Err(e),
    };
    if shared {
        f.try_lock_shared()?
    } else {
        f.try_lock()?
    }
    Ok(f)
}
fn run() -> io::Result<ExitCode> {
    let mut args = std::env::args().skip(1);
    let invalid = || Error::other("用法 evosim-agent <代理名> <相对子树> <可信命令> [参数...]");
    let agent = args.next().ok_or_else(invalid)?;
    let path = args.next().ok_or_else(invalid)?;
    let command = args.next().ok_or_else(invalid)?;
    if agent.is_empty()
        || agent.len() > 48
        || !agent
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        || path
            .split('/')
            .any(|segment| protection_reason(segment).is_some())
        || path.starts_with('/')
        || path.contains(['\\', ':'])
        || path.split('/').any(|s| s.is_empty() || s == ".")
        || protection_reason(&path).is_some()
    {
        return Err(invalid());
    }
    SubtreeLocks::new().lock_root(&path).map_err(Error::other)?;
    let repo = git(Path::new("."), &["rev-parse", "--show-toplevel"])?;
    let common = |p: &Path| {
        git(
            p,
            &["rev-parse", "--path-format=absolute", "--git-common-dir"],
        )
    };
    let base = common(&repo)?.join("evosim");
    directory(&base)?;
    let locks = base.join("lock");
    let trees = base.join("worktrees");
    directory(&locks)?;
    directory(&trees)?;
    let mut held = vec![lock(&locks, &format!("agent-{agent}"), false)?];
    // 祖先共享锁允许兄弟并行，当前子树独占锁排斥自身和后代。
    let folded = fold_path(&path);
    let mut key = String::from("root");
    let mut parts = folded.split('/').peekable();
    while let Some(part) = parts.next() {
        key.push('-');
        key.push_str(part);
        key = format!("{:x}", Sha256::digest(key.as_bytes()));
        held.push(lock(&locks, &key, parts.peek().is_some())?);
    }
    let target = trees.join(&agent);
    match target.symlink_metadata() {
        Ok(m)
            if m.is_dir()
                && git(&target, &["rev-parse", "--show-toplevel"])? == target
                && common(&target)? == common(&repo)? => {}
        Ok(_) => return Err(Error::other("工作树归属不符")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let status = Command::new("git")
                .current_dir(&repo)
                .args(["worktree", "add", "--detach", "--quiet"])
                .arg(&target)
                .arg("HEAD")
                .status()?;
            if !status.success() {
                return Err(Error::other("创建工作树失败"));
            }
        }
        Err(e) => return Err(e),
    }
    let verify = || verify_queue(&repo, &target, &trees, &locks, &agent);
    if command == "--route" {
        return routing::run(args.collect(), &target, &path, verify);
    }
    verify()?;
    let status = Command::new(command)
        .args(args)
        .current_dir(&target)
        .env("EVOSIM_SUBTREE", path)
        .status()?;
    verify()?;
    Ok(ExitCode::from(status.code().unwrap_or(1) as u8))
}

fn edits(tree: &Path) -> io::Result<std::collections::BTreeSet<String>> {
    let mut paths = std::collections::BTreeSet::new();
    for args in [
        &[
            "diff",
            "--no-ext-diff",
            "--no-renames",
            "--name-only",
            "-z",
            "HEAD",
            "--",
        ][..],
        &["ls-files", "--others", "--exclude-standard", "-z"][..],
    ] {
        let out = Command::new("git").current_dir(tree).args(args).output()?;
        if !out.status.success() {
            return Err(Error::other("无法确认工作树的未提交变更"));
        }
        for name in String::from_utf8(out.stdout)
            .map_err(Error::other)?
            .split_terminator('\0')
        {
            if name != "merge-queue.json" {
                paths.insert(name.to_string());
            }
        }
    }
    Ok(paths)
}

// 只在比较未提交路径与写入队列时串行，执行命令期间仍允许不同子树并行。
fn verify_queue(
    repo: &Path,
    target: &Path,
    trees: &Path,
    locks: &Path,
    agent: &str,
) -> io::Result<()> {
    use std::io::Write;
    let gate = File::open(locks)?;
    gate.lock()?;
    for dir in [repo, target] {
        match dir.join("merge-queue.json").symlink_metadata() {
            Ok(m) if m.is_file() && m.len() == 0 => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            _ => return Err(Error::other("请先清空合并队列")),
        }
    }
    let mine = edits(target)?;
    if mine.is_empty() {
        return Ok(());
    }
    let mut records = Vec::new();
    for entry in fs::read_dir(trees)? {
        let entry = entry?;
        let other = entry.path();
        if other == target || !entry.file_type()?.is_dir() || !other.join(".git").try_exists()? {
            continue;
        }
        for path in mine.intersection(&edits(&other)?) {
            let row = serde_json::json!({"path":path,"agents":[agent,entry.file_name().to_string_lossy()]});
            serde_json::to_writer(&mut records, &row)?;
            records.push(b'\n');
        }
    }
    if !records.is_empty() {
        let mut options = fs::OpenOptions::new();
        options.create(true).append(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.custom_flags(rustix::fs::OFlags::NOFOLLOW.bits() as i32);
        }
        let mut queue = options.open(repo.join("merge-queue.json"))?;
        queue.write_all(&records)?;
        queue.sync_all()?;
        return Err(Error::other("多个工作树修改同一路径，请处理合并队列"));
    }
    Ok(())
}
fn main() -> ExitCode {
    run().unwrap_or_else(|e| {
        eprintln!("{e}");
        ExitCode::FAILURE
    })
}
