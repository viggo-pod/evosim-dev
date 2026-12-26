//! 本地项目仅从两个指定目录读取常规 Markdown。索引写入独立受信任的私有目录。
use rustix::fs::{openat, Dir, Mode, OFlags};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};

const READ: OFlags = OFlags::RDONLY
    .union(OFlags::CLOEXEC)
    .union(OFlags::NOFOLLOW)
    .union(OFlags::NONBLOCK);
pub type Stamp = (u64, u64, i64, i64, u64);
pub struct Markdown {
    pub path: String,
    pub stamp: Stamp,
    file: File,
}
impl Markdown {
    pub fn text(self) -> io::Result<String> {
        let mut text = String::new();
        self.file.take(1_048_577).read_to_string(&mut text)?;
        if text.len() > 1_048_576 {
            return Err(io::Error::other("文档超过 1 MiB"));
        }
        Ok(text)
    }
}
pub fn scan(root: &Path, mut visit: impl FnMut(Markdown) -> io::Result<()>) -> io::Result<()> {
    let base = fs::OpenOptions::new()
        .read(true)
        .custom_flags((OFlags::NOFOLLOW | OFlags::DIRECTORY).bits() as i32)
        .open(root)?;
    for area in ["gdd", "implementation"] {
        let dir = match openat(&base, area, READ | OFlags::DIRECTORY, Mode::empty()) {
            Ok(d) => d,
            Err(rustix::io::Errno::NOENT) => continue,
            Err(e) => return Err(e.into()),
        };
        for entry in Dir::read_from(&dir)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().to_str() else {
                continue;
            };
            if !name.ends_with(".md")
                || name.starts_with('.')
                || name.contains('\\')
                || super::protection_reason(name).is_some()
            {
                continue;
            }
            let file = match openat(&dir, name, READ, Mode::empty()) {
                Ok(f) => File::from(f),
                Err(rustix::io::Errno::LOOP | rustix::io::Errno::NOENT) => continue,
                Err(e) => return Err(e.into()),
            };
            let m = file.metadata()?;
            if !m.is_file() || m.nlink() != 1 {
                continue;
            }
            visit(Markdown {
                path: format!("{area}/{name}"),
                stamp: (m.dev(), m.ino(), m.ctime(), m.ctime_nsec(), m.len()),
                file,
            })?;
        }
    }
    Ok(())
}

pub struct IndexDir {
    root: PathBuf,
    _lock: File,
}
impl IndexDir {
    pub fn open(root: PathBuf) -> io::Result<Self> {
        fn ensure(p: &Path) -> io::Result<()> {
            match fs::DirBuilder::new().mode(0o700).create(p) {
                Ok(()) => Ok(()),
                Err(e)
                    if e.kind() == io::ErrorKind::AlreadyExists
                        && p.symlink_metadata()?.is_dir()
                        && p.metadata()?.mode() & 0o077 == 0 =>
                {
                    Ok(())
                }
                Err(e) => Err(e),
            }
        }
        ensure(&root)?;
        ensure(&root.join("node-contents"))?;
        let lock = File::open(&root)?;
        lock.try_lock()?;
        Ok(Self { root, _lock: lock })
    }
    fn dest(&self, key: &str) -> io::Result<PathBuf> {
        match key {
            "node-index" | "edges" => Ok(self.root.join(format!("{key}.json"))),
            _ if key.len() == 64 && key.bytes().all(|b| b.is_ascii_hexdigit()) => {
                Ok(self.root.join("node-contents").join(format!("{key}.json")))
            }
            _ => Err(io::Error::other("非法索引键")),
        }
    }
    pub fn read_index(&self) -> io::Result<Vec<u8>> {
        match fs::OpenOptions::new()
            .read(true)
            .custom_flags(READ.bits() as i32)
            .open(self.dest("node-index")?)
        {
            Ok(f) if f.metadata()?.is_file() => {
                let mut bytes = vec![];
                f.take(32 * 1024 * 1024).read_to_end(&mut bytes)?;
                Ok(bytes)
            }
            Ok(_) => Err(io::Error::other("索引无效")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(b"[]".to_vec()),
            Err(e) => Err(e),
        }
    }
    pub fn write(&self, key: &str, bytes: &[u8]) -> io::Result<()> {
        let dest = self.dest(key)?;
        let tmp = dest.with_extension(format!("tmp-{}", std::process::id()));
        let mut file = File::create_new(&tmp)?;
        let result = file.write_all(bytes).and_then(|_| fs::rename(&tmp, dest));
        if result.is_err() {
            let _ = fs::remove_file(tmp);
        }
        result
    }
    pub fn remove_node(&self, id: &str) -> io::Result<()> {
        match fs::remove_file(self.dest(id)?) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            r => r,
        }
    }
}
