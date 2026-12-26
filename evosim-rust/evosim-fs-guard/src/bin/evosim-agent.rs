//! 仅供本机受信任的 CLI 使用。子树是协作锁，命令仍以本机账户运行。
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
    for dir in [&repo, &target] {
        match dir.join("merge-queue.json").symlink_metadata() {
            Ok(m) if m.is_file() && m.len() == 0 => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            _ => return Err(Error::other("请先清空合并队列")),
        }
    }
    let status = Command::new(command)
        .args(args)
        .current_dir(target)
        .env("EVOSIM_SUBTREE", path)
        .status()?;
    Ok(ExitCode::from(status.code().unwrap_or(1) as u8))
}
fn main() -> ExitCode {
    run().unwrap_or_else(|e| {
        eprintln!("{e}");
        ExitCode::FAILURE
    })
}
