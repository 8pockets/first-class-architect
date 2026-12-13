import { createServer } from "node:http";
import { googleMock } from "./mock-google.mjs";
import { startMockRuntime } from "./mock-runtime.mjs";

const google = await googleMock();
const https = process.argv.includes("--https");
const runtime = startMockRuntime(google, {
  port: 8765,
  https,
  assets: {
    directory: "_site-worker", binding: "ASSETS", run_worker_first: ["/api", "/api/*", "/learning", "/learning/"],
    routerConfig: { has_user_worker: true },
    assetConfig: { html_handling: "auto-trailing-slash", not_found_handling: "404-page" },
  },
});
await runtime.ready;
const testGoogle = createServer(async (request, response) => {
  if (request.method !== "GET" || request.url !== "/gsi/client") return response.writeHead(404).end();
  const credential = await google.sign();
  response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
  response.end(`{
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
  }`);
});
testGoogle.listen(8767, "127.0.0.1", () => console.log(
  `Local worker on ${https ? "https" : "http"}://127.0.0.1:8765, signed mock Google callback on :8767`,
));

async function stop() {
  testGoogle.close();
  await runtime.dispose();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
