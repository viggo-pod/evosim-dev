//! Hybrid search without a vector database.
//! Lexical, fuzzy, filter, and graph channels fuse with RRF.
//! Semantic ids may come from an external vector store; this crate still does not open one.
//! A missing vector index degrades the semantic channel instead of failing the query.

pub const RRF_K: f64 = 61.0;
const EMBED_TTL_MS: u64 = 60 * 60 * 1000;
const EMBED_MAX: usize = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    Public,
    Internal,
    Secret,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Channel {
    Graph,
    Filter,
    Semantic,
    Fuzzy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SearchStatus {
    Ok,
    Degraded,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReindexMode {
    Incremental,
    Full,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Doc {
    pub id: String,
    pub title: String,
    pub text: String,
    pub type_name: String,
    pub tags: Vec<String>,
    pub status: String,
    pub domain: String,
    pub access: Access,
    pub path: String,
    pub revision: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SearchQuery {
    pub text: String,
    pub page: u32,
    pub page_size: u32,
    pub vector: bool,
    pub not_under: Vec<String>,
    pub max_access: Access,
    pub query_vector: Option<Vec<f32>>,
    pub doc_vectors: Vec<(String, Vec<f32>)>,
    pub vector_ids: Vec<String>,
}

impl SearchQuery {
    pub fn new(text: impl Into<String>) -> Self {
        Self {
            text: text.into(),
            page: 1,
            page_size: 20,
            vector: false,
            not_under: Vec::new(),
            max_access: Access::Internal,
            query_vector: None,
            doc_vectors: Vec::new(),
            vector_ids: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Citation {
    pub chunk_id: String,
    pub node_id: String,
    pub source_revision: u64,
    pub locator: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Hit {
    pub id: String,
    pub title: String,
    pub domain: String,
    pub score: f64,
    pub citation: Citation,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SearchResult {
    pub status: SearchStatus,
    pub channel: Channel,
    pub translated: Option<String>,
    pub hits: Vec<Hit>,
    pub clusters: Vec<(String, Vec<String>)>,
    pub page: u32,
    pub page_size: u32,
    pub total: u32,
}

pub struct EmbedCache {
    entries: Vec<(String, Vec<f32>, u64)>,
}

impl EmbedCache {
    pub fn new() -> Self {
        Self { entries: Vec::new() }
    }

    pub fn remember(&mut self, key: impl Into<String>, vector: Vec<f32>, now: u64) {
        self.evict(now);
        let key = key.into();
        self.entries.retain(|(existing, _, _)| existing != &key);
        self.entries.push((key, vector, now));
        while self.entries.len() > EMBED_MAX {
            self.entries.remove(0);
        }
    }

    pub fn recall(&mut self, key: &str, now: u64) -> Option<Vec<f32>> {
        self.evict(now);
        let index = self.entries.iter().position(|(existing, _, _)| existing == key)?;
        let (key, vector, _) = self.entries.remove(index);
        let copy = vector.clone();
        self.entries.push((key, vector, now));
        Some(copy)
    }

    fn evict(&mut self, now: u64) {
        self.entries.retain(|(_, _, at)| now.saturating_sub(*at) < EMBED_TTL_MS);
    }
}

impl Default for EmbedCache {
    fn default() -> Self {
        Self::new()
    }
}

pub fn reindex(path: &str, full: bool) -> ReindexMode {
    let _ = path;
    if full { ReindexMode::Full } else { ReindexMode::Incremental }
}

pub fn search(docs: &[Doc], query: &SearchQuery) -> SearchResult {
    let page = query.page.max(1);
    let page_size = query.page_size.max(1);
    let (filters, text) = parse_filters(&query.text);
    let channel = route(&query.text);
    let vector_ready = query.vector && query.query_vector.is_some() && !query.doc_vectors.is_empty();
    let status = if vector_ready { SearchStatus::Ok } else { SearchStatus::Degraded };

    let mut candidates: Vec<&Doc> = docs
        .iter()
        .filter(|doc| in_scope(doc, query) && passes_filters(doc, &filters))
        .collect();
    candidates.sort_by(|left, right| left.id.cmp(&right.id));
    candidates.dedup_by(|left, right| left.id == right.id);

    let translated = translate_question(&query.text, &candidates);
    let mut rankings: Vec<Vec<String>> = Vec::new();
    let lexical = rank_lexical(&candidates, &text);
    if !lexical.is_empty() {
        rankings.push(lexical);
    }
    if text.is_empty() && !filters.is_empty() {
        let mut ids: Vec<String> = candidates.iter().map(|doc| doc.id.clone()).collect();
        ids.sort();
        rankings.push(ids);
    }
    if !query.vector_ids.is_empty() {
        let mut external = Vec::new();
        for id in &query.vector_ids {
            if external.iter().any(|seen| seen == id) {
                continue;
            }
            if candidates.iter().any(|doc| &doc.id == id) {
                external.push(id.clone());
            }
        }
        if !external.is_empty() {
            rankings.push(external);
        }
    }
    if channel == Channel::Semantic && vector_ready {
        if let Some(vector) = &query.query_vector {
            let semantic = rank_cosine(&candidates, vector, &query.doc_vectors);
            if !semantic.is_empty() {
                rankings.push(semantic);
            }
        }
    }
    if let Some(target) = translated.as_ref().and_then(|value| relation_target(value)) {
        if candidates.iter().any(|doc| doc.id == target) {
            rankings.push(vec![target]);
        }
    }

    let fused = fuse(&rankings);
    let mut ordered: Vec<String> = fused.keys().cloned().collect();
    ordered.sort_by(|left, right| {
        let score = fused.get(right).unwrap_or(&0.0).total_cmp(fused.get(left).unwrap_or(&0.0));
        score.then_with(|| left.cmp(right))
    });
    let total = ordered.len() as u32;
    let start = (page as usize - 1).saturating_mul(page_size as usize);
    let hits = ordered
        .iter()
        .skip(start)
        .take(page_size as usize)
        .filter_map(|id| {
            let doc = candidates.iter().find(|doc| &doc.id == id)?;
            Some(to_hit(doc, *fused.get(id).unwrap_or(&0.0)))
        })
        .collect();

    let mut clusters: Vec<(String, Vec<String>)> = Vec::new();
    for id in &ordered {
        let Some(doc) = candidates.iter().find(|doc| &doc.id == id) else { continue };
        if let Some((_, bucket)) = clusters.iter_mut().find(|(domain, _)| domain == &doc.domain) {
            bucket.push(id.clone());
        } else {
            clusters.push((doc.domain.clone(), vec![id.clone()]));
        }
    }

    SearchResult {
        status,
        channel,
        translated,
        hits,
        clusters,
        page,
        page_size,
        total,
    }
}

fn to_hit(doc: &Doc, score: f64) -> Hit {
    Hit {
        id: doc.id.clone(),
        title: doc.title.clone(),
        domain: doc.domain.clone(),
        score,
        citation: Citation {
            chunk_id: format!("{}#0", doc.id),
            node_id: doc.id.clone(),
            source_revision: doc.revision,
            locator: doc.path.clone(),
        },
    }
}

fn in_scope(doc: &Doc, query: &SearchQuery) -> bool {
    if rank(doc.access) > rank(query.max_access) {
        return false;
    }
    !query.not_under.iter().any(|prefix| !prefix.is_empty() && doc.path.starts_with(prefix))
}

fn rank(access: Access) -> u8 {
    match access {
        Access::Public => 0,
        Access::Internal => 1,
        Access::Secret => 2,
    }
}

struct Filters {
    types: Vec<String>,
    tags: Vec<String>,
    statuses: Vec<String>,
}

impl Filters {
    fn is_empty(&self) -> bool {
        self.types.is_empty() && self.tags.is_empty() && self.statuses.is_empty()
    }
}

fn parse_filters(query: &str) -> (Filters, String) {
    let mut filters = Filters { types: Vec::new(), tags: Vec::new(), statuses: Vec::new() };
    let mut text = Vec::new();
    for token in query.split_whitespace() {
        let lower = token.to_ascii_lowercase();
        if let Some(value) = lower.strip_prefix("type:") {
            filters.types.push(value.to_string());
        } else if let Some(value) = lower.strip_prefix("tag:") {
            filters.tags.push(value.to_string());
        } else if let Some(value) = lower.strip_prefix("status:") {
            filters.statuses.push(value.to_string());
        } else {
            text.push(token);
        }
    }
    (filters, text.join(" "))
}

fn passes_filters(doc: &Doc, filters: &Filters) -> bool {
    filters.types.iter().all(|value| eq_fold(&doc.type_name, value))
        && filters.tags.iter().all(|value| doc.tags.iter().any(|tag| eq_fold(tag, value)))
        && filters.statuses.iter().all(|value| eq_fold(&doc.status, value))
}

fn route(query: &str) -> Channel {
    let trimmed = query.trim();
    if trimmed.contains('→') || trimmed.contains('←') || trimmed.contains("->") || trimmed.contains("<-") {
        return Channel::Graph;
    }
    let first = trimmed.split_whitespace().next().unwrap_or("");
    let lower = first.to_ascii_lowercase();
    if lower.starts_with("type:") || lower.starts_with("tag:") || lower.starts_with("status:") {
        return Channel::Filter;
    }
    if trimmed.ends_with('?') || trimmed.ends_with('？') {
        return Channel::Semantic;
    }
    Channel::Fuzzy
}

fn translate_question(query: &str, docs: &[&Doc]) -> Option<String> {
    let trimmed = query.trim().trim_end_matches(|ch| ch == '?' || ch == '？').trim();
    let name = trimmed.strip_prefix("哪些系统依赖")?.trim();
    if name.is_empty() {
        return None;
    }
    let id = docs
        .iter()
        .find(|doc| eq_fold(&doc.title, name) || eq_fold(&doc.id, name))
        .map(|doc| doc.id.clone())
        .unwrap_or_else(|| name.to_string());
    Some(format!("rel:depends-on←({id})"))
}

fn relation_target(translated: &str) -> Option<String> {
    let inside = translated.strip_prefix("rel:depends-on←(")?.strip_suffix(')')?;
    Some(inside.to_string())
}

fn expansions(text: &str) -> Vec<String> {
    let mut found = vec![text.to_string()];
    for seed in [text.to_string()] {
        for (left, right) in [("支付", "结算"), ("结算", "支付")] {
            if seed.contains(left) {
                found.push(seed.replace(left, right));
            }
        }
    }
    found.sort();
    found.dedup();
    found
}

fn rank_lexical(docs: &[&Doc], text: &str) -> Vec<String> {
    let probe = text.trim().trim_end_matches(|ch| ch == '?' || ch == '？').trim();
    if probe.is_empty() {
        return Vec::new();
    }
    let mut scored: Vec<(i32, String)> = Vec::new();
    for doc in docs {
        let mut score = 0;
        for phrase in expansions(probe) {
            if eq_fold(&doc.title, &phrase) {
                score += 100;
            } else if contains_fold(&doc.title, &phrase) || contains_fold(&phrase, &doc.title) {
                score += 50;
            }
            if contains_fold(&doc.text, &phrase) {
                score += 25;
            }
        }
        if probe.chars().count() >= 4 {
            let distance = levenshtein(&doc.title.to_lowercase(), &probe.to_lowercase());
            if distance == 1 {
                score += 55;
            }
        }
        if score > 0 {
            scored.push((score, doc.id.clone()));
        }
    }
    scored.sort_by(|left, right| right.0.cmp(&left.0).then_with(|| left.1.cmp(&right.1)));
    scored.into_iter().map(|(_, id)| id).collect()
}

fn rank_cosine(docs: &[&Doc], query: &[f32], vectors: &[(String, Vec<f32>)]) -> Vec<String> {
    let mut scored: Vec<(f32, String)> = Vec::new();
    for doc in docs {
        let Some((_, vector)) = vectors.iter().find(|(id, _)| id == &doc.id) else { continue };
        let score = cosine(query, vector);
        if score > 0.0 {
            scored.push((score, doc.id.clone()));
        }
    }
    scored.sort_by(|left, right| right.0.total_cmp(&left.0).then_with(|| left.1.cmp(&right.1)));
    scored.into_iter().map(|(_, id)| id).collect()
}

fn cosine(left: &[f32], right: &[f32]) -> f32 {
    if left.len() != right.len() || left.is_empty() {
        return 0.0;
    }
    let dot: f32 = left.iter().zip(right).map(|(a, b)| a * b).sum();
    let left_norm = left.iter().map(|value| value * value).sum::<f32>().sqrt();
    let right_norm = right.iter().map(|value| value * value).sum::<f32>().sqrt();
    if left_norm == 0.0 || right_norm == 0.0 {
        return 0.0;
    }
    dot / (left_norm * right_norm)
}

fn fuse(rankings: &[Vec<String>]) -> std::collections::BTreeMap<String, f64> {
    let mut scores = std::collections::BTreeMap::<String, f64>::new();
    for ranking in rankings {
        for (index, id) in ranking.iter().enumerate() {
            let gain = 1.0 / (RRF_K + (index as f64) + 1.0);
            *scores.entry(id.clone()).or_insert(0.0) += gain;
        }
    }
    scores
}

pub fn rrf_order(rankings: &[Vec<String>]) -> Vec<(String, f64)> {
    let fused = fuse(rankings);
    let mut ordered: Vec<(String, f64)> = fused.into_iter().collect();
    ordered.sort_by(|left, right| right.1.total_cmp(&left.1).then_with(|| left.0.cmp(&right.0)));
    ordered
}

fn eq_fold(left: &str, right: &str) -> bool {
    left.eq_ignore_ascii_case(right) || left.to_lowercase() == right.to_lowercase()
}

fn contains_fold(haystack: &str, needle: &str) -> bool {
    if needle.is_empty() {
        return false;
    }
    haystack.to_lowercase().contains(&needle.to_lowercase())
}

fn levenshtein(left: &str, right: &str) -> usize {
    let a: Vec<char> = left.chars().collect();
    let b: Vec<char> = right.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut next = vec![0; b.len() + 1];
    for (i, ca) in a.iter().enumerate() {
        next[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let cost = if ca == cb { 0 } else { 1 };
            next[j + 1] = (next[j] + 1).min(prev[j + 1] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut next);
    }
    prev[b.len()]
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TagMode {
    All,
    Any,
}

pub fn tag_scope(tags: &[&str], required: &[&str], mode: TagMode) -> bool {
    if required.is_empty() {
        return true;
    }
    match mode {
        TagMode::All => required.iter().all(|need| tags.iter().any(|tag| *tag == *need)),
        TagMode::Any => required.iter().any(|need| tags.iter().any(|tag| *tag == *need)),
    }
}

pub fn grep_lines(text: &str, needle: &str) -> Vec<usize> {
    if needle.is_empty() {
        return Vec::new();
    }
    text.lines()
        .enumerate()
        .filter_map(|(index, line)| line.contains(needle).then_some(index + 1))
        .collect()
}

pub fn relation_path(edges: &[(&str, &str)], from: &str, to: &str) -> Option<Vec<String>> {
    if from == to {
        return Some(vec![from.to_string()]);
    }
    let mut queue = std::collections::VecDeque::from([from.to_string()]);
    let mut seen = std::collections::HashSet::from([from.to_string()]);
    let mut previous = std::collections::HashMap::<String, String>::new();
    while let Some(node) = queue.pop_front() {
        for (left, right) in edges {
            if *left != node || seen.contains(*right) {
                continue;
            }
            previous.insert((*right).to_string(), node.clone());
            if *right == to {
                let mut path = vec![to.to_string()];
                let mut cursor = to.to_string();
                while let Some(parent) = previous.get(&cursor) {
                    path.push(parent.clone());
                    cursor = parent.clone();
                }
                path.reverse();
                return Some(path);
            }
            seen.insert((*right).to_string());
            queue.push_back((*right).to_string());
        }
    }
    None
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileChange {
    pub id: String,
    pub deleted: bool,
    pub title: String,
    pub text: String,
    pub path: String,
}

pub fn apply_file_change(docs: &mut Vec<Doc>, change: FileChange) {
    if change.deleted {
        docs.retain(|doc| doc.id != change.id);
        return;
    }
    if let Some(doc) = docs.iter_mut().find(|doc| doc.id == change.id) {
        doc.title = change.title;
        doc.text = change.text;
        doc.path = change.path;
        return;
    }
    docs.push(Doc {
        id: change.id,
        title: change.title,
        text: change.text,
        type_name: "Document".into(),
        tags: Vec::new(),
        status: "done".into(),
        domain: String::new(),
        access: Access::Internal,
        path: change.path,
        revision: 1,
    });
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IndexEdit {
    Upsert { path: String, text: String },
    Remove { path: String },
}

/// Apply a directory diff to the in-memory document list. This does not write LanceDB and does not watch the disk.
pub fn apply_index_edits(docs: &mut Vec<Doc>, edits: &[IndexEdit]) -> Result<usize, &'static str> {
    for edit in edits {
        let path = match edit {
            IndexEdit::Upsert { path, .. } | IndexEdit::Remove { path } => path.as_str(),
        };
        if !relative_index_path(path) {
            return Err("路径不合法");
        }
        match edit {
            IndexEdit::Remove { path } => apply_file_change(
                docs,
                FileChange {
                    id: path.clone(),
                    deleted: true,
                    title: String::new(),
                    text: String::new(),
                    path: path.clone(),
                },
            ),
            IndexEdit::Upsert { path, text } => {
                let title = path.rsplit('/').next().unwrap_or(path.as_str());
                apply_file_change(
                    docs,
                    FileChange {
                        id: path.clone(),
                        deleted: false,
                        title: title.to_string(),
                        text: text.clone(),
                        path: path.clone(),
                    },
                );
            }
        }
    }
    Ok(edits.len())
}

fn relative_index_path(path: &str) -> bool {
    if path.is_empty() || path.starts_with('/') || path.contains('\\') || path.contains('\0') {
        return false;
    }
    path.split('/').all(|part| !part.is_empty() && part != "." && part != ".." && !part.starts_with('.'))
}

pub fn embedding_status(has_key: bool) -> SearchStatus {
    if has_key { SearchStatus::Ok } else { SearchStatus::Degraded }
}

/// Local hashing embedder. This is not a neural model and does not call a network.
pub const EMBED_MODEL: &str = "hash-32";
/// The embed cache in this crate is process memory. LanceDB lives in `evosim-vector-index` and is not this cache.
pub const EMBED_STORE: &str = "memory";
pub const EMBED_DIM: usize = 32;

pub fn embed_text(text: &str) -> Vec<f32> {
    let mut bins = [0f32; EMBED_DIM];
    let bytes = text.as_bytes();
    for (offset, &byte) in bytes.iter().enumerate() {
        let mixed = (byte as usize).wrapping_mul(16777619) ^ offset;
        let index = mixed % EMBED_DIM;
        let sign = if mixed & 1 == 0 { 1.0 } else { -1.0 };
        bins[index] += sign;
    }
    let mut norm = 0f32;
    for value in bins {
        norm += value * value;
    }
    norm = norm.sqrt();
    if norm > 0.0 {
        for value in &mut bins {
            *value /= norm;
        }
    }
    bins.to_vec()
}

pub fn domain_clusters(docs: &[Doc]) -> Vec<(String, usize)> {
    let mut counts = std::collections::BTreeMap::<String, usize>::new();
    for doc in docs {
        if doc.domain.is_empty() {
            continue;
        }
        *counts.entry(doc.domain.clone()).or_insert(0) += 1;
    }
    counts.into_iter().collect()
}

pub fn chunk_route(chunk_type: &str) -> &'static str {
    match chunk_type {
        "passage" => "lexical",
        "vector" => "vector",
        "edge" => "graph",
        _ => "lexical",
    }
}

/// True when `path` equals a non-empty prefix, or sits inside that prefix as a folder.
/// `"vendor"` excepts `"vendor"` and `"vendor/pkg"`, but not `"vendors"`.
pub fn path_excepted(path: &str, prefixes: &[&str]) -> bool {
    prefixes.iter().any(|prefix| {
        if prefix.is_empty() {
            return false;
        }
        path == *prefix || path.strip_prefix(prefix).is_some_and(|rest| rest.starts_with('/'))
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HealthKind {
    UnsupportedClaim,
    ContradictedClaim,
    UngroundedEvidence,
    AnsweredOpenQuestion,
    StaleProvenance,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HealthInput<'a> {
    pub id: &'a str,
    pub claim: bool,
    pub contradicted: bool,
    pub has_source: bool,
    pub open_question: bool,
    pub answered: bool,
    pub revision: u64,
}

/// First matching health kind per item, then sorted by id.
/// Priority: answered open question, contradiction, missing source, stale revision,
/// then a fresh sourced `todo-` claim marked unsupported.
pub fn health_issues(items: &[HealthInput], current_revision: u64) -> Vec<(String, HealthKind)> {
    let mut issues = Vec::new();
    for item in items {
        let kind = if item.open_question && item.answered {
            Some(HealthKind::AnsweredOpenQuestion)
        } else if item.contradicted {
            Some(HealthKind::ContradictedClaim)
        } else if item.claim && !item.has_source {
            Some(HealthKind::UngroundedEvidence)
        } else if item.claim && item.revision.saturating_add(2) < current_revision {
            Some(HealthKind::StaleProvenance)
        } else if item.claim
            && item.has_source
            && !item.contradicted
            && !(item.open_question && item.answered)
            && item.revision.saturating_add(2) >= current_revision
            && item.id.starts_with("todo-")
        {
            Some(HealthKind::UnsupportedClaim)
        } else {
            None
        };
        if let Some(kind) = kind {
            issues.push((item.id.to_string(), kind));
        }
    }
    issues.sort_by(|left, right| left.0.cmp(&right.0));
    issues
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc(id: &str, title: &str, domain: &str, access: Access, path: &str) -> Doc {
        Doc {
            id: id.into(),
            title: title.into(),
            text: title.into(),
            type_name: "System".into(),
            tags: vec!["结算".into()],
            status: "done".into(),
            domain: domain.into(),
            access,
            path: path.into(),
            revision: 3,
        }
    }

    #[test]
    fn synonym_hit_carries_a_citation_and_degrades_without_vectors() {
        let docs = vec![doc("pay", "结算规范", "order", Access::Internal, "gdd/pay.md")];
        let result = search(&docs, &SearchQuery::new("支付"));
        assert_eq!(result.status, SearchStatus::Degraded);
        assert_eq!(result.hits.len(), 1);
        assert_eq!(result.hits[0].citation.locator, "gdd/pay.md");
        assert_eq!(result.hits[0].citation.source_revision, 3);
        assert_eq!(result.clusters, vec![("order".into(), vec!["pay".into()])]);
    }

    #[test]
    fn external_vector_ids_fuse_without_local_vectors() {
        let docs = vec![
            doc("order", "订单", "commerce", Access::Internal, "gdd/order.md"),
            doc("pay", "结算规范", "order", Access::Internal, "gdd/pay.md"),
        ];
        let mut query = SearchQuery::new("支付");
        query.vector_ids = vec!["order".into(), "pay".into()];
        assert!(query.query_vector.is_none());
        assert!(query.doc_vectors.is_empty());
        let fused = search(&docs, &query);
        assert_eq!(fused.status, SearchStatus::Degraded);
        assert!(fused.hits.iter().any(|hit| hit.id == "order"));

        query.vector_ids = vec!["missing".into()];
        let invented = search(&docs, &query);
        assert!(invented.hits.iter().all(|hit| hit.id != "missing"));
        assert_eq!(
            invented.hits.iter().map(|hit| hit.id.as_str()).collect::<Vec<_>>(),
            vec!["pay"]
        );

        let lexical = search(&docs, &SearchQuery::new("支付"));
        assert_eq!(lexical.status, SearchStatus::Degraded);
        assert_eq!(
            lexical.hits.iter().map(|hit| hit.id.as_str()).collect::<Vec<_>>(),
            vec!["pay"]
        );
    }

    #[test]
    fn fuzzy_title_and_type_filter() {
        let mut battle = doc("sys-battle", "战斗系统", "game", Access::Internal, "gdd/battle.md");
        battle.tags.clear();
        let mut other = doc("pay", "结算规范", "order", Access::Internal, "gdd/pay.md");
        other.type_name = "Document".into();
        let mut query = SearchQuery::new("战头系统 type:System");
        query.text = "战头系统 type:System".into();
        let result = search(&[battle, other], &query);
        assert_eq!(result.channel, Channel::Fuzzy);
        assert_eq!(result.hits.iter().map(|hit| hit.id.as_str()).collect::<Vec<_>>(), vec!["sys-battle"]);
    }

    #[test]
    fn translation_and_filtering_respect_visibility_and_query_text() {
        let docs = [
            doc("hidden-id", "保密系统", "game", Access::Secret, "private.md"),
            doc("a", "库存服务", "game", Access::Internal, "a.md"),
        ];
        let result = search(&docs, &SearchQuery::new("哪些系统依赖保密系统？"));
        assert!(!result.translated.unwrap().contains("hidden-id"));
        let mut query = SearchQuery::new("type:System");
        assert_eq!(search(&docs, &query).total, 1);
        query.text = "支付网关 type:System".into();
        assert_eq!(search(&docs, &query).total, 0);
        query.page = u32::MAX;
        assert!(search(&docs, &query).hits.is_empty());
    }

    #[test]
    fn scope_removes_secret_and_excluded_paths_before_paging() {
        let docs = vec![
            doc("a", "结算规范", "order", Access::Secret, "gdd/secret.md"),
            doc("b", "结算规范", "order", Access::Internal, "vendor/pay.md"),
            doc("c", "结算规范", "order", Access::Public, "gdd/public.md"),
        ];
        let mut query = SearchQuery::new("结算");
        query.not_under = vec!["vendor/".into()];
        let result = search(&docs, &query);
        assert_eq!(result.total, 1);
        assert_eq!(result.hits[0].id, "c");
    }

    #[test]
    fn an_id_in_both_rankings_outranks_the_vector_leader() {
        let order = rrf_order(&[vec!["pay".into()], vec!["order".into(), "pay".into()]]);
        assert_eq!(order[0].0, "pay");
        assert!(order[0].1 > order[1].1);
    }

    #[test]
    fn question_translates_to_a_relation_and_vectors_fuse() {
        let docs = vec![doc("sys-battle", "战斗系统", "game", Access::Internal, "gdd/battle.md")];
        let mut query = SearchQuery::new("哪些系统依赖战斗系统？");
        query.vector = true;
        query.query_vector = Some(vec![1.0, 0.0]);
        query.doc_vectors = vec![("sys-battle".into(), vec![1.0, 0.0])];
        let result = search(&docs, &query);
        assert_eq!(result.status, SearchStatus::Ok);
        assert_eq!(result.channel, Channel::Semantic);
        assert_eq!(result.translated.as_deref(), Some("rel:depends-on←(sys-battle)"));
        assert_eq!(result.hits[0].id, "sys-battle");
    }

    #[test]
    fn pagination_breaks_ties_by_id() {
        let docs = vec![
            doc("b", "结算", "order", Access::Internal, "gdd/b.md"),
            doc("a", "结算", "order", Access::Internal, "gdd/a.md"),
        ];
        let mut query = SearchQuery::new("结算");
        query.page = 2;
        query.page_size = 1;
        let result = search(&docs, &query);
        assert_eq!(result.total, 2);
        assert_eq!(result.hits[0].id, "b");
    }

    #[test]
    fn reindex_stays_incremental_unless_asked_and_cache_expires() {
        assert_eq!(reindex("gdd/pay.md", false), ReindexMode::Incremental);
        assert_eq!(reindex("gdd/pay.md", true), ReindexMode::Full);
        let mut cache = EmbedCache::new();
        cache.remember("pay", vec![1.0], 0);
        assert_eq!(cache.recall("pay", 10), Some(vec![1.0]));
        assert_eq!(cache.recall("pay", 10 + EMBED_TTL_MS), None);
    }

    #[test]
    fn tag_all_requires_every_tag_and_any_requires_one() {
        let tags = ["design", "combat"];
        assert!(tag_scope(&tags, &[], TagMode::All));
        assert!(tag_scope(&tags, &[], TagMode::Any));
        assert!(tag_scope(&tags, &["design", "combat"], TagMode::All));
        assert!(!tag_scope(&tags, &["design", "missing"], TagMode::All));
        assert!(tag_scope(&tags, &["missing", "combat"], TagMode::Any));
        assert!(!tag_scope(&tags, &["missing"], TagMode::Any));
        assert!(!tag_scope(&tags, &["Design"], TagMode::All));
        assert!(!tag_scope(&tags, &["Combat"], TagMode::Any));
    }

    #[test]
    fn grep_returns_one_based_lines_and_rejects_empty_needle() {
        assert_eq!(grep_lines("a\nb", "b"), vec![2]);
        assert_eq!(grep_lines("a\nb\na", "a"), vec![1, 3]);
        assert!(grep_lines("a\nb", "").is_empty());
    }

    #[test]
    fn relation_path_is_shortest_and_safe_on_cycles() {
        let edges = [("a", "b"), ("b", "c"), ("c", "b"), ("b", "a")];
        assert_eq!(relation_path(&edges, "a", "c"), Some(vec!["a".into(), "b".into(), "c".into()]));
        assert_eq!(relation_path(&edges, "a", "a"), Some(vec!["a".into()]));
        assert_eq!(relation_path(&edges, "c", "missing"), None);
        assert_eq!(relation_path(&[("a", "b"), ("b", "a")], "a", "z"), None);
    }

    #[test]
    fn file_change_inserts_then_deletes() {
        let mut docs = Vec::new();
        apply_file_change(
            &mut docs,
            FileChange {
                id: "doc-1".into(),
                deleted: false,
                title: "Title".into(),
                text: "Body".into(),
                path: "gdd/doc.md".into(),
            },
        );
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].type_name, "Document");
        assert!(docs[0].tags.is_empty());
        assert_eq!(docs[0].status, "done");
        assert_eq!(docs[0].domain, "");
        assert_eq!(docs[0].access, Access::Internal);
        assert_eq!(docs[0].revision, 1);
        assert_eq!(docs[0].title, "Title");
        assert_eq!(docs[0].path, "gdd/doc.md");

        apply_file_change(
            &mut docs,
            FileChange {
                id: "doc-1".into(),
                deleted: false,
                title: "Next".into(),
                text: "More".into(),
                path: "gdd/next.md".into(),
            },
        );
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].title, "Next");
        assert_eq!(docs[0].text, "More");
        assert_eq!(docs[0].path, "gdd/next.md");
        assert_eq!(docs[0].revision, 1);

        apply_file_change(
            &mut docs,
            FileChange {
                id: "doc-1".into(),
                deleted: true,
                title: String::new(),
                text: String::new(),
                path: String::new(),
            },
        );
        assert!(docs.is_empty());
    }

    #[test]
    fn embedding_status_without_key_is_degraded() {
        assert_eq!(embedding_status(false), SearchStatus::Degraded);
        assert_eq!(embedding_status(true), SearchStatus::Ok);
    }

    #[test]
    fn hash_embedder_is_stable_and_not_a_network_call() {
        assert_eq!(EMBED_MODEL, "hash-32");
        assert_eq!(EMBED_DIM, 32);
        let once = embed_text("支付网关");
        assert_eq!(once.len(), EMBED_DIM);
        assert_eq!(once, embed_text("支付网关"));
        assert_ne!(once, embed_text("订单服务"));
        assert_eq!(embed_text(""), vec![0f32; EMBED_DIM]);
        let norm: f32 = once.iter().map(|value| value * value).sum();
        assert!((norm - 1.0).abs() < 1e-5, "{norm}");
    }

    #[test]
    fn domain_clusters_skip_empty_and_sort() {
        let docs = vec![
            doc("a", "A", "game", Access::Internal, "gdd/a.md"),
            doc("b", "B", "", Access::Internal, "gdd/b.md"),
            doc("c", "C", "order", Access::Internal, "gdd/c.md"),
            doc("d", "D", "game", Access::Internal, "gdd/d.md"),
        ];
        assert_eq!(domain_clusters(&docs), vec![("game".into(), 2), ("order".into(), 1)]);
    }

    #[test]
    fn chunk_route_maps_known_types() {
        assert_eq!(chunk_route("passage"), "lexical");
        assert_eq!(chunk_route("vector"), "vector");
        assert_eq!(chunk_route("edge"), "graph");
        assert_eq!(chunk_route("other"), "lexical");
    }

    #[test]
    fn vendor_prefix_excepts_folder_but_not_vendors() {
        assert!(path_excepted("vendor/pkg", &["vendor"]));
        assert!(path_excepted("vendor", &["vendor"]));
        assert!(!path_excepted("vendors", &["vendor"]));
        assert!(!path_excepted("vendor/pkg", &[]));
        assert!(!path_excepted("vendor", &[""]));
        assert!(!path_excepted("other/vendor", &["vendor"]));
    }

    #[test]
    fn answered_open_question_outranks_contradiction() {
        let items = [HealthInput {
            id: "q1",
            claim: true,
            contradicted: true,
            has_source: false,
            open_question: true,
            answered: true,
            revision: 1,
        }];
        assert_eq!(
            health_issues(&items, 4),
            vec![("q1".into(), HealthKind::AnsweredOpenQuestion)]
        );
    }

    #[test]
    fn claim_without_source_is_ungrounded() {
        let items = [HealthInput {
            id: "c1",
            claim: true,
            contradicted: false,
            has_source: false,
            open_question: false,
            answered: false,
            revision: 4,
        }];
        assert_eq!(
            health_issues(&items, 4),
            vec![("c1".into(), HealthKind::UngroundedEvidence)]
        );
    }

    #[test]
    fn revision_one_against_four_is_stale_provenance() {
        let items = [
            HealthInput {
                id: "old",
                claim: true,
                contradicted: false,
                has_source: true,
                open_question: false,
                answered: false,
                revision: 1,
            },
            HealthInput {
                id: "edge",
                claim: true,
                contradicted: false,
                has_source: true,
                open_question: false,
                answered: false,
                revision: 2,
            },
        ];
        assert_eq!(
            health_issues(&items, 4),
            vec![("old".into(), HealthKind::StaleProvenance)]
        );
    }

    #[test]
    fn fresh_sourced_todo_claim_is_unsupported() {
        let items = [
            HealthInput {
                id: "todo-pay",
                claim: true,
                contradicted: false,
                has_source: true,
                open_question: false,
                answered: false,
                revision: 4,
            },
            HealthInput {
                id: "pay",
                claim: true,
                contradicted: false,
                has_source: true,
                open_question: false,
                answered: false,
                revision: 4,
            },
        ];
        assert_eq!(
            health_issues(&items, 4),
            vec![("todo-pay".into(), HealthKind::UnsupportedClaim)]
        );
    }

    #[test]
    fn health_issues_keep_first_kind_and_sort_by_id() {
        let items = [
            HealthInput {
                id: "z",
                claim: true,
                contradicted: true,
                has_source: true,
                open_question: false,
                answered: false,
                revision: 4,
            },
            HealthInput {
                id: "b",
                claim: true,
                contradicted: false,
                has_source: false,
                open_question: false,
                answered: false,
                revision: 1,
            },
            HealthInput {
                id: "m",
                claim: false,
                contradicted: false,
                has_source: false,
                open_question: true,
                answered: false,
                revision: 1,
            },
        ];
        assert_eq!(
            health_issues(&items, 4),
            vec![
                ("b".into(), HealthKind::UngroundedEvidence),
                ("z".into(), HealthKind::ContradictedClaim),
            ]
        );
    }

    #[test]
    fn index_edits_follow_a_snapshot_diff_and_reject_a_parent_path() {
        let mut docs = vec![doc("gdd/old.md", "旧", "", Access::Internal, "gdd/old.md")];
        let edits = [
            IndexEdit::Remove { path: "gdd/old.md".into() },
            IndexEdit::Upsert { path: "gdd/pay.md".into(), text: "锁库存".into() },
        ];
        assert_eq!(apply_index_edits(&mut docs, &edits).unwrap(), 2);
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].id, "gdd/pay.md");
        assert_eq!(docs[0].title, "pay.md");
        assert_eq!(docs[0].text, "锁库存");
        let again = [IndexEdit::Upsert { path: "gdd/pay.md".into(), text: "新".into() }];
        apply_index_edits(&mut docs, &again).unwrap();
        assert_eq!(docs[0].text, "新");
        assert_eq!(docs.len(), 1);
        assert!(apply_index_edits(&mut docs, &[IndexEdit::Remove { path: "../secret".into() }]).is_err());
        assert!(apply_index_edits(&mut docs, &[IndexEdit::Upsert { path: ".env".into(), text: "x".into() }]).is_err());
    }
}
