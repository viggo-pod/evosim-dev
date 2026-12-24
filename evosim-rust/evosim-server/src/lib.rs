//! Thin HTTP shell. It listens only after the MCP bind policy allows the address.

use std::sync::Arc;

use axum::extract::{Json, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Router, response::IntoResponse};
use evosim_actions::{compile, Step};
use evosim_auth::OpAuth;
use evosim_mcp_gateway::{bind_address, GateError};
use evosim_search::{rrf_order, search, Access, Doc, SearchQuery, SearchStatus};
use evosim_storage_sqlite::{SnapshotError, Store};
use serde_json::{json, Value};

pub fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/search", post(search_docs))
        .route("/bind", post(check_bind))
}

#[derive(Clone)]
struct AppState {
    store: Arc<tokio::sync::Mutex<Store>>,
}

pub fn store_router(store: Store) -> Router {
    let state = AppState { store: Arc::new(tokio::sync::Mutex::new(store)) };
    Router::new()
        .route("/health", get(health))
        .route("/search", post(search_docs))
        .route("/bind", post(check_bind))
        .route("/db/search", post(db_search))
        .route("/db/search/hybrid", post(db_hybrid))
        .route("/db/file", post(db_file))
        .route("/db/commit", post(db_commit))
        .route("/db/run", post(db_run))
        .route("/db/run/interrupt", post(db_interrupt))
        .route("/db/run/resume", post(db_resume))
        .route("/db/subject", post(db_subject))
        .route("/db/judge", post(db_judge))
        .route("/db/judge/pair", post(db_pair))
        .route("/db/vector", post(db_vector))
        .route("/db/vector/search", post(db_vector_search))
        .with_state(state)
}

pub fn listen_allowed(bind: &str, tls: bool) -> Result<(), GateError> {
    bind_address(bind, tls)
}

pub async fn listen(bind: &str) -> Result<(), String> {
    listen_allowed(bind, false).map_err(|error| error.reason().to_string())?;
    let listener = tokio::net::TcpListener::bind(bind).await.map_err(|error| error.to_string())?;
    axum::serve(listener, router()).await.map_err(|error| error.to_string())
}

async fn health() -> Json<Value> {
    Json(json!({"ok": true}))
}

async fn check_bind(Json(body): Json<Value>) -> impl IntoResponse {
    let host = body.get("bind").and_then(Value::as_str).unwrap_or("");
    let tls = body.get("tls").and_then(Value::as_bool).unwrap_or(false);
    match bind_address(host, tls) {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error.reason()}))).into_response(),
    }
}

async fn search_docs(Json(body): Json<Value>) -> Json<Value> {
    let text = body.get("text").and_then(Value::as_str).unwrap_or("");
    let docs = body
        .get("docs")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(doc_from).collect::<Vec<_>>())
        .unwrap_or_default();
    let result = search(&docs, &SearchQuery::new(text));
    let status = match result.status {
        SearchStatus::Ok => "ok",
        SearchStatus::Degraded => "degraded",
    };
    let hits = result
        .hits
        .iter()
        .map(|hit| json!({"id": hit.id, "locator": hit.citation.locator}))
        .collect::<Vec<_>>();
    Json(json!({"status": status, "total": result.total, "hits": hits}))
}

async fn db_search(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let text = body.get("text").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.search_text(text).await {
        Ok(hits) => {
            let hits = hits.into_iter().map(|hit| json!({"id": hit.id, "title": hit.title})).collect::<Vec<_>>();
            (StatusCode::OK, Json(json!({"ok": true, "hits": hits}))).into_response()
        }
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_hybrid(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let text = body.get("text").and_then(Value::as_str).unwrap_or("").trim();
    let k = body.get("k").and_then(Value::as_u64).unwrap_or(5) as usize;
    if k == 0 {
        return (StatusCode::OK, Json(json!({"ok": true, "hits": []}))).into_response();
    }
    let mut store = state.store.lock().await;
    let mut rankings = Vec::new();
    if !text.is_empty() {
        match store.search_text(text).await {
            Ok(hits) => rankings.push(hits.into_iter().map(|hit| hit.id).collect()),
            Err(error) => {
                return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response();
            }
        }
    }
    if let Some(values) = body.get("values").and_then(numbers) {
        if !values.is_empty() {
            match store.search_vectors(&values, k.max(10)).await {
                Ok(hits) => rankings.push(hits.into_iter().map(|(id, _)| id).collect()),
                Err(error) => {
                    return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response();
                }
            }
        }
    }
    let hits = rrf_order(&rankings)
        .into_iter()
        .take(k)
        .map(|(id, score)| json!({"id": id, "score": score}))
        .collect::<Vec<_>>();
    (StatusCode::OK, Json(json!({"ok": true, "hits": hits}))).into_response()
}

async fn db_file(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let path = body.get("path").and_then(Value::as_str).unwrap_or("");
    let text = body.get("text").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.bind_file(id, path, text.as_bytes()).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_commit(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let grant = body.get("grant").and_then(Value::as_str).unwrap_or("");
    let op = body.get("op").and_then(Value::as_str).unwrap_or("");
    let revision = body.get("revision").and_then(Value::as_i64).unwrap_or(0);
    let confirmed = body.get("confirmed").and_then(Value::as_bool).unwrap_or(false);
    let Some(op) = parse_op(op) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "未知操作档"}))).into_response();
    };
    let mut store = state.store.lock().await;
    match store.commit_authorized(id, revision, grant, op, confirmed, 0).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_run(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let key = body.get("key").and_then(Value::as_str).unwrap_or("");
    let digest = body.get("digest").and_then(Value::as_str).unwrap_or("");
    let Some(steps) = body.get("steps").and_then(Value::as_array).map(parse_steps) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "工作流没有步骤"}))).into_response();
    };
    if key.is_empty() || digest.is_empty() || steps.is_empty() {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "工作流没有步骤"}))).into_response();
    }
    let order = match compile(&steps) {
        Ok(order) => order,
        Err(reason) => return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    };
    let mut store = state.store.lock().await;
    match store.save_compiled_run(&format!("run:{key}"), key, digest, &order).await {
        Ok(reused) => (StatusCode::OK, Json(json!({"ok": true, "reused": reused, "order": order}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_interrupt(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let key = body.get("key").and_then(Value::as_str).unwrap_or("");
    let after = body.get("after").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.interrupt_run(key, after).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_resume(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let key = body.get("key").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.resume_run(key).await {
        Ok(ran) => (StatusCode::OK, Json(json!({"ok": true, "ran": ran}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_subject(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let summary = body.get("summary").and_then(Value::as_str).unwrap_or("");
    let source = body.get("source").and_then(Value::as_str);
    let targets = body
        .get("targets")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(Value::as_str).collect::<Vec<_>>())
        .unwrap_or_default();
    let mut store = state.store.lock().await;
    match store.set_subject(id, summary, source, &targets).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_judge(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.judge_saved(id).await {
        Ok(judgment) => (
            StatusCode::OK,
            Json(json!({"ok": true, "verdict": judgment.verdict, "aggregate": judgment.aggregate})),
        )
            .into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_pair(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let left = body.get("left").and_then(Value::as_str).unwrap_or("");
    let right = body.get("right").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.judge_pair(left, right).await {
        Ok(judgment) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "verdict": judgment.verdict,
                "winner": judgment.winner_id,
            })),
        )
            .into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

fn numbers(value: &Value) -> Option<Vec<f32>> {
    value.as_array().map(|items| items.iter().filter_map(Value::as_f64).map(|item| item as f32).collect())
}

async fn db_vector(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let Some(values) = body.get("values").and_then(numbers) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "向量不能是空的"}))).into_response();
    };
    let mut store = state.store.lock().await;
    match store.upsert_vector(id, &values).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_vector_search(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let Some(values) = body.get("values").and_then(numbers) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "向量不能是空的"}))).into_response();
    };
    let k = body.get("k").and_then(Value::as_u64).unwrap_or(5) as usize;
    let mut store = state.store.lock().await;
    match store.search_vectors(&values, k).await {
        Ok(hits) => {
            let hits = hits.into_iter().map(|(id, score)| json!({"id": id, "score": score})).collect::<Vec<_>>();
            (StatusCode::OK, Json(json!({"ok": true, "hits": hits}))).into_response()
        }
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

fn parse_steps(values: &Vec<Value>) -> Vec<Step> {
    values
        .iter()
        .filter_map(|value| {
            let id = value.get("id").and_then(Value::as_str)?;
            let needs = value
                .get("needs")
                .and_then(Value::as_array)
                .map(|items| items.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_default();
            Some(Step { id: id.to_string(), needs })
        })
        .collect()
}

fn parse_op(value: &str) -> Option<OpAuth> {
    match value {
        "confirm_each" => Some(OpAuth::ConfirmEach),
        "plan_only" => Some(OpAuth::PlanOnly),
        "auto_edit" => Some(OpAuth::AutoEdit),
        "smart_approve" => Some(OpAuth::SmartApprove),
        "full" => Some(OpAuth::Full),
        _ => None,
    }
}

fn error_text(error: SnapshotError) -> String {
    match error {
        SnapshotError::Database(message) => message,
        SnapshotError::Active(name) => format!("静默期未到：{name}"),
        SnapshotError::Misaligned { id } => format!("索引错位 {id}"),
        SnapshotError::Integrity => "完整性失败".to_string(),
    }
}

fn doc_from(value: &Value) -> Option<Doc> {
    Some(Doc {
        id: value.get("id").and_then(Value::as_str)?.to_string(),
        title: value.get("title").and_then(Value::as_str)?.to_string(),
        text: value.get("text").and_then(Value::as_str).unwrap_or("").to_string(),
        type_name: "Document".into(),
        tags: Vec::new(),
        status: "done".into(),
        domain: value.get("domain").and_then(Value::as_str).unwrap_or("").to_string(),
        access: Access::Internal,
        path: value.get("path").and_then(Value::as_str).unwrap_or("").to_string(),
        revision: 1,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn wildcard_bind_is_refused_before_a_socket_exists() {
        assert!(listen_allowed("0.0.0.0:7331", true).is_err());
        assert!(listen_allowed("127.0.0.1:7331", false).is_ok());
    }

    async fn exchange(addr: std::net::SocketAddr, request: &str) -> String {
        let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut buffer = Vec::new();
        stream.read_to_end(&mut buffer).await.unwrap();
        String::from_utf8(buffer).unwrap()
    }

    #[tokio::test]
    async fn health_search_and_bind_routes() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router()).await;
        });

        let health = exchange(addr, "GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n").await;
        assert!(health.contains("200"));
        assert!(health.contains("\"ok\":true"));

        let body = r#"{"text":"支付","docs":[{"id":"pay","title":"结算规范","path":"gdd/pay.md"}]}"#;
        let search = exchange(
            addr,
            &format!(
                "POST /search HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ),
        )
        .await;
        assert!(search.contains("200"));
        assert!(search.contains("\"status\":\"degraded\""));
        assert!(search.contains("\"id\":\"pay\""));
        assert!(search.contains("gdd/pay.md"));

        let denied_body = r#"{"bind":"0.0.0.0","tls":true}"#;
        let denied = exchange(
            addr,
            &format!(
                "POST /bind HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{denied_body}",
                denied_body.len()
            ),
        )
        .await;
        assert!(denied.contains("400"));
        assert!(denied.contains("拒绝绑定"));
    }

    #[tokio::test]
    async fn the_database_routes_search_bind_and_commit() {
        let path = std::env::temp_dir().join(format!("evosim-http-{}.sqlite", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let mut store = evosim_storage_sqlite::Store::open_file(&path).await.unwrap();
        store
            .replace_docs(&[("pay", "支付", "支付网关"), ("order", "订单", "订单服务")])
            .await
            .unwrap();
        store.save_grant("guest", "guest", 1, 9).await.unwrap();
        store.save_grant("dev", "developer", 1, 9).await.unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, store_router(store)).await;
        });

        let found = exchange(
            addr,
            &post_json("/db/search", r#"{"text":"支付网"}"#),
        )
        .await;
        assert!(found.contains("200"), "{found}");
        assert!(found.contains("\"id\":\"pay\""));
        assert!(!found.contains("\"id\":\"order\""));

        let blocked = exchange(addr, &post_json("/db/file", r#"{"id":"pay","path":"AGENTS.md","text":"x"}"#)).await;
        assert!(blocked.contains("400"), "{blocked}");
        assert!(blocked.contains("受保护"));

        let saved = exchange(addr, &post_json("/db/file", r#"{"id":"pay","path":"gdd/pay.md","text":"pay"}"#)).await;
        assert!(saved.contains("200"), "{saved}");

        let guest = exchange(
            addr,
            &post_json(
                "/db/commit",
                r#"{"id":"pay","revision":2,"grant":"guest","op":"full","confirmed":true}"#,
            ),
        )
        .await;
        assert!(guest.contains("当前角色不能写"), "{guest}");

        let committed = exchange(
            addr,
            &post_json(
                "/db/commit",
                r#"{"id":"pay","revision":4,"grant":"dev","op":"confirm_each","confirmed":true}"#,
            ),
        )
        .await;
        assert!(committed.contains("200"), "{committed}");
        let subject = exchange(
            addr,
            &post_json(
                "/db/subject",
                r#"{"id":"pay","summary":"支付网关负责把订单结算到商户账户，并保留对账记录。","source":"gdd/pay.md","targets":["order"]}"#,
            ),
        )
        .await;
        assert!(subject.contains("200"), "{subject}");
        let judged = exchange(addr, &post_json("/db/judge", r#"{"id":"pay"}"#)).await;
        assert!(judged.contains("\"verdict\":\"warning\""), "{judged}");
        let paired = exchange(addr, &post_json("/db/judge/pair", r#"{"left":"pay","right":"order"}"#)).await;
        assert!(paired.contains("\"winner\":\"pay\""), "{paired}");
        let saved = exchange(addr, &post_json("/db/vector", r#"{"id":"pay","values":[1,0]}"#)).await;
        assert!(saved.contains("200"), "{saved}");
        let _ = exchange(addr, &post_json("/db/vector", r#"{"id":"order","values":[0,1]}"#)).await;
        let nearest = exchange(addr, &post_json("/db/vector/search", r#"{"values":[1,0],"k":1}"#)).await;
        assert!(nearest.contains("\"id\":\"pay\""), "{nearest}");
        assert!(!nearest.contains("\"id\":\"order\""));
        let hybrid = exchange(
            addr,
            &post_json("/db/search/hybrid", r#"{"text":"支付网","values":[0,1],"k":1}"#),
        )
        .await;
        assert!(hybrid.contains("\"id\":\"pay\""), "{hybrid}");
        assert!(!hybrid.contains("\"id\":\"order\""));
        let _ = std::fs::remove_file(&path);
    }

    #[tokio::test]
    async fn a_run_is_compiled_once_and_then_replayed() {
        let path = std::env::temp_dir().join(format!("evosim-run-{}.sqlite", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let store = evosim_storage_sqlite::Store::open_file(&path).await.unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, store_router(store)).await;
        });
        let body = r#"{"key":"pay","digest":"abc","steps":[{"id":"c","needs":["a"]},{"id":"b","needs":[]},{"id":"a","needs":[]}]}"#;
        let first = exchange(addr, &post_json("/db/run", body)).await;
        assert!(first.contains("200"), "{first}");
        assert!(first.contains("\"reused\":false"));
        assert!(first.contains("\"order\":[\"a\",\"b\",\"c\"]"));
        let second = exchange(addr, &post_json("/db/run", body)).await;
        assert!(second.contains("\"reused\":true"), "{second}");
        let changed = exchange(
            addr,
            &post_json("/db/run", r#"{"key":"pay","digest":"zzz","steps":[{"id":"a","needs":[]}]}"#),
        )
        .await;
        assert!(changed.contains("摘要不一致"), "{changed}");
        let cycle = exchange(
            addr,
            &post_json(
                "/db/run",
                r#"{"key":"loop","digest":"abc","steps":[{"id":"a","needs":["b"]},{"id":"b","needs":["a"]}]}"#,
            ),
        )
        .await;
        assert!(cycle.contains("工作流存在环"), "{cycle}");
        let paused = exchange(addr, &post_json("/db/run/interrupt", r#"{"key":"pay","after":"a"}"#)).await;
        assert!(paused.contains("200"), "{paused}");
        let resumed = exchange(addr, &post_json("/db/run/resume", r#"{"key":"pay"}"#)).await;
        assert!(resumed.contains("\"ran\":[\"b\",\"c\"]"), "{resumed}");
        let _ = std::fs::remove_file(&path);
    }

    fn post_json(path: &str, body: &str) -> String {
        format!(
            "POST {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }
}
