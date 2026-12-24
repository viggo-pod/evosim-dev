//! JSON Canvas 1.0 import, validation, and atomic publish.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

mod layout;

pub use layout::{layout_editable, pick_engine, place, LAYOUTS};

pub const MAX_CANVAS_BYTES: usize = 32 * 1024 * 1024;
const SAFE_INT: i64 = (1_i64 << 53) - 1;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Relation {
    pub id: String,
    pub target_id: String,
    pub label: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GraphObject {
    pub id: String,
    pub title: String,
    pub x: i64,
    pub y: i64,
    pub relations: Vec<Relation>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ImportedCanvas {
    pub ids: Vec<String>,
    pub extensions: Value,
}

pub fn to_canvas(objects: &[GraphObject], extensions: Value) -> Value {
    let nodes = objects
        .iter()
        .map(|object| {
            serde_json::json!({
                "id": object.id,
                "type": "text",
                "text": object.title,
                "x": object.x,
                "y": object.y,
                "width": 0,
                "height": 0,
            })
        })
        .collect::<Vec<_>>();
    let mut edges = Vec::new();
    for object in objects {
        for relation in &object.relations {
            let mut edge = serde_json::json!({
                "id": relation.id,
                "fromNode": object.id,
                "toNode": relation.target_id,
            });
            if let Some(label) = &relation.label {
                edge["label"] = Value::String(label.clone());
            }
            edges.push(edge);
        }
    }
    serde_json::json!({
        "nodes": nodes,
        "edges": edges,
        "extensions": extensions,
    })
}

pub fn import_canvas(raw: &str) -> Result<ImportedCanvas, String> {
    import_canvas_limited(raw, raw.len())
}

pub fn import_canvas_limited(raw: &str, byte_len: usize) -> Result<ImportedCanvas, String> {
    if byte_len > MAX_CANVAS_BYTES {
        return Err("超过 32 MiB".to_string());
    }
    let value: Value = serde_json::from_str(raw).map_err(|_| "文档不合法".to_string())?;
    let document = value.as_object().ok_or_else(|| "文档不合法".to_string())?;
    let nodes = document.get("nodes").and_then(Value::as_array).ok_or_else(|| "文档不合法".to_string())?;
    let edges = match document.get("edges") {
        None => Vec::new(),
        Some(value) => value.as_array().cloned().ok_or_else(|| "文档不合法".to_string())?,
    };
    let extensions = match document.get("extensions") {
        None => Value::Object(Map::new()),
        Some(value) if value.is_object() => value.clone(),
        Some(_) => return Err("文档不合法".to_string()),
    };

    let mut node_ids = HashSet::new();
    let mut all_ids = HashSet::new();
    let mut ids = Vec::new();
    let mut node_values = Vec::new();
    for node in nodes {
        let node = node.as_object().ok_or_else(|| "文档不合法".to_string())?;
        let id = node.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()).ok_or_else(|| "文档不合法".to_string())?;
        if !all_ids.insert(id.to_string()) {
            return Err("重复 id".to_string());
        }
        node_ids.insert(id.to_string());
        ids.push(id.to_string());
        node_values.push(node);
    }
    for edge in &edges {
        let edge = edge.as_object().ok_or_else(|| "文档不合法".to_string())?;
        let id = edge.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()).ok_or_else(|| "文档不合法".to_string())?;
        if !all_ids.insert(id.to_string()) {
            return Err("重复 id".to_string());
        }
    }
    for edge in &edges {
        let edge = edge.as_object().ok_or_else(|| "文档不合法".to_string())?;
        let from = edge.get("fromNode").and_then(Value::as_str).unwrap_or("");
        let to = edge.get("toNode").and_then(Value::as_str).unwrap_or("");
        if !node_ids.contains(from) || !node_ids.contains(to) {
            return Err("边端点不存在".to_string());
        }
    }

    let mut membership: HashMap<String, String> = HashMap::new();
    for node in &node_values {
        if node.get("type").and_then(Value::as_str) != Some("group") || !node.contains_key("children") {
            continue;
        }
        let group_id = node.get("id").and_then(Value::as_str).ok_or_else(|| "文档不合法".to_string())?;
        let children = node.get("children").and_then(Value::as_array).ok_or_else(|| "文档不合法".to_string())?;
        for child in children {
            let child = child.as_str().ok_or_else(|| "文档不合法".to_string())?;
            if let Some(owner) = membership.get(child) {
                if owner != group_id {
                    return Err("分组归属冲突".to_string());
                }
            }
            membership.insert(child.to_string(), group_id.to_string());
        }
    }

    for node in &node_values {
        for field in ["x", "y", "width", "height"] {
            let Some(value) = node.get(field) else { continue };
            if !is_safe_integer(value) {
                return Err("坐标不是安全整数".to_string());
            }
        }
        if node.get("type").and_then(Value::as_str) == Some("file") {
            let file = node.get("file").and_then(Value::as_str).unwrap_or("");
            if !is_managed_asset(file) {
                return Err("资源路径不合法".to_string());
            }
        }
    }

    Ok(ImportedCanvas { ids, extensions })
}

pub fn publish_canvas(dir: &Path, body: &str, fail: bool) -> Result<PathBuf, String> {
    let published = dir.join("graph.canvas");
    let temporary = dir.join(".graph.canvas.tmp");
    if fail {
        let _ = fs::write(&temporary, body);
        let _ = fs::remove_file(&temporary);
        return Err("导出已回滚".to_string());
    }
    fs::write(&temporary, body).map_err(|error| error.to_string())?;
    fs::rename(&temporary, &published).map_err(|error| error.to_string())?;
    Ok(published)
}

fn is_safe_integer(value: &Value) -> bool {
    let Some(number) = value.as_i64() else { return false };
    (-SAFE_INT..=SAFE_INT).contains(&number)
}

fn is_managed_asset(path: &str) -> bool {
    let Some(name) = path.strip_prefix("assets/") else { return false };
    !name.is_empty() && !name.contains('/') && !name.contains('\\')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_keeps_extensions_and_rejects_a_bad_document() {
        let objects = vec![
            GraphObject {
                id: "pay".into(),
                title: "支付".into(),
                x: 10,
                y: 20,
                relations: vec![Relation { id: "e1".into(), target_id: "order".into(), label: Some("依赖".into()) }],
            },
            GraphObject { id: "order".into(), title: "订单".into(), x: 0, y: 0, relations: Vec::new() },
        ];
        let raw = to_canvas(&objects, serde_json::json!({"theme": "light"})).to_string();
        let imported = import_canvas(&raw).unwrap();
        assert_eq!(imported.ids, vec!["pay", "order"]);
        assert_eq!(imported.extensions["theme"], "light");
        assert_eq!(import_canvas_limited("{}", MAX_CANVAS_BYTES + 1).unwrap_err(), "超过 32 MiB");
        assert_eq!(import_canvas(r#"{"nodes":[{"id":"a"},{"id":"a"}]}"#).unwrap_err(), "重复 id");
        assert_eq!(
            import_canvas(r#"{"nodes":[{"id":"a"}],"edges":[{"id":"e","fromNode":"a","toNode":"missing"}]}"#).unwrap_err(),
            "边端点不存在"
        );
    }

    #[test]
    fn rejects_split_groups_bad_coordinates_and_asset_paths() {
        let conflict = r#"{"nodes":[
            {"id":"g1","type":"group","children":["a"]},
            {"id":"g2","type":"group","children":["a"]},
            {"id":"a","type":"text"}
        ]}"#;
        assert_eq!(import_canvas(conflict).unwrap_err(), "分组归属冲突");
        assert_eq!(import_canvas(r#"{"nodes":[{"id":"a","width":1.5}]}"#).unwrap_err(), "坐标不是安全整数");
        assert_eq!(import_canvas(r#"{"nodes":[{"id":"a","type":"file","file":"notes/a.png"}]}"#).unwrap_err(), "资源路径不合法");
        assert!(import_canvas(r#"{"nodes":[{"id":"a","type":"file","file":"assets/a.png","x":1}]}"#).is_ok());
    }

    #[test]
    fn a_failed_publish_does_not_leave_the_canvas() {
        let dir = std::env::temp_dir().join(format!("evosim-canvas-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(publish_canvas(&dir, "{}", true).unwrap_err(), "导出已回滚");
        assert!(!dir.join("graph.canvas").exists());
        let path = publish_canvas(&dir, "{\"nodes\":[]}", false).unwrap();
        assert_eq!(path, dir.join("graph.canvas"));
        assert!(!dir.join(".graph.canvas.tmp").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
