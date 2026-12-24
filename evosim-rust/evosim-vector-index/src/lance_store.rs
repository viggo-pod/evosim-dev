use std::path::Path;
use std::sync::Arc;

use futures::TryStreamExt;
use lancedb::arrow::arrow_array::types::Float32Type;
use lancedb::arrow::arrow_array::{
    Array, FixedSizeListArray, Float32Array, RecordBatch, RecordBatchIterator, RecordBatchReader,
    StringArray,
};
use lancedb::arrow::arrow_schema::{ArrowError, DataType, Field, Schema};
use lancedb::query::{ExecutableQuery, QueryBase};
use lancedb::{Connection, DistanceType};

const TABLE: &str = "vectors";

pub struct LanceStore {
    db: Connection,
}

impl LanceStore {
    pub async fn open(path: &Path) -> Result<Self, String> {
        let uri = path.to_str().ok_or("路径不是 UTF-8")?;
        let db = lancedb::connect(uri)
            .execute()
            .await
            .map_err(|e| e.to_string())?;
        Ok(Self { db })
    }

    pub async fn upsert(&self, id: &str, vector: &[f32]) -> Result<(), super::IndexError> {
        if id.is_empty() || vector.is_empty() {
            return Err(super::IndexError::Empty);
        }
        let Some(table) = self.open_vectors().await? else {
            let batch = record_batch(id, vector)?;
            self.db
                .create_table(TABLE, batch)
                .execute()
                .await
                .map_err(store)?;
            return Ok(());
        };
        let expected = vector_len(&table).await?;
        if vector.len() != expected {
            return Err(super::IndexError::Dimension {
                expected,
                got: vector.len(),
            });
        }
        let batch = record_batch(id, vector)?;
        let schema = batch.schema();
        let rows: Vec<Result<RecordBatch, ArrowError>> = vec![Ok(batch)];
        let reader: Box<dyn RecordBatchReader + Send> =
            Box::new(RecordBatchIterator::new(rows, schema));
        let mut merge = table.merge_insert(&["id"]);
        merge
            .when_matched_update_all(None)
            .when_not_matched_insert_all();
        merge.execute(reader).await.map_err(store)?;
        Ok(())
    }

    pub async fn delete(&self, id: &str) -> Result<bool, super::IndexError> {
        if id.is_empty() {
            return Err(super::IndexError::Empty);
        }
        let Some(table) = self.open_vectors().await? else {
            return Ok(false);
        };
        let predicate = format!("id = '{}'", id.replace('\'', "''"));
        let found = table
            .count_rows(Some(predicate.clone()))
            .await
            .map_err(store)?;
        if found == 0 {
            return Ok(false);
        }
        table.delete(predicate.as_str()).await.map_err(store)?;
        Ok(true)
    }

    pub async fn search(
        &self,
        query: &[f32],
        k: usize,
    ) -> Result<Vec<super::Hit>, super::IndexError> {
        if k == 0 {
            return Ok(Vec::new());
        }
        let Some(table) = self.open_vectors().await? else {
            return Ok(Vec::new());
        };
        let expected = vector_len(&table).await?;
        if query.len() != expected {
            return Err(super::IndexError::Dimension {
                expected,
                got: query.len(),
            });
        }
        let stream = table
            .query()
            .limit(k)
            .nearest_to(query.to_vec())
            .map_err(store)?
            .distance_type(DistanceType::Cosine)
            .execute()
            .await
            .map_err(store)?;
        let batches = stream.try_collect::<Vec<_>>().await.map_err(store)?;
        let mut hits = Vec::new();
        for batch in batches {
            let ids = string_column(&batch, "id")?;
            let distances = float_column(&batch, "_distance")?;
            for row in 0..batch.num_rows() {
                if ids.is_null(row) || distances.is_null(row) {
                    return Err(super::IndexError::Store("id 或 _distance 为空".to_string()));
                }
                hits.push(super::Hit {
                    id: ids.value(row).to_string(),
                    score: 1.0 - distances.value(row),
                });
            }
        }
        Ok(hits)
    }

    async fn open_vectors(&self) -> Result<Option<lancedb::Table>, super::IndexError> {
        match self.db.open_table(TABLE).execute().await {
            Ok(table) => Ok(Some(table)),
            Err(lancedb::Error::TableNotFound { .. }) => Ok(None),
            Err(error) => Err(store(error)),
        }
    }
}

fn store(error: impl std::fmt::Display) -> super::IndexError {
    super::IndexError::Store(error.to_string())
}

fn record_batch(id: &str, vector: &[f32]) -> Result<RecordBatch, super::IndexError> {
    let dim = vector.len() as i32;
    let schema = Arc::new(Schema::new(vec![
        Field::new("id", DataType::Utf8, false),
        Field::new(
            "vector",
            DataType::FixedSizeList(Arc::new(Field::new("item", DataType::Float32, true)), dim),
            true,
        ),
    ]));
    let values = FixedSizeListArray::from_iter_primitive::<Float32Type, _, _>(
        std::iter::once(Some(vector.iter().copied().map(Some).collect::<Vec<_>>())),
        dim,
    );
    RecordBatch::try_new(
        schema,
        vec![
            Arc::new(StringArray::from(vec![id.to_string()])),
            Arc::new(values),
        ],
    )
    .map_err(store)
}

async fn vector_len(table: &lancedb::Table) -> Result<usize, super::IndexError> {
    let schema = table.schema().await.map_err(store)?;
    let field = schema.field_with_name("vector").map_err(store)?;
    match field.data_type() {
        DataType::FixedSizeList(_, size) => Ok(*size as usize),
        other => Err(super::IndexError::Store(format!(
            "vector 列不是 FixedSizeList: {other}"
        ))),
    }
}

fn string_column<'a>(
    batch: &'a RecordBatch,
    name: &str,
) -> Result<&'a StringArray, super::IndexError> {
    batch
        .column_by_name(name)
        .ok_or_else(|| super::IndexError::Store(format!("缺少列 {name}")))?
        .as_any()
        .downcast_ref::<StringArray>()
        .ok_or_else(|| super::IndexError::Store(format!("{name} 不是字符串")))
}

fn float_column<'a>(
    batch: &'a RecordBatch,
    name: &str,
) -> Result<&'a Float32Array, super::IndexError> {
    batch
        .column_by_name(name)
        .ok_or_else(|| super::IndexError::Store(format!("缺少列 {name}")))?
        .as_any()
        .downcast_ref::<Float32Array>()
        .ok_or_else(|| super::IndexError::Store(format!("{name} 不是 f32")))
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};
    use std::time::{SystemTime, UNIX_EPOCH};

    use super::LanceStore;

    struct Scratch(PathBuf);

    impl Scratch {
        fn new() -> Self {
            let tick = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            Self(std::env::temp_dir().join(format!("evosim-lance-{}-{tick}", std::process::id())))
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[tokio::test]
    async fn upsert_search_persists_rejects_dimension_and_deletes() {
        let dir = Scratch::new();
        let store = LanceStore::open(dir.path()).await.unwrap();
        store.upsert("pay", &[1.0, 0.0]).await.unwrap();
        store.upsert("order", &[0.0, 1.0]).await.unwrap();
        let hits = store.search(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "pay");
        assert!((hits[0].score - 1.0).abs() < 1e-3);

        drop(store);
        let store = LanceStore::open(dir.path()).await.unwrap();
        let hits = store.search(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "pay");

        assert_eq!(
            store.upsert("pay", &[1.0]).await,
            Err(crate::IndexError::Dimension {
                expected: 2,
                got: 1
            })
        );
        let hits = store.search(&[1.0, 0.0], 1).await.unwrap();
        assert_eq!(hits[0].id, "pay");

        assert_eq!(store.delete("pay").await, Ok(true));
        assert_eq!(store.delete("pay").await, Ok(false));
        let hits = store.search(&[1.0, 0.0], 2).await.unwrap();
        assert!(hits.iter().all(|hit| hit.id != "pay"));

        assert_eq!(
            store.upsert("", &[1.0, 0.0]).await,
            Err(crate::IndexError::Empty)
        );
        drop(store);
        std::fs::remove_dir_all(dir.path()).unwrap();
    }
}
