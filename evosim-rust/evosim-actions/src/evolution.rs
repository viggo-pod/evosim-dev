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
}
