//! EvoSim 侧的本地适配器协议。只有可信服务配置可选择套接字。
use axum::{extract::State, http::StatusCode, response::IntoResponse, routing::post, Json, Router};
use evosim_actions::{check_interface_project, schedule_jobs, INTERFACE_FORMATS};
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Arc, time::Duration};
use tokio::sync::Mutex;
use tokio::time::timeout;

struct Bridge {
    path: Option<PathBuf>,
    queue: Mutex<()>,
}

pub fn router() -> Router {
    let path = std::env::var_os("EVOSIM_SPEC2AGENT_SOCKET")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute());
    Router::new()
        .route("/evolution/external", post(query))
        .route("/evolution/schedule", post(schedule))
        .route("/evolution/interfaces", post(interfaces))
        .with_state(Arc::new(Bridge {
            path,
            queue: Mutex::new(()),
        }))
}

#[derive(Debug, Clone, Copy)]
enum Failure {
    Invalid,
    Offline,
    Timeout,
    Upstream,
}

impl IntoResponse for Failure {
    fn into_response(self) -> axum::response::Response {
        let (status, reason) = match self {
            Self::Invalid => (StatusCode::BAD_REQUEST, "查询或任务参数不合法"),
            Self::Offline => (
                StatusCode::SERVICE_UNAVAILABLE,
                "spec2agent 适配器未配置或不可达",
            ),
            Self::Timeout => (StatusCode::GATEWAY_TIMEOUT, "spec2agent 超时，任务结果未知"),
            Self::Upstream => (StatusCode::BAD_GATEWAY, "spec2agent 调用失败或响应无效"),
        };
        (
            status,
            Json(json!({"ok":false,"remote":false,"hits":[],"error":reason})),
        )
            .into_response()
    }
}

impl Bridge {
    // 每次调用独立连接，一行请求、一行响应，限制读入量与等待时间。
    #[cfg(unix)]
    async fn call(&self, data: Value, seconds: u64) -> Result<Value, Failure> {
        use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
        use tokio::net::UnixStream;
        let path = self.path.as_ref().ok_or(Failure::Offline)?;
        timeout(Duration::from_secs(seconds), async {
            let mut stream = UnixStream::connect(path)
                .await
                .map_err(|_| Failure::Offline)?;
            let mut request = data.to_string();
            request.push('\n');
            stream
                .write_all(request.as_bytes())
                .await
                .map_err(|_| Failure::Upstream)?;
            let mut line = Vec::new();
            BufReader::new(stream.take(65537))
                .read_until(b'\n', &mut line)
                .await
                .map_err(|_| Failure::Upstream)?;
            if line.len() > 65536 || line.last() != Some(&b'\n') {
                return Err(Failure::Upstream);
            }
            serde_json::from_slice(&line).map_err(|_| Failure::Upstream)
        })
        .await
        .map_err(|_| Failure::Timeout)?
    }

    #[cfg(not(unix))]
    async fn call(&self, _: Value, _: u64) -> Result<Value, Failure> {
        Err(Failure::Offline)
    }
}

fn nonblank(value: &Value) -> bool {
    value.as_str().is_some_and(|s| !s.trim().is_empty())
}

fn validate_hits(reply: &Value) -> Result<Value, Failure> {
    if reply["ok"] != true || !matches!(reply["mode"].as_str(), Some("bm25" | "embed")) {
        return Err(Failure::Upstream);
    }
    let mut hits = Vec::new();
    for hit in reply["hits"].as_array().ok_or(Failure::Upstream)? {
        let citations = hit["citations"].as_array().ok_or(Failure::Upstream)?;
        if !nonblank(&hit["text"]) || citations.is_empty() || !citations.iter().all(nonblank) {
            return Err(Failure::Upstream);
        }
        hits.push(json!({"text":hit["text"],"citations":citations}));
    }
    let first = hits.first().map(|hit| &hit["citations"][0]);
    Ok(json!({"ok":true,"remote":true,"mode":reply["mode"],"citation":first,"hits":hits}))
}

async fn query(
    State(bridge): State<Arc<Bridge>>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, Failure> {
    let text = body["query"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 4096)
        .ok_or(Failure::Invalid)?;
    // 降级模式和引用只能来自适配器，不能由请求中的额度或在线标志决定。
    let reply = bridge.call(json!({"op":"query","query":text}), 10).await?;
    Ok(Json(validate_hits(&reply)?))
}

async fn schedule(
    State(bridge): State<Arc<Bridge>>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, Failure> {
    let commands: Vec<String> =
        serde_json::from_value(body["commands"].clone()).map_err(|_| Failure::Invalid)?;
    let jobs = schedule_jobs(&commands).map_err(|_| Failure::Invalid)?;
    let _guard = timeout(Duration::from_secs(30), bridge.queue.lock())
        .await
        .map_err(|_| Failure::Timeout)?;
    let mut callbacks = Vec::new();
    let mut ok = true;
    for (command, at) in jobs {
        let reply = bridge
            .call(json!({"op":"task","command":command}), 60)
            .await;
        let success = match reply.and_then(|value| value["ok"].as_bool().ok_or(Failure::Upstream)) {
            Ok(success) => success,
            Err(error) if callbacks.is_empty() => return Err(error),
            Err(_) => {
                callbacks.push(json!({"command":command,"at":at,"status":"unknown"}));
                ok = false;
                break;
            }
        };
        ok &= success;
        callbacks
            .push(json!({"command":command,"at":at,"status":if success {"done"} else {"failed"}}));
    }
    Ok(Json(json!({"ok":ok,"serial":true,"callbacks":callbacks})))
}

// 先由适配器报告其绑定项目的实际状态，再与普通任务共用串行队列。
async fn interfaces(
    State(bridge): State<Arc<Bridge>>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, Failure> {
    let blocked = |reason: &str| {
        Json(json!({
            "ok":false, "scheduled":false, "kept":[], "retries":0, "reason":reason
        }))
    };
    let kind = body["kind"].as_str().ok_or(Failure::Invalid)?;
    let running = match body.get("running") {
        None => true,
        Some(value) => value.as_bool().ok_or(Failure::Invalid)?,
    };
    if let Err(reason) = check_interface_project(kind, running) {
        return Ok(blocked(reason));
    }
    let _guard = timeout(Duration::from_secs(30), bridge.queue.lock())
        .await
        .map_err(|_| Failure::Timeout)?;
    let info = bridge.call(json!({"op":"inspect"}), 10).await?;
    if info["ok"] != true {
        return Err(Failure::Upstream);
    }
    if let Err(reason) = check_interface_project(
        info["kind"].as_str().ok_or(Failure::Upstream)?,
        info["running"].as_bool().ok_or(Failure::Upstream)?,
    ) {
        return Ok(blocked(reason));
    }
    if info["endpoints"].as_u64().ok_or(Failure::Upstream)? == 0 {
        return Ok(Json(
            json!({"ok":true,"scheduled":false,"kept":[],"retries":0,"reason":"项目没有接口"}),
        ));
    }
    let mut kept = Vec::new();
    let mut retries = 0;
    for format in INTERFACE_FORMATS {
        let mut retried = false;
        loop {
            let reply = bridge
                .call(json!({"op":"export","format":format}), 60)
                .await;
            let confirmed = reply
                .as_ref()
                .ok()
                .filter(|reply| reply["format"] == format)
                .and_then(|reply| reply["ok"].as_bool());
            match confirmed {
                Some(true) => {
                    kept.push(format);
                    break;
                }
                // 仅明确失败可重试。响应不确定时禁止重复触发写入。
                Some(false) if !retried => {
                    retried = true;
                    retries += 1;
                }
                _ => {
                    let reason = if confirmed.is_none() {
                        "导出结果未知"
                    } else {
                        "导出失败"
                    };
                    return Ok(Json(json!({"ok":false,"scheduled":true,"kept":kept,
                        "failedStep":format,"retries":retries,"reason":reason})));
                }
            }
        }
    }
    Ok(Json(
        json!({"ok":true,"scheduled":true,"kept":kept,"retries":retries,"failedStep":null}),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_missing_evidence_and_keeps_empty_result_empty() {
        for citations in [json!([]), json!([" "]), json!(["source", null])] {
            assert!(validate_hits(
                &json!({"ok":true,"mode":"bm25","hits":[{"text":"a","citations":citations}]})
            )
            .is_err());
        }
        let empty = validate_hits(&json!({"ok":true,"mode":"embed","hits":[]})).unwrap();
        assert!(empty["citation"].is_null());
        assert_eq!(empty["hits"], json!([]));
    }
}
