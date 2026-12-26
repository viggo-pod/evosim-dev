//! 仅显式启用的单用户 SQLite 工作流。恢复时读取原计划，不接受替换步骤或文档。
use super::{typed_steps, AppState};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use evosim_actions::{compile_typed, run_step};
use serde_json::{json, Value};
use std::collections::HashSet;

type Problem = (StatusCode, Json<Value>);
type Response = Result<Json<Value>, Problem>;
fn error(code: StatusCode, reason: &str) -> Problem {
    (code, Json(json!({"ok":false,"reason":reason})))
}
fn invalid() -> Problem {
    error(StatusCode::BAD_REQUEST, "计划、步骤或参数不合法")
}
fn storage<T>(_: T) -> Problem {
    error(StatusCode::INTERNAL_SERVER_ERROR, "工作流断点读写失败")
}
fn conflict() -> Problem {
    error(StatusCode::CONFLICT, "计划或断点已变化")
}
pub(super) async fn start(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(plan): Json<Value>,
) -> Response {
    drive(state, id, Some(plan)).await
}
pub(super) async fn resume(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> Response {
    if !body.as_object().is_some_and(|v| v.is_empty()) {
        return Err(invalid());
    }
    drive(state, id, None).await
}

async fn drive(state: AppState, id: String, mut request: Option<Value>) -> Response {
    if id.trim().is_empty() || id.len() > 128 || id.contains(['/', '\\']) {
        return Err(invalid());
    }
    let pause = request
        .as_mut()
        .and_then(|v| v.as_object_mut()?.remove("pauseAfter"));
    let mut store = state.store.lock().await;
    let saved = store.workflow_state(&id).await.map_err(storage)?;
    let (plan, mut outputs, mut revision): (String, Vec<Value>, i64) = match (request, saved) {
        (Some(p), None) => (p.to_string(), vec![], 0),
        (p, Some((plan, outputs, rev))) => {
            if p.is_some_and(|v| v.to_string() != plan) {
                return Err(conflict());
            }
            (plan, serde_json::from_str(&outputs).map_err(storage)?, rev)
        }
        (None, None) => return Err(error(StatusCode::NOT_FOUND, "没有该运行")),
    };
    let body: Value = serde_json::from_str(&plan).map_err(storage)?;
    let steps = typed_steps(&body).ok_or_else(invalid)?;
    if steps.len() > 256 {
        return Err(invalid());
    }
    let roots = match body.get("roots") {
        None => vec![],
        Some(list) => list
            .as_array()
            .ok_or_else(invalid)?
            .iter()
            .map(Value::as_str)
            .collect::<Option<Vec<_>>>()
            .ok_or_else(invalid)?,
    };
    let order =
        compile_typed(&steps, &roots).map_err(|reason| error(StatusCode::BAD_REQUEST, reason))?;
    if pause
        .as_ref()
        .is_some_and(|v| !order.iter().any(|s| v == s))
    {
        return Err(invalid());
    }
    let mut docs = vec![];
    let mut ids = HashSet::new();
    if let Some(list) = body.get("docs") {
        for d in list.as_array().ok_or_else(invalid)? {
            super::doc_access(d).ok_or_else(invalid)?;
            let name = d["id"].as_str().ok_or_else(invalid)?;
            if name.trim().is_empty() || !ids.insert(name) {
                return Err(invalid());
            }
            docs.push((name, d["text"].as_str().ok_or_else(invalid)?));
        }
    }
    if outputs.len() != revision as usize
        || outputs.len() > order.len()
        || outputs.iter().zip(&order).any(|(o, s)| o["id"] != *s)
    {
        return Err(storage(()));
    }
    let mut ran = vec![];
    if outputs.last().is_none_or(|v| v["status"] == "done") {
        for next in order.iter().skip(outputs.len()) {
            let step = steps.iter().find(|s| s.id == *next).ok_or_else(invalid)?;
            let out = run_step(step, &docs).map_err(|_| invalid())?;
            outputs
                .push(json!({"id":out.id,"kind":out.kind,"status":out.status,"detail":out.detail}));
            let receipt = serde_json::to_string(&outputs).map_err(storage)?;
            if receipt.len() > 2 * 1024 * 1024 {
                return Err(error(StatusCode::PAYLOAD_TOO_LARGE, "输出超过 2 MiB"));
            }
            if !store
                .checkpoint_step(&id, &plan, &receipt, revision)
                .await
                .map_err(storage)?
            {
                return Err(conflict());
            }
            revision += 1;
            ran.push(next);
            if out.status != "done" || pause.as_ref().is_some_and(|v| v == next) {
                break;
            }
        }
    }
    let ok = outputs.last().is_some_and(|v| v["status"] == "done");
    let status = if !ok {
        "blocked"
    } else if outputs.len() == steps.len() {
        "done"
    } else {
        "paused"
    };
    Ok(Json(
        json!({"ok":ok,"id":id,"status":status,"steps":outputs,"ran":ran}),
    ))
}
