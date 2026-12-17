use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::sync::oneshot;
use uuid::Uuid;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use crate::catalog::{get_tool, Tool};
use crate::platform;
use crate::scope::target_matches_scope;
use crate::store::Store;

const MAX_HISTORY_OUTPUT: usize = 12_000;
const MAX_LIVE_OUTPUT: usize = 4 * 1024 * 1024;

pub fn parse_args(input: &str) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut has_token = false;
    let chars: Vec<char> = input.chars().collect();
    let mut index = 0;

    while index < chars.len() {
        let ch = chars[index];

        if let Some(active) = quote {
            if ch == active {
                quote = None;
            } else if active == '"'
                && ch == '\\'
                && matches!(chars.get(index + 1), Some('"') | Some('\\'))
            {
                current.push(chars[index + 1]);
                index += 1;
            } else {
                current.push(ch);
            }
            index += 1;
            continue;
        }

        if ch == '"' || ch == '\'' {
            quote = Some(ch);
            has_token = true;
            index += 1;
            continue;
        }

        if ch.is_whitespace() {
            if has_token || !current.is_empty() {
                args.push(std::mem::take(&mut current));
                has_token = false;
            }
            index += 1;
            continue;
        }

        current.push(ch);
        has_token = true;
        index += 1;
    }

    if quote.is_some() {
        return Err("Unclosed quote in argument string.".into());
    }
    if has_token || !current.is_empty() {
        args.push(current);
    }
    Ok(args)
}

fn needs_quotes(value: &str) -> bool {
    value.chars().any(|c| c.is_whitespace() || c == '"')
}

pub fn quote_for_parser(value: &str) -> String {
    if !needs_quotes(value) {
        return value.to_string();
    }
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

pub fn display_arg(value: &str) -> String {
    if needs_quotes(value) {
        format!("\"{}\"", value.replace('"', "\\\""))
    } else {
        value.to_string()
    }
}

pub fn format_command(command: &str, args: &[String]) -> String {
    let mut parts = vec![command.to_string()];
    parts.extend(args.iter().map(|arg| display_arg(arg)));
    parts.join(" ")
}

pub fn fill_target(template: &str, target: &str) -> String {
    template.replace("{{target}}", &quote_for_parser(target))
}

fn clamp_tail(value: &str, max: usize) -> String {
    if value.len() <= max {
        return value.to_string();
    }
    let mut start = value.len() - max;
    while !value.is_char_boundary(start) {
        start += 1;
    }
    value[start..].to_string()
}

#[derive(Default)]
struct SharedOutput {
    text: Mutex<String>,
    bytes: AtomicUsize,
}

impl SharedOutput {
    fn append(&self, chunk: &str) {
        if self.bytes.load(Ordering::Relaxed) > MAX_LIVE_OUTPUT {
            return;
        }
        self.bytes.fetch_add(chunk.len(), Ordering::Relaxed);
        if let Ok(mut text) = self.text.lock() {
            text.push_str(chunk);
            if text.len() > MAX_LIVE_OUTPUT {
                let tail = clamp_tail(text.as_str(), MAX_LIVE_OUTPUT);
                *text = tail;
            }
        }
    }

    fn snapshot(&self) -> String {
        self.text
            .lock()
            .map(|text| text.clone())
            .unwrap_or_default()
    }
}

#[derive(Default)]
pub struct ProcessHandle {
    pid: Mutex<Option<u32>>,
    cancelled: AtomicBool,
}

impl ProcessHandle {
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        let pid = self.pid.lock().ok().and_then(|value| *value);
        if let Some(pid) = pid {
            kill_tree(pid);
        }
    }

    fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }
}

fn kill_tree(pid: u32) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("taskkill")
            .args(["/pid", &pid.to_string(), "/T", "/F"])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .creation_flags(0x0800_0000)
            .status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let term = |target: String| {
            let _ = std::process::Command::new("kill")
                .args(["-TERM", &target])
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status();
        };
        term(format!("-{pid}"));
        term(pid.to_string());
    }
}

#[derive(Clone, Copy)]
struct EventNames {
    start: &'static str,
    output: &'static str,
    exit: &'static str,
    id_key: &'static str,
}

static RUN_EVENTS: EventNames = EventNames {
    start: "tool:run-start",
    output: "tool:run-output",
    exit: "tool:run-exit",
    id_key: "runId",
};

static INSTALL_EVENTS: EventNames = EventNames {
    start: "tool:install-start",
    output: "tool:install-output",
    exit: "tool:install-exit",
    id_key: "installId",
};

fn pump<R>(
    mut reader: R,
    stream: &'static str,
    app: AppHandle,
    events: EventNames,
    id: String,
    output: Arc<SharedOutput>,
) -> tokio::task::JoinHandle<()>
where
    R: AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let mut buffer = [0u8; 8192];
        loop {
            match reader.read(&mut buffer).await {
                Ok(0) | Err(_) => break,
                Ok(read) => {
                    let chunk = String::from_utf8_lossy(&buffer[..read]).to_string();
                    output.append(&chunk);
                    let mut payload = serde_json::Map::new();
                    payload.insert(events.id_key.to_string(), json!(id));
                    payload.insert("stream".into(), json!(stream));
                    payload.insert("chunk".into(), json!(chunk));
                    let _ = app.emit(events.output, Value::Object(payload));
                }
            }
        }
    })
}

struct SpawnRequest {
    bin: String,
    args: Vec<String>,
    cwd: PathBuf,
}

async fn spawn_process(
    request: SpawnRequest,
    app: AppHandle,
    events: EventNames,
    id: String,
    output: Arc<SharedOutput>,
    handle: Arc<ProcessHandle>,
) -> Result<tokio::process::Child, String> {
    let mut command = platform::command_for(&request.bin, &request.args);
    command
        .current_dir(&request.cwd)
        .kill_on_drop(false);
    platform::apply_stdio(&mut command);

    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start {}: {error}", request.bin))?;

    if let Ok(mut pid) = handle.pid.lock() {
        *pid = child.id();
    }

    if let Some(stdout) = child.stdout.take() {
        pump(
            stdout,
            "stdout",
            app.clone(),
            events,
            id.clone(),
            output.clone(),
        );
    }
    if let Some(stderr) = child.stderr.take() {
        pump(
            stderr,
            "stderr",
            app.clone(),
            events,
            id.clone(),
            output.clone(),
        );
    }

    Ok(child)
}

struct StepResult {
    code: Option<i32>,
    error: Option<String>,
}

pub struct Runner {
    runs: Mutex<HashMap<String, Arc<ProcessHandle>>>,
    installs: Mutex<HashMap<String, Arc<ProcessHandle>>>,
    locks: Mutex<HashSet<String>>,
}

impl Default for Runner {
    fn default() -> Self {
        Self::new()
    }
}

impl Runner {
    pub fn new() -> Self {
        Self {
            runs: Mutex::new(HashMap::new()),
            installs: Mutex::new(HashMap::new()),
            locks: Mutex::new(HashSet::new()),
        }
    }

    pub fn cancel_run(&self, run_id: &str) -> Value {
        let handle = self
            .runs
            .lock()
            .ok()
            .and_then(|runs| runs.get(run_id).cloned());
        match handle {
            Some(handle) => {
                handle.cancel();
                json!({ "ok": true })
            }
            None => json!({ "ok": false, "error": "Run not found." }),
        }
    }

    pub fn cancel_install(&self, install_id: &str) -> Value {
        let handle = self
            .installs
            .lock()
            .ok()
            .and_then(|installs| installs.get(install_id).cloned());
        match handle {
            Some(handle) => {
                handle.cancel();
                json!({ "ok": true })
            }
            None => json!({ "ok": false, "error": "Install not found." }),
        }
    }

    /// Returns true while an install for `tool_id` is still in progress.
    pub fn install_running(&self, tool_id: &str) -> bool {
        self.locks
            .lock()
            .map(|locks| locks.contains(tool_id))
            .unwrap_or(false)
    }

    pub fn dispose(&self) {
        for handle in self
            .runs
            .lock()
            .map(|runs| runs.values().cloned().collect::<Vec<_>>())
            .unwrap_or_default()
        {
            handle.cancel();
        }
        for handle in self
            .installs
            .lock()
            .map(|installs| installs.values().cloned().collect::<Vec<_>>())
            .unwrap_or_default()
        {
            handle.cancel();
        }
    }

    pub async fn run(
        self: Arc<Self>,
        app: AppHandle,
        store: Arc<Mutex<Store>>,
        payload: Value,
    ) -> Value {
        self.run_inner(app, store, payload, None).await
    }

    /// Starts a run and waits for it to finish, returning the same payload the
    /// `tool:run-exit` event carries (plus `ok`). Used by the autonomous agent.
    pub async fn run_and_wait(
        self: Arc<Self>,
        app: AppHandle,
        store: Arc<Mutex<Store>>,
        payload: Value,
        timeout: std::time::Duration,
    ) -> Value {
        let (tx, rx) = oneshot::channel::<Value>();
        let started = self.clone().run_inner(app, store, payload, Some(tx)).await;
        if started.get("ok").and_then(Value::as_bool) != Some(true) {
            return started;
        }
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(mut exit)) => {
                if let Value::Object(ref mut map) = exit {
                    map.insert("ok".into(), json!(true));
                }
                exit
            }
            Ok(Err(_)) => json!({
                "ok": false,
                "status": "error",
                "error": "The run ended without reporting a result."
            }),
            Err(_) => {
                if let Some(run_id) = started.get("runId").and_then(Value::as_str) {
                    self.cancel_run(run_id);
                }
                json!({
                    "ok": false,
                    "status": "timeout",
                    "error": format!(
                        "The command exceeded the {}-second limit and was stopped.",
                        timeout.as_secs()
                    )
                })
            }
        }
    }

    async fn run_inner(
        self: Arc<Self>,
        app: AppHandle,
        store: Arc<Mutex<Store>>,
        payload: Value,
        waiter: Option<oneshot::Sender<Value>>,
    ) -> Value {
        let tool_id = payload.get("toolId").and_then(Value::as_str).unwrap_or("");
        let Some(tool) = get_tool(tool_id) else {
            return json!({ "ok": false, "error": "Unknown tool." });
        };
        if !tool.is_cli() {
            return json!({ "ok": false, "error": "This entry is a web resource, not a runnable tool." });
        }
        if payload.get("acknowledge").and_then(Value::as_bool) != Some(true) {
            return json!({ "ok": false, "error": "Confirm that you own the target or have written authorization before running a tool." });
        }

        let target = payload
            .get("target")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let mut scope_label = String::new();
        let mut scope_id = String::new();
        let is_path_target = tool.target_mode() == "path";

        if tool.target_mode() != "none" {
            if target.is_empty() {
                return json!({ "ok": false, "error": "A target is required for this tool." });
            }
            let requested_scope = payload
                .get("scopeId")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if requested_scope.is_empty() {
                return json!({ "ok": false, "error": "Select an authorized scope for this target." });
            }
            let scope = store
                .lock()
                .ok()
                .and_then(|store| store.get_scope(&requested_scope).cloned());
            let Some(scope) = scope else {
                return json!({ "ok": false, "error": "The selected scope no longer exists. Add or refresh a scope." });
            };
            let check = target_matches_scope(&scope.scope_type, &scope.value, &target);
            if !check.ok {
                return json!({
                    "ok": false,
                    "error": check.reason.unwrap_or_else(|| "The target does not match the selected scope.".into())
                });
            }
            scope_label = scope.label;
            scope_id = scope.id;
        }

        let detection = platform::detect_tool(tool).await;
        let installed = detection
            .get("installed")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        if !installed {
            return json!({ "ok": false, "error": format!("{} is not installed. Install it first, then refresh detection.", tool.name) });
        }
        if is_path_target && !std::path::Path::new(&target).exists() {
            return json!({ "ok": false, "error": format!("Target path does not exist: {target}") });
        }

        let args_text = payload
            .get("args")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .or_else(|| tool.examples.as_ref().and_then(|list| list.first().cloned()))
            .unwrap_or_default();
        let substituted = fill_target(&args_text, &target);
        let argv = match parse_args(&substituted) {
            Ok(argv) => argv,
            Err(error) => return json!({ "ok": false, "error": error }),
        };

        let bin = platform::find_tool_binary(tool)
            .map(|(_, path)| path.to_string_lossy().to_string())
            .unwrap_or_else(|| tool.command.clone().unwrap_or_default());
        let cwd = if is_path_target {
            let path = std::path::Path::new(&target);
            if path.is_dir() {
                path.to_path_buf()
            } else {
                path.parent().map(PathBuf::from).unwrap_or_else(platform::home_dir)
            }
        } else {
            platform::home_dir()
        };

        let run_id = payload
            .get("runId")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let started_at = crate::store::now_iso();
        let started = Instant::now();
        let output = Arc::new(SharedOutput::default());
        let handle = Arc::new(ProcessHandle::default());
        if let Ok(mut runs) = self.runs.lock() {
            runs.insert(run_id.clone(), handle.clone());
        }

        let meta = payload.get("meta").cloned().unwrap_or(Value::Null);
        let scope_label_for_event = scope_label.clone();
        let _ = app.emit(
            RUN_EVENTS.start,
            json!({
                "runId": run_id,
                "toolId": tool.id,
                "toolName": tool.name,
                "command": format_command(&bin, &argv),
                "args": args_text,
                "target": target,
                "scopeLabel": scope_label_for_event,
                "cwd": cwd.to_string_lossy(),
                "meta": meta,
                "startedAt": started_at
            }),
        );

        let child = match spawn_process(
            SpawnRequest {
                bin: bin.clone(),
                args: argv.clone(),
                cwd,
            },
            app.clone(),
            RUN_EVENTS,
            run_id.clone(),
            output.clone(),
            handle.clone(),
        )
        .await
        {
            Ok(child) => child,
            Err(error) => {
                if let Ok(mut runs) = self.runs.lock() {
                    runs.remove(&run_id);
                }
                let message = error.clone();
                let _ = app.emit(
                    RUN_EVENTS.exit,
                    json!({
                        "runId": run_id,
                        "toolId": tool.id,
                        "toolName": tool.name,
                        "status": "error",
                        "exitCode": Value::Null,
                        "error": message,
                        "durationMs": started.elapsed().as_millis() as u64,
                        "output": "",
                        "meta": meta
                    }),
                );
                return json!({ "ok": false, "error": format!("Could not start {}: {error}", tool.name) });
            }
        };

        let result_run_id = run_id.clone();
        tokio::spawn(async move {
            let mut child = child;
            let status = child.wait().await;
            // Give the readers a moment to flush the final chunk.
            tokio::time::sleep(std::time::Duration::from_millis(30)).await;

            let duration_ms = started.elapsed().as_millis() as u64;
            let exit_code = status.as_ref().ok().and_then(|status| status.code());
            let error_message = status.as_ref().err().map(|error| error.to_string());
            let cancelled = handle.is_cancelled();
            let status_text = if cancelled {
                "cancelled"
            } else if error_message.is_some() {
                "error"
            } else if exit_code == Some(0) {
                "success"
            } else {
                "failed"
            };
            let output_tail = output.snapshot();

            if let Ok(mut store) = store.lock() {
                let _ = store.add_history(crate::store::HistoryInput {
                    tool_id: tool.id.clone(),
                    tool_name: tool.name.clone(),
                    kind: "run".into(),
                    args: args_text,
                    target: target.clone(),
                    scope_id,
                    scope_label,
                    started_at,
                    duration_ms,
                    exit_code,
                    status: status_text.into(),
                    output: output_tail.clone(),
                });
            }

            if let Ok(mut runs) = self.runs.lock() {
                runs.remove(&run_id);
            }

            let exit_payload = json!({
                "runId": run_id,
                "toolId": tool.id,
                "toolName": tool.name,
                "status": status_text,
                "exitCode": exit_code,
                "signal": Value::Null,
                "error": error_message,
                "durationMs": duration_ms,
                "output": clamp_tail(&output_tail, MAX_HISTORY_OUTPUT),
                "meta": meta
            });
            let _ = app.emit(RUN_EVENTS.exit, exit_payload.clone());
            if let Some(waiter) = waiter {
                let _ = waiter.send(exit_payload);
            }
        });

        json!({ "ok": true, "runId": result_run_id })
    }

    pub async fn start_install(
        self: Arc<Self>,
        app: AppHandle,
        store: Arc<Mutex<Store>>,
        tool_id: String,
    ) -> Value {
        let Some(tool) = get_tool(&tool_id) else {
            return json!({ "ok": false, "error": "Unknown tool." });
        };
        if !tool.is_cli() {
            return json!({ "ok": false, "error": "Web resources do not need installation." });
        }
        if let Ok(mut locks) = self.locks.lock() {
            if locks.contains(&tool.id) {
                return json!({ "ok": false, "error": format!("{} is already being installed.", tool.name) });
            }
            locks.insert(tool.id.clone());
        }

        let install_id = Uuid::new_v4().to_string();
        let handle = Arc::new(ProcessHandle::default());
        if let Ok(mut installs) = self.installs.lock() {
            installs.insert(install_id.clone(), handle.clone());
        }

        let runner = self.clone();
        let tool = tool.clone();
        let id = install_id.clone();
        tokio::spawn(async move {
            run_install_task(runner, app, store, tool, id, handle).await;
        });

        json!({ "ok": true, "installId": install_id })
    }
}

async fn run_install_task(
    runner: Arc<Runner>,
    app: AppHandle,
    store: Arc<Mutex<Store>>,
    tool: Tool,
    install_id: String,
    handle: Arc<ProcessHandle>,
) {
    let started = Instant::now();
    let started_at = crate::store::now_iso();
    let output = Arc::new(SharedOutput::default());
    let events = INSTALL_EVENTS;

    let plan = platform::resolve_install_plan(&tool);

    let blocked = |status: &str, error: String, manual_url: Option<String>, state: Value| {
        json!({
            "installId": install_id,
            "toolId": tool.id,
            "toolName": tool.name,
            "status": status,
            "exitCode": Value::Null,
            "error": error,
            "manualUrl": manual_url,
            "display": plan.display,
            "durationMs": started.elapsed().as_millis() as u64,
            "output": "",
            "state": state
        })
    };

    if !plan.ok {
        runner.release_install(&tool.id, &install_id);
        let _ = app.emit(
            events.exit,
            blocked(
                "blocked",
                plan.error.clone().unwrap_or_else(|| "This install plan is not available.".into()),
                plan.manual_url.clone(),
                json!({ "id": tool.id, "installed": false }),
            ),
        );
        return;
    }

    if plan.builtin {
        runner.release_install(&tool.id, &install_id);
        let _ = app.emit(
            events.exit,
            json!({
                "installId": install_id,
                "toolId": tool.id,
                "toolName": tool.name,
                "status": "blocked",
                "exitCode": Value::Null,
                "error": "This tool is expected to be built in on this platform. Try Refresh detection.",
                "display": plan.display,
                "durationMs": 0,
                "output": "",
                "state": { "id": tool.id, "installed": false }
            }),
        );
        return;
    }

    let _ = app.emit(
        events.start,
        json!({
            "installId": install_id,
            "toolId": tool.id,
            "toolName": tool.name,
            "command": plan.display,
            "startedAt": started_at
        }),
    );

    let result;

    if plan.needs_pipx {
        emit_system(
            &app,
            events,
            &install_id,
            &output,
            "\npipx is missing. Installing pipx first...\n",
        );
        let python = plan.bin.clone().unwrap_or_default();
        let prep = run_step(
            &app,
            events,
            &install_id,
            &output,
            &handle,
            &python,
            &[
                "-m".into(),
                "pip".into(),
                "install".into(),
                "--user".into(),
                "pipx".into(),
            ],
            None,
        )
        .await;

        if handle.is_cancelled() || prep.code == Some(0) {
            if handle.is_cancelled() {
                result = prep;
            } else {
                let bin = plan.bin.clone().unwrap_or_default();
                result = run_step(
                    &app,
                    events,
                    &install_id,
                    &output,
                    &handle,
                    &bin,
                    &plan.args,
                    Some(&format!("Installing {}...", tool.name)),
                )
                .await;
            }
        } else {
            emit_system(
                &app,
                events,
                &install_id,
                &output,
                "pipx installation failed. Install pipx from the Toolchain page, then retry.\n",
            );
            result = prep;
        }
    } else {
        let bin = plan.bin.clone().unwrap_or_default();
        result = run_step(
            &app,
            events,
            &install_id,
            &output,
            &handle,
            &bin,
            &plan.args,
            Some(&format!("Installing {}...", tool.name)),
        )
        .await;
    }

    let state = platform::detect_tool(&tool).await;
    let installed = state
        .get("installed")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let cancelled = handle.is_cancelled();
    let success = !cancelled && result.code == Some(0);
    let status = if cancelled {
        "cancelled"
    } else if success {
        "success"
    } else {
        "failed"
    };
    let warning = if success && !installed {
        "The installer finished, but the command is not detectable yet. Restart HackDeck or refresh detection."
    } else {
        ""
    };
    let duration_ms = started.elapsed().as_millis() as u64;
    let output_tail = output.snapshot();

    if let Ok(mut store) = store.lock() {
        let _ = store.add_history(crate::store::HistoryInput {
            tool_id: tool.id.clone(),
            tool_name: tool.name.clone(),
            kind: "install".into(),
            args: plan.display.clone(),
            target: String::new(),
            scope_id: String::new(),
            scope_label: String::new(),
            started_at,
            duration_ms,
            exit_code: result.code,
            status: status.into(),
            output: output_tail.clone(),
        });
    }

    runner.release_install(&tool.id, &install_id);
    let _ = app.emit(
        events.exit,
        json!({
            "installId": install_id,
            "toolId": tool.id,
            "toolName": tool.name,
            "status": status,
            "exitCode": result.code,
            "signal": Value::Null,
            "error": result.error,
            "warning": warning,
            "display": plan.display,
            "durationMs": duration_ms,
            "output": clamp_tail(&output_tail, MAX_HISTORY_OUTPUT),
            "state": state
        }),
    );
}

impl Runner {
    fn release_install(&self, tool_id: &str, install_id: &str) {
        if let Ok(mut locks) = self.locks.lock() {
            locks.remove(tool_id);
        }
        if let Ok(mut installs) = self.installs.lock() {
            installs.remove(install_id);
        }
    }
}

fn emit_system(
    app: &AppHandle,
    events: EventNames,
    id: &str,
    output: &Arc<SharedOutput>,
    text: &str,
) {
    output.append(text);
    let mut payload = serde_json::Map::new();
    payload.insert(events.id_key.to_string(), json!(id));
    payload.insert("stream".into(), json!("system"));
    payload.insert("chunk".into(), json!(text));
    let _ = app.emit(events.output, Value::Object(payload));
}

async fn run_step(
    app: &AppHandle,
    events: EventNames,
    id: &str,
    output: &Arc<SharedOutput>,
    handle: &Arc<ProcessHandle>,
    bin: &str,
    args: &[String],
    label: Option<&str>,
) -> StepResult {
    if handle.is_cancelled() {
        return StepResult {
            code: None,
            error: Some("Install cancelled.".into()),
        };
    }
    if let Some(label) = label {
        emit_system(app, events, id, output, &format!("\n{label}\n"));
    }

    let child = spawn_process(
        SpawnRequest {
            bin: bin.to_string(),
            args: args.to_vec(),
            cwd: platform::home_dir(),
        },
        app.clone(),
        events,
        id.to_string(),
        output.clone(),
        handle.clone(),
    )
    .await;

    let mut child = match child {
        Ok(child) => child,
        Err(error) => {
            emit_system(app, events, id, output, &format!("Could not start installer: {error}\n"));
            return StepResult {
                code: None,
                error: Some(error),
            };
        }
    };

    match child.wait().await {
        Ok(status) => {
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
            StepResult {
                code: status.code(),
                error: None,
            }
        }
        Err(error) => StepResult {
            code: None,
            error: Some(error.to_string()),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_args_splits_and_preserves_paths() {
        assert_eq!(parse_args("").unwrap(), Vec::<String>::new());
        assert_eq!(parse_args("   \t\n ").unwrap(), Vec::<String>::new());
        assert_eq!(
            parse_args("-sV -T4 127.0.0.1").unwrap(),
            vec!["-sV", "-T4", "127.0.0.1"]
        );
        assert_eq!(
            parse_args("-d \"example.com\"").unwrap(),
            vec!["-d", "example.com"]
        );
        assert_eq!(
            parse_args("-oN \"my scan.txt\"").unwrap(),
            vec!["-oN", "my scan.txt"]
        );
        assert_eq!(
            parse_args("-u 'https://example.com/a b'").unwrap(),
            vec!["-u", "https://example.com/a b"]
        );
        assert_eq!(
            parse_args("\"C:\\Program Files\\tool\\bin.exe\" --help").unwrap(),
            vec!["C:\\Program Files\\tool\\bin.exe", "--help"]
        );
        assert_eq!(
            parse_args("\"say \\\"hi\\\"\"").unwrap(),
            vec!["say \"hi\""]
        );
        assert_eq!(
            parse_args("\"back\\\\slash\"").unwrap(),
            vec!["back\\slash"]
        );
        assert_eq!(parse_args("\"\"").unwrap(), vec![""]);
        assert_eq!(parse_args("--flag=\"\"").unwrap(), vec!["--flag="]);
        assert!(parse_args("\"unclosed").is_err());
        assert!(parse_args("'left open").is_err());
    }

    #[test]
    fn quoting_round_trips() {
        assert_eq!(quote_for_parser("example.com"), "example.com");
        assert_eq!(quote_for_parser(""), "");
        assert_eq!(quote_for_parser("my scan.txt"), "\"my scan.txt\"");
        assert_eq!(quote_for_parser("C:\\labs\\target"), "C:\\labs\\target");
        assert_eq!(
            quote_for_parser("C:\\labs\\my target"),
            "\"C:\\\\labs\\\\my target\""
        );
        assert_eq!(quote_for_parser("say \"hi\""), "\"say \\\"hi\\\"\"");

        for value in [
            "example.com",
            "C:\\labs\\my target",
            "say \"hi\"",
            "back\\slash",
            "tab\tand space",
            "a b c",
            "127.0.0.1",
        ] {
            assert_eq!(parse_args(&quote_for_parser(value)).unwrap(), vec![value]);
        }
    }

    #[test]
    fn formatting_and_templates() {
        assert_eq!(
            format_command("nmap", &["-sV".into(), "example.com".into()]),
            "nmap -sV example.com"
        );
        assert_eq!(
            format_command("nmap", &["-oN".into(), "my scan.txt".into()]),
            "nmap -oN \"my scan.txt\""
        );

        assert_eq!(
            parse_args(&fill_target("-d {{target}} -silent", "example.com")).unwrap(),
            vec!["-d", "example.com", "-silent"]
        );
        assert_eq!(
            parse_args(&fill_target("-oN {{target}} --deep", "C:\\labs\\my target")).unwrap(),
            vec!["-oN", "C:\\labs\\my target", "--deep"]
        );
        assert_eq!(fill_target("--help", ""), "--help");
        assert_eq!(
            parse_args(&fill_target("{{target}}", "a\"b")).unwrap(),
            vec!["a\"b"]
        );
    }
}
