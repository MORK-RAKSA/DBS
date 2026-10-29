//! Local file storage for the WebView.
//!
//! Every path is validated in Rust. The WebView never receives or supplies an
//! absolute path, and `..`, absolute paths, backslashes and unknown characters
//! are rejected. Writes are atomic: data is flushed to a temporary file in the
//! same directory and renamed over the target, so a crash cannot leave a
//! half-written JSON record.
//!
//! These commands are synchronous. Files are small (JSON records and images up
//! to 25 MB), and Tauri runs them off the UI thread's WebView runtime; using
//! `spawn_blocking` per call would add complexity without changing ordering
//! guarantees. Filesystem errors are returned to the frontend as strings and
//! surfaced as `StorageError`.

use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

static ROOT: OnceLock<PathBuf> = OnceLock::new();

const MAX_PATH_LEN: usize = 240;
const KEYRING_SERVICE: &str = "school-management";

pub fn init_root(path: PathBuf) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|error| format!("cannot create data directory: {error}"))?;
    ROOT.set(path)
        .map_err(|_| "storage root was already initialised".to_string())
}

fn root() -> Result<&'static PathBuf, String> {
    ROOT.get()
        .ok_or_else(|| "storage is not initialised".to_string())
}

/// Validates a relative storage path and resolves it beneath the root.
fn resolve(path: &str) -> Result<PathBuf, String> {
    if path.is_empty() || path.len() > MAX_PATH_LEN {
        return Err("invalid storage path".to_string());
    }
    let candidate = Path::new(path);
    if candidate.is_absolute() {
        return Err("absolute paths are not allowed".to_string());
    }
    let mut resolved = root()?.clone();
    for component in candidate.components() {
        match component {
            Component::Normal(segment) => {
                let text = segment
                    .to_str()
                    .ok_or_else(|| "path contains invalid unicode".to_string())?;
                if text.starts_with('.') && text != "." {
                    return Err("hidden or traversal paths are not allowed".to_string());
                }
                if !text
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-'))
                {
                    return Err(format!("unsafe path segment: {text}"));
                }
                resolved.push(segment);
            }
            Component::CurDir => {}
            _ => return Err("path traversal is not allowed".to_string()),
        }
    }
    if !resolved.starts_with(root()?) {
        return Err("path escapes the storage root".to_string());
    }
    Ok(resolved)
}

fn ensure_parent(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("cannot create directory: {error}"))?;
    }
    Ok(())
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    ensure_parent(path)?;
    let parent = path
        .parent()
        .ok_or_else(|| "invalid target path".to_string())?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "invalid file name".to_string())?;
    let temp = parent.join(format!(
        ".{file_name}.tmp-{}",
        std::process::id()
    ));
    {
        let mut file = fs::File::create(&temp)
            .map_err(|error| format!("cannot create temporary file: {error}"))?;
        file.write_all(bytes)
            .map_err(|error| format!("cannot write temporary file: {error}"))?;
        file.sync_all()
            .map_err(|error| format!("cannot flush temporary file: {error}"))?;
    }
    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("cannot replace target file: {error}")
    })?;
    // Best effort directory sync so the rename survives a power loss on POSIX.
    #[cfg(unix)]
    {
        if let Ok(dir) = fs::File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn storage_init() -> Result<(), String> {
    fs::create_dir_all(root()?).map_err(|error| format!("cannot create storage root: {error}"))
}

#[tauri::command]
pub fn storage_read_text(path: String) -> Result<Option<String>, String> {
    let target = resolve(&path)?;
    match fs::read_to_string(&target) {
        Ok(contents) => Ok(Some(contents)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("cannot read file: {error}")),
    }
}

#[tauri::command]
pub fn storage_read_binary(path: String) -> Result<Option<Vec<u8>>, String> {
    let target = resolve(&path)?;
    match fs::read(&target) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("cannot read file: {error}")),
    }
}

#[tauri::command]
pub fn storage_write_text(path: String, contents: String) -> Result<(), String> {
    let target = resolve(&path)?;
    atomic_write(&target, contents.as_bytes())
}

#[tauri::command]
pub fn storage_write_binary(path: String, data: Vec<u8>) -> Result<(), String> {
    let target = resolve(&path)?;
    atomic_write(&target, &data)
}

/// Lists the files directly inside a directory (not recursive), newest name
/// order, skipping in-progress temporary files.
#[tauri::command]
pub fn storage_list(prefix: String) -> Result<Vec<String>, String> {
    let normalized = prefix.trim_matches('/').to_string();
    let directory = if normalized.is_empty() {
        root()?.clone()
    } else {
        resolve(&normalized)?
    };
    let entries = match fs::read_dir(&directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("cannot list directory: {error}")),
    };
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let is_file = entry.file_type().map(|kind| kind.is_file()).unwrap_or(false);
        if !is_file {
            continue;
        }
        files.push(if normalized.is_empty() {
            name
        } else {
            format!("{normalized}/{name}")
        });
    }
    files.sort();
    Ok(files)
}

#[tauri::command]
pub fn storage_remove(path: String) -> Result<(), String> {
    let target = resolve(&path)?;
    match fs::remove_file(&target) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("cannot remove file: {error}")),
    }
}

#[tauri::command]
pub fn storage_exists(path: String) -> Result<bool, String> {
    Ok(resolve(&path)?.exists())
}

fn directory_size(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            if let Ok(metadata) = entry.metadata() {
                if metadata.is_dir() {
                    total += directory_size(&entry.path());
                } else {
                    total += metadata.len();
                }
            }
        }
    }
    total
}

#[tauri::command]
pub fn storage_usage() -> Result<u64, String> {
    Ok(directory_size(root()?))
}

#[tauri::command]
pub fn storage_clear() -> Result<(), String> {
    let base = root()?.clone();
    if base.exists() {
        fs::remove_dir_all(&base).map_err(|error| format!("cannot clear storage: {error}"))?;
    }
    fs::create_dir_all(&base).map_err(|error| format!("cannot recreate storage: {error}"))
}

fn entry(name: &str) -> Result<keyring::Entry, String> {
    if name.is_empty() || name.len() > 128 {
        return Err("invalid credential name".to_string());
    }
    keyring::Entry::new(KEYRING_SERVICE, name)
        .map_err(|error| format!("keychain unavailable: {error}"))
}

#[tauri::command]
pub fn keyring_set(name: String, value: String) -> Result<(), String> {
    entry(&name)?
        .set_password(&value)
        .map_err(|error| format!("cannot store credential: {error}"))
}

#[tauri::command]
pub fn keyring_get(name: String) -> Result<Option<String>, String> {
    match entry(&name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("cannot read credential: {error}")),
    }
}

#[tauri::command]
pub fn keyring_delete(name: String) -> Result<(), String> {
    match entry(&name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("cannot delete credential: {error}")),
    }
}
