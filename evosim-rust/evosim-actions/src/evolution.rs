//! Deterministic evolution, roles, and export gates. No image model and no external scheduler.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RolePack {
    pub industry: String,
    pub workspace_id: String,
    pub skills: Vec<&'static str>,
    pub rules: Vec<&'static str>,
    pub tags: Vec<&'static str>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreGoalInput {
    pub front_matter: bool,
    pub headings: bool,
    pub links: bool,
    pub relations: bool,
    pub aggregate: i64,
    pub dimensions: Vec<i64>,
    pub pending_merges: u64,
    pub result_writable: bool,
}

pub fn pre_goal(input: &PreGoalInput) -> (bool, Vec<&'static str>) {
    let gate_ok = input.aggregate >= 75 && input.dimensions.iter().all(|score| *score >= 40);
    let checks = [
        (input.front_matter, "校验前言"),
        (input.headings, "校验标题层级"),
        (input.links, "校验链接"),
        (input.relations, "校验关系基数"),
        (gate_ok, "质量门"),
        (input.pending_merges == 0, "合并队列已清空"),
        (input.result_writable, "result 目录可写"),
    ];
    let failed = checks.into_iter().filter(|(ok, _)| !*ok).map(|(_, name)| name).collect::<Vec<_>>();
    (failed.is_empty(), failed)
}

pub fn load_industry(industry: &str, workspace_id: &str) -> Result<RolePack, &'static str> {
    if workspace_id.trim().is_empty() {
        return Err("参数不合法");
    }
    let (skills, rules, tags): (&[&str], &[&str], &[&str]) = match industry {
        "game" => (&["combat-loop", "economy"], &["战斗状态必须有下游"], &["战斗"]),
        "manufacturing" => (&["bom", "station"], &["工序必须闭合"], &["产线"]),
        "iot" => (&["device-shadow", "telemetry"], &["设备必须有遥测"], &["设备"]),
        "ecommerce" => (&["checkout", "fulfillment"], &["下单后必须锁库存"], &["履约"]),
        "compliance" => (&["audit", "retention"], &["导出必须带收据"], &["合规"]),
        _ => return Err("行业未知"),
    };
    Ok(RolePack {
        industry: industry.to_string(),
        workspace_id: workspace_id.to_string(),
        skills: skills.to_vec(),
        rules: rules.to_vec(),
        tags: tags.to_vec(),
    })
}

pub fn schedule_jobs(commands: &[String]) -> Result<Vec<(String, u64)>, &'static str> {
    if commands.iter().any(|command| command.trim().is_empty()) {
        return Err("参数不合法");
    }
    Ok(commands
        .iter()
        .enumerate()
        .map(|(index, command)| (command.clone(), (index as u64) + 1))
        .collect())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InterfaceExport {
    pub scheduled: bool,
    pub ok: bool,
    pub kept: Vec<&'static str>,
    pub failed_step: Option<&'static str>,
    pub reason: Option<&'static str>,
    pub retries: u8,
}

pub fn export_interfaces(kind: &str, running: bool, fail_at: Option<&str>) -> InterfaceExport {
    if kind != "software" {
        return InterfaceExport {
            scheduled: false,
            ok: false,
            kept: Vec::new(),
            failed_step: None,
            reason: Some("只有软件项目能导出接口资产"),
            retries: 0,
        };
    }
    if !running {
        return InterfaceExport {
            scheduled: false,
            ok: false,
            kept: Vec::new(),
            failed_step: None,
            reason: Some("容器未运行"),
            retries: 0,
        };
    }
    let steps = ["sdk", "openapi", "SKILL.md", "mcp"];
    let mut kept = Vec::new();
    for step in steps {
        if fail_at == Some(step) {
            return InterfaceExport {
                scheduled: true,
                ok: false,
                kept,
                failed_step: Some(step),
                reason: None,
                retries: 1,
            };
        }
        kept.push(step);
    }
    InterfaceExport { scheduled: true, ok: true, kept, failed_step: None, reason: None, retries: 0 }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fact {
    pub id: String,
    pub value: String,
    pub valid_from: String,
    pub valid_to: Option<String>,
    pub access: String,
}

pub fn fact_at<'a>(facts: &'a [Fact], id: &str, at: &str) -> Option<&'a Fact> {
    facts.iter().find(|fact| fact.id == id && fact.valid_from.as_str() <= at && fact.valid_to.as_ref().map(|end| at < end.as_str()).unwrap_or(true))
}

pub fn transfer_memory(records: &[(i64, &str, &str)], role: &str) -> Vec<String> {
    records
        .iter()
        .filter(|(_, _, access)| if *access == "admin" { role == "admin" || role == "auditor" } else { role != "guest" })
        .filter_map(|(score, text, _)| {
            if *score < 60 {
                Some(format!("风险：{text}"))
            } else if *score >= 75 {
                Some(format!("技能：{text}"))
            } else {
                None
            }
        })
        .collect()
}

/// Named events only. This does not draw pixels.
pub fn image_script(node_id: &str, tag: &str, reference: bool) -> Result<Vec<String>, &'static str> {
    if !matches!(tag, "flat" | "line" | "photo") {
        return Err("风格标签不在约定枚举内");
    }
    if node_id.trim().is_empty() {
        return Err("参数不合法");
    }
    Ok(vec![
        format!("sse:context:{node_id}"),
        if reference { "sse:vision".to_string() } else { "sse:no-vision".to_string() },
        format!("sse:style:{tag}"),
        "sse:progress:40".to_string(),
        "sse:progress:100".to_string(),
        "sse:thumbnail".to_string(),
    ])
}

const ARCHIVE_LIMIT: u64 = 2 * 1024 * 1024 * 1024;
const DOWNLOAD_TTL_MS: u64 = 60 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Archive {
    pub id: String,
    pub bytes: u64,
    pub manifest: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ArchiveExport {
    pub ok: bool,
    pub error: Option<&'static str>,
    pub archive: Option<Archive>,
    pub snapshot_ok: bool,
    pub snapshot_error: Option<&'static str>,
    pub reused: bool,
}

/// Pack a code archive. A failed graph snapshot is recorded, not turned into a second archive.
pub fn export_archive(snapshot_ok: bool, bytes: u64, previous: Option<Archive>) -> ArchiveExport {
    let snapshot_error = if snapshot_ok { None } else { Some("图谱快照校验失败") };
    if bytes > ARCHIVE_LIMIT {
        return ArchiveExport {
            ok: false,
            error: Some("代码包超过 2GB"),
            archive: previous.clone(),
            snapshot_ok,
            snapshot_error,
            reused: previous.is_some(),
        };
    }
    let reused = previous.is_some();
    let archive = previous.unwrap_or_else(|| Archive {
        id: format!("arc-{bytes}"),
        bytes,
        manifest: format!("manifest-{bytes}"),
    });
    ArchiveExport { ok: true, error: None, archive: Some(archive), snapshot_ok, snapshot_error, reused }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadStamp {
    pub url: String,
    pub expired: bool,
    pub archive_id: String,
    pub rearchived: bool,
}

/// Local expiry stamp. This is not a signed CDN URL.
pub fn sign_download(archive_id: &str, issued_at: u64, now: u64) -> Result<DownloadStamp, &'static str> {
    if archive_id.trim().is_empty() {
        return Err("参数不合法");
    }
    Ok(DownloadStamp {
        url: format!("https://download.local/{archive_id}?t={issued_at}"),
        expired: now.saturating_sub(issued_at) >= DOWNLOAD_TTL_MS,
        archive_id: archive_id.to_string(),
        rearchived: false,
    })
}

pub fn resign_download(archive_id: &str, now: u64) -> Result<DownloadStamp, &'static str> {
    sign_download(archive_id, now, now)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutlineNode {
    pub level: u32,
    pub title: String,
    pub notes: Vec<String>,
    pub children: Vec<OutlineNode>,
}

pub fn outline_to_tree(markdown: &str) -> Vec<OutlineNode> {
    let mut roots = Vec::new();
    let mut stack: Vec<OutlineNode> = Vec::new();
    for raw in markdown.lines() {
        let trimmed = raw.trim();
        if let Some(title) = heading_title(trimmed) {
            let level = trimmed.chars().take_while(|ch| *ch == '#').count() as u32;
            let node = OutlineNode { level, title, notes: Vec::new(), children: Vec::new() };
            while stack.last().is_some_and(|parent| parent.level >= node.level) {
                let done = stack.pop().expect("stack just had a parent");
                attach(&mut roots, &mut stack, done);
            }
            stack.push(node);
            continue;
        }
        if let Some((level, title)) = list_item(raw) {
            let node = OutlineNode { level, title, notes: Vec::new(), children: Vec::new() };
            attach(&mut roots, &mut stack, node);
            continue;
        }
        if !trimmed.is_empty() {
            if let Some(current) = stack.last_mut() {
                current.notes.push(trimmed.to_string());
            }
        }
    }
    while let Some(done) = stack.pop() {
        attach(&mut roots, &mut stack, done);
    }
    roots
}

fn attach(roots: &mut Vec<OutlineNode>, stack: &mut [OutlineNode], node: OutlineNode) {
    if let Some(parent) = stack.last_mut() {
        parent.children.push(node);
    } else {
        roots.push(node);
    }
}

fn heading_title(trimmed: &str) -> Option<String> {
    let marks = trimmed.chars().take_while(|ch| *ch == '#').count();
    if !(1..=6).contains(&marks) {
        return None;
    }
    let rest = trimmed[marks..].strip_prefix(|ch: char| ch.is_whitespace())?;
    let title = rest.trim();
    if title.is_empty() { None } else { Some(title.to_string()) }
}

fn list_item(raw: &str) -> Option<(u32, String)> {
    let indent = raw.chars().take_while(|ch| *ch == ' ').count();
    let body = &raw[indent..];
    let title = body.strip_prefix("- ").or_else(|| body.strip_prefix("* "))?.trim();
    if title.is_empty() {
        return None;
    }
    Some((7 + (indent / 2) as u32, title.to_string()))
}

pub fn tree_to_outline(nodes: &[OutlineNode]) -> String {
    let mut lines = Vec::new();
    fn emit(lines: &mut Vec<String>, node: &OutlineNode) {
        if node.level <= 6 {
            lines.push(format!("{} {}", "#".repeat(node.level as usize), node.title));
        } else {
            lines.push(format!("{}- {}", "  ".repeat(node.level.saturating_sub(7) as usize), node.title));
        }
        lines.extend(node.notes.iter().cloned());
        for child in &node.children {
            emit(lines, child);
        }
    }
    for node in nodes {
        emit(&mut lines, node);
    }
    lines.join("\n")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MemoryPack {
    pub kind: &'static str,
    pub text: String,
    pub sampled_hash: String,
    pub integrity_hash: String,
}

/// Hash the pack as `memory/team.md`. The asset label is Memory; the file kind stays Markdown.
pub fn export_memory_pack(facts: &[Fact]) -> Result<MemoryPack, &'static str> {
    if facts.is_empty() {
        return Err("空记忆包");
    }
    let text = facts
        .iter()
        .map(|fact| format!("{}@{}={}", fact.id, fact.valid_from, fact.value))
        .collect::<Vec<_>>()
        .join("\n");
    let identity = evosim_content_id::identity_from_bytes("memory/team.md", text.as_bytes()).map_err(|_| "空记忆包")?;
    Ok(MemoryPack {
        kind: "Memory",
        text,
        sampled_hash: identity.sampled_hash,
        integrity_hash: identity.integrity_hash,
    })
}

pub fn phase3(aggregate: i64, dimensions: &[i64], pending_merges: u64, confirmed: bool) -> (bool, Vec<String>, Option<&'static str>) {
    let (_, failed) = pre_goal(&PreGoalInput {
        front_matter: true,
        headings: true,
        links: true,
        relations: true,
        aggregate,
        dimensions: dimensions.to_vec(),
        pending_merges,
        result_writable: true,
    });
    let mut failures: Vec<String> = failed.into_iter().map(str::to_string).collect();
    if !confirmed {
        failures.push("确认弹窗未通过".to_string());
    }
    if dimensions.iter().any(|score| *score < 40) {
        failures.push("质量门：维度低于 40".to_string());
    }
    if aggregate < 75 {
        failures.push("质量门：综合分低于 75".to_string());
    }
    let mut unique = Vec::new();
    for item in failures {
        if !unique.contains(&item) {
            unique.push(item);
        }
    }
    if unique.is_empty() { (true, unique, Some("result/order-service.ts")) } else { (false, unique, None) }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExternalAnswer {
    pub ok: bool,
    pub error: Option<&'static str>,
    pub mode: Option<&'static str>,
    pub remote: bool,
    pub citation: Option<String>,
}

/// Local citation only. `remote` stays false because this process does not call ApiForge.
pub fn query_external(reachable: bool, embedding_quota: i64, query: &str) -> Result<ExternalAnswer, &'static str> {
    if query.trim().is_empty() {
        return Err("参数不合法");
    }
    if !reachable {
        return Ok(ExternalAnswer {
            ok: false,
            error: Some("ApiForge 不可达，等待恢复"),
            mode: None,
            remote: false,
            citation: None,
        });
    }
    let mode = if embedding_quota > 0 { "embed" } else { "bm25" };
    Ok(ExternalAnswer {
        ok: true,
        error: None,
        mode: Some(mode),
        remote: false,
        citation: Some(format!("apiforge://kb/{}#1", percent_encode(query))),
    })
}

fn percent_encode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EditorComponent {
    pub id: String,
    pub region: String,
    pub title: String,
}

pub fn validate_component(component: &EditorComponent) -> Result<(), Vec<&'static str>> {
    let mut errors = Vec::new();
    if component.id.trim().is_empty() {
        errors.push("缺少 id");
    }
    if component.title.trim().is_empty() {
        errors.push("缺少 title");
    }
    if !matches!(component.region.as_str(), "sidebar" | "top" | "bottom" | "menu") {
        errors.push("region 不合法");
    }
    if errors.is_empty() { Ok(()) } else { Err(errors) }
}

pub fn draft_component(list: &mut Vec<EditorComponent>, component: EditorComponent) -> Result<(), Vec<&'static str>> {
    validate_component(&component)?;
    if let Some(slot) = list.iter_mut().find(|item| item.id == component.id) {
        *slot = component;
    } else {
        list.push(component);
    }
    Ok(())
}

pub fn commit_components(list: &[EditorComponent]) -> Result<(), &'static str> {
    if list.iter().any(|item| validate_component(item).is_err()) {
        Err("组件不合法")
    } else {
        Ok(())
    }
}

fn banned_tokens() -> Vec<String> {
    vec![
        format!("{}{}", "tagspaces", "pro/"),
        format!("{}{}{}", "@", "tagspaces", "pro/"),
        format!("{}{}", "Pro.", "exportAsCsv"),
        format!("{}{}", "Pro.", "UI.AiGenerationDialog"),
        format!("{}{}{}", "Pro.", "context", "Providers.AiTemplatesContext"),
        format!("{}{}{}", "Pro.", "context", "Providers.FileTemplatesContext"),
        format!("{}{}{}", "public/modules/@", "tagspaces", "pro/"),
    ]
}

pub fn compliance_clean(source: &str) -> bool {
    !banned_tokens().iter().any(|token| source.contains(token))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pre_goal_lists_each_failed_check_and_role_pack_is_fixed() {
        let (ok, failed) = pre_goal(&PreGoalInput {
            front_matter: false,
            headings: true,
            links: true,
            relations: true,
            aggregate: 80,
            dimensions: vec![90],
            pending_merges: 1,
            result_writable: true,
        });
        assert!(!ok);
        assert_eq!(failed, vec!["校验前言", "合并队列已清空"]);
        let pack = load_industry("ecommerce", "shop").unwrap();
        assert_eq!(pack.skills, vec!["checkout", "fulfillment"]);
        assert_eq!(pack.tags, vec!["履约"]);
        assert_eq!(load_industry("nope", "shop"), Err("行业未知"));
        assert_eq!(load_industry("game", "  "), Err("参数不合法"));
    }

    #[test]
    fn jobs_interfaces_memory_and_image_script_stay_closed() {
        assert_eq!(schedule_jobs(&["echo".into()]).unwrap(), vec![("echo".into(), 1)]);
        assert!(schedule_jobs(&["".into()]).is_err());
        let stopped = export_interfaces("document", true, None);
        assert_eq!(stopped.reason, Some("只有软件项目能导出接口资产"));
        let failed = export_interfaces("software", true, Some("openapi"));
        assert_eq!(failed.kept, vec!["sdk"]);
        assert_eq!(failed.retries, 1);
        let facts = vec![Fact {
            id: "f1".into(),
            value: "锁库存".into(),
            valid_from: "2026-01-01".into(),
            valid_to: Some("2026-06-01".into()),
            access: "team".into(),
        }];
        assert_eq!(fact_at(&facts, "f1", "2026-03-01").unwrap().value, "锁库存");
        assert!(fact_at(&facts, "f1", "2026-06-01").is_none());
        let moved = transfer_memory(&[(50, "旧接口", "team"), (80, "锁库存", "admin"), (70, "中间", "team")], "member");
        assert_eq!(moved, vec!["风险：旧接口".to_string()]);
        assert!(image_script("pay", "watercolor", false).is_err());
        let events = image_script("pay", "flat", false).unwrap();
        assert!(events.iter().all(|event| event.starts_with("sse:")));
        assert!(!events.iter().any(|event| event.contains("png")));
    }

    #[test]
    fn archive_outline_and_memory_pack_have_hard_limits() {
        let made = export_archive(false, 12, None);
        assert!(made.ok);
        assert_eq!(made.snapshot_error, Some("图谱快照校验失败"));
        assert_eq!(made.archive.as_ref().unwrap().id, "arc-12");
        let again = export_archive(true, 99, made.archive.clone());
        assert!(again.reused);
        assert_eq!(again.archive.as_ref().unwrap().bytes, 12);
        let too_big = export_archive(true, 2 * 1024 * 1024 * 1024 + 1, None);
        assert_eq!(too_big.error, Some("代码包超过 2GB"));
        assert!(too_big.archive.is_none());

        let fresh = sign_download("arc-12", 0, 60 * 60 * 1000).unwrap();
        assert!(fresh.expired);
        assert_eq!(fresh.url, "https://download.local/arc-12?t=0");
        let renewed = resign_download("arc-12", 5_000).unwrap();
        assert!(!renewed.expired);
        assert!(!renewed.rearchived);
        assert!(sign_download(" ", 0, 0).is_err());

        let source = "# 支付\n锁库存\n- 下单\n## 失败\n超时\n";
        let tree = outline_to_tree(source);
        assert_eq!(tree.len(), 1);
        assert_eq!(tree[0].title, "支付");
        assert_eq!(tree[0].notes, vec!["锁库存".to_string()]);
        assert_eq!(tree[0].children[0].title, "下单");
        assert_eq!(tree[0].children[1].title, "失败");
        assert_eq!(tree_to_outline(&tree), "# 支付\n锁库存\n- 下单\n## 失败\n超时");

        assert_eq!(export_memory_pack(&[]).unwrap_err(), "空记忆包");
        let pack = export_memory_pack(&[Fact {
            id: "f1".into(),
            value: "锁库存".into(),
            valid_from: "2026-01-01".into(),
            valid_to: None,
            access: "team".into(),
        }])
        .unwrap();
        assert_eq!(pack.kind, "Memory");
        assert_eq!(pack.sampled_hash, pack.integrity_hash);
        assert_eq!(pack.sampled_hash.len(), 64);
        assert_eq!(evosim_content_id::kind_from_path("memory/team.md"), evosim_content_id::ContentKind::Markdown);
    }

    #[test]
    fn phase_external_and_components_do_not_call_out() {
        let (ok, failures, result) = phase3(60, &[30, 80], 1, false);
        assert!(!ok);
        assert!(result.is_none());
        assert!(failures.iter().any(|item| item == "确认弹窗未通过"));
        assert!(failures.iter().any(|item| item == "质量门：维度低于 40"));
        assert!(failures.iter().any(|item| item == "质量门：综合分低于 75"));
        let (ok, failures, result) = phase3(88, &[80, 90], 0, true);
        assert!(ok);
        assert!(failures.is_empty());
        assert_eq!(result, Some("result/order-service.ts"));

        let down = query_external(false, 0, "库存").unwrap();
        assert!(!down.ok);
        assert!(!down.remote);
        assert_eq!(down.error, Some("ApiForge 不可达，等待恢复"));
        let local = query_external(true, 0, "库存").unwrap();
        assert!(local.ok);
        assert!(!local.remote);
        assert_eq!(local.mode, Some("bm25"));
        assert!(local.citation.unwrap().starts_with("apiforge://kb/"));
        assert!(query_external(true, 1, "  ").is_err());

        let mut list = Vec::new();
        assert!(draft_component(&mut list, EditorComponent { id: "  ".into(), region: "sidebar".into(), title: "栏".into() }).is_err());
        draft_component(&mut list, EditorComponent { id: "side".into(), region: "sidebar".into(), title: "栏".into() }).unwrap();
        draft_component(&mut list, EditorComponent { id: "side".into(), region: "top".into(), title: "顶".into() }).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].region, "top");
        assert!(commit_components(&list).is_ok());
        list[0].region = "dock".into();
        assert_eq!(commit_components(&list), Err("组件不合法"));
        assert!(compliance_clean("evosim panel"));
        let dirty = format!("import from {}{}", "tagspaces", "pro/x");
        assert!(!compliance_clean(&dirty));
    }
}
