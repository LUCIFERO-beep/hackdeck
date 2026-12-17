use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::OnceLock;

use crate::platform;
use crate::scope;

const CATALOG_JSON: &str = include_str!("../data/catalog.json");
const WORKFLOWS_JSON: &str = include_str!("../data/workflows.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPlan {
    pub manager: String,
    pub package: Option<String>,
    pub url: Option<String>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tool {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub category: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub website: String,
    pub command: Option<String>,
    pub version_args: Option<Vec<String>>,
    pub alt_commands: Option<Vec<String>>,
    pub target_mode: Option<String>,
    pub risk: Option<String>,
    #[serde(skip_serializing)]
    pub install: Option<HashMap<String, InstallPlan>>,
    pub examples: Option<Vec<String>>,
    pub url: Option<String>,
}

impl Tool {
    pub fn is_cli(&self) -> bool {
        self.kind == "cli"
    }

    pub fn target_mode(&self) -> &str {
        self.target_mode.as_deref().unwrap_or("none")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub color: String,
    pub blurb: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowStep {
    pub title: String,
    pub tool_id: String,
    pub args: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workflow {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub difficulty: String,
    pub estimated: String,
    pub target_mode: String,
    pub target_label: String,
    pub description: String,
    pub steps: Vec<WorkflowStep>,
}

#[derive(Deserialize)]
struct CatalogFile {
    tools: Vec<Tool>,
    categories: Vec<Category>,
}

#[derive(Deserialize)]
struct WorkflowsFile {
    workflows: Vec<Workflow>,
}

pub struct CatalogData {
    pub tools: Vec<Tool>,
    pub categories: Vec<Category>,
    pub workflows: Vec<Workflow>,
}

static CATALOG: OnceLock<CatalogData> = OnceLock::new();

pub fn data() -> &'static CatalogData {
    CATALOG.get_or_init(|| {
        let catalog: CatalogFile = serde_json::from_str(CATALOG_JSON)
            .expect("embedded catalog.json must be valid");
        let workflows: WorkflowsFile = serde_json::from_str(WORKFLOWS_JSON)
            .expect("embedded workflows.json must be valid");
        CatalogData {
            tools: catalog.tools,
            categories: catalog.categories,
            workflows: workflows.workflows,
        }
    })
}

pub fn tools() -> &'static [Tool] {
    &data().tools
}

pub fn categories() -> &'static [Category] {
    &data().categories
}

pub fn workflows() -> &'static [Workflow] {
    &data().workflows
}

pub fn get_tool(id: &str) -> Option<&'static Tool> {
    tools().iter().find(|tool| tool.id == id)
}

pub fn payload(platform: &str) -> Value {
    let tools: Vec<Value> = tools()
        .iter()
        .map(|tool| {
            let mut value = serde_json::to_value(tool).unwrap_or_else(|_| json!({}));
            if let Value::Object(ref mut map) = value {
                map.insert(
                    "installLabel".into(),
                    json!(if tool.is_cli() {
                        platform::describe_install(tool, platform)
                    } else {
                        String::new()
                    }),
                );
                map.insert(
                    "installManager".into(),
                    json!(tool
                        .install
                        .as_ref()
                        .and_then(|plans| plans.get(platform))
                        .map(|plan| plan.manager.clone())),
                );
                map.insert(
                    "allowedScopeTypes".into(),
                    json!(scope::allowed_scope_types(tool.target_mode())),
                );
            }
            value
        })
        .collect();

    json!({
        "tools": tools,
        "categories": categories(),
        "workflows": workflows(),
        "scopeTypes": scope::scope_types(),
        "platform": platform,
        "version": env!("CARGO_PKG_VERSION")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalog_is_broad_and_unique() {
        let mut ids = HashSet::new();
        for tool in tools() {
            assert!(
                ids.insert(tool.id.clone()),
                "duplicate tool id {}",
                tool.id
            );
            assert!(
                categories().iter().any(|category| category.id == tool.category),
                "{} references unknown category {}",
                tool.id,
                tool.category
            );
            assert!(tool.description.len() > 20, "{} needs a description", tool.id);
            assert!(tool.website.starts_with("http"), "{} needs a website", tool.id);
        }
        assert!(tools().len() >= 50);
        assert!(categories().len() >= 8);
    }

    #[test]
    fn cli_tools_are_runnable_and_have_install_plans() {
        for tool in tools().iter().filter(|tool| tool.is_cli()) {
            assert!(tool.command.is_some(), "{} needs a command", tool.id);
            assert!(tool.version_args.is_some(), "{} needs version args", tool.id);
            assert!(
                ["network", "domain", "url", "path", "username", "email", "image", "none"]
                    .contains(&tool.target_mode()),
                "{} has an invalid target mode",
                tool.id
            );
            assert!(
                ["active", "passive", "local"].contains(&tool.risk.as_deref().unwrap_or("")),
                "{} has an invalid risk",
                tool.id
            );
            assert!(
                tool.examples.as_ref().is_some_and(|examples| !examples.is_empty()),
                "{} needs examples",
                tool.id
            );

            let plans = tool.install.as_ref().expect("install plans");
            for platform in ["win32", "darwin", "linux"] {
                let plan = plans
                    .get(platform)
                    .unwrap_or_else(|| panic!("{} lacks a {} install plan", tool.id, platform));
                assert!(
                    [
                        "winget", "brew", "apt", "pipx", "go", "gem", "cargo", "npm", "python",
                        "choco", "manual", "builtin"
                    ]
                    .contains(&plan.manager.as_str()),
                    "{} uses an unsupported manager",
                    tool.id
                );
                if plan.manager == "manual" {
                    assert!(
                        plan.url.as_deref().is_some_and(|url| url.starts_with("http")),
                        "{} manual plan needs an http url",
                        tool.id
                    );
                } else if plan.manager != "builtin" {
                    assert!(
                        plan.package.as_deref().is_some_and(|pkg| !pkg.trim().is_empty()),
                        "{} {} plan needs a package",
                        tool.id,
                        platform
                    );
                }
                let label = platform::describe_install(tool, platform);
                assert!(!label.starts_with("Unknown"), "{} install label", tool.id);
                assert!(!label.starts_with("No automatic"), "{} install label", tool.id);
            }
        }
    }

    #[test]
    fn workflows_reference_real_tools() {
        let mut ids = HashSet::new();
        for workflow in workflows() {
            assert!(ids.insert(workflow.id.clone()), "duplicate workflow id");
            assert!(!workflow.steps.is_empty(), "{} has no steps", workflow.id);
            for step in &workflow.steps {
                assert!(
                    get_tool(&step.tool_id).is_some(),
                    "{} references missing tool {}",
                    workflow.id,
                    step.tool_id
                );
                if workflow.target_mode == "none" {
                    assert!(
                        !step.args.contains("{{target}}"),
                        "{} cannot use a target",
                        workflow.id
                    );
                }
            }
        }
        assert!(workflows().len() >= 5);
    }
}
