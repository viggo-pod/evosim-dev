//! Thin HTTP shell. It listens only after the MCP bind policy allows the address.

#[cfg(unix)]
mod project;
mod workflow;
mod review;
mod model;
mod spec2agent;

use std::sync::Arc;

use axum::extract::{Json, Path, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::routing::{get, post};
use axum::{Router, response::IntoResponse};
use evosim_actions::{
    commit_components, compile, compliance_clean, draft_component, export_archive, export_memory_pack, image_script,
    impact, load_industry, outline_to_tree, phase3, pre_goal, resolve, resign_download, run_typed,
    sign_download, submit_steps, transfer_memory, tree_to_outline, Archive, EditorComponent, Fact, PreGoalInput, Step,
    StrategyContract, TypedStep, WeightedEdge,
};
use evosim_auth::{Epoch, OpAuth};
use evosim_canvas_exchange::{layout_editable, pick_engine, place};
use evosim_fs_guard::{diff_snapshots, still_inside, FileSnap, SnapChange, WriteTurn};
use evosim_grounding::{associate, reason, CitedSource};
use evosim_mcp_gateway::{bearer_challenge, bind_address, GateError, CHALLENGE_HEADER};
use evosim_ontology::{to_rdf, upgrade_node_index, validate, OntologyObject, SchemaRegistry};
use evosim_search::{
    apply_file_change, apply_index_edits, embed_text, embedding_status, grep_lines, relation_path, rrf_order, search, Access, Doc,
    FileChange, IndexEdit, SearchQuery, SearchStatus, EMBED_MODEL, EMBED_STORE,
};
use evosim_storage_sqlite::{SnapshotError, Store};
use serde_json::{json, Value};

pub fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/search", post(search_docs))
        .route("/bind", post(check_bind))
        .merge(wave1_router())
        .merge(wave2_router())
        .merge(wave3_router())
        .merge(wave5_router())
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
        .route("/db/session", post(db_session))
        .route("/db/session/load", post(db_session_load))
        .route("/db/ontology/close-gap", post(db_close_gap))
        .with_state(state)
        .merge(wave1_router())
        .merge(wave2_router())
        .merge(wave3_router())
        .merge(wave5_router())
}

/// Ontology upgrade/validate/RDF and RAG association. No database.
pub fn wave1_router() -> Router {
    Router::new()
        .route("/ontology/upgrade", post(ontology_upgrade))
        .route("/ontology/validate", post(ontology_validate))
        .route("/ontology/rdf", post(ontology_rdf))
        .route("/rag", post(rag_associate))
        .route("/reasoning/run", post(reasoning_run))
}

/// Layout placement and path/grep/embed search. No database.
pub fn wave2_router() -> Router {
    Router::new()
        .route("/layout/place", post(layout_place))
        .route("/search/path", post(search_path))
        .route("/search/grep", post(search_grep))
        .route("/search/embed", post(search_embed))
        .route("/search/file-change", post(search_file_change))
        .route("/search/sync", post(search_sync))
}

#[derive(Clone)]
struct GuardState {
    turn: Arc<std::sync::Mutex<WriteTurn>>,
}

/// Path guard, write turn, epoch fence, impact, and submit steps. No database.
pub fn wave3_router() -> Router {
    let state = GuardState { turn: Arc::new(std::sync::Mutex::new(WriteTurn::new())) };
    Router::new()
        .route("/guard/inside", post(guard_inside))
        .route("/guard/turn", post(guard_turn))
        .route("/auth/fence", post(auth_fence))
        .route("/impact", post(action_impact))
        .route("/submit", post(action_submit))
        .route("/workflow/run", post(workflow_run))
        .route("/workflow/{id}/run", post(workflow_run_id))
        .route("/mcp/challenge", post(mcp_challenge))
        .with_state(state)
        .merge(review::router())
}

/// Evolution gates, role packs, and strategy swap. No database and no image model.
pub fn wave5_router() -> Router {
    Router::new()
        .route("/evolution/pre-goal", post(evolution_pre_goal))
        .route("/evolution/role", post(evolution_role))
        .merge(spec2agent::router())
        .route("/evolution/memory", post(evolution_memory))
        .route("/evolution/memory-pack", post(evolution_memory_pack))
        .route("/evolution/archive", post(evolution_archive))
        .route("/evolution/download", post(evolution_download))
        .route("/evolution/outline", post(evolution_outline))
        .route("/evolution/phase3", post(evolution_phase3))
        .route("/evolution/component", post(evolution_component))
        .route("/evolution/compliance", post(evolution_compliance))
        .route("/evolution/image-script", post(evolution_image))
        .route("/strategy/resolve", post(strategy_resolve))
}

pub fn listen_allowed(bind: &str, tls: bool) -> Result<(), GateError> {
    bind_address(bind, tls)
}

pub async fn listen(bind: &str) -> Result<(), String> {
    listen_allowed(bind, false).map_err(|error| error.reason().to_string())?;
    let listener = tokio::net::TcpListener::bind(bind).await.map_err(|error| error.to_string())?;
    // 仅显式配置的本地工作台启用持久化，避免公开其余数据库写接口。
    let app = match std::env::var_os("EVOSIM_SESSION_DB") {
        Some(path) => {
            let path = std::path::PathBuf::from(path);
            let store = if path.try_exists().map_err(|error| error.to_string())? {
                Store::open_existing(&path).await
            } else {
                Store::open_file(&path).await
            }.map_err(error_text)?;
            router().merge(session_router(store))
        }
        None => router(),
    };
    #[cfg(unix)]
    let app = app.merge(project::router().map_err(|e| e.to_string())?);
    axum::serve(listener, app).await.map_err(|error| error.to_string())
}

fn session_router(store: Store) -> Router {
    let state = AppState { store: Arc::new(tokio::sync::Mutex::new(store)) };
    let mut routes = Router::new()
        .route("/db/session", post(db_session))
        .route("/db/session/load", post(db_session_load));
    if std::env::var("EVOSIM_LOCAL_WORKFLOWS").as_deref() == Ok("1") {
        routes = routes
            .route("/workflow/{id}/start", post(workflow::start))
            .route("/workflow/{id}/resume", post(workflow::resume))
            .route("/db/run", post(db_run))
            .route("/db/run/interrupt", post(db_interrupt))
            .route("/db/run/resume", post(db_resume));
    }
    routes.with_state(state)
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
    let Ok(now) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    match store.commit_authorized(id, revision, grant, op, confirmed, now.as_millis() as i64).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_run(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let key = body.get("key").and_then(Value::as_str).unwrap_or("");
    let digest = body.get("digest").and_then(Value::as_str).unwrap_or("");
    let Some(steps) = body.get("steps").and_then(Value::as_array).and_then(|items| parse_steps(items)) else {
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

async fn db_session(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let session_id = body.get("sessionId").and_then(Value::as_str).unwrap_or("");
    let active_tab = body.get("activeTab").and_then(Value::as_str).unwrap_or("");
    let tabs = body.get("tabs").cloned().unwrap_or(Value::Null);
    let tabs_json = match serde_json::to_string(&tabs) {
        Ok(text) => text,
        Err(error) => {
            return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error.to_string()}))).into_response();
        }
    };
    let mut store = state.store.lock().await;
    match store.save_session(session_id, &tabs_json, active_tab).await {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_session_load(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let session_id = body.get("sessionId").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.load_session(session_id).await {
        Ok(None) => (StatusCode::OK, Json(json!({"ok": true, "session": null}))).into_response(),
        Ok(Some((tabs_json, active_tab))) => match serde_json::from_str::<Value>(&tabs_json) {
            Ok(tabs) => (
                StatusCode::OK,
                Json(json!({
                    "ok": true,
                    "session": {
                        "sessionId": session_id,
                        "tabs": tabs,
                        "activeTab": active_tab,
                    }
                })),
            )
                .into_response(),
            Err(_) => {
                (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "会话标签不是 JSON"}))).into_response()
            }
        },
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

async fn db_close_gap(State(state): State<AppState>, Json(body): Json<Value>) -> impl IntoResponse {
    let object_id = body.get("objectId").and_then(Value::as_str).unwrap_or("");
    let assigned_to = body.get("assignedTo").and_then(Value::as_str).unwrap_or("");
    let priority = body.get("priority").and_then(Value::as_str).unwrap_or("");
    let due_date = body.get("dueDate").and_then(Value::as_str).unwrap_or("");
    let mut store = state.store.lock().await;
    match store.close_gap_object(object_id, assigned_to, priority, due_date).await {
        Ok(properties) => {
            let parsed = serde_json::from_str::<Value>(&properties).unwrap_or(Value::Null);
            (StatusCode::OK, Json(json!({"ok": true, "objectId": object_id, "properties": parsed}))).into_response()
        }
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error_text(error)}))).into_response(),
    }
}

fn parse_steps(values: &[Value]) -> Option<Vec<Step>> {
    values.iter().map(|value| {
        let id = value.get("id")?.as_str()?.to_owned();
        let needs = match value.get("needs") {
            None => Vec::new(),
            Some(items) => items.as_array()?.iter()
                .map(|item| item.as_str().map(str::to_owned))
                .collect::<Option<Vec<_>>>()?,
        };
        Some(Step { id, needs })
    }).collect()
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

fn ontology_object(body: &Value) -> OntologyObject {
    let mut properties = Vec::new();
    if let Some(status) = body.get("status").and_then(Value::as_str) {
        properties.push(("status".to_string(), status.to_string()));
    }
    OntologyObject {
        id: text_field(body, "id"),
        object_type: text_field(body, "objectType"),
        domain: text_field(body, "domain"),
        title: text_field(body, "title"),
        properties,
        relations: Vec::new(),
        source_path: body.get("sourcePath").and_then(Value::as_str).map(str::to_string),
        integrity_hash: body.get("integrityHash").and_then(Value::as_str).map(str::to_string),
        access: body.get("access").and_then(Value::as_str).unwrap_or("member").to_string(),
    }
}

fn text_field(body: &Value, key: &str) -> String {
    body.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

async fn ontology_upgrade(Json(body): Json<Value>) -> impl IntoResponse {
    let raw = body.get("json").and_then(Value::as_str).unwrap_or("");
    match upgrade_node_index(raw) {
        Ok(object) => (
            StatusCode::OK,
            Json(json!({"ok": true, "id": object.id, "objectType": object.object_type})),
        )
            .into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn ontology_validate(Json(body): Json<Value>) -> impl IntoResponse {
    let object = ontology_object(&body);
    let registry = SchemaRegistry::standard();
    let edges: Vec<(String, String, String)> = match body.get("relations") {
        None => Vec::new(),
        Some(values) => match serde_json::from_value(values.clone()) {
            Ok(edges) => edges,
            Err(_) => return (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"reason":"关系必须为三元组"}))).into_response(),
        },
    };
    match validate(&registry, &object, &edges) {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn ontology_rdf(Json(body): Json<Value>) -> impl IntoResponse {
    let object = ontology_object(&body);
    let rdf = to_rdf(&object);
    (StatusCode::OK, Json(json!({"ok": true, "rdf": rdf}))).into_response()
}

async fn rag_associate(Json(body): Json<Value>) -> impl IntoResponse {
    let terms_owned = body
        .get("terms")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect::<Vec<_>>())
        .unwrap_or_default();
    let objects_owned = body
        .get("objects")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let id = item.get("id").and_then(Value::as_str)?.to_string();
                    let synonyms = item
                        .get("synonyms")
                        .and_then(Value::as_array)
                        .map(|synonyms| synonyms.iter().filter_map(|item| item.as_str().map(str::to_string)).collect::<Vec<_>>())
                        .unwrap_or_default();
                    Some((id, synonyms))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let term_refs = terms_owned.iter().map(String::as_str).collect::<Vec<_>>();
    let synonym_refs = objects_owned
        .iter()
        .map(|(_, synonyms)| synonyms.iter().map(String::as_str).collect::<Vec<_>>())
        .collect::<Vec<_>>();
    let object_refs = objects_owned
        .iter()
        .zip(synonym_refs.iter())
        .map(|((id, _), synonyms)| (id.as_str(), synonyms.as_slice()))
        .collect::<Vec<_>>();
    let trace = associate(&term_refs, &object_refs);
    let links = trace
        .links
        .iter()
        .map(|link| json!({"objectId": link.object_id, "term": link.term}))
        .collect::<Vec<_>>();
    (
        StatusCode::OK,
        Json(json!({"ok": true, "empty": trace.empty, "message": trace.message, "links": links})),
    )
        .into_response()
}

async fn reasoning_run(Json(body): Json<Value>) -> impl IntoResponse {
    let question = body.get("question").and_then(Value::as_str).unwrap_or("");
    let domain = body.get("domain").and_then(Value::as_str).unwrap_or("");
    let fail = body.get("fail").and_then(Value::as_str);
    let sources = body
        .get("sources")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    doc_access(item)?;
                    Some(CitedSource {
                        text: item.get("text").and_then(Value::as_str)?.to_string(),
                        domain: item.get("domain").and_then(Value::as_str)?.to_string(),
                        citation: item.get("citation").and_then(Value::as_str)?.to_string(),
                    })
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    match reason(question, domain, &sources, fail) {
        Ok((id, conclusions)) => {
            let conclusions = conclusions
                .into_iter()
                .map(|item| json!({"text": item.text, "citation": item.citation, "score": item.score}))
                .collect::<Vec<_>>();
            (StatusCode::OK, Json(json!({"ok": true, "id": id, "conclusions": conclusions}))).into_response()
        }
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": error.text()}))).into_response(),
    }
}

async fn layout_place(Json(body): Json<Value>) -> impl IntoResponse {
    let layout = body.get("layout").and_then(Value::as_str).unwrap_or("");
    let ids = body
        .get("ids")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect::<Vec<_>>())
        .unwrap_or_default();
    let count = body.get("count").and_then(Value::as_u64).map(|value| value as usize).unwrap_or(ids.len());
    match place(layout, &ids) {
        Ok(placed) => {
            let positions = placed
                .into_iter()
                .map(|(id, x, y)| json!({"id": id, "x": x, "y": y}))
                .collect::<Vec<_>>();
            (
                StatusCode::OK,
                Json(json!({
                    "ok": true,
                    "editable": layout_editable(layout),
                    "engine": pick_engine(count),
                    "positions": positions,
                })),
            )
                .into_response()
        }
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn search_path(Json(body): Json<Value>) -> impl IntoResponse {
    let edges_owned = body
        .get("edges")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let pair = item.as_array()?;
                    let left = pair.first()?.as_str()?.to_string();
                    let right = pair.get(1)?.as_str()?.to_string();
                    Some((left, right))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let edge_refs = edges_owned.iter().map(|(left, right)| (left.as_str(), right.as_str())).collect::<Vec<_>>();
    let from = body.get("from").and_then(Value::as_str).unwrap_or("");
    let to = body.get("to").and_then(Value::as_str).unwrap_or("");
    let path = match relation_path(&edge_refs, from, to) {
        Some(nodes) => Value::Array(nodes.into_iter().map(Value::String).collect()),
        None => Value::Null,
    };
    (StatusCode::OK, Json(json!({"ok": true, "path": path}))).into_response()
}

async fn search_grep(Json(body): Json<Value>) -> impl IntoResponse {
    let text = body.get("text").and_then(Value::as_str).unwrap_or("");
    let needle = body.get("needle").and_then(Value::as_str).unwrap_or("");
    let lines = grep_lines(text, needle).into_iter().map(|line| line as u64).collect::<Vec<_>>();
    (StatusCode::OK, Json(json!({"ok": true, "lines": lines}))).into_response()
}

async fn search_embed(Json(body): Json<Value>) -> impl IntoResponse {
    let has_key = body.get("hasKey").and_then(Value::as_bool).unwrap_or(false);
    let text = body.get("text").and_then(Value::as_str).unwrap_or("");
    let status = match embedding_status(has_key) {
        SearchStatus::Ok => "ok",
        SearchStatus::Degraded => "degraded",
    };
    let values = embed_text(text);
    (
        StatusCode::OK,
        Json(json!({"ok": true, "status": status, "model": EMBED_MODEL, "store": EMBED_STORE, "values": values})),
    )
        .into_response()
}

async fn search_file_change(Json(body): Json<Value>) -> impl IntoResponse {
    let mut docs = body
        .get("docs")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(doc_from).collect::<Vec<_>>())
        .unwrap_or_default();
    let Some(change) = body.get("change") else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    };
    let Some(id) = change.get("id").and_then(Value::as_str) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    };
    apply_file_change(
        &mut docs,
        FileChange {
            id: id.to_string(),
            deleted: change.get("deleted").and_then(Value::as_bool).unwrap_or(false),
            title: change.get("title").and_then(Value::as_str).unwrap_or("").to_string(),
            text: change.get("text").and_then(Value::as_str).unwrap_or("").to_string(),
            path: change.get("path").and_then(Value::as_str).unwrap_or("").to_string(),
        },
    );
    let docs = docs.iter().map(doc_json).collect::<Vec<_>>();
    (StatusCode::OK, Json(json!({"ok": true, "mode": "incremental", "docs": docs}))).into_response()
}

async fn search_sync(Json(body): Json<Value>) -> impl IntoResponse {
    let mut docs = body
        .get("docs")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(doc_from).collect::<Vec<_>>())
        .unwrap_or_default();
    let Some(before) = snaps_from(body.get("before")) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    };
    let Some(after) = snaps_from(body.get("after")) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    };
    let files = body.get("files").and_then(Value::as_object);
    let mut edits = Vec::new();
    let mut listed = Vec::new();
    for change in diff_snapshots(&before, &after) {
        match change {
            SnapChange::Removed(path) => {
                listed.push(json!({"kind": "removed", "path": &path}));
                edits.push(IndexEdit::Remove { path });
            }
            SnapChange::Added(path) => {
                let Some(text) = file_text(files, &path) else {
                    return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "缺少文件正文", "path": path}))).into_response();
                };
                listed.push(json!({"kind": "added", "path": &path}));
                edits.push(IndexEdit::Upsert { path, text });
            }
            SnapChange::Changed(path) => {
                let Some(text) = file_text(files, &path) else {
                    return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "缺少文件正文", "path": path}))).into_response();
                };
                listed.push(json!({"kind": "changed", "path": &path}));
                edits.push(IndexEdit::Upsert { path, text });
            }
        }
    }
    if let Err(reason) = apply_index_edits(&mut docs, &edits) {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response();
    }
    let docs = docs.iter().map(doc_json).collect::<Vec<_>>();
    (
        StatusCode::OK,
        Json(json!({"ok": true, "mode": "incremental", "store": "memory", "watcher": null, "changes": listed, "docs": docs})),
    )
        .into_response()
}

fn file_text(files: Option<&serde_json::Map<String, Value>>, path: &str) -> Option<String> {
    files?.get(path)?.as_str().map(str::to_string)
}

fn snaps_from(value: Option<&Value>) -> Option<Vec<FileSnap>> {
    let items = value?.as_array()?;
    let mut snaps = Vec::new();
    for item in items {
        snaps.push(FileSnap {
            path: item.get("path").and_then(Value::as_str)?.to_string(),
            fingerprint: item.get("fingerprint").and_then(Value::as_u64)?,
        });
    }
    Some(snaps)
}

async fn mcp_challenge(headers: HeaderMap) -> impl IntoResponse {
    let authorization = headers.get(header::AUTHORIZATION).and_then(|value| value.to_str().ok());
    match bearer_challenge(authorization) {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(error) => {
            let mut response = (StatusCode::UNAUTHORIZED, Json(json!({"ok": false, "reason": error.reason()}))).into_response();
            if let Ok(value) = HeaderValue::from_str(CHALLENGE_HEADER) {
                response.headers_mut().insert(header::WWW_AUTHENTICATE, value);
            }
            response
        }
    }
}

fn typed_steps(body: &Value) -> Option<Vec<TypedStep>> {
    let items = body.get("steps")?.as_array()?;
    parse_steps(items)?.into_iter().zip(items).map(|(step, item)| {
        Some(TypedStep {
            id: step.id,
            kind: item.get("kind")?.as_str()?.to_owned(),
            needs: step.needs,
        })
    }).collect()
}

async fn workflow_run(Json(body): Json<Value>) -> impl IntoResponse {
    workflow_response(None, &body)
}

async fn workflow_run_id(Path(id): Path<String>, Json(body): Json<Value>) -> impl IntoResponse {
    if id.is_empty() || id.contains('/') || id.contains('\\') {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    }
    workflow_response(Some(&id), &body)
}

fn workflow_response(workflow_id: Option<&str>, body: &Value) -> axum::response::Response {
    let Some(steps) = typed_steps(body) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "工作流步骤不合法"}))).into_response();
    };
    let roots = body
        .get("roots")
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect::<Vec<_>>())
        .unwrap_or_default();
    let root_refs = roots.iter().map(String::as_str).collect::<Vec<_>>();
    let docs = body
        .get("docs")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    doc_access(item)?;
                    Some((
                        item.get("id").and_then(Value::as_str)?.to_string(),
                        item.get("text").and_then(Value::as_str)?.to_string(),
                    ))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let doc_refs = docs.iter().map(|(id, text)| (id.as_str(), text.as_str())).collect::<Vec<_>>();
    match run_typed(&steps, &root_refs, &doc_refs) {
        Ok(outputs) => {
            let steps = outputs
                .into_iter()
                .map(|step| json!({"id": step.id, "kind": step.kind, "status": step.status, "detail": step.detail}))
                .collect::<Vec<_>>();
            let mut payload = json!({"ok": true, "engine": "evosim-actions", "steps": steps});
            if let Some(id) = workflow_id {
                payload["id"] = json!(id);
            }
            (StatusCode::OK, Json(payload)).into_response()
        }
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

// 任何维度缺失或类型错误时整组评分无效，两个质量门共用同一规则。
fn dimensions_from(body: &Value) -> Vec<i64> {
    body["dimensions"].as_array()
        .and_then(|items| items.iter().map(Value::as_i64).collect::<Option<Vec<_>>>())
        .unwrap_or_default()
}

async fn evolution_pre_goal(Json(body): Json<Value>) -> impl IntoResponse {
    let dimensions = dimensions_from(&body);
    let (ok, failed) = pre_goal(&PreGoalInput {
        front_matter: body.get("frontMatter").and_then(Value::as_bool).unwrap_or(false),
        headings: body.get("headings").and_then(Value::as_bool).unwrap_or(false),
        links: body.get("links").and_then(Value::as_bool).unwrap_or(false),
        relations: body.get("relations").and_then(Value::as_bool).unwrap_or(false),
        aggregate: body.get("aggregate").and_then(Value::as_i64).unwrap_or(0),
        dimensions,
        pending_merges: body.get("pendingMerges").and_then(Value::as_u64).unwrap_or(u64::MAX),
        result_writable: body.get("resultWritable").and_then(Value::as_bool).unwrap_or(false),
    });
    (StatusCode::OK, Json(json!({"ok": ok, "failed": failed}))).into_response()
}

async fn evolution_role(Json(body): Json<Value>) -> impl IntoResponse {
    let industry = body.get("industry").and_then(Value::as_str).unwrap_or("");
    let workspace = body.get("workspaceId").and_then(Value::as_str).unwrap_or("");
    match load_industry(industry, workspace) {
        Ok(pack) => (
            StatusCode::OK,
            Json(json!({"ok": true, "industry": pack.industry, "workspaceId": pack.workspace_id, "readOnly": true, "skills": pack.skills, "rules": pack.rules, "tags": pack.tags})),
        )
            .into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn evolution_memory(Json(body): Json<Value>) -> impl IntoResponse {
    let role = body.get("role").and_then(Value::as_str).unwrap_or("guest");
    let records = body
        .get("records")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    Some((
                        item.get("score").and_then(Value::as_i64)?,
                        item.get("text").and_then(Value::as_str)?,
                        item.get("access").and_then(Value::as_str)?,
                    ))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let borrowed = records.iter().map(|(score, text, access)| (*score, *text, *access)).collect::<Vec<_>>();
    let lines = transfer_memory(&borrowed, role);
    let facts = visible_facts(&body, role);
    let at = body.get("at").and_then(Value::as_str).unwrap_or("");
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let value = evosim_actions::fact_at(&facts, id, at).map(|fact| fact.value.clone());
    (StatusCode::OK, Json(json!({"ok": true, "lines": lines, "value": value}))).into_response()
}

async fn evolution_archive(Json(body): Json<Value>) -> impl IntoResponse {
    let snapshot_ok = body.get("snapshotOk").and_then(Value::as_bool).unwrap_or(false);
    let bytes = body.get("bytes").and_then(Value::as_u64).unwrap_or(0);
    let previous = body.get("previous").and_then(archive_from);
    let report = export_archive(snapshot_ok, bytes, previous);
    let archive = report.archive.as_ref().map(|item| json!({"id": item.id, "bytes": item.bytes, "manifest": item.manifest}));
    (
        if report.ok { StatusCode::OK } else { StatusCode::BAD_REQUEST },
        Json(json!({
            "ok": report.ok,
            "error": report.error,
            "archive": archive,
            "snapshotOk": report.snapshot_ok,
            "snapshotError": report.snapshot_error,
            "reused": report.reused,
            "signed": false,
        })),
    )
        .into_response()
}

fn archive_from(value: &Value) -> Option<Archive> {
    Some(Archive {
        id: value.get("id").and_then(Value::as_str)?.to_string(),
        bytes: value.get("bytes").and_then(Value::as_u64)?,
        manifest: value.get("manifest").and_then(Value::as_str)?.to_string(),
    })
}

async fn evolution_download(Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let now = body.get("now").and_then(Value::as_u64).unwrap_or(0);
    let issued = body.get("issuedAt").and_then(Value::as_u64).unwrap_or(now);
    let result = if body.get("resign").and_then(Value::as_bool).unwrap_or(false) {
        resign_download(id, now)
    } else {
        sign_download(id, issued, now)
    };
    match result {
        Ok(stamp) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "url": stamp.url,
                "expired": stamp.expired,
                "archiveId": stamp.archive_id,
                "rearchived": stamp.rearchived,
                "signed": false,
            })),
        )
            .into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

fn visible_facts(body: &Value, role: &str) -> Vec<Fact> {
    body
        .get("facts")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    Some(Fact {
                        id: item.get("id").and_then(Value::as_str)?.to_string(),
                        value: item.get("value").and_then(Value::as_str)?.to_string(),
                        valid_from: item.get("validFrom").and_then(Value::as_str)?.to_string(),
                        valid_to: item.get("validTo").and_then(Value::as_str).map(str::to_string),
                        access: item.get("access").and_then(Value::as_str).unwrap_or("team").to_string(),
                    })
                })
                .filter(|item| evosim_actions::memory_visible(role, &item.access))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

async fn evolution_memory_pack(Json(body): Json<Value>) -> impl IntoResponse {
    let role = body["role"].as_str().unwrap_or("guest");
    let facts = visible_facts(&body, role);
    match export_memory_pack(&facts) {
        Ok(pack) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "kind": pack.kind,
                "fileKind": "Markdown",
                "text": pack.text,
                "sampledHash": pack.sampled_hash,
                "integrityHash": pack.integrity_hash,
            })),
        )
            .into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn evolution_outline(Json(body): Json<Value>) -> impl IntoResponse {
    if let Some(markdown) = body.get("markdown").and_then(Value::as_str) {
        let tree = outline_to_tree(markdown);
        return (StatusCode::OK, Json(json!({"ok": true, "nodes": outline_json(&tree)}))).into_response();
    }
    if let Some(nodes) = body.get("nodes") {
        let tree = outlines_from(nodes);
        return (StatusCode::OK, Json(json!({"ok": true, "markdown": tree_to_outline(&tree)}))).into_response();
    }
    (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response()
}

fn outline_json(nodes: &[evosim_actions::OutlineNode]) -> Value {
    Value::Array(
        nodes
            .iter()
            .map(|node| {
                json!({
                    "level": node.level,
                    "title": node.title,
                    "notes": node.notes,
                    "children": outline_json(&node.children),
                })
            })
            .collect(),
    )
}

fn outlines_from(value: &Value) -> Vec<evosim_actions::OutlineNode> {
    value.as_array().map(|items| items.iter().filter_map(outline_from).collect()).unwrap_or_default()
}

fn outline_from(value: &Value) -> Option<evosim_actions::OutlineNode> {
    Some(evosim_actions::OutlineNode {
        level: value.get("level").and_then(Value::as_u64)? as u32,
        title: value.get("title").and_then(Value::as_str)?.to_string(),
        notes: value
            .get("notes")
            .and_then(Value::as_array)
            .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect())
            .unwrap_or_default(),
        children: outlines_from(value.get("children").unwrap_or(&Value::Null)),
    })
}

async fn evolution_phase3(Json(body): Json<Value>) -> impl IntoResponse {
    let dimensions = dimensions_from(&body);
    let (ok, failures, result) = phase3(
        body.get("aggregate").and_then(Value::as_i64).unwrap_or(0),
        &dimensions,
        body.get("pendingMerges").and_then(Value::as_u64).unwrap_or(u64::MAX),
        body.get("confirmed").and_then(Value::as_bool).unwrap_or(false),
    );
    (StatusCode::OK, Json(json!({"ok": ok, "failures": failures, "result": result}))).into_response()
}

async fn evolution_component(Json(body): Json<Value>) -> impl IntoResponse {
    let mut list = match body.get("list") {
        None => Vec::new(),
        Some(value) => match value.as_array().and_then(|items| items.iter().map(component_from).collect::<Option<Vec<_>>>()) {
            Some(items) => items,
            None => return (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"reason":"组件列表不合法"}))).into_response(),
        },
    };
    if body.get("commit").and_then(Value::as_bool).unwrap_or(false) {
        return match commit_components(&list) {
            Ok(()) => (StatusCode::OK, Json(json!({"ok": true, "committed": true, "list": components_json(&list)}))).into_response(),
            Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
        };
    }
    let Some(component) = body.get("component").and_then(component_from) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": "参数不合法"}))).into_response();
    };
    match draft_component(&mut list, component) {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true, "committed": false, "list": components_json(&list)}))).into_response(),
        Err(errors) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "errors": errors}))).into_response(),
    }
}

fn component_from(value: &Value) -> Option<EditorComponent> {
    Some(EditorComponent {
        id: value.get("id").and_then(Value::as_str)?.to_string(),
        region: value.get("region").and_then(Value::as_str)?.to_string(),
        title: value.get("title").and_then(Value::as_str)?.to_string(),
    })
}

fn components_json(list: &[EditorComponent]) -> Value {
    Value::Array(list.iter().map(|item| json!({"id": item.id, "region": item.region, "title": item.title})).collect())
}

async fn evolution_compliance(Json(body): Json<Value>) -> impl IntoResponse {
    let source = body.get("source").and_then(Value::as_str).unwrap_or("");
    let clean = compliance_clean(source);
    (StatusCode::OK, Json(json!({"ok": clean, "clean": clean}))).into_response()
}

async fn evolution_image(Json(body): Json<Value>) -> impl IntoResponse {
    let node = body.get("nodeId").and_then(Value::as_str).unwrap_or("");
    let tag = body.get("tag").and_then(Value::as_str).unwrap_or("");
    let reference = body.get("reference").and_then(Value::as_bool).unwrap_or(false);
    match image_script(node, tag, reference) {
        Ok(events) => (StatusCode::OK, Json(json!({"ok": true, "pixels": false, "events": events}))).into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn strategy_resolve(Json(body): Json<Value>) -> impl IntoResponse {
    let contract = StrategyContract {
        layout: body.get("layout").and_then(Value::as_str).unwrap_or("").to_string(),
        search: body.get("search").and_then(Value::as_str).unwrap_or("").to_string(),
        agent: body.get("agent").and_then(Value::as_str).unwrap_or("").to_string(),
        step: body.get("step").and_then(Value::as_str).unwrap_or("").to_string(),
    };
    match resolve(&contract) {
        Ok((layout, search, agent, step)) => {
            (StatusCode::OK, Json(json!({"ok": true, "layout": layout, "search": search, "agent": agent, "step": step}))).into_response()
        }
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn guard_inside(Json(body): Json<Value>) -> impl IntoResponse {
    let root = body.get("root").and_then(Value::as_str).unwrap_or("");
    let path = body.get("path").and_then(Value::as_str).unwrap_or("");
    (StatusCode::OK, Json(json!({"ok": true, "inside": still_inside(root, path)}))).into_response()
}

async fn guard_turn(State(state): State<GuardState>, Json(body): Json<Value>) -> impl IntoResponse {
    let op = body.get("op").and_then(Value::as_str).unwrap_or("");
    let agent = body.get("agent").and_then(Value::as_str).unwrap_or("");
    let result = {
        let mut turn = state.turn.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        match op {
            "acquire" => turn.acquire(agent),
            "release" => turn.release(agent),
            _ => Err("未知操作"),
        }
    };
    match result {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn auth_fence(Json(body): Json<Value>) -> impl IntoResponse {
    let (Some(current), Some(grant)) = (body["current"].as_u64(), body["grant"].as_u64()) else {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"reason":"授权版本缺失"}))).into_response();
    };
    match Epoch::new(current).fence(grant) {
        Ok(()) => (StatusCode::OK, Json(json!({"ok": true}))).into_response(),
        Err(reason) => (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response(),
    }
}

async fn action_impact(Json(body): Json<Value>) -> impl IntoResponse {
    let origin = body.get("origin").and_then(Value::as_str).unwrap_or("");
    let invalid = || (StatusCode::BAD_REQUEST, Json(json!({"ok":false,"reason":"起点、边或模型参数无效"}))).into_response();
    if origin.trim().is_empty() || origin.len()>256 || !matches!(body.get("backend"),None|Some(Value::String(_))) {
        return invalid();
    }
    let backend=body["backend"].as_str().unwrap_or("rules");
    if !matches!(backend,"rules"|"ollama"){return invalid()}
    let Some(items)=body["edges"].as_array().filter(|v|v.len()<=20000) else{return invalid()};
    let Some(owned)=items.iter().map(|edge|{
        doc_access(edge)?;
        let id=|key:&str| edge[key].as_str().filter(|s|!s.trim().is_empty()&&s.len()<=256).map(str::to_owned);
        let weight=match edge.get("weight"){Some(v)=>v.as_i64()?,None=>0};
        Some((id("from")?,id("to")?,weight))
    }).collect::<Option<Vec<_>>>() else{return invalid()};
    let edges = owned
        .iter()
        .map(|(from, to, weight)| WeightedEdge { from: from.as_str(), to: to.as_str(), weight: *weight })
        .collect::<Vec<_>>();
    let report = impact(&edges, origin);
    let hits = report
        .weights
        .iter()
        .map(|(id, score)| json!({"id": id, "score": score}))
        .collect::<Vec<_>>();
    let beats = report
        .beats
        .iter()
        .map(|beat| json!({"step": beat.step, "id": beat.node_id, "weight": beat.weight}))
        .collect::<Vec<_>>();
    let mut result=json!({"ok":true,"empty":beats.is_empty(),"hits":hits,"beats":beats,"backend":"rules"});
    if beats.is_empty(){
        result["note"]=json!("无可传播影响路径");
        result["evidence_refs"]=json!([format!("object:{origin}")]);
    } else if backend=="ollama" {
        if report.weights.len()>256 {return invalid()}
        let ids=std::iter::once(origin).chain(report.weights.iter().map(|(id,_)|id.as_str())).collect::<Vec<_>>();
        match model::explain(json!({"origin":origin,"hits":hits}),&ids,false).await {
            Ok(note)=>for key in ["note","evidence_refs","backend","model"]{result[key]=note[key].clone()},
            Err(err)=>return err.into_response(),
        }
    }
    Json(result).into_response()
}

async fn action_submit(Json(body): Json<Value>) -> impl IntoResponse {
    let schema_ok = body.get("schemaOk").and_then(Value::as_bool).unwrap_or(false);
    let submission = submit_steps(schema_ok);
    if let Some(reason) = submission.error {
        return (StatusCode::BAD_REQUEST, Json(json!({"ok": false, "reason": reason}))).into_response();
    }
    let steps = submission
        .executed
        .iter()
        .map(|step| step.name)
        .collect::<Vec<_>>();
    (StatusCode::OK, Json(json!({"ok": true, "steps": steps}))).into_response()
}

fn doc_json(doc: &Doc) -> Value {
    let access = match doc.access {
        Access::Public => "public",
        Access::Internal => "internal",
        Access::Secret => "secret",
    };
    json!({"id":doc.id,"title":doc.title,"text":doc.text,"path":doc.path,
        "access":access,"type":doc.type_name,"tags":doc.tags,"status":doc.status,
        "domain":doc.domain,"revision":doc.revision})
}

fn doc_access(value: &Value) -> Option<Access> {
    // 兼容不带元数据的本地示例。显式密级无效或超出可见范围时拒绝纳入工作集。
    let access = match value.get("governance") {
        Some(meta) => Some(meta.get("accessLevel")?),
        None => value.get("accessLevel").or_else(|| value.get("access")),
    };
    let access = match access {
        None => Access::Internal,
        Some(level) => match level.as_str()? {
            "public" => Access::Public,
            "internal" => Access::Internal,
            _ => return None,
        },
    };
    Some(access)
}

fn doc_from(value: &Value) -> Option<Doc> {
    let access = doc_access(value)?;
    Some(Doc {
        id: value.get("id").and_then(Value::as_str)?.to_string(),
        title: value.get("title").and_then(Value::as_str)?.to_string(),
        text: value.get("text").and_then(Value::as_str).unwrap_or("").to_string(),
        type_name: value.get("type").or_else(|| value.get("objectType")).and_then(Value::as_str).unwrap_or("Document").into(),
        tags: match value.get("tags") {
            None => Vec::new(),
            Some(tags) => serde_json::from_value(tags.clone()).ok()?,
        },
        status: value["status"].as_str().unwrap_or("done").into(),
        domain: value.get("domain").and_then(Value::as_str).unwrap_or("").to_string(),
        access,
        path: value.get("path").and_then(Value::as_str).unwrap_or("").to_string(),
        revision: value["revision"].as_u64().unwrap_or(1),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn invalid_steps_are_not_silently_dropped() {
        assert!(typed_steps(&json!({"steps":[{"id":"a","kind":"tool"},{"id":"b"}]})).is_none());
        assert!(parse_steps(&[json!({"id":"a"}), json!({})]).is_none());
        assert!(parse_steps(&[json!({"id":"a","needs":[42]})]).is_none());
    }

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
        store.save_grant("expired", "developer", 1, 1).await.unwrap();
        store.save_grant("guest", "guest", 1, i64::MAX).await.unwrap();
        store.save_grant("dev", "developer", 1, i64::MAX).await.unwrap();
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

        let expired = exchange(
            addr,
            &post_json("/db/commit", r#"{"id":"pay","revision":2,"grant":"expired","op":"full"}"#),
        ).await;
        assert!(expired.contains("已过期"), "{expired}");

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
    async fn workspace_session_round_trips_over_http() {
        let path = std::env::temp_dir().join(format!("evosim-session-{}.sqlite", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let store = evosim_storage_sqlite::Store::open_file(&path).await.unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, store_router(store)).await;
        });

        let saved = exchange(
            addr,
            &post_json("/db/session", r#"{"sessionId":"main","tabs":[{"id":"a"}],"activeTab":"a"}"#),
        )
        .await;
        assert!(saved.contains("200"), "{saved}");
        assert!(saved.contains("\"ok\":true"), "{saved}");

        let loaded = exchange(addr, &post_json("/db/session/load", r#"{"sessionId":"main"}"#)).await;
        assert!(loaded.contains("200"), "{loaded}");
        assert!(loaded.contains("a"), "{loaded}");
        assert!(loaded.contains("\"id\":\"a\""), "{loaded}");

        let missing = exchange(addr, &post_json("/db/session/load", r#"{"sessionId":"missing"}"#)).await;
        assert!(missing.contains("\"session\":null"), "{missing}");

        let empty = exchange(
            addr,
            &post_json("/db/session", r#"{"sessionId":"","tabs":[],"activeTab":""}"#),
        )
        .await;
        assert!(empty.contains("400"), "{empty}");
        assert!(empty.contains("会话缺少标识"), "{empty}");

        let saved_object = exchange(
            addr,
            &post_json(
                "/db/ontology/close-gap",
                r#"{"objectId":"missing","assignedTo":"ada","priority":"high","dueDate":"2026-12-31"}"#,
            ),
        )
        .await;
        assert!(saved_object.contains("400"), "{saved_object}");
        assert!(saved_object.contains("对象不存在"), "{saved_object}");

        let _ = std::fs::remove_file(&path);
        let mut lance = path.as_os_str().to_os_string();
        lance.push(".lance");
        remove_dir_nofollow(&std::path::PathBuf::from(lance));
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

    #[tokio::test]
    async fn wave1_loopback_validates_rdf_and_rag() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, wave1_router()).await;
        });

        let missing = exchange(
            addr,
            &post_json(
                "/ontology/validate",
                r#"{"id":"pay","objectType":"Document","domain":"document"}"#,
            ),
        )
        .await;
        assert!(missing.contains("400"), "{missing}");
        assert!(missing.contains("缺少必填字段"), "{missing}");

        let nope = exchange(
            addr,
            &post_json(
                "/ontology/validate",
                r#"{"id":"pay","objectType":"Document","domain":"document","title":"结算规范","status":"nope"}"#,
            ),
        )
        .await;
        assert!(nope.contains("400"), "{nope}");
        assert!(nope.contains("枚举值非法"), "{nope}");

        let rdf = exchange(
            addr,
            &post_json(
                "/ontology/rdf",
                r#"{"id":"pay","objectType":"Document","domain":"document","title":"结算规范"}"#,
            ),
        )
        .await;
        assert!(rdf.contains("200"), "{rdf}");
        assert!(rdf.contains("结算规范"), "{rdf}");

        let hit = exchange(
            addr,
            &post_json(
                "/rag",
                r#"{"terms":["结算"],"objects":[{"id":"pay","synonyms":["支付"]}]}"#,
            ),
        )
        .await;
        assert!(hit.contains("200"), "{hit}");
        assert!(hit.contains("\"empty\":false"), "{hit}");
        assert!(hit.contains("\"objectId\":\"pay\""), "{hit}");
        assert!(hit.contains("\"term\":\"结算\""), "{hit}");

        let empty = exchange(
            addr,
            &post_json(
                "/rag",
                r#"{"terms":["航线"],"objects":[{"id":"pay","synonyms":["支付"]}]}"#,
            ),
        )
        .await;
        assert!(empty.contains("\"empty\":true"), "{empty}");
        assert!(empty.contains("无关联"), "{empty}");

        let reasoned = exchange(
            addr,
            &post_json(
                "/reasoning/run",
                r#"{"question":"怎么结算","domain":"order","sources":[{"text":"支付网关","domain":"order","citation":"gdd/pay.md"}]}"#,
            ),
        )
        .await;
        assert!(reasoned.contains("200"), "{reasoned}");
        assert!(reasoned.contains("\"text\":\"支付网关\""), "{reasoned}");
        assert!(reasoned.contains("gdd/pay.md"), "{reasoned}");

        let blocked = exchange(
            addr,
            &post_json("/reasoning/run", r#"{"question":"怎么结算","domain":"order","fail":"timeout","sources":[]}"#),
        )
        .await;
        assert!(blocked.contains("400"), "{blocked}");
        assert!(blocked.contains("推理不可用"), "{blocked}");
    }

    #[tokio::test]
    async fn wave2_loopback_places_layout_and_searches_paths() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router()).await;
        });

        let free = exchange(addr, &post_json("/layout/place", r#"{"layout":"free","ids":["a","b"]}"#)).await;
        assert!(free.contains("200"), "{free}");
        assert!(free.contains("\"ok\":true"), "{free}");
        assert!(free.contains("\"editable\":true"), "{free}");
        assert!(free.contains("\"engine\":\"reactflow\""), "{free}");
        assert!(free.contains("\"id\":\"a\""), "{free}");
        assert!(free.contains("\"x\":0"), "{free}");
        assert!(free.contains("\"y\":0"), "{free}");
        assert!(free.contains("\"id\":\"b\""), "{free}");
        assert!(free.contains("\"x\":160"), "{free}");

        let cyto = exchange(
            addr,
            &post_json("/layout/place", r#"{"layout":"hierarchy","ids":["a"],"count":1000}"#),
        )
        .await;
        assert!(cyto.contains("200"), "{cyto}");
        assert!(cyto.contains("\"engine\":\"cytoscape\""), "{cyto}");
        assert!(cyto.contains("\"editable\":false"), "{cyto}");

        let bad = exchange(addr, &post_json("/layout/place", r#"{"layout":"nope","ids":[]}"#)).await;
        assert!(bad.contains("400"), "{bad}");
        assert!(bad.contains("布局不存在"), "{bad}");

        let path = exchange(
            addr,
            &post_json("/search/path", r#"{"edges":[["a","b"],["b","c"]],"from":"a","to":"c"}"#),
        )
        .await;
        assert!(path.contains("200"), "{path}");
        assert!(path.contains("\"ok\":true"), "{path}");
        assert!(path.contains("\"path\":[\"a\",\"b\",\"c\"]"), "{path}");

        let missing = exchange(addr, &post_json("/search/path", r#"{"edges":[],"from":"a","to":"z"}"#)).await;
        assert!(missing.contains("200"), "{missing}");
        assert!(missing.contains("\"path\":null"), "{missing}");

        let grep = exchange(addr, &post_json("/search/grep", r#"{"text":"a\nb","needle":"b"}"#)).await;
        assert!(grep.contains("200"), "{grep}");
        assert!(grep.contains("\"lines\":[2]"), "{grep}");

        let degraded = exchange(addr, &post_json("/search/embed", r#"{"hasKey":false}"#)).await;
        assert!(degraded.contains("200"), "{degraded}");
        assert!(degraded.contains("\"ok\":true"), "{degraded}");
        assert!(degraded.contains("\"status\":\"degraded\""), "{degraded}");
        assert!(degraded.contains("\"model\":\"hash-32\""), "{degraded}");
        assert!(degraded.contains("\"store\":\"memory\""), "{degraded}");

        let changed = exchange(
            addr,
            &post_json(
                "/search/file-change",
                r#"{"docs":[{"id":"pay","title":"旧","text":"旧","path":"a.md"}],"change":{"id":"pay","title":"新","text":"新正文","path":"b.md"}}"#,
            ),
        )
        .await;
        assert!(changed.contains("200"), "{changed}");
        assert!(changed.contains("\"mode\":\"incremental\""), "{changed}");
        assert!(changed.contains("\"title\":\"新\""), "{changed}");
        assert!(changed.contains("\"path\":\"b.md\""), "{changed}");

        let synced = exchange(
            addr,
            &post_json(
                "/search/sync",
                r#"{"docs":[{"id":"gdd/old.md","title":"旧","text":"旧","path":"gdd/old.md"}],"before":[{"path":"gdd/old.md","fingerprint":1}],"after":[{"path":"gdd/pay.md","fingerprint":2}],"files":{"gdd/pay.md":"锁库存"}}"#,
            ),
        )
        .await;
        assert!(synced.contains("200"), "{synced}");
        assert!(synced.contains("\"watcher\":null"), "{synced}");
        assert!(synced.contains("\"store\":\"memory\""), "{synced}");
        assert!(synced.contains("\"kind\":\"removed\""), "{synced}");
        assert!(synced.contains("\"kind\":\"added\""), "{synced}");
        assert!(synced.contains("\"text\":\"锁库存\""), "{synced}");
        assert!(synced.contains("gdd/old.md"), "{synced}");
    }

    #[tokio::test]
    async fn wave3_loopback_guards_turn_fence_impact_and_submit() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router()).await;
        });

        let inside = exchange(addr, &post_json("/guard/inside", r#"{"root":"design","path":"design/pay.md"}"#)).await;
        assert!(inside.contains("200"), "{inside}");
        assert!(inside.contains("\"ok\":true"), "{inside}");
        assert!(inside.contains("\"inside\":true"), "{inside}");

        let escaped = exchange(
            addr,
            &post_json("/guard/inside", r#"{"root":"design","path":"design/../.git/config"}"#),
        )
        .await;
        assert!(escaped.contains("200"), "{escaped}");
        assert!(escaped.contains("\"ok\":true"), "{escaped}");
        assert!(escaped.contains("\"inside\":false"), "{escaped}");

        let acquired = exchange(addr, &post_json("/guard/turn", r#"{"op":"acquire","agent":"a"}"#)).await;
        assert!(acquired.contains("200"), "{acquired}");
        assert!(acquired.contains("\"ok\":true"), "{acquired}");

        let conflict = exchange(addr, &post_json("/guard/turn", r#"{"op":"acquire","agent":"b"}"#)).await;
        assert!(conflict.contains("400"), "{conflict}");
        assert!(conflict.contains("写令牌被占用"), "{conflict}");

        let released = exchange(addr, &post_json("/guard/turn", r#"{"op":"release","agent":"a"}"#)).await;
        assert!(released.contains("200"), "{released}");
        let next = exchange(addr, &post_json("/guard/turn", r#"{"op":"acquire","agent":"b"}"#)).await;
        assert!(next.contains("200"), "{next}");

        let fenced = exchange(addr, &post_json("/auth/fence", r#"{"current":1,"grant":1}"#)).await;
        assert!(fenced.contains("200"), "{fenced}");
        assert!(fenced.contains("\"ok\":true"), "{fenced}");

        let retired = exchange(addr, &post_json("/auth/fence", r#"{"current":2,"grant":1}"#)).await;
        assert!(retired.contains("400"), "{retired}");
        assert!(retired.contains("纪元已退役"), "{retired}");

        let hits = exchange(
            addr,
            &post_json(
                "/impact",
                r#"{"origin":"a","edges":[{"from":"a","to":"b","weight":2},{"from":"b","to":"c","weight":3}]}"#,
            ),
        )
        .await;
        assert!(hits.contains("200"), "{hits}");
        assert!(hits.contains("\"ok\":true"), "{hits}");
        assert!(hits.contains("\"id\":\"b\""), "{hits}");
        assert!(hits.contains("\"score\":2"), "{hits}");
        assert!(hits.contains("\"id\":\"c\""), "{hits}");
        assert!(hits.contains("\"score\":5"), "{hits}");
        assert!(hits.contains("\"empty\":false"), "{hits}");
        assert!(hits.contains("\"step\":1"), "{hits}");

        let alone = exchange(addr, &post_json("/impact", r#"{"origin":"a","edges":[]}"#)).await;
        assert!(alone.contains("\"empty\":true"), "{alone}");

        let rejected = exchange(addr, &post_json("/submit", r#"{"schemaOk":false}"#)).await;
        assert!(rejected.contains("400"), "{rejected}");
        assert!(rejected.contains("结构校验失败"), "{rejected}");

        let accepted = exchange(addr, &post_json("/submit", r#"{"schemaOk":true}"#)).await;
        assert!(accepted.contains("200"), "{accepted}");
        assert!(accepted.contains("\"steps\":[\"影响范围\",\"结构校验\",\"缺口分析\",\"变化总结\",\"联动报告\"]"), "{accepted}");

        let ran = exchange(
            addr,
            &post_json(
                "/workflow/run",
                r#"{"roots":["llm"],"steps":[{"id":"llm","kind":"llm","needs":[]},{"id":"code","kind":"code","needs":["llm"]}],"docs":[]}"#,
            ),
        )
        .await;
        assert!(ran.contains("200"), "{ran}");
        assert!(ran.contains("\"engine\":\"evosim-actions\""), "{ran}");
        assert!(ran.contains("未加载语言模型"), "{ran}");
        assert!(ran.contains("拒绝执行任意代码"), "{ran}");

        let shell = exchange(addr, &post_json("/workflow/run", r#"{"steps":[{"id":"run","kind":"shell","needs":[]}]}"#)).await;
        assert!(shell.contains("400"), "{shell}");
        assert!(shell.contains("未知步骤类型"), "{shell}");

        let missing = exchange(addr, "POST /mcp/challenge HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
        assert!(missing.contains("401"), "{missing}");
        assert!(missing.contains("需要 Bearer 令牌"), "{missing}");
        assert!(missing.to_ascii_lowercase().contains("www-authenticate: bearer realm=\"evosim\""), "{missing}");

        let allowed = exchange(
            addr,
            "POST /mcp/challenge HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer token\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        )
        .await;
        assert!(allowed.contains("200"), "{allowed}");
        assert!(allowed.contains("\"ok\":true"), "{allowed}");

        let named = exchange(
            addr,
            &post_json(
                "/workflow/pay/run",
                r#"{"roots":["llm"],"steps":[{"id":"llm","kind":"retrieve","needs":[]}],"docs":[{"id":"pay","text":"结算"}]}"#,
            ),
        )
        .await;
        assert!(named.contains("200"), "{named}");
        assert!(named.contains("\"id\":\"pay\""), "{named}");
        assert!(named.contains("\"engine\":\"evosim-actions\""), "{named}");
    }

    #[tokio::test]
    async fn wave5_loopback_loads_a_role_and_swaps_strategies() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router()).await;
        });

        let role = exchange(
            addr,
            &post_json("/evolution/role", r#"{"industry":"ecommerce","workspaceId":"shop"}"#),
        )
        .await;
        assert!(role.contains("200"), "{role}");
        assert!(role.contains("\"skills\":[\"checkout\",\"fulfillment\"]"), "{role}");

        let unknown = exchange(addr, &post_json("/evolution/role", r#"{"industry":"space","workspaceId":"shop"}"#)).await;
        assert!(unknown.contains("400"), "{unknown}");
        assert!(unknown.contains("行业未知"), "{unknown}");

        let gate = exchange(
            addr,
            &post_json(
                "/evolution/pre-goal",
                r#"{"frontMatter":true,"headings":true,"links":true,"relations":true,"aggregate":80,"dimensions":[90],"pendingMerges":0,"resultWritable":true}"#,
            ),
        )
        .await;
        assert!(gate.contains("\"ok\":true"), "{gate}");
        assert!(gate.contains("\"failed\":[]"), "{gate}");

        let swapped = exchange(
            addr,
            &post_json(
                "/strategy/resolve",
                r#"{"layout":"hierarchy","search":"reverse","agent":"plan-only","step":"code"}"#,
            ),
        )
        .await;
        assert!(swapped.contains("200"), "{swapped}");
        assert!(swapped.contains("\"layout\":\"hierarchy\""), "{swapped}");
        assert!(swapped.contains("\"step\":\"code\""), "{swapped}");

        let refused = exchange(
            addr,
            &post_json("/strategy/resolve", r#"{"layout":"radial","search":"lexical","agent":"confirm-each","step":"llm"}"#),
        )
        .await;
        assert!(refused.contains("400"), "{refused}");
        assert!(refused.contains("radial"), "{refused}");

        let script = exchange(addr, &post_json("/evolution/image-script", r#"{"nodeId":"pay","tag":"flat","reference":false}"#)).await;
        assert!(script.contains("\"pixels\":false"), "{script}");
        assert!(script.contains("sse:style:flat"), "{script}");

        let archive = exchange(
            addr,
            &post_json("/evolution/archive", r#"{"snapshotOk":false,"bytes":12}"#),
        )
        .await;
        assert!(archive.contains("200"), "{archive}");
        assert!(archive.contains("\"id\":\"arc-12\""), "{archive}");
        assert!(archive.contains("图谱快照校验失败"), "{archive}");
        assert!(archive.contains("\"signed\":false"), "{archive}");

        let huge = exchange(
            addr,
            &post_json("/evolution/archive", r#"{"snapshotOk":true,"bytes":2147483649}"#),
        )
        .await;
        assert!(huge.contains("400"), "{huge}");
        assert!(huge.contains("代码包超过 2GB"), "{huge}");

        let outline = exchange(addr, &post_json("/evolution/outline", r##"{"markdown":"# 支付\n- 下单"}"##)).await;
        assert!(outline.contains("\"title\":\"支付\""), "{outline}");
        assert!(outline.contains("\"title\":\"下单\""), "{outline}");

        let pack = exchange(
            addr,
            &post_json(
                "/evolution/memory-pack",
                r#"{"role":"developer","facts":[{"id":"f1","value":"锁库存","validFrom":"2026-01-01"}]}"#,
            ),
        )
        .await;
        assert!(pack.contains("\"kind\":\"Memory\""), "{pack}");
        assert!(pack.contains("\"fileKind\":\"Markdown\""), "{pack}");
        assert!(pack.contains("\"sampledHash\""), "{pack}");

        let blocked = exchange(
            addr,
            &post_json("/evolution/phase3", r#"{"aggregate":60,"dimensions":[30,80],"pendingMerges":1,"confirmed":false}"#),
        )
        .await;
        assert!(blocked.contains("确认弹窗未通过"), "{blocked}");
        assert!(blocked.contains("\"result\":null"), "{blocked}");

        let external = exchange(addr, &post_json("/evolution/external", r#"{"query":" "}"#)).await;
        assert!(external.contains("400"), "{external}");
        assert!(external.contains("\"remote\":false"), "{external}");

        let dirty = format!(r#"{{"source":"{}{}"}}"#, "tagspaces", "pro/secret");
        let banned = exchange(addr, &post_json("/evolution/compliance", &dirty)).await;
        assert!(banned.contains("\"clean\":false"), "{banned}");
    }

    fn post_json(path: &str, body: &str) -> String {
        format!(
            "POST {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }

    /// Deletes a directory tree. Symlinks are unlinked, never followed.
    fn remove_dir_nofollow(path: &std::path::Path) {
        let Ok(meta) = std::fs::symlink_metadata(path) else {
            return;
        };
        if meta.file_type().is_symlink() || !meta.is_dir() {
            let _ = std::fs::remove_file(path);
            return;
        }
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                remove_dir_nofollow(&entry.path());
            }
        }
        let _ = std::fs::remove_dir(path);
    }
}
