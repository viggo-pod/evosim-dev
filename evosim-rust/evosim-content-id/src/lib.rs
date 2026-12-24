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

pub fn identity_from_bytes(path: &str, bytes: &[u8]) -> Result<ContentIdentity, ContentIdError> {
    if bytes.is_empty() {
        return Err(ContentIdError::EmptyFile);
    }
    let integrity_hash = blake3::hash(bytes).to_hex().to_string();
    let sampled_hash = if bytes.len() > FULL_BYTES {
        blake3::hash(&bytes[..SAMPLE_BYTES]).to_hex().to_string()
    } else {
        integrity_hash.clone()
    };
    Ok(ContentIdentity {
        path: path.to_string(),
        kind: kind_from_path(path),
        size: bytes.len() as u64,
        sampled_hash,
        integrity_hash,
    })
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
        assert_eq!(identity_from_bytes("gdd/empty.md", b""), Err(ContentIdError::EmptyFile));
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
        assert_eq!(id.sampled_hash, blake3::hash(&bytes[..SAMPLE_BYTES]).to_hex().to_string());
    }

    #[test]
    fn sidecar_json_is_not_code() {
        assert_eq!(kind_from_path("notes.ts/tags.json"), ContentKind::Sidecar);
    }
}
