//! Thin HTTP shell. It listens only after the MCP bind policy allows the address.

use axum::extract::Json;
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Router, response::IntoResponse};
use evosim_mcp_gateway::{bind_address, GateError};
use evosim_search::{search, Access, Doc, SearchQuery, SearchStatus};
use serde_json::{json, Value};

pub fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/search", post(search_docs))
        .route("/bind", post(check_bind))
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
}
