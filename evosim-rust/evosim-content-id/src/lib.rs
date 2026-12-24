// Ported and modified from Spacedrive (Apache-2.0, commit c3523cc): removed CoreContext and VolumeManager; hashes are computed from RangeReader.
//! Dual-hash content identity. No database and no host framework.

pub const SAMPLE_BYTES: usize = 58 * 1024;
pub const FULL_BYTES: usize = 100 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContentKind {
    Document,
    Markdown,
    Code,
    Image,
    Audio,
    Video,
    Archive,
    Pdf,
    Spreadsheet,
    Presentation,
    Font,
    Model3d,
    Database,
    Config,
    License,
    Sidecar,
    Canvas,
    Schema,
    Ontology,
    Memory,
    ModelEntry,
    Log,
    Binary,
    Shortcut,
    Email,
    Contact,
    Unknown,
}

impl ContentKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Document => "Document",
            Self::Markdown => "Markdown",
            Self::Code => "Code",
            Self::Image => "Image",
            Self::Audio => "Audio",
            Self::Video => "Video",
            Self::Archive => "Archive",
            Self::Pdf => "Pdf",
            Self::Spreadsheet => "Spreadsheet",
            Self::Presentation => "Presentation",
            Self::Font => "Font",
            Self::Model3d => "Model3d",
            Self::Database => "Database",
            Self::Config => "Config",
            Self::License => "License",
            Self::Sidecar => "Sidecar",
            Self::Canvas => "Canvas",
            Self::Schema => "Schema",
            Self::Ontology => "Ontology",
            Self::Memory => "Memory",
            Self::ModelEntry => "ModelEntry",
            Self::Log => "Log",
            Self::Binary => "Binary",
            Self::Shortcut => "Shortcut",
            Self::Email => "Email",
            Self::Contact => "Contact",
            Self::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContentIdentity {
    pub path: String,
    pub kind: ContentKind,
    pub size: u64,
    pub sampled_hash: String,
    pub integrity_hash: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContentIdError {
    EmptyFile,
}

impl std::fmt::Display for ContentIdError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::EmptyFile => f.write_str("空文件"),
        }
    }
}

impl std::error::Error for ContentIdError {}

/// Random-access byte source. `read_at` fills `buf` entirely or returns an error.
pub trait RangeReader {
    fn len(&self) -> u64;
    fn read_at(&mut self, offset: u64, buf: &mut [u8]) -> Result<(), ContentIdError>;
}

const INTEGRITY_CHUNK_BYTES: usize = 1024 * 1024;

pub fn identity_from_bytes(path: &str, bytes: &[u8]) -> Result<ContentIdentity, ContentIdError> {
    identity_from_reader(path, &mut SliceReader { bytes })
}

pub fn identity_from_reader(
    path: &str,
    reader: &mut dyn RangeReader,
) -> Result<ContentIdentity, ContentIdError> {
    let size = reader.len();
    if size == 0 {
        return Err(ContentIdError::EmptyFile);
    }

    let (sampled_hash, integrity_hash) = if size <= FULL_BYTES as u64 {
        let bytes = read_exact(reader, 0, size as usize)?;
        let hash = blake3::hash(&bytes).to_hex().to_string();
        (hash.clone(), hash)
    } else {
        let prefix = read_exact(reader, 0, SAMPLE_BYTES)?;
        let sampled_hash = blake3::hash(&prefix).to_hex().to_string();
        let integrity_hash = hash_entire_stream(reader, size)?;
        (sampled_hash, integrity_hash)
    };

    Ok(ContentIdentity {
        path: path.to_string(),
        kind: kind_from_path(path),
        size,
        sampled_hash,
        integrity_hash,
    })
}

struct SliceReader<'a> {
    bytes: &'a [u8],
}

impl RangeReader for SliceReader<'_> {
    fn len(&self) -> u64 {
        self.bytes.len() as u64
    }

    fn read_at(&mut self, offset: u64, buf: &mut [u8]) -> Result<(), ContentIdError> {
        let start = usize::try_from(offset).expect("offset fits usize");
        let end = start.checked_add(buf.len()).expect("read end");
        let src = self.bytes.get(start..end).expect("in-range read");
        buf.copy_from_slice(src);
        Ok(())
    }
}

fn read_exact(
    reader: &mut dyn RangeReader,
    offset: u64,
    len: usize,
) -> Result<Vec<u8>, ContentIdError> {
    let mut buf = vec![0u8; len];
    reader.read_at(offset, &mut buf)?;
    Ok(buf)
}

/// BLAKE3 of every byte, pulling at most 1 MiB per `read_at`.
fn hash_entire_stream(reader: &mut dyn RangeReader, size: u64) -> Result<String, ContentIdError> {
    let mut hasher = blake3::Hasher::new();
    let mut offset = 0u64;
    let mut buf = vec![0u8; INTEGRITY_CHUNK_BYTES];
    while offset < size {
        let remaining = size - offset;
        let n = usize::try_from(remaining.min(INTEGRITY_CHUNK_BYTES as u64))
            .unwrap_or(INTEGRITY_CHUNK_BYTES);
        reader.read_at(offset, &mut buf[..n])?;
        hasher.update(&buf[..n]);
        offset += n as u64;
    }
    Ok(hasher.finalize().to_hex().to_string())
}

/// SHA-256 lowercase hex. Content identity stays on BLAKE3.
pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

pub fn kind_from_path(path: &str) -> ContentKind {
    let lower = path.to_ascii_lowercase();
    if lower.contains(".ts/") && lower.ends_with(".json") {
        return ContentKind::Sidecar;
    }
    let ext = lower.rsplit('.').next().unwrap_or("");
    match ext {
        "md" | "mdx" => ContentKind::Markdown,
        "ts" | "tsx" | "js" | "rs" | "py" => ContentKind::Code,
        "png" | "jpg" | "webp" => ContentKind::Image,
        "pdf" => ContentKind::Pdf,
        "mp3" | "wav" => ContentKind::Audio,
        "mp4" | "webm" => ContentKind::Video,
        "zip" | "tgz" => ContentKind::Archive,
        "csv" | "xlsx" => ContentKind::Spreadsheet,
        "pptx" => ContentKind::Presentation,
        "ttf" | "otf" => ContentKind::Font,
        "glb" => ContentKind::Model3d,
        "sqlite" | "db" => ContentKind::Database,
        "toml" | "yaml" | "yml" => ContentKind::Config,
        "canvas" => ContentKind::Canvas,
        "log" => ContentKind::Log,
        _ => ContentKind::Document,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_file() {
        assert_eq!(
            identity_from_bytes("gdd/empty.md", b""),
            Err(ContentIdError::EmptyFile)
        );
    }

    #[test]
    fn small_file_uses_one_hash() {
        let id = identity_from_bytes("gdd/pay.md", b"pay").unwrap();
        assert_eq!(id.kind, ContentKind::Markdown);
        assert_eq!(id.sampled_hash, id.integrity_hash);
        assert_eq!(id.size, 3);
    }

    #[test]
    fn large_file_samples_the_prefix_only() {
        let mut bytes = vec![1u8; FULL_BYTES + 10];
        bytes[SAMPLE_BYTES] = 2;
        let id = identity_from_bytes("assets/shot.png", &bytes).unwrap();
        assert_eq!(id.kind, ContentKind::Image);
        assert_ne!(id.sampled_hash, id.integrity_hash);
        assert_eq!(
            id.sampled_hash,
            blake3::hash(&bytes[..SAMPLE_BYTES]).to_hex().to_string()
        );
    }

    #[test]
    fn sidecar_json_is_not_code() {
        assert_eq!(kind_from_path("notes.ts/tags.json"), ContentKind::Sidecar);
    }

    /// In-memory `RangeReader` used by the content-identity tests.
    struct VecReader {
        data: Vec<u8>,
        max_read: usize,
    }

    impl VecReader {
        fn new(data: Vec<u8>) -> Self {
            Self { data, max_read: 0 }
        }
    }

    impl RangeReader for VecReader {
        fn len(&self) -> u64 {
            self.data.len() as u64
        }

        fn read_at(&mut self, offset: u64, buf: &mut [u8]) -> Result<(), ContentIdError> {
            self.max_read = self.max_read.max(buf.len());
            let start = usize::try_from(offset).expect("offset fits");
            let end = start + buf.len();
            assert!(end <= self.data.len(), "read_at past end");
            buf.copy_from_slice(&self.data[start..end]);
            Ok(())
        }
    }

    fn is_lower_hex(hash: &str) -> bool {
        hash.len() == 64 && hash.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    }

    #[test]
    fn reader_rejects_empty_file() {
        let mut reader = VecReader::new(Vec::new());
        let err = identity_from_reader("gdd/empty.md", &mut reader).unwrap_err();
        assert_eq!(err, ContentIdError::EmptyFile);
        let rendered = format!("{err} {err:?}");
        assert!(rendered.contains("空文件"), "{rendered}");
    }

    #[test]
    fn reader_small_file_sampled_equals_integrity() {
        let bytes = b"pay".to_vec();
        let mut reader = VecReader::new(bytes.clone());
        let id = identity_from_reader("gdd/pay.md", &mut reader).unwrap();
        let expected = blake3::hash(&bytes).to_hex().to_string();
        assert_eq!(id.size, 3);
        assert_eq!(id.kind, ContentKind::Markdown);
        assert_eq!(id.sampled_hash, id.integrity_hash);
        assert_eq!(id.sampled_hash, expected);
        assert_eq!(id.integrity_hash, expected);
        assert!(is_lower_hex(&id.sampled_hash));
    }

    #[test]
    fn reader_large_file_samples_prefix_and_streams_integrity() {
        let mut bytes = vec![1u8; FULL_BYTES + 10];
        bytes[SAMPLE_BYTES] = 2;
        let mut reader = VecReader::new(bytes.clone());
        let id = identity_from_reader("assets/shot.png", &mut reader).unwrap();
        let sampled = blake3::hash(&bytes[..SAMPLE_BYTES]).to_hex().to_string();
        let integrity = blake3::hash(&bytes).to_hex().to_string();
        assert_eq!(id.sampled_hash, sampled);
        assert_eq!(id.integrity_hash, integrity);
        assert_ne!(id.sampled_hash, id.integrity_hash);
        assert!(is_lower_hex(&id.sampled_hash));
        assert!(is_lower_hex(&id.integrity_hash));
        assert!(reader.max_read <= 1024 * 1024);
        assert_eq!(id.size, (FULL_BYTES + 10) as u64);
    }

    #[test]
    fn reader_rename_keeps_both_hashes() {
        let bytes = b"pay".to_vec();
        let mut reader = VecReader::new(bytes);
        let before = identity_from_reader("gdd/pay.md", &mut reader).unwrap();
        let after = identity_from_reader("archive/pay.md", &mut reader).unwrap();
        assert_eq!(before.sampled_hash, after.sampled_hash);
        assert_eq!(before.integrity_hash, after.integrity_hash);
        assert_eq!(before.sampled_hash, before.integrity_hash);
        assert_ne!(before.path, after.path);
    }

    #[test]
    fn reader_sidecar_note_json_is_sidecar_kind() {
        let bytes = br#"{"tags":["x"]}"#.to_vec();
        let expected = blake3::hash(&bytes).to_hex().to_string();
        let mut reader = VecReader::new(bytes);
        let id = identity_from_reader("notes.ts/note.json", &mut reader).unwrap();
        assert_eq!(id.kind, ContentKind::Sidecar);
        assert_eq!(id.sampled_hash, expected);
        assert_eq!(id.integrity_hash, expected);
    }

    #[test]
    fn reader_integrity_never_asks_for_more_than_one_mib() {
        let mut bytes = vec![3u8; 1024 * 1024 + 64];
        bytes[SAMPLE_BYTES + 1] = 9;
        let mut reader = VecReader::new(bytes.clone());
        let id = identity_from_reader("assets/reel.bin", &mut reader).unwrap();
        assert!(reader.max_read <= 1024 * 1024);
        assert_eq!(reader.max_read, 1024 * 1024);
        assert_eq!(
            id.sampled_hash,
            blake3::hash(&bytes[..SAMPLE_BYTES]).to_hex().to_string()
        );
        assert_eq!(id.integrity_hash, blake3::hash(&bytes).to_hex().to_string());
        assert_ne!(id.sampled_hash, id.integrity_hash);
    }

    #[test]
    fn sha256_hex_does_not_replace_blake3() {
        assert_eq!(
            sha256_hex(b"pay"),
            "9350872d712a127c494d7dc35e46b0bc9e62e288239708e581dfc3a1400154a4"
        );
        assert_eq!(sha256_hex(b"").len(), 64);
        let id = identity_from_bytes("gdd/pay.md", b"pay").unwrap();
        assert_eq!(id.integrity_hash, blake3::hash(b"pay").to_hex().to_string());
        assert_ne!(id.integrity_hash, sha256_hex(b"pay"));
    }
}
