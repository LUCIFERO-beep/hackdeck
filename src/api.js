/**
 * Tauri bridge. This replaces the Electron preload and exposes the same
 * `window.hackdeck` surface the renderer was written against.
 */
(() => {
  const tauri = window.__TAURI__;
  if (!tauri) return;

  const invoke = tauri.core.invoke;
  const listen = tauri.event.listen;

  function subscribe(event, callback) {
    let unlisten = null;
    let stopped = false;
    listen(event, (message) => callback(message.payload)).then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    }).catch(() => {});
    return () => {
      stopped = true;
      if (unlisten) unlisten();
    };
  }

  const api = {
    getInfo: () => invoke('app_info'),
    getCatalog: () => invoke('catalog_get'),
    detectTools: (force = false) => invoke('tools_detect', { force: Boolean(force) }),
    installTool: (toolId) => invoke('tools_install', { toolId }),
    runTool: (payload) => invoke('tools_run', { payload }),
    cancelRun: (runId) => invoke('tools_cancel', { runId }),
    cancelInstall: (installId) => invoke('tools_cancel_install', { installId }),

    onRunStart: (callback) => subscribe('tool:run-start', callback),
    onRunOutput: (callback) => subscribe('tool:run-output', callback),
    onRunExit: (callback) => subscribe('tool:run-exit', callback),
    onInstallStart: (callback) => subscribe('tool:install-start', callback),
    onInstallOutput: (callback) => subscribe('tool:install-output', callback),
    onInstallExit: (callback) => subscribe('tool:install-exit', callback),
    onWindowMaximized: (callback) => subscribe('window:maximized', callback),
    onAgentEvent: (callback) => subscribe('agent:event', callback),

    agent: {
      start: (request) => invoke('agent_start', { request }),
      stop: (sessionId) => invoke('agent_stop', { sessionId: sessionId || null }),
      status: () => invoke('agent_status'),
      test: (overrides) => invoke('agent_test', { overrides: overrides || null })
    },

    scopes: {
      list: () => invoke('scope_list'),
      add: (input) => invoke('scope_add', { input }),
      remove: (id) => invoke('scope_remove', { id }),
      check: (scopeId, target) => invoke('scope_check', { scopeId, target })
    },

    history: {
      list: () => invoke('history_list'),
      clear: () => invoke('history_clear'),
      exportJson: () => invoke('history_export')
    },

    settings: {
      get: () => invoke('settings_get'),
      set: (patch) => invoke('settings_set', { patch })
    },

    openExternal: (url) => invoke('open_external', { url }),
    openDataFolder: () => invoke('open_data_folder'),
    resetData: () => invoke('reset_data'),

    window: {
      minimize: () => invoke('window_minimize'),
      toggleMaximize: async () => (await invoke('window_toggle_maximize')).maximized,
      isMaximized: () => invoke('window_is_maximized'),
      close: () => invoke('window_close')
    }
  };

  window.hackdeck = api;
})();
