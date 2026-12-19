import { importPKCS8, SignJWT } from "jose";
import { parseCatalog, publishedCatalog, type Catalog, type CatalogRows } from "./catalog.ts";
import { CATALOG_HEADERS, japaneseSheetTitle } from "./sheet-schema.ts";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets";
const READ_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const WRITE_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TAB_NAMES = Object.keys(CATALOG_HEADERS) as (keyof CatalogRows)[];
const MAX_SHEET_BYTES = 8 * 1024 * 1024;
const JOURNAL_PAGE_ROWS = 2000;
type SheetCell = string | number | boolean;
const REPORT_KEY = "architect-study.report.v1";
export type Report = {
  id: number; title: string; version: string; rows: SheetCell[][];
  detailHeader?: number;
  columnWidths?: number[];
  linkColumn?: number;
};
const quotedTab = (title: string) => `'${title.replaceAll("'", "''")}'`;

export class SheetsError extends Error {
  readonly status: 502 | 503;
  readonly retryAfter?: string;
  readonly upstreamStatus?: number;

  constructor(status: 502 | 503, retryAfter?: string, upstreamStatus?: number) {
    super("Sheets request failed");
    this.status = status;
    this.retryAfter = retryAfter;
    this.upstreamStatus = upstreamStatus;
  }
}

class SheetResponseTooLarge extends SheetsError {}

async function readJson(response: Response, limit: number): Promise<unknown> {
  if (!response.body) throw new SheetsError(502);
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let size = 0;
  const parts: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new SheetResponseTooLarge(502);
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join(""));
  } finally {
    reader.releaseLock();
  }
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new SheetsError(502);
  return value as Record<string, unknown>;
}

export function createSheetsClient(fetcher: typeof fetch) {
  // Cache settled values only. Worker I/O belongs to the request that initiated it.
  const tokens = new Map<string, { accountJson: string; value: string; expireAt: number }>();

  async function request(url: string | URL, init: RequestInit): Promise<Response> {
    try {
      return await fetcher(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(8000) });
    } catch {
      throw new SheetsError(503);
    }
  }

  async function requireOk(response: Response) {
    if (response.ok) return;
    await response.body?.cancel();
    const retryable = response.status === 429 || response.status >= 500;
    const retry = response.headers.get("Retry-After");
    const retryAfter = retry && (/^\d{1,9}$/.test(retry) || (retry.length < 40 && Number.isFinite(Date.parse(retry)))) ? retry : undefined;
    throw new SheetsError(retryable ? 503 : 502, retryable ? retryAfter : undefined, response.status);
  }

  async function accessToken(accountJson: string, scope: string): Promise<string> {
    const cached = tokens.get(scope);
    if (cached?.accountJson === accountJson && Date.now() < cached.expireAt) return cached.value;
    const account = object(JSON.parse(accountJson));
    if (account.type !== "service_account" || typeof account.client_email !== "string"
        || typeof account.private_key !== "string") throw new SheetsError(502);

    const key = await importPKCS8(account.private_key, "RS256");
    const assertion = await new SignJWT({ scope })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(account.client_email)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
    const response = await request(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    });
    await requireOk(response);
    const result = object(await readJson(response, 32 * 1024));
    if (typeof result.access_token !== "string" || !result.access_token
        || typeof result.expires_in !== "number" || !Number.isFinite(result.expires_in) || result.expires_in <= 0) {
      throw new SheetsError(502);
    }
    const value = result.access_token;
    tokens.set(scope, { accountJson, value, expireAt: Date.now() + Math.max(0, result.expires_in - 60) * 1000 });
    return value;
  }

  async function call(accountJson: string, url: URL, init: RequestInit, scope: string, limit: number) {
    const send = (token: string) => {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${token}`);
      return request(url, { ...init, headers });
    };
    try {
      const token = await accessToken(accountJson, scope);
      let response = await send(token);
      if (response.status === 401) {
        await response.body?.cancel();
        if (tokens.get(scope)?.value === token) tokens.delete(scope);
        response = await send(await accessToken(accountJson, scope));
      }
      await requireOk(response);
      return object(await readJson(response, limit));
    } catch (error) {
      if (error instanceof SheetsError) throw error;
      throw new SheetsError(502);
    }
  }

  async function withSheetTitles<T>(accountJson: string, spreadsheet: string, tabs: readonly string[],
    run: (titles: string[]) => Promise<T>): Promise<T> {
    const localized = tabs.map(japaneseSheetTitle);
    try {
      return await run(localized);
    } catch (error) {
      // An invalid A1 range is rejected before a write. Never retry an ambiguous append failure here.
      if (!(error instanceof SheetsError) || error.upstreamStatus !== 400) throw error;
      const url = new URL(spreadsheet);
      url.searchParams.set("fields", "sheets(properties(title))");
      const { sheets } = await call(accountJson, url, {}, READ_SCOPE, 64 * 1024);
      if (!Array.isArray(sheets)) throw new SheetsError(502);
      const available = new Set(sheets.map((sheet) => object(object(sheet).properties).title));
      const resolved = tabs.map((tab, index) => available.has(localized[index]) ? localized[index] : tab);
      if (resolved.every((title, index) => title === localized[index]) || resolved.some((title) => !available.has(title))) throw error;
      return run(resolved);
    }
  }

  async function sheetProperties(accountJson: string, spreadsheet: string, versions?: Map<number, string>) {
    const url = new URL(spreadsheet);
    const metadata = versions ? ",developerMetadata(metadataKey,metadataId,metadataValue)" : "";
    url.searchParams.set("fields", `sheets(properties(sheetId,title,gridProperties(rowCount,columnCount))${metadata})`);
    const { sheets } = await call(accountJson, url, {}, READ_SCOPE, 64 * 1024);
    if (!Array.isArray(sheets)) throw new SheetsError(502);
    return sheets.map(sheet => {
      const { properties, developerMetadata } = object(sheet);
      const tab = object(properties);
      if (versions && Array.isArray(developerMetadata)) {
        const tag = developerMetadata.find(m => m.metadataKey === REPORT_KEY && m.metadataId === tab.sheetId);
        if (typeof tag?.metadataValue === "string") versions.set(tag.metadataId, tag.metadataValue);
      }
      return tab;
    });
  }

  async function readRanges(accountJson: string, spreadsheet: string, ranges: string[], render = "UNFORMATTED_VALUE") {
    const url = new URL(`${spreadsheet}/values:batchGet`);
    for (const range of ranges) url.searchParams.append("ranges", range);
    url.searchParams.set("valueRenderOption", render);
    const { valueRanges } = await call(accountJson, url, {}, READ_SCOPE, MAX_SHEET_BYTES);
    if (!Array.isArray(valueRanges) || valueRanges.length !== ranges.length) throw new SheetsError(502);
    return valueRanges.map(object);
  }

  return {
    async explanationImageRows(accountJson: string, sheetId: string, title: string) {
      const tab = quotedTab(title);
      // Keep notes and progress out of the request. Never evaluate cross-column formulas.
      return readRanges(accountJson, `${SHEETS_URL}/${encodeURIComponent(sheetId)}`,
        [`${tab}!M1:M`, `${tab}!R1:W`], "FORMULA");
    },
    async batchGet(accountJson: string, sheetId: string, tabs: readonly string[]) {
      const spreadsheet = `${SHEETS_URL}/${encodeURIComponent(sheetId)}`;
      return withSheetTitles(accountJson, spreadsheet, tabs, async (titles) => {
        const results = await readRanges(accountJson, spreadsheet, titles.map(quotedTab));
        return Object.fromEntries(tabs.map((tab, index) => [tab, results[index].values]));
      });
    },
    async *journalPages(accountJson: string, sheetId: string, tab: string) {
      const spreadsheet = `${SHEETS_URL}/${encodeURIComponent(sheetId)}`;
      const tabs = await sheetProperties(accountJson, spreadsheet);
      const sheet = tabs.find(t => t.title === japaneseSheetTitle(tab)) ?? tabs.find(t => t.title === tab);
      if (!sheet || typeof sheet.title !== "string") throw new SheetsError(502);
      const { rowCount } = object(sheet.gridProperties);
      if (typeof rowCount !== "number" || !Number.isSafeInteger(rowCount) || rowCount < 1) throw new SheetsError(502);
      const title = quotedTab(sheet.title);
      // Sheets omits trailing empty rows, so a short page need not be the last one.
      let size = JOURNAL_PAGE_ROWS;
      for (let first = 1; first <= rowCount;) {
        const last = Math.min(first + size - 1, rowCount);
        try {
          const [page] = await readRanges(accountJson, spreadsheet, [`${title}!${first}:${last}`]);
          if (typeof page.range !== "string") throw new SheetsError(502);
          const rows = page.values === undefined ? [] : page.values;
          if (!Array.isArray(rows) || rows.length > last - first + 1 || !rows.every(Array.isArray)) throw new SheetsError(502);
          yield rows;
          first = last + 1;
          size = Math.min(size * 2, JOURNAL_PAGE_ROWS);
        } catch (error) {
          // Long notes can exceed the byte limit even within a single page.
          if (!(error instanceof SheetResponseTooLarge) || first === last) throw error;
          size = Math.floor((last - first + 1) / 2);
        }
      }
    },
    // Only update dedicated tabs with matching reserved IDs and titles. A name
    // collision with a user's own tab must never overwrite their data.
    async replaceReports(accountJson: string, sheetId: string,
      build: (current: ReadonlyMap<number, string>) => Promise<Report[]>) {
      const spreadsheet = `${SHEETS_URL}/${encodeURIComponent(sheetId)}`;
      const versions = new Map<number, string>();
      const tabs = await sheetProperties(accountJson, spreadsheet, versions);
      const reports = await build(versions);
      if (!reports.length) return false;
      const requests: unknown[] = [];
      for (const { id, title, rows, columnWidths, linkColumn, detailHeader, version } of reports) {
        const existing = tabs.find(tab => tab.sheetId === id || tab.title === title);
        if (existing && (existing.title !== title || existing.sheetId !== id)) throw new SheetsError(502);
        if (!existing) {
          requests.push({ addSheet: { properties: { sheetId: id, title, gridProperties: {
            rowCount: Math.max(1000, rows.length), columnCount: 26, frozenRowCount: 1, frozenColumnCount: 1,
          } } } });
        } else {
          const grid = object(existing.gridProperties);
          for (const [dimension, extra] of [["ROWS", rows.length - Number(grid.rowCount)],
            ["COLUMNS", rows[0].length - Number(grid.columnCount)]] as const) {
            if (extra > 0) requests.push({ appendDimension: { sheetId: id, dimension, length: extra } });
          }
        }
        // The open-ended range also clears rows no longer in the report.
        requests.push({ updateCells: {
          range: { sheetId: id, startColumnIndex: 0, endColumnIndex: rows[0].length },
          fields: linkColumn === undefined ? "userEnteredValue" : "userEnteredValue,userEnteredFormat.textFormat.link",
          rows: rows.map((row, i) => ({ values: row.map((cell, j) => ({
            userEnteredValue: typeof cell === "number" ? { numberValue: cell } : { stringValue: String(cell) },
            ...(i > 0 && j === linkColumn ? { userEnteredFormat: { textFormat: { link: { uri: cell } } } } : {}),
          })) })),
        } });
        if (detailHeader !== undefined) {
          requests.push({ repeatCell: {
            range: { sheetId: id, startRowIndex: 1, endRowIndex: detailHeader + 1, endColumnIndex: rows[0].length },
            cell: { userEnteredFormat: { textFormat: { bold: true },
              backgroundColorStyle: { rgbColor: { red: 0.94, green: 0.97, blue: 0.99 } } } },
            fields: "userEnteredFormat(textFormat.bold,backgroundColorStyle)",
          } }, { repeatCell: {
            range: { sheetId: id, startRowIndex: detailHeader, endRowIndex: detailHeader + 1, endColumnIndex: rows[0].length },
            cell: { userEnteredFormat: { backgroundColorStyle: { rgbColor: { red: 0.85, green: 0.91, blue: 0.95 } } } },
            fields: "userEnteredFormat.backgroundColorStyle",
          } });
        }
        // Publish the fingerprint atomically with its rows. A failed batch leaves
        // the old marker in place, so even an unrelated sync retries the report.
        requests.push(versions.has(id) ? { updateDeveloperMetadata: {
          dataFilters: [{ developerMetadataLookup: { metadataId: id, metadataKey: REPORT_KEY } }],
          developerMetadata: { metadataValue: version }, fields: "metadataValue",
        } } : { createDeveloperMetadata: { developerMetadata: {
          metadataKey: REPORT_KEY, metadataId: id, metadataValue: version, visibility: "DOCUMENT", location: { sheetId: id },
        } } });
        if (!existing) {
          requests.push({ repeatCell: { range: { sheetId: id, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.85, green: 0.91, blue: 0.95 } } },
            fields: "userEnteredFormat(textFormat,backgroundColor)" } });
          if (columnWidths) {
            // Bound long prompts and notes on creation. Keep later manual width adjustments.
            columnWidths.forEach((pixelSize, index) => requests.push({ updateDimensionProperties: {
              range: { sheetId: id, dimension: "COLUMNS", startIndex: index, endIndex: index + 1 },
              properties: { pixelSize }, fields: "pixelSize",
            } }));
            requests.push({ repeatCell: {
              range: { sheetId: id, startRowIndex: 1, endColumnIndex: columnWidths.length },
              cell: { userEnteredFormat: { wrapStrategy: "WRAP", verticalAlignment: "TOP" } },
              fields: "userEnteredFormat(wrapStrategy,verticalAlignment)",
            } });
          } else {
            requests.push({ autoResizeDimensions: { dimensions: {
              sheetId: id, dimension: "COLUMNS", startIndex: 0, endIndex: rows[0].length,
            } } });
          }
        }
      }
      await call(accountJson, new URL(spreadsheet + ":batchUpdate"), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requests }),
      }, WRITE_SCOPE, 64 * 1024);
      return true;
    },
    async write(accountJson: string, sheetId: string, tab: string, cells: string, rows: SheetCell[][], method: "append" | "update") {
      const spreadsheet = `${SHEETS_URL}/${encodeURIComponent(sheetId)}`;
      await withSheetTitles(accountJson, spreadsheet, [tab], async ([title]) => {
        const range = `${quotedTab(title)}!${cells}`;
        const url = new URL(`${spreadsheet}/values/${encodeURIComponent(range)}${method === "append" ? ":append" : ""}`);
        url.searchParams.set("valueInputOption", "RAW");
        if (method === "append") url.searchParams.set("insertDataOption", "INSERT_ROWS");
        const response = await call(accountJson, url, {
          method: method === "append" ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ majorDimension: "ROWS", values: rows }),
        }, WRITE_SCOPE, 32 * 1024);
        const updated = method === "append" ? object(response.updates) : response;
        if (updated.updatedRows !== rows.length) throw new SheetsError(502);
      });
    },
  };
}

export type SheetsClient = ReturnType<typeof createSheetsClient>;

export function createCatalogReader(client: SheetsClient) {
  let cache: { accountJson: string; sheetId: string; value: Catalog; expireAt: number } | undefined;

  async function definition(accountJson?: string, sheetId?: string, fresh = false): Promise<Catalog> {
    if (!accountJson || !sheetId) throw new SheetsError(503);
    if (fresh || cache?.accountJson !== accountJson || cache.sheetId !== sheetId || Date.now() >= cache.expireAt) {
      try {
        const rows = await client.batchGet(accountJson, sheetId, TAB_NAMES);
        cache = { accountJson, sheetId, value: parseCatalog(rows as CatalogRows), expireAt: Date.now() + 60_000 };
      } catch (error) {
        if (error instanceof SheetsError) throw error;
        throw new SheetsError(502);
      }
    }
    return cache.value;
  }

  return {
    definition,
    async published(accountJson?: string, sheetId?: string) {
      return publishedCatalog(await definition(accountJson, sheetId), new Date());
    },
  };
}

export function createSheetsReader(fetcher: typeof fetch) {
  return createCatalogReader(createSheetsClient(fetcher)).published;
}
