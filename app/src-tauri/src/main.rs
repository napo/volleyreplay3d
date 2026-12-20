// VolleyReplay3D desktop shell (Tauri 2).
// Phase 3: desktop processing. The Python pipeline stays available as an
// alternative engine: the shell runs one pipeline script at a time inside a
// match folder, streams its log lines to the UI as "pipeline-log" events,
// and can cancel the running step. Project state (app.json) is read and
// written through narrow commands so the frontend never gets raw file
// access. The Rust core comes in a later phase (see APP.md).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod detect;
mod model;

use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::{Emitter, State};

#[derive(Serialize)]
struct StepResult {
    ok: bool,
    log: String,
}

/// The currently running pipeline child, for cancellation.
struct Running(Mutex<Option<Child>>);

/// Allowlist: only the numbered pipeline scripts may run, nothing else.
const PIPELINE_SCRIPTS: [&str; 7] = [
    "01_sfondo.py",
    "02_palla.py",
    "03_voli.py",
    "04_candidati.py",
    "05_giocatrici.py",
    "06_esporta.py",
    "07_video.py",
];

#[derive(Serialize)]
struct ProjectInfo {
    dir: String,
    has_config: bool,
    has_calib: bool,
    has_rallies: bool,
    has_numbers: bool,
    config: Option<String>,
    app_state: Option<String>,
}

/// Inspect a match folder: which project files exist, plus the raw
/// config.json and app.json contents when present.
#[tauri::command]
fn project_info(match_dir: String) -> Result<ProjectInfo, String> {
    let dir = PathBuf::from(&match_dir);
    if !dir.is_dir() {
        return Err(format!("Not a folder: {match_dir}"));
    }
    let read = |name: &str| std::fs::read_to_string(dir.join(name)).ok();
    Ok(ProjectInfo {
        dir: match_dir,
        has_config: dir.join("config.json").exists(),
        has_calib: dir.join("calib.json").exists(),
        has_rallies: dir.join("rallies.csv").exists(),
        has_numbers: dir.join("numeri.json").exists(),
        config: read("config.json"),
        app_state: read("app.json"),
    })
}

/// Persist the processing state machine next to the match files, so a
/// half-processed match resumes where it stopped. Only app.json is writable.
#[tauri::command]
fn write_app_state(match_dir: String, contents: String) -> Result<(), String> {
    let dir = PathBuf::from(&match_dir);
    if !dir.join("config.json").exists() {
        return Err(format!("No config.json in {match_dir}"));
    }
    // Refuse anything that is not valid JSON: app.json must stay parseable.
    serde_json::from_str::<serde_json::Value>(&contents)
        .map_err(|e| format!("app.json is not valid JSON: {e}"))?;
    std::fs::write(dir.join("app.json"), contents)
        .map_err(|e| format!("Could not write app.json: {e}"))
}

/// Run one pipeline step, streaming each log line to the UI as a
/// "pipeline-log" event while it runs. Returns the full log at the end.
#[tauri::command]
async fn run_pipeline_step(
    app: tauri::AppHandle,
    running: State<'_, Running>,
    match_dir: String,
    script: String,
) -> Result<StepResult, String> {
    if !PIPELINE_SCRIPTS.contains(&script.as_str()) {
        return Err(format!("Unknown pipeline script: {script}"));
    }
    let dir = PathBuf::from(&match_dir);
    if !dir.join("config.json").exists() {
        return Err(format!("No config.json in {match_dir}"));
    }
    // Scripts run from the match folder and live in ../../pipeline.
    let script_path = dir.join("../../pipeline").join(&script);
    if !script_path.exists() {
        return Err(format!(
            "Pipeline script not found: {} (the match folder must sit in partite/<name>/)",
            script_path.display()
        ));
    }
    let python = if cfg!(windows) { "python" } else { "python3" };
    let mut child = Command::new(python)
        .arg("-u") // unbuffered: log lines arrive as they are printed
        .arg(&script_path)
        .current_dir(&dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start {python}: {e}"))?;

    // Stream stdout and stderr line by line, from two reader threads.
    let mut readers = Vec::new();
    if let Some(out) = child.stdout.take() {
        let app = app.clone();
        readers.push(std::thread::spawn(move || {
            let mut lines = Vec::new();
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                let _ = app.emit("pipeline-log", &line);
                lines.push(line);
            }
            lines
        }));
    }
    if let Some(err) = child.stderr.take() {
        let app = app.clone();
        readers.push(std::thread::spawn(move || {
            let mut lines = Vec::new();
            for line in BufReader::new(err).lines().map_while(Result::ok) {
                let _ = app.emit("pipeline-log", &line);
                lines.push(line);
            }
            lines
        }));
    }

    // Park the child so cancel_pipeline_step can kill it; poll for exit
    // without holding the lock across the wait.
    *running.0.lock().unwrap() = Some(child);
    let status = loop {
        let done = {
            let mut guard = running.0.lock().unwrap();
            match guard.as_mut() {
                Some(c) => match c.try_wait() {
                    Ok(Some(status)) => {
                        *guard = None;
                        Some(Ok(status))
                    }
                    Ok(None) => None,
                    Err(e) => {
                        *guard = None;
                        Some(Err(e))
                    }
                },
                None => Some(Err(std::io::Error::new(
                    std::io::ErrorKind::Interrupted,
                    "cancelled",
                ))),
            }
        };
        match done {
            Some(result) => break result,
            None => std::thread::sleep(std::time::Duration::from_millis(200)),
        }
    };

    let mut log = String::new();
    for reader in readers {
        if let Ok(lines) = reader.join() {
            for line in lines {
                log.push_str(&line);
                log.push('\n');
            }
        }
    }
    match status {
        Ok(status) => Ok(StepResult {
            ok: status.success(),
            log,
        }),
        Err(e) => Ok(StepResult {
            ok: false,
            log: format!("{log}\nStep stopped: {e}"),
        }),
    }
}

/// Cancel the running pipeline step, if any. Returns whether one was killed.
#[tauri::command]
fn cancel_pipeline_step(running: State<'_, Running>) -> bool {
    let mut guard = running.0.lock().unwrap();
    match guard.as_mut() {
        Some(child) => {
            let killed = child.kill().is_ok();
            *guard = None;
            killed
        }
        None => false,
    }
}

#[tauri::command]
fn probe_video(path: String) -> Result<String, String> {
    let output = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,width,height,r_frame_rate",
            "-of",
            "json",
            &path,
        ])
        .output()
        .map_err(|e| format!("Could not start ffprobe: {e}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).into_owned())
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Running(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            project_info,
            write_app_state,
            run_pipeline_step,
            cancel_pipeline_step,
            probe_video,
            detect::detect_persons_at,
            model::model_status,
            model::download_model
        ])
        .run(tauri::generate_context!())
        .expect("error while running VolleyReplay3D");
}
