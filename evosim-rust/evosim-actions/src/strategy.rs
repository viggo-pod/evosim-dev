//! 2.x strategy signatures. Traits are not TypeScript types; [`StrategyContract`] is the exported record.

pub trait LayoutStrategy {
    fn id(&self) -> &str;
    fn layout(&self, node_count: usize) -> Vec<(u32, u32)>;
}

pub trait SearchStrategy {
    fn id(&self) -> &str;
    fn rank(&self, ids: &[String]) -> Vec<String>;
}

pub trait AgentStrategy {
    fn id(&self) -> &str;
    fn allow(&self, role: &str) -> bool;
}

pub trait WorkflowStepStrategy {
    fn id(&self) -> &str;
    fn kind(&self) -> &str;
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct FreeLayout;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct HierarchyLayout;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LexicalOrder;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ReverseOrder;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ConfirmEach;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct PlanOnly;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LlmStep;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct CodeStep;

impl LayoutStrategy for FreeLayout {
    fn id(&self) -> &str {
        "free"
    }

    fn layout(&self, node_count: usize) -> Vec<(u32, u32)> {
        (0..node_count).map(|index| (index as u32, 0)).collect()
    }
}

impl LayoutStrategy for HierarchyLayout {
    fn id(&self) -> &str {
        "hierarchy"
    }

    fn layout(&self, node_count: usize) -> Vec<(u32, u32)> {
        (0..node_count).map(|index| (index as u32, index as u32)).collect()
    }
}

impl SearchStrategy for LexicalOrder {
    fn id(&self) -> &str {
        "lexical"
    }

    fn rank(&self, ids: &[String]) -> Vec<String> {
        let mut ranked = ids.to_vec();
        ranked.sort();
        ranked
    }
}

impl SearchStrategy for ReverseOrder {
    fn id(&self) -> &str {
        "reverse"
    }

    fn rank(&self, ids: &[String]) -> Vec<String> {
        ids.iter().rev().cloned().collect()
    }
}

impl AgentStrategy for ConfirmEach {
    fn id(&self) -> &str {
        "confirm-each"
    }

    fn allow(&self, role: &str) -> bool {
        role != "guest" && role != "auditor"
    }
}

impl AgentStrategy for PlanOnly {
    fn id(&self) -> &str {
        "plan-only"
    }

    fn allow(&self, role: &str) -> bool {
        role == "developer"
    }
}

impl WorkflowStepStrategy for LlmStep {
    fn id(&self) -> &str {
        "llm"
    }

    fn kind(&self) -> &str {
        "llm"
    }
}

impl WorkflowStepStrategy for CodeStep {
    fn id(&self) -> &str {
        "code"
    }

    fn kind(&self) -> &str {
        "code"
    }
}

/// String ids of the four default strategies. Traits cannot derive `TS`.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS, schemars::JsonSchema)]
pub struct StrategyContract {
    pub layout: String,
    pub search: String,
    pub agent: String,
    pub step: String,
}

impl Default for StrategyContract {
    fn default() -> Self {
        Self {
            layout: "free".to_string(),
            search: "lexical".to_string(),
            agent: "confirm-each".to_string(),
            step: "llm".to_string(),
        }
    }
}

impl StrategyContract {
    /// TypeScript declaration from `ts-rs`. Does not touch `packages/web`.
    pub fn export_ts() -> String {
        <Self as ts_rs::TS>::decl(&ts_rs::Config::new())
    }
}

/// Pick the concrete strategy ids named by `contract`. Unknown ids are returned as `Err`.
pub fn resolve(contract: &StrategyContract) -> Result<(String, String, String, String), String> {
    let layout = match contract.layout.as_str() {
        "free" => FreeLayout.id(),
        "hierarchy" => HierarchyLayout.id(),
        other => return Err(other.to_string()),
    };
    let search = match contract.search.as_str() {
        "lexical" => LexicalOrder.id(),
        "reverse" => ReverseOrder.id(),
        other => return Err(other.to_string()),
    };
    let agent = match contract.agent.as_str() {
        "confirm-each" => ConfirmEach.id(),
        "plan-only" => PlanOnly.id(),
        other => return Err(other.to_string()),
    };
    let step = match contract.step.as_str() {
        "llm" => LlmStep.id(),
        "code" => CodeStep.id(),
        other => return Err(other.to_string()),
    };
    Ok((layout.to_string(), search.to_string(), agent.to_string(), step.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_ids_and_guest_is_denied() {
        assert_eq!(FreeLayout.id(), "free");
        assert_eq!(LexicalOrder.id(), "lexical");
        assert_eq!(ConfirmEach.id(), "confirm-each");
        assert_eq!(LlmStep.id(), "llm");
        assert_eq!(LlmStep.kind(), "llm");
        assert!(!ConfirmEach.allow("guest"));
        assert!(!ConfirmEach.allow("auditor"));
        assert!(ConfirmEach.allow("member"));

        let row = FreeLayout.layout(3);
        assert_eq!(row, FreeLayout.layout(3));
        assert_eq!(row, vec![(0, 0), (1, 0), (2, 0)]);

        let ids = vec!["c".to_string(), "a".to_string(), "b".to_string()];
        assert_eq!(
            LexicalOrder.rank(&ids),
            vec!["a".to_string(), "b".to_string(), "c".to_string()]
        );
        assert_eq!(ids, vec!["c".to_string(), "a".to_string(), "b".to_string()]);
    }

    #[test]
    fn strategy_contract_defaults_and_exports_ts() {
        let contract = StrategyContract::default();
        assert_eq!(contract.layout, "free");
        assert_eq!(contract.search, "lexical");
        assert_eq!(contract.agent, "confirm-each");
        assert_eq!(contract.step, "llm");
        let decl = <StrategyContract as ts_rs::TS>::decl(&ts_rs::Config::new());
        assert!(decl.contains("StrategyContract"), "{decl}");
        assert_eq!(StrategyContract::export_ts(), decl);
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("generated/StrategyContract.ts");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, decl).unwrap();
    }

    #[test]
    fn resolve_swaps_to_the_second_strategy_of_each_trait() {
        assert_eq!(
            resolve(&StrategyContract::default()).unwrap(),
            ("free".to_string(), "lexical".to_string(), "confirm-each".to_string(), "llm".to_string())
        );

        let swapped = StrategyContract {
            layout: "hierarchy".to_string(),
            search: "reverse".to_string(),
            agent: "plan-only".to_string(),
            step: "code".to_string(),
        };
        assert_eq!(
            resolve(&swapped).unwrap(),
            ("hierarchy".to_string(), "reverse".to_string(), "plan-only".to_string(), "code".to_string())
        );

        let ids = vec!["c".to_string(), "a".to_string(), "b".to_string()];
        assert_eq!(ReverseOrder.rank(&ids), vec!["b".to_string(), "a".to_string(), "c".to_string()]);
        assert!(PlanOnly.allow("developer"));
        assert!(!PlanOnly.allow("member"));
        assert_eq!(HierarchyLayout.layout(2), vec![(0, 0), (1, 1)]);

        let unknown = StrategyContract { layout: "radial".to_string(), ..StrategyContract::default() };
        let err = resolve(&unknown).expect_err("unknown layout must not fall back to free");
        assert_eq!(err, "radial");
        assert_ne!(err, "free");
    }
}
