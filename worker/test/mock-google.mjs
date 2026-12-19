import assert from "node:assert/strict";
import { exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from "jose";
import { catalogRows, learningRows } from "./fixture.mjs";
import { STEEL_HEADERS, japaneseSheetTitle } from "../src/sheet-schema.ts";
import { createJournalQueue } from "../src/steel.ts";

const clientId = "fixture.apps.googleusercontent.com";
const member = "123456789012345678901";
const issuer = "https://accounts.google.com";
const email = "fixture@placeholder.invalid";
const keyId = "fixture-google-key";
const tokenUrl = "https://oauth2.googleapis.com/token";
const keys = Promise.all([
  generateKeyPair("RS256", { extractable: true }),
  generateKeyPair("RS256", { extractable: true }),
]);

export async function googleMock({ rows = catalogRows(), sheetStatuses = [], failedJwks = false,
  learning = learningRows(), steel = [[...STEEL_HEADERS.SteelJournal]], appendOutcomes = [], beforeAppend,
  imageRows = {}, sharedSpreadsheet = false, japaneseTabs = [], journalStatuses = [], reportStatuses = [] } = {}) {
  if (sharedSpreadsheet) learning = { ...learning, Meta: rows.Meta };
  const [googleKey, serviceKey] = await keys;
  const jwk = { ...await exportJWK(googleKey.publicKey), alg: "RS256", kid: keyId, use: "sig" };
  const counters = { jwks: 0, token: 0, sheets: 0 };
  const writes = [];
  const reports = new Map();
  const reportBatches = [];
  const scopes = new Map();
  const readScope = "https://www.googleapis.com/auth/spreadsheets.readonly";
  const writeScope = "https://www.googleapis.com/auth/spreadsheets";
  const locks = new Map();
  const env = {
    JOURNAL_LOCK: { getByName(owner) {
      if (!locks.has(owner)) locks.set(owner, { run: createJournalQueue() });
      return locks.get(owner);
    } },
    GOOGLE_OAUTH_CLIENT_ID: clientId,
    ALLOWED_GOOGLE_SUB: member,
    SESSION_SIGNING_KEY: "a1".repeat(32),
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account", client_email: email, private_key: await exportPKCS8(serviceKey.privateKey),
    }),
    CATALOG_SPREADSHEET_ID: sharedSpreadsheet ? "fixture-learning" : "fixture-catalog",
    LEARNING_SPREADSHEET_ID: "fixture-learning",
  };
  const tabNames = new Set([...Object.keys(rows), ...Object.keys(learning), "SteelJournal"]);
  const title = (tab) => japaneseTabs.includes(tab) ? japaneseSheetTitle(tab) : tab;
  const logicalTab = new Map([...tabNames].map((tab) => [title(tab), tab]));
  const unavailableRange = () => new Response("Unknown sheet title", { status: 400 });

  async function sign({ invalidSignature = false, claims = {}, expiration = "5m", issuedAt } = {}) {
    const jwt = new SignJWT({ iss: issuer, aud: clientId, sub: member, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: keyId })
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiration);
    return jwt.sign(invalidSignature ? serviceKey.privateKey : googleKey.privateKey);
  }

  async function upstream(request) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.href === "https://www.googleapis.com/oauth2/v3/certs") {
      counters.jwks++;
      if (failedJwks) return new Response("private upstream error", { status: 503 });
      return Response.json({ keys: [jwk] });
    }
    if (request.method === "POST" && url.href === tokenUrl) {
      counters.token++;
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      const { payload } = await jwtVerify(form.get("assertion"), serviceKey.publicKey, {
        audience: tokenUrl, issuer: email, algorithms: ["RS256"], requiredClaims: ["iat", "exp"],
      });
      assert.ok([readScope, writeScope].includes(payload.scope));
      const access_token = `fixture-access-token-${scopes.size + 1}`;
      scopes.set(`Bearer ${access_token}`, payload.scope);
      return Response.json({ access_token, expires_in: 3600 });
    }
    const catalogUrl = `/v4/spreadsheets/${env.CATALOG_SPREADSHEET_ID}`;
    const learningUrl = `/v4/spreadsheets/${env.LEARNING_SPREADSHEET_ID}`;
    if (request.method === "GET" && url.origin === "https://sheets.googleapis.com"
        && [catalogUrl, learningUrl].includes(url.pathname)) {
      assert.equal(scopes.get(request.headers.get("Authorization")), readScope);
      const fields = url.searchParams.get("fields");
      if (fields === "sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))" ||
          fields === "sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),developerMetadata(metadataKey,metadataId,metadataValue))") {
        const sheets = [...reports.values()].map(({ properties, developerMetadata }) =>
          ({ properties, ...(fields.includes("developerMetadata") ? { developerMetadata } : {}) }));
        if (url.pathname === learningUrl) sheets.push({ properties: {
          sheetId: 1, title: title("SteelJournal"), gridProperties: { rowCount: steel.length, columnCount: 26 },
        } });
        return Response.json({ sheets });
      }
      assert.equal(url.searchParams.get("fields"), "sheets(properties(title))");
      const names = new Set([
        ...(url.pathname === catalogUrl ? Object.keys(rows) : []),
        ...(url.pathname === learningUrl ? [...Object.keys(learning), "SteelJournal"] : []),
      ]);
      return Response.json({ sheets: [...names].map((tab) => ({ properties: { title: title(tab) } })) });
    }
    if (request.method === "POST" && url.origin === "https://sheets.googleapis.com"
        && url.pathname === learningUrl + ":batchUpdate") {
      assert.equal(scopes.get(request.headers.get("Authorization")), writeScope);
      const batch = await request.json();
      const status = reportStatuses.shift() ?? 200;
      if (status !== 200) return new Response("report write failed", { status });
      const next = structuredClone(reports);
      for (const entry of batch.requests) {
        if (entry.addSheet) {
          const { properties } = entry.addSheet;
          if (next.has(properties.sheetId) || [...next.values()].some(tab => tab.properties.title === properties.title)) {
            return unavailableRange();
          }
          next.set(properties.sheetId, { properties, rows: [] });
        } else if (entry.createDeveloperMetadata) {
          const { developerMetadata: tag } = entry.createDeveloperMetadata;
          const tab = next.get(tag.location.sheetId);
          if (tab.developerMetadata?.length) return unavailableRange();
          assert.equal(tag.metadataId, tag.location.sheetId);
          assert.match(tag.metadataValue, /^[a-f0-9]{64}$/);
          tab.developerMetadata = [tag];
        } else if (entry.updateDeveloperMetadata) {
          const { dataFilters, developerMetadata, fields } = entry.updateDeveloperMetadata;
          const { metadataId, metadataKey } = dataFilters[0].developerMetadataLookup;
          assert.equal(fields, "metadataValue");
          const [tag] = next.get(metadataId).developerMetadata;
          assert.equal(metadataKey, tag.metadataKey);
          tag.metadataValue = developerMetadata.metadataValue;
        } else if (entry.appendDimension) {
          const { sheetId, dimension, length } = entry.appendDimension;
          next.get(sheetId).properties.gridProperties[dimension === "ROWS" ? "rowCount" : "columnCount"] += length;
        } else if (entry.updateCells) {
          const { range, fields, rows } = entry.updateCells;
          if (range.sheetId === 152400004) {
            assert.equal(fields, "userEnteredValue,userEnteredFormat.textFormat.link");
            for (const { values } of rows.slice(1)) {
              assert.equal(values[6].userEnteredFormat.textFormat.link.uri, values[6].userEnteredValue.stringValue);
              assert.ok(values.slice(0, 6).every(cell => !cell.userEnteredFormat?.textFormat?.link));
            }
          } else assert.equal(fields, "userEnteredValue");
          assert.ok(next.has(range.sheetId));
          next.get(range.sheetId).rows = rows.map(row => row.values.map(({ userEnteredValue: cell }) => {
            assert.ok(!("formulaValue" in cell));
            return cell.numberValue ?? cell.stringValue;
          }));
        } else if (entry.updateDimensionProperties) {
          const { range, properties, fields } = entry.updateDimensionProperties;
          assert.equal(range.dimension, "COLUMNS");
          assert.equal(fields, "pixelSize");
          const tab = next.get(range.sheetId);
          (tab.widths ??= [])[range.startIndex] = properties.pixelSize;
        } else assert.ok(entry.repeatCell || entry.autoResizeDimensions);
      }
      for (const [id, tab] of next) reports.set(id, tab);
      reportBatches.push(batch.requests.filter(r => r.updateCells).map(r => r.updateCells.range.sheetId));
      return Response.json({ replies: batch.requests.map(() => ({})) });
    }
    const ranges = url.searchParams.getAll("ranges");
    if (request.method === "GET" && url.origin === "https://sheets.googleapis.com"
        && url.pathname === `${learningUrl}/values:batchGet` && url.searchParams.get("valueRenderOption") === "FORMULA") {
      assert.equal(scopes.get(request.headers.get("Authorization")), readScope);
      const tab = ranges[0].split("!")[0].slice(1, -1);
      assert.ok(tab.endsWith("の問題一覧"));
      assert.deepEqual(ranges, [`'${tab}'!M1:M`, `'${tab}'!R1:W`]);
      const data = imageRows[tab] || [];
      const headers = ["画像URL①", "出典記事URL①", "画像の着目点①", "画像URL②", "出典記事URL②", "画像の着目点②"];
      return Response.json({ valueRanges: [
        { values: [["問題ID"], ...data.map(r => [r[0]])] },
        { values: [headers, ...data.map(r => r.slice(1))] },
      ] });
    }
    const tabs = ranges.map(value => logicalTab.get(value.split("!")[0].slice(1, -1)));
    if (tabs.includes(undefined)) return unavailableRange();
    if (request.method === "GET" && url.origin === "https://sheets.googleapis.com"
        && url.pathname === `${catalogUrl}/values:batchGet` && tabs.includes("Topics")) {
      const status = sheetStatuses[counters.sheets++] ?? 200;
      assert.equal(scopes.get(request.headers.get("Authorization")), readScope);
      assert.equal(url.searchParams.get("valueRenderOption"), "UNFORMATTED_VALUE");
      assert.deepEqual(tabs, Object.keys(rows));
      if (status !== 200) return new Response("private upstream error", { status });
      return Response.json({ valueRanges: tabs.map((tab) => ({ values: rows[tab] })) });
    }
    if (request.method === "GET" && url.origin === "https://sheets.googleapis.com"
        && url.pathname === `${learningUrl}/values:batchGet`) {
      assert.equal(scopes.get(request.headers.get("Authorization")), readScope);
      assert.equal(url.searchParams.get("valueRenderOption"), "UNFORMATTED_VALUE");
      if (tabs.length === 1 && tabs[0] === "SteelJournal") {
        const range = ranges[0];
        const status = journalStatuses.shift() ?? 200;
        if (status !== 200) return new Response("journal unavailable", { status, headers: { "Retry-After": "3" } });
        const cells = range.split("!")[1];
        const [first, last] = cells ? cells.split(":").map(Number) : [1, steel.length];
        assert.ok(first >= 1 && first <= last && last <= steel.length);
        const values = steel.slice(first - 1, last);
        while (values.length && !values.at(-1).length) values.pop();
        return Response.json({ valueRanges: [{ range, values: values.length ? values : undefined }] });
      }
      assert.deepEqual(tabs, Object.keys(learning));
      return Response.json({ valueRanges: tabs.map((tab) => ({ values: learning[tab] })) });
    }
    const writePrefix = `${learningUrl}/values/`;
    if (url.origin === "https://sheets.googleapis.com" && url.pathname.startsWith(writePrefix)) {
      assert.equal(scopes.get(request.headers.get("Authorization")), writeScope);
      assert.equal(url.searchParams.get("valueInputOption"), "RAW");
      const [quotedTitle, cells] = decodeURIComponent(url.pathname.slice(writePrefix.length)).split("!");
      const tab = logicalTab.get(quotedTitle.slice(1, -1));
      if (!tab) return unavailableRange();
      const range = `${tab}!${cells}`;
      const { majorDimension, values } = await request.json();
      assert.equal(majorDimension, "ROWS");
      writes.push({ method: request.method, range, values });
      if (request.method === "PUT") {
        assert.equal(range, "Settings!A2:E2");
        learning.Settings[1] = values[0];
        return Response.json({ updatedRows: 1 });
      }
      assert.equal(request.method, "POST");
      assert.ok(["Attempts!A:M:append", "LessonEvents!A:G:append", "SteelJournal!A:O:append"].includes(range));
      assert.equal(url.searchParams.get("insertDataOption"), "INSERT_ROWS");
      const outcome = appendOutcomes.shift();
      if (outcome === "throttled") return new Response("private upstream error", { status: 429, headers: { "Retry-After": "2" } });
      await beforeAppend?.();
      (tab === "SteelJournal" ? steel : learning[tab]).push(...values);
      if (outcome === "timeout") throw new TypeError("mock connection dropped after commit");
      return Response.json({ updates: { updatedRows: values.length } });
    }
    assert.fail(`Unexpected outbound request: ${request.method} ${url.origin}${url.pathname}`);
  }

  return { env, sign, counters, writes, learning, steel, reports, reportBatches, upstream, fetch: (input, init) => upstream(new Request(input, init)) };
}
