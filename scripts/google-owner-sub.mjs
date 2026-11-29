import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { bearerToken, createGoogleIdTokenVerifier } from "../worker/src/google-auth.ts";

const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
if (!clientId || !/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
  console.error("Set GOOGLE_OAUTH_CLIENT_ID to the development Web client ID.");
  process.exit(1);
}

const port = 8787;
const host = `localhost:${port}`;
const origin = `http://${host}`;
const nonce = randomUUID();
const verify = createGoogleIdTokenVerifier(fetch);
let completed = false;

const html = `<!doctype html><html lang="ja"><meta charset="utf-8">
<title>Google 本人確認</title><h1>Google 本人確認</h1><div id="sign-in"></div><p id="result" role="status"></p>
<script src="https://accounts.google.com/gsi/client" defer></script><script src="/bootstrap.js" defer></script></html>`;
const script = `google.accounts.id.initialize({
  client_id: ${JSON.stringify(clientId)}, nonce: ${JSON.stringify(nonce)},
  callback: async ({ credential }) => {
    const result = document.querySelector('#result');
    try {
      const response = await fetch('/subject', { method: 'POST', headers: { Authorization: 'Bearer ' + credential } });
      if (!response.ok) throw new Error();
      result.textContent = 'ALLOWED_GOOGLE_SUB: ' + await response.text();
      document.querySelector('#sign-in').replaceChildren();
    } catch { result.textContent = '本人確認に失敗しました。Web Client とローカル origin の設定を確認してください。'; }
  },
});
google.accounts.id.renderButton(document.querySelector('#sign-in'), { type: 'standard' });`;

const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer-when-downgrade");
  if (request.headers.host !== host) return response.writeHead(403).end();
  if (request.method === "GET" && request.url === "/") {
    return response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
  }
  if (request.method === "GET" && request.url === "/bootstrap.js") {
    return response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(script);
  }
  if (request.method !== "POST" || request.url !== "/subject") return response.writeHead(404).end();
  if (request.headers.origin !== origin || completed) return response.writeHead(403).end();
  const token = bearerToken(request.headers.authorization);
  if (!token) return response.writeHead(401).end();
  try {
    const payload = await verify(token, clientId);
    if (payload.nonce !== nonce || completed) return response.writeHead(403).end();
    completed = true;
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end(payload.sub);
  } catch {
    response.writeHead(401).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Open ${origin}/ in your browser. Stop the server after copying the verified subject.`));
