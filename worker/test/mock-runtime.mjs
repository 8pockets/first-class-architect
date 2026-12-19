import { convertV4MiniflareOptions, Miniflare, Response as RuntimeResponse } from "miniflare";

export function startMockRuntime(google, options = {}) {
  const { JOURNAL_LOCK, ...bindings } = google.env;
  return new Miniflare(convertV4MiniflareOptions({
    ...options,
    host: "127.0.0.1",
    modules: true,
    scriptPath: "tmp/worker-bundle/entry.js",
    compatibilityDate: "2026-11-29",
    cf: false,
    bindings,
    durableObjects: { JOURNAL_LOCK: { className: "JournalLock", useSQLite: true } },
    outboundService: async (request) => {
      const response = await google.upstream(request);
      return new RuntimeResponse(await response.text(), { status: response.status, headers: response.headers });
    },
  }));
}

export function startMockSite(google, options) {
  return startMockRuntime(google, {
    ...options,
    assets: {
      directory: "_site-worker", binding: "ASSETS", run_worker_first: ["/api", "/api/*", "/learning", "/learning/"],
      routerConfig: { has_user_worker: true },
      assetConfig: { html_handling: "auto-trailing-slash", not_found_handling: "404-page" },
    },
  });
}

export function mockLoginScript(credential) {
  return `{
    let callback;
    window.google = { accounts: { id: {
      initialize(options) { callback = options.callback; },
      renderButton(node) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'モックでログイン';
        button.onclick = () => callback({ credential: ${JSON.stringify(credential)} });
        node.append(button);
      }
    } } };
  }`;
}
