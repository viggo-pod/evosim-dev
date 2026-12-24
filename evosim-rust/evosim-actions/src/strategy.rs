//! ts-rs export is not generated yet; these signatures are the 2.x contract.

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
pub struct LexicalOrder;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ConfirmEach;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LlmStep;

impl LayoutStrategy for FreeLayout {
    fn id(&self) -> &str {
        "free"
    }

    fn layout(&self, node_count: usize) -> Vec<(u32, u32)> {
        (0..node_count).map(|index| (index as u32, 0)).collect()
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

impl AgentStrategy for ConfirmEach {
    fn id(&self) -> &str {
        "confirm-each"
    }

    fn allow(&self, role: &str) -> bool {
        role != "guest" && role != "auditor"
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
}
