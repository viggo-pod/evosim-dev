//! 配置文件由本机操作者显式指定，可信程度须等同于可执行程序。
use serde::Deserialize;
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::{self, Error},
    path::Path,
    process::{Command, ExitCode},
    time::{Duration, Instant},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Routes {
    timeout_ms: u64,
    models: BTreeMap<String, String>,
    profiles: Vec<Profile>,
    fallback: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Profile {
    name: String,
    tags: Vec<String>,
    argv: Vec<String>,
}

pub(super) fn run(
    args: Vec<String>,
    target: &Path,
    path: &str,
    verify: impl Fn() -> io::Result<()>,
) -> io::Result<ExitCode> {
    let invalid =
        || Error::other("用法 --route 配置.json 场景 main|planner|fast [--cli 名称] -- [参数...]");
    let [config, scene, tier, rest @ ..] = args.as_slice() else {
        return Err(invalid());
    };
    if scene.trim().is_empty() || !matches!(tier.as_str(), "main" | "planner" | "fast") {
        return Err(invalid());
    }
    let (choice, extra) = match rest {
        [flag, name, sep, extra @ ..] if flag == "--cli" && sep == "--" => (Some(name), extra),
        [sep, extra @ ..] if sep == "--" => (None, extra),
        _ => return Err(invalid()),
    };
    let cfg: Routes = serde_json::from_slice(&fs::read(config)?)?;
    let mut names = HashSet::new();
    if !(1..=86_400_000).contains(&cfg.timeout_ms)
        || cfg.profiles.iter().any(|p| {
            p.name.trim().is_empty()
                || !names.insert(&p.name)
                || p.argv.first().is_none_or(|v| v.trim().is_empty())
        })
    {
        return Err(Error::other("超时、命令或代理名称无效"));
    }
    let model = cfg
        .models
        .get(tier)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(invalid)?;
    let lookup = |id: &str| {
        cfg.profiles
            .iter()
            .find(|p| p.name == id)
            .ok_or_else(|| Error::other("未注册的 CLI"))
    };
    let fallback = lookup(&cfg.fallback)?;
    let recommended = cfg.profiles.iter().find(|p| p.tags.contains(scene));
    let primary = match choice {
        Some(id) => lookup(id)?,
        None => recommended.ok_or_else(|| Error::other("场景没有推荐项，请用 --cli 指定"))?,
    };
    eprintln!(
        "场景 {scene} 推荐 {}，使用 {}，模型层 {tier}",
        recommended.map_or("无", |p| &p.name),
        primary.name
    );
    // 首次执行加两次重试，之后仅执行一次单代理命令。每次重试都重新检查合并队列。
    for i in 1..=4 {
        verify()?;
        let (profile, mode, attempt) = if i <= 3 {
            (primary, "multi", i)
        } else {
            eprintln!("多代理重试耗尽，降级为单代理 {}", fallback.name);
            (fallback, "single", 1)
        };
        let mut cmd = Command::new(&profile.argv[0]);
        cmd.current_dir(target)
            .args(
                profile.argv[1..]
                    .iter()
                    .map(|v| if v == "{model}" { model } else { v }),
            )
            .args(extra)
            .env("EVOSIM_SUBTREE", path)
            .env("EVOSIM_MODE", mode)
            .env("EVOSIM_ATTEMPT", attempt.to_string())
            .env("EVOSIM_MODEL", model)
            .env("EVOSIM_SCENE", scene);
        let code = invoke(cmd, Duration::from_millis(cfg.timeout_ms))?;
        verify()?;
        if code == 0 {
            return Ok(ExitCode::SUCCESS);
        }
        eprintln!("{} 第 {attempt} 次失败，退出码 {code}", profile.name);
        if i == 4 {
            return Ok(ExitCode::from(code));
        }
    }
    unreachable!()
}

fn invoke(mut cmd: Command, timeout: Duration) -> io::Result<u8> {
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(e) => {
            eprintln!("启动失败 {e}");
            return Ok(127);
        }
    };
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(if status.success() {
                0
            } else {
                status
                    .code()
                    .and_then(|v| u8::try_from(v).ok())
                    .unwrap_or(1)
            });
        }
        if start.elapsed() >= timeout {
            eprintln!("执行超时，停止本次任务");
            #[cfg(unix)]
            {
                use rustix::process::{kill_process_group, Pid, Signal};
                if let Some(pid) = Pid::from_raw(child.id() as i32) {
                    if let Err(e) = kill_process_group(pid, Signal::KILL) {
                        if e != rustix::io::Errno::SRCH {
                            child.kill()?;
                            child.wait()?;
                            return Err(e.into());
                        }
                    }
                }
            }
            #[cfg(not(unix))]
            child.kill()?;
            child.wait()?;
            return Ok(124);
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}
