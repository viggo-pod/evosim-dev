//! Vector index. MemoryIndex stays in memory. LanceStore opens a LanceDB database.
//! GitHub Actions compiles Lance.

mod lance_store;

pub use lance_store::LanceStore;

/// Names a public LanceDB error type so the crate cannot be dropped.
/// This does not open a database.
pub fn lancedb_linked() -> &'static str {
    std::any::type_name::<lancedb::Error>()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IndexError {
    Empty,
    Dimension { expected: usize, got: usize },
    Store(String),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Hit {
    pub id: String,
    pub score: f32,
}

#[derive(Debug)]
struct Row {
    id: String,
    vector: Vec<f32>,
    deleted: bool,
}

#[derive(Debug)]
pub struct MemoryIndex {
    dim: Option<usize>,
    generation: u64,
    rows: Vec<Row>,
}

impl MemoryIndex {
    pub fn new() -> Self {
        Self { dim: None, generation: 0, rows: Vec::new() }
    }

    pub fn generation(&self) -> u64 {
        self.generation
    }

    pub fn len(&self) -> usize {
        self.rows.iter().filter(|row| !row.deleted).count()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn upsert(&mut self, id: &str, vector: &[f32]) -> Result<(), IndexError> {
        if id.is_empty() || vector.is_empty() {
            return Err(IndexError::Empty);
        }
        match self.dim {
            None => self.dim = Some(vector.len()),
            Some(expected) if expected != vector.len() => {
                return Err(IndexError::Dimension { expected, got: vector.len() });
            }
            Some(_) => {}
        }
        if let Some(row) = self.rows.iter_mut().find(|row| row.id == id) {
            row.vector = vector.to_vec();
            row.deleted = false;
        } else {
            self.rows.push(Row { id: id.to_string(), vector: vector.to_vec(), deleted: false });
        }
        self.generation += 1;
        Ok(())
    }

    pub fn delete(&mut self, id: &str) -> bool {
        let Some(row) = self.rows.iter_mut().find(|row| row.id == id && !row.deleted) else {
            return false;
        };
        row.deleted = true;
        self.generation += 1;
        true
    }

    pub fn search(&self, query: &[f32], k: usize) -> Result<Vec<Hit>, IndexError> {
        if k == 0 || self.rows.iter().all(|row| row.deleted) {
            return Ok(Vec::new());
        }
        let expected = self.dim.unwrap_or(0);
        if query.len() != expected {
            return Err(IndexError::Dimension { expected, got: query.len() });
        }
        let mut hits: Vec<Hit> = self
            .rows
            .iter()
            .filter(|row| !row.deleted)
            .map(|row| Hit { id: row.id.clone(), score: cosine(query, &row.vector) })
            .collect();
        hits.sort_by(|left, right| right.score.total_cmp(&left.score).then_with(|| left.id.cmp(&right.id)));
        hits.truncate(k);
        Ok(hits)
    }

    pub fn compact(&mut self) -> usize {
        let before = self.rows.len();
        self.rows.retain(|row| !row.deleted);
        let removed = before - self.rows.len();
        if removed > 0 {
            self.generation += 1;
        }
        removed
    }
}

impl Default for MemoryIndex {
    fn default() -> Self {
        Self::new()
    }
}

pub trait VectorIndex {
    fn upsert(&mut self, id: &str, vector: &[f32]) -> Result<(), IndexError>;
    fn search(&self, query: &[f32], k: usize) -> Result<Vec<Hit>, IndexError>;
}

impl VectorIndex for MemoryIndex {
    fn upsert(&mut self, id: &str, vector: &[f32]) -> Result<(), IndexError> {
        MemoryIndex::upsert(self, id, vector)
    }

    fn search(&self, query: &[f32], k: usize) -> Result<Vec<Hit>, IndexError> {
        MemoryIndex::search(self, query, k)
    }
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

const EMBEDDING_CACHE_CAP: usize = 500;
const EMBEDDING_CACHE_TTL_MS: u64 = 3_600_000;

#[derive(Debug)]
struct CachedEmbedding {
    key: String,
    vector: Vec<f32>,
    stored_ms: u64,
}

/// Query-embedding LRU: at most 500 entries, each valid for one hour.
#[derive(Debug)]
pub struct EmbeddingCache {
    entries: Vec<CachedEmbedding>,
}

impl EmbeddingCache {
    pub fn new() -> Self {
        Self { entries: Vec::new() }
    }

    pub fn remember(&mut self, key: &str, vector: &[f32], now_ms: u64) {
        if key.is_empty() || vector.is_empty() {
            return;
        }
        if let Some(entry) = self.entries.iter_mut().find(|entry| entry.key == key) {
            entry.vector = vector.to_vec();
            entry.stored_ms = now_ms;
            return;
        }
        if self.entries.len() >= EMBEDDING_CACHE_CAP {
            let oldest = self
                .entries
                .iter()
                .enumerate()
                .min_by(|(_, left), (_, right)| {
                    left.stored_ms.cmp(&right.stored_ms).then_with(|| left.key.cmp(&right.key))
                })
                .map(|(index, _)| index);
            if let Some(index) = oldest {
                self.entries.swap_remove(index);
            }
        }
        self.entries.push(CachedEmbedding {
            key: key.to_string(),
            vector: vector.to_vec(),
            stored_ms: now_ms,
        });
    }

    pub fn recall(&self, key: &str, now_ms: u64) -> Option<Vec<f32>> {
        let entry = self.entries.iter().find(|entry| entry.key == key)?;
        if now_ms.saturating_sub(entry.stored_ms) >= EMBEDDING_CACHE_TTL_MS {
            return None;
        }
        Some(entry.vector.clone())
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lancedb_crate_is_linked() {
        assert!(lancedb_linked().contains("lancedb"));
    }

    #[test]
    fn upsert_replaces_and_bumps_generation() {
        let mut index = MemoryIndex::new();
        assert_eq!(index.search(&[1.0, 0.0], 3).unwrap(), Vec::new());
        index.upsert("pay", &[1.0, 0.0]).unwrap();
        index.upsert("order", &[0.0, 1.0]).unwrap();
        index.upsert("pay", &[1.0, 0.0]).unwrap();
        assert_eq!(index.len(), 2);
        assert_eq!(index.generation(), 3);
        let hits = index.search(&[1.0, 0.0], 1).unwrap();
        assert_eq!(hits[0].id, "pay");
        assert!((hits[0].score - 1.0).abs() < 1e-6);
        assert_eq!(index.upsert("pay", &[1.0]), Err(IndexError::Dimension { expected: 2, got: 1 }));
        assert_eq!(index.upsert("", &[1.0, 0.0]), Err(IndexError::Empty));
    }

    #[test]
    fn delete_hides_a_row_until_compact() {
        let mut index = MemoryIndex::new();
        index.upsert("a", &[1.0, 0.0]).unwrap();
        index.upsert("b", &[0.2, 0.8]).unwrap();
        assert!(index.delete("a"));
        assert!(!index.delete("a"));
        let hits = index.search(&[1.0, 0.0], 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "b");
        assert_eq!(index.compact(), 1);
        assert!(index.is_empty() == false);
        assert_eq!(index.len(), 1);
    }

    #[test]
    fn embedding_cache_expires_at_ttl_and_ignores_empty() {
        let mut cache = EmbeddingCache::new();
        assert_eq!(cache.len(), 0);
        cache.remember("", &[1.0], 1_000);
        cache.remember("q", &[], 1_000);
        assert_eq!(cache.len(), 0);
        cache.remember("q", &[0.5, 1.5], 1_000);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.recall("q", 1_000 + 3_600_000 - 1), Some(vec![0.5, 1.5]));
        assert_eq!(cache.recall("q", 1_000 + 3_600_000), None);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.recall("missing", 1_000), None);
    }

    #[test]
    fn embedding_cache_refresh_replaces_vector_and_stored_time() {
        let mut cache = EmbeddingCache::new();
        cache.remember("q", &[1.0], 0);
        cache.remember("q", &[2.0, 3.0], 2_000_000);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.recall("q", 3_600_000), Some(vec![2.0, 3.0]));
        assert_eq!(cache.recall("q", 2_000_000 + 3_600_000 - 1), Some(vec![2.0, 3.0]));
        assert_eq!(cache.recall("q", 2_000_000 + 3_600_000), None);
        cache.remember("q", &[], 9_000_000);
        cache.remember("", &[9.0], 9_000_000);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.recall("q", 2_000_000 + 3_600_000), None);
    }

    #[test]
    fn embedding_cache_evicts_oldest_of_500() {
        let mut cache = EmbeddingCache::new();
        for i in 0..500 {
            cache.remember(&format!("k{i:04}"), &[i as f32], 1_000 + i as u64);
        }
        assert_eq!(cache.len(), 500);
        cache.remember("k0000", &[9.0], 5_000);
        assert_eq!(cache.len(), 500);
        cache.remember("fresh", &[7.0], 5_001);
        assert_eq!(cache.len(), 500);
        assert_eq!(cache.recall("k0001", 5_001), None);
        assert_eq!(cache.recall("k0000", 5_001), Some(vec![9.0]));
        assert_eq!(cache.recall("k0002", 5_001), Some(vec![2.0]));
        assert_eq!(cache.recall("fresh", 5_001), Some(vec![7.0]));

        let mut tied = EmbeddingCache::new();
        for i in 0..500 {
            tied.remember(&format!("b{i:04}"), &[1.0], 42);
        }
        tied.remember("a-new", &[4.0], 42);
        assert_eq!(tied.len(), 500);
        assert_eq!(tied.recall("b0000", 42), None);
        assert_eq!(tied.recall("b0001", 42), Some(vec![1.0]));
        assert_eq!(tied.recall("a-new", 42), Some(vec![4.0]));
    }
}
