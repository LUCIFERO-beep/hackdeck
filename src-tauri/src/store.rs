use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

use crate::scope;

pub const MAX_HISTORY: usize = 250;
pub const MAX_OUTPUT_TAIL: usize = 12_000;

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Scope {
    pub id: String,
    pub label: String,
    #[serde(rename = "type")]
    pub scope_type: String,
    pub value: String,
    pub notes: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub tool_id: String,
    pub tool_name: String,
    pub kind: String,
    pub args: String,
    pub target: String,
    pub scope_id: String,
    pub scope_label: String,
    pub started_at: String,
    pub ended_at: String,
    pub duration_ms: u64,
    pub exit_code: Option<i32>,
    pub status: String,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    #[serde(default = "default_ai_provider")]
    pub provider: String,
    #[serde(default = "default_ai_base_url")]
    pub base_url: String,
    #[serde(default = "default_ai_model")]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_true")]
    pub auto_install: bool,
    #[serde(default = "default_max_steps")]
    pub max_steps: u32,
}

fn default_ai_provider() -> String {
    "openai".into()
}

fn default_ai_base_url() -> String {
    "https://api.openai.com/v1".into()
}

fn default_ai_model() -> String {
    "gpt-4o-mini".into()
}

fn default_true() -> bool {
    true
}

fn default_max_steps() -> u32 {
    8
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            provider: default_ai_provider(),
            base_url: default_ai_base_url(),
            model: default_ai_model(),
            api_key: String::new(),
            auto_install: true,
            max_steps: default_max_steps(),
        }
    }
}

impl AiSettings {
    pub fn normalize(&mut self) {
        if self.provider.trim().is_empty() {
            self.provider = default_ai_provider();
        }
        if self.base_url.trim().is_empty() {
            self.base_url = default_ai_base_url();
        }
        if self.model.trim().is_empty() {
            self.model = default_ai_model();
        }
        self.provider = self.provider.trim().to_string();
        self.base_url = self.base_url.trim().to_string();
        self.model = self.model.trim().to_string();
        self.api_key = self.api_key.trim().to_string();
        self.max_steps = self.max_steps.clamp(1, 20);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default = "default_accent")]
    pub accent: String,
    #[serde(default = "default_view")]
    pub last_view: String,
    #[serde(default)]
    pub ai: AiSettings,
}

fn default_accent() -> String {
    "cyan".into()
}

fn default_view() -> String {
    "dashboard".into()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            accent: default_accent(),
            last_view: default_view(),
            ai: AiSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    pub version: u32,
    pub initialized: bool,
    pub scopes: Vec<Scope>,
    pub history: Vec<HistoryEntry>,
    pub settings: Settings,
}

fn make_local_scope() -> Scope {
    Scope {
        id: Uuid::new_v4().to_string(),
        label: "Local loopback".into(),
        scope_type: "local".into(),
        value: "loopback".into(),
        notes: "Default safe playground for localhost and reserved test names.".into(),
        created_at: now_iso(),
    }
}

impl Default for AppData {
    fn default() -> Self {
        Self {
            version: 1,
            initialized: true,
            scopes: vec![make_local_scope()],
            history: Vec::new(),
            settings: Settings::default(),
        }
    }
}

pub struct Store {
    file_path: PathBuf,
    pub data: AppData,
}

pub struct HistoryInput {
    pub tool_id: String,
    pub tool_name: String,
    pub kind: String,
    pub args: String,
    pub target: String,
    pub scope_id: String,
    pub scope_label: String,
    pub started_at: String,
    pub duration_ms: u64,
    pub exit_code: Option<i32>,
    pub status: String,
    pub output: String,
}

fn clamp_text(value: &str, max: usize) -> String {
    if value.len() <= max {
        value.to_string()
    } else {
        let mut start = value.len() - max;
        while !value.is_char_boundary(start) {
            start += 1;
        }
        value[start..].to_string()
    }
}

impl Store {
    pub fn load(dir: &Path) -> Self {
        let file_path = dir.join("hackdeck-data.json");
        let data = match fs::read_to_string(&file_path) {
            Ok(raw) => match serde_json::from_str::<AppData>(&raw) {
                Ok(mut parsed) => {
                    parsed.version = 1;
                    parsed.initialized = true;
                    if parsed.settings.accent.is_empty() {
                        parsed.settings.accent = default_accent();
                    }
                    parsed.settings.ai.normalize();
                    parsed
                }
                Err(_) => {
                    let broken = dir.join(format!(
                        "hackdeck-data.json.broken-{}",
                        Utc::now().timestamp_millis()
                    ));
                    let _ = fs::rename(&file_path, broken);
                    AppData::default()
                }
            },
            Err(_) => AppData::default(),
        };

        let store = Self { file_path, data };
        if !store.file_path.exists() {
            let _ = store.save();
        }
        store
    }

    pub fn save(&self) -> Result<(), String> {
        if let Some(parent) = self.file_path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let temp = self
            .file_path
            .with_extension(format!("{}.tmp", std::process::id()));
        let text = serde_json::to_string_pretty(&self.data).map_err(|error| error.to_string())?;
        fs::write(&temp, text).map_err(|error| error.to_string())?;
        if fs::rename(&temp, &self.file_path).is_err() {
            let _ = fs::remove_file(&self.file_path);
            fs::rename(&temp, &self.file_path).map_err(|error| error.to_string())?;
        }
        Ok(())
    }

    pub fn list_scopes(&self) -> Vec<Scope> {
        let mut scopes = self.data.scopes.clone();
        scopes.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        scopes
    }

    pub fn get_scope(&self, id: &str) -> Option<&Scope> {
        self.data.scopes.iter().find(|scope| scope.id == id)
    }

    pub fn add_scope(&mut self, input: &Value) -> Result<Scope, String> {
        let scope_type = input
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if !scope::is_scope_type(&scope_type) {
            return Err("Choose a valid scope type.".into());
        }
        let raw_value = input
            .get("value")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let value = scope::validate_scope_value(&scope_type, &raw_value)?;

        if self
            .data
            .scopes
            .iter()
            .any(|scope| scope.scope_type == scope_type && scope.value.eq_ignore_ascii_case(&value))
        {
            return Err(format!("That {scope_type} scope already exists."));
        }

        let type_label = scope::SCOPE_TYPES
            .iter()
            .find(|(id, _, _)| *id == scope_type)
            .map(|(_, label, _)| *label)
            .unwrap_or("Scope");
        let label = input
            .get("label")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .chars()
            .take(80)
            .collect::<String>();
        let notes = input
            .get("notes")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .chars()
            .take(500)
            .collect::<String>();

        let entry = Scope {
            id: Uuid::new_v4().to_string(),
            label: if label.is_empty() {
                type_label.to_string()
            } else {
                label
            },
            scope_type,
            value,
            notes,
            created_at: now_iso(),
        };
        self.data.scopes.push(entry.clone());
        self.save()?;
        Ok(entry)
    }

    pub fn remove_scope(&mut self, id: &str) -> Result<(), String> {
        let before = self.data.scopes.len();
        self.data.scopes.retain(|scope| scope.id != id);
        if self.data.scopes.len() == before {
            return Err("Scope not found.".into());
        }
        self.save()?;
        Ok(())
    }

    pub fn list_history(&self) -> Vec<HistoryEntry> {
        self.data.history.clone()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn add_history(&mut self, input: HistoryInput) -> HistoryEntry {
        let record = HistoryEntry {
            id: Uuid::new_v4().to_string(),
            tool_id: input.tool_id.clone(),
            tool_name: if input.tool_name.is_empty() {
                input.tool_id.clone()
            } else {
                input.tool_name.clone()
            },
            kind: input.kind.clone(),
            args: clamp_text(&input.args, 2000),
            target: input.target.chars().take(500).collect(),
            scope_id: input.scope_id,
            scope_label: input.scope_label,
            started_at: input.started_at,
            ended_at: now_iso(),
            duration_ms: input.duration_ms,
            exit_code: input.exit_code,
            status: input.status,
            output: clamp_text(&input.output, MAX_OUTPUT_TAIL),
        };
        self.data.history.insert(0, record.clone());
        if self.data.history.len() > MAX_HISTORY {
            self.data.history.truncate(MAX_HISTORY);
        }
        let _ = self.save();
        record
    }

    pub fn clear_history(&mut self) -> Result<(), String> {
        self.data.history.clear();
        self.save()
    }

    pub fn get_settings(&self) -> Settings {
        self.data.settings.clone()
    }

    pub fn set_settings(&mut self, patch: &Value) -> Settings {
        if let Some(accent) = patch.get("accent").and_then(Value::as_str) {
            self.data.settings.accent = accent.to_string();
        }
        if let Some(view) = patch.get("lastView").and_then(Value::as_str) {
            self.data.settings.last_view = view.to_string();
        }
        if let Some(ai) = patch.get("ai") {
            let target = &mut self.data.settings.ai;
            if let Some(value) = ai.get("provider").and_then(Value::as_str) {
                target.provider = value.trim().to_string();
            }
            if let Some(value) = ai.get("baseUrl").and_then(Value::as_str) {
                target.base_url = value.trim().to_string();
            }
            if let Some(value) = ai.get("model").and_then(Value::as_str) {
                target.model = value.trim().to_string();
            }
            // An empty key means "keep the saved one"; clearing requires the flag.
            if let Some(value) = ai.get("apiKey").and_then(Value::as_str) {
                let trimmed = value.trim();
                if !trimmed.is_empty() {
                    target.api_key = trimmed.to_string();
                }
            }
            if ai.get("clearApiKey").and_then(Value::as_bool) == Some(true) {
                target.api_key.clear();
            }
            if let Some(value) = ai.get("autoInstall").and_then(Value::as_bool) {
                target.auto_install = value;
            }
            if let Some(value) = ai.get("maxSteps").and_then(Value::as_u64) {
                target.max_steps = value.min(20).max(1) as u32;
            }
            target.normalize();
        }
        let _ = self.save();
        self.get_settings()
    }

    pub fn reset(&mut self) -> Result<(), String> {
        self.data = AppData::default();
        self.save()
    }

    /// Settings safe to hand to the renderer or an export: the API key never
    /// leaves the Rust side, only whether one is saved.
    pub fn settings_payload(&self) -> Value {
        let mut settings = self.get_settings();
        let has_key = !settings.ai.api_key.is_empty();
        settings.ai.api_key.clear();
        let mut value = serde_json::to_value(settings).unwrap_or_else(|_| json!({}));
        if let Value::Object(ref mut map) = value {
            if let Some(Value::Object(ref mut ai)) = map.get_mut("ai") {
                ai.insert("hasApiKey".into(), json!(has_key));
            }
        }
        value
    }

    pub fn export_data(&self) -> Value {
        let mut data = serde_json::to_value(&self.data).unwrap_or_else(|_| json!({}));
        if let Some(settings) = data.get_mut("settings") {
            *settings = self.settings_payload();
        }
        json!({
            "exportedAt": now_iso(),
            "app": "HackDeck",
            "data": data
        })
    }

    pub fn file_path(&self) -> &Path {
        &self.file_path
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn store_round_trips_scopes_and_history() {
        let dir = std::env::temp_dir().join(format!("hackdeck-store-test-{}", Uuid::new_v4()));
        let mut store = Store::load(&dir);
        assert_eq!(store.list_scopes().len(), 1);
        assert_eq!(store.list_scopes()[0].scope_type, "local");

        let added = store
            .add_scope(&json!({ "type": "domain", "value": "example.com", "label": "Lab" }))
            .unwrap();
        assert_eq!(added.value, "example.com");
        assert!(store
            .add_scope(&json!({ "type": "domain", "value": "example.com" }))
            .is_err());

        store.add_history(HistoryInput {
            tool_id: "nmap".into(),
            tool_name: "Nmap".into(),
            kind: "run".into(),
            args: "-sV example.com".into(),
            target: "example.com".into(),
            scope_id: added.id.clone(),
            scope_label: "Lab".into(),
            started_at: now_iso(),
            duration_ms: 12,
            exit_code: Some(0),
            status: "success".into(),
            output: "ok".into(),
        });
        assert_eq!(store.list_history().len(), 1);

        let reloaded = Store::load(&dir);
        assert_eq!(reloaded.list_scopes().len(), 2);
        assert_eq!(reloaded.list_history().len(), 1);
        assert_eq!(reloaded.get_settings().accent, "cyan");
        assert_eq!(reloaded.get_settings().ai.provider, "openai");

        let mut store = reloaded;
        let updated = store.set_settings(&json!({
            "ai": { "provider": "ollama", "baseUrl": " http://127.0.0.1:11434/v1 ", "model": "llama3.2", "autoInstall": false, "maxSteps": 99 }
        }));
        assert_eq!(updated.ai.provider, "ollama");
        assert_eq!(updated.ai.base_url, "http://127.0.0.1:11434/v1");
        assert!(!updated.ai.auto_install);
        assert_eq!(updated.ai.max_steps, 20);
        let reloaded = Store::load(&dir);
        assert_eq!(reloaded.get_settings().ai.model, "llama3.2");

        // Keys are stored locally but never handed to the renderer or exports.
        let mut store = reloaded;
        let secret = "sk-test-secret-value";
        store.set_settings(&json!({ "ai": { "apiKey": secret } }));
        assert_eq!(store.get_settings().ai.api_key, secret);
        let public = store.settings_payload();
        assert_eq!(public["ai"]["apiKey"], "");
        assert_eq!(public["ai"]["hasApiKey"], true);
        let export = store.export_data();
        assert_eq!(export["data"]["settings"]["ai"]["apiKey"], "");
        assert_eq!(export["data"]["settings"]["ai"]["hasApiKey"], true);
        assert!(!export.to_string().contains(secret));

        // Blank key keeps the saved one; clearApiKey removes it.
        store.set_settings(&json!({ "ai": { "apiKey": "   " } }));
        assert_eq!(store.get_settings().ai.api_key, secret);
        let cleared = store.set_settings(&json!({ "ai": { "clearApiKey": true } }));
        assert!(cleared.ai.api_key.is_empty());
        assert_eq!(store.settings_payload()["ai"]["hasApiKey"], false);
        assert!(store.get_settings().ai.api_key.is_empty());
        let _ = fs::remove_dir_all(dir);
    }
}
