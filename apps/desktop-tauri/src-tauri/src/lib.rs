use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::Emitter;
use tauri::Manager;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

struct SidecarState {
    npm_child: Mutex<Option<Child>>,
    shell_child: Mutex<Option<CommandChild>>,
    url: Mutex<Option<String>>,
    token: Mutex<Option<String>>,
    sse_stop: Arc<AtomicBool>,
    sse_running: Arc<AtomicBool>,
    tray_badge: Mutex<u32>,
}

#[tauri::command]
fn host_config(state: tauri::State<'_, SidecarState>) -> Option<serde_json::Value> {
    let url = state.url.lock().ok()?.clone()?;
    let token = state.token.lock().ok()?.clone()?;
    Some(serde_json::json!({ "baseUrl": url, "token": token }))
}

#[tauri::command]
fn tray_badge(state: tauri::State<'_, SidecarState>, count: u32) -> Result<(), String> {
    if let Ok(mut guard) = state.tray_badge.lock() {
        *guard = count;
    }
    Ok(())
}

#[tauri::command]
fn smoke_mode() -> bool {
    std::env::var("NOISHI_SMOKE_RENDERER_OUT").is_ok()
}

#[tauri::command]
fn smoke_interactive() -> bool {
    std::env::var("NOISHI_SMOKE_INTERACTIVE").ok().as_deref() == Some("1")
}

#[tauri::command]
fn smoke_ui() -> bool {
    std::env::var("NOISHI_SMOKE_UI").ok().as_deref() == Some("1")
}

#[tauri::command]
fn smoke_renderer_ready(
    handle: tauri::AppHandle,
    state: tauri::State<'_, SidecarState>,
    platform_ok: bool,
    command_ok: bool,
    sse_ok: bool,
    http_ok: bool,
    session_sse_ok: bool,
    pty_stream_ok: bool,
    extension_ui_ok: bool,
    ui_shell_ok: bool,
) -> Result<(), String> {
    let Some(path) = std::env::var("NOISHI_SMOKE_RENDERER_OUT").ok() else {
        return Ok(());
    };
    let host_ready = state
        .url
        .lock()
        .ok()
        .and_then(|u| u.clone())
        .zip(state.token.lock().ok().and_then(|t| t.clone()))
        .is_some();
    let interactive = std::env::var("NOISHI_SMOKE_INTERACTIVE").ok().as_deref() == Some("1");
    let ui_smoke = std::env::var("NOISHI_SMOKE_UI").ok().as_deref() == Some("1");
    let mut ok = platform_ok && host_ready && command_ok && sse_ok && http_ok;
    if interactive {
        ok = ok && session_sse_ok && pty_stream_ok && extension_ui_ok;
    }
    if ui_smoke {
        ok = ui_shell_ok && platform_ok && host_ready && command_ok && extension_ui_ok && pty_stream_ok;
    }
    let body = serde_json::json!({
        "ok": ok,
        "platformOk": platform_ok,
        "hostReady": host_ready,
        "commandOk": command_ok,
        "sseOk": sse_ok,
        "httpOk": http_ok,
        "sessionSseOk": session_sse_ok,
        "ptyStreamOk": pty_stream_ok,
        "extensionUiOk": extension_ui_ok,
        "uiShellOk": ui_shell_ok,
    });
    std::fs::write(&path, body.to_string()).map_err(|e| e.to_string())?;
    if std::env::var("NOISHI_SMOKE_EXIT").is_ok() {
        handle.exit(0);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(SidecarState {
            npm_child: Mutex::new(None),
            shell_child: Mutex::new(None),
            url: Mutex::new(None),
            token: Mutex::new(None),
            sse_stop: Arc::new(AtomicBool::new(true)),
            sse_running: Arc::new(AtomicBool::new(false)),
            tray_badge: Mutex::new(0),
        })
        .setup(|app| {
            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("Noishi")
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    })
                    .build(app);
            }
            spawn_sidecar(app.handle())?;
            if std::env::var("NOISHI_SMOKE_EXIT").is_ok()
                && std::env::var("NOISHI_SMOKE_RENDERER_OUT").is_err()
                && host_credentials_ready(app.handle())
            {
                let handle = app.handle().clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(2));
                    handle.exit(0);
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            host_config,
            host_env,
            host_run_command,
            host_http,
            host_sse_start,
            host_sse_stop,
            smoke_mode,
            smoke_interactive,
            smoke_ui,
            tray_badge,
            smoke_renderer_ready
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if std::env::var("NOISHI_SMOKE_EXIT").is_err() {
                    let _ = window.hide();
                    api.prevent_close();
                    return;
                }
                if let Some(state) = window.app_handle().try_state::<SidecarState>() {
                    if let Ok(mut npm) = state.npm_child.lock() {
                        if let Some(mut proc) = npm.take() {
                            let _ = proc.kill();
                        }
                    }
                    if let Ok(mut shell) = state.shell_child.lock() {
                        if let Some(proc) = shell.take() {
                            let _ = proc.kill();
                        }
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn repo_root() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("NOISHI_REPO_ROOT") {
        let path = PathBuf::from(p);
        if path.join("apps/host-sidecar").exists() {
            return Some(path);
        }
    }
    if let Ok(manifest) = std::env::var("CARGO_MANIFEST_DIR") {
        let path = PathBuf::from(manifest).join("../../..");
        if path.join("apps/host-sidecar").exists() {
            return Some(path);
        }
    }
    let mut dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    for _ in 0..8 {
        if dir.join("apps/host-sidecar").exists() {
            return Some(dir);
        }
        dir = dir.parent()?.to_path_buf();
    }
    None
}

fn maybe_write_smoke_file(url: &str, token: &str) {
    if let Ok(path) = std::env::var("NOISHI_SMOKE_OUT") {
        let body = serde_json::json!({ "baseUrl": url, "token": token, "ok": true });
        let _ = std::fs::write(path, body.to_string());
    }
}

fn store_host_credentials(
    handle: &tauri::AppHandle,
    url: Option<String>,
    token: Option<String>,
) {
    if let Some(state) = handle.try_state::<SidecarState>() {
        if let Some(url) = url {
            if let Ok(mut u) = state.url.lock() {
                *u = Some(url);
            }
        }
        if let Some(token) = token {
            if let Ok(mut t) = state.token.lock() {
                *t = Some(token);
            }
        }
    }
    if host_credentials_ready(handle) {
        if let Some(state) = handle.try_state::<SidecarState>() {
            let url = state.url.lock().ok().and_then(|u| u.clone());
            let token = state.token.lock().ok().and_then(|t| t.clone());
            if let (Some(url), Some(token)) = (url, token) {
                maybe_write_smoke_file(&url, &token);
            }
        }
    }
}

fn sidecar_credentials(state: &SidecarState) -> Result<(String, String), String> {
    let url = state
        .url
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("sidecar url not ready")?;
    let token = state
        .token
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("sidecar token not ready")?;
    Ok((url, token))
}

#[tauri::command]
fn host_env(state: tauri::State<'_, SidecarState>) -> Result<serde_json::Value, String> {
    let (url, token) = sidecar_credentials(&state)?;
    let response = ureq::get(&format!("{url}/v1/env"))
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| e.to_string())?;
    response.into_json().map_err(|e| e.to_string())
}

#[tauri::command]
fn host_run_command(
    state: tauri::State<'_, SidecarState>,
    command: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (url, token) = sidecar_credentials(&state)?;
    let response = ureq::post(&format!("{url}/v1/command"))
        .set("Authorization", &format!("Bearer {token}"))
        .send_json(serde_json::json!({ "command": command }))
        .map_err(|e| e.to_string())?;
    response.into_json().map_err(|e| e.to_string())
}

fn validate_v1_path(path: &str) -> Result<(), String> {
    if !path.starts_with("/v1/") || path.contains("..") {
        return Err("path not allowed".into());
    }
    Ok(())
}

#[derive(serde::Serialize)]
struct HostHttpResponse {
    status: u16,
    body: serde_json::Value,
}

#[tauri::command]
fn host_http(
    state: tauri::State<'_, SidecarState>,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<HostHttpResponse, String> {
    validate_v1_path(&path)?;
    let (base, token) = sidecar_credentials(&state)?;
    let url = format!("{base}{path}");
    let method_up = method.to_ascii_uppercase();
    let response = match method_up.as_str() {
        "GET" => ureq::get(&url)
            .set("Authorization", &format!("Bearer {token}"))
            .call()
            .map_err(|e| e.to_string())?,
        "POST" => {
            let req = ureq::post(&url).set("Authorization", &format!("Bearer {token}"));
            if let Some(b) = body {
                req.send_json(b).map_err(|e| e.to_string())?
            } else {
                req.send_string("").map_err(|e| e.to_string())?
            }
        }
        _ => return Err("method not allowed".into()),
    };
    let status = response.status();
    let body = response.into_json().unwrap_or(serde_json::Value::Null);
    Ok(HostHttpResponse { status, body })
}

#[derive(Clone, serde::Serialize)]
struct HostSseFrame {
    event: String,
    data: String,
}

fn sse_relay_loop(
    app: &tauri::AppHandle,
    url: &str,
    token: &str,
    stop: &AtomicBool,
) -> Result<(), String> {
    let events_url = format!("{url}/v1/events?token={token}");
    let response = ureq::get(&events_url)
        .call()
        .map_err(|e| e.to_string())?;
    if response.status() >= 400 {
        return Err(format!("sse HTTP {}", response.status()));
    }
    let reader = BufReader::new(response.into_reader());
    let mut current_event = String::from("message");
    let mut data_lines: Vec<String> = Vec::new();
    for line in reader.lines() {
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let line = line.map_err(|e| e.to_string())?;
        if line.is_empty() {
            if !data_lines.is_empty() {
                let data = data_lines.join("\n");
                let _ = app.emit(
                    "host-sse-frame",
                    HostSseFrame {
                        event: current_event.clone(),
                        data,
                    },
                );
                data_lines.clear();
                current_event = "message".into();
            }
            continue;
        }
        if let Some(rest) = line.strip_prefix("event:") {
            current_event = rest.trim().to_string();
        } else if let Some(rest) = line.strip_prefix("data:") {
            data_lines.push(rest.trim_start().to_string());
        }
    }
    Ok(())
}

#[tauri::command]
fn host_sse_start(app: tauri::AppHandle, state: tauri::State<'_, SidecarState>) -> Result<(), String> {
    if state.sse_running.load(Ordering::SeqCst) {
        return Ok(());
    }
    let (url, token) = sidecar_credentials(&state)?;
    state.sse_stop.store(false, Ordering::SeqCst);
    state.sse_running.store(true, Ordering::SeqCst);
    let stop = state.sse_stop.clone();
    let running = state.sse_running.clone();
    let app_handle = app.clone();
    thread::spawn(move || {
        if let Err(err) = sse_relay_loop(&app_handle, &url, &token, &stop) {
            eprintln!("host_sse_start relay: {err}");
        }
        running.store(false, Ordering::SeqCst);
    });
    Ok(())
}

#[tauri::command]
fn host_sse_stop(state: tauri::State<'_, SidecarState>) -> Result<(), String> {
    state.sse_stop.store(true, Ordering::SeqCst);
    Ok(())
}

fn host_credentials_ready(handle: &tauri::AppHandle) -> bool {
    handle
        .try_state::<SidecarState>()
        .map(|s| {
            let url = s.url.lock().ok().and_then(|u| u.clone());
            let token = s.token.lock().ok().and_then(|t| t.clone());
            url.is_some() && token.is_some()
        })
        .unwrap_or(false)
}

fn scan_line(line: &str, url: &mut Option<String>, token: &mut Option<String>) {
    if let Some(rest) = line.strip_prefix("NOISHI_HOST_URL=") {
        *url = Some(rest.trim().to_string());
    }
    if let Some(rest) = line.strip_prefix("NOISHI_HOST_TOKEN=") {
        *token = Some(rest.trim().to_string());
    }
}

fn bundled_host_dir(handle: &tauri::AppHandle) -> Option<PathBuf> {
    if let Ok(dir) = handle.path().resource_dir() {
        let host = dir.join("host");
        if host.exists() {
            return Some(host);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(bin_dir) = exe.parent() {
            let candidates = [
                bin_dir.join("../lib/Noishi/resources/host"),
                bin_dir.join("../share/Noishi/resources/host"),
            ];
            for host in candidates {
                if let Ok(host) = host.canonicalize() {
                    if host.exists() {
                        return Some(host);
                    }
                }
            }
        }
    }
    None
}

fn wait_for_credentials(handle: &tauri::AppHandle, secs: u64) -> bool {
    for _ in 0..secs {
        if host_credentials_ready(handle) {
            return true;
        }
        thread::sleep(Duration::from_secs(1));
    }
    false
}

fn resolve_host_launcher() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join("noishi-host");
            if sibling.exists() {
                return sibling;
            }
        }
    }
    PathBuf::from("noishi-host")
}

fn pump_stdout_credentials(
    handle: &tauri::AppHandle,
    stdout: std::process::ChildStdout,
) -> Result<(), Box<dyn std::error::Error>> {
    let app_handle = handle.clone();
    let (url_tx, url_rx) = std::sync::mpsc::sync_channel::<(Option<String>, Option<String>)>(1);
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        let mut found_url: Option<String> = None;
        let mut found_token: Option<String> = None;
        for line in reader.lines().flatten() {
            scan_line(&line, &mut found_url, &mut found_token);
            if found_url.is_some() && found_token.is_some() {
                store_host_credentials(&app_handle, found_url.clone(), found_token.clone());
                break;
            }
        }
        let _ = url_tx.send((found_url, found_token));
    });
    if let Ok((url, token)) = url_rx.recv_timeout(Duration::from_secs(60)) {
        store_host_credentials(handle, url, token);
    }
    Ok(())
}

fn spawn_standalone_host(
    handle: &tauri::AppHandle,
    host_dir: &Path,
) -> Result<(), Box<dyn std::error::Error>> {
    std::env::set_var("NOISHI_HOST_DIR", host_dir);
    let bin = resolve_host_launcher();
    let mut child = Command::new(&bin)
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()?;
    let stdout = child.stdout.take().ok_or("noishi-host stdout unavailable")?;
    if let Some(state) = handle.try_state::<SidecarState>() {
        if let Ok(mut guard) = state.npm_child.lock() {
            *guard = Some(child);
        }
    }
    pump_stdout_credentials(handle, stdout)?;
    if host_credentials_ready(handle) || wait_for_credentials(handle, 90) {
        return Ok(());
    }
    Err("bundled noishi-host did not publish credentials".into())
}

fn spawn_sidecar(handle: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let bundled = bundled_host_dir(handle);
    if let Some(ref host_dir) = bundled {
        std::env::set_var("NOISHI_HOST_DIR", host_dir);
    }

    if let Ok(sidecar) = handle.shell().sidecar("noishi-host") {
        let (mut rx, shell_child) = sidecar.spawn()?;
        if let Some(state) = handle.try_state::<SidecarState>() {
            if let Ok(mut guard) = state.shell_child.lock() {
                *guard = Some(shell_child);
            }
        }
        let app_handle = handle.clone();
        let (url_tx, url_rx) = std::sync::mpsc::sync_channel::<(Option<String>, Option<String>)>(1);
        tauri::async_runtime::spawn(async move {
            let mut found_url: Option<String> = None;
            let mut found_token: Option<String> = None;
            while let Some(event) = rx.recv().await {
                match event {
                    CommandEvent::Stdout(bytes) => {
                        let line = String::from_utf8_lossy(&bytes);
                        for part in line.lines() {
                            scan_line(part, &mut found_url, &mut found_token);
                        }
                        if found_url.is_some() && found_token.is_some() {
                            store_host_credentials(&app_handle, found_url.clone(), found_token.clone());
                        }
                    }
                    CommandEvent::Terminated(_) => break,
                    _ => {}
                }
                if found_url.is_some() && found_token.is_some() {
                    break;
                }
            }
            let _ = url_tx.send((found_url.clone(), found_token.clone()));
            store_host_credentials(&app_handle, found_url, found_token);
        });
        if let Ok((url, token)) = url_rx.recv_timeout(Duration::from_secs(60)) {
            store_host_credentials(handle, url, token);
        }
        if host_credentials_ready(handle) || wait_for_credentials(handle, 90) {
            return Ok(());
        }
    }

    if let Some(ref host_dir) = bundled {
        return spawn_standalone_host(handle, host_dir);
    }

    let root = repo_root().ok_or("missing repo root")?;
    let mut child = Command::new("npm")
        .args(["run", "start", "--workspace", "@noishi/host-sidecar"])
        .current_dir(&root)
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()?;
    let stdout = child.stdout.take().ok_or("sidecar stdout unavailable")?;
    if let Some(state) = handle.try_state::<SidecarState>() {
        if let Ok(mut guard) = state.npm_child.lock() {
            *guard = Some(child);
        }
    }
    pump_stdout_credentials(handle, stdout)?;
    if host_credentials_ready(handle) || wait_for_credentials(handle, 60) {
        return Ok(());
    }
    Err("dev sidecar (npm) did not publish credentials".into())
}