# HackDeck

A cross-platform security workbench: a broad catalog of open-source security tools, guided workflows, and a single scope gate in front of every command. It is not an operating system and it does not replace Kali — it gives you the same toolbox with a friendlier, safer deck around it.

🎬 **[Watch the 2.5-minute tutorial video](hackdeck-tutorial.mp4)** — a narrated tour of the app: tools catalog, workflows, scopes, the Deck AI connection, and a real autonomous operator run.

## Install (Windows)

Download an installer from the **[latest release](https://github.com/LUCIFERO-beep/hackdeck/releases/latest)**:

| File | Notes |
| --- | --- |
| `HackDeck_0.1.0_x64-setup.exe` | Recommended. Per-user NSIS installer, no admin prompt. |
| `HackDeck_0.1.0_x64_en-US.msi` | MSI package for managed or scripted deployment. |

Run the installer, then launch **HackDeck** from the Start menu. Nothing else is needed: no Rust, no Node, and no bundled model. Deck AI connects to whichever provider or local server you configure in the app.

The installers are not code-signed, so Windows SmartScreen may show “Windows protected your PC” — choose **More info → Run anyway**. WebView2 ships with Windows 10/11; the installer bootstraps it if it is missing. Uninstall from **Settings → Apps → HackDeck**.

macOS and Linux builds are not published yet; build from source with the steps in **Develop** below.

## Stack

- **Rust + Tauri 2** for the desktop shell, process control, detection, installs, scope checks, and local storage.
- **Vanilla HTML/CSS/JS** (ES modules, no bundler) for the renderer.
- **Embedded catalog** compiled into the binary from `src-tauri/data/`.

There is no Node/Electron runtime at app runtime. Rust owns everything that touches the machine.

## Features

- **101 catalog entries** across 11 categories, with 10 guided workflows.
- **Detection** for installed CLI tools, including version probes and Windows-friendly PATH handling (`winget`, `pipx`, Go, Cargo, npm and Python script directories).
- **One-click installs** through `winget`, `brew`, `apt`, `pipx`, `go`, `gem`, `cargo`, `npm`, `python`, Chocolatey, manual links, or built-in tools.
- **Scope gate**: every target must live inside an authorized scope before a command can start.
- **Safe execution**: arguments are parsed into an argv vector; nothing is passed through a shell. Batch files are the only exception and are quoted explicitly.
- **Live console** with streamed stdout/stderr, cancellation (process-tree kill), and a persistent history of runs and installs.
- **Deck AI (autonomous operator)**: describe an outcome, pick an authorized scope and a step budget, and an LLM plans one tool action at a time while Rust enforces the catalog, scope gate, and Stop button. Ships with grouped presets for hosted APIs and their free tiers, keyless free lanes, local servers (Ollama, LM Studio, llama.cpp, vLLM, …), and any OpenAI-compatible endpoint.
- **Local data only** in a single JSON store with atomic writes.

## Safety model

1. A tool with a target cannot run without a matching authorized scope.
2. Every run requires an explicit ownership/authorization checkbox.
3. Targets are re-checked in Rust immediately before spawning, so renderer state cannot bypass the gate.
4. Commands are spawned directly with an argv list, never `shell: true`.
5. Historical output is capped and stored locally; nothing leaves the machine.

The default scope is loopback only (`localhost`, `127.0.0.1`, `::1`, `*.test`).

## Deck AI (autonomous operator)

Deck AI turns HackDeck into a bounded autonomous operator. Open **Deck AI**, describe the outcome you want (for example, *"Map the services exposed on 127.0.0.1 and recommend fixes"*), optionally give a primary target, choose the authorized scope, and set a step budget from 1 to 20. The model never gets a shell: on every step it returns exactly one JSON action, and the Rust backend decides whether that action is allowed before anything runs.

**Model connection.** Pick a provider preset (grouped in the Provider dropdown) and adjust the base URL and model if needed. Every preset is just an OpenAI-compatible endpoint, so the fields stay editable and model ids are examples that may change on the provider's side — a retired id usually returns HTTP 404 or 410, so replace it with a current one from that provider's model list. The selected preset shows a short note with its free-tier limits or caveats.

Hosted providers with a free tier, free models, or trial credit (a key is still required):

| Provider | Base URL | Model example | Free option |
| --- | --- | --- | --- |
| OpenRouter | `https://openrouter.ai/api/v1` | `openrouter/free` | ~50 requests/day (20/min); any id ending in `:free` costs nothing |
| Google Gemini (AI Studio) | `https://generativelanguage.googleapis.com/v1beta/openai/` | `gemini-2.5-flash-lite` | free AI Studio key with per-model rate limits |
| Groq | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` | free plan, no card (~30 req/min, ~1,000 req/day per model) |
| Cerebras | `https://api.cerebras.ai/v1` | `gpt-oss-120b` | no ongoing free tier; one-time $5 trial credit for 30 days |
| SambaNova Cloud | `https://api.sambanova.ai/v1` | `gpt-oss-120b` | free tier, no card (~20 req/day, 200K tokens/day) |
| NVIDIA NIM (build.nvidia.com) | `https://integrate.api.nvidia.com/v1` | `nvidia/nemotron-3.5-lightning-30b-a3b` | free developer key for models marked “Free Endpoint”; model ids rotate (HTTP 410 = retired) |
| Z.ai (GLM) | `https://api.z.ai/api/paas/v4` | `glm-4.7-flash` | GLM Flash models are free (allowance unpublished) |
| Venice AI | `https://api.venice.ai/api/v1` | `venice-uncensored-1-2` | hosts uncensored models; small daily free API allowance, then paid |

Hosted providers with a paid API key:

| Provider | Base URL | Model example |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Anthropic (Claude) | `https://api.anthropic.com/v1/` | `claude-sonnet-5-5` (via Anthropic's OpenAI SDK compatibility layer; use a plain personal key — org-scoped keys needing an `anthropic-workspace-id` header are not supported) |
| xAI (Grok) | `https://api.x.ai/v1` | `grok-4.7` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` |
| Mistral AI | `https://api.mistral.ai/v1` | `mistral-small-latest` (the free Vibe/Studio plan does not include API calls) |
| Together AI | `https://api.together.xyz/v1` | `openai/gpt-oss-120b` |
| Fireworks AI | `https://api.fireworks.ai/inference/v1` | `accounts/fireworks/models/gpt-oss-120b` |
| Perplexity | `https://api.perplexity.ai` | `sonar` |
| Chutes AI | `https://llm.chutes.ai/v1` | `Qwen/Qwen3.8-27B-TEE` (the old free tier was retired in 2026) |

Free keyless lanes (no account, no key — just rate limits):

| Provider | Base URL | Model example | Notes |
| --- | --- | --- | --- |
| Kilo Code Gateway | `https://api.kilo.ai/api/gateway` | `openrouter/free` | free ids end in `:free` or use `openrouter/free` / `kilo-auto/free`; ~200 req/hour per IP; the free lineup rotates; prompts may be logged upstream |
| OVHcloud AI Endpoints | `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1` | `gpt-oss-120b` | EU-hosted open models; ~2 requests/min per model anonymously (HTTP 429 = slow down) |

Local servers (no key, private, run the model you choose):

| Provider | Base URL | Model example |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434/v1` | `llama3.2` |
| LM Studio | `http://127.0.0.1:1234/v1` | `local-model` (use the id shown in its Local Server tab) |
| llama.cpp (`llama-server`) | `http://127.0.0.1:8080/v1` | `local-model` |
| vLLM | `http://127.0.0.1:8000/v1` | the served model name |
| Jan | `http://127.0.0.1:1337/v1` | the loaded model id |
| KoboldCpp | `http://127.0.0.1:5001/v1` | `koboldcpp` |
| GPT4All | `http://127.0.0.1:4891/v1` | `gpt4all` |
| text-generation-webui | `http://127.0.0.1:5000/v1` | `local-model` |
| LocalAI | `http://127.0.0.1:8080/v1` | the model you installed in LocalAI |

Custom OpenAI-compatible: any `http(s)://` endpoint, with whatever model the server exposes and an optional key.

**Free and uncensored — what actually exists.** There is no reliable hosted API that is both free and uncensored on demand: the genuinely free, no-filter route is a local server (Ollama, LM Studio, llama.cpp, KoboldCpp, and the other local presets) running an open-weight model you choose — nothing leaves your machine, there is no bill, and there is no remote content filter beyond what the model itself was trained with. Hosted free tiers and OpenRouter `:free` models are real and useful for trying Deck AI, but they carry daily caps and each provider enforces its own content policy. For hosted uncensored models, Venice AI hosts its own uncensored open-weight models (small daily free allowance, then paid), OpenRouter routes uncensored community models (check the model's page and pricing), and Chutes AI is a low-cost option with no current free tier. Provider terms and the law still apply regardless of which model you pick.

The Rust backend calls `POST {baseUrl}/chat/completions` (non-streaming) with the configured model, so any compatible gateway or mock server works. OpenRouter requests also send `HTTP-Referer: https://hackdeck.local` and `X-Title: HackDeck`; no other preset adds special headers. **Test connection** sends a tiny prompt to check the URL, model, and key before a run. A saved API key is never returned to the renderer — the window only sees `hasApiKey` — and is left blank in exports. A saved key belongs to the saved connection (provider + base URL): leaving the key field empty keeps it while those stay the same, **Clear key** removes it, and switching to a different provider preset or endpoint never sends the old key there — saving or launching that changed connection without typing a new key clears it (the panel says so before you save). On Windows the key lives in `hackdeck-data.json` in the app-data directory, so treat that folder with the same care as any other local secret store (HackDeck does not use the OS keychain).

**How a run stays bounded.**

1. **Per-run authorization.** Every launch requires the ownership/authorization checkbox and a scope selection; the checkbox resets after each run. Auto-install can be toggled off so the operator only uses tools that are already installed (missing ones are then reported as recommendations instead of installed).
2. **The model only proposes.** Each reply is one action: `run` a cataloged tool with arguments and an optional target, `install` a cataloged tool, or `finish` with a summary, findings, and recommended next steps. Responses are parsed leniently (fenced JSON and common aliases are accepted), and an unparseable reply is fed back to the model rather than executed.
3. **Rust validates before spawning.** The tool id must be in the catalog, the target must be required where the tool needs one and must match the selected scope (re-checked immediately before the spawn), installs must be allowed by the auto-install toggle and have a valid package-manager plan, and the step budget cannot be exceeded. A blocked action is shown in the operator log as a guardrail decision and returned to the model so it can adapt.
4. **One action per step.** Tool runs and installs go through the same runner as manual runs, so the console and History record them (with the agent session and step attached). After each step the tail of the output (up to 6,000 characters) is fed back to the model so the next step is grounded in real results.
5. **Stop is immediate.** The Stop button on Deck AI (or the console's stop control while a session is active) terminates the running process tree and ends the session; no further actions are proposed or run. Tool runs time out after 5 minutes and installs after 10 minutes, and installs run one at a time.
6. **The session only acts inside itself.** The operator cannot edit scopes, install anything outside the catalog, run several tools in parallel, or hide a step: every thought, action, block, command, result, and the final report appears in order in the operator log.

If the step budget runs out before the model returns a final report, the run still ends cleanly with a report explaining that the limit was reached so you can review the log and start a narrower follow-up run.

## Requirements

- Rust stable with the MSVC target on Windows.
- Windows: WebView2 runtime and Visual Studio Build Tools with the C++ workload.
- macOS: Xcode command line tools.
- Linux: `webkit2gtk-4.1`, `libappindicator3`, and the usual Tauri dependencies.

## Develop

```powershell
npm.cmd run dev      # cargo run
npm.cmd run test     # cargo test
npm.cmd run check    # cargo check
npm.cmd run build    # release binary (no installer)
npm.cmd run bundle   # release installers (NSIS .exe + MSI on Windows)
```

On Windows the npm scripts call `scripts/cargo.js`, which loads the Visual Studio C++ environment before running cargo, so a plain PowerShell works. If you run `cargo` directly, use a Developer PowerShell for VS 2022. Icons are committed; regenerate them with `node scripts/make-icons.js`.

## Project layout

```text
src/                     renderer (index.html, styles.css, app.js, api.js)
src-tauri/
  src/main.rs            thin binary entry
  src/lib.rs             Tauri setup, commands, window events
  src/catalog.rs         embedded catalog + workflows and their tests
  src/platform.rs        PATH handling, detection, install-plan resolution
  src/runner.rs          argv parsing, streaming runs/installs, cancellation
  src/agent.rs           Deck AI operator loop, model client, action parsing
  src/scope.rs           scope validation and target matching
  src/store.rs           atomic JSON store (scopes, history, settings)
  data/catalog.json      tool catalog
  data/workflows.json    guided workflows
  capabilities/          Tauri window permissions
```

## Data

The app data file is `hackdeck-data.json` in the platform app-data directory:

- Windows: `%APPDATA%\com.hackdeck.workbench\`
- macOS: `~/Library/Application Support/com.hackdeck.workbench/`
- Linux: `~/.local/share/com.hackdeck.workbench/`

Use **Settings → Open data folder** to inspect it. The file also holds scopes, run/install history, and Deck AI settings, including the API key if you saved one; **Export** replaces the key with an empty string (and a `hasApiKey` flag), and **Reset data** deletes it along with everything else.

For local models, start your server (Ollama, LM Studio, llama.cpp, or whichever local preset you use) before testing or launching a Deck AI run. No model is bundled with HackDeck.

## License

MIT.
