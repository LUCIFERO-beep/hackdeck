mod agent;
mod catalog;
mod platform;
mod runner;
mod scope;
mod store;

use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use uuid::Uuid;

use agent::{AgentConfig, AgentManager, SessionRequest};
use runner::Runner;
use store::Store;

const DETECT_TTL: Duration = Duration::from_secs(20);

pub struct AppState {
    pub store: Arc<Mutex<Store>>,
    pub runner: Arc<Runner>,
    pub agent: Arc<AgentManager>,
    pub detect_cache: Mutex<Option<(Instant, Vec<Value>)>>,
}

fn lock_store<'a>(state: &'a State<'_, AppState>) -> std::sync::MutexGuard<'a, Store> {
    state
        .store
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[tauri::command]
fn app_info(state: State<'_, AppState>) -> Value {
    let store = lock_store(&state);
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "platform": platform::platform_key(),
        "arch": std::env::consts::ARCH,
        "dataPath": store.file_path().parent().map(|path| path.to_string_lossy().to_string()).unwrap_or_default(),
        "appPath": std::env::current_exe().map(|path| path.to_string_lossy().to_string()).unwrap_or_default(),
        "electron": Value::Null,
        "chrome": Value::Null,
        "node": Value::Null,
        "runtime": "tauri"
    })
}

#[tauri::command]
fn catalog_get() -> Value {
    catalog::payload(platform::platform_key())
}

#[tauri::command]
async fn tools_detect(state: State<'_, AppState>, force: Option<bool>) -> Result<Value, String> {
    let force = force.unwrap_or(false);
    if !force {
        if let Ok(cache) = state.detect_cache.lock() {
            if let Some((at, states)) = cache.as_ref() {
                if at.elapsed() < DETECT_TTL {
                    return Ok(Value::Array(states.clone()));
                }
            }
        }
    }

    let states = platform::detect_all().await;

    if let Ok(mut cache) = state.detect_cache.lock() {
        *cache = Some((Instant::now(), states.clone()));
    }
    Ok(Value::Array(states))
}

#[tauri::command]
async fn tools_run(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: Value,
) -> Result<Value, String> {
    Ok(state
        .runner
        .clone()
        .run(app, state.store.clone(), payload)
        .await)
}

#[tauri::command]
async fn tools_install(
    app: AppHandle,
    state: State<'_, AppState>,
    tool_id: String,
) -> Result<Value, String> {
    Ok(state
        .runner
        .clone()
        .start_install(app, state.store.clone(), tool_id)
        .await)
}

#[tauri::command]
fn tools_cancel(state: State<'_, AppState>, run_id: String) -> Value {
    state.runner.cancel_run(&run_id)
}

#[tauri::command]
fn tools_cancel_install(state: State<'_, AppState>, install_id: String) -> Value {
    state.runner.cancel_install(&install_id)
}

#[tauri::command]
fn scope_list(state: State<'_, AppState>) -> Value {
    json!(lock_store(&state).list_scopes())
}

#[tauri::command]
fn scope_add(state: State<'_, AppState>, input: Value) -> Value {
    match lock_store(&state).add_scope(&input) {
        Ok(scope) => json!({ "ok": true, "scope": scope }),
        Err(error) => json!({ "ok": false, "error": error }),
    }
}

#[tauri::command]
fn scope_remove(state: State<'_, AppState>, id: String) -> Value {
    match lock_store(&state).remove_scope(&id) {
        Ok(()) => json!({ "ok": true }),
        Err(error) => json!({ "ok": false, "error": error }),
    }
}

#[tauri::command]
fn scope_check(state: State<'_, AppState>, scope_id: String, target: String) -> Value {
    let store = lock_store(&state);
    let Some(scope) = store.get_scope(&scope_id) else {
        return json!({ "ok": false, "reason": "The selected scope no longer exists." });
    };
    let result = scope::target_matches_scope(&scope.scope_type, &scope.value, &target);
    json!({ "ok": result.ok, "reason": result.reason })
}

#[tauri::command]
fn history_list(state: State<'_, AppState>) -> Value {
    json!(lock_store(&state).list_history())
}

#[tauri::command]
fn history_clear(state: State<'_, AppState>) -> Value {
    match lock_store(&state).clear_history() {
        Ok(()) => json!({ "ok": true }),
        Err(error) => json!({ "ok": false, "error": error }),
    }
}

#[tauri::command]
async fn history_export(state: State<'_, AppState>) -> Result<Value, String> {
    let data = {
        let store = lock_store(&state);
        store.export_data()
    };
    let default_name = format!(
        "hackdeck-history-{}.json",
        chrono::Local::now().format("%Y-%m-%d")
    );

    let path = tauri::async_runtime::spawn_blocking(move || {
        rfd::FileDialog::new()
            .set_title("Export HackDeck history")
            .set_file_name(default_name)
            .add_filter("JSON", &["json"])
            .save_file()
    })
    .await
    .map_err(|error| error.to_string())?;

    let Some(path) = path else {
        return Ok(json!({ "ok": false, "cancelled": true }));
    };
    let text = serde_json::to_string_pretty(&data).map_err(|error| error.to_string())?;
    std::fs::write(&path, text).map_err(|error| error.to_string())?;
    Ok(json!({ "ok": true, "path": path.to_string_lossy() }))
}

#[tauri::command]
fn settings_get(state: State<'_, AppState>) -> Value {
    lock_store(&state).settings_payload()
}

#[tauri::command]
fn settings_set(state: State<'_, AppState>, patch: Value) -> Value {
    let mut store = lock_store(&state);
    store.set_settings(&patch);
    store.settings_payload()
}

fn validate_provider_config(config: &AgentConfig) -> Result<(), String> {
    let base = config.base_url.trim();
    if base.is_empty() {
        return Err("Set an AI provider base URL first.".into());
    }
    let parsed = url::Url::parse(base).map_err(|_| "The AI provider base URL is not a valid URL.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("The AI provider base URL must start with http:// or https://.".into());
    }
    if config.model.trim().is_empty() {
        return Err("Set a model name first.".into());
    }
    Ok(())
}

/// Starts an autonomous Deck AI session. The renderer sends the objective,
/// target, selected scope, and an authorization acknowledgement. Rust loads
/// the saved provider settings, validates the target against the scope, and
/// runs the operator loop in the background.
#[tauri::command]
async fn agent_start(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Value,
) -> Result<Value, String> {
    let objective = request
        .get("objective")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if objective.chars().count() < 8 {
        return Ok(json!({ "ok": false, "error": "Describe the objective in a few words before launching the operator." }));
    }
    if objective.chars().count() > 2000 {
        return Ok(json!({ "ok": false, "error": "Keep the objective under 2000 characters." }));
    }
    if request.get("acknowledge").and_then(Value::as_bool) != Some(true) {
        return Ok(json!({ "ok": false, "error": "Confirm that you own the target or have written authorization before launching the AI operator." }));
    }

    let target = request
        .get("target")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let scope_id = request
        .get("scopeId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();

    let (scope, mut config) = {
        let store = lock_store(&state);
        let Some(scope) = store.get_scope(&scope_id).cloned() else {
            return Ok(json!({ "ok": false, "error": "Select an authorized scope before launching the AI operator." }));
        };
        (
            scope,
            AgentConfig::from_settings(&store.get_settings().ai),
        )
    };

    if !target.is_empty() {
        let check = scope::target_matches_scope(&scope.scope_type, &scope.value, &target);
        if !check.ok {
            return Ok(json!({
                "ok": false,
                "error": check.reason.unwrap_or_else(|| "The target does not match the selected scope.".into())
            }));
        }
    }

    if let Some(value) = request.get("maxSteps").and_then(Value::as_u64) {
        config.max_steps = value.clamp(1, 20) as u32;
    }
    if let Some(value) = request.get("autoInstall").and_then(Value::as_bool) {
        config.auto_install = value;
    }
    if let Err(error) = validate_provider_config(&config) {
        return Ok(json!({ "ok": false, "error": error }));
    }

    let session_id = Uuid::new_v4().to_string();
    let handle = match state.agent.begin(session_id.clone(), state.runner.clone()) {
        Ok(handle) => handle,
        Err(error) => return Ok(json!({ "ok": false, "error": error })),
    };

    let session = SessionRequest {
        session_id: session_id.clone(),
        objective,
        target,
        scope,
        auto_install: config.auto_install,
        max_steps: config.max_steps.clamp(1, 20),
        config,
    };
    let app_handle = app.clone();
    let store = state.store.clone();
    let runner = state.runner.clone();
    tauri::async_runtime::spawn(async move {
        agent::run_session(app_handle, store, runner, handle, session).await;
    });

    Ok(json!({ "ok": true, "sessionId": session_id }))
}

#[tauri::command]
fn agent_stop(state: State<'_, AppState>, session_id: Option<String>) -> Value {
    state.agent.cancel(session_id.as_deref())
}

#[tauri::command]
fn agent_status(state: State<'_, AppState>) -> Value {
    json!({
        "active": state.agent.active_session_id(),
        "ai": lock_store(&state).settings_payload().get("ai").cloned().unwrap_or(Value::Null)
    })
}

/// Sends a tiny prompt to the configured provider to verify the connection.
#[tauri::command]
async fn agent_test(state: State<'_, AppState>, overrides: Option<Value>) -> Result<Value, String> {
    let mut config = {
        let store = lock_store(&state);
        AgentConfig::from_settings(&store.get_settings().ai)
    };
    if let Some(value) = overrides.as_ref() {
        config.apply_overrides(value);
    }
    if let Err(error) = validate_provider_config(&config) {
        return Ok(json!({ "ok": false, "error": error }));
    }
    let messages = vec![
        json!({ "role": "system", "content": "You are a connectivity check. Reply with the single word: ready" }),
        json!({ "role": "user", "content": "ping" }),
    ];
    match agent::chat(&config, &messages).await {
        Ok(reply) => Ok(json!({ "ok": true, "reply": reply.chars().take(200).collect::<String>() })),
        Err(error) => Ok(json!({ "ok": false, "error": error })),
    }
}

#[tauri::command]
fn open_external(url: String) -> Value {
    match url::Url::parse(&url) {
        Ok(parsed) if parsed.scheme() == "http" || parsed.scheme() == "https" => {
            match open::that(url) {
                Ok(()) => json!({ "ok": true }),
                Err(error) => json!({ "ok": false, "error": error.to_string() }),
            }
        }
        _ => json!({ "ok": false, "error": "Only http and https links are allowed." }),
    }
}

#[tauri::command]
fn open_data_folder(state: State<'_, AppState>) -> Value {
    let path = {
        let store = lock_store(&state);
        store
            .file_path()
            .parent()
            .map(|path| path.to_path_buf())
            .unwrap_or_else(platform::home_dir)
    };
    match open::that(path) {
        Ok(()) => json!({ "ok": true }),
        Err(error) => json!({ "ok": false, "error": error.to_string() }),
    }
}

#[tauri::command]
fn reset_data(state: State<'_, AppState>) -> Value {
    state.agent.cancel_all();
    match lock_store(&state).reset() {
        Ok(()) => json!({ "ok": true }),
        Err(error) => json!({ "ok": false, "error": error }),
    }
}

#[tauri::command]
fn window_minimize(window: tauri::WebviewWindow) -> Value {
    json!({ "ok": window.minimize().is_ok() })
}

#[tauri::command]
fn window_toggle_maximize(window: tauri::WebviewWindow) -> Value {
    let maximized = window.is_maximized().unwrap_or(false);
    let result = if maximized {
        window.unmaximize()
    } else {
        window.maximize()
    };
    json!({ "ok": result.is_ok(), "maximized": window.is_maximized().unwrap_or(false) })
}

#[tauri::command]
fn window_is_maximized(window: tauri::WebviewWindow) -> bool {
    window.is_maximized().unwrap_or(false)
}

#[tauri::command]
fn window_close(window: tauri::WebviewWindow) -> Value {
    json!({ "ok": window.close().is_ok() })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| platform::home_dir().join(".hackdeck"));
            let store = Store::load(&data_dir);
            let runner = Arc::new(Runner::new());
            let agents = Arc::new(AgentManager::default());
            app.manage(AppState {
                store: Arc::new(Mutex::new(store)),
                runner: runner.clone(),
                agent: agents.clone(),
                detect_cache: Mutex::new(None),
            });

            if let Some(window) = app.get_webview_window("main") {
                let handle = window.clone();
                let runner = runner.clone();
                let agents = agents.clone();
                window.on_window_event(move |event| match event {
                    WindowEvent::Resized(_) => {
                        let maximized = handle.is_maximized().unwrap_or(false);
                        let _ = handle.emit("window:maximized", maximized);
                    }
                    WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
                        agents.cancel_all();
                        runner.dispose();
                    }
                    _ => {}
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            catalog_get,
            tools_detect,
            tools_run,
            tools_install,
            tools_cancel,
            tools_cancel_install,
            scope_list,
            scope_add,
            scope_remove,
            scope_check,
            history_list,
            history_clear,
            history_export,
            settings_get,
            settings_set,
            agent_start,
            agent_stop,
            agent_status,
            agent_test,
            open_external,
            open_data_folder,
            reset_data,
            window_minimize,
            window_toggle_maximize,
            window_is_maximized,
            window_close
        ])
        .run(tauri::generate_context!())
        .expect("error while running HackDeck");
}
