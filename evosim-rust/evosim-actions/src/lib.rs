//! Durable workflow runs and a read-only action catalog.

mod evolution;
mod strategy;
pub use evolution::{
    check_interface_project, INTERFACE_FORMATS, commit_components, compliance_clean, draft_component, export_archive, export_memory_pack, fact_at,
    image_script, load_industry, outline_to_tree, phase3, pre_goal, resign_download, schedule_jobs, sign_download,
    memory_visible, transfer_memory, tree_to_outline, validate_component, Archive, ArchiveExport, DownloadStamp, EditorComponent, Fact,
    MemoryPack, OutlineNode, PreGoalInput, RolePack,
};
pub use strategy::{
    resolve, AgentStrategy, CodeStep, ConfirmEach, FreeLayout, HierarchyLayout, LayoutStrategy, LexicalOrder,
    LlmStep, PlanOnly, ReverseOrder, SearchStrategy, StrategyContract, WorkflowStepStrategy,
};

use std::collections::{HashMap, HashSet, VecDeque};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    pub id: String,
    pub needs: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Status {
    Pending,
    Success,
    Failed,
}

struct RunRecord {
    digest: String,
    order: Vec<String>,
    status: HashMap<String, Status>,
}

pub struct Runs {
    by_key: HashMap<String, String>,
    by_id: HashMap<String, RunRecord>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Submitted {
    pub run_id: String,
    pub reused: bool,
}

impl Runs {
    pub fn new() -> Self {
        Self { by_key: HashMap::new(), by_id: HashMap::new() }
    }

    pub fn submit(&mut self, key: &str, digest: &str, steps: &[Step]) -> Result<Submitted, &'static str> {
        let order = compile(steps)?;
        if let Some(run_id) = self.by_key.get(key) {
            let existing = &self.by_id[run_id];
            return if existing.digest == digest && existing.order == order {
                Ok(Submitted { run_id: run_id.clone(), reused: true })
            } else {
                Err("摘要不一致")
            };
        }
        let mut status = HashMap::new();
        for id in &order {
            status.insert(id.clone(), Status::Pending);
        }
        let run_id = format!("run:{key}");
        self.by_key.insert(key.to_string(), run_id.clone());
        self.by_id.insert(run_id.clone(), RunRecord { digest: digest.to_string(), order, status });
        Ok(Submitted { run_id, reused: false })
    }

    pub fn interrupt(&mut self, run_id: &str, after_id: &str) {
        let Some(run) = self.by_id.get_mut(run_id) else { return };
        let Some(index) = run.order.iter().position(|id| id == after_id) else { return };
        for id in run.order.iter().take(index + 1) {
            run.status.insert(id.clone(), Status::Success);
        }
        if let Some(next) = run.order.get(index + 1) {
            if run.status.get(next) != Some(&Status::Success) {
                run.status.insert(next.clone(), Status::Failed);
            }
        }
    }

    pub fn resume(&mut self, run_id: &str) -> Result<Vec<String>, &'static str> {
        let Some(run) = self.by_id.get_mut(run_id) else { return Err("没有这个运行") };
        let mut ran = Vec::new();
        for id in run.order.clone() {
            if run.status.get(&id) == Some(&Status::Success) {
                continue;
            }
            run.status.insert(id.clone(), Status::Success);
            ran.push(id);
        }
        Ok(ran)
    }

    pub fn count(&self, key: &str) -> usize {
        usize::from(self.by_key.contains_key(key))
    }
}

impl Default for Runs {
    fn default() -> Self {
        Self::new()
    }
}

pub fn compile(steps: &[Step]) -> Result<Vec<String>, &'static str> {
    let ids: HashSet<&str> = steps.iter().map(|step| step.id.as_str()).collect();
    for step in steps {
        for need in &step.needs {
            if !ids.contains(need.as_str()) {
                return Err("缺少依赖");
            }
        }
    }
    if steps.is_empty() || ids.len() != steps.len() || ids.iter().any(|id| id.trim().is_empty()) {
        return Err("工作流步骤标识为空或重复");
    }
    let mut pending: Vec<&Step> = steps.iter().collect();
    pending.sort_by(|left, right| left.id.cmp(&right.id));
    let mut done = HashSet::new();
    let mut order = Vec::new();
    while !pending.is_empty() {
        let Some(index) = pending.iter().position(|step| step.needs.iter().all(|need| done.contains(need.as_str()))) else {
            return Err("工作流存在环");
        };
        let step = pending.remove(index);
        done.insert(step.id.as_str());
        order.push(step.id.clone());
    }
    Ok(order)
}

pub const STEP_KINDS: [&str; 5] = ["llm", "retrieve", "tool", "condition", "code"];

pub struct TypedStep {
    pub id: String,
    pub kind: String,
    pub needs: Vec<String>,
}

pub fn compile_typed(steps: &[TypedStep], allowed_roots: &[&str]) -> Result<Vec<String>, &'static str> {
    for step in steps {
        if !STEP_KINDS.contains(&step.kind.as_str()) {
            return Err("未知步骤类型");
        }
    }
    let plain: Vec<Step> = steps
        .iter()
        .map(|step| Step { id: step.id.clone(), needs: step.needs.clone() })
        .collect();
    let order = compile(&plain)?;
    if !allowed_roots.is_empty() {
        for step in steps {
            if step.needs.is_empty() && !allowed_roots.contains(&step.id.as_str()) {
                return Err("起点不在允许集合");
            }
        }
    }
    Ok(order)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StepOutput {
    pub id: String,
    pub kind: String,
    pub status: &'static str,
    pub detail: String,
}

/// Runs a compiled workflow locally. `llm` has no model. `code` is never executed.
pub fn run_typed(steps: &[TypedStep], allowed_roots: &[&str], docs: &[(&str, &str)]) -> Result<Vec<StepOutput>, &'static str> {
    let order = compile_typed(steps, allowed_roots)?;
    let mut outputs = Vec::new();
    for id in order {
        let step = steps.iter().find(|step| step.id == id).ok_or("缺少依赖")?;
        outputs.push(run_step(step, docs)?);
    }
    Ok(outputs)
}

/// 仅在调用方已完成拓扑检查后执行单步，不重放已保存步骤。
pub fn run_step(step: &TypedStep, docs: &[(&str, &str)]) -> Result<StepOutput, &'static str> {
    let (status, detail) = match step.kind.as_str() {
        "llm" => ("degraded", "未加载语言模型".to_string()),
        "retrieve" => {
            let hits = docs
                .iter()
                .filter(|(_, text)| text.contains(step.id.as_str()))
                .map(|(doc_id, _)| (*doc_id).to_string())
                .collect::<Vec<_>>();
            ("done", hits.join(","))
        }
        "tool" => ("refused", "工具未注册".to_string()),
        "condition" => {
            if step.needs.is_empty() {
                ("refused", "条件缺少依赖".to_string())
            } else {
                ("done", step.needs.join(","))
            }
        }
        "code" => ("refused", "拒绝执行任意代码".to_string()),
        _ => return Err("未知步骤类型"),
    };
    Ok(StepOutput { id: step.id.clone(), kind: step.kind.clone(), status, detail })
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuggestionNode {
    pub id: String,
    pub title: String,
    pub score: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Suggestion {
    pub id: String,
    pub node_id: String,
    pub kind: &'static str,
    pub reason: String,
}

pub fn suggest(nodes: &[SuggestionNode], edges: &[(&str, &str)], ignored: &[&str]) -> Vec<Suggestion> {
    let skip: HashSet<&str> = ignored.iter().copied().collect();
    let mut linked = HashSet::new();
    for (from, to) in edges {
        linked.insert(*from);
        linked.insert(*to);
    }
    let mut ranked = Vec::new();
    for node in nodes {
        if skip.contains(node.id.as_str()) {
            continue;
        }
        if let Some(score) = node.score {
            if score < 40 {
                let id = format!("low-score:{}", node.id);
                if !skip.contains(id.as_str()) {
                    ranked.push((score, Suggestion {
                        id,
                        node_id: node.id.clone(),
                        kind: "low-score",
                        reason: format!("{}质量分 {score} 低于 40", node.title),
                    }));
                }
            }
        }
        if !linked.contains(node.id.as_str()) {
            let id = format!("isolated:{}", node.id);
            if !skip.contains(id.as_str()) {
                ranked.push((i32::MAX, Suggestion {
                    id,
                    node_id: node.id.clone(),
                    kind: "isolated",
                    reason: format!("{}是孤立节点", node.title),
                }));
            }
        }
    }
    ranked.sort_by(|left, right| {
        left.0.cmp(&right.0).then_with(|| left.1.node_id.cmp(&right.1.node_id)).then_with(|| left.1.kind.cmp(right.1.kind))
    });
    ranked.into_iter().map(|(_, suggestion)| suggestion).collect()
}

pub fn extract_btw(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| line.trim().strip_prefix("/btw "))
        .map(str::trim)
        .filter(|gap| !gap.is_empty())
        .map(str::to_string)
        .collect()
}

pub struct WeightedEdge<'a> {
    pub from: &'a str,
    pub to: &'a str,
    pub weight: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImpactBeat {
    pub step: usize,
    pub node_id: String,
    pub weight: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Impact {
    pub weights: Vec<(String, i64)>,
    pub beats: Vec<ImpactBeat>,
}

pub fn impact(edges: &[WeightedEdge<'_>], origin: &str) -> Impact {
    let mut outgoing: HashMap<&str, Vec<(&str, i64)>> = HashMap::new();
    for edge in edges {
        outgoing.entry(edge.from).or_default().push((edge.to, edge.weight.max(0)));
    }
    if outgoing.get(origin).is_none_or(|next| next.is_empty()) {
        return Impact { weights: Vec::new(), beats: Vec::new() };
    }

    // 先固定最短跳数回放顺序。汇合节点须等待所有可达前驱提供权重。
    for targets in outgoing.values_mut() {
        targets.sort_unstable();
    }
    let mut degree = HashMap::from([(origin, 0usize)]);
    let mut queue = VecDeque::from([origin]);
    let mut order = vec![];
    while let Some(node) = queue.pop_front() {
        order.push(node);
        for &(to, _) in outgoing.get(node).into_iter().flatten() {
            let count = degree.entry(to).or_insert_with(|| { queue.push_back(to); 0 });
            *count += 1;
        }
    }
    let mut best = HashMap::from([(origin, 0i64)]);
    let mut pending = std::collections::BTreeSet::from([origin]);
    let mut cursor = 0;
    let mut settled = HashSet::new();
    while settled.len() < order.len() {
        // 有环时从首个已触达但尚未结算的节点切开回边，禁止重复叠加。
        let node = pending.pop_first().unwrap_or_else(|| {
            while settled.contains(order[cursor]) { cursor += 1; }
            order[cursor]
        });
        settled.insert(node);
        let base = best[node];
        for &(to, weight) in outgoing.get(node).into_iter().flatten() {
            if settled.contains(to) { continue; }
            let score = best.entry(to).or_insert(0);
            *score = (*score).max(base.saturating_add(weight));
            let count = degree.get_mut(to).unwrap();
            *count -= 1;
            if *count == 0 { pending.insert(to); }
        }
    }
    let beats = order.into_iter().enumerate().skip(1).map(|(step, id)| {
        ImpactBeat { step, node_id: id.to_owned(), weight: best[id] }
    }).collect();
    let mut weights: Vec<(String, i64)> = best
        .into_iter()
        .filter(|(id, _)| *id != origin)
        .map(|(id, weight)| (id.to_string(), weight))
        .collect();
    weights.sort_by(|left, right| left.0.cmp(&right.0));
    Impact { weights, beats }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExecutedStep {
    pub index: usize,
    pub name: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StepSubmission {
    pub error: Option<&'static str>,
    pub executed: Vec<ExecutedStep>,
}

pub fn submit_steps(schema_ok: bool) -> StepSubmission {
    if !schema_ok {
        return StepSubmission { error: Some("结构校验失败"), executed: Vec::new() };
    }
    const NAMES: [&str; 5] = ["影响范围", "结构校验", "缺口分析", "变化总结", "联动报告"];
    let executed = NAMES
        .into_iter()
        .enumerate()
        .map(|(offset, name)| ExecutedStep { index: offset + 1, name })
        .collect();
    StepSubmission { error: None, executed }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActionRecord {
    pub id: String,
    pub name: &'static str,
    pub status: &'static str,
    pub blocked_reason: Option<&'static str>,
    pub assigned_to: Option<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
}

pub struct Catalog {
    next: u64,
    pub actions: Vec<ActionRecord>,
}

impl Catalog {
    pub fn new() -> Self {
        Self { next: 0, actions: Vec::new() }
    }

    pub fn invoke_create(&mut self, title: &str, block: bool) -> Result<ActionRecord, &'static str> {
        if title.trim().is_empty() {
            return Err("参数不合法");
        }
        self.push("create-module", block, None, None, None)
    }

    pub fn invoke_link(&mut self, from: &str, to: &str, block: bool) -> Result<ActionRecord, &'static str> {
        if from.is_empty() || to.is_empty() {
            return Err("参数不合法");
        }
        self.push("link-nodes", block, None, None, None)
    }

    /// One done `close-gap` action per non-empty `/btw` gap.
    /// Assignment is stored on the action record only. Nothing is written to an ontology database.
    pub fn open_gaps(
        &mut self,
        text: &str,
        assigned_to: &str,
        priority: &str,
        due_date: &str,
    ) -> Result<Vec<ActionRecord>, &'static str> {
        if assigned_to.trim().is_empty() {
            return Err("参数不合法");
        }
        let assigned_to = assigned_to.to_string();
        let priority = priority.to_string();
        let due_date = due_date.to_string();
        let mut opened = Vec::new();
        for _gap in extract_btw(text) {
            let Ok(action) = self.push(
                "close-gap",
                false,
                Some(assigned_to.clone()),
                Some(priority.clone()),
                Some(due_date.clone()),
            ) else {
                continue;
            };
            opened.push(action);
        }
        Ok(opened)
    }

    fn push(
        &mut self,
        name: &'static str,
        block: bool,
        assigned_to: Option<String>,
        priority: Option<String>,
        due_date: Option<String>,
    ) -> Result<ActionRecord, &'static str> {
        self.next += 1;
        let action = ActionRecord {
            id: format!("act-{}", self.next),
            name,
            status: if block { "blocked" } else { "done" },
            blocked_reason: if block { Some("需要确认后才能改图。") } else { None },
            assigned_to,
            priority,
            due_date,
        };
        self.actions.push(action.clone());
        Ok(action)
    }
}

impl Default for Catalog {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(id: &str, needs: &[&str]) -> Step {
        Step { id: id.into(), needs: needs.iter().map(|need| (*need).to_string()).collect() }
    }

    #[test]
    fn replays_one_run_and_resumes_after_an_interrupt() {
        let steps = [step("c", &["a"]), step("b", &[]), step("a", &[])];
        let mut runs = Runs::new();
        let first = runs.submit("pay", "abc", &steps).unwrap();
        let second = runs.submit("pay", "abc", &steps).unwrap();
        assert!(second.reused);
        assert_eq!(second.run_id, first.run_id);
        assert_eq!(runs.count("pay"), 1);
        assert_eq!(runs.submit("pay", "zzz", &steps).unwrap_err(), "摘要不一致");
        assert_eq!(runs.submit("loop", "abc", &[step("a", &["b"]), step("b", &["a"])]).unwrap_err(), "工作流存在环");
        assert_eq!(runs.submit("missing", "abc", &[step("a", &["gone"])]).unwrap_err(), "缺少依赖");

        runs.interrupt(&first.run_id, "a");
        assert_eq!(runs.resume(&first.run_id).unwrap(), vec!["b".to_string(), "c".to_string()]);
        runs.interrupt(&first.run_id, "a");
        assert!(runs.resume(&first.run_id).unwrap().is_empty());
        assert!(runs.submit("pay", "abc", &[step("x", &[])]).is_err());
        assert!(compile(&[step("a", &[]), step("a", &[])]).is_err());
        assert!(runs.resume("missing-run").is_err());
    }

    #[test]
    fn suggestions_are_read_only_and_actions_do_not_touch_nodes() {
        let nodes = [
            SuggestionNode { id: "pay".into(), title: "支付".into(), score: Some(20) },
            SuggestionNode { id: "order".into(), title: "订单".into(), score: Some(90) },
        ];
        let suggestions = suggest(&nodes, &[], &[]);
        assert_eq!(suggestions[0].kind, "low-score");
        assert_eq!(suggestions[1].kind, "isolated");
        assert_eq!(nodes[0].title, "支付");
        assert!(suggest(&nodes, &[], &["pay", "low-score:order"]).iter().all(|item| item.node_id != "pay"));
        assert_eq!(extract_btw("ok\n/btw 补上退款\n/btw  "), vec!["补上退款".to_string()]);

        let mut catalog = Catalog::new();
        assert!(catalog.invoke_create("  ", false).is_err());
        let blocked = catalog.invoke_link("pay", "order", true).unwrap();
        assert_eq!(blocked.status, "blocked");
        assert_eq!(catalog.actions.len(), 1);
    }

    #[test]
    fn impact_weights_follow_one_downstream_pass() {
        let chain = [
            WeightedEdge { from: "a", to: "b", weight: 2 },
            WeightedEdge { from: "b", to: "c", weight: 3 },
        ];
        assert_eq!(impact(&chain, "a").weights, vec![("b".into(), 2), ("c".into(), 5)]);

        let cycle = [
            WeightedEdge { from: "a", to: "b", weight: 4 },
            WeightedEdge { from: "b", to: "a", weight: 9 },
        ];
        assert_eq!(impact(&cycle, "a").weights, vec![("b".into(), 4)]);

        let negative = [
            WeightedEdge { from: "a", to: "b", weight: -5 },
            WeightedEdge { from: "b", to: "c", weight: 3 },
        ];
        assert_eq!(impact(&negative, "a").weights, vec![("b".into(), 0), ("c".into(), 3)]);

        let later = [
            WeightedEdge { from: "a", to: "b", weight: 1 },
            WeightedEdge { from: "a", to: "c", weight: 1 },
            WeightedEdge { from: "b", to: "d", weight: 1 },
            WeightedEdge { from: "c", to: "b", weight: 50 },
        ];
        let later_impact = impact(&later, "a");
        assert_eq!(later_impact.weights, vec![("b".into(), 51), ("c".into(), 1), ("d".into(), 52)]);
        assert_eq!(
            later_impact.beats,
            vec![
                ImpactBeat { step: 1, node_id: "b".into(), weight: 51 },
                ImpactBeat { step: 2, node_id: "c".into(), weight: 1 },
                ImpactBeat { step: 3, node_id: "d".into(), weight: 52 },
            ]
        );

        assert!(impact(&chain, "c").weights.is_empty());
        assert!(impact(&[], "a").weights.is_empty());
        assert!(impact(&[WeightedEdge { from: "b", to: "c", weight: 1 }], "a").weights.is_empty());
    }

    #[test]
    fn impact_beats_follow_two_hops_stop_on_cycles_and_stay_empty_when_isolated() {
        let chain = [
            WeightedEdge { from: "a", to: "b", weight: 2 },
            WeightedEdge { from: "b", to: "c", weight: 3 },
        ];
        let two_hops = impact(&chain, "a");
        assert_eq!(two_hops.weights, vec![("b".into(), 2), ("c".into(), 5)]);
        assert_eq!(
            two_hops.beats,
            vec![
                ImpactBeat { step: 1, node_id: "b".into(), weight: 2 },
                ImpactBeat { step: 2, node_id: "c".into(), weight: 5 },
            ]
        );

        let cycle = [
            WeightedEdge { from: "a", to: "b", weight: 4 },
            WeightedEdge { from: "b", to: "a", weight: 9 },
        ];
        let looped = impact(&cycle, "a");
        assert_eq!(looped.weights, vec![("b".into(), 4)]);
        assert_eq!(looped.beats, vec![ImpactBeat { step: 1, node_id: "b".into(), weight: 4 }]);

        let longer = [
            WeightedEdge { from: "a", to: "b", weight: 4 },
            WeightedEdge { from: "b", to: "c", weight: 1 },
            WeightedEdge { from: "c", to: "a", weight: 9 },
        ];
        let around = impact(&longer, "a");
        assert_eq!(around.weights, vec![("b".into(), 4), ("c".into(), 5)]);
        assert_eq!(
            around.beats,
            vec![
                ImpactBeat { step: 1, node_id: "b".into(), weight: 4 },
                ImpactBeat { step: 2, node_id: "c".into(), weight: 5 },
            ]
        );

        let isolated = impact(&chain, "c");
        assert!(isolated.weights.is_empty());
        assert!(isolated.beats.is_empty());
        let no_edges = impact(&[], "origin");
        assert!(no_edges.weights.is_empty());
        assert!(no_edges.beats.is_empty());
    }

    #[test]
    fn submit_steps_stop_when_schema_is_rejected() {
        let rejected = submit_steps(false);
        assert_eq!(rejected.error, Some("结构校验失败"));
        assert!(rejected.executed.is_empty());
        assert!(rejected.executed.iter().all(|step| step.name != "缺口分析" && step.name != "变化总结" && step.name != "联动报告"));

        let ran = submit_steps(true);
        assert_eq!(ran.error, None);
        assert_eq!(
            ran.executed,
            vec![
                ExecutedStep { index: 1, name: "影响范围" },
                ExecutedStep { index: 2, name: "结构校验" },
                ExecutedStep { index: 3, name: "缺口分析" },
                ExecutedStep { index: 4, name: "变化总结" },
                ExecutedStep { index: 5, name: "联动报告" },
            ]
        );
    }

    #[test]
    fn open_gaps_creates_done_close_gap_actions() {
        let mut catalog = Catalog::new();
        assert!(catalog.open_gaps("", "ada", "normal", "2026-12-31").unwrap().is_empty());
        assert!(catalog.open_gaps("hello", "ada", "normal", "2026-12-31").unwrap().is_empty());
        let opened = catalog.open_gaps("/btw 缺结算\nhello", "ada", "high", "2026-12-31").unwrap();
        assert_eq!(opened, vec![ActionRecord {
            id: "act-1".into(),
            name: "close-gap",
            status: "done",
            blocked_reason: None,
            assigned_to: Some("ada".into()),
            priority: Some("high".into()),
            due_date: Some("2026-12-31".into()),
        }]);
        assert_eq!(catalog.actions, opened);
        let created = catalog.invoke_create("结算", false).unwrap();
        assert_eq!(created.id, "act-2");
        assert_eq!(created.assigned_to, None);
        assert_eq!(created.priority, None);
        assert_eq!(created.due_date, None);
        assert!(catalog.open_gaps("/btw   ", "ada", "normal", "2026-12-31").unwrap().is_empty());
        assert_eq!(catalog.invoke_link("a", "b", false).unwrap().id, "act-3");
    }

    #[test]
    fn close_gap_rejects_an_empty_assignee_without_storing_an_action() {
        let mut catalog = Catalog::new();
        assert_eq!(catalog.open_gaps("/btw 缺结算", "", "high", "2026-12-31").unwrap_err(), "参数不合法");
        assert_eq!(catalog.open_gaps("/btw 缺结算", "   ", "high", "2026-12-31").unwrap_err(), "参数不合法");
        assert!(catalog.actions.is_empty());
        assert_eq!(catalog.invoke_create("结算", false).unwrap().id, "act-1");

        let opened = catalog.open_gaps("/btw 缺结算\n/btw 补发票", "ada", "normal", "2026-06-01").unwrap();
        assert_eq!(opened.len(), 2);
        assert_eq!(opened[0].name, "close-gap");
        assert_eq!(opened[0].assigned_to.as_deref(), Some("ada"));
        assert_eq!(opened[0].priority.as_deref(), Some("normal"));
        assert_eq!(opened[0].due_date.as_deref(), Some("2026-06-01"));
        assert_eq!(opened[1].id, "act-3");
        assert_eq!(opened[1].assigned_to.as_deref(), Some("ada"));
        assert_eq!(catalog.actions[1..], opened);
    }

    fn typed(id: &str, kind: &str, needs: &[&str]) -> TypedStep {
        TypedStep { id: id.into(), kind: kind.into(), needs: needs.iter().map(|need| (*need).to_string()).collect() }
    }

    #[test]
    fn compile_typed_orders_llm_before_code_that_needs_it() {
        let steps = [typed("llm", "llm", &[]), typed("code", "code", &["llm"])];
        assert_eq!(compile_typed(&steps, &["llm"]).unwrap(), vec!["llm".to_string(), "code".to_string()]);
    }

    #[test]
    fn compile_typed_rejects_an_unknown_kind() {
        assert_eq!(compile_typed(&[typed("run", "shell", &[])], &[]).unwrap_err(), "未知步骤类型");
    }

    #[test]
    fn compile_typed_rejects_a_root_outside_the_allowed_set() {
        assert_eq!(compile_typed(&[typed("code", "code", &[])], &["llm"]).unwrap_err(), "起点不在允许集合");
    }

    #[test]
    fn compile_typed_rejects_a_cycle() {
        let steps = [typed("a", "llm", &["b"]), typed("b", "retrieve", &["a"])];
        assert_eq!(compile_typed(&steps, &[]).unwrap_err(), "工作流存在环");
    }

    #[test]
    fn compile_typed_allows_any_root_when_the_allow_list_is_empty() {
        let steps = [typed("code", "code", &[])];
        assert_eq!(compile_typed(&steps, &[]).unwrap(), vec!["code".to_string()]);
    }

    #[test]
    fn run_typed_degrades_llm_refuses_code_and_retrieves_a_doc() {
        let steps = [
            typed("llm", "llm", &[]),
            typed("支付", "retrieve", &["llm"]),
            typed("code", "code", &["支付"]),
        ];
        let ran = run_typed(&steps, &["llm"], &[("pay", "支付网关")]).unwrap();
        assert_eq!(ran[0].status, "degraded");
        assert_eq!(ran[0].detail, "未加载语言模型");
        assert_eq!(ran[1].status, "done");
        assert_eq!(ran[1].detail, "pay");
        assert_eq!(ran[2].status, "refused");
        assert_eq!(ran[2].detail, "拒绝执行任意代码");
    }
}
