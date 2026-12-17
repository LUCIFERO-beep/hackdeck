//! Deck AI: an autonomous operator loop.
//!
//! The model only *proposes* an action as JSON. Rust validates the tool, the
//! target against the authorized scope, parses the arguments, runs the tool,
//! feeds the output back, and repeats until the model finishes or the session
//! is stopped. The model never receives a shell.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::Notify;
use uuid::Uuid;

use crate::catalog::{self, Tool};
use crate::platform;
use crate::runner::{self, Runner};
use crate::scope;
use crate::store::{AiSettings, Scope, Store};

const MAX_OBSERVATION: usize = 6_000;
const MAX_REPLY_CHARS: usize = 24_000;
const MAX_STEPS_LIMIT: u32 = 20;
const RUN_TIMEOUT_SECS: u64 = 300;
const INSTALL_TIMEOUT_SECS: u64 = 600;
/// Slow or queued free-tier endpoints can take minutes to answer the first
/// planning call; the operator UI shows a per-step "Thinking" status while
/// waiting, so a generous ceiling is better than a false timeout.
const LLM_TIMEOUT_SECS: u64 = 300;

#[derive(Debug, Clone)]
pub struct AgentConfig {
    pub provider: String,
    pub base_url: String,
    pub model: String,
    pub api_key: String,
    pub auto_install: bool,
    pub max_steps: u32,
}

impl AgentConfig {
    pub fn from_settings(ai: &AiSettings) -> Self {
        Self {
            provider: ai.provider.clone(),
            base_url: ai.base_url.clone(),
            model: ai.model.clone(),
            api_key: ai.api_key.clone(),
            auto_install: ai.auto_install,
            max_steps: ai.max_steps.clamp(1, MAX_STEPS_LIMIT),
        }
    }

    pub fn apply_overrides(&mut self, value: &Value) {
        if let Some(text) = value.get("provider").and_then(Value::as_str) {
            self.provider = text.trim().to_string();
        }
        if let Some(text) = value.get("baseUrl").and_then(Value::as_str) {
            self.base_url = text.trim().to_string();
        }
        if let Some(text) = value.get("model").and_then(Value::as_str) {
            self.model = text.trim().to_string();
        }
        if let Some(text) = value.get("apiKey").and_then(Value::as_str) {
            self.api_key = text.trim().to_string();
        }
    }
}

/// A running (or last) autonomous session. Kept in app state so the UI can
/// stop it from anywhere.
pub struct AgentHandle {
    pub cancelled: AtomicBool,
    pub active: AtomicBool,
    pub runner: Arc<Runner>,
    pub run_id: Mutex<Option<String>>,
    pub install_id: Mutex<Option<String>>,
    pub notify: Notify,
}

impl AgentHandle {
    fn new(runner: Arc<Runner>) -> Self {
        Self {
            cancelled: AtomicBool::new(false),
            active: AtomicBool::new(true),
            runner,
            run_id: Mutex::new(None),
            install_id: Mutex::new(None),
            notify: Notify::new(),
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        if let Some(run_id) = self.run_id.lock().ok().and_then(|slot| slot.clone()) {
            self.runner.cancel_run(&run_id);
        }
        if let Some(install_id) = self
            .install_id
            .lock()
            .ok()
            .and_then(|slot| slot.clone())
        {
            self.runner.cancel_install(&install_id);
        }
        self.notify.notify_one();
    }
}

#[derive(Default)]
pub struct AgentManager {
    session: Mutex<Option<(String, Arc<AgentHandle>)>>,
}

impl AgentManager {
    pub fn begin(
        self: &Arc<Self>,
        session_id: String,
        runner: Arc<Runner>,
    ) -> Result<Arc<AgentHandle>, String> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| "Agent state is unavailable.".to_string())?;
        if let Some((_, handle)) = guard.as_ref() {
            if handle.active.load(Ordering::SeqCst) {
                return Err(
                    "The AI operator is already running. Stop the active session first.".into(),
                );
            }
        }
        let handle = Arc::new(AgentHandle::new(runner));
        *guard = Some((session_id, handle.clone()));
        Ok(handle)
    }

    pub fn cancel(&self, session_id: Option<&str>) -> Value {
        let guard = match self.session.lock() {
            Ok(guard) => guard,
            Err(_) => return json!({ "ok": false, "error": "Agent state is unavailable." }),
        };
        let Some((current_id, handle)) = guard.as_ref() else {
            return json!({ "ok": false, "error": "No AI session is active." });
        };
        if let Some(requested) = session_id {
            if !requested.is_empty() && requested != current_id {
                return json!({ "ok": false, "error": "That AI session is no longer current." });
            }
        }
        handle.cancel();
        json!({ "ok": true })
    }

    pub fn cancel_all(&self) {
        if let Ok(guard) = self.session.lock() {
            if let Some((_, handle)) = guard.as_ref() {
                handle.cancel();
            }
        }
    }

    pub fn active_session_id(&self) -> Option<String> {
        let guard = self.session.lock().ok()?;
        let (id, handle) = guard.as_ref()?;
        handle
            .active
            .load(Ordering::SeqCst)
            .then(|| id.clone())
    }
}

/// A session snapshot handed to the background task.
pub struct SessionRequest {
    pub session_id: String,
    pub objective: String,
    pub target: String,
    pub scope: Scope,
    pub config: AgentConfig,
    pub auto_install: bool,
    pub max_steps: u32,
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

fn truncate_chars(value: &str, max: usize) -> String {
    value.chars().take(max).collect()
}

fn emit(app: &AppHandle, session_id: &str, event: Value) {
    let Value::Object(mut payload) = event else {
        return;
    };
    payload.insert("sessionId".into(), json!(session_id));
    let _ = app.emit("agent:event", Value::Object(payload));
}

// ---------------------------------------------------------------------------
// OpenAI-compatible chat client
// ---------------------------------------------------------------------------

fn extract_content(value: &Value) -> Option<String> {
    if let Some(content) = value.pointer("/choices/0/message/content") {
        if let Some(text) = content.as_str() {
            return Some(text.to_string());
        }
        if let Some(parts) = content.as_array() {
            let text = parts
                .iter()
                .filter_map(|part| part.get("text").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("");
            if !text.trim().is_empty() {
                return Some(text);
            }
        }
    }
    value
        .pointer("/choices/0/text")
        .and_then(Value::as_str)
        .map(str::to_string)
}

pub async fn chat(config: &AgentConfig, messages: &[Value]) -> Result<String, String> {
    let base = config.base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("Set an AI provider base URL in the AI connection panel.".into());
    }
    let parsed = url::Url::parse(base)
        .map_err(|_| "The AI provider base URL is not a valid URL.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("The AI provider base URL must start with http:// or https://.".into());
    }
    let model = config.model.trim();
    if model.is_empty() {
        return Err("Set a model name in the AI connection panel.".into());
    }
    let endpoint = if base.ends_with("/chat/completions") {
        base.to_string()
    } else {
        format!("{base}/chat/completions")
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(LLM_TIMEOUT_SECS))
        .build()
        .map_err(|error| format!("Could not create the HTTP client: {error}"))?;

    let mut request = client.post(&endpoint).json(&json!({
        "model": model,
        "messages": messages,
        "stream": false
    }));
    if !config.api_key.trim().is_empty() {
        request = request.bearer_auth(config.api_key.trim());
    }
    if config.provider == "openrouter" {
        request = request
            .header("HTTP-Referer", "https://hackdeck.local")
            .header("X-Title", "HackDeck");
    }

    let response = request.send().await.map_err(|error| {
        if error.is_timeout() {
            format!("The AI provider at {base} did not reply in time.")
        } else {
            format!("Could not reach the AI provider at {base}: {error}")
        }
    })?;
    let status = response.status();
    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("Could not read the AI provider response: {error}"))?;
    let body = String::from_utf8_lossy(&bytes).to_string();

    if !status.is_success() {
        let detail = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|value| {
                value
                    .pointer("/error/message")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .unwrap_or_else(|| truncate_chars(body.trim(), 400));
        return Err(format!(
            "AI provider returned HTTP {}: {detail}",
            status.as_u16()
        ));
    }

    let parsed: Value = serde_json::from_str(&body).map_err(|_| {
        "The AI provider returned a non-JSON response. Check the base URL (it usually ends with /v1)."
            .to_string()
    })?;
    extract_content(&parsed).ok_or_else(|| {
        "The AI provider response did not include a message. Check that the model name is valid."
            .to_string()
    })
}

// ---------------------------------------------------------------------------
// Action parsing and prompt building
// ---------------------------------------------------------------------------

pub fn parse_action(reply: &str) -> Result<Value, String> {
    let text = reply.trim();
    if text.is_empty() {
        return Err("The model returned an empty reply. Expected one JSON object.".into());
    }
    let Some(start) = text.find('{') else {
        return Err(
            "Reply was not JSON. Reply with one JSON object such as {\"action\":\"finish\",\"summary\":\"...\"}."
                .into(),
        );
    };
    let Some(end) = text.rfind('}') else {
        return Err("Reply was not valid JSON. Reply with one JSON object.".into());
    };
    if end < start {
        return Err("Reply was not valid JSON. Reply with one JSON object.".into());
    }
    let value: Value = serde_json::from_str(&text[start..=end])
        .map_err(|error| format!("Invalid JSON ({error}). Reply with ONE valid JSON object."))?;
    let Some(object) = value.as_object() else {
        return Err("Reply must be a JSON object.".into());
    };
    let raw = object
        .get("action")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let action = match raw.as_str() {
        "run" | "run_tool" | "execute" | "execute_tool" | "scan" => "run",
        "install" | "install_tool" => "install",
        "finish" | "done" | "complete" | "final" | "stop" => "finish",
        "" if object.contains_key("summary") => "finish",
        "" if object.contains_key("tool") => "run",
        other => {
            return Err(format!(
                "Unknown action \"{other}\". Use \"run\", \"install\", or \"finish\"."
            ))
        }
    };
    let mut normalized = object.clone();
    normalized.insert("action".into(), json!(action));
    if !normalized.contains_key("tool") {
        if let Some(value) = normalized.get("toolId").cloned() {
            normalized.insert("tool".into(), value);
        } else if let Some(value) = normalized.get("tool_id").cloned() {
            normalized.insert("tool".into(), value);
        }
    }
    if !normalized.contains_key("args") {
        if let Some(value) = normalized.get("arguments").cloned() {
            normalized.insert("args".into(), value);
        } else if let Some(value) = normalized.get("arg").cloned() {
            normalized.insert("args".into(), value);
        }
    }
    Ok(Value::Object(normalized))
}

fn build_tools_section(detection: &[Value]) -> String {
    let installed: HashMap<&str, bool> = detection
        .iter()
        .filter_map(|state| {
            Some((
                state.get("id")?.as_str()?,
                state.get("installed")?.as_bool()?,
            ))
        })
        .collect();
    let mut lines = String::new();
    for tool in catalog::tools() {
        if !tool.is_cli() {
            continue;
        }
        let ready = installed.get(tool.id.as_str()).copied().unwrap_or(false);
        let manager = platform::get_plan(tool, platform::platform_key())
            .map(|plan| plan.manager.clone())
            .unwrap_or_else(|| "manual".into());
        let example = tool
            .examples
            .as_ref()
            .and_then(|list| list.first())
            .cloned()
            .unwrap_or_default();
        let description = truncate_chars(tool.description.trim(), 100);
        lines.push_str(&format!(
            "- id={} | name={} | target={} | risk={} | {} | command={} | install={} | example args={} | {}\n",
            tool.id,
            tool.name,
            tool.target_mode(),
            tool.risk.as_deref().unwrap_or("local"),
            if ready { "INSTALLED" } else { "MISSING" },
            tool.command.as_deref().unwrap_or(""),
            manager,
            example,
            description
        ));
    }
    lines
}

fn build_workflows_section() -> String {
    let mut out = String::new();
    for workflow in catalog::workflows() {
        let steps: Vec<String> = workflow
            .steps
            .iter()
            .map(|step| format!("{} [{}]", step.tool_id, step.args.replace('\n', " ")))
            .collect();
        out.push_str(&format!(
            "- {} (id={}, target={}): {}\n",
            workflow.name,
            workflow.id,
            workflow.target_mode,
            steps.join(" -> ")
        ));
    }
    out
}

pub fn build_system_prompt(
    scope: &Scope,
    target: &str,
    max_steps: u32,
    auto_install: bool,
    detection: &[Value],
) -> String {
    format!(
        "You are Deck AI, the autonomous operator inside HackDeck, a security workbench.\n\
You plan and run open-source security tools on the user's authorized target, read their output, and report concrete findings.\n\n\
## Authorization boundary (hard rule)\n\
- The ONLY target you may operate on is inside this authorized scope: label=\"{label}\", type={scope_type}, value={scope_value}.\n\
- Primary target given by the user: {target}.\n\
- Never choose a target outside the scope, never try to widen the scope, and never run tools against third-party or unrelated hosts. Rust re-checks every target against the scope and blocks anything outside it.\n\
- Prefer non-destructive, read-only checks. Do not run denial-of-service, destructive payloads, or actions that modify the target unless the objective explicitly asks for them and they are inside the scope.\n\n\
## How you work\n\
- You have at most {max_steps} steps. Each step is ONE action: run one installed tool, install one missing tool, or finish.\n\
- Think briefly before acting. Start with broad discovery, then narrow down based on what the previous output actually showed.\n\
- Prefer tools marked INSTALLED. If a tool you need is MISSING and auto-install is on, use the install action first, then run it in a later step.\n\
- Auto-install is currently {auto_mode}. If it is OFF, never request install; finish with recommendations instead.\n\
- Always pass a concrete target in the \"target\" field for tools whose target is not \"none\". Use an empty string for tools with target \"none\".\n\
- \"args\" is a JSON array of argument strings, for example [\"-sV\",\"-T4\",\"127.0.0.1\"]. The runner passes each element as ONE argument, so an argument containing spaces or quotes (such as the code for \"python -c\") must be a single array element — never rely on your own quote characters. Plain strings are also accepted, but the array form is preferred. No pipes, redirects, subshells, or chained commands.\n\
- Do not repeat a command that already succeeded. Keep commands bounded and fast (avoid full port ranges or heavy brute force unless the objective requires it).\n\
- After each action you receive an OBSERVATION containing the status, exit code, and output tail. Base your next action on the observation.\n\
- When the objective is achieved or no useful step remains, return the finish action with a concise summary, concrete findings grounded in the tool output, and recommended next steps for attack or defense.\n\n\
## Reply format (strict)\n\
Reply with ONE JSON object and NOTHING else. No markdown fences, no commentary outside JSON.\n\
Allowed shapes:\n\
{{\"thought\":\"one short sentence\",\"action\":\"run\",\"tool\":\"<tool id>\",\"target\":\"<target inside scope or empty>\",\"args\":[\"<argument>\",\"<another argument>\"],\"reason\":\"<short why>\"}}\n\
{{\"thought\":\"one short sentence\",\"action\":\"install\",\"tool\":\"<tool id>\",\"reason\":\"<short why>\"}}\n\
{{\"thought\":\"one short sentence\",\"action\":\"finish\",\"summary\":\"<what you did and learned>\",\"findings\":[\"<finding>\"],\"recommendations\":[\"<next step for attack or defense>\"]}}\n\n\
## Workflows available in HackDeck (use as playbooks when relevant)\n{workflows}\n\
## Tool catalog (use only these tool ids)\n{tools}\n",
        label = scope.label,
        scope_type = scope.scope_type,
        scope_value = scope.value,
        target = if target.trim().is_empty() {
            "(none given)"
        } else {
            target.trim()
        },
        max_steps = max_steps,
        auto_mode = if auto_install { "ON" } else { "OFF" },
        workflows = build_workflows_section(),
        tools = build_tools_section(detection),
    )
}

fn string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(|item| truncate_chars(item.trim(), 500))
            .filter(|item| !item.is_empty())
            .take(12)
            .collect(),
        Some(Value::String(text)) if !text.trim().is_empty() => {
            vec![truncate_chars(text.trim(), 500)]
        }
        _ => Vec::new(),
    }
}

fn observe(messages: &mut Vec<Value>, observation: String, step: u32, max_steps: u32) {
    messages.push(json!({
        "role": "user",
        "content": format!(
            "OBSERVATION\n{observation}\n\nSteps used: {step}/{max_steps}. Reply with the next single JSON action, or finish."
        )
    }));
}

fn emit_blocked(app: &AppHandle, session_id: &str, step: u32, action: &str, tool_id: &str, reason: &str) {
    emit(
        app,
        session_id,
        json!({
            "type": "blocked",
            "step": step,
            "action": action,
            "toolId": tool_id,
            "reason": reason
        }),
    );
}

fn args_to_string(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(text)) => truncate_chars(text.trim(), 4000),
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(runner::quote_for_parser)
            .collect::<Vec<_>>()
            .join(" "),
        _ => String::new(),
    }
}

fn preview_command(tool: &Tool, args: &str) -> String {
    let command = tool.command.clone().unwrap_or_default();
    match runner::parse_args(args) {
        Ok(argv) => runner::format_command(&command, &argv),
        Err(_) => format!("{command} {args}").trim().to_string(),
    }
}

// ---------------------------------------------------------------------------
// The autonomous loop
// ---------------------------------------------------------------------------

pub async fn run_session(
    app: AppHandle,
    store: Arc<Mutex<Store>>,
    runner: Arc<Runner>,
    handle: Arc<AgentHandle>,
    request: SessionRequest,
) {
    let started = Instant::now();
    let sid = request.session_id.clone();
    let mut final_status = "completed";
    let mut final_error: Option<String> = None;
    let mut steps_used: u32 = 0;

    emit(
        &app,
        &sid,
        json!({
            "type": "status",
            "phase": "preparing",
            "text": "Scanning installed tools and compiling the operator brief…"
        }),
    );

    let detection = platform::detect_all().await;
    let installed: HashMap<String, bool> = detection
        .iter()
        .filter_map(|state| {
            Some((
                state.get("id")?.as_str()?.to_string(),
                state.get("installed")?.as_bool()?,
            ))
        })
        .collect();

    if handle.is_cancelled() {
        final_status = "stopped";
    } else {
        let installed_count = detection
            .iter()
            .filter(|state| {
                state.get("installed").and_then(Value::as_bool).unwrap_or(false)
                    && state.get("kind").and_then(Value::as_str) == Some("cli")
            })
            .count();
        emit(
            &app,
            &sid,
            json!({
                "type": "status",
                "phase": "preparing",
                "text": format!("{installed_count} CLI tools detected. Asking {} to plan the first step…", request.config.model)
            }),
        );
    }

    let system_prompt = build_system_prompt(
        &request.scope,
        &request.target,
        request.max_steps,
        request.auto_install,
        &detection,
    );
    let mut messages: Vec<Value> = vec![
        json!({ "role": "system", "content": system_prompt }),
        json!({
            "role": "user",
            "content": format!(
                "OBJECTIVE: {}\nPRIMARY TARGET: {}\nAUTHORIZED SCOPE: {} ({}: {})\nMax steps: {}\nAuto-install: {}\n\nBegin. Reply with the next single JSON action.",
                request.objective,
                if request.target.trim().is_empty() { "(none given)" } else { request.target.trim() },
                request.scope.label,
                request.scope.scope_type,
                request.scope.value,
                request.max_steps,
                if request.auto_install { "ON" } else { "OFF" }
            )
        }),
    ];

    let mut finished = false;

    while final_status == "completed" && !finished && steps_used < request.max_steps {
        if handle.is_cancelled() {
            final_status = "stopped";
            break;
        }
        let step = steps_used + 1;
        emit(
            &app,
            &sid,
            json!({
                "type": "status",
                "phase": "thinking",
                "step": step,
                "maxSteps": request.max_steps,
                "text": format!("Thinking — step {step} of {}…", request.max_steps)
            }),
        );

        let reply = {
            let fut = chat(&request.config, &messages);
            tokio::pin!(fut);
            tokio::select! {
                result = &mut fut => result,
                _ = handle.notify.notified() => {
                    final_status = "stopped";
                    break;
                }
            }
        };
        let reply = match reply {
            Ok(text) => text,
            Err(error) => {
                if handle.is_cancelled() {
                    final_status = "stopped";
                } else {
                    final_status = "error";
                    final_error = Some(error.clone());
                    emit(&app, &sid, json!({ "type": "error", "step": step, "error": error }));
                }
                break;
            }
        };
        steps_used = step;
        let trimmed = truncate_chars(reply.trim(), MAX_REPLY_CHARS);

        let action = match parse_action(&trimmed) {
            Ok(action) => action,
            Err(error) => {
                emit(
                    &app,
                    &sid,
                    json!({
                        "type": "notice",
                        "tone": "warning",
                        "step": step,
                        "text": format!("The model reply was not a valid action: {error}")
                    }),
                );
                messages.push(json!({ "role": "assistant", "content": trimmed }));
                observe(
                    &mut messages,
                    format!("blocked: true\nreason: {error}\nReturn ONE valid JSON action object."),
                    step,
                    request.max_steps,
                );
                continue;
            }
        };

        if let Some(thought) = action
            .get("thought")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|text| !text.is_empty())
        {
            emit(
                &app,
                &sid,
                json!({
                    "type": "thought",
                    "step": step,
                    "text": truncate_chars(thought, 600)
                }),
            );
        }

        messages.push(json!({ "role": "assistant", "content": trimmed }));
        let kind = action.get("action").and_then(Value::as_str).unwrap_or("");
        let reason = action
            .get("reason")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .chars()
            .take(500)
            .collect::<String>();

        if kind == "finish" {
            let summary = truncate_chars(
                action
                    .get("summary")
                    .and_then(Value::as_str)
                    .unwrap_or("The operator finished without a summary.")
                    .trim(),
                4000,
            );
            let findings = string_list(action.get("findings"));
            let recommendations = string_list(action.get("recommendations"));
            emit(
                &app,
                &sid,
                json!({
                    "type": "finish",
                    "step": step,
                    "summary": summary,
                    "findings": findings,
                    "recommendations": recommendations
                }),
            );
            finished = true;
            break;
        }

        if kind == "install" {
            let tool_id = action
                .get("tool")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            let Some(tool) = catalog::get_tool(&tool_id) else {
                let reason = format!("Unknown tool id \"{tool_id}\". Use an id from the catalog.");
                emit_blocked(&app, &sid, step, "install", &tool_id, &reason);
                observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
                continue;
            };
            if !tool.is_cli() {
                let reason = format!("{} is a web resource, not an installable CLI tool.", tool.name);
                emit_blocked(&app, &sid, step, "install", &tool.id, &reason);
                observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
                continue;
            }
            if !request.auto_install {
                let reason = format!(
                    "Auto-install is disabled for this session, so {} cannot be installed automatically. Continue with installed tools or finish with a recommendation to install it.",
                    tool.name
                );
                emit_blocked(&app, &sid, step, "install", &tool.id, &reason);
                observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
                continue;
            }
            let plan = platform::resolve_install_plan(tool);
            if !plan.ok || plan.builtin {
                let reason = if plan.builtin {
                    format!("{} is built in on this platform and cannot be installed.", tool.name)
                } else {
                    plan.error
                        .clone()
                        .unwrap_or_else(|| format!("No automatic install plan is available for {}.", tool.name))
                };
                emit_blocked(&app, &sid, step, "install", &tool.id, &reason);
                observe(
                    &mut messages,
                    format!("blocked: true\nreason: {reason}\nTell the user to install it manually from the tool details panel."),
                    step,
                    request.max_steps,
                );
                continue;
            }

            emit(
                &app,
                &sid,
                json!({
                    "type": "action",
                    "step": step,
                    "action": "install",
                    "toolId": tool.id,
                    "toolName": tool.name,
                    "target": "",
                    "command": plan.display,
                    "args": "",
                    "reason": reason,
                    "scopeLabel": request.scope.label
                }),
            );

            let started_install = runner
                .clone()
                .start_install(app.clone(), store.clone(), tool.id.clone())
                .await;
            let install_id = match started_install
                .get("ok")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                true => started_install
                    .get("installId")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                false => {
                    let reason = started_install
                        .get("error")
                        .and_then(Value::as_str)
                        .unwrap_or("The installer could not start.")
                        .to_string();
                    emit_blocked(&app, &sid, step, "install", &tool.id, &reason);
                    observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
                    continue;
                }
            };
            if let Ok(mut slot) = handle.install_id.lock() {
                *slot = Some(install_id.clone());
            }

            let deadline = Instant::now() + Duration::from_secs(INSTALL_TIMEOUT_SECS);
            let mut timed_out = false;
            loop {
                if handle.is_cancelled() {
                    break;
                }
                if !runner.install_running(&tool.id) {
                    break;
                }
                if Instant::now() >= deadline {
                    timed_out = true;
                    runner.cancel_install(&install_id);
                    break;
                }
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(300)) => {}
                    _ = handle.notify.notified() => { break; }
                }
            }
            if let Ok(mut slot) = handle.install_id.lock() {
                *slot = None;
            }

            let cancelled = handle.is_cancelled();
            let state = platform::detect_tool(tool).await;
            let now_installed = state
                .get("installed")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let status = if cancelled {
                "cancelled"
            } else if timed_out {
                "timeout"
            } else if now_installed {
                "success"
            } else {
                "failed"
            };
            let summary = if now_installed {
                format!("{} is installed and ready.", tool.name)
            } else if timed_out {
                format!("Installing {} exceeded the {}s limit and was stopped.", tool.name, INSTALL_TIMEOUT_SECS)
            } else if cancelled {
                format!("Installing {} was stopped.", tool.name)
            } else {
                format!("{} did not become detectable after the installer finished. Check the console output.", tool.name)
            };

            emit(
                &app,
                &sid,
                json!({
                    "type": "result",
                    "step": step,
                    "action": "install",
                    "toolId": tool.id,
                    "toolName": tool.name,
                    "status": status,
                    "exitCode": Value::Null,
                    "durationMs": Value::Null,
                    "installed": now_installed,
                    "summary": summary,
                    "output": ""
                }),
            );

            if cancelled {
                final_status = "stopped";
                break;
            }

            observe(
                &mut messages,
                format!(
                    "blocked: false\naction: install {}\nstatus: {status}\ninstalled: {now_installed}\nsummary: {summary}",
                    tool.id
                ),
                step,
                request.max_steps,
            );
            continue;
        }

        // kind == "run"
        let tool_id = action
            .get("tool")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let Some(tool) = catalog::get_tool(&tool_id) else {
            let reason = format!("Unknown tool id \"{tool_id}\". Use an id from the catalog.");
            emit_blocked(&app, &sid, step, "run", &tool_id, &reason);
            observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
            continue;
        };
        if !tool.is_cli() {
            let reason = format!("{} is a web resource, not a runnable CLI tool.", tool.name);
            emit_blocked(&app, &sid, step, "run", &tool.id, &reason);
            observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
            continue;
        }

        let mut target = action
            .get("target")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if tool.target_mode() == "none" {
            target.clear();
        } else {
            if target.is_empty() {
                let reason = format!("A target is required for {}.", tool.name);
                emit_blocked(&app, &sid, step, "run", &tool.id, &reason);
                observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
                continue;
            }
            let check = scope::target_matches_scope(
                &request.scope.scope_type,
                &request.scope.value,
                &target,
            );
            if !check.ok {
                let reason = check
                    .reason
                    .unwrap_or_else(|| "The target does not match the selected scope.".into());
                emit_blocked(&app, &sid, step, "run", &tool.id, &reason);
                observe(
                    &mut messages,
                    format!("blocked: true\nreason: {reason}\nOnly targets inside the selected scope can be used."),
                    step,
                    request.max_steps,
                );
                continue;
            }
        }

        let args = args_to_string(action.get("args"));
        let runner_installed = installed.get(&tool.id).copied().unwrap_or(false);
        let _ = runner_installed;

        emit(
            &app,
            &sid,
            json!({
                "type": "action",
                "step": step,
                "action": "run",
                "toolId": tool.id,
                "toolName": tool.name,
                "target": target,
                "command": preview_command(tool, &args),
                "args": args,
                "reason": reason,
                "scopeLabel": request.scope.label
            }),
        );

        let run_id = Uuid::new_v4().to_string();
        if let Ok(mut slot) = handle.run_id.lock() {
            *slot = Some(run_id.clone());
        }
        let payload = json!({
            "toolId": tool.id,
            "args": args,
            "target": target,
            "scopeId": request.scope.id,
            "acknowledge": true,
            "runId": run_id,
            "meta": { "agentSessionId": sid, "agentStep": step }
        });
        let outcome = runner
            .clone()
            .run_and_wait(
                app.clone(),
                store.clone(),
                payload,
                Duration::from_secs(RUN_TIMEOUT_SECS),
            )
            .await;
        if let Ok(mut slot) = handle.run_id.lock() {
            *slot = None;
        }

        if outcome.get("status").is_none() {
            let reason = outcome
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("The tool could not be started.")
                .to_string();
            emit_blocked(&app, &sid, step, "run", &tool.id, &reason);
            observe(&mut messages, format!("blocked: true\nreason: {reason}"), step, request.max_steps);
            continue;
        }

        let status = outcome
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or("error")
            .to_string();
        let exit_code = outcome.get("exitCode").cloned().unwrap_or(Value::Null);
        let duration_ms = outcome
            .get("durationMs")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let output = outcome
            .get("output")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let error_note = outcome
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let output_tail = clamp_tail(&output, MAX_OBSERVATION);
        let summary = match status.as_str() {
            "success" => format!("Exited 0 in {duration_ms} ms."),
            "cancelled" => "The process was stopped.".to_string(),
            _ if !error_note.is_empty() => error_note.clone(),
            _ => format!("Exited with code {} in {duration_ms} ms.", exit_code),
        };

        emit(
            &app,
            &sid,
            json!({
                "type": "result",
                "step": step,
                "action": "run",
                "toolId": tool.id,
                "toolName": tool.name,
                "status": status,
                "exitCode": exit_code,
                "durationMs": duration_ms,
                "summary": summary,
                "output": output_tail
            }),
        );

        if handle.is_cancelled() {
            final_status = "stopped";
            break;
        }

        let shown = if output_tail.trim().is_empty() {
            "(no output)".to_string()
        } else {
            format!("```\n{}\n```", output_tail.trim_end())
        };
        observe(
            &mut messages,
            format!(
                "blocked: false\naction: run {}\ntarget: {}\nargs: {}\nstatus: {status}\nexitCode: {exit_code}\ndurationMs: {duration_ms}\nsummary: {summary}\noutputTail:\n{shown}",
                tool.id,
                if target.is_empty() { "(none)" } else { target.as_str() },
                args
            ),
            step,
            request.max_steps,
        );
    }

    if final_status == "completed" && !finished {
        let summary = if steps_used >= request.max_steps {
            format!(
                "The operator reached the {}-step limit before returning a final report. Review the log above, then start another run with a narrower objective if you want to continue.",
                request.max_steps
            )
        } else {
            "The operator stopped before returning a final report.".to_string()
        };
        emit(
            &app,
            &sid,
            json!({
                "type": "finish",
                "step": steps_used,
                "summary": summary,
                "findings": [],
                "recommendations": []
            }),
        );
    } else if final_status == "stopped" {
        emit(
            &app,
            &sid,
            json!({
                "type": "notice",
                "tone": "warning",
                "text": "Operator stopped. The active process tree was terminated and no further actions will run."
            }),
        );
    }

    handle.active.store(false, Ordering::SeqCst);
    emit(
        &app,
        &sid,
        json!({
            "type": "done",
            "status": final_status,
            "steps": steps_used,
            "durationMs": started.elapsed().as_millis() as u64,
            "error": final_error
        }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_openai_content_variants() {
        let plain = json!({ "choices": [{ "message": { "content": "hello" } }] });
        assert_eq!(extract_content(&plain).as_deref(), Some("hello"));
        let parts = json!({
            "choices": [{ "message": { "content": [ { "type": "text", "text": "a" }, { "type": "text", "text": "b" } ] } }]
        });
        assert_eq!(extract_content(&parts).as_deref(), Some("ab"));
        let legacy = json!({ "choices": [{ "text": "legacy" }] });
        assert_eq!(extract_content(&legacy).as_deref(), Some("legacy"));
        assert!(extract_content(&json!({ "choices": [] })).is_none());
    }

    #[test]
    fn parses_actions_with_aliases_and_fences() {
        let run = parse_action(
            "```json\n{\"action\":\"run_tool\",\"toolId\":\"nmap\",\"target\":\"127.0.0.1\",\"arguments\":\"-sV 127.0.0.1\",\"thought\":\"start\"}\n```",
        )
        .unwrap();
        assert_eq!(run["action"], "run");
        assert_eq!(run["tool"], "nmap");
        assert_eq!(run["args"], "-sV 127.0.0.1");

        let install = parse_action("{\"action\":\"install\",\"tool\":\"nuclei\"}").unwrap();
        assert_eq!(install["action"], "install");

        let finish = parse_action("{\"summary\":\"done\",\"findings\":[\"x\"]}").unwrap();
        assert_eq!(finish["action"], "finish");

        assert!(parse_action("not json at all").is_err());
        assert!(parse_action("{\"action\":\"rm -rf\",\"tool\":\"x\"}").is_err());
        assert!(parse_action("{\"action\":\"run\",\"tool\":\"nmap\"} trailing").is_ok());
    }

    #[test]
    fn args_accept_strings_and_arrays() {
        assert_eq!(
            args_to_string(Some(&json!("  -sV 127.0.0.1 "))),
            "-sV 127.0.0.1"
        );
        assert_eq!(
            args_to_string(Some(&json!(["-oN", "my scan.txt"]))),
            "-oN \"my scan.txt\""
        );
        assert_eq!(args_to_string(None), "");
    }

    #[test]
    fn prompt_contains_scope_tools_and_rules() {
        let scope = Scope {
            id: "s1".into(),
            label: "Local loopback".into(),
            scope_type: "local".into(),
            value: "loopback".into(),
            notes: String::new(),
            created_at: String::new(),
        };
        let detection = vec![
            json!({ "id": "nmap", "installed": true, "kind": "cli" }),
            json!({ "id": "sqlmap", "installed": false, "kind": "cli" }),
        ];
        let prompt = build_system_prompt(&scope, "127.0.0.1", 8, true, &detection);
        assert!(prompt.contains("type=local, value=loopback"));
        assert!(prompt.contains("id=nmap"));
        assert!(prompt.contains("INSTALLED"));
        assert!(prompt.contains("id=sqlmap"));
        assert!(prompt.contains("MISSING"));
        assert!(prompt.contains("Auto-install is currently ON"));
        assert!(prompt.contains("\"action\":\"finish\""));
        assert!(prompt.contains("JSON array of argument strings"));
        assert!(prompt.contains("\"args\":[\"<argument>\""));
        assert!(!prompt.contains("web resources"));
    }

    #[test]
    fn lists_are_trimmed_and_bounded() {
        let list = string_list(Some(&json!(["  one  ", "", 5, "two"])));
        assert_eq!(list, vec!["one".to_string(), "two".to_string()]);
        let single = string_list(Some(&json!(" only ")));
        assert_eq!(single, vec!["only".to_string()]);
        assert!(string_list(None).is_empty());
    }
}
