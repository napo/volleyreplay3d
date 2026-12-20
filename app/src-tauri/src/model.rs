// One-click download of the YOLOX-s person-detection model (D3).
//
// The weights are never bundled with the app and never fetched silently:
// the Processing screen shows source, size and licence, and the download
// starts only from the coach's click. The file is verified against the
// pinned SHA-256 before it is moved into place; a mismatch deletes the
// partial file and reports the error.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::PathBuf;

/// Official Megvii release asset (Apache-2.0).
pub const MODEL_URL: &str =
    "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx";
pub const MODEL_FILE: &str = "yolox_s.onnx";
pub const MODEL_BYTES: u64 = 35_858_002;
pub const MODEL_SHA256: &str =
    "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063";
pub const MODEL_LICENCE: &str = "Apache-2.0 (Megvii YOLOX, trained on COCO)";

#[derive(Serialize)]
pub struct ModelStatus {
    pub present: bool,
    pub path: String,
    pub url: &'static str,
    pub bytes: u64,
    pub sha256: &'static str,
    pub licence: &'static str,
}

/// Where the detector looks: config.json `detector_model` resolved
/// against the match folder (same rule as pipeline cfg.py), else
/// `yolox_s.onnx` in the match folder.
fn model_path(match_dir: &str) -> PathBuf {
    let dir = PathBuf::from(match_dir);
    if let Ok(text) = std::fs::read_to_string(dir.join("config.json")) {
        if let Ok(config) = serde_json::from_str::<serde_json::Value>(&text) {
            if let Some(rel) = config.get("detector_model").and_then(|v| v.as_str()) {
                let path = PathBuf::from(rel);
                return if path.is_absolute() { path } else { dir.join(path) };
            }
        }
    }
    dir.join(MODEL_FILE)
}

#[tauri::command]
pub fn model_status(match_dir: String) -> ModelStatus {
    let path = model_path(&match_dir);
    ModelStatus {
        present: path.is_file(),
        path: path.display().to_string(),
        url: MODEL_URL,
        bytes: MODEL_BYTES,
        sha256: MODEL_SHA256,
        licence: MODEL_LICENCE,
    }
}

/// Download the model into the match folder, verifying size and SHA-256.
/// Writes to a `.part` file first so a failed download never leaves a
/// truncated model where the detector would pick it up.
#[tauri::command]
pub fn download_model(match_dir: String) -> Result<ModelStatus, String> {
    let dir = PathBuf::from(&match_dir);
    if !dir.is_dir() {
        return Err(format!("Match folder not found: {match_dir}"));
    }
    let dest = model_path(&match_dir);
    if dest.is_file() {
        return Ok(model_status(match_dir));
    }
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let part = dest.with_extension("onnx.part");
    let response = ureq::get(MODEL_URL)
        .call()
        .map_err(|e| format!("Download failed: {e}"))?;
    let mut reader = response.into_reader();
    let mut bytes: Vec<u8> = Vec::with_capacity(MODEL_BYTES as usize);
    reader
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Download interrupted: {e}"))?;
    if bytes.len() as u64 != MODEL_BYTES {
        return Err(format!(
            "Downloaded {} bytes, expected {MODEL_BYTES}; not saved.",
            bytes.len()
        ));
    }
    let digest = format!("{:x}", Sha256::digest(&bytes));
    if digest != MODEL_SHA256 {
        return Err(format!(
            "SHA-256 mismatch (got {digest}); file discarded, nothing saved."
        ));
    }
    std::fs::write(&part, &bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&part, &dest).map_err(|e| e.to_string())?;
    Ok(model_status(match_dir))
}
