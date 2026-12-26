//! 单用户本地项目。目录只由服务启动配置决定，不接受请求方传入路径。
use axum::{extract::State, http::StatusCode, routing::post, Json, Router};
use evosim_content_id::{identity_from_bytes, sha256_hex};
use evosim_fs_guard::project::{scan, IndexDir, Stamp};
use evosim_search::{embed_text, search, Access, Doc, EmbedCache, SearchQuery};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, RwLock},
    time::{Duration, Instant},
};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Node {
    path: String,
    id: String,
    title: String,
    sampled_hash: String,
    integrity_hash: String,
}
struct Entry {
    node: Node,
    stamp: Stamp,
    text: String,
    vector: Vec<f32>,
}
struct View {
    graph: Value,
    docs: Vec<Doc>,
    vectors: Vec<(String, Vec<f32>)>,
    changed: usize,
}
type Shared = Arc<RwLock<Option<Arc<View>>>>;
#[derive(Clone)]
struct Project {
    view: Shared,
    cache: Arc<Mutex<EmbedCache>>,
    start: Instant,
}
struct Worker {
    root: PathBuf,
    index: IndexDir,
    previous: Vec<Node>,
    files: BTreeMap<String, Arc<Entry>>,
}

fn links<'a>(path: &str, text: &'a str) -> impl Iterator<Item = String> + 'a {
    let area = path.split('/').next().unwrap().to_string();
    text.split("](").skip(1).filter_map(move |part| {
        let target = part.split_once(')')?.0.split('#').next()?;
        if let Some(t) = target.strip_prefix("../") {
            return Some(t.to_owned());
        }
        Some(format!("{area}/{}", target.trim_start_matches("./")))
    })
}
impl Worker {
    fn refresh(&mut self, force: bool) -> io::Result<Option<View>> {
        let mut files = BTreeMap::new();
        let mut bytes = 0;
        let mut pending = Vec::new();
        scan(&self.root, |file| {
            bytes += file.stamp.4;
            if bytes > 32 * 1024 * 1024 || files.len() + pending.len() >= 5000 {
                return Err(io::Error::other("项目超过 5000 个文件或 32 MiB"));
            }
            if let Some(old) = self.files.get(&file.path).filter(|x| x.stamp == file.stamp) {
                files.insert(file.path, old.clone());
            } else {
                let path = file.path.clone();
                let stamp = file.stamp;
                let text = file.text()?;
                if !text.is_empty() {
                    pending.push((path, stamp, text));
                }
            }
            Ok(())
        })?;
        if !force && pending.is_empty() && files.len() == self.files.len() {
            return Ok(None);
        }
        let paths: HashSet<_> = files
            .keys()
            .cloned()
            .chain(pending.iter().map(|p| p.0.clone()))
            .collect();
        let by_path: HashMap<_, _> = self
            .previous
            .iter()
            .map(|n| (n.path.as_str(), n.id.as_str()))
            .collect();
        let mut missing = HashMap::new();
        for n in &self.previous {
            if !paths.contains(&n.path) {
                missing
                    .entry(&n.integrity_hash)
                    .and_modify(|v| *v = None)
                    .or_insert(Some(&n.id));
            }
        }
        let mut ids: HashSet<_> = self.previous.iter().map(|n| n.id.clone()).collect();
        let mut changed = pending.len();
        let mut additions = HashMap::new();
        let mut candidates = vec![];
        for (path, stamp, text) in pending {
            let hash = identity_from_bytes(&path, text.as_bytes())
                .map_err(|_| io::Error::other("内容标识失败"))?;
            if !by_path.contains_key(path.as_str()) {
                *additions.entry(hash.integrity_hash.clone()).or_insert(0) += 1;
            }
            candidates.push((path, stamp, text, hash));
        }
        for (path, stamp, text, hash) in candidates {
            let moved = missing
                .get(&hash.integrity_hash)
                .copied()
                .flatten()
                .filter(|_| additions.get(&hash.integrity_hash) == Some(&1));
            let id = if let Some(id) = by_path.get(path.as_str()) {
                id.to_string()
            } else if let Some(id) = moved {
                id.clone()
            } else {
                let mut key = sha256_hex(path.as_bytes());
                while !ids.insert(key.clone()) {
                    key = sha256_hex(key.as_bytes())
                }
                key
            };
            let title = text
                .lines()
                .find_map(|l| {
                    l.strip_prefix("# ")
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                })
                .unwrap_or(&path)
                .chars()
                .take(160)
                .collect();
            let node = Node {
                path: path.clone(),
                id,
                title,
                sampled_hash: hash.sampled_hash,
                integrity_hash: hash.integrity_hash,
            };
            let vector = embed_text(&text);
            files.insert(
                path,
                Arc::new(Entry {
                    node,
                    stamp,
                    text,
                    vector,
                }),
            );
        }
        let nodes: Vec<_> = files.values().map(|e| e.node.clone()).collect();
        let mut edges = vec![];
        let mut docs = vec![];
        let mut vectors = vec![];
        for (path, e) in &files {
            let n = &e.node;
            if force || !self.files.get(path).is_some_and(|old| Arc::ptr_eq(old, e)) {
                self.index.write(
                    &n.id,
                    &serde_json::to_vec(&json!({"node":n,"text":e.text}))?,
                )?;
            }
            let mut seen = HashSet::new();
            for target in links(path, &e.text).filter_map(|p| files.get(&p)) {
                if target.node.id != n.id && seen.insert(&target.node.id) {
                    if edges.len() >= 20000 {
                        return Err(io::Error::other("项目关系超过 20000 条"));
                    }
                    edges.push(json!({"id":format!("{}-{}",n.id,target.node.id),"from":n.id,"to":target.node.id}));
                }
            }
            let domain = path.split('/').next().unwrap().to_string();
            docs.push(Doc {
                id: n.id.clone(),
                title: n.title.clone(),
                text: e.text.clone(),
                type_name: "Module".into(),
                tags: vec![domain.clone()],
                status: "done".into(),
                domain,
                access: Access::Internal,
                path: path.clone(),
                revision: 1,
            });
            vectors.push((n.id.clone(), e.vector.clone()));
        }
        let retained: HashSet<_> = nodes.iter().map(|n| &n.id).collect();
        for old in &self.previous {
            if !retained.contains(&old.id) {
                self.index.remove_node(&old.id)?;
                changed += 1;
            }
        }
        self.index.write("edges", &serde_json::to_vec(&edges)?)?;
        self.index
            .write("node-index", &serde_json::to_vec(&nodes)?)?;
        let graph = json!({"nodes":nodes,"edges":edges,"recommended":if nodes.len()>=1000{"catalog"}else if edges.is_empty(){"hierarchy"}else{"mindmap"}});
        self.previous = nodes;
        self.files = files;
        Ok(Some(View {
            graph,
            docs,
            vectors,
            changed,
        }))
    }
}
impl Project {
    fn read(&self) -> Result<Arc<View>, StatusCode> {
        self.view
            .read()
            .unwrap()
            .clone()
            .ok_or(StatusCode::SERVICE_UNAVAILABLE)
    }
}
async fn graph(State(p): State<Project>) -> Result<Json<Value>, StatusCode> {
    Ok(Json(p.read()?.graph.clone()))
}
async fn query(
    State(p): State<Project>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let text = body["text"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 4096)
        .ok_or(StatusCode::BAD_REQUEST)?;
    let view = p.read()?;
    let mut q = SearchQuery::new(text);
    let mut hit = false;
    if text.ends_with(['?', '？']) {
        let now = p.start.elapsed().as_millis() as u64;
        let mut cache = p.cache.lock().unwrap();
        let saved = cache.recall(text, now);
        hit = saved.is_some();
        q.query_vector = Some(saved.unwrap_or_else(|| {
            let v = embed_text(text.trim_end_matches(['?', '？']));
            cache.remember(text, v.clone(), now);
            v
        }));
        q.vector = true;
        q.doc_vectors = view.vectors.clone();
    }
    let result = tokio::task::spawn_blocking(move || {
        let r = search(&view.docs, &q);
        let hits: Vec<_> = r
            .hits
            .iter()
            .map(|h| json!({"id":h.id,"locator":h.citation.locator}))
            .collect();
        json!({"cacheHit":hit,"model":"hash-32","total":r.total,"hits":hits,"changed":view.changed})
    })
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(Json(result))
}
pub fn router() -> io::Result<Router> {
    let Some(root) = std::env::var_os("EVOSIM_PROJECT_ROOT") else {
        return Ok(Router::new());
    };
    let root = Path::new(&root).canonicalize()?;
    let dest = PathBuf::from(
        std::env::var_os("EVOSIM_PROJECT_INDEX")
            .ok_or(io::Error::other("请配置 EVOSIM_PROJECT_INDEX"))?,
    );
    if !dest.is_absolute() || !root.is_dir() {
        return Err(io::Error::other("项目目录配置不合法"));
    }
    let index = IndexDir::open(dest)?;
    let previous: Vec<Node> = serde_json::from_slice(&index.read_index()?)?;
    let mut ids = HashSet::new();
    if previous.iter().any(|n| {
        n.id.len() != 64 || !n.id.bytes().all(|v| v.is_ascii_hexdigit()) || !ids.insert(&n.id)
    }) {
        return Err(io::Error::other("索引包含无效或重复节点标识"));
    }
    let mut worker = Worker {
        root,
        index,
        previous,
        files: BTreeMap::new(),
    };
    let view = Arc::new(RwLock::new(worker.refresh(true)?.map(Arc::new)));
    let project = Project {
        view: view.clone(),
        cache: Default::default(),
        start: Instant::now(),
    };
    let weak = Arc::downgrade(&view);
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(500));
        let Some(view) = weak.upgrade() else { break };
        let force = view.read().unwrap().is_none();
        match worker.refresh(force) {
            Ok(Some(next)) => *view.write().unwrap() = Some(Arc::new(next)),
            Ok(None) => {}
            Err(e) => {
                if !force {
                    eprintln!("暂停项目索引 {e}");
                }
                *view.write().unwrap() = None;
            }
        }
    });
    Ok(Router::new()
        .route("/project/graph", post(graph))
        .route("/project/search", post(query))
        .with_state(project))
}
