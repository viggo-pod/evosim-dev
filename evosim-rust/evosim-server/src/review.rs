//! 无状态评审。只有明确指定 ollama 的双对象比较才调用本地模型。
use axum::{http::StatusCode, routing::post, Json, Router};
use evosim_actions::{extract_btw, suggest, SuggestionNode};
use evosim_judge::{judge_t1, judge_t3, Subject};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;

pub fn router() -> Router {
    Router::new()
        .route("/actions/suggest", post(suggestions))
        .route("/judge/evaluate", post(evaluate))
}

#[derive(Deserialize)]
struct Graph {
    nodes: Vec<Node>,
    #[serde(default)]
    edges: Vec<(String, String)>,
    #[serde(default)]
    ignored: Vec<String>,
    #[serde(default)]
    text: String,
}

#[derive(Deserialize)]
struct Node {
    id: String,
    title: String,
    score: Option<i32>,
}

type Invalid = (StatusCode, Json<Value>);

fn invalid() -> Invalid {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({"ok": false, "reason": "节点、引用或评分参数不合法"})),
    )
}

async fn suggestions(Json(input): Json<Graph>) -> Result<Json<Value>, Invalid> {
    let mut ids = HashSet::new();
    for node in &input.nodes {
        if node.id.trim().is_empty()
            || !ids.insert(&node.id)
            || node.score.is_some_and(|score| !(0..=100).contains(&score))
        {
            return Err(invalid());
        }
    }
    if input
        .edges
        .iter()
        .any(|(a, b)| !ids.contains(a) || !ids.contains(b))
    {
        return Err(invalid());
    }
    let nodes = input
        .nodes
        .into_iter()
        .map(|node| SuggestionNode {
            id: node.id,
            title: node.title,
            score: node.score,
        })
        .collect::<Vec<_>>();
    let edges = input
        .edges
        .iter()
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect::<Vec<_>>();
    let ignored = input.ignored.iter().map(String::as_str).collect::<Vec<_>>();
    let suggestions = suggest(&nodes, &edges, &ignored)
        .into_iter()
        .map(|item| {
            json!({
                "id":item.id, "nodeId":item.node_id, "kind":item.kind, "reason":item.reason
            })
        })
        .collect::<Vec<_>>();
    Ok(Json(
        json!({"ok":true, "suggestions":suggestions, "gaps":extract_btw(&input.text)}),
    ))
}

#[derive(Deserialize)]
struct Review {
    backend: Option<String>,
    subjects: Vec<Candidate>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Candidate {
    id: String,
    title: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    targets: Vec<String>,
    source: Option<String>,
}

async fn evaluate(Json(input): Json<Review>) -> Result<Json<Value>, Invalid> {
    if !(1..=2).contains(&input.subjects.len()) {
        return Err(invalid());
    }
    let mut ids = HashSet::new();
    let mut all = Vec::new();
    for item in input.subjects {
        if item.id.trim().is_empty() || item.title.trim().is_empty() || !ids.insert(item.id.clone())
        {
            return Err(invalid());
        }
        let mut targets = HashSet::new();
        if item
            .targets
            .iter()
            .any(|t| t.trim().is_empty() || t == &item.id || !targets.insert(t))
        {
            return Err(invalid());
        }
        all.push(Subject {
            id: item.id,
            title: item.title,
            summary: item.summary,
            targets: item.targets,
            source: item.source.filter(|path| !path.trim().is_empty()),
        });
    }
    if input.backend.as_deref() == Some("ollama") {
        if all.len() != 2 {
            return Err(invalid());
        }
        let subjects = all
            .iter()
            .map(|s| json!({"id":s.id,"title":s.title,"summary":s.summary,"source":s.source}))
            .collect::<Vec<_>>();
        return super::model::explain(json!(subjects), &[&all[0].id, &all[1].id], true)
            .await
            .map(Json);
    }
    if input.backend.as_deref().is_some_and(|name| name != "rules") {
        return Err(invalid());
    }
    let report = match all.as_slice() {
        [single] => judge_t1(single, &all),
        [left, right] => judge_t3(left, right, &all),
        _ => return Err(invalid()),
    };
    let dimensions = report
        .dimensions
        .iter()
        .map(|d| {
            json!({
                "id":d.id,"score":d.score,"reason":d.reason,"evidence_refs":d.evidence
            })
        })
        .collect::<Vec<_>>();
    Ok(Json(
        json!({"ok":true, "backend":"rules", "kind":report.kind, "aggregate":report.aggregate,
        "note":report.note,"winner":report.winner_id,"dimensions":dimensions,"evidence_refs":report.evidence}),
    ))
}
