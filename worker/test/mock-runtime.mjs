import { convertV4MiniflareOptions, Miniflare, Response as RuntimeResponse } from "miniflare";

export function startMockRuntime(google, options = {}) {
  return new Miniflare(convertV4MiniflareOptions({
    ...options,
    host: "127.0.0.1",
    modules: true,
    scriptPath: "tmp/worker-bundle/index.js",
    compatibilityDate: "2026-11-29",
    cf: false,
    bindings: google.env,
    outboundService: async (request) => {
      const response = await google.upstream(request);
      return new RuntimeResponse(await response.text(), { status: response.status, headers: response.headers });
    },
  }));
}
