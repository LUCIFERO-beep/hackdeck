import { ICONS, icon } from './icons.js';

const api = window.hackdeck;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const MODE_SCOPE_TYPES = {
  network: ['local', 'domain', 'ip', 'cidr', 'url'],
  domain: ['local', 'domain', 'url'],
  url: ['local', 'domain', 'url'],
  path: ['path'],
  username: ['username'],
  email: ['email'],
  image: ['image'],
  none: []
};

const TARGET_LABELS = {
  network: 'IP, domain, CIDR, or URL',
  domain: 'Domain or URL',
  url: 'URL or domain',
  path: 'File or directory',
  username: 'Username',
  email: 'Email address',
  image: 'Container image',
  none: 'No target'
};

const TARGET_PLACEHOLDERS = {
  network: '127.0.0.1, 192.168.56.0/24, example.com',
  domain: 'example.com',
  url: 'https://app.example.com',
  path: 'C:\\labs\\target or /home/me/labs/target',
  username: 'octocat',
  email: 'analyst@example.com',
  image: 'nginx:latest',
  none: ''
};

const RISK_INFO = {
  active: { label: 'Active', className: 'warning' },
  passive: { label: 'Passive', className: 'success' },
  local: { label: 'Local', className: 'violet' }
};

const SETUP_IDS = ['python', 'pipx', 'go', 'git', 'node'];
const TOOLCHAIN_IDS = ['python', 'pipx', 'go', 'git', 'node', 'ruby', 'cargo'];
const ACCENTS = [
  { id: 'cyan', label: 'Cyan', color: '#22d3ee' },
  { id: 'violet', label: 'Violet', color: '#a78bfa' },
  { id: 'emerald', label: 'Emerald', color: '#34d399' },
  { id: 'amber', label: 'Amber', color: '#fbbf24' },
  { id: 'rose', label: 'Rose', color: '#fb7185' }
];

const STATUS_LABEL = {
  success: 'Success',
  failed: 'Failed',
  cancelled: 'Cancelled',
  blocked: 'Blocked',
  error: 'Error',
  unknown: 'Unknown'
};

// Provider presets for Deck AI. Every preset is simply an OpenAI-compatible
// chat-completions endpoint: base URL, model, and key stay editable, and the
// "custom" entry accepts anything. `group` only drives the optgroup ordering
// in the provider select. `needsKey` gates launch when no key is saved; it is
// true for hosted providers even when they offer a free tier, because a free
// tier still requires a (free) API key. `note` is shown under the select and
// may use `backticks` for inline code.
const AI_PROVIDERS = [
  // Hosted providers with a free tier, free models, or trial credit — a (free) key is still required.
  {
    id: 'openrouter', group: 'Hosted · free tiers & trials', label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/free', needsKey: true,
    note: 'Free tier: about 50 requests/day (20/min). `openrouter/free` auto-picks a free model; any id ending in `:free` costs nothing (e.g. `nvidia/nemotron-3-ultra-550b-a55b:free`). One key also reaches paid and uncensored community models — each upstream model keeps its own content policy.'
  },
  {
    id: 'gemini', group: 'Hosted · free tiers & trials', label: 'Google Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-2.5-flash-lite', needsKey: true,
    note: 'A free Google AI Studio key needs no card; free tiers are set per model with daily/minute rate limits. Paid Gemini keys raise the limits. Any current Gemini model id works.'
  },
  {
    id: 'groq', group: 'Hosted · free tiers & trials', label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', needsKey: true,
    note: 'Free plan with no card: roughly 30 requests/min and 1,000 requests/day per model. Very fast open-weight models; the paid Dev tier raises limits.'
  },
  {
    id: 'cerebras', group: 'Hosted · free tiers & trials', label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b', needsKey: true,
    note: 'No ongoing free tier as of late 2026: new accounts get a one-time $5 trial credit that expires after 30 days, then pay as you go. Extreme inference speed.'
  },
  {
    id: 'sambanova', group: 'Hosted · free tiers & trials', label: 'SambaNova Cloud',
    baseUrl: 'https://api.sambanova.ai/v1', model: 'gpt-oss-120b', needsKey: true,
    note: 'Free tier with no card: about 20 requests/min, 20 requests/day, and 200K tokens/day on listed models (the daily request cap is tiny — fine for testing, not long sessions).'
  },
  {
    id: 'nvidia', group: 'Hosted · free tiers & trials', label: 'NVIDIA NIM (build.nvidia.com)',
    baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', needsKey: true,
    note: 'A free NVIDIA Developer key is enough for endpoints marked “Free Endpoint”; others need credits. Model ids rotate — if a request returns HTTP 410 (end of life) or 404, pick another current id from build.nvidia.com. Fast, tool-capable options include nemotron-3.5-lightning and minimax-m3.1-flash.'
  },
  {
    id: 'zai', group: 'Hosted · free tiers & trials', label: 'Z.ai (GLM)',
    baseUrl: 'https://api.z.ai/api/paas/v4', model: 'glm-4.7-flash', needsKey: true,
    note: 'GLM Flash models (`glm-4.7-flash`, `glm-4.5-flash`, `glm-4.6v-flash`) are free on the API; the usage allowance is unpublished. Paid flagship GLMs share the same endpoint.'
  },
  {
    id: 'venice', group: 'Hosted · free tiers & trials', label: 'Venice AI (uncensored models)',
    baseUrl: 'https://api.venice.ai/api/v1', model: 'venice-uncensored-1-2', needsKey: true,
    note: 'Hosts its own uncensored open-weight models such as `venice-uncensored-1-2`. The free tier includes a small daily API allowance (about 10 text prompts/day, no card); API use beyond that is paid per request. Provider terms still apply.'
  },

  // Hosted providers — pay-as-you-go API key.
  {
    id: 'openai', group: 'Hosted · paid API key', label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true,
    note: 'Standard OpenAI API. Replace the model with any id from your OpenAI model list; usage is billed to your account.'
  },
  {
    id: 'anthropic', group: 'Hosted · paid API key', label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com/v1/', model: 'claude-sonnet-5-5', needsKey: true,
    note: 'Claude through Anthropic’s OpenAI SDK compatibility layer — use a Claude Console API key and a current Claude model id. Organization-scoped keys that require an `anthropic-workspace-id` header are not supported by this client; use a plain personal API key.'
  },
  {
    id: 'xai', group: 'Hosted · paid API key', label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1', model: 'grok-4.7', needsKey: true,
    note: 'Pay-as-you-go Grok API; set the model to any id your xAI account can use (`grok-4.7`, `grok-4.6`, …).'
  },
  {
    id: 'deepseek', group: 'Hosted · paid API key', label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash', needsKey: true,
    note: 'Low-cost pay-as-you-go API. Documented model ids are `deepseek-flash` and `deepseek-v4-pro`.'
  },
  {
    id: 'mistral', group: 'Hosted · paid API key', label: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', needsKey: true,
    note: 'Pay-as-you-go La Plateforme API. Mistral’s free Vibe/Studio plan does not include API usage, so API calls need billing enabled on the account.'
  },
  {
    id: 'together', group: 'Hosted · paid API key', label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1', model: 'openai/gpt-oss-120b', needsKey: true,
    note: 'Pay-as-you-go host for open-weight models. Model ids use the `org/model` form from Together’s model catalog — swap the model if your account does not serve this one.'
  },
  {
    id: 'fireworks', group: 'Hosted · paid API key', label: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1', model: 'accounts/fireworks/models/gpt-oss-120b', needsKey: true,
    note: 'Pay-as-you-go. Fireworks model ids are paths like `accounts/fireworks/models/…`; copy one from your Fireworks model list if this default is not enabled for your account.'
  },
  {
    id: 'perplexity', group: 'Hosted · paid API key', label: 'Perplexity',
    baseUrl: 'https://api.perplexity.ai', model: 'sonar', needsKey: true,
    note: 'Pay-as-you-go Sonar models with built-in web search; model ids look like `sonar` or `sonar-pro`.'
  },
  {
    id: 'chutes', group: 'Hosted · paid API key', label: 'Chutes AI',
    baseUrl: 'https://llm.chutes.ai/v1', model: 'Qwen/Qwen3.8-27B-TEE', needsKey: true,
    note: 'Low-cost host for many open-weight models. The early-access 200 requests/day free tier was retired in 2026, so usage is paid. Model ids come from the Chutes catalog; provider terms still apply.'
  },

  // Keyless free lanes — no account, no key.
  {
    id: 'kilo', group: 'Free · keyless, no account', label: 'Kilo Code Gateway (free, keyless)',
    baseUrl: 'https://api.kilo.ai/api/gateway', model: 'openrouter/free', needsKey: false,
    note: 'No account or key: free model ids such as `openrouter/free`, `kilo-auto/free`, or ids ending in `:free` work anonymously at about 200 requests/hour per IP. The free lineup rotates and prompts may be logged upstream. Metered ids need a Kilo key — paste one below if you use them.'
  },
  {
    id: 'ovh', group: 'Free · keyless, no account', label: 'OVHcloud AI Endpoints (free, keyless)',
    baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', model: 'gpt-oss-120b', needsKey: false,
    note: 'EU-hosted open models with an anonymous lane: no signup, key, or card, about 2 requests/min per model — an HTTP 429 just means slow down. Model ids are case-sensitive, e.g. `gpt-oss-120b` or `Qwen3.6-27B`.'
  },

  // Local OpenAI-compatible servers — free, private, model of your choice.
  {
    id: 'ollama', group: 'Local servers · no key, private', label: 'Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', needsKey: false,
    note: 'Free and fully local: run `ollama pull llama3.2` (or any model you choose — open-weight uncensored fine-tunes work too) and the server is already listening. No account, no key, no remote content filter.'
  },
  {
    id: 'lmstudio', group: 'Local servers · no key, private', label: 'LM Studio',
    baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', needsKey: false,
    note: 'Free desktop app. Start the Local Server tab, load a model, and set this to the model id it shows. No key needed.'
  },
  {
    id: 'llamacpp', group: 'Local servers · no key, private', label: 'llama.cpp (llama-server)',
    baseUrl: 'http://127.0.0.1:8080/v1', model: 'local-model', needsKey: false,
    note: 'Free local GGUF server: `llama-server -m your-model.gguf --port 8080`. Runs whatever open-weight model you point it at, including uncensored community fine-tunes; the model name is ignored.'
  },
  {
    id: 'vllm', group: 'Local servers · no key, private', label: 'vLLM',
    baseUrl: 'http://127.0.0.1:8000/v1', model: 'local-model', needsKey: false,
    note: 'Free local GPU server started with `vllm serve <model>`. Leave the key blank and set the model to the served model name.'
  },
  {
    id: 'jan', group: 'Local servers · no key, private', label: 'Jan',
    baseUrl: 'http://127.0.0.1:1337/v1', model: 'local-model', needsKey: false,
    note: 'Free desktop app: turn on the Local API server in Jan’s settings (default port 1337) and use the model id of the loaded model. No key needed.'
  },
  {
    id: 'koboldcpp', group: 'Local servers · no key, private', label: 'KoboldCpp',
    baseUrl: 'http://127.0.0.1:5001/v1', model: 'koboldcpp', needsKey: false,
    note: 'Free local GGUF server — launch it with `--port 5001`. It serves the one model you load, including uncensored community fine-tunes. No key needed.'
  },
  {
    id: 'gpt4all', group: 'Local servers · no key, private', label: 'GPT4All',
    baseUrl: 'http://127.0.0.1:4891/v1', model: 'gpt4all', needsKey: false,
    note: 'Free desktop app: enable the Local API Server in Settings (default port 4891). Key is optional and can stay blank.'
  },
  {
    id: 'textgen', group: 'Local servers · no key, private', label: 'text-generation-webui',
    baseUrl: 'http://127.0.0.1:5000/v1', model: 'local-model', needsKey: false,
    note: 'Free local GGUF/transformers UI: launch with `--api --api-port 5000` and load a model of your choice. No key needed.'
  },
  {
    id: 'localai', group: 'Local servers · no key, private', label: 'LocalAI',
    baseUrl: 'http://127.0.0.1:8080/v1', model: 'local-model', needsKey: false,
    note: 'Free self-hosted OpenAI-compatible server. Set the model to the one you installed in LocalAI; no key is needed by default.'
  },

  // Anything else.
  {
    id: 'custom', group: 'Custom', label: 'Custom OpenAI-compatible',
    baseUrl: '', model: '', needsKey: false,
    note: 'Point at any OpenAI-compatible chat-completions server — a gateway, a router, or a local server on another port. Enter its base URL (usually ending in /v1) and a model it serves; the key is optional.'
  }
];

const AI_OBJECTIVES = [
  { label: 'Localhost risk review', text: 'Map the services exposed on 127.0.0.1, identify anything outdated or risky, and recommend concrete fixes.' },
  { label: 'Web app recon', text: 'Recon the target web application: enumerate reachable paths, missing security headers, and exposed technologies, then summarise the risks.' },
  { label: 'Network discovery', text: 'Discover live hosts and open services on the target, identify the most interesting attack surface, and summarise what to harden first.' }
];

const AI_STATUS = {
  idle: { label: 'Idle', tone: 'idle' },
  running: { label: 'Working', tone: 'live' },
  completed: { label: 'Completed', tone: 'success' },
  stopped: { label: 'Stopped', tone: 'warning' },
  error: { label: 'Error', tone: 'danger' }
};

function clampSteps(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 8;
  return Math.min(20, Math.max(1, Math.round(number)));
}

const state = {
  info: null,
  catalog: null,
  tools: [],
  categories: [],
  categoryMap: new Map(),
  toolsById: new Map(),
  workflows: [],
  workflowById: new Map(),
  scopeTypes: [],
  scopes: [],
  history: [],
  detected: new Map(),
  detectionLoading: true,
  detectionError: null,
  installing: new Set(),
  view: 'dashboard',
  filters: { search: '', category: 'all', status: 'all' },
  selectedWorkflow: null,
  workflowTargets: {},
  workflowProgress: loadProgress(),
  scopeDraft: { label: '', type: 'domain', value: '', notes: '' },
  settings: { accent: 'cyan' },
  console: {
    visible: false,
    mode: 'run',
    toolId: null,
    runId: null,
    installId: null,
    title: 'Console',
    subtitle: 'No active process',
    status: 'idle',
    output: ''
  },
  ai: {
    objective: '',
    target: '',
    scopeId: '',
    autoInstall: true,
    maxSteps: 8,
    acknowledge: false,
    running: false,
    sessionId: null,
    status: 'idle',
    statusText: '',
    step: 0,
    entries: [],
    finish: null,
    error: null,
    conn: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '', hasApiKey: false, clearKey: false },
    connBusy: false
  },
  pendingConfirm: null
};

let runModalState = null;
let statusTimer = null;
let toastSeq = 0;

function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (char) => map[char]);
}

function attr(value) {
  return esc(value);
}

function loadProgress() {
  try {
    const raw = localStorage.getItem('hackdeck:workflow-progress');
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveProgress() {
  try {
    localStorage.setItem('hackdeck:workflow-progress', JSON.stringify(state.workflowProgress));
  } catch {
    // Progress is a convenience; never break a run over it.
  }
}

async function init() {
  if (!api) {
    document.body.innerHTML = '<div style="padding:40px;color:#e8eef9;font-family:sans-serif">HackDeck could not load its Tauri bridge. Restart the app.</div>';
    return;
  }

  bindEvents();

  try {
    const [info, catalog, scopes, history, settings] = await Promise.all([
      api.getInfo(),
      api.getCatalog(),
      api.scopes.list(),
      api.history.list(),
      api.settings.get()
    ]);

    state.info = info;
    state.catalog = catalog;
    state.tools = catalog.tools || [];
    state.categories = catalog.categories || [];
    state.workflows = catalog.workflows || [];
    state.scopeTypes = catalog.scopeTypes || [];
    state.categoryMap = new Map(state.categories.map((category) => [category.id, category]));
    state.toolsById = new Map(state.tools.map((tool) => [tool.id, tool]));
    state.workflowById = new Map(state.workflows.map((workflow) => [workflow.id, workflow]));
    state.scopes = scopes || [];
    state.history = history || [];
    state.settings = { accent: 'cyan', ...(settings || {}) };
    applySavedAi(settings);

    applyAccent(state.settings.accent);
    const versionEl = $('#brand-version');
    if (versionEl) versionEl.textContent = `v${info.version}`;

    renderView();
    updateMaxIcon(await api.window.isMaximized());
    refreshDetection(false);
  } catch (error) {
    showFatal(error);
  }
}

function bindEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', handleKeydown);

  api.onRunStart(handleRunStart);
  api.onRunOutput(handleRunOutput);
  api.onRunExit(handleRunExit);
  api.onInstallStart(handleInstallStart);
  api.onInstallOutput(handleInstallOutput);
  api.onInstallExit(handleInstallExit);
  api.onWindowMaximized(updateMaxIcon);
  api.onAgentEvent(handleAgentEvent);
}

function handleClick(event) {
  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;

  if (action === 'modal-overlay') {
    if (event.target === actionEl) closeModal();
    return;
  }

  switch (action) {
    case 'nav':
      event.preventDefault();
      navigate(actionEl.dataset.view);
      break;
    case 'window-minimize':
      api.window.minimize();
      break;
    case 'window-toggle-maximize':
      api.window.toggleMaximize().then(updateMaxIcon);
      break;
    case 'window-close':
      api.window.close();
      break;
    case 'refresh-detection':
      refreshDetection(true);
      break;
    case 'filter-category':
      state.filters.category = actionEl.dataset.category || 'all';
      if (state.view !== 'tools') {
        navigate('tools');
      } else {
        renderToolGrid();
        updateFilterChips();
      }
      break;
    case 'filter-status':
      state.filters.status = actionEl.dataset.status || 'all';
      if (state.view !== 'tools') {
        navigate('tools');
      } else {
        renderToolGrid();
        updateFilterChips();
      }
      break;
    case 'clear-search':
      state.filters.search = '';
      {
        const input = $('#tool-search');
        if (input) input.value = '';
      }
      renderToolGrid();
      updateSearchClear();
      break;
    case 'install-tool':
      closeModal();
      installTool(actionEl.dataset.id);
      break;
    case 'run-tool':
      openRunModal(actionEl.dataset.id);
      break;
    case 'tool-details':
      openToolDetails(actionEl.dataset.id);
      break;
    case 'use-example': {
      const tool = state.toolsById.get(actionEl.dataset.toolId);
      const index = Number(actionEl.dataset.index);
      const example = tool?.examples?.[index];
      closeModal();
      if (tool && example) openRunModal(tool.id, { args: example });
      break;
    }
    case 'open-external':
      event.preventDefault();
      openExternal(actionEl.dataset.url);
      break;
    case 'copy-text':
      copyText(actionEl.dataset.text || '');
      break;
    case 'copy-install': {
      const tool = state.toolsById.get(actionEl.dataset.id);
      if (tool) copyText(tool.installLabel || '');
      break;
    }
    case 'copy-history': {
      const entry = state.history.find((item) => item.id === actionEl.dataset.id);
      if (entry) copyText(entry.output || 'No output captured.');
      break;
    }
    case 'modal-close':
      closeModal();
      break;
    case 'confirm-yes': {
      const fn = state.pendingConfirm;
      closeModal();
      if (fn) fn();
      break;
    }
    case 'quick-local-scan': {
      const nmap = state.toolsById.get('nmap');
      if (!nmap) break;
      const local = state.scopes.find((scope) => scope.type === 'local');
      if (!state.detected.get('nmap')?.installed) {
        showToast('Install Nmap first, then try the localhost scan.', 'warning');
        openToolDetails('nmap');
        break;
      }
      openRunModal('nmap', {
        target: '127.0.0.1',
        args: '-sV -T4 127.0.0.1',
        scopeId: local?.id || ''
      });
      break;
    }
    case 'quick-workflow':
      navigate('workflows');
      break;
    case 'workflow-select': {
      const workflow = state.workflowById.get(actionEl.dataset.id);
      if (!workflow) break;
      state.selectedWorkflow = workflow.id;
      ensureWorkflowTarget(workflow.id);
      renderView();
      $('#view-root').scrollTop = 0;
      break;
    }
    case 'workflow-back':
      state.selectedWorkflow = null;
      renderView();
      $('#view-root').scrollTop = 0;
      break;
    case 'workflow-step-run':
      handleWorkflowStepRun(actionEl.dataset.workflow, Number(actionEl.dataset.step));
      break;
    case 'workflow-step-install': {
      const tool = state.toolsById.get(actionEl.dataset.tool);
      if (!tool) break;
      if (tool.installManager === 'manual' || !tool.installManager) {
        openExternal(tool.website);
      } else {
        installTool(tool.id);
      }
      break;
    }
    case 'workflow-step-details':
      openToolDetails(actionEl.dataset.tool);
      break;
    case 'workflow-reset': {
      const id = actionEl.dataset.workflow;
      delete state.workflowProgress[id];
      saveProgress();
      renderView({ preserveScroll: true });
      showToast('Workflow progress reset.', 'info');
      break;
    }
    case 'remove-scope': {
      const scope = state.scopes.find((item) => item.id === actionEl.dataset.id);
      if (!scope) break;
      openConfirm({
        title: 'Remove this scope?',
        message: `Remove “${scope.label}” (${scope.type}: ${scope.value})? Runs already logged will keep their history.`,
        confirmLabel: 'Remove scope',
        danger: true,
        onConfirm: async () => {
          const result = await api.scopes.remove(scope.id);
          if (!result.ok) {
            showToast(result.error || 'Could not remove scope.', 'error');
            return;
          }
          state.scopes = await api.scopes.list();
          for (const target of Object.values(state.workflowTargets)) {
            if (target.scopeId === scope.id) target.scopeId = '';
          }
          if (state.ai.scopeId === scope.id) state.ai.scopeId = '';
          renderView({ preserveScroll: true });
          showToast('Scope removed.', 'success');
        }
      });
      break;
    }
    case 'history-details':
      openHistoryDetails(actionEl.dataset.id);
      break;
    case 'history-clear':
      openConfirm({
        title: 'Clear run history?',
        message: 'This removes every saved run and install record from HackDeck. The tool installations themselves are not touched.',
        confirmLabel: 'Clear history',
        danger: true,
        onConfirm: async () => {
          await api.history.clear();
          state.history = [];
          renderView({ preserveScroll: true });
          showToast('History cleared.', 'success');
        }
      });
      break;
    case 'history-export':
      exportHistory();
      break;
    case 'set-accent':
      setAccent(actionEl.dataset.accent);
      break;
    case 'open-data-folder':
      api.openDataFolder();
      break;
    case 'reset-data':
      openConfirm({
        title: 'Reset HackDeck data?',
        message: 'This clears scopes, history, and appearance settings. Installed tools stay on your system.',
        confirmLabel: 'Reset everything',
        danger: true,
        onConfirm: async () => {
          await api.resetData();
          const [scopes, history, settings] = await Promise.all([api.scopes.list(), api.history.list(), api.settings.get()]);
          state.scopes = scopes;
          state.history = history;
          applySavedAi(settings);
          state.ai.objective = '';
          state.ai.target = '';
          state.ai.acknowledge = false;
          state.ai.running = false;
          state.ai.sessionId = null;
          state.ai.status = 'idle';
          state.ai.statusText = '';
          state.ai.entries = [];
          state.ai.finish = null;
          state.ai.error = null;
          state.ai.scopeId = (state.scopes.find((scope) => scope.type === 'local') || state.scopes[0] || {}).id || '';
          state.workflowTargets = {};
          state.selectedWorkflow = null;
          applyAccent(state.settings.accent);
          navigate('dashboard');
          showToast('HackDeck data reset.', 'success');
        }
      });
      break;
    case 'toggle-console':
      if (state.console.visible) hideConsole();
      else showConsole();
      break;
    case 'console-copy':
      copyText(state.console.output || 'No console output.');
      break;
    case 'console-clear':
      clearConsoleOutput();
      break;
    case 'console-kill':
      stopActiveProcess();
      break;
    case 'console-close':
      hideConsole();
      break;
    case 'dismiss-toast': {
      const toast = document.getElementById(actionEl.dataset.toast);
      if (toast) removeToast(toast);
      break;
    }
    case 'ai-launch':
      launchAgent();
      break;
    case 'ai-stop':
      stopAgent();
      break;
    case 'ai-test-connection':
      testAiConnection();
      break;
    case 'ai-clear-key':
      clearAiKey();
      break;
    case 'ai-use-objective': {
      if (state.ai.running) break;
      state.ai.objective = actionEl.dataset.text || '';
      const field = $('#ai-objective');
      if (field) field.value = state.ai.objective;
      syncAiLaunch();
      if (field) field.focus();
      break;
    }
    case 'ai-clear-log': {
      if (state.ai.running) break;
      state.ai.entries = [];
      state.ai.finish = null;
      state.ai.error = null;
      state.ai.status = 'idle';
      state.ai.statusText = '';
      state.ai.step = 0;
      renderView({ preserveScroll: true });
      break;
    }
    default:
      break;
  }
}

function handleInput(event) {
  const target = event.target;
  if (!target || !target.id) return;

  if (target.id === 'tool-search') {
    state.filters.search = target.value;
    renderToolGrid();
    updateSearchClear();
    return;
  }

  if (target.id === 'workflow-target-input') {
    const workflowId = target.dataset.workflow;
    const entry = ensureWorkflowTarget(workflowId);
    const next = target.value;
    if (entry.target !== next) {
      entry.target = next;
      const progress = getProgress(workflowId);
      if (progress.target !== next) {
        progress.target = next;
        progress.completed = [];
        state.workflowProgress[workflowId] = progress;
        saveProgress();
      }
      updateWorkflowPreviews(workflowId);
    }
    return;
  }

  if (target.id === 'scope-label') {
    state.scopeDraft.label = target.value;
    return;
  }
  if (target.id === 'scope-value') {
    state.scopeDraft.value = target.value;
    return;
  }
  if (target.id === 'scope-notes') {
    state.scopeDraft.notes = target.value;
    return;
  }

  if (target.id === 'run-target') {
    if (!runModalState) return;
    runModalState.target = target.value;
    if (!runModalState.argsDirty) syncRunArgsFromTemplate();
    syncRunModal();
    return;
  }

  if (target.id === 'run-args') {
    if (!runModalState) return;
    runModalState.args = target.value;
    runModalState.argsDirty = true;
    syncRunModal();
    return;
  }

  if (target.id === 'ai-objective') {
    state.ai.objective = target.value;
    syncAiLaunch();
    return;
  }
  if (target.id === 'ai-target') {
    state.ai.target = target.value;
    return;
  }
  if (target.id === 'ai-base-url') {
    state.ai.conn.baseUrl = target.value;
    return;
  }
  if (target.id === 'ai-model') {
    state.ai.conn.model = target.value;
    return;
  }
  if (target.id === 'ai-api-key') {
    state.ai.conn.apiKey = target.value;
    syncAiLaunch();
    return;
  }
  if (target.id === 'ai-max-steps') {
    // Track typed values immediately so clicking Launch never races a change event.
    const rawSteps = target.value.trim();
    if (rawSteps !== '' && Number.isFinite(Number(rawSteps))) state.ai.maxSteps = clampSteps(rawSteps);
    syncAiLaunch();
  }
}

function handleChange(event) {
  const target = event.target;
  if (!target || !target.id) return;

  if (target.id === 'scope-type-select') {
    state.scopeDraft.type = target.value;
    renderView({ preserveScroll: true });
    return;
  }

  if (target.id === 'workflow-scope-select') {
    const workflowId = target.dataset.workflow;
    const entry = ensureWorkflowTarget(workflowId);
    entry.scopeId = target.value;
    updateWorkflowPreviews(workflowId);
    return;
  }

  if (target.id === 'run-scope') {
    if (runModalState) runModalState.scopeId = target.value;
    syncRunModal();
    return;
  }

  if (target.id === 'run-ack') {
    syncRunModal();
    return;
  }

  if (target.id === 'ai-ack') {
    state.ai.acknowledge = Boolean(target.checked);
    syncAiLaunch();
    return;
  }
  if (target.id === 'ai-auto-install') {
    state.ai.autoInstall = Boolean(target.checked);
    return;
  }
  if (target.id === 'ai-max-steps') {
    state.ai.maxSteps = clampSteps(target.value);
    target.value = String(state.ai.maxSteps);
    syncAiLaunch();
    return;
  }
  if (target.id === 'ai-scope-select') {
    state.ai.scopeId = target.value;
    syncAiLaunch();
    renderView({ preserveScroll: true, preserveFocus: true });
    return;
  }
  if (target.id === 'ai-provider-select') {
    const conn = state.ai.conn;
    conn.provider = target.value;
    const preset = AI_PROVIDERS.find((item) => item.id === conn.provider);
    if (preset && preset.id !== 'custom') {
      conn.baseUrl = preset.baseUrl;
      conn.model = preset.model;
    }
    renderView({ preserveScroll: true, preserveFocus: true });
  }
}

function handleSubmit(event) {
  const form = event.target;
  if (!form || !form.dataset || !form.dataset.form) return;
  event.preventDefault();

  if (form.dataset.form === 'scope') addScope();
  if (form.dataset.form === 'run') submitRun();
  if (form.dataset.form === 'ai') launchAgent();
  if (form.dataset.form === 'ai-connection') saveAiConnection();
}

function handleKeydown(event) {
  if (event.key === 'Escape') {
    if ($('#modal-root')?.innerHTML) closeModal();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    navigate('tools', { focusSearch: true });
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
    if (state.console.visible) {
      event.preventDefault();
      clearConsoleOutput();
    }
    return;
  }

  if ((event.ctrlKey || event.metaKey) && /^[1-7]$/.test(event.key)) {
    event.preventDefault();
    const views = ['dashboard', 'ai', 'tools', 'workflows', 'scope', 'history', 'settings'];
    navigate(views[Number(event.key) - 1]);
  }
}

function navigate(view, options = {}) {
  closeModal();
  state.view = view;
  renderView();
  const root = $('#view-root');
  if (root) root.scrollTop = 0;
  if (options.focusSearch) {
    setTimeout(() => $('#tool-search')?.focus(), 60);
  }
}

function renderView(options = {}) {
  const root = $('#view-root');
  if (!root || !state.catalog) return;

  const active = document.activeElement;
  const focusId = active?.id || '';
  const selectionStart = typeof active?.selectionStart === 'number' ? active.selectionStart : null;
  const selectionEnd = typeof active?.selectionEnd === 'number' ? active.selectionEnd : null;
  const scroll = root.scrollTop;

  let html = '';
  if (state.view === 'dashboard') html = renderDashboardView();
  else if (state.view === 'ai') html = renderAiView();
  else if (state.view === 'tools') html = renderToolsView();
  else if (state.view === 'workflows') html = renderWorkflowsView();
  else if (state.view === 'scope') html = renderScopeView();
  else if (state.view === 'history') html = renderHistoryView();
  else if (state.view === 'settings') html = renderSettingsView();

  root.innerHTML = `<div class="view">${html}</div>`;
  if (options.preserveScroll) root.scrollTop = scroll;
  if (options.preserveFocus && focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus();
      if (selectionStart !== null && typeof el.setSelectionRange === 'function') {
        try {
          el.setSelectionRange(selectionStart, selectionEnd);
        } catch {
          // Some input types do not support selection ranges.
        }
      }
    }
  }

  updateSidebar();
  updateMaxIconIfNeeded();
}

function renderNav() {
  const nav = $('#nav');
  if (!nav) return;
  const items = [
    { id: 'dashboard', label: 'Dashboard', iconName: 'dashboard' },
    { id: 'ai', label: 'Deck AI', iconName: 'spark', badge: state.ai.running ? '●' : undefined, badgeClass: state.ai.running ? 'live' : '' },
    { id: 'tools', label: 'Tools', iconName: 'tools', badge: state.tools.length },
    { id: 'workflows', label: 'Workflows', iconName: 'workflows', badge: state.workflows.length },
    { id: 'scope', label: 'Scope', iconName: 'scope', badge: state.scopes.length },
    { id: 'history', label: 'History', iconName: 'history', badge: state.history.length },
    { id: 'settings', label: 'Settings', iconName: 'settings' }
  ];
  nav.innerHTML = items.map((item) => `
    <button type="button" class="nav-item ${state.view === item.id ? 'active' : ''}" data-action="nav" data-view="${item.id}">
      ${icon(item.iconName)}
      <span>${item.label}</span>
      ${item.badge !== undefined ? `<span class="nav-badge ${item.badgeClass || ''}">${item.badge}</span>` : ''}
    </button>
  `).join('');
}

function updateSidebar() {
  if (!state.catalog) return;
  renderNav();

  const cliTools = state.tools.filter((tool) => tool.kind === 'cli');
  const ready = cliTools.filter((tool) => state.detected.get(tool.id)?.installed).length;
  const missing = Math.max(0, cliTools.length - ready);
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  setText('sidebar-ready', `${ready}/${cliTools.length}`);
  setText('sidebar-scopes', String(state.scopes.length));
  setText('sidebar-runs', String(state.history.length));

  const meter = $('#sidebar-meter-fill');
  if (meter) meter.style.width = `${cliTools.length ? Math.round((ready / cliTools.length) * 100) : 0}%`;

  const note = state.detectionLoading
    ? 'Scanning toolchain…'
    : missing
      ? `${missing} CLI tools are not installed yet.`
      : 'Every cataloged CLI tool is ready.';
  setText('sidebar-detection-note', note);
}

function applyAccent(accent) {
  document.documentElement.dataset.accent = accent || 'cyan';
}

function setGlobalStatus(text, tone = 'idle', resetAfter = 0) {
  clearTimeout(statusTimer);
  const dot = $('#global-status-dot');
  const label = $('#global-status-text');
  if (dot) dot.className = `status-dot ${tone}`;
  if (label) label.textContent = text;
  if (resetAfter) {
    statusTimer = setTimeout(() => {
      if (state.console.status !== 'running') setGlobalStatus('Ready', 'idle');
    }, resetAfter);
  }
}

function updateMaxIcon(maximized) {
  const button = $('#window-max-button');
  if (!button) return;
  button.innerHTML = icon(maximized ? 'restore' : 'maximize');
  button.title = maximized ? 'Restore' : 'Maximize';
  button.setAttribute('aria-label', maximized ? 'Restore' : 'Maximize');
}

function updateMaxIconIfNeeded() {
  api.window.isMaximized().then(updateMaxIcon).catch(() => {});
}

function renderDashboardView() {
  const cliTools = state.tools.filter((tool) => tool.kind === 'cli');
  const installed = cliTools.filter((tool) => state.detected.get(tool.id)?.installed).length;
  const today = new Date().toDateString();
  const runsToday = state.history.filter((entry) => entry.kind === 'run' && new Date(entry.startedAt).toDateString() === today).length;
  const recent = state.history.slice(0, 5);

  const setupRows = SETUP_IDS.map((id) => renderSetupRow(id)).join('');
  const recentRows = recent.length
    ? recent.map((entry) => `
        <button type="button" class="recent-row" data-action="history-details" data-id="${attr(entry.id)}">
          <span class="recent-dot ${recentStatusClass(entry.status)}"></span>
          <span class="recent-main">
            <span class="recent-title">${esc(entry.toolName)}${entry.kind === 'install' ? ' <span class="tag">install</span>' : ''}</span>
            <span class="recent-meta">${esc(entry.target || entry.args || 'Local task')}</span>
          </span>
          <span class="recent-time">${timeAgo(entry.endedAt || entry.startedAt)}</span>
        </button>
      `).join('')
    : '<div class="dim" style="font-size:10.5px;padding:8px 4px;line-height:1.55">No activity yet. Run a workflow or open the arsenal to get started.</div>';

  const coverage = state.categories.map((category) => {
    const count = state.tools.filter((tool) => tool.category === category.id).length;
    return `
      <button type="button" class="filter-chip" data-action="filter-category" data-category="${category.id}">
        <span>${category.icon}</span>${esc(category.name)}<span class="chip-count">${count}</span>
      </button>
    `;
  }).join('');

  return `
    <div class="hero">
      <div class="hero-content">
        <span class="eyebrow">Security workbench</span>
        <h1>One deck. <span>Every tool.</span></h1>
        <p>HackDeck is not an operating system. It is a focused desktop cockpit for recon, web testing, OSINT, forensics, and supply-chain work — using the machine and tools you already trust.</p>
        <div class="hero-actions">
          <button type="button" class="btn primary" data-action="nav" data-view="tools">${icon('tools')} Open the arsenal</button>
          <button type="button" class="btn" data-action="nav" data-view="workflows">${icon('workflows')} Run a workflow</button>
          <button type="button" class="btn ghost" data-action="quick-local-scan">${icon('scope')} Scan localhost</button>
        </div>
        <div class="hero-safety">${icon('shield')} Scope-gated. Authorization required. Every run is logged.</div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">${icon('check')} Tools ready</div>
        <div class="stat-value">${installed}<small> / ${cliTools.length}</small></div>
        <div class="stat-note">${state.detectionLoading ? 'Scanning your toolchain…' : `${Math.max(0, cliTools.length - installed)} still need setup`}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">${icon('scope')} Authorized scopes</div>
        <div class="stat-value">${state.scopes.length}</div>
        <div class="stat-note">Every target must match a scope.</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">${icon('play')} Runs today</div>
        <div class="stat-value">${runsToday}</div>
        <div class="stat-note">${state.history.length} total records kept locally.</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">${icon('workflows')} Workflows</div>
        <div class="stat-value">${state.workflows.length}</div>
        <div class="stat-note">Guided, step-by-step playbooks.</div>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="dashboard-stack">
        <div class="card dash-card">
          <div class="section-head">
            <h2>Toolchain readiness</h2>
            <span class="muted">Get the runtime basics in place</span>
          </div>
          <div class="setup-list">${setupRows}</div>
        </div>

        <div class="card dash-card">
          <div class="section-head">
            <h2>Recent activity</h2>
            <button type="button" class="btn tiny ghost" data-action="nav" data-view="history">View all</button>
          </div>
          <div class="recent-list">${recentRows}</div>
        </div>
      </div>

      <div class="dashboard-stack">
        <div class="card dash-card">
          <div class="section-head">
            <h2>Quick actions</h2>
            <span class="muted">Start small</span>
          </div>
          <div class="quick-grid">
            <button type="button" class="quick-action" data-action="quick-local-scan">
              <span class="quick-icon">${icon('scope')}</span>
              <span><strong>Scan localhost</strong><span>Nmap service check on 127.0.0.1</span></span>
            </button>
            <button type="button" class="quick-action" data-action="nav" data-view="ai">
              <span class="quick-icon">${icon('spark')}</span>
              <span><strong>Launch Deck AI</strong><span>Autonomous operator inside your scope</span></span>
            </button>
            <button type="button" class="quick-action" data-action="nav" data-view="workflows">
              <span class="quick-icon">${icon('workflows')}</span>
              <span><strong>Pick a workflow</strong><span>Recon, OSINT, forensics, and more</span></span>
            </button>
            <button type="button" class="quick-action" data-action="nav" data-view="scope">
              <span class="quick-icon">${icon('plus')}</span>
              <span><strong>Add a scope</strong><span>Define what you are allowed to touch</span></span>
            </button>
            <button type="button" class="quick-action" data-action="nav" data-view="tools">
              <span class="quick-icon">${icon('tools')}</span>
              <span><strong>Browse tools</strong><span>Search the full catalog</span></span>
            </button>
          </div>
        </div>

        <div class="safety-card">
          ${icon('shield')}
          <div>
            <strong>Authorized targets only</strong>
            <p>HackDeck records the scope and confirmation for every run. Use it on your own systems, lab ranges, or engagements with written permission. The app is a launcher, not a license.</p>
          </div>
        </div>

        <div class="card dash-card">
          <div class="section-head">
            <h2>Arsenal coverage</h2>
            <span class="muted">${state.tools.length} entries</span>
          </div>
          <div class="filter-row">${coverage}</div>
        </div>
      </div>
    </div>
  `;
}

function renderSetupRow(id) {
  const tool = state.toolsById.get(id);
  if (!tool) return '';
  const detected = state.detected.get(id);
  const ready = Boolean(detected?.installed);
  const installing = state.installing.has(id);
  const detail = ready
    ? (detected.version || 'installed')
    : state.detectionLoading
      ? 'scanning…'
      : formatInstallManager(tool.installManager);

  return `
    <div class="setup-row ${ready ? 'ready' : ''}">
      <span class="setup-check">${ready ? icon('check', 11) : ''}</span>
      <span class="setup-name">${esc(tool.name)}</span>
      <span class="setup-detail">${esc(detail)}</span>
      ${ready ? '' : `<button type="button" class="btn tiny ghost" data-action="install-tool" data-id="${attr(id)}" ${installing ? 'disabled' : ''}>${installing ? 'Installing…' : 'Install'}</button>`}
    </div>
  `;
}

function renderToolsView() {
  const statusCounts = {
    all: state.tools.length,
    installed: state.tools.filter((tool) => tool.kind === 'cli' && state.detected.get(tool.id)?.installed).length,
    missing: state.tools.filter((tool) => tool.kind === 'cli' && !state.detected.get(tool.id)?.installed).length,
    web: state.tools.filter((tool) => tool.kind === 'web').length
  };
  const categoryChips = state.categories.map((category) => {
    const count = state.tools.filter((tool) => tool.category === category.id).length;
    return `
      <button type="button" class="filter-chip ${state.filters.category === category.id ? 'active' : ''}" data-action="filter-category" data-category="${category.id}">
        <span>${category.icon}</span>${esc(category.name)}<span class="chip-count">${count}</span>
      </button>
    `;
  }).join('');

  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Arsenal</span>
        <h1>The tool hub</h1>
        <p class="view-subtitle">A curated catalog of open-source security tools and reference sites. Install what you need, keep the rest out of your way, and run everything through the scope gate.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn" data-action="refresh-detection">${icon('refresh')} Refresh detection</button>
      </div>
    </div>

    <div class="tools-toolbar">
      <div class="toolbar-top">
        <div class="search-wrap">
          ${icon('search')}
          <input class="input search-input" id="tool-search" type="search" autocomplete="off" spellcheck="false" placeholder="Search tools, tags, categories…" value="${attr(state.filters.search)}">
          <button type="button" class="search-clear" id="search-clear" data-action="clear-search" style="display:${state.filters.search ? 'grid' : 'none'}" title="Clear search">×</button>
        </div>
        <button type="button" class="btn ghost" data-action="refresh-detection" title="Refresh installed tools">${icon('refresh')}</button>
      </div>

      <div class="filter-row">
        <button type="button" class="filter-chip ${state.filters.status === 'all' ? 'active' : ''}" data-action="filter-status" data-status="all">All <span class="chip-count">${statusCounts.all}</span></button>
        <button type="button" class="filter-chip ${state.filters.status === 'installed' ? 'active' : ''}" data-action="filter-status" data-status="installed">Installed <span class="chip-count">${statusCounts.installed}</span></button>
        <button type="button" class="filter-chip ${state.filters.status === 'missing' ? 'active' : ''}" data-action="filter-status" data-status="missing">Missing <span class="chip-count">${statusCounts.missing}</span></button>
        <button type="button" class="filter-chip ${state.filters.status === 'web' ? 'active' : ''}" data-action="filter-status" data-status="web">Web resources <span class="chip-count">${statusCounts.web}</span></button>
      </div>

      <div class="filter-row">
        <button type="button" class="filter-chip ${state.filters.category === 'all' ? 'active' : ''}" data-action="filter-category" data-category="all">All categories</button>
        ${categoryChips}
      </div>

      <div class="toolbar-meta">
        <span id="tool-count">${filteredTools().length} tools</span>
        <span>${state.detectionLoading ? 'Scanning installed tools…' : 'Detection runs locally; nothing is uploaded.'}</span>
      </div>
    </div>

    <div class="tool-grid" id="tool-grid">${renderToolGridHtml(filteredTools())}</div>
  `;
}

function renderToolGrid() {
  const grid = $('#tool-grid');
  if (!grid) return;
  const list = filteredTools();
  grid.innerHTML = renderToolGridHtml(list);
  const count = $('#tool-count');
  if (count) count.textContent = `${list.length} tools`;
}

function filteredTools() {
  const query = state.filters.search.trim().toLowerCase();
  const categoryIndex = new Map(state.categories.map((category, index) => [category.id, index]));

  function relevance(tool) {
    if (!query) return 0;
    const name = String(tool.name || '').toLowerCase();
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
    if ((tool.tags || []).some((tag) => String(tag).toLowerCase().includes(query))) return 3;
    if (String(tool.category || '').toLowerCase().includes(query)) return 4;
    return 5;
  }

  return state.tools
    .filter((tool) => {
      const detected = state.detected.get(tool.id);
      if (state.filters.status === 'installed' && !(tool.kind === 'cli' && detected?.installed)) return false;
      if (state.filters.status === 'missing' && !(tool.kind === 'cli' && !detected?.installed)) return false;
      if (state.filters.status === 'web' && tool.kind !== 'web') return false;
      if (state.filters.category !== 'all' && tool.category !== state.filters.category) return false;
      if (!query) return true;
      const haystack = [tool.name, tool.description, tool.category, ...(tool.tags || [])].join(' ').toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => {
      if (query) {
        const ar = relevance(a);
        const br = relevance(b);
        if (ar !== br) return ar - br;
      }
      const ai = categoryIndex.get(a.category) ?? 99;
      const bi = categoryIndex.get(b.category) ?? 99;
      if (ai !== bi) return ai - bi;
      const aReady = state.detected.get(a.id)?.installed ? 0 : 1;
      const bReady = state.detected.get(b.id)?.installed ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;
      return a.name.localeCompare(b.name);
    });
}

function renderToolGridHtml(list) {
  if (!list.length) {
    return `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">${icon('search', 20)}</div>
        <h3>No tools match that filter</h3>
        <p>Try a broader search, reset the category, or refresh detection if you just installed something.</p>
        <button type="button" class="btn small" data-action="filter-category" data-category="all">Reset category</button>
      </div>
    `;
  }
  return list.map((tool) => renderToolCard(tool)).join('');
}

function renderToolCard(tool) {
  const category = state.categoryMap.get(tool.category) || { name: tool.category, icon: '•', color: '#22d3ee' };
  const status = toolStatus(tool);
  const tags = (tool.tags || []).slice(0, 3).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('');
  return `
    <article class="tool-card" style="--cat:${category.color}">
      <div class="tool-top">
        <div class="tool-icon">${category.icon}</div>
        <div class="tool-title-wrap">
          <h3 title="${attr(tool.name)}">${esc(tool.name)}</h3>
          <div class="tool-category">${esc(category.name)}</div>
        </div>
        <span class="pill ${status.className}">${status.dot ? '<span class="dot"></span>' : ''}${esc(status.label)}</span>
      </div>
      <p class="tool-desc">${esc(tool.description)}</p>
      <div class="tag-row">${tags}</div>
      <div class="tool-meta">${esc(toolMeta(tool))}</div>
      <div class="tool-actions">${toolActions(tool)}</div>
    </article>
  `;
}

function toolStatus(tool) {
  if (tool.kind === 'web') return { label: 'Web', className: 'violet', dot: true };
  if (state.installing.has(tool.id)) return { label: 'Installing', className: 'warning', dot: true };
  const detected = state.detected.get(tool.id);
  if (detected?.installed) return { label: 'Installed', className: 'success', dot: true };
  if (state.detectionLoading) return { label: 'Scanning', className: '', dot: true };
  return { label: 'Missing', className: '', dot: true };
}

function toolMeta(tool) {
  if (tool.kind === 'web') return 'Reference · opens in your browser';
  const detected = state.detected.get(tool.id);
  if (detected?.installed) return detected.version ? `${tool.command} · ${detected.version}` : `${tool.command} · installed`;
  if (state.detectionLoading) return 'Detection pending';
  return `Install via ${formatInstallManager(tool.installManager)}`;
}

function toolActions(tool) {
  const installing = state.installing.has(tool.id);
  if (tool.kind === 'web') {
    return `
      <button type="button" class="btn primary small" data-action="open-external" data-url="${attr(tool.url)}">${icon('external')} Open</button>
      <button type="button" class="btn ghost small" data-action="tool-details" data-id="${attr(tool.id)}">Details</button>
    `;
  }
  const detected = state.detected.get(tool.id);
  if (installing) {
    return `<button type="button" class="btn small" disabled>${icon('download')} Installing…</button><button type="button" class="btn ghost small" data-action="tool-details" data-id="${attr(tool.id)}">Details</button>`;
  }
  if (detected?.installed) {
    return `<button type="button" class="btn primary small" data-action="run-tool" data-id="${attr(tool.id)}">${icon('play')} Run</button><button type="button" class="btn ghost small" data-action="tool-details" data-id="${attr(tool.id)}">Details</button>`;
  }
  if (tool.installManager === 'manual' || !tool.installManager) {
    return `<button type="button" class="btn small" data-action="open-external" data-url="${attr(tool.website)}">${icon('external')} Get it</button><button type="button" class="btn ghost small" data-action="tool-details" data-id="${attr(tool.id)}">Details</button>`;
  }
  return `<button type="button" class="btn small" data-action="install-tool" data-id="${attr(tool.id)}">${icon('download')} Install</button><button type="button" class="btn ghost small" data-action="tool-details" data-id="${attr(tool.id)}">Details</button>`;
}

function updateFilterChips() {
  $$('.filter-chip[data-action="filter-category"]').forEach((chip) => {
    chip.classList.toggle('active', (chip.dataset.category || 'all') === state.filters.category);
  });
  $$('.filter-chip[data-action="filter-status"]').forEach((chip) => {
    chip.classList.toggle('active', (chip.dataset.status || 'all') === state.filters.status);
  });
}

function updateSearchClear() {
  const clear = $('#search-clear');
  if (clear) clear.style.display = state.filters.search ? 'grid' : 'none';
}

function renderWorkflowsView() {
  if (!state.selectedWorkflow) {
    return `
      <div class="view-header">
        <div>
          <span class="eyebrow">Playbooks</span>
          <h1>Guided workflows</h1>
          <p class="view-subtitle">Step-by-step routines that keep the methodology visible. Every step still requires a target in scope and an explicit confirmation — no hidden automation.</p>
        </div>
      </div>
      <div class="workflow-grid">
        ${state.workflows.map((workflow) => renderWorkflowCard(workflow)).join('')}
      </div>
    `;
  }

  const workflow = state.workflowById.get(state.selectedWorkflow);
  if (!workflow) {
    state.selectedWorkflow = null;
    return renderWorkflowsView();
  }
  return renderWorkflowDetail(workflow);
}

function renderWorkflowCard(workflow) {
  return `
    <button type="button" class="workflow-card" data-action="workflow-select" data-id="${attr(workflow.id)}">
      <div class="workflow-card-top">
        <div class="workflow-icon">${workflow.icon || '▶'}</div>
        <span class="pill ${workflow.difficulty === 'Beginner' ? 'success' : workflow.difficulty === 'Advanced' ? 'danger' : 'warning'}">${esc(workflow.difficulty)}</span>
      </div>
      <h3>${esc(workflow.name)}</h3>
      <p>${esc(workflow.description)}</p>
      <div class="workflow-card-meta">
        <span>${workflow.steps.length} steps</span><span class="sep"></span>
        <span>${esc(workflow.estimated)}</span><span class="sep"></span>
        <span>${esc(TARGET_LABELS[workflow.targetMode] || workflow.targetMode)}</span>
      </div>
    </button>
  `;
}

function renderWorkflowDetail(workflow) {
  const targetState = ensureWorkflowTarget(workflow.id);
  const needsTarget = workflow.targetMode !== 'none';
  const scopeOptions = scopeOptionsForTypes(MODE_SCOPE_TYPES[workflow.targetMode] || []);
  const selectedScope = targetState.scopeId || (scopeOptions[0]?.id || '');
  if (!targetState.scopeId && selectedScope) targetState.scopeId = selectedScope;
  const progress = getProgress(workflow.id);
  const completed = progress.target === targetState.target ? progress.completed : [];
  const targetWarning = workflowTargetWarning(workflow, targetState, scopeOptions);

  return `
    <button type="button" class="btn ghost small workflow-back" data-action="workflow-back">${icon('chevronLeft')} All workflows</button>
    <div class="workflow-detail-head">
      <div class="workflow-detail-icon">${workflow.icon || '▶'}</div>
      <div class="workflow-detail-title">
        <h1>${esc(workflow.name)}</h1>
        <p>${esc(workflow.description)}</p>
        <div class="workflow-detail-badges">
          <span class="pill ${workflow.difficulty === 'Beginner' ? 'success' : workflow.difficulty === 'Advanced' ? 'danger' : 'warning'}">${esc(workflow.difficulty)}</span>
          <span class="pill">${workflow.steps.length} steps</span>
          <span class="pill">${esc(workflow.estimated)}</span>
          <span class="pill accent">${esc(TARGET_LABELS[workflow.targetMode] || workflow.targetMode)}</span>
          ${completed.length ? `<span class="pill success">${completed.length}/${workflow.steps.length} complete</span>` : ''}
        </div>
      </div>
      <button type="button" class="btn ghost small" data-action="workflow-reset" data-workflow="${attr(workflow.id)}">${icon('refresh')} Reset progress</button>
    </div>

    <div id="workflow-warning">${targetWarning}</div>

    ${needsTarget ? `
      <div class="target-bar">
        <div class="field">
          <label for="workflow-target-input">Target</label>
          <input class="input mono" id="workflow-target-input" data-workflow="${attr(workflow.id)}" value="${attr(targetState.target)}" placeholder="${attr(TARGET_PLACEHOLDERS[workflow.targetMode] || '')}" spellcheck="false" autocomplete="off">
        </div>
        <div class="field">
          <label for="workflow-scope-select">Authorized scope</label>
          <select class="select" id="workflow-scope-select" data-workflow="${attr(workflow.id)}">
            ${renderScopeOptions(selectedScope, MODE_SCOPE_TYPES[workflow.targetMode] || [])}
          </select>
        </div>
        <button type="button" class="btn" data-action="nav" data-view="scope">${icon('plus')} Add scope</button>
        <div class="field-hint">The target must match the selected scope. ${workflow.targetMode === 'path' ? 'Use an absolute path.' : 'Use the exact host, IP, CIDR, username, email, or image you are authorized to test.'}</div>
      </div>
    ` : ''}

    <div class="steps" id="workflow-steps">
      ${workflow.steps.map((step, index) => renderWorkflowStep(workflow, step, index, targetState.target, completed.includes(index))).join('')}
    </div>
  `;
}

function renderWorkflowStep(workflow, step, index, target, done) {
  const tool = state.toolsById.get(step.toolId);
  const installed = Boolean(state.detected.get(step.toolId)?.installed);
  const installing = state.installing.has(step.toolId);
  const command = formatStepCommand(step, target);
  const action = installing
    ? '<button type="button" class="btn small" disabled>Installing…</button>'
    : installed
      ? `<button type="button" class="btn primary small" data-action="workflow-step-run" data-workflow="${attr(workflow.id)}" data-step="${index}">${icon('play')} Run step</button>`
      : `<button type="button" class="btn small" data-action="workflow-step-install" data-tool="${attr(step.toolId)}">${icon('download')} Install ${tool ? esc(tool.name) : 'tool'}</button>`;

  return `
    <div class="step-card ${done ? 'done' : ''}" data-step="${index}">
      <div class="step-index">${done ? icon('check', 13) : index + 1}</div>
      <div class="step-main">
        <div class="step-title-row">
          <div>
            <h3>${esc(step.title)}</h3>
            <div class="step-tool">${tool ? esc(tool.name) : 'Unknown tool'} <span>·</span> ${esc(TARGET_LABELS[tool?.targetMode] || '')}</div>
          </div>
          <div class="step-actions">
            ${action}
            <button type="button" class="btn tiny ghost" data-action="workflow-step-details" data-tool="${attr(step.toolId)}">Details</button>
          </div>
        </div>
        <p class="step-note">${esc(step.note)}</p>
        <div class="step-command" data-command="${attr(tool?.command || step.toolId)}" data-template="${attr(step.args)}"><span class="prompt">$</span> <span class="step-command-text">${esc(command)}</span></div>
      </div>
    </div>
  `;
}

function updateWorkflowPreviews(workflowId) {
  const workflow = state.workflowById.get(workflowId);
  const targetState = ensureWorkflowTarget(workflowId);
  if (!workflow) return;
  const progress = getProgress(workflowId);
  const warningEl = $('#workflow-warning');
  if (warningEl) {
    const scopeOptions = scopeOptionsForTypes(MODE_SCOPE_TYPES[workflow.targetMode] || []);
    warningEl.innerHTML = workflowTargetWarning(workflow, targetState, scopeOptions);
  }
  $$('#workflow-steps .step-card').forEach((card) => {
    const index = Number(card.dataset.step);
    const step = workflow.steps[index];
    if (!step) return;
    const commandEl = card.querySelector('.step-command-text');
    if (commandEl) commandEl.textContent = formatStepCommand(step, targetState.target);
    const done = progress.target === targetState.target && progress.completed.includes(index);
    card.classList.toggle('done', done);
  });
}

function formatStepCommand(step, target) {
  const tool = state.toolsById.get(step.toolId);
  const args = fillTarget(step.args, target || '<target>');
  return `${tool?.command || step.toolId} ${args}`.trim();
}

function ensureWorkflowTarget(workflowId) {
  if (!state.workflowTargets[workflowId]) {
    const workflow = state.workflowById.get(workflowId);
    state.workflowTargets[workflowId] = {
      target: '',
      scopeId: defaultScopeForMode(workflow?.targetMode || 'none')
    };
  }
  return state.workflowTargets[workflowId];
}

function getProgress(workflowId) {
  const value = state.workflowProgress[workflowId];
  if (!value || typeof value !== 'object') return { target: '', completed: [] };
  return {
    target: typeof value.target === 'string' ? value.target : '',
    completed: Array.isArray(value.completed) ? value.completed.filter((n) => Number.isInteger(n)) : []
  };
}

function markStepComplete(workflowId, stepIndex, target) {
  const progress = getProgress(workflowId);
  if (progress.target !== target) {
    progress.target = target;
    progress.completed = [];
  }
  if (!progress.completed.includes(stepIndex)) progress.completed.push(stepIndex);
  state.workflowProgress[workflowId] = progress;
  saveProgress();
}

async function handleWorkflowStepRun(workflowId, stepIndex) {
  const workflow = state.workflowById.get(workflowId);
  const step = workflow?.steps?.[stepIndex];
  if (!workflow || !step) return;
  const entry = ensureWorkflowTarget(workflowId);
  if (workflow.targetMode !== 'none' && !entry.target.trim()) {
    showToast('Enter a target first.', 'warning');
    $('#workflow-target-input')?.focus();
    return;
  }
  const tool = state.toolsById.get(step.toolId);
  if (!tool) return;
  if (!state.detected.get(tool.id)?.installed) {
    showToast(`${tool.name} is not installed yet. Install it from this step first.`, 'warning');
    return;
  }
  if (workflow.targetMode !== 'none') {
    if (!entry.scopeId) {
      showToast('Select an authorized scope for this workflow first.', 'warning');
      return;
    }
    try {
      const check = await api.scopes.check(entry.scopeId, entry.target);
      if (!check?.ok) {
        showToast(check?.reason || 'The target does not match the selected scope.', 'warning');
        return;
      }
    } catch (error) {
      showToast(`Could not verify the scope: ${error.message}`, 'error');
      return;
    }
  }
  openRunModal(tool.id, {
    target: entry.target,
    scopeId: entry.scopeId,
    args: step.args,
    meta: { workflowId, stepIndex }
  });
}

function scopeOptionsForTypes(types) {
  return state.scopes.filter((scope) => types.includes(scope.type));
}

function renderScopeOptions(selected, types) {
  const options = scopeOptionsForTypes(types);
  if (!options.length) return '<option value="">No matching scope — add one first</option>';
  return options.map((scope) => `
    <option value="${attr(scope.id)}" ${scope.id === selected ? 'selected' : ''}>${esc(scope.label)} · ${esc(scope.type)} · ${esc(scope.value)}</option>
  `).join('');
}

function defaultScopeForMode(mode) {
  const options = scopeOptionsForTypes(MODE_SCOPE_TYPES[mode] || []);
  return (options.find((scope) => scope.type !== 'local') || options[0])?.id || '';
}

function defaultScopeForTool(tool, target) {
  const types = tool.allowedScopeTypes || MODE_SCOPE_TYPES[tool.targetMode] || [];
  const options = state.scopes.filter((scope) => types.includes(scope.type));
  if (isLikelyLocal(target)) {
    const local = options.find((scope) => scope.type === 'local');
    if (local) return local.id;
  }
  return (options.find((scope) => scope.type !== 'local') || options[0])?.id || '';
}

function isLikelyLocal(target) {
  const host = String(target || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/^\[|\]$/g, '')
    .split(':')[0];
  return host === 'localhost' || host.startsWith('127.') || host === '::1' || host.endsWith('.test') || host.endsWith('.local') || host === 'host.docker.internal';
}

function workflowTargetWarning(workflow, targetState, scopeOptions) {
  if (workflow.targetMode === 'none') return '';
  if (!scopeOptions.length) {
    return `<div class="target-warning">${icon('alert')} <span>No matching scope exists for this workflow. Add a ${esc(TARGET_LABELS[workflow.targetMode] || 'target')} scope first, then come back.</span></div>`;
  }
  const target = targetState.target.trim();
  if (!target) return '';
  const selected = state.scopes.find((scope) => scope.id === targetState.scopeId);
  if (selected?.type === 'local' && !isLikelyLocal(target)) {
    return `<div class="target-warning">${icon('alert')} <span>“${esc(target)}” is not a loopback target, but the selected scope is local. Add a domain, IP, CIDR, or URL scope and select it here before running a step.</span></div>`;
  }
  return '';
}

function renderScopeView() {
  const draft = state.scopeDraft;
  const typeInfo = state.scopeTypes.find((type) => type.id === draft.type) || state.scopeTypes[0] || { id: 'domain', label: 'Domain', hint: '' };
  const isLocal = draft.type === 'local';

  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Guardrails</span>
        <h1>Authorized scope</h1>
        <p class="view-subtitle">Scope entries are the technical half of the authorization gate. A target must match one of these entries before HackDeck will start a network or file tool.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn ghost" data-action="nav" data-view="history">${icon('history')} View run log</button>
      </div>
    </div>

    <div class="scope-layout">
      <div class="card card-pad scope-form">
        <div class="section-head">
          <h2>Add a scope</h2>
          <span class="muted">Be precise</span>
        </div>
        <form class="form-stack" data-form="scope">
          <div class="field">
            <label for="scope-label">Label</label>
            <input class="input" id="scope-label" name="label" value="${attr(draft.label)}" placeholder="Acme staging lab" autocomplete="off">
          </div>
          <div class="field">
            <label for="scope-type-select">Type</label>
            <select class="select" id="scope-type-select" name="type">
              ${state.scopeTypes.map((type) => `<option value="${attr(type.id)}" ${type.id === draft.type ? 'selected' : ''}>${esc(type.label)}</option>`).join('')}
            </select>
            <div class="field-hint" id="scope-type-hint">${esc(typeInfo.hint || '')}</div>
          </div>
          <div class="field ${isLocal ? 'hidden' : ''}" id="scope-value-wrap">
            <label for="scope-value">Value</label>
            <input class="input mono" id="scope-value" name="value" value="${attr(draft.value)}" placeholder="${attr(typeInfo.hint || '')}" spellcheck="false" autocomplete="off">
          </div>
          <div class="field">
            <label for="scope-notes">Authorization note</label>
            <textarea class="textarea" id="scope-notes" name="notes" placeholder="Client name, engagement ID, lab network owner, or a short reminder of why this is authorized.">${esc(draft.notes)}</textarea>
          </div>
          <button type="submit" class="btn primary">${icon('plus')} Add scope</button>
        </form>

        <div class="hint-box" style="margin-top:13px">
          ${icon('info')}
          <span>${isLocal ? 'The local loopback scope covers localhost, 127.0.0.1, ::1, and reserved *.test names. Add a domain, IP, CIDR, or URL scope for lab networks and remote targets.' : 'Subdomains are included for a domain scope. CIDR scopes accept IPv4 addresses. Path scopes are limited to the selected file or directory tree.'}</span>
        </div>
      </div>

      <div>
        <div class="section-head">
          <h2>Active scopes</h2>
          <span class="muted">${state.scopes.length} entries</span>
        </div>
        <div class="scope-list">
          ${state.scopes.length ? state.scopes.map((scope) => renderScopeCard(scope)).join('') : `
            <div class="empty-state">
              <div class="empty-icon">${icon('scope', 20)}</div>
              <h3>No scopes yet</h3>
              <p>Add a scope to unlock runnable tools. The built-in local loopback scope should be here by default.</p>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

function renderScopeCard(scope) {
  const typeInfo = state.scopeTypes.find((type) => type.id === scope.type) || { label: scope.type };
  return `
    <div class="scope-card">
      <div class="scope-type-icon">${scopeTypeIcon(scope.type)}</div>
      <div class="scope-main">
        <div class="scope-title-row">
          <h3>${esc(scope.label)}</h3>
          <span class="pill accent">${esc(typeInfo.label)}</span>
        </div>
        <div class="scope-value">${esc(scope.value)}</div>
        ${scope.notes ? `<div class="scope-notes">${esc(scope.notes)}</div>` : ''}
        <div class="scope-date">Added ${esc(formatDate(scope.createdAt))}</div>
      </div>
      <button type="button" class="icon-btn danger" data-action="remove-scope" data-id="${attr(scope.id)}" title="Remove scope" aria-label="Remove scope">${icon('trash')}</button>
    </div>
  `;
}

function renderHistoryView() {
  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Local audit trail</span>
        <h1>History</h1>
        <p class="view-subtitle">Every run and install is stored locally with its target, scope, exit code, duration, and the tail of its output. Nothing is sent to a server.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn ghost" data-action="history-export">${icon('download')} Export JSON</button>
        <button type="button" class="btn danger" data-action="history-clear">${icon('trash')} Clear</button>
      </div>
    </div>

    <div class="history-list">
      ${state.history.length ? state.history.map((entry) => renderHistoryRow(entry)).join('') : `
        <div class="empty-state">
          <div class="empty-icon">${icon('history', 20)}</div>
          <h3>No activity recorded</h3>
          <p>Run a tool or a workflow step. The scope, confirmation, output tail, and exit code will show up here.</p>
          <button type="button" class="btn small" data-action="nav" data-view="workflows">Open workflows</button>
        </div>
      `}
    </div>
  `;
}

function renderHistoryRow(entry) {
  const statusClass = historyStatusClass(entry.status);
  const label = STATUS_LABEL[entry.status] || entry.status;
  return `
    <button type="button" class="history-row" data-action="history-details" data-id="${attr(entry.id)}">
      <span class="history-status ${statusClass}"></span>
      <span class="history-main">
        <span class="history-title">${esc(entry.toolName)} <span class="tag">${entry.kind === 'install' ? 'install' : 'run'}</span></span>
        <span class="history-sub">${esc(entry.target || entry.args || 'Local task')}${entry.scopeLabel ? ` · ${esc(entry.scopeLabel)}` : ''}</span>
      </span>
      <span class="history-right">
        <span class="pill ${statusClass === 'success' ? 'success' : statusClass === 'failed' || statusClass === 'error' ? 'danger' : statusClass === 'cancelled' || statusClass === 'blocked' ? 'warning' : ''}">${esc(label)}</span>
        <span class="history-time"><div>${esc(formatDate(entry.endedAt || entry.startedAt))}</div><div>${esc(formatDuration(entry.durationMs))}</div></span>
      </span>
    </button>
  `;
}

function renderSettingsView() {
  const accent = state.settings.accent || 'cyan';
  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Preferences</span>
        <h1>Settings</h1>
        <p class="view-subtitle">Appearance, toolchain readiness, local data, and the legal reality of running security tooling.</p>
      </div>
    </div>

    <div class="settings-grid">
      <div class="card settings-card">
        <h2>Appearance</h2>
        <p>Pick the accent that makes the deck feel like yours. The layout and contrast stay the same.</p>
        <div class="accent-row">
          ${ACCENTS.map((item) => `
            <button type="button" class="accent-swatch ${accent === item.id ? 'active' : ''}" style="--swatch:${item.color}" data-action="set-accent" data-accent="${item.id}" title="${item.label}" aria-label="${item.label} accent"></button>
          `).join('')}
        </div>
      </div>

      <div class="card settings-card">
        <h2>Toolchain</h2>
        <p>Runtimes that unlock whole groups of tools. Install what you need; HackDeck detects the rest.</p>
        <div class="toolchain-list">
          ${TOOLCHAIN_IDS.map((id) => renderToolchainRow(id)).join('')}
        </div>
      </div>

      <div class="card settings-card">
        <h2>App info</h2>
        <p>Everything about this build, including where your local data lives.</p>
        <div class="settings-row"><span class="label">Version</span><span class="value">${esc(state.info?.version || '—')}</span></div>
        <div class="settings-row"><span class="label">Platform</span><span class="value">${esc(platformLabel(state.info?.platform))} · ${esc(state.info?.arch || '')}</span></div>
        <div class="settings-row"><span class="label">Runtime</span><span class="value">${esc(runtimeLabel(state.info?.runtime))}</span></div>
        <div class="settings-row"><span class="label">Data folder</span><span class="value">${esc(state.info?.dataPath || '—')}</span></div>
        <div style="display:flex;gap:7px;margin-top:12px">
          <button type="button" class="btn small" data-action="open-data-folder">${icon('folder')} Open data folder</button>
          <button type="button" class="btn small ghost" data-action="refresh-detection">${icon('refresh')} Refresh detection</button>
        </div>
      </div>

      <div class="card settings-card">
        <h2>Local data</h2>
        <p>HackDeck stores scopes, history, and settings in a single JSON file on this machine. A saved Deck AI API key stays in that local file, is never sent back to this window, and is left out of exports. Export your data before clearing anything you might want to keep.</p>
        <div style="display:flex;gap:7px;flex-wrap:wrap">
          <button type="button" class="btn small" data-action="history-export">${icon('download')} Export history</button>
          <button type="button" class="btn small danger" data-action="reset-data">${icon('trash')} Reset app data</button>
        </div>
        <div class="hint-box" style="margin-top:12px">
          ${icon('lock')}
          <span>No telemetry. No cloud account. No background uploads. The only network traffic is what your chosen tools send.</span>
        </div>
      </div>

      <div class="card settings-card">
        <h2>Authorized use</h2>
        <div class="legal-box">
          <strong>HackDeck is a launcher, not a permission slip.</strong> Use it only on systems you own or have explicit written authorization to test. Scope entries and confirmation checkboxes are guardrails, not legal advice. You are responsible for the commands you run and the targets you choose.
        </div>
      </div>
    </div>
  `;
}

function renderToolchainRow(id) {
  const tool = state.toolsById.get(id);
  if (!tool) return '';
  const detected = state.detected.get(id);
  const ready = Boolean(detected?.installed);
  const installing = state.installing.has(id);
  const detail = ready
    ? (detected.version || 'installed')
    : state.detectionLoading
      ? 'scanning…'
      : `via ${formatInstallManager(tool.installManager)}`;
  return `
    <div class="toolchain-row">
      <span class="setup-check ${ready ? 'ready' : ''}" style="${ready ? 'border-color:rgba(52,211,153,.36);background:var(--success-soft);color:var(--success)' : ''}">${ready ? icon('check', 11) : ''}</span>
      <div class="toolchain-main">
        <div class="toolchain-name">${esc(tool.name)}</div>
        <div class="toolchain-detail">${esc(detail)}</div>
      </div>
      ${ready ? '<span class="pill success">Ready</span>' : `<button type="button" class="btn tiny ghost" data-action="install-tool" data-id="${attr(id)}" ${installing ? 'disabled' : ''}>${installing ? 'Installing…' : 'Install'}</button>`}
    </div>
  `;
}

function openModal(html, className = '') {
  const root = $('#modal-root');
  if (!root) return;
  root.innerHTML = `<div class="modal-overlay" data-action="modal-overlay"><div class="modal ${className}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
  const focusable = root.querySelector('input:not([type="checkbox"]), select, textarea, button');
  if (focusable) setTimeout(() => focusable.focus(), 30);
}

function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
  document.body.classList.remove('modal-open');
  runModalState = null;
  state.pendingConfirm = null;
}

function openRunModal(toolId, prefill = {}) {
  if (isBusy()) {
    showToast('Another process is already running. Stop it or wait for it to finish.', 'warning');
    return;
  }

  const tool = state.toolsById.get(toolId);
  if (!tool) {
    showToast('Unknown tool.', 'error');
    return;
  }
  if (tool.kind === 'web') {
    openExternal(tool.url);
    return;
  }

  const detected = state.detected.get(tool.id);
  if (!detected?.installed) {
    if (state.detectionLoading) {
      showToast('Tool detection is still running. Try again in a moment.', 'info');
    } else {
      showToast(`${tool.name} is not installed yet. Use Install in the details panel.`, 'warning');
      openToolDetails(tool.id);
    }
    return;
  }

  const workflowContext = state.selectedWorkflow ? state.workflowTargets[state.selectedWorkflow] : null;
  const target = String(prefill.target ?? workflowContext?.target ?? '');
  const scopeId = prefill.scopeId || workflowContext?.scopeId || defaultScopeForTool(tool, target);
  const baseTemplate = prefill.args || tool.examples?.[0] || '';
  const args = fillTarget(baseTemplate, target);

  runModalState = {
    tool,
    target,
    scopeId,
    args,
    baseTemplate,
    argsDirty: Boolean(prefill.argsDirty),
    meta: prefill.meta || null
  };

  openModal(renderRunModal(tool, target, scopeId, args));
  syncRunModal();
  const targetInput = $('#run-target');
  if (targetInput) {
    targetInput.focus();
    targetInput.select();
  }
}

function renderRunModal(tool, target, scopeId, args) {
  const needsTarget = tool.targetMode !== 'none';
  const types = tool.allowedScopeTypes || MODE_SCOPE_TYPES[tool.targetMode] || [];
  const scopeOptions = scopeOptionsForTypes(types);
  const risk = RISK_INFO[tool.risk] || RISK_INFO.local;
  const category = state.categoryMap.get(tool.category) || { name: tool.category };
  const noScope = needsTarget && !scopeOptions.length;

  return `
    <div class="modal-head">
      <div>
        <h2>Run ${esc(tool.name)}</h2>
        <p>${esc(category.name)} · ${esc(TARGET_LABELS[tool.targetMode] || tool.targetMode)} · <span class="pill ${risk.className}" style="vertical-align:middle">${esc(risk.label)}</span></p>
      </div>
      <button type="button" class="icon-btn" data-action="modal-close" aria-label="Close">${icon('x')}</button>
    </div>
    <form data-form="run">
      <div class="modal-body">
        <div id="run-error" class="modal-error" style="display:none"></div>
        ${needsTarget ? `
          <div class="form-row" style="margin-bottom:13px">
            <div class="field">
              <label for="run-target">Target</label>
              <input class="input mono" id="run-target" value="${attr(target)}" placeholder="${attr(TARGET_PLACEHOLDERS[tool.targetMode] || '')}" spellcheck="false" autocomplete="off">
            </div>
            <div class="field">
              <label for="run-scope">Authorized scope</label>
              <select class="select" id="run-scope">${renderScopeOptions(scopeId, types)}</select>
            </div>
          </div>
          ${noScope ? `<div class="modal-note">No scope matches this tool. Add a scope first, then reopen this run dialog.</div>` : ''}
        ` : `<div class="modal-note">This tool runs locally and does not require a target. It still requires the authorization confirmation below.</div>`}

        <div class="field" style="margin-bottom:12px">
          <label for="run-args">Arguments</label>
          <textarea class="textarea mono" id="run-args" rows="2" spellcheck="false">${esc(args)}</textarea>
          <div class="field-hint">One command, no pipes or redirects. Quote paths that contain spaces. Use <span class="mono">{{target}}</span> only in workflow templates.</div>
        </div>

        <div class="command-preview" style="margin-bottom:14px">
          <span class="prompt">$</span>
          <code id="run-command">${esc(tool.command)} ${esc(args)}</code>
          <button type="button" class="copy-btn" data-action="copy-text" data-text="${attr(`${tool.command} ${args}`.trim())}" title="Copy command">${icon('copy', 14)}</button>
        </div>

        <div class="detail-grid">
          <div class="detail-box"><div class="label">Tool</div><div class="value">${esc(tool.name)}</div></div>
          <div class="detail-box"><div class="label">Target mode</div><div class="value">${esc(TARGET_LABELS[tool.targetMode] || tool.targetMode)}</div></div>
          <div class="detail-box"><div class="label">Risk</div><div class="value">${esc(risk.label)}</div></div>
          <div class="detail-box"><div class="label">Scope</div><div class="value" id="run-scope-label">${esc(scopeLabelById(scopeId))}</div></div>
        </div>

        <div class="checkbox-row">
          <input type="checkbox" id="run-ack">
          <label for="run-ack"><strong>I confirm I own this target or have explicit written permission to test it.</strong> I understand that HackDeck will record the target, scope, command, and output locally.</label>
        </div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-action="modal-close">Cancel</button>
        <button type="submit" class="btn primary" id="run-submit-button" disabled>${icon('play')} Run command</button>
      </div>
    </form>
  `;
}

function syncRunArgsFromTemplate() {
  if (!runModalState) return;
  const input = $('#run-args');
  if (!input) return;
  input.value = fillTarget(runModalState.baseTemplate, runModalState.target);
  runModalState.args = input.value;
}

function syncRunModal() {
  if (!runModalState) return;
  const targetInput = $('#run-target');
  if (targetInput) runModalState.target = targetInput.value;
  const argsInput = $('#run-args');
  if (argsInput) runModalState.args = argsInput.value;
  const scopeSelect = $('#run-scope');
  if (scopeSelect) runModalState.scopeId = scopeSelect.value;
  const ack = $('#run-ack')?.checked === true;
  const tool = runModalState.tool;

  const commandEl = $('#run-command');
  if (commandEl) commandEl.textContent = `${tool.command} ${runModalState.args}`.trim();
  const copyButton = $('.command-preview .copy-btn');
  if (copyButton) copyButton.dataset.text = `${tool.command} ${runModalState.args}`.trim();
  const scopeLabel = $('#run-scope-label');
  if (scopeLabel) scopeLabel.textContent = scopeLabelById(runModalState.scopeId);

  const requiresTarget = tool.targetMode !== 'none';
  const types = tool.allowedScopeTypes || MODE_SCOPE_TYPES[tool.targetMode] || [];
  const requiresScope = requiresTarget && scopeOptionsForTypes(types).length > 0;
  const ready = ack && (!requiresTarget || runModalState.target.trim()) && (!requiresScope || runModalState.scopeId);
  const button = $('#run-submit-button');
  if (button) button.disabled = !ready;
}

async function submitRun() {
  if (!runModalState) return;
  const tool = runModalState.tool;
  const ack = $('#run-ack')?.checked === true;
  const target = ($('#run-target')?.value || '').trim();
  const scopeId = $('#run-scope')?.value || '';
  const args = $('#run-args')?.value || '';
  const errorEl = $('#run-error');

  if (!ack) {
    showRunError('Confirm that you own the target or have written authorization.');
    return;
  }
  if (tool.targetMode !== 'none' && !target) {
    showRunError('A target is required for this tool.');
    return;
  }
  const types = tool.allowedScopeTypes || MODE_SCOPE_TYPES[tool.targetMode] || [];
  if (tool.targetMode !== 'none' && scopeOptionsForTypes(types).length && !scopeId) {
    showRunError('Select an authorized scope.');
    return;
  }

  const button = $('#run-submit-button');
  const restoreButton = () => {
    if (button) {
      button.disabled = false;
      button.innerHTML = `${icon('play')} Run command`;
    }
  };

  if (tool.targetMode !== 'none') {
    if (button) {
      button.disabled = true;
      button.textContent = 'Checking scope…';
    }
    try {
      const check = await api.scopes.check(scopeId, target);
      if (!check?.ok) {
        showRunError(check?.reason || 'The target does not match the selected scope.');
        restoreButton();
        return;
      }
    } catch (error) {
      showRunError(`Could not verify the scope: ${error.message}`);
      restoreButton();
      return;
    }
  }

  if (errorEl) errorEl.style.display = 'none';
  if (button) {
    button.disabled = true;
    button.textContent = 'Starting…';
  }

  api.runTool({
    toolId: tool.id,
    args,
    target,
    scopeId,
    acknowledge: ack,
    meta: runModalState.meta
  }).then((result) => {
    if (!result.ok) {
      restoreButton();
      showRunError(result.error || 'Could not start the command.');
      return;
    }
    closeModal();
  }).catch((error) => {
    restoreButton();
    showRunError(error.message || 'Could not start the command.');
  });
}

function showRunError(message) {
  const errorEl = $('#run-error');
  if (!errorEl) return;
  errorEl.innerHTML = `${icon('alert')} <span>${esc(message)}</span>`;
  errorEl.style.display = 'flex';
}

function openToolDetails(toolId) {
  const tool = state.toolsById.get(toolId);
  if (!tool) return;
  const category = state.categoryMap.get(tool.category) || { name: tool.category, icon: '•', color: '#22d3ee' };
  const detected = state.detected.get(tool.id);
  const status = toolStatus(tool);
  const risk = RISK_INFO[tool.risk] || RISK_INFO.local;
  const examples = tool.examples || [];
  const installLabel = tool.kind === 'web' ? 'Web resource — no install required' : (tool.installLabel || 'No install plan');
  const canInstall = tool.kind === 'cli' && !detected?.installed && tool.installManager && tool.installManager !== 'manual';
  const isManual = tool.kind === 'cli' && !detected?.installed && (!tool.installManager || tool.installManager === 'manual');
  const installing = state.installing.has(tool.id);

  const footer = tool.kind === 'web'
    ? `<button type="button" class="btn ghost" data-action="modal-close">Close</button><button type="button" class="btn primary" data-action="open-external" data-url="${attr(tool.url)}">${icon('external')} Open resource</button>`
    : detected?.installed
      ? `<button type="button" class="btn ghost" data-action="modal-close">Close</button><button type="button" class="btn primary" data-action="run-tool" data-id="${attr(tool.id)}">${icon('play')} Run ${esc(tool.name)}</button>`
      : canInstall
        ? `<button type="button" class="btn ghost" data-action="modal-close">Close</button><button type="button" class="btn primary" data-action="install-tool" data-id="${attr(tool.id)}" ${installing ? 'disabled' : ''}>${icon('download')} ${installing ? 'Installing…' : 'Install'}</button>`
        : `<button type="button" class="btn ghost" data-action="modal-close">Close</button><button type="button" class="btn" data-action="open-external" data-url="${attr(tool.website)}">${icon('external')} Project page</button>`;

  openModal(`
    <div class="modal-head">
      <div>
        <span class="eyebrow" style="font-size:9px">${esc(category.name)}</span>
        <h2>${esc(tool.name)}</h2>
        <p>${esc(tool.description)}</p>
      </div>
      <button type="button" class="icon-btn" data-action="modal-close" aria-label="Close">${icon('x')}</button>
    </div>
    <div class="modal-body">
      <div class="tag-row" style="margin-bottom:14px">${(tool.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>

      <div class="detail-grid">
        <div class="detail-box"><div class="label">Status</div><div class="value"><span class="pill ${status.className}">${esc(status.label)}</span></div></div>
        <div class="detail-box"><div class="label">Target mode</div><div class="value">${esc(TARGET_LABELS[tool.targetMode] || tool.targetMode)}</div></div>
        <div class="detail-box"><div class="label">Risk</div><div class="value">${esc(risk.label)}</div></div>
        <div class="detail-box"><div class="label">Version</div><div class="value">${esc(detected?.version || '—')}</div></div>
        <div class="detail-box"><div class="label">Install manager</div><div class="value">${esc(formatInstallManager(tool.installManager))}</div></div>
        <div class="detail-box"><div class="label">Executable</div><div class="value">${esc(detected?.path || tool.command || tool.url || '—')}</div></div>
      </div>

      <div class="field" style="margin-bottom:13px">
        <div class="field-label">Install command</div>
        <div class="command-preview">
          <span class="prompt">$</span>
          <code>${esc(installLabel)}</code>
          ${tool.kind === 'cli' ? `<button type="button" class="copy-btn" data-action="copy-install" data-id="${attr(tool.id)}" title="Copy install command">${icon('copy', 14)}</button>` : ''}
        </div>
      </div>

      ${examples.length ? `
        <div class="field" style="margin-bottom:13px">
          <div class="field-label">Example commands</div>
          ${examples.map((example, index) => `
            <div class="example-row">
              <code>${esc(tool.command || '')} ${esc(example)}</code>
              <button type="button" class="btn tiny ghost" data-action="use-example" data-tool-id="${attr(tool.id)}" data-index="${index}">Use</button>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small" data-action="open-external" data-url="${attr(tool.website)}">${icon('external')} Project website</button>
        ${tool.kind === 'web' ? '' : `<button type="button" class="btn small ghost" data-action="copy-install" data-id="${attr(tool.id)}">${icon('copy')} Copy install command</button>`}
      </div>
    </div>
    <div class="modal-foot">
      <div class="spacer"></div>
      ${footer}
    </div>
  `);
}

function openHistoryDetails(id) {
  const entry = state.history.find((item) => item.id === id);
  if (!entry) return;
  const statusClass = historyStatusClass(entry.status);
  const label = STATUS_LABEL[entry.status] || entry.status;
  const scopeLabel = entry.scopeLabel || '—';
  openModal(`
    <div class="modal-head">
      <div>
        <h2>${esc(entry.toolName)}</h2>
        <p><span class="pill ${statusClass === 'success' ? 'success' : statusClass === 'failed' || statusClass === 'error' ? 'danger' : statusClass === 'cancelled' || statusClass === 'blocked' ? 'warning' : ''}">${esc(label)}</span> <span class="tag" style="margin-left:5px">${entry.kind === 'install' ? 'install' : 'run'}</span></p>
      </div>
      <button type="button" class="icon-btn" data-action="modal-close" aria-label="Close">${icon('x')}</button>
    </div>
    <div class="modal-body">
      <div class="detail-grid">
        <div class="detail-box"><div class="label">Target</div><div class="value">${esc(entry.target || '—')}</div></div>
        <div class="detail-box"><div class="label">Scope</div><div class="value">${esc(scopeLabel)}</div></div>
        <div class="detail-box"><div class="label">Started</div><div class="value">${esc(formatDate(entry.startedAt))}</div></div>
        <div class="detail-box"><div class="label">Duration</div><div class="value">${esc(formatDuration(entry.durationMs))}</div></div>
        <div class="detail-box"><div class="label">Exit code</div><div class="value">${entry.exitCode === null || entry.exitCode === undefined ? '—' : esc(entry.exitCode)}</div></div>
        <div class="detail-box"><div class="label">Record ID</div><div class="value">${esc(entry.id.slice(0, 8))}</div></div>
      </div>
      <div class="field" style="margin-bottom:12px">
        <div class="field-label">Command / install plan</div>
        <div class="command-preview"><span class="prompt">$</span><code>${esc(entry.args || '—')}</code></div>
      </div>
      <div class="field">
        <div class="field-label">Output tail</div>
        <pre class="output-view">${esc(entry.output || 'No output captured.')}</pre>
      </div>
    </div>
    <div class="modal-foot">
      <div class="spacer"></div>
      <button type="button" class="btn ghost" data-action="modal-close">Close</button>
      <button type="button" class="btn" data-action="copy-history" data-id="${attr(entry.id)}">${icon('copy')} Copy output</button>
    </div>
  `);
}

function openConfirm({ title, message, confirmLabel, danger = false, onConfirm }) {
  state.pendingConfirm = onConfirm;
  openModal(`
    <div class="modal-head">
      <div>
        <h2>${esc(title)}</h2>
        <p>${esc(message)}</p>
      </div>
      <button type="button" class="icon-btn" data-action="modal-close" aria-label="Close">${icon('x')}</button>
    </div>
    <div class="modal-foot">
      <div class="spacer"></div>
      <button type="button" class="btn ghost" data-action="modal-close">Cancel</button>
      <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-action="confirm-yes">${esc(confirmLabel)}</button>
    </div>
  `, 'small');
}

let detectionPromise = null;
let lastRunTarget = '';

async function refreshDetection(force = false) {
  if (detectionPromise) return detectionPromise;
  state.detectionLoading = true;
  updateSidebar();
  setGlobalStatus('Scanning toolchain…', 'working');

  detectionPromise = (async () => {
    try {
      const states = await api.detectTools(force);
      state.detected = new Map((states || []).map((item) => [item.id, item]));
      state.detectionError = null;
    } catch (error) {
      state.detectionError = error.message;
      showToast(`Tool detection failed: ${error.message}`, 'error');
    } finally {
      state.detectionLoading = false;
      detectionPromise = null;
      renderView({ preserveScroll: true, preserveFocus: true });
      setGlobalStatus('Ready', 'idle');
    }
  })();

  return detectionPromise;
}

async function addScope() {
  const draft = state.scopeDraft;
  const result = await api.scopes.add({
    label: draft.label,
    type: draft.type,
    value: draft.type === 'local' ? 'loopback' : draft.value,
    notes: draft.notes
  });

  if (!result.ok) {
    showToast(result.error || 'Could not add scope.', 'error');
    return;
  }

  state.scopes = await api.scopes.list();
  state.scopeDraft = { label: '', type: draft.type, value: '', notes: '' };
  renderView({ preserveScroll: true });
  showToast(`Scope added: ${result.scope.label}`, 'success');
}

async function exportHistory() {
  try {
    const result = await api.history.exportJson();
    if (result?.cancelled) return;
    if (!result?.ok) {
      showToast(result?.error || 'Export failed.', 'error');
      return;
    }
    showToast(`History exported to ${result.path}`, 'success');
  } catch (error) {
    showToast(`Export failed: ${error.message}`, 'error');
  }
}

function setAccent(accent) {
  state.settings.accent = accent;
  applyAccent(accent);
  api.settings.set({ accent });
  renderView({ preserveScroll: true });
}

async function installTool(toolId) {
  const tool = state.toolsById.get(toolId);
  if (!tool) return;
  if (tool.kind === 'web') {
    openExternal(tool.url);
    return;
  }
  if (state.installing.has(toolId)) return;
  if (isBusy()) {
    showToast('A process is already running in the console. Stop it or wait before installing.', 'warning');
    return;
  }
  if (state.detected.get(toolId)?.installed) {
    showToast(`${tool.name} is already installed.`, 'info');
    return;
  }

  state.installing.add(toolId);
  state.console = {
    visible: true,
    mode: 'install',
    toolId,
    runId: null,
    installId: null,
    title: `Installing ${tool.name}`,
    subtitle: tool.installLabel || 'Resolving install plan…',
    status: 'starting',
    output: ''
  };
  clearConsoleOutput();
  appendConsole('system', `Preparing ${tool.name}...\n`);
  showConsole();
  setGlobalStatus(`Installing ${tool.name}`, 'working');
  renderView({ preserveScroll: true, preserveFocus: true });

  try {
    const result = await api.installTool(toolId);
    if (!result.ok) {
      state.installing.delete(toolId);
      state.console.status = 'blocked';
      appendConsole('system', `\n${result.error || 'Install could not start.'}\n`);
      renderConsoleHeader();
      setGlobalStatus('Install blocked', 'warning', 5000);
      showToast(result.error || 'Install could not start.', 'error', {
        actionUrl: tool.website,
        actionLabel: 'Open project page'
      });
      renderView({ preserveScroll: true, preserveFocus: true });
      return;
    }
    if (!state.console.installId) state.console.installId = result.installId;
  } catch (error) {
    state.installing.delete(toolId);
    state.console.status = 'error';
    appendConsole('system', `\nInstall failed to start: ${error.message}\n`);
    renderConsoleHeader();
    setGlobalStatus('Install failed', 'error', 5000);
    showToast(`Install failed: ${error.message}`, 'error');
    renderView({ preserveScroll: true, preserveFocus: true });
  }
}

function handleInstallStart(payload) {
  state.installing.add(payload.toolId);
  if (state.console.mode !== 'install' || state.console.toolId !== payload.toolId) {
    state.console = {
      visible: true,
      mode: 'install',
      toolId: payload.toolId,
      runId: null,
      installId: payload.installId,
      title: `Installing ${payload.toolName}`,
      subtitle: payload.command,
      status: 'running',
      output: ''
    };
    clearConsoleOutput();
  } else {
    state.console.installId = payload.installId;
    state.console.title = `Installing ${payload.toolName}`;
    state.console.subtitle = payload.command;
    state.console.status = 'running';
  }
  showConsole();
  appendConsole('command', `$ ${payload.command}\n\n`);
  setGlobalStatus(`Installing ${payload.toolName}`, 'working');
  renderView({ preserveScroll: true, preserveFocus: true });
}

function handleInstallOutput(payload) {
  const matches = state.console.mode === 'install' && (
    (state.console.installId && state.console.installId === payload.installId) ||
    (!state.console.installId && state.console.toolId && state.installing.has(state.console.toolId))
  );
  if (!matches) return;
  appendConsole(payload.stream || 'stdout', payload.chunk || '');
}

async function handleInstallExit(payload) {
  state.installing.delete(payload.toolId);
  if (payload.state) state.detected.set(payload.toolId, payload.state);

  const matches = state.console.mode === 'install' && (
    state.console.installId === payload.installId ||
    state.console.toolId === payload.toolId
  );

  if (matches) {
    state.console.status = payload.status || 'unknown';
    state.console.installId = null;
    appendConsole('system', `\n[installer ${payload.status || 'finished'}${payload.exitCode !== null && payload.exitCode !== undefined ? ` · exit ${payload.exitCode}` : ''} · ${formatDuration(payload.durationMs)}]\n`);
    if (payload.warning) appendConsole('system', `${payload.warning}\n`);
    if (payload.error) appendConsole('system', `${payload.error}\n`);
    renderConsoleHeader();
    setGlobalStatus(
      payload.status === 'success' ? 'Install complete' : payload.status === 'cancelled' ? 'Install cancelled' : 'Install failed',
      payload.status === 'success' ? 'success' : payload.status === 'cancelled' ? 'warning' : 'error',
      5000
    );
  }

  // During an AI session the operator log reports installs; avoid toast spam.
  if (!state.ai.running) {
    if (payload.status === 'success') {
      showToast(`${payload.toolName} installed.`, 'success');
      setTimeout(() => refreshDetection(true), 650);
    } else if (payload.status === 'cancelled') {
      showToast('Install cancelled.', 'warning');
    } else {
      showToast(payload.error || payload.warning || `${payload.toolName} install failed.`, 'error', {
        actionUrl: payload.manualUrl,
        actionLabel: payload.manualUrl ? 'Open project page' : ''
      });
    }
  }

  await refreshHistory();
  renderView({ preserveScroll: true, preserveFocus: true });
}

function handleRunStart(payload) {
  lastRunTarget = payload.target || '';
  state.console = {
    visible: true,
    mode: 'run',
    toolId: payload.toolId,
    runId: payload.runId,
    installId: null,
    title: payload.toolName,
    subtitle: payload.command,
    status: 'running',
    output: ''
  };
  showConsole();
  clearConsoleOutput();
  appendConsole('command', `$ ${payload.command}\n\n`);
  setGlobalStatus(`Running ${payload.toolName}`, 'working');
}

function handleRunOutput(payload) {
  if (!state.console.runId || state.console.runId !== payload.runId) return;
  appendConsole(payload.stream || 'stdout', payload.chunk || '');
}

async function handleRunExit(payload) {
  if (state.console.runId !== payload.runId) return;
  const status = payload.status || 'unknown';
  state.console.status = status;
  state.console.runId = null;

  const exitText = payload.exitCode === null || payload.exitCode === undefined
    ? status
    : `exit ${payload.exitCode}`;
  appendConsole('system', `\n[${status}${payload.exitCode !== null && payload.exitCode !== undefined ? ` · ${exitText}` : ''}${payload.durationMs !== undefined ? ` · ${formatDuration(payload.durationMs)}` : ''}]\n`);
  if (payload.error) appendConsole('system', `${payload.error}\n`);
  renderConsoleHeader();

  setGlobalStatus(
    status === 'success' ? 'Run complete' : status === 'cancelled' ? 'Run cancelled' : 'Run failed',
    status === 'success' ? 'success' : status === 'cancelled' ? 'warning' : 'error',
    5000
  );

  const meta = payload.meta;
  // Operator-driven runs are reported in the Deck AI log instead of toasts.
  if (!meta?.agentSessionId) {
    showToast(
      `${payload.toolName} ${status === 'success' ? 'finished successfully' : status === 'cancelled' ? 'was cancelled' : 'failed'}${payload.exitCode !== null && payload.exitCode !== undefined ? ` (exit ${payload.exitCode})` : ''}.`,
      status === 'success' ? 'success' : status === 'cancelled' ? 'warning' : 'error'
    );
  }
  if (meta?.workflowId && Number.isInteger(meta.stepIndex) && status === 'success') {
    markStepComplete(meta.workflowId, meta.stepIndex, lastRunTarget);
    if (state.view === 'workflows' && state.selectedWorkflow === meta.workflowId) {
      renderView({ preserveScroll: true, preserveFocus: true });
    }
  }

  await refreshHistory();
  renderView({ preserveScroll: true, preserveFocus: true });
}

async function refreshHistory() {
  try {
    state.history = await api.history.list();
  } catch {
    // Keep the existing history if the read fails.
  }
  updateSidebar();
}

function isBusy() {
  return state.ai.running || state.console.status === 'starting' || state.console.status === 'running';
}

function showConsole() {
  const panel = $('#console-panel');
  if (panel) panel.classList.remove('hidden');
  state.console.visible = true;
  renderConsoleHeader();
  const body = $('#console-body');
  if (body) body.scrollTop = body.scrollHeight;
}

function hideConsole() {
  const panel = $('#console-panel');
  if (panel) panel.classList.add('hidden');
  state.console.visible = false;
}

function renderConsoleHeader() {
  const dot = $('#console-dot');
  const title = $('#console-title');
  const subtitle = $('#console-subtitle');
  const status = state.console.status || 'idle';
  const dotClass = status === 'starting' ? 'running' : status;
  if (dot) dot.className = `console-dot ${dotClass}`;
  if (title) title.textContent = state.console.title || 'Console';
  if (subtitle) subtitle.textContent = state.console.subtitle || 'No active process';
  if (status === 'running' || status === 'starting') {
    setGlobalStatus(`Running ${state.console.title || 'process'}`, 'working');
  }
}

function clearConsoleOutput() {
  const output = $('#console-output');
  if (output) output.innerHTML = '';
  state.console.output = '';
}

function appendConsole(stream, text) {
  if (!text) return;
  const output = $('#console-output');
  if (!output) return;
  const span = document.createElement('span');
  if (stream === 'stderr') span.className = 'console-line-stderr';
  else if (stream === 'system') span.className = 'console-line-system';
  else if (stream === 'command') span.className = 'console-line-command';
  span.textContent = text;
  output.appendChild(span);

  state.console.output = (state.console.output + text).slice(-300000);
  while (output.childNodes.length > 4000) output.removeChild(output.firstChild);

  const body = $('#console-body');
  if (body) body.scrollTop = body.scrollHeight;
}

function stopActiveProcess() {
  if (state.ai.running) {
    appendConsole('system', '\nStopping the Deck AI operator...\n');
    stopAgent();
    return;
  }
  if (!isBusy()) {
    showToast('No process is currently running.', 'info');
    return;
  }
  appendConsole('system', '\nStopping process...\n');
  if (state.console.mode === 'run' && state.console.runId) {
    api.cancelRun(state.console.runId);
  } else if (state.console.mode === 'install' && state.console.installId) {
    api.cancelInstall(state.console.installId);
  }
}

function showToast(message, type = 'info', options = {}) {
  const root = $('#toast-root');
  if (!root) return;
  toastSeq += 1;
  const id = `toast-${toastSeq}`;
  const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : type === 'warning' ? 'alert' : 'info';
  const titleMap = { success: 'Success', error: 'Error', warning: 'Heads up', info: 'Info' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.id = id;
  el.innerHTML = `
    <span class="toast-icon">${icon(iconName, 16)}</span>
    <div class="toast-content">
      <div class="toast-title">${esc(titleMap[type] || 'Info')}</div>
      <div class="toast-message">${esc(message).replace(/\n/g, '<br>')}</div>
      ${options.actionUrl ? `<button type="button" class="toast-action" data-action="open-external" data-url="${attr(options.actionUrl)}">${esc(options.actionLabel || 'Open link')} ${icon('external', 11)}</button>` : ''}
    </div>
    <button type="button" class="toast-close" data-action="dismiss-toast" data-toast="${id}" aria-label="Dismiss">×</button>
  `;
  root.appendChild(el);
  while (root.children.length > 4) root.removeChild(root.firstChild);
  setTimeout(() => removeToast(el), 5600);
}

function removeToast(el) {
  if (!el || !el.isConnected) return;
  el.classList.add('leaving');
  setTimeout(() => el.remove(), 190);
}

function showFatal(error) {
  const root = $('#view-root');
  if (!root) return;
  root.innerHTML = `
    <div class="view">
      <div class="empty-state" style="margin-top:40px">
        <div class="empty-icon">${icon('alert', 20)}</div>
        <h3>HackDeck could not start</h3>
        <p>${esc(error?.message || 'Unknown startup error.')}</p>
      </div>
    </div>
  `;
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error('Clipboard API unavailable');
    }
    showToast('Copied to clipboard.', 'success');
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      showToast('Copied to clipboard.', 'success');
    } catch {
      showToast('Could not access the clipboard.', 'error');
    }
  }
}

async function openExternal(url) {
  if (!url) return;
  const result = await api.openExternal(url);
  if (result && !result.ok) showToast(result.error || 'Could not open link.', 'error');
}

function quoteArg(value) {
  const text = String(value ?? '');
  if (!/[\s"]/g.test(text)) return text;
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function fillTarget(template, target) {
  return String(template || '').split('{{target}}').join(target ? quoteArg(target) : '{{target}}');
}

function scopeLabelById(id) {
  const scope = state.scopes.find((item) => item.id === id);
  return scope ? `${scope.label} (${scope.type})` : 'No scope selected';
}

function scopeTypeIcon(type) {
  const map = {
    local: '🖥️',
    domain: '🌐',
    ip: '📍',
    cidr: '📡',
    url: '🔗',
    path: '📁',
    username: '👤',
    email: '✉️',
    image: '📦'
  };
  return map[type] || '🎯';
}

function formatInstallManager(manager) {
  const map = {
    winget: 'winget',
    brew: 'Homebrew',
    apt: 'apt',
    pipx: 'pipx',
    go: 'Go',
    gem: 'RubyGems',
    cargo: 'Cargo',
    python: 'pip',
    choco: 'Chocolatey',
    manual: 'manual',
    builtin: 'built-in'
  };
  return map[manager] || manager || 'manual';
}

function platformLabel(platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform || 'Unknown';
}

function runtimeLabel(runtime) {
  if (runtime === 'tauri') return 'Tauri · Rust';
  return runtime || 'Tauri · Rust';
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function timeAgo(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(value);
}

function formatDuration(ms) {
  const value = Number(ms) || 0;
  if (value < 1000) return `${Math.round(value)} ms`;
  if (value < 60000) return `${(value / 1000).toFixed(1)} s`;
  const minutes = Math.floor(value / 60000);
  const seconds = Math.round((value % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function historyStatusClass(status) {
  if (status === 'success') return 'success';
  if (status === 'failed' || status === 'error') return 'failed';
  if (status === 'cancelled' || status === 'blocked') return 'cancelled';
  return '';
}

function recentStatusClass(status) {
  if (status === 'success') return 'success';
  if (status === 'failed' || status === 'error') return 'failed';
  if (status === 'cancelled' || status === 'blocked') return 'cancelled';
  return '';
}

// ---------------------------------------------------------------------------
// Deck AI — autonomous operator
// ---------------------------------------------------------------------------

function applySavedAi(settings) {
  const savedAi = {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    autoInstall: true,
    maxSteps: 8,
    hasApiKey: false,
    ...((settings && settings.ai) || {})
  };
  state.settings = { accent: 'cyan', ...(settings || {}), ai: savedAi };
  state.ai.conn = {
    provider: AI_PROVIDERS.some((item) => item.id === savedAi.provider) ? savedAi.provider : 'custom',
    baseUrl: savedAi.baseUrl,
    model: savedAi.model,
    apiKey: '',
    hasApiKey: Boolean(savedAi.hasApiKey),
    clearKey: false
  };
  state.ai.autoInstall = savedAi.autoInstall !== false;
  state.ai.maxSteps = clampSteps(savedAi.maxSteps);
  if (!state.scopes.some((scope) => scope.id === state.ai.scopeId)) {
    state.ai.scopeId = (state.scopes.find((scope) => scope.type === 'local') || state.scopes[0] || {}).id || '';
  }
}

function aiProvider() {
  const conn = state.ai.conn;
  return AI_PROVIDERS.find((item) => item.id === conn.provider) || AI_PROVIDERS[AI_PROVIDERS.length - 1];
}

// A saved API key belongs to the saved connection (provider + base URL). When
// the form is edited to a different provider or endpoint, that key is not
// treated as usable for the new connection and is never sent to it: saving
// without a newly typed key clears it, and testing sends an explicit empty key.
function aiConnectionMatchesSaved() {
  const conn = state.ai.conn;
  const saved = state.settings.ai || {};
  return saved.provider === conn.provider && String(saved.baseUrl || '').trim() === conn.baseUrl.trim();
}

function aiSavedKeyActive() {
  return Boolean(state.ai.conn.hasApiKey && aiConnectionMatchesSaved());
}

function formatAiProviderNote(text) {
  return esc(text || '').replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderAiProviderOptions(selected) {
  const groups = [];
  const grouped = new Map();
  AI_PROVIDERS.forEach((item) => {
    const name = item.group || 'Providers';
    if (!grouped.has(name)) {
      grouped.set(name, []);
      groups.push(name);
    }
    grouped.get(name).push(item);
  });
  return groups
    .map((name) => `<optgroup label="${attr(name)}">${grouped.get(name)
      .map((item) => `<option value="${attr(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.label)}</option>`)
      .join('')}</optgroup>`)
    .join('');
}

function aiLaunchBlockReason() {
  const ai = state.ai;
  if (ai.running) return 'running';
  if (!state.scopes.length) return 'no-scope';
  if (!ai.scopeId || !state.scopes.some((scope) => scope.id === ai.scopeId)) return 'scope';
  const provider = aiProvider();
  if (provider.needsKey && !aiSavedKeyActive() && !ai.conn.apiKey.trim()) return 'key';
  if (ai.objective.trim().length < 8) return 'objective';
  if (!ai.acknowledge) return 'ack';
  return '';
}

function aiLaunchHint(reason) {
  switch (reason) {
    case 'running':
      return 'The operator is working. Stop ends the active tool and the session immediately.';
    case 'no-scope':
      return 'Add an authorized scope on the Scope page before launching the operator.';
    case 'scope':
      return 'Select the authorized scope this run is allowed to touch.';
    case 'key':
      return 'Add an API key under Model connection, or switch to a local provider such as Ollama.';
    case 'objective':
      return 'Describe the outcome you want in a sentence or two.';
    case 'ack':
      return 'Confirm authorization to enable launch. You confirm again for every run.';
    default:
      return `Ready. The operator may use up to ${state.ai.maxSteps} step${state.ai.maxSteps === 1 ? '' : 's'} inside the selected scope.`;
  }
}

function syncAiLaunch() {
  if (state.view !== 'ai') return;
  const reason = aiLaunchBlockReason();
  const button = $('#ai-launch-button');
  if (button) button.disabled = Boolean(reason);
  const hint = $('#ai-launch-hint');
  if (hint) {
    hint.textContent = aiLaunchHint(reason);
    hint.className = `field-hint${reason && reason !== 'running' ? ' warn' : ''}`;
  }
}

function renderAiScopeOptions(selected) {
  if (!state.scopes.length) return '<option value="">No scopes available</option>';
  return [
    `<option value="" ${selected ? '' : 'selected'} disabled>Select a scope…</option>`,
    ...state.scopes.map((scope) => `<option value="${attr(scope.id)}" ${scope.id === selected ? 'selected' : ''}>${esc(scope.label)} · ${esc(scope.type)}: ${esc(scope.value)}</option>`)
  ].join('');
}

function aiResultClass(status) {
  if (status === 'success') return 'success';
  if (status === 'cancelled') return 'warning';
  return 'danger';
}

function renderAiEntry(entry) {
  switch (entry.type) {
    case 'thought':
      return `
        <div class="ai-entry thought">
          <span class="ai-entry-tag">Thought</span>
          <p>${esc(entry.text)}</p>
        </div>`;
    case 'action': {
      const isInstall = entry.action === 'install';
      const targetLine = isInstall
        ? `<div class="ai-entry-sub">Installs the tool system-wide so later steps can run it${entry.scopeLabel ? ` · session scope ${esc(entry.scopeLabel)}` : ''}</div>`
        : `<div class="ai-entry-sub">Target <code>${esc(entry.target)}</code>${entry.scopeLabel ? ` · scope ${esc(entry.scopeLabel)}` : ''}</div>`;
      return `
        <div class="ai-entry action">
          <div class="ai-entry-head">
            <span class="ai-step">Step ${esc(entry.step)}</span>
            <span class="pill ${isInstall ? 'violet' : 'accent'}">${isInstall ? 'Install' : 'Run'}</span>
            <strong class="ai-tool-name">${esc(entry.toolName || entry.toolId)}</strong>
            ${entry.reason ? `<span class="ai-entry-reason">${esc(entry.reason)}</span>` : ''}
          </div>
          ${targetLine}
          <div class="command-preview">
            <span class="prompt">$</span>
            <code>${esc(entry.command || '')}</code>
          </div>
        </div>`;
    }
    case 'blocked':
      return `
        <div class="ai-entry blocked">
          <span class="ai-entry-head"><span class="ai-step">Step ${esc(entry.step)}</span><strong>${icon('shield', 14)} Guardrail blocked ${esc(entry.action)}${entry.toolId ? ` · ${esc(entry.toolId)}` : ''}</strong></span>
          <p>${esc(entry.reason)}</p>
        </div>`;
    case 'result': {
      const isInstall = entry.action === 'install';
      const output = entry.output || '';
      const lines = output ? output.split('\n').length : 0;
      const exitText = entry.exitCode === null || entry.exitCode === undefined ? '' : ` · exit ${entry.exitCode}`;
      const durationText = entry.durationMs === null || entry.durationMs === undefined ? '' : ` · ${formatDuration(entry.durationMs)}`;
      return `
        <div class="ai-entry result">
          <div class="ai-entry-head">
            <span class="ai-step">Step ${esc(entry.step)}</span>
            <span class="pill ${aiResultClass(entry.status)}">${esc(isInstall ? 'Install' : 'Result')} · ${esc(entry.status)}</span>
            <strong class="ai-tool-name">${esc(entry.toolName || entry.toolId)}</strong>
            <span class="ai-entry-reason">${esc(entry.summary || '')}${esc(exitText)}${esc(durationText)}</span>
          </div>
          ${output ? `
            <details class="ai-output">
              <summary>Tool output · ${lines} line${lines === 1 ? '' : 's'}</summary>
              <pre>${esc(output)}</pre>
            </details>` : ''}
        </div>`;
    }
    case 'notice':
      return `
        <div class="ai-entry notice ${entry.tone === 'warning' ? 'warn' : ''}">
          ${icon('info', 14)}
          <p>${esc(entry.text)}</p>
        </div>`;
    case 'error':
      return `
        <div class="ai-entry error">
          ${icon('alert', 14)}
          <p>${entry.step ? `<strong>Step ${esc(entry.step)} · </strong>` : ''}${esc(entry.text)}</p>
        </div>`;
    default:
      return '';
  }
}

function renderAiReport(finish) {
  const findings = Array.isArray(finish.findings) ? finish.findings : [];
  const recommendations = Array.isArray(finish.recommendations) ? finish.recommendations : [];
  return `
    <div class="ai-report">
      <div class="ai-report-head">
        <span class="ai-report-icon">${icon('spark', 18)}</span>
        <div>
          <span class="eyebrow">Operator report</span>
          <h3>Final report</h3>
        </div>
      </div>
      <p class="ai-report-summary">${esc(finish.summary || '')}</p>
      ${findings.length ? `
        <div class="ai-report-section">
          <h4>Findings</h4>
          <ul>${findings.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
        </div>` : ''}
      ${recommendations.length ? `
        <div class="ai-report-section">
          <h4>Recommended next steps</h4>
          <ul>${recommendations.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
        </div>` : ''}
    </div>`;
}

function renderAiLogHtml() {
  const ai = state.ai;
  const parts = ai.entries.map((entry) => renderAiEntry(entry));
  if (ai.finish) parts.push(renderAiReport(ai.finish));
  if (!parts.length) {
    return `
      <div class="ai-log-empty">
        <span class="ai-log-empty-icon">${icon('spark', 20)}</span>
        <div>
          <strong>${ai.running ? 'Warming up' : 'Nothing logged yet'}</strong>
          <span>${ai.running
            ? 'Detecting installed tools and briefing the model…'
            : 'Launch the operator and every thought, guardrail decision, command, and result will appear here in order.'}</span>
        </div>
      </div>`;
  }
  return parts.join('');
}

function renderAiView() {
  const ai = state.ai;
  const conn = ai.conn;
  const provider = aiProvider();
  const savedAi = state.settings.ai || {};
  const scope = state.scopes.find((item) => item.id === ai.scopeId);
  const statusInfo = AI_STATUS[ai.status] || AI_STATUS.idle;
  const blockReason = aiLaunchBlockReason();
  const needsKey = provider.needsKey;
  const hasSavedKey = aiSavedKeyActive();
  const sameConnection = aiConnectionMatchesSaved();
  const keyState = hasSavedKey ? 'saved' : (needsKey ? 'missing' : 'not-needed');
  const keyPill = keyState === 'saved'
    ? '<span class="pill success">Key saved</span>'
    : keyState === 'missing'
      ? '<span class="pill warning">Key needed</span>'
      : '<span class="pill violet">No key needed</span>';
  const targetPlaceholder = scope
    ? ({ local: '127.0.0.1 or localhost', domain: `A host inside ${scope.value}`, ip: `An IP inside ${scope.value}`, cidr: `An IP inside ${scope.value}`, url: `A URL inside ${scope.value}`, path: `A path inside ${scope.value}` }[scope.type] || 'A target inside the selected scope')
    : 'Select a scope first';
  const savedLabel = (sameConnection && conn.model.trim() === String(savedAi.model || '').trim() && !conn.apiKey.trim())
    ? 'Saved connection in use.'
    : (!sameConnection && conn.hasApiKey && !conn.apiKey.trim())
      ? 'Different provider or endpoint: the saved API key belongs to the previous connection and will not be sent here. Saving or launching clears it unless you enter a new key.'
      : 'Unsaved changes — saving or launching will apply them.';
  const defaultStatusText = ai.status === 'idle'
    ? 'Give the operator an objective and a scope. It plans one step at a time, runs a single tool per step, reads the output, and reports what it found.'
    : '';
  const timeText = ai.entries.length ? `${ai.entries.length} event${ai.entries.length === 1 ? '' : 's'}${ai.step ? ` · ${ai.step} step${ai.step === 1 ? '' : 's'} used` : ''}` : 'No events yet';

  return `
    <div class="view-header">
      <div>
        <span class="eyebrow">Autonomous operator</span>
        <h1>Deck AI</h1>
        <p class="view-subtitle">Describe the outcome. An LLM plans each step, while Rust enforces the tool catalog, the authorized scope, the step budget, and your Stop button — the model never gets a shell.</p>
      </div>
      <div class="header-actions">
        ${ai.running
          ? `<button type="button" class="btn danger" data-action="ai-stop">${icon('stop')} Stop operator</button>`
          : `<span class="ai-header-pill ${statusInfo.tone}"><span class="ai-status-dot"></span>${esc(statusInfo.label)}</span>`}
      </div>
    </div>

    <div class="ai-layout">
      <form class="card card-pad ai-launch" data-form="ai" id="ai-launch-form">
        <div class="section-head">
          <h2>New operator run</h2>
          <span class="muted">One objective · one scope · bounded steps</span>
        </div>

        <div class="field">
          <label for="ai-objective">Objective</label>
          <textarea class="textarea" id="ai-objective" rows="3" placeholder="e.g. Map the services exposed on 127.0.0.1, identify anything outdated or risky, and tell me how to fix it." spellcheck="false" ${ai.running ? 'disabled' : ''}>${esc(ai.objective)}</textarea>
          <div class="field-hint">Describe the result you want. The operator chooses which cataloged tools to run, reads their output, and explains what it means.</div>
        </div>

        <div class="ai-examples">
          <span class="ai-examples-label">Try:</span>
          ${AI_OBJECTIVES.map((item) => `<button type="button" class="ai-example" data-action="ai-use-objective" data-text="${attr(item.text)}" ${ai.running ? 'disabled' : ''}>${esc(item.label)}</button>`).join('')}
        </div>

        <div class="form-row" style="margin-top:14px">
          <div class="field">
            <label for="ai-target">Primary target <span class="field-optional">optional</span></label>
            <input class="input mono" id="ai-target" value="${attr(ai.target)}" placeholder="${attr(targetPlaceholder)}" spellcheck="false" autocomplete="off" ${ai.running ? 'disabled' : ''}>
            <div class="field-hint">Must fall inside the selected scope. Every run is re-checked against the scope in Rust before it starts.</div>
          </div>
          <div class="field">
            <label for="ai-scope-select">Authorized scope</label>
            <select class="select" id="ai-scope-select" ${ai.running ? 'disabled' : ''}>${renderAiScopeOptions(ai.scopeId)}</select>
            <div class="field-hint">${scope ? `${esc(scope.type)}: ${esc(scope.value)}` : 'No scope selected.'}</div>
          </div>
        </div>

        <div class="ai-budget-row">
          <div class="field ai-steps-field">
            <label for="ai-max-steps">Step budget</label>
            <input class="input" id="ai-max-steps" type="number" min="1" max="20" value="${attr(ai.maxSteps)}" ${ai.running ? 'disabled' : ''}>
            <div class="field-hint">1–20 actions.</div>
          </div>
          <label class="ai-toggle" for="ai-auto-install">
            <input type="checkbox" id="ai-auto-install" ${ai.autoInstall ? 'checked' : ''} ${ai.running ? 'disabled' : ''}>
            <span>
              <strong>Auto-install missing tools</strong>
              <small>Let the operator install a cataloged tool through its normal package-manager plan when it decides it needs one. Leave off to only use tools that are already installed.</small>
            </span>
          </label>
        </div>

        <div class="checkbox-row">
          <input type="checkbox" id="ai-ack" ${ai.acknowledge ? 'checked' : ''} ${ai.running ? 'disabled' : ''}>
          <label for="ai-ack"><strong>I own this target or have explicit written permission to test it.</strong> I understand Deck AI will run — and, if enabled above, install — tools inside the selected scope without asking again, until it finishes, reaches the step budget, or I press Stop. Every tool run is logged in History.</label>
        </div>

        <div class="ai-launch-actions">
          <button type="submit" class="btn primary" id="ai-launch-button" ${blockReason ? 'disabled' : ''}>${icon('play')} ${ai.running ? 'Operator running…' : 'Launch operator'}</button>
          ${(!ai.running && (ai.entries.length || ai.finish)) ? `<button type="button" class="btn ghost" data-action="ai-clear-log">${icon('refresh')} Clear log</button>` : ''}
        </div>
        <div id="ai-launch-hint" class="field-hint ${blockReason && blockReason !== 'running' ? 'warn' : ''}" style="margin-top:9px">${esc(aiLaunchHint(blockReason))}</div>
      </form>

      <div class="ai-side">
        <div class="card card-pad ai-connection" id="ai-connection">
          <div class="section-head">
            <h2>Model connection</h2>
            ${keyPill}
          </div>
          <p class="ai-connection-note">Any OpenAI-compatible chat-completions endpoint works: ${AI_PROVIDERS.filter((item) => item.group !== 'Custom').length} presets across hosted providers and local servers, or your own URL below. The API key is stored only in your local HackDeck data file, never sent back to this window, and left out of exports.</p>
          <form data-form="ai-connection" class="form-stack">
            <div class="field">
              <label for="ai-provider-select">Provider</label>
              <select class="select" id="ai-provider-select">
                ${renderAiProviderOptions(conn.provider)}
              </select>
              <div class="field-hint ai-provider-note" id="ai-provider-note">${formatAiProviderNote(provider.note)}</div>
            </div>
            <div class="field">
              <label for="ai-base-url">Base URL</label>
              <input class="input mono" id="ai-base-url" value="${attr(conn.baseUrl)}" placeholder="https://api.openai.com/v1" spellcheck="false" autocomplete="off">
            </div>
            <div class="field">
              <label for="ai-model">Model</label>
              <input class="input mono" id="ai-model" value="${attr(conn.model)}" placeholder="gpt-4o-mini" spellcheck="false" autocomplete="off">
              <div class="field-hint">Use the exact id from the provider’s model list. Retired ids usually return HTTP 404 or 410.</div>
            </div>
            <div class="field">
              <label for="ai-api-key">API key</label>
              <input class="input mono" id="ai-api-key" type="password" value="${attr(conn.apiKey)}" placeholder="${hasSavedKey ? 'Saved — leave blank to keep it' : (needsKey ? 'Paste the provider’s API key' : 'Not required — leave blank')}" spellcheck="false" autocomplete="off">
              <div class="field-hint">${savedLabel}</div>
            </div>
            <div class="ai-conn-actions">
              <button type="submit" class="btn primary small" id="ai-save-button" ${ai.connBusy ? 'disabled' : ''}>${icon('check')} Save connection</button>
              <button type="button" class="btn small" data-action="ai-test-connection" id="ai-test-button">${icon('bolt')} Test connection</button>
              ${hasSavedKey ? '<button type="button" class="btn small ghost" data-action="ai-clear-key">Clear key</button>' : ''}
            </div>
          </form>
          <div class="hint-box ai-free-note">${icon('info')}<span><strong>Free? Uncensored?</strong> The genuinely free, no-filter route is a local server — Ollama, LM Studio, llama.cpp, and the other local presets — running an open-weight model you choose: no key, no bill, no remote content filter, just your hardware. Keyless hosted lanes (Kilo Code, OVHcloud) cost nothing but are rate-limited; free tiers and OpenRouter <code>:free</code> models have daily caps and each provider’s own content policy. Venice AI and OpenRouter also route uncensored open-weight models. No hosted API guarantees “anything goes”, and none of this overrides the law or a provider’s terms.</span></div>
        </div>

        <div class="card card-pad ai-how">
          <h2>How the operator stays bounded</h2>
          <ol class="ai-how-list">
            <li><strong>The model only proposes.</strong> It never receives a shell. Each reply is one JSON action: run a cataloged tool, install a cataloged tool, or finish with a report.</li>
            <li><strong>Rust decides.</strong> The tool id, the target, the scope match, and the step budget are checked natively before anything is spawned — a blocked action is shown in the log and fed back to the model.</li>
            <li><strong>One action per step.</strong> The output tail of each tool is fed back so the next step is grounded in real results, not guesses.</li>
            <li><strong>Stop is immediate.</strong> Stop terminates the running process tree and ends the session. Tool runs time out after 5 minutes; installs after 10, and installs run one at a time.</li>
          </ol>
          <div class="hint-box">${icon('shield')}<span>Autonomy is bounded by the selected scope, the step budget, and this session only. It never edits scopes, never runs outside the catalog, and never hides a step from the log.</span></div>
        </div>
      </div>
    </div>

    <div class="card card-pad ai-log-card">
      <div class="section-head">
        <h2>Operator log</h2>
        <span class="muted">${esc(timeText)}</span>
      </div>
      <div class="ai-statusbar ${ai.running ? 'live' : statusInfo.tone}">
        <span class="ai-status-dot"></span>
        <div class="ai-status-main">
          <strong>${esc(ai.running ? 'Operator working' : statusInfo.label)}${ai.running && ai.step ? ` · step ${esc(ai.step)}` : ''}</strong>
          <span>${esc(ai.statusText || defaultStatusText)}</span>
        </div>
        ${ai.running ? `<button type="button" class="btn danger small" data-action="ai-stop">${icon('stop')} Stop</button>` : ''}
      </div>
      <div class="ai-log" id="ai-log">${renderAiLogHtml()}</div>
    </div>
  `;
}

async function saveAiConnection(options = {}) {
  const ai = state.ai;
  const conn = ai.conn;
  if (ai.connBusy) return false;
  const baseUrl = conn.baseUrl.trim();
  const model = conn.model.trim();
  if (!/^https?:\/\//i.test(baseUrl)) {
    showToast('The base URL must start with http:// or https://.', 'error');
    return false;
  }
  if (!model) {
    showToast('Enter a model name for the connection.', 'error');
    return false;
  }

  const payload = {
    provider: conn.provider,
    baseUrl,
    model,
    autoInstall: Boolean(ai.autoInstall),
    maxSteps: clampSteps(ai.maxSteps)
  };
  if (conn.apiKey.trim()) payload.apiKey = conn.apiKey.trim();
  else if (conn.hasApiKey && !aiConnectionMatchesSaved()) payload.clearApiKey = true;
  if (conn.clearKey) payload.clearApiKey = true;

  ai.connBusy = true;
  try {
    const saved = await api.settings.set({ ai: payload });
    applySavedAi(saved);
    ai.connBusy = false;
    if (!options.silent) {
      renderView({ preserveScroll: true, preserveFocus: true });
      showToast('AI connection saved.', 'success');
    }
    return true;
  } catch (error) {
    ai.connBusy = false;
    showToast(`Could not save the AI connection: ${error.message || error}`, 'error');
    return false;
  }
}

async function clearAiKey() {
  try {
    const saved = await api.settings.set({ ai: { clearApiKey: true } });
    const previousHasKey = state.ai.conn.hasApiKey;
    applySavedAi(saved);
    if (previousHasKey) state.ai.conn.hasApiKey = false;
    renderView({ preserveScroll: true, preserveFocus: true });
    showToast('Saved API key cleared.', 'success');
  } catch (error) {
    showToast(`Could not clear the API key: ${error.message || error}`, 'error');
  }
}

async function testAiConnection() {
  const conn = state.ai.conn;
  const button = $('#ai-test-button');
  if (button) {
    button.disabled = true;
    button.textContent = 'Testing…';
  }
  try {
    const overrides = { provider: conn.provider, baseUrl: conn.baseUrl.trim(), model: conn.model.trim() };
    if (conn.apiKey.trim()) overrides.apiKey = conn.apiKey.trim();
    // Only fall back to the saved key when testing the connection it was saved
    // for; otherwise send an explicit empty key so Rust cannot reuse it.
    else if (!aiConnectionMatchesSaved()) overrides.apiKey = '';
    const result = await api.agent.test(overrides);
    if (result?.ok) {
      const reply = String(result.reply || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      showToast(reply ? `Connection works. Model replied: “${reply}”` : 'Connection works. The model replied.', 'success');
    } else {
      showToast(result?.error || 'The connection test failed.', 'error');
    }
  } catch (error) {
    showToast(`Connection test failed: ${error.message || error}`, 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = `${icon('bolt')} Test connection`;
    }
  }
}

async function launchAgent() {
  const ai = state.ai;
  if (ai.running) return;
  const reason = aiLaunchBlockReason();
  if (reason) {
    showToast(aiLaunchHint(reason), 'warning');
    return;
  }
  if (state.console.status === 'starting' || state.console.status === 'running') {
    showToast('A process is already running in the console. Stop it or wait before launching the operator.', 'warning');
    return;
  }
  const objective = ai.objective.trim();
  const target = ai.target.trim();
  const scopeId = ai.scopeId;

  // Persist any unsaved connection or budget edits first: the backend reads
  // provider settings from the saved store when the session starts.
  const ok = await saveAiConnection({ silent: true });
  if (!ok) return;

  if (target) {
    try {
      const check = await api.scopes.check(scopeId, target);
      if (!check?.ok) {
        showToast(check?.reason || 'The target does not match the selected scope.', 'error');
        return;
      }
    } catch (error) {
      showToast(`Could not verify the target against the scope: ${error.message || error}`, 'error');
      return;
    }
  }

  ai.running = true;
  ai.sessionId = null;
  ai.status = 'running';
  ai.statusText = 'Launching the operator…';
  ai.step = 0;
  ai.entries = [];
  ai.finish = null;
  ai.error = null;
  renderView({ preserveScroll: true });

  let result;
  try {
    result = await api.agent.start({
      objective,
      target,
      scopeId,
      autoInstall: Boolean(ai.autoInstall),
      maxSteps: clampSteps(ai.maxSteps),
      acknowledge: true
    });
  } catch (error) {
    result = { ok: false, error: error.message || String(error) };
  }

  if (!result?.ok) {
    ai.running = false;
    ai.status = 'error';
    ai.statusText = '';
    ai.error = result?.error || 'The operator could not start.';
    showToast(ai.error, 'error');
    renderView({ preserveScroll: true });
    return;
  }

  ai.sessionId = result.sessionId;
  ai.acknowledge = false; // Authorization is per-run; confirm again for the next launch.
  setGlobalStatus('Deck AI is planning…', 'working');
  renderView({ preserveScroll: true });
}

async function stopAgent() {
  const ai = state.ai;
  if (!ai.running) {
    showToast('No operator session is running.', 'info');
    return;
  }
  ai.statusText = 'Stopping — terminating the active process…';
  renderView({ preserveScroll: true });
  try {
    const result = await api.agent.stop(ai.sessionId || null);
    if (!result?.ok) {
      showToast(result?.error || 'Could not stop the operator.', 'error');
      setGlobalStatus('Deck AI is running', 'working');
    }
  } catch (error) {
    showToast(`Could not stop the operator: ${error.message || error}`, 'error');
  }
}

function handleAgentEvent(event) {
  if (!event || typeof event !== 'object' || !event.type) return;
  const ai = state.ai;
  if (event.sessionId && ai.sessionId && event.sessionId !== ai.sessionId) return;

  switch (event.type) {
    case 'status':
      ai.statusText = event.text || '';
      if (event.step) ai.step = event.step;
      break;
    case 'thought':
      ai.entries.push({ type: 'thought', step: event.step, text: event.text || '' });
      break;
    case 'action':
      ai.entries.push({
        type: 'action',
        step: event.step,
        action: event.action || 'run',
        toolId: event.toolId || '',
        toolName: event.toolName || event.toolId || '',
        target: event.target || '',
        command: event.command || '',
        args: event.args || '',
        reason: event.reason || '',
        scopeLabel: event.scopeLabel || ''
      });
      break;
    case 'blocked':
      ai.entries.push({
        type: 'blocked',
        step: event.step,
        action: event.action || 'run',
        toolId: event.toolId || '',
        reason: event.reason || 'The action was blocked by a guardrail.'
      });
      break;
    case 'result':
      ai.entries.push({
        type: 'result',
        step: event.step,
        action: event.action || 'run',
        toolId: event.toolId || '',
        toolName: event.toolName || event.toolId || '',
        status: event.status || 'unknown',
        exitCode: event.exitCode ?? null,
        durationMs: event.durationMs ?? null,
        summary: event.summary || '',
        output: event.output || ''
      });
      break;
    case 'notice':
      ai.entries.push({ type: 'notice', tone: event.tone || 'info', text: event.text || '' });
      break;
    case 'error':
      ai.error = event.error || 'The operator hit an error.';
      ai.entries.push({ type: 'error', step: event.step, text: ai.error });
      break;
    case 'finish':
      ai.finish = {
        summary: event.summary || '',
        findings: Array.isArray(event.findings) ? event.findings : [],
        recommendations: Array.isArray(event.recommendations) ? event.recommendations : []
      };
      ai.statusText = 'Final report ready — review the findings below.';
      break;
    case 'done': {
      ai.running = false;
      ai.sessionId = null;
      ai.status = event.status || 'completed';
      if (event.steps) ai.step = Math.max(ai.step, event.steps);
      if (ai.status === 'completed') {
        ai.statusText = ai.finish ? 'Final report ready — review the findings below.' : 'The operator finished its run.';
      } else if (ai.status === 'stopped') {
        ai.statusText = 'Operator stopped. The active process tree was terminated and no further actions will run.';
      } else {
        ai.statusText = ai.error || 'The operator stopped because of an error.';
      }
      if (ai.status === 'completed') {
        setGlobalStatus('Deck AI finished', 'success', 5000);
        showToast('Deck AI finished its run. Review the operator report.', 'success');
      } else if (ai.status === 'stopped') {
        setGlobalStatus('Deck AI stopped', 'warning', 5000);
        showToast('Deck AI operator stopped.', 'warning');
      } else {
        setGlobalStatus('Deck AI error', 'error', 5000);
        showToast(ai.error || 'Deck AI stopped because of an error.', 'error');
      }
      refreshHistory();
      break;
    }
    default:
      break;
  }

  if (ai.running && event.type !== 'done') {
    setGlobalStatus(event.step ? `Deck AI · step ${event.step}` : 'Deck AI is planning…', 'working');
  }
  if (state.view === 'ai') renderView({ preserveScroll: true });
}

init();

