//! Durable workflow runs and a read-only action catalog.

mod strategy;
pub use strategy::{
    AgentStrategy, ConfirmEach, FreeLayout, LayoutStrategy, LexicalOrder, LlmStep, SearchStrategy,
    WorkflowStepStrategy,
};

use std::collections::{HashMap, HashSet};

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
    key: String,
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
        if let Some(run_id) = self.by_key.get(key) {
            let existing = &self.by_id[run_id];
            return if existing.digest == digest {
                Ok(Submitted { run_id: run_id.clone(), reused: true })
            } else {
                Err("摘要不一致")
            };
        }
        let order = compile(steps)?;
        let mut status = HashMap::new();
        for id in &order {
            status.insert(id.clone(), Status::Pending);
        }
        let run_id = format!("run:{key}");
        self.by_key.insert(key.to_string(), run_id.clone());
        self.by_id.insert(run_id.clone(), RunRecord { key: key.to_string(), digest: digest.to_string(), order, status });
        Ok(Submitted { run_id, reused: false })
    }

    pub fn interrupt(&mut self, run_id: &str, after_id: &str) {
        let Some(run) = self.by_id.get_mut(run_id) else { return };
        let Some(index) = run.order.iter().position(|id| id == after_id) else { return };
        for id in run.order.iter().take(index + 1) {
            run.status.insert(id.clone(), Status::Success);
        }
        if let Some(next) = run.order.get(index + 1) {
            run.status.insert(next.clone(), Status::Failed);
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
    if has_cycle(steps) {
        return Err("工作流存在环");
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

fn has_cycle(steps: &[Step]) -> bool {
    let mut color = vec![0u8; steps.len()];
    fn visit(index: usize, steps: &[Step], color: &mut [u8]) -> bool {
        if color[index] == 1 {
            return true;
        }
        if color[index] == 2 {
            return false;
        }
        color[index] = 1;
        for need in &steps[index].needs {
            if let Some(next) = steps.iter().position(|step| step.id == *need) {
                if visit(next, steps, color) {
                    return true;
                }
            }
        }
        color[index] = 2;
        false
    }
    (0..steps.len()).any(|index| visit(index, steps, &mut color))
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActionRecord {
    pub id: String,
    pub name: &'static str,
    pub status: &'static str,
    pub blocked_reason: Option<&'static str>,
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
        self.push("create-module", block)
    }

    pub fn invoke_link(&mut self, from: &str, to: &str, block: bool) -> Result<ActionRecord, &'static str> {
        if from.is_empty() || to.is_empty() {
            return Err("参数不合法");
        }
        self.push("link-nodes", block)
    }

    fn push(&mut self, name: &'static str, block: bool) -> Result<ActionRecord, &'static str> {
        self.next += 1;
        let action = ActionRecord {
            id: format!("act-{}", self.next),
            name,
            status: if block { "blocked" } else { "done" },
            blocked_reason: if block { Some("需要确认后才能改图。") } else { None },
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
}
