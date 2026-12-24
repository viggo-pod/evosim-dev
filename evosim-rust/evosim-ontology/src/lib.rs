//! Adapted from Knovum object types (MIT, Copyright (c) 2026 Zan, commit d9e0bf1): schema and cardinality only, no Tauri.

pub const RELATION_KINDS: [&str; 10] = [
    "related",
    "depends-on",
    "implements",
    "cites",
    "part-of",
    "derived-from",
    "same-as",
    "contradicts",
    "supports",
    "supersedes",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Cardinality {
    OneToOne,
    OneToMany,
    ZeroToMany,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OntologyObject {
    pub id: String,
    pub object_type: String,
    pub domain: String,
    pub title: String,
    pub properties: Vec<(String, String)>,
    pub relations: Vec<(String, String)>,
    pub source_path: Option<String>,
    pub integrity_hash: Option<String>,
    pub access: String,
}

struct TypeDef {
    domain: &'static str,
    name: &'static str,
    enums: &'static [(&'static str, &'static [&'static str])],
    relations: &'static [(&'static str, Cardinality)],
}

pub struct SchemaRegistry {
    types: Vec<TypeDef>,
}

impl SchemaRegistry {
    pub fn standard() -> Self {
        Self {
            types: vec![
                TypeDef {
                    domain: "document",
                    name: "Document",
                    enums: &[("status", &["draft", "active"])],
                    relations: &[("depends-on", Cardinality::ZeroToMany)],
                },
                TypeDef {
                    domain: "document",
                    name: "spec",
                    enums: &[("status", &["draft", "active"])],
                    relations: &[("depends-on", Cardinality::ZeroToMany)],
                },
                TypeDef {
                    domain: "code",
                    name: "module",
                    enums: &[],
                    relations: &[("implements", Cardinality::OneToOne)],
                },
                TypeDef {
                    domain: "design",
                    name: "screen",
                    enums: &[],
                    relations: &[],
                },
            ],
        }
    }
}

pub fn validate(
    registry: &SchemaRegistry,
    object: &OntologyObject,
    existing_edges: &[(String, String, String)],
) -> Result<(), String> {
    if !registry.types.iter().any(|item| item.domain == object.domain) {
        return Err("域不存在".to_string());
    }
    let Some(def) = registry.types.iter().find(|item| item.domain == object.domain && item.name == object.object_type) else {
        return Err("类型不存在".to_string());
    };
    if object.title.trim().is_empty() {
        return Err("缺少必填字段".to_string());
    }
    for (name, value) in &object.properties {
        if let Some((_, allowed)) = def.enums.iter().find(|(key, _)| *key == name) {
            if !allowed.contains(&value.as_str()) {
                return Err("枚举值非法".to_string());
            }
        }
    }
    for (kind, _) in &object.relations {
        if !RELATION_KINDS.contains(&kind.as_str()) {
            return Err("关系类型不存在".to_string());
        }
    }
    for (_, kind, _) in existing_edges {
        if !RELATION_KINDS.contains(&kind.as_str()) {
            return Err("关系类型不存在".to_string());
        }
    }
    for (kind, cardinality) in def.relations {
        if *cardinality != Cardinality::OneToOne {
            continue;
        }
        let mut count = existing_edges.iter().filter(|(from, edge, _)| from == &object.id && edge == kind).count();
        count += object.relations.iter().filter(|(edge, _)| edge == kind).count();
        if count > 1 {
            return Err("基数违规".to_string());
        }
    }
    Ok(())
}

pub fn eval_computed(expr: &str, values: &[i64]) -> Result<i64, String> {
    if expr != "sum" {
        return Err("表达式不支持".to_string());
    }
    Ok(values.iter().sum())
}

/// Validates `instance` against a JSON Schema document. Invalid input is an error.
pub fn validate_min_json_schema(
    schema: &serde_json::Value,
    instance: &serde_json::Value,
) -> Result<(), String> {
    jsonschema::validate(schema, instance).map_err(|err| err.to_string())
}

pub fn has_cycle(edges: &[(String, String)]) -> bool {
    fn visit(node: &str, edges: &[(String, String)], stack: &mut Vec<String>) -> bool {
        if stack.iter().any(|item| item == node) {
            return true;
        }
        stack.push(node.to_string());
        for (from, to) in edges {
            if from == node && visit(to, edges, stack) {
                return true;
            }
        }
        stack.pop();
        false
    }
    let mut nodes = Vec::new();
    for (from, to) in edges {
        if !nodes.iter().any(|item: &String| item == from) {
            nodes.push(from.clone());
        }
        if !nodes.iter().any(|item: &String| item == to) {
            nodes.push(to.clone());
        }
    }
    nodes.iter().any(|node| visit(node, edges, &mut Vec::new()))
}

pub fn to_rdf(object: &OntologyObject) -> String {
    format!(
        "<rdf:RDF xmlns:evosim=\"https://evosim.dev/ontology#\"><evosim:Object evosim:id=\"{}\" evosim:type=\"{}\" evosim:domain=\"{}\" evosim:title=\"{}\" evosim:access=\"{}\" evosim:source=\"{}\" evosim:hash=\"{}\"/></rdf:RDF>",
        xml(object.id.as_str()),
        xml(object.object_type.as_str()),
        xml(object.domain.as_str()),
        xml(object.title.as_str()),
        xml(object.access.as_str()),
        xml(object.source_path.as_deref().unwrap_or("")),
        xml(object.integrity_hash.as_deref().unwrap_or(""))
    )
}

pub fn from_rdf(xml_text: &str) -> Result<OntologyObject, String> {
    if !xml_text.contains("<evosim:Object ") {
        return Err("无法解析".to_string());
    }
    Ok(OntologyObject {
        id: attr(xml_text, "evosim:id")?,
        object_type: attr(xml_text, "evosim:type")?,
        domain: attr(xml_text, "evosim:domain")?,
        title: attr(xml_text, "evosim:title")?,
        access: attr(xml_text, "evosim:access")?,
        source_path: attr(xml_text, "evosim:source").ok().filter(|value| !value.is_empty()),
        integrity_hash: attr(xml_text, "evosim:hash").ok().filter(|value| !value.is_empty()),
        properties: Vec::new(),
        relations: Vec::new(),
    })
}

pub fn upgrade_node_index(json: &str) -> Result<OntologyObject, String> {
    let id = json_str(json, "id").ok_or("对象缺少标识")?;
    let object_type = json_str(json, "objectType").or_else(|| json_str(json, "type")).unwrap_or_else(|| "Document".to_string());
    let domain = json_str(json, "domain").unwrap_or_else(|| "document".to_string());
    let title = json_str(json, "title").unwrap_or_default();
    Ok(OntologyObject {
        id,
        object_type,
        domain,
        title,
        properties: Vec::new(),
        relations: Vec::new(),
        source_path: json_str(json, "sourcePath"),
        integrity_hash: json_str(json, "integrityHash"),
        access: json_str(json, "access").unwrap_or_else(|| "internal".to_string()),
    })
}

fn entity(name: &str) -> String {
    let mut value = String::from("&");
    value.push_str(name);
    value.push(';');
    value
}

fn xml(value: &str) -> String {
    let mut out = String::new();
    for ch in value.chars() {
        match ch {
            '&' => out.push_str(&entity("amp")),
            '"' => out.push_str(&entity("quot")),
            '<' => out.push_str(&entity("lt")),
            _ => out.push(ch),
        }
    }
    out
}

fn attr(xml_text: &str, name: &str) -> Result<String, String> {
    let pattern = format!("{name}=\"");
    let Some(start) = xml_text.find(&pattern) else { return Err("无法解析".to_string()) };
    let rest = &xml_text[start + pattern.len()..];
    let Some(end) = rest.find('"') else { return Err("无法解析".to_string()) };
    let raw = rest[..end].to_string();
    Ok(raw.replace(&entity("lt"), "<").replace(&entity("quot"), "\"").replace(&entity("amp"), "&"))
}

fn json_str(json: &str, key: &str) -> Option<String> {
    let pattern = format!("\"{key}\"");
    let start = json.find(&pattern)? + pattern.len();
    let rest = json[start..].trim_start();
    let rest = rest.strip_prefix(':')?.trim_start();
    let rest = rest.strip_prefix('"')?;
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(title: &str) -> OntologyObject {
        OntologyObject {
            id: "pay".into(),
            object_type: "spec".into(),
            domain: "document".into(),
            title: title.into(),
            properties: Vec::new(),
            relations: Vec::new(),
            source_path: Some("gdd/pay.md".into()),
            integrity_hash: Some("abc".into()),
            access: "internal".into(),
        }
    }

    #[test]
    fn missing_title_bad_enum_and_cardinality_are_rejected() {
        let registry = SchemaRegistry::standard();
        assert_eq!(validate(&registry, &spec(""), &[]).unwrap_err(), "缺少必填字段");
        let mut object = spec("支付");
        object.properties.push(("status".into(), "nope".into()));
        assert_eq!(validate(&registry, &object, &[]).unwrap_err(), "枚举值非法");
        object.properties.clear();
        object.object_type = "module".into();
        object.domain = "code".into();
        object.relations.push(("implements".into(), "spec-1".into()));
        let edges = vec![("pay".into(), "implements".into(), "spec-0".into())];
        assert_eq!(validate(&registry, &object, &edges).unwrap_err(), "基数违规");
    }

    #[test]
    fn cycles_rdf_upgrade_and_computed_expressions() {
        assert!(!has_cycle(&[("a".into(), "b".into())]));
        assert!(has_cycle(&[("a".into(), "a".into())]));
        assert!(has_cycle(&[("a".into(), "b".into()), ("b".into(), "a".into())]));
        let object = spec("支付");
        let parsed = from_rdf(&to_rdf(&object)).unwrap();
        assert_eq!(parsed.id, "pay");
        assert_eq!(parsed.title, "支付");
        assert_eq!(parsed.access, "internal");
        assert_eq!(parsed.integrity_hash.as_deref(), Some("abc"));
        let once = upgrade_node_index(r#"{"id":"pay","type":"spec","title":"支付"}"#).unwrap();
        let twice = upgrade_node_index(r#"{"id":"pay","objectType":"spec","title":"支付"}"#).unwrap();
        assert_eq!(once.id, twice.id);
        assert_eq!(once.object_type, twice.object_type);
        assert_eq!(once.title, twice.title);
        assert_eq!(upgrade_node_index("{}").unwrap_err(), "对象缺少标识");
        assert_eq!(eval_computed("sum", &[2, 3]).unwrap(), 5);
        assert_eq!(eval_computed("avg", &[]).unwrap_err(), "表达式不支持");
        assert_eq!(from_rdf("nope").unwrap_err(), "无法解析");
    }

    #[test]
    fn min_json_schema_rejects_invalid_input() {
        let schema = serde_json::json!({
            "type": "object",
            "required": ["id"],
            "properties": { "id": { "type": "string" } }
        });
        assert!(validate_min_json_schema(&schema, &serde_json::json!({"id": "pay"})).is_ok());
        let err = validate_min_json_schema(&schema, &serde_json::json!({})).unwrap_err();
        assert!(!err.is_empty());
        assert!(validate_min_json_schema(&schema, &serde_json::json!("pay")).is_err());
    }
}
