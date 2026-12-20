//! D2: desktop YOLOX inference with the `ort` crate (ONNX Runtime, CPU).
//! Pre/post-processing lives in the pure core (`detect.rs` there); this
//! module only owns the session and the frame source. See DETECTION.md.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use volleyreplay3d_core::detect::{auto_tiles, detect_from_tiles, tile_tensor, TILE};
use volleyreplay3d_core::geometry::Calibration;

#[derive(Serialize)]
pub struct PersonBox {
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
    pub score: f64,
}

fn resolve(dir: &Path, value: &serde_json::Value, key: &str, default: &str) -> PathBuf {
    let raw = value.get(key).and_then(|v| v.as_str()).unwrap_or(default);
    let path = PathBuf::from(raw);
    if path.is_absolute() {
        path
    } else {
        dir.join(path)
    }
}

fn calibration(dir: &Path, config: &serde_json::Value) -> Result<Calibration, String> {
    let path = resolve(dir, config, "calib", "calib.json");
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    let v: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("Bad calib.json: {e}"))?;
    let num = |key: &str| {
        v.get(key)
            .and_then(|x| x.as_f64())
            .ok_or_else(|| format!("calib.json missing {key}"))
    };
    let arr = |key: &str| -> Result<[f64; 3], String> {
        let a = v
            .get(key)
            .and_then(|x| x.as_array())
            .ok_or_else(|| format!("calib.json missing {key}"))?;
        if a.len() != 3 {
            return Err(format!("calib.json {key} must have 3 values"));
        }
        Ok([
            a[0].as_f64().unwrap_or(0.0),
            a[1].as_f64().unwrap_or(0.0),
            a[2].as_f64().unwrap_or(0.0),
        ])
    };
    Ok(Calibration {
        width: num("width")?,
        height: num("height")?,
        f: num("f")?,
        k1: num("k1")?,
        k2: num("k2")?,
        rvec: arr("rvec")?,
        tvec: arr("tvec")?,
    })
}

fn tiles(config: &serde_json::Value, calib: &Calibration) -> Vec<(i32, i32)> {
    if let Some(list) = config.get("detector_tiles").and_then(|v| v.as_array()) {
        let parsed: Vec<(i32, i32)> = list
            .iter()
            .filter_map(|t| {
                let a = t.as_array()?;
                Some((a.first()?.as_i64()? as i32, a.get(1)?.as_i64()? as i32))
            })
            .collect();
        if !parsed.is_empty() {
            return parsed;
        }
    }
    auto_tiles(calib)
}

/// One frame at `file_time` seconds, BGR24, via the ffmpeg pipe the
/// Python pipeline uses.
fn frame_at(video: &Path, file_time: f64, width: usize, height: usize) -> Result<Vec<u8>, String> {
    let output = Command::new("ffmpeg")
        .args([
            "-v",
            "error",
            "-ss",
            &format!("{file_time:.3}"),
            "-i",
            &video.to_string_lossy(),
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-",
        ])
        .output()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;
    let expected = width * height * 3;
    if output.stdout.len() < expected {
        return Err(format!(
            "ffmpeg returned {} bytes, expected {expected}: {}",
            output.stdout.len(),
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(output.stdout[..expected].to_vec())
}

/// Detect people in one frame of the match video, at match time
/// `match_time`. This is the D2 parity probe: same tiles, same decode,
/// same NMS as pipeline/det.py, so boxes can be compared frame by frame
/// against Python before the full step-5 port.
#[tauri::command]
pub fn detect_persons_at(match_dir: String, match_time: f64) -> Result<Vec<PersonBox>, String> {
    let dir = PathBuf::from(&match_dir);
    let config_text = std::fs::read_to_string(dir.join("config.json"))
        .map_err(|e| format!("Cannot read config.json: {e}"))?;
    let config: serde_json::Value =
        serde_json::from_str(&config_text).map_err(|e| format!("Bad config.json: {e}"))?;
    let calib = calibration(&dir, &config)?;
    let (width, height) = (calib.width as usize, calib.height as usize);
    let video = resolve(&dir, &config, "video", "");
    let offset = config
        .get("video_offset")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let model = resolve(&dir, &config, "detector_model", "yolox_s.onnx");
    if !model.exists() {
        return Err(format!(
            "Detector model not found: {} (download comes with D3; \
             for now place yolox_s.onnx there or set detector_model)",
            model.display()
        ));
    }
    let frame = frame_at(&video, match_time - offset, width, height)?;
    let tiles = tiles(&config, &calib);

    let mut session = ort::session::Session::builder()
        .map_err(|e| e.to_string())?
        .with_intra_threads(2)
        .map_err(|e| e.to_string())?
        .commit_from_file(&model)
        .map_err(|e| format!("Cannot load model {}: {e}", model.display()))?;

    let mut outputs: Vec<Vec<f32>> = Vec::new();
    for &tile in &tiles {
        let input = tile_tensor(&frame, width, height, tile);
        let size = TILE as usize;
        let tensor = ort::value::Tensor::from_array((
            [1usize, 3, size, size],
            input.into_boxed_slice(),
        ))
        .map_err(|e| e.to_string())?;
        let result = session
            .run(ort::inputs![tensor].map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
        // ort rc.9: try_extract_tensor returns an ndarray view.
        let view = result[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        outputs.push(view.iter().copied().collect());
    }
    let slices: Vec<&[f32]> = outputs.iter().map(|o| o.as_slice()).collect();
    Ok(detect_from_tiles(&slices, &tiles, 0.2)
        .into_iter()
        .map(|d| PersonBox {
            x0: d.x0,
            y0: d.y0,
            x1: d.x1,
            y1: d.y1,
            score: d.score,
        })
        .collect())
}
