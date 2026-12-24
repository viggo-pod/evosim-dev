//! In-memory vector index. LanceDB is not linked; this is the behavior a backend must match.

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IndexError {
    Empty,
    Dimension { expected: usize, got: usize },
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

#[cfg(test)]
mod tests {
    use super::*;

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
}
