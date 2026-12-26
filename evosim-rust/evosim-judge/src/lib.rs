//! Rule-layer T1/T3 judgments. An external model may explain, but it cannot change the score.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Passed,
    PassedWithWarnings,
    Failed,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Dimension {
    pub id: &'static str,
    pub score: i64,
    pub reason: String,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Judgment {
    pub kind: &'static str,
    pub aggregate: f64,
    pub verdict: Verdict,
    pub dimensions: Vec<Dimension>,
    pub evidence: Vec<String>,
    pub note: String,
    pub winner_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Subject {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub targets: Vec<String>,
    pub source: Option<String>,
}

pub trait DecisionBackend {
    fn complete(&self, prompt: &str) -> Option<String>;
}

pub struct RuleBackend;

impl DecisionBackend for RuleBackend {
    fn complete(&self, _prompt: &str) -> Option<String> {
        None
    }
}

pub fn quality_gate(aggregate: f64, scores: &[i64]) -> Verdict {
    if !(75.0..=100.0).contains(&aggregate)
        || scores.is_empty()
        || scores.iter().any(|score| !(40..=100).contains(score))
    {
        return Verdict::Failed;
    }
    if scores.iter().any(|score| *score < 60) {
        return Verdict::PassedWithWarnings;
    }
    Verdict::Passed
}

pub fn check_answers(answer: &[(&str, f64)], expected: &[&str]) -> Result<(), &'static str> {
    let mut keys: Vec<&str> = answer.iter().map(|(key, _)| *key).collect();
    let mut wanted = expected.to_vec();
    keys.sort_unstable();
    wanted.sort_unstable();
    if keys != wanted || keys.is_empty() || keys.windows(2).any(|pair| pair[0] == pair[1]) {
        return Err("选项键不匹配");
    }
    for (_, value) in answer {
        if !value.is_finite() || *value < 0.0 || *value > 1.0 {
            return Err("概率必须是 0 到 1 的有限数");
        }
    }
    if (answer.iter().map(|(_, p)| p).sum::<f64>() - 1.0).abs() > 1e-6 {
        return Err("概率之和必须为 1");
    }
    Ok(())
}

pub fn judge_t1(subject: &Subject, all: &[Subject]) -> Judgment {
    let incoming = all.iter().filter(|item| item.targets.iter().any(|target| target == &subject.id)).count();
    let links = subject.targets.len() + incoming;
    let summary = subject.summary.trim();
    let summary_len = summary.chars().count();
    let completeness = if summary_len >= 24 { 88 } else if summary_len >= 12 { 76 } else if summary_len >= 4 { 52 } else { 20 };
    let linkage = if links >= 3 { 90 } else if links == 2 { 70 } else if links == 1 { 58 } else { 20 };
    let trace = if subject.source.is_some() { 86 } else { 25 };
    let dimensions = vec![
        Dimension {
            id: "completeness",
            score: completeness,
            reason: if summary.is_empty() { "没有摘要".into() } else { "摘要可核对".into() },
            evidence: vec![format!("object:{}", subject.id), "field:summary".into()],
        },
        Dimension {
            id: "linkage",
            score: linkage,
            reason: if links == 0 { "没有关系".into() } else { format!("关联 {links} 条") },
            evidence: vec![format!("object:{}", subject.id), "field:relations".into()],
        },
        Dimension {
            id: "trace",
            score: trace,
            reason: match &subject.source {
                Some(source) => format!("来源 {source}"),
                None => "没有来源文件".into(),
            },
            evidence: vec![
                format!("object:{}", subject.id),
                subject.source.as_ref().map(|source| format!("file:{source}")).unwrap_or_else(|| "field:source".into()),
            ],
        },
    ];
    let aggregate = round3(dimensions.iter().map(|item| item.score as f64).sum::<f64>() / dimensions.len() as f64);
    let verdict = quality_gate(aggregate, &dimensions.iter().map(|item| item.score).collect::<Vec<_>>());
    let evidence = dimensions.iter().flat_map(|item| item.evidence.clone()).collect();
    Judgment {
        kind: "T1",
        aggregate,
        verdict,
        dimensions,
        evidence,
        note: "规则层评分。解释只转述因子，不改分数。".into(),
        winner_id: None,
    }
}

pub fn judge_t2(subjects: &[Subject], all: &[Subject]) -> Judgment {
    if subjects.is_empty() {
        return Judgment {
            kind: "T2",
            aggregate: 0.0,
            verdict: Verdict::Failed,
            dimensions: Vec::new(),
            evidence: Vec::new(),
            note: "没有对象".into(),
            winner_id: None,
        };
    }
    let mut ranked: Vec<_> = subjects.iter().map(|subject| (subject, judge_t1(subject, all))).collect();
    ranked.sort_by(|left, right| {
        right.1.aggregate.total_cmp(&left.1.aggregate).then_with(|| left.0.id.cmp(&right.0.id))
    });
    let all_failed = ranked.iter().all(|(_, judged)| judged.verdict == Verdict::Failed);
    let evidence = ranked.iter().map(|(subject, _)| format!("object:{}", subject.id)).collect();
    let note = ranked.iter().map(|(subject, _)| subject.id.as_str()).collect::<Vec<_>>().join(" > ");
    Judgment {
        kind: "T2",
        aggregate: ranked[0].1.aggregate,
        verdict: if all_failed { Verdict::Failed } else { Verdict::Passed },
        dimensions: Vec::new(),
        evidence,
        note,
        winner_id: Some(ranked[0].0.id.clone()),
    }
}

/// Reorder T2 by cosine to `query` when every subject has a vector of the same length.
/// An empty query, or a missing vector, leaves the rule ranking unchanged.
/// This is not a language model.
pub fn judge_t2_vectors(
    subjects: &[Subject],
    all: &[Subject],
    query: &[f32],
    vectors: &[(&str, &[f32])],
) -> Judgment {
    let mut judgment = judge_t2(subjects, all);
    if query.is_empty() || subjects.is_empty() {
        return judgment;
    }
    let mut scored = Vec::with_capacity(subjects.len());
    for subject in subjects {
        let Some(vector) = vectors.iter().find(|(id, _)| *id == subject.id).map(|(_, vector)| *vector) else {
            judgment.note = format!("嵌入层未齐。{}", judgment.note);
            return judgment;
        };
        if vector.len() != query.len() {
            judgment.note = format!("嵌入层未齐。{}", judgment.note);
            return judgment;
        }
        scored.push((subject.id.clone(), cosine(query, vector)));
    }
    scored.sort_by(|left, right| right.1.total_cmp(&left.1).then_with(|| left.0.cmp(&right.0)));
    let Some((winner, _)) = scored.first() else {
        return judgment;
    };
    let order = scored.iter().map(|(id, _)| id.as_str()).collect::<Vec<_>>().join(" > ");
    judgment.winner_id = Some(winner.clone());
    judgment.note = format!("嵌入层重排。{order}");
    judgment
}

fn cosine(left: &[f32], right: &[f32]) -> f32 {
    let mut dot = 0.0f32;
    let mut left_norm = 0.0f32;
    let mut right_norm = 0.0f32;
    for (a, b) in left.iter().zip(right.iter()) {
        dot += a * b;
        left_norm += a * a;
        right_norm += b * b;
    }
    if left_norm == 0.0 || right_norm == 0.0 {
        return 0.0;
    }
    dot / (left_norm.sqrt() * right_norm.sqrt())
}

pub fn judge_t3(left: &Subject, right: &Subject, all: &[Subject]) -> Judgment {
    let left_judge = judge_t1(left, all);
    let right_judge = judge_t1(right, all);
    let tied = right_judge.aggregate == left_judge.aggregate;
    let right_wins = right_judge.aggregate > left_judge.aggregate;
    let winner_id = if right_wins { right.id.clone() } else { left.id.clone() };
    let winner_title = if right_wins { &right.title } else { &left.title };
    Judgment {
        kind: "T3",
        aggregate: left_judge.aggregate.max(right_judge.aggregate),
        verdict: if left_judge.verdict == Verdict::Failed && right_judge.verdict == Verdict::Failed {
            Verdict::Failed
        } else {
            Verdict::Passed
        },
        dimensions: Vec::new(),
        evidence: vec![format!("object:{}", left.id), format!("object:{}", right.id)],
        note: if tied {
            format!("双方同分，均为 {}", left_judge.aggregate)
        } else {
            format!("{winner_title} 更高，{} 对 {}", left_judge.aggregate, right_judge.aggregate)
        },
        winner_id: (!tied).then_some(winner_id),
    }
}

pub fn explain(judgment: &Judgment, backend: &dyn DecisionBackend) -> String {
    backend.complete(&judgment.note).unwrap_or_else(|| judgment.note.clone())
}

fn round3(value: f64) -> f64 {
    (value * 1000.0).round() / 1000.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn subject(id: &str, summary: &str, targets: &[&str], source: Option<&str>) -> Subject {
        Subject {
            id: id.into(),
            title: id.into(),
            summary: summary.into(),
            targets: targets.iter().map(|item| (*item).to_string()).collect(),
            source: source.map(str::to_string),
        }
    }

    struct Loud;

    impl DecisionBackend for Loud {
        fn complete(&self, _prompt: &str) -> Option<String> {
            Some("模型想把分数改成 100".into())
        }
    }

    #[test]
    fn gate_boundaries_and_t1_evidence() {
        assert_eq!(quality_gate(95.0, &[]), Verdict::Failed);
        assert_eq!(quality_gate(95.0, &[101]), Verdict::Failed);
        assert_eq!(quality_gate(f64::INFINITY, &[80]), Verdict::Failed);
        assert_eq!(quality_gate(75.0, &[60, 60, 60]), Verdict::Passed);
        assert_eq!(quality_gate(75.0, &[40, 90, 90]), Verdict::PassedWithWarnings);
        assert_eq!(quality_gate(75.0, &[39, 100, 100]), Verdict::Failed);
        assert_eq!(quality_gate(74.999, &[90, 90, 90]), Verdict::Failed);

        let strong = subject("pay", "支付网关负责下单后的扣款与对账说明", &["order", "ledger", "risk"], Some("gdd/pay.md"));
        let judged = judge_t1(&strong, &[strong.clone()]);
        assert_eq!(judged.verdict, Verdict::Passed);
        assert_eq!(judged.aggregate, 84.0);
        assert!(judged.evidence.iter().any(|item| item == "file:gdd/pay.md"));
        assert_eq!(explain(&judged, &Loud).contains("100"), true);
        assert_eq!(judged.aggregate, 84.0);

        let thin = subject("thin", "短", &[], None);
        assert_eq!(judge_t1(&thin, &[thin.clone()]).verdict, Verdict::Failed);
    }

    #[test]
    fn pairwise_keeps_the_higher_side_and_answers_stay_in_range() {
        let left = subject("left", "支付网关负责下单后的扣款与对账说明", &[], None);
        let right = subject("right", "支付网关负责下单后的扣款与对账说明", &["a", "b", "c"], Some("gdd/right.md"));
        let all = [left.clone(), right.clone()];
        let compared = judge_t3(&left, &right, &all);
        assert_eq!(compared.winner_id.as_deref(), Some("right"));
        assert_eq!(compared.kind, "T3");
        assert!(compared.dimensions.is_empty());

        assert_eq!(check_answers(&[("no", 0.2), ("yes", 0.8)], &["yes", "no"]), Ok(()));
        assert_eq!(check_answers(&[("yes", 1.1)], &["yes"]), Err("概率必须是 0 到 1 的有限数"));
        assert_eq!(check_answers(&[("yes", 1.0)], &["yes", "no"]), Err("选项键不匹配"));
    }

    #[test]
    fn t2_ranks_higher_aggregate_then_id_and_rejects_empty() {
        let weaker = subject("a", "短", &[], None);
        let stronger = subject("b", "支付网关负责下单后的扣款与对账说明", &["x", "y", "z"], Some("gdd/b.md"));
        let all = [weaker.clone(), stronger.clone()];
        let ranked = judge_t2(&[weaker.clone(), stronger.clone()], &all);
        assert_eq!(ranked.kind, "T2");
        assert_eq!(ranked.winner_id.as_deref(), Some("b"));
        assert_eq!(ranked.aggregate, judge_t1(&stronger, &all).aggregate);
        assert!(ranked.aggregate > judge_t1(&weaker, &all).aggregate);
        assert_eq!(ranked.verdict, Verdict::Passed);
        assert!(ranked.dimensions.is_empty());
        assert_eq!(ranked.evidence, vec!["object:b".to_string(), "object:a".to_string()]);
        assert_eq!(ranked.note, "b > a");

        let later = subject("b", "支付网关负责下单后的扣款与对账说明", &["x", "y", "z"], Some("gdd/b.md"));
        let earlier = subject("a", "支付网关负责下单后的扣款与对账说明", &["x", "y", "z"], Some("gdd/a.md"));
        let tied = [later.clone(), earlier.clone()];
        let tie = judge_t2(&[later.clone(), earlier.clone()], &tied);
        assert_eq!(judge_t1(&later, &tied).aggregate, judge_t1(&earlier, &tied).aggregate);
        assert_eq!(tie.winner_id.as_deref(), Some("a"));
        assert_eq!(tie.note, "a > b");
        assert_eq!(tie.evidence, vec!["object:a".to_string(), "object:b".to_string()]);
        assert_eq!(tie.aggregate, judge_t1(&earlier, &tied).aggregate);
        assert!(tie.dimensions.is_empty());

        let empty = judge_t2(&[], &[]);
        assert_eq!(empty.note, "没有对象");
        assert_eq!(empty.kind, "T2");
        assert_eq!(empty.aggregate, 0.0);
        assert_eq!(empty.verdict, Verdict::Failed);
        assert!(empty.dimensions.is_empty());
        assert!(empty.evidence.is_empty());
        assert_eq!(empty.winner_id, None);
    }

    #[test]
    fn vectors_reorder_t2_and_a_missing_vector_keeps_the_rule_order() {
        let left = subject("a", "短", &[], Some("gdd/a.md"));
        let right = subject("b", "短", &[], Some("gdd/b.md"));
        let all = [left.clone(), right.clone()];
        let rule = judge_t2(&[left.clone(), right.clone()], &all);
        let skipped = judge_t2_vectors(&[left.clone(), right.clone()], &all, &[], &[("a", &[1.0]), ("b", &[0.0])]);
        assert_eq!(skipped.winner_id, rule.winner_id);
        assert!(!skipped.note.contains("嵌入层"));
        let moved = judge_t2_vectors(
            &[left.clone(), right.clone()],
            &all,
            &[1.0, 0.0],
            &[("a", &[0.0, 1.0]), ("b", &[1.0, 0.0])],
        );
        assert_eq!(moved.winner_id.as_deref(), Some("b"));
        assert!(moved.note.starts_with("嵌入层重排"));
        let partial = judge_t2_vectors(&[left, right], &all, &[1.0], &[("b", &[1.0])]);
        assert!(partial.note.starts_with("嵌入层未齐"));
    }
}
