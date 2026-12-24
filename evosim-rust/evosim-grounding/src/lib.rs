//! Adapted from Knovum citations (MIT, Copyright (c) 2026 Zan, commit d9e0bf1): live refs and association only.

use std::collections::BTreeSet;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LiveRef {
    pub object_id: String,
    pub path: String,
    pub integrity_hash: String,
}

/// Object ids whose path is missing or whose integrity hash differs from the file.
/// A path that exists with the same hash is live and is not returned.
pub fn validate_live_refs(refs: &[LiveRef], files: &[(&str, &str)]) -> Vec<String> {
    refs.iter()
        .filter(|reference| !is_live(reference, files))
        .map(|reference| reference.object_id.clone())
        .collect()
}

fn is_live(reference: &LiveRef, files: &[(&str, &str)]) -> bool {
    files
        .iter()
        .any(|(path, hash)| *path == reference.path && *hash == reference.integrity_hash)
}

/// Move a live ref to `new_path` when `new_hash` is the same integrity hash.
/// A different hash is a content change, not a rename.
pub fn rebind(
    reference: &LiveRef,
    new_path: &str,
    new_hash: &str,
) -> Result<LiveRef, &'static str> {
    if new_hash != reference.integrity_hash {
        return Err("哈希不一致");
    }
    Ok(LiveRef {
        object_id: reference.object_id.clone(),
        path: new_path.to_string(),
        integrity_hash: reference.integrity_hash.clone(),
    })
}

/// Citation bound to a text or code byte span. Offsets are `[start, end)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChunkSpan {
    pub object_id: String,
    pub path: String,
    pub integrity_hash: String,
    pub kind: String,
    pub start: u64,
    pub end: u64,
}

/// Move a citation span to `new_path` when `new_hash` matches.
/// The byte range and kind are kept. A different hash is not a rename.
pub fn rebind_chunk(
    span: &ChunkSpan,
    new_path: &str,
    new_hash: &str,
) -> Result<ChunkSpan, &'static str> {
    if span.kind != "text" && span.kind != "code" {
        return Err("块类型未知");
    }
    if span.end < span.start {
        return Err("结束小于开始");
    }
    if span.start == span.end {
        return Err("空跨度");
    }
    if new_hash != span.integrity_hash {
        return Err("哈希不一致");
    }
    Ok(ChunkSpan {
        object_id: span.object_id.clone(),
        path: new_path.to_string(),
        integrity_hash: span.integrity_hash.clone(),
        kind: span.kind.clone(),
        start: span.start,
        end: span.end,
    })
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RagLink {
    pub object_id: String,
    pub term: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RagTrace {
    pub empty: bool,
    pub message: String,
    pub links: Vec<RagLink>,
}

/// Associate query terms with objects. Synonyms include the object title.
/// `支付` and `结算` match each other even when the object lists only one of them.
pub fn associate(terms: &[&str], objects: &[(&str, &[&str])]) -> RagTrace {
    let mut pairs: BTreeSet<(String, String)> = BTreeSet::new();
    for (object_id, synonyms) in objects {
        for term in terms {
            if synonyms
                .iter()
                .copied()
                .any(|synonym| term_matches(term, synonym))
            {
                pairs.insert(((*object_id).to_string(), (*term).to_string()));
            }
        }
    }
    if pairs.is_empty() {
        return RagTrace {
            empty: true,
            message: "无关联".to_string(),
            links: Vec::new(),
        };
    }
    RagTrace {
        empty: false,
        message: String::new(),
        links: pairs
            .into_iter()
            .map(|(object_id, term)| RagLink { object_id, term })
            .collect(),
    }
}

fn term_matches(term: &str, synonym: &str) -> bool {
    if contains_either_way(term, synonym) {
        return true;
    }
    let term_fold = fold(term);
    let synonym_fold = fold(synonym);
    (term_fold == "结算" && synonym_fold.contains("支付"))
        || (term_fold == "支付" && synonym_fold.contains("结算"))
}

fn contains_either_way(left: &str, right: &str) -> bool {
    let left_fold = fold(left);
    let right_fold = fold(right);
    if left_fold.is_empty() || right_fold.is_empty() {
        return false;
    }
    right_fold.contains(&left_fold) || left_fold.contains(&right_fold)
}

fn fold(value: &str) -> String {
    value.to_lowercase()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CitedSource {
    pub text: String,
    pub domain: String,
    pub citation: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Conclusion {
    pub text: String,
    pub citation: String,
    pub score: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReasonError {
    Unavailable,
    NoEvidence,
}

impl ReasonError {
    pub fn text(self) -> &'static str {
        match self {
            Self::Unavailable => "推理不可用",
            Self::NoEvidence => "缺少证据",
        }
    }
}

/// Cited conclusions in one domain. A timeout, auth, or rate failure charges nothing.
/// The function does not write a sentence that was not in a source.
pub fn reason(
    question: &str,
    domain: &str,
    sources: &[CitedSource],
    fail: Option<&str>,
) -> Result<(String, Vec<Conclusion>), ReasonError> {
    if matches!(fail, Some("timeout" | "auth" | "rate")) {
        return Err(ReasonError::Unavailable);
    }
    let conclusions = sources
        .iter()
        .filter(|source| source.domain == domain && !source.citation.trim().is_empty())
        .map(|source| Conclusion {
            text: source.text.clone(),
            citation: source.citation.clone(),
            score: 80,
        })
        .collect::<Vec<_>>();
    if conclusions.is_empty() {
        return Err(ReasonError::NoEvidence);
    }
    Ok((format!("reason:{}{domain}", question.chars().count()), conclusions))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reference(object_id: &str, path: &str, integrity_hash: &str) -> LiveRef {
        LiveRef {
            object_id: object_id.to_string(),
            path: path.to_string(),
            integrity_hash: integrity_hash.to_string(),
        }
    }

    #[test]
    fn missing_path_is_reported() {
        let refs = vec![
            reference("live", "docs/keep.md", "hash-live"),
            reference("missing", "docs/gone.md", "hash-missing"),
        ];
        let files = [("docs/keep.md", "hash-live")];
        assert_eq!(
            validate_live_refs(&refs, &files),
            vec!["missing".to_string()]
        );
    }

    #[test]
    fn hash_mismatch_is_reported() {
        let refs = vec![
            reference("stale", "docs/note.md", "hash-old"),
            reference("fresh", "docs/other.md", "hash-ok"),
        ];
        let files = [("docs/note.md", "hash-new"), ("docs/other.md", "hash-ok")];
        assert_eq!(validate_live_refs(&refs, &files), vec!["stale".to_string()]);
    }

    #[test]
    fn same_hash_rebind_changes_path_only() {
        let original = reference("obj-1", "old/combat.md", "hash-same");
        let rebound = rebind(&original, "new/combat.md", "hash-same").unwrap();
        assert_eq!(rebound.object_id, original.object_id);
        assert_eq!(rebound.integrity_hash, original.integrity_hash);
        assert_eq!(rebound.path, "new/combat.md");
        assert_ne!(rebound.path, original.path);
        assert_eq!(original.path, "old/combat.md");
    }

    #[test]
    fn hash_change_rebind_errors() {
        let original = reference("obj-1", "old/combat.md", "hash-same");
        let error = rebind(&original, "new/combat.md", "hash-other").unwrap_err();
        assert_eq!(error, "哈希不一致");
    }

    fn span(kind: &str, start: u64, end: u64) -> ChunkSpan {
        ChunkSpan {
            object_id: "obj-1".to_string(),
            path: "old/combat.md".to_string(),
            integrity_hash: "hash-same".to_string(),
            kind: kind.to_string(),
            start,
            end,
        }
    }

    #[test]
    fn same_hash_chunk_rebind_keeps_text_or_code_span() {
        let text = span("text", 10, 24);
        let rebound = rebind_chunk(&text, "new/combat.md", "hash-same").unwrap();
        assert_eq!(rebound.path, "new/combat.md");
        assert_eq!(rebound.object_id, text.object_id);
        assert_eq!(rebound.integrity_hash, text.integrity_hash);
        assert_eq!(rebound.kind, "text");
        assert_eq!(rebound.start, text.start);
        assert_eq!(rebound.end, text.end);
        assert_ne!(rebound.path, text.path);

        let code = ChunkSpan {
            path: "old/ctrl.rs".to_string(),
            kind: "code".to_string(),
            start: 4,
            end: 18,
            ..text
        };
        let rebound = rebind_chunk(&code, "src/ctrl.rs", "hash-same").unwrap();
        assert_eq!(rebound.path, "src/ctrl.rs");
        assert_eq!(rebound.kind, "code");
        assert_eq!(rebound.start, 4);
        assert_eq!(rebound.end, 18);
        assert_eq!(rebound.object_id, code.object_id);
        assert_eq!(rebound.integrity_hash, code.integrity_hash);
    }

    #[test]
    fn chunk_rebind_rejects_empty_inverted_unknown_kind_and_hash_mismatch() {
        assert_eq!(rebind_chunk(&span("text", 8, 8), "new/combat.md", "hash-same").unwrap_err(), "空跨度");
        assert_eq!(rebind_chunk(&span("code", 0, 0), "src/ctrl.rs", "hash-same").unwrap_err(), "空跨度");
        assert_eq!(rebind_chunk(&span("text", 12, 4), "new/combat.md", "hash-same").unwrap_err(), "结束小于开始");
        assert_eq!(rebind_chunk(&span("image", 1, 2), "new/combat.md", "hash-same").unwrap_err(), "块类型未知");
        assert_eq!(rebind_chunk(&span("Text", 1, 2), "new/combat.md", "hash-same").unwrap_err(), "块类型未知");
        assert_eq!(rebind_chunk(&span("code", 1, 2), "src/ctrl.rs", "hash-other").unwrap_err(), "哈希不一致");
    }

    #[test]
    fn settlement_query_links_object_that_only_says_payment() {
        let trace = associate(&["结算"], &[("pay-gateway", &["支付"])]);
        assert!(!trace.empty);
        assert_eq!(trace.message, "");
        assert_eq!(
            trace.links,
            vec![RagLink {
                object_id: "pay-gateway".to_string(),
                term: "结算".to_string(),
            }]
        );
    }

    #[test]
    fn unrelated_route_term_returns_no_association() {
        let trace = associate(&["航线"], &[("pay-gateway", &["支付", "结算模块"])]);
        assert!(trace.empty);
        assert_eq!(trace.message, "无关联");
        assert!(trace.links.is_empty());
    }

    #[test]
    fn links_are_case_insensitive_sorted_and_unique() {
        let trace = associate(
            &["Pay", "pay", "结算"],
            &[
                ("zeta", &["Payment Gateway"]),
                ("alpha", &["支付网关"]),
                ("alpha", &["支付网关"]),
            ],
        );
        assert!(!trace.empty);
        assert_eq!(trace.message, "");
        assert_eq!(
            trace.links,
            vec![
                RagLink {
                    object_id: "alpha".to_string(),
                    term: "结算".to_string(),
                },
                RagLink {
                    object_id: "zeta".to_string(),
                    term: "Pay".to_string(),
                },
                RagLink {
                    object_id: "zeta".to_string(),
                    term: "pay".to_string(),
                },
            ]
        );
    }

    #[test]
    fn reason_keeps_cited_text_and_refuses_a_failure_or_a_blank_citation() {
        let sources = vec![
            CitedSource { text: "支付网关".into(), domain: "order".into(), citation: "gdd/pay.md".into() },
            CitedSource { text: "没有出处".into(), domain: "order".into(), citation: "  ".into() },
            CitedSource { text: "别的域".into(), domain: "game".into(), citation: "gdd/game.md".into() },
        ];
        let (id, conclusions) = reason("怎么结算", "order", &sources, None).unwrap();
        assert_eq!(id, "reason:4order");
        assert_eq!(conclusions.len(), 1);
        assert_eq!(conclusions[0].text, "支付网关");
        assert_eq!(conclusions[0].score, 80);
        assert_eq!(reason("怎么结算", "order", &sources, Some("timeout")).unwrap_err(), ReasonError::Unavailable);
        assert_eq!(reason("怎么结算", "missing", &sources, None).unwrap_err().text(), "缺少证据");
    }
}
