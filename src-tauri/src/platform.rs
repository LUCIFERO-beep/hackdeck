use serde_json::{json, Value};
use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::process::Command;

use crate::catalog::{InstallPlan, Tool};

pub fn platform_key() -> &'static str {
    if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    }
}

pub fn home_dir() -> PathBuf {
    env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn existing_dirs(values: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for value in values {
        if value.as_os_str().is_empty() {
            continue;
        }
        let key = value.to_string_lossy().to_lowercase();
        if !seen.insert(key) {
            continue;
        }
        if value.is_dir() {
            out.push(value);
        }
    }
    out
}

fn python_script_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let roots = [
        env::var_os("APPDATA").map(|value| PathBuf::from(value).join("Python")),
        env::var_os("LOCALAPPDATA")
            .map(|value| PathBuf::from(value).join("Programs").join("Python")),
    ];
    for root in roots.into_iter().flatten() {
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if !name.starts_with("python") {
                continue;
            }
            let path = entry.path();
            dirs.push(path.join("Scripts"));
            dirs.push(path);
        }
    }
    dirs
}

pub fn extra_paths() -> Vec<PathBuf> {
    let home = home_dir();
    if cfg!(target_os = "windows") {
        let mut values = vec![
            home.join("go").join("bin"),
            home.join(".local").join("bin"),
            home.join(".cargo").join("bin"),
            home.join("scoop").join("shims"),
            home.join("AppData").join("Roaming").join("npm"),
            home.join("AppData").join("Roaming").join("Python").join("Scripts"),
            home.join("AppData")
                .join("Local")
                .join("Microsoft")
                .join("WinGet")
                .join("Links"),
            home.join("AppData")
                .join("Local")
                .join("Programs")
                .join("Python"),
            PathBuf::from("C:\\Program Files\\Go\\bin"),
            PathBuf::from("C:\\Program Files\\nodejs"),
            PathBuf::from("C:\\ProgramData\\chocolatey\\bin"),
        ];
        values.extend(python_script_dirs());
        return existing_dirs(values);
    }

    existing_dirs(vec![
        home.join(".local").join("bin"),
        home.join("go").join("bin"),
        home.join(".cargo").join("bin"),
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/opt/homebrew/sbin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from("/usr/local/sbin"),
        PathBuf::from("/usr/sbin"),
        PathBuf::from("/sbin"),
    ])
}

pub fn augmented_path() -> String {
    let separator = if cfg!(target_os = "windows") { ';' } else { ':' };
    let current = env::var("PATH").unwrap_or_default();
    let mut parts: Vec<String> = extra_paths()
        .iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect();
    parts.extend(current.split(separator).map(|part| part.to_string()));

    let mut seen = HashSet::new();
    let mut unique = Vec::new();
    for part in parts {
        if part.is_empty() {
            continue;
        }
        let key = if cfg!(target_os = "windows") {
            part.to_lowercase()
        } else {
            part.clone()
        };
        if seen.insert(key) {
            unique.push(part);
        }
    }
    unique.join(&separator.to_string())
}

fn is_executable(path: &Path) -> bool {
    let Ok(metadata) = fs::metadata(path) else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        return metadata.permissions().mode() & 0o111 != 0;
    }
    #[cfg(not(unix))]
    {
        true
    }
}

pub fn find_in_path(command: &str) -> Option<PathBuf> {
    if command.trim().is_empty() {
        return None;
    }
    let direct = Path::new(command);
    if direct.is_absolute() {
        return is_executable(direct).then(|| direct.to_path_buf());
    }

    let path_value = augmented_path();
    let separator = if cfg!(target_os = "windows") { ';' } else { ':' };
    let extensions: Vec<String> = if cfg!(target_os = "windows") {
        env::var("PATHEXT")
            .unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into())
            .split(';')
            .filter(|ext| !ext.is_empty())
            .map(|ext| ext.to_string())
            .collect()
    } else {
        vec![String::new()]
    };

    let has_extension = cfg!(target_os = "windows") && direct.extension().is_some();
    let names: Vec<String> = if has_extension {
        vec![command.to_string()]
    } else {
        extensions
            .iter()
            .map(|extension| format!("{command}{extension}"))
            .collect()
    };

    for dir in path_value.split(separator).filter(|dir| !dir.is_empty()) {
        for name in &names {
            let candidate = Path::new(dir).join(name);
            if is_executable(&candidate) {
                return Some(candidate);
            }
        }
    }
    None
}

fn quote_cmd_arg(value: &str) -> String {
    if !value.chars().any(|c| c.is_whitespace() || "\"&|<>^()%!".contains(c)) {
        return value.to_string();
    }
    format!("\"{}\"", value.replace('"', "\"\""))
}

#[cfg(target_os = "windows")]
fn is_batch(bin: &str) -> bool {
    let lower = bin.to_lowercase();
    lower.ends_with(".cmd") || lower.ends_with(".bat")
}

/// Builds the command line for `cmd.exe /d /s /c` around a batch file.
/// The whole line is wrapped in an extra pair of quotes so paths with
/// spaces survive cmd's `/s` quote stripping.
#[cfg(target_os = "windows")]
pub fn batch_command_line(bin: &str, args: &[String]) -> String {
    let mut inner = format!("\"{bin}\"");
    for arg in args {
        inner.push(' ');
        inner.push_str(&quote_cmd_arg(arg));
    }
    format!("\"{inner}\"")
}

/// Creates a process command for a tool. Batch files go through `cmd.exe`
/// using `raw_arg`, because the CRT argument quoting used by `Command::args`
/// is not understood by cmd.exe and mangles quoted executable paths.
pub fn command_for(bin: &str, args: &[String]) -> Command {
    #[cfg(target_os = "windows")]
    {
        if is_batch(bin) {
            let comspec = env::var("ComSpec").unwrap_or_else(|_| "cmd.exe".into());
            let mut command = Command::new(comspec);
            command.raw_arg(format!("/d /s /c {}", batch_command_line(bin, args)));
            return command;
        }
    }
    let mut command = Command::new(bin);
    command.args(args);
    command
}

pub fn apply_stdio(command: &mut Command) {
    command
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .env("PATH", augmented_path());
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x0800_0000);
    }
}

pub fn clean_version(text: &str) -> String {
    let mut cleaned = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(next) = chars.next() {
                    if next.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            continue;
        }
        cleaned.push(c);
    }
    cleaned
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("")
        .chars()
        .take(120)
        .collect()
}

pub async fn read_version(bin: &Path, args: &[String]) -> String {
    let mut command = command_for(&bin.to_string_lossy(), args);
    command.kill_on_drop(true);
    apply_stdio(&mut command);
    command.stdout(std::process::Stdio::piped());

    let run = async {
        let output = command.output().await.ok()?;
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        let text = clean_version(&format!("{stdout}\n{stderr}"));
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    };

    match tokio::time::timeout(Duration::from_millis(3500), run).await {
        Ok(Some(text)) => text,
        _ => "unknown".to_string(),
    }
}

fn tool_candidates(tool: &Tool) -> Vec<&str> {
    let mut values = Vec::new();
    if let Some(command) = tool.command.as_deref() {
        values.push(command);
    }
    if let Some(extra) = &tool.alt_commands {
        values.extend(extra.iter().map(String::as_str));
    }
    values
}

pub fn find_tool_binary(tool: &Tool) -> Option<(String, PathBuf)> {
    for candidate in tool_candidates(tool) {
        if let Some(path) = find_in_path(candidate) {
            return Some((candidate.to_string(), path));
        }
    }
    None
}

fn version_looks_wrong(text: &str) -> bool {
    let lower = text.trim_start().to_ascii_lowercase();
    lower.starts_with("usage:")
        || lower.contains("is not recognized as an internal or external command")
}

pub async fn detect_tool(tool: &Tool) -> Value {
    if !tool.is_cli() {
        return json!({ "id": tool.id, "installed": true, "kind": "web", "version": "web" });
    }
    let Some((command, path)) = find_tool_binary(tool) else {
        return json!({ "id": tool.id, "installed": false, "kind": "cli", "version": "" });
    };
    let args = tool
        .version_args
        .clone()
        .unwrap_or_else(|| vec!["--version".to_string()]);
    let version = read_version(&path, &args).await;
    // A binary with the right name can still be a different project (for
    // example ProjectDiscovery httpx vs. the Python httpx client). If the
    // version probe only prints a usage banner, treat it as not installed.
    if version_looks_wrong(&version) {
        return json!({
            "id": tool.id,
            "installed": false,
            "kind": "cli",
            "command": command,
            "path": path.to_string_lossy(),
            "version": ""
        });
    }
    json!({
        "id": tool.id,
        "installed": true,
        "kind": "cli",
        "command": command,
        "path": path.to_string_lossy(),
        "version": version
    })
}

/// Detects every cataloged tool, probing version banners in parallel batches.
pub async fn detect_all() -> Vec<Value> {
    let mut states = Vec::new();
    for chunk in crate::catalog::tools().chunks(8) {
        let mut set = tokio::task::JoinSet::new();
        for tool in chunk {
            set.spawn(async move { detect_tool(tool).await });
        }
        while let Some(result) = set.join_next().await {
            if let Ok(state) = result {
                states.push(state);
            }
        }
    }
    states
}

pub fn get_plan<'a>(tool: &'a Tool, platform: &str) -> Option<&'a InstallPlan> {
    tool.install.as_ref().and_then(|plans| plans.get(platform))
}

pub fn describe_install(tool: &Tool, platform: &str) -> String {
    let Some(plan) = get_plan(tool, platform) else {
        return "No automatic install plan for this platform.".into();
    };
    let package = plan.package.as_deref().unwrap_or("");
    let url = plan.url.as_deref().unwrap_or("");
    match plan.manager.as_str() {
        "winget" => format!(
            "winget install --id {package} -e --accept-source-agreements --accept-package-agreements"
        ),
        "brew" => match package.strip_prefix("--cask ") {
            Some(cask) => format!("brew install --cask {cask}"),
            None => format!("brew install {package}"),
        },
        "apt" => format!("sudo apt-get install -y {package}"),
        "pipx" => format!("pipx install {package}"),
        "go" => format!("go install {package}@latest"),
        "gem" => format!("gem install {package}"),
        "cargo" => format!("cargo install {package}"),
        "npm" => format!("npm install -g {package}"),
        "python" => format!("python -m pip install --user {package}"),
        "choco" => format!("choco install -y {package}"),
        "builtin" => "Built in on this platform".into(),
        "manual" => match plan.note.as_deref() {
            Some(note) if !note.is_empty() => format!("Manual install: {url} ({note})"),
            _ => format!("Manual install: {url}"),
        },
        other => format!("Unknown install plan: {other}"),
    }
}

pub fn get_python() -> Option<(String, PathBuf)> {
    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["python", "python3", "py"]
    } else {
        &["python3", "python"]
    };
    for name in candidates {
        if let Some(path) = find_in_path(name) {
            return Some(((*name).to_string(), path));
        }
    }
    None
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedPlan {
    pub ok: bool,
    pub builtin: bool,
    pub needs_pipx: bool,
    pub bin: Option<String>,
    pub args: Vec<String>,
    pub display: String,
    pub error: Option<String>,
    pub manual_url: Option<String>,
    pub python: Option<String>,
    pub manager: String,
}

impl ResolvedPlan {
    fn blocked(display: String, error: String, manual_url: String) -> Self {
        Self {
            ok: false,
            builtin: false,
            needs_pipx: false,
            bin: None,
            args: Vec::new(),
            display,
            error: Some(error),
            manual_url: Some(manual_url),
            python: None,
            manager: String::new(),
        }
    }

    fn ready(manager: &str, bin: PathBuf, args: Vec<String>, display: String) -> Self {
        Self {
            ok: true,
            builtin: false,
            needs_pipx: false,
            bin: Some(bin.to_string_lossy().to_string()),
            args,
            display,
            error: None,
            manual_url: None,
            python: None,
            manager: manager.to_string(),
        }
    }
}

pub fn resolve_install_plan(tool: &Tool) -> ResolvedPlan {
    let platform = platform_key();
    let Some(plan) = get_plan(tool, platform) else {
        return ResolvedPlan::blocked(
            describe_install(tool, platform),
            "No automatic install plan is available for this platform.".into(),
            tool.website.clone(),
        );
    };

    let display = describe_install(tool, platform);
    let package = plan.package.clone().unwrap_or_default();

    if plan.manager == "manual" {
        let note = plan
            .note
            .as_deref()
            .filter(|note| !note.is_empty())
            .map(|note| format!(" {note}"))
            .unwrap_or_default();
        return ResolvedPlan::blocked(
            display,
            format!("This tool needs a manual install on this platform.{note}"),
            plan.url
                .clone()
                .filter(|url| !url.is_empty())
                .unwrap_or_else(|| tool.website.clone()),
        );
    }

    if plan.manager == "builtin" {
        return ResolvedPlan {
            ok: true,
            builtin: true,
            needs_pipx: false,
            bin: None,
            args: Vec::new(),
            display,
            error: None,
            manual_url: None,
            python: None,
            manager: "builtin".into(),
        };
    }

    let require = |name: &str, message: &str| -> Result<PathBuf, ResolvedPlan> {
        find_in_path(name).ok_or_else(|| {
            ResolvedPlan::blocked(display.clone(), message.to_string(), tool.website.clone())
        })
    };

    match plan.manager.as_str() {
        "winget" => match require(
            "winget",
            "winget is not available. Install App Installer from Microsoft, or use the manual link.",
        ) {
            Ok(bin) => ResolvedPlan::ready(
                "winget",
                bin,
                vec![
                    "install".into(),
                    "--id".into(),
                    package,
                    "-e".into(),
                    "--accept-source-agreements".into(),
                    "--accept-package-agreements".into(),
                ],
                display,
            ),
            Err(blocked) => blocked,
        },
        "brew" => match require(
            "brew",
            "Homebrew is not installed. Install it from brew.sh, or use the manual link.",
        ) {
            Ok(bin) => {
                let args = match package.strip_prefix("--cask ") {
                    Some(cask) => vec!["install".into(), "--cask".into(), cask.into()],
                    None => vec!["install".into(), package],
                };
                ResolvedPlan::ready("brew", bin, args, display)
            }
            Err(blocked) => blocked,
        },
        "apt" => {
            if let Some(pkexec) = find_in_path("pkexec") {
                ResolvedPlan::ready(
                    "apt",
                    pkexec,
                    vec!["apt-get".into(), "install".into(), "-y".into(), package],
                    display,
                )
            } else if let Some(sudo) = find_in_path("sudo") {
                ResolvedPlan::ready(
                    "apt",
                    sudo,
                    vec![
                        "-n".into(),
                        "apt-get".into(),
                        "install".into(),
                        "-y".into(),
                        package,
                    ],
                    display,
                )
            } else {
                ResolvedPlan::blocked(
                    display,
                    "Automatic apt install needs pkexec or passwordless sudo. Run the displayed command in a terminal instead.".into(),
                    tool.website.clone(),
                )
            }
        }
        "pipx" => {
            if let Some(bin) = find_in_path("pipx") {
                return ResolvedPlan::ready(
                    "pipx",
                    bin,
                    vec!["install".into(), package],
                    display,
                );
            }
            match get_python() {
                Some((_, path)) => {
                    let mut plan = ResolvedPlan::ready(
                        "pipx",
                        path.clone(),
                        vec!["-m".into(), "pipx".into(), "install".into(), package],
                        display,
                    );
                    plan.needs_pipx = true;
                    plan.python = Some(path.to_string_lossy().to_string());
                    plan
                }
                None => ResolvedPlan::blocked(
                    display,
                    "Python is required for this pipx tool. Install Python first, then retry."
                        .into(),
                    tool.website.clone(),
                ),
            }
        }
        "go" => match require(
            "go",
            "The Go toolchain is required. Install Go from the Toolchain page, then retry.",
        ) {
            Ok(bin) => ResolvedPlan::ready(
                "go",
                bin,
                vec!["install".into(), format!("{package}@latest")],
                display,
            ),
            Err(blocked) => blocked,
        },
        "gem" => match require(
            "gem",
            "Ruby is required for this gem tool. Install Ruby from the Toolchain page, then retry.",
        ) {
            Ok(bin) => ResolvedPlan::ready("gem", bin, vec!["install".into(), package], display),
            Err(blocked) => blocked,
        },
        "cargo" => match require(
            "cargo",
            "Rust/Cargo is required for this tool. Install Rust from the Toolchain page, then retry.",
        ) {
            Ok(bin) => ResolvedPlan::ready("cargo", bin, vec!["install".into(), package], display),
            Err(blocked) => blocked,
        },
        "npm" => {
            let npm = if cfg!(target_os = "windows") {
                find_in_path("npm.cmd").or_else(|| find_in_path("npm"))
            } else {
                find_in_path("npm")
            };
            match npm {
                Some(bin) => ResolvedPlan::ready(
                    "npm",
                    bin,
                    vec!["install".into(), "-g".into(), package],
                    display,
                ),
                None => ResolvedPlan::blocked(
                    display,
                    "Node.js/npm is required for this tool.".into(),
                    tool.website.clone(),
                ),
            }
        }
        "python" => match get_python() {
            Some((_, path)) => ResolvedPlan::ready(
                "python",
                path,
                vec![
                    "-m".into(),
                    "pip".into(),
                    "install".into(),
                    "--user".into(),
                    package,
                ],
                display,
            ),
            None => ResolvedPlan::blocked(
                display,
                "Python is not installed or not on PATH. Install Python, then retry.".into(),
                tool.website.clone(),
            ),
        },
        "choco" => match require(
            "choco",
            "Chocolatey is not installed. Install it from chocolatey.org, or use the manual link.",
        ) {
            Ok(bin) => ResolvedPlan::ready(
                "choco",
                bin,
                vec!["install".into(), "-y".into(), package],
                display,
            ),
            Err(blocked) => blocked,
        },
        other => ResolvedPlan::blocked(
            display,
            format!("Unsupported install manager: {other}"),
            tool.website.clone(),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::tools;

    #[test]
    fn install_plans_resolve_to_known_managers() {
        for tool in tools().iter().filter(|tool| tool.is_cli()) {
            let plan = resolve_install_plan(tool);
            assert!(
                plan.ok
                    || plan.error.as_deref().is_some_and(|error| !error.is_empty()),
                "{} produced an unusable plan",
                tool.id
            );
            assert!(!plan.display.starts_with("Unknown"), "{} display", tool.id);
            assert!(
                !plan.display.starts_with("No automatic"),
                "{} display",
                tool.id
            );
        }
    }

    #[test]
    fn clean_version_strips_ansi_and_keeps_first_line() {
        assert_eq!(clean_version("\u{1b}[31mNmap 7.95\u{1b}[0m\nmore"), "Nmap 7.95");
        assert_eq!(clean_version("\n\n  v1.2.3  \n"), "v1.2.3");
        assert_eq!(clean_version(""), "");
    }

    #[test]
    fn wrong_binary_versions_are_rejected() {
        assert!(version_looks_wrong("Usage: httpx.EXE [OPTIONS] URL"));
        assert!(version_looks_wrong(
            "'\"C:\\Tools\\code.CMD\"' is not recognized as an internal or external command"
        ));
        assert!(!version_looks_wrong("Nmap 7.95"));
        assert!(!version_looks_wrong("v1.2.3"));
        assert!(!version_looks_wrong("unknown"));
    }

    #[test]
    fn command_for_keeps_simple_commands_direct() {
        let command = command_for("tool.exe", &["-x".to_string()]);
        assert!(format!("{command:?}").contains("tool.exe"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn batch_command_line_quotes_path_and_args() {
        let line = batch_command_line(
            "C:\\Program Files\\HackDeck\\run.cmd",
            &["a b".to_string(), "--flag".to_string()],
        );
        assert_eq!(
            line,
            "\"\"C:\\Program Files\\HackDeck\\run.cmd\" \"a b\" --flag\""
        );
    }
}
