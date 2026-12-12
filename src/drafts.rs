use crate::{credentials, workspace};
use base64::{Engine, engine::general_purpose::STANDARD};
use ring::aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey};
use std::{fs, io, path::Path};

const ERROR: &str = "Draft recovery unavailable";

fn target(path: &Path) -> Vec<u16> {
    // Only validated workspace filenames reach this point.
    format!(
        "app.fedexe.api/drafts/v1/{}",
        path.file_name().unwrap().to_string_lossy()
    )
    .encode_utf16()
    .chain([0])
    .collect()
}

fn key(path: &Path, create: bool) -> Result<LessSafeKey, String> {
    let bytes = match credentials::read_target(target(path))? {
        Some(value) => STANDARD.decode(value).map_err(|_| ERROR)?,
        None if create => {
            let mut bytes = vec![0; 32];
            getrandom::fill(&mut bytes).map_err(|_| ERROR)?;
            credentials::write_target(target(path), Some(STANDARD.encode(&bytes)))?;
            bytes
        }
        None => return Err(ERROR.into()),
    };
    Ok(LessSafeKey::new(
        UnboundKey::new(&AES_256_GCM, &bytes).map_err(|_| ERROR)?,
    ))
}

pub(crate) fn clear(path: &Path) -> Result<(), String> {
    match fs::remove_file(path.with_extension("drafts")) {
        Ok(()) => credentials::write_target(target(path), None),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err(ERROR.into()),
    }
}

fn save(path: &Path, contents: String) -> Result<(), String> {
    let mut iv = [0; 12];
    getrandom::fill(&mut iv).map_err(|_| ERROR)?;
    let mut data = contents.into_bytes();
    key(path, true)?
        .seal_in_place_append_tag(Nonce::assume_unique_for_key(iv), Aad::empty(), &mut data)
        .map_err(|_| ERROR)?;
    let mut encrypted = iv.to_vec();
    encrypted.extend_from_slice(&data);
    workspace::write_atomic(&path.with_extension("drafts"), &STANDARD.encode(encrypted))
        .map_err(|_| ERROR.into())
}

fn load(path: &Path) -> Result<Option<String>, String> {
    let raw = match fs::read(path.with_extension("drafts")) {
        Ok(data) => data,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(ERROR.into()),
    };
    let mut encrypted = STANDARD.decode(raw).map_err(|_| ERROR)?;
    let (iv, data) = encrypted.split_at_mut_checked(12).ok_or(ERROR)?;
    let nonce = Nonce::try_assume_unique_for_key(iv).map_err(|_| ERROR)?;
    let plain = key(path, false)?
        .open_in_place(nonce, Aad::empty(), data)
        .map_err(|_| ERROR)?;
    Ok(Some(String::from_utf8(plain.to_vec()).map_err(|_| ERROR)?))
}

#[tauri::command]
pub async fn save_drafts(
    app: tauri::AppHandle,
    workspace_id: Option<String>,
    contents: Option<String>,
) -> Result<(), String> {
    let path = workspace::path(&workspace::data_dir(&app)?, workspace_id.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || match contents {
        Some(value) => save(&path, value),
        None => clear(&path),
    })
    .await
    .map_err(|_| ERROR)?
}

#[tauri::command]
pub async fn load_drafts(
    app: tauri::AppHandle,
    workspace_id: Option<String>,
) -> Result<Option<String>, String> {
    let path = workspace::path(&workspace::data_dir(&app)?, workspace_id.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || load(&path))
        .await
        .map_err(|_| ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypted_draft_roundtrip_and_tamper_detection() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(format!(
            "test-{}.json",
            dir.path().file_name().unwrap().to_string_lossy()
        ));
        let text = "rascunho privado 🔒".repeat(1024);
        save(&path, text.clone()).unwrap();
        let file = path.with_extension("drafts");
        let first = fs::read(&file).unwrap();
        assert!(!path.exists());
        assert_eq!(load(&path).unwrap().unwrap(), text);
        save(&path, text).unwrap();
        assert_ne!(fs::read(&file).unwrap(), first);
        let mut bad = STANDARD.decode(first).unwrap();
        bad[13] ^= 1;
        fs::write(&file, STANDARD.encode(bad)).unwrap();
        assert!(load(&path).is_err());
        clear(&path).unwrap();
        assert!(load(&path).unwrap().is_none());
        assert!(credentials::read_target(target(&path)).unwrap().is_none());
    }
}
