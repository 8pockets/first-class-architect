const MAX_BATCH = 50;
const MAX_FAILURES = 6;
const RETRYABLE = new Set([429, 502, 503]);

function validateAck(response, batch) {
  if (!Array.isArray(response?.results) || response.results.length !== batch.length || typeof response.serverTime !== "string") {
    throw new Error("Invalid sync response");
  }
  const expected = new Map(batch.map((row) => [row.eventId, row.kind]));
  const results = new Map();
  for (const result of response.results) {
    if (!result || !expected.has(result.eventId) || results.has(result.eventId) ||
        !["accepted", "duplicate", "rejected"].includes(result.status) ||
        (result.status !== "rejected" && expected.get(result.eventId) === "attempt" &&
          (typeof result.isCorrect !== "boolean" || !["true", "false"].includes(result.correctChoiceId)))) {
      throw new Error("Invalid sync acknowledgement");
    }
    results.set(result.eventId, result);
  }
  return results;
}

function retryDelay(failures, retryAfter) {
  const minimum = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000
    : retryAfter ? Date.parse(retryAfter) - Date.now() : 0;
  const calculated = Math.min(60_000, (2 ** (failures - 1)) * 1000 + Math.random() * 500);
  return Math.max(calculated, Number.isFinite(minimum) ? minimum : 0);
}

export function createLearningSync({ store, request, online, onEntries, onState, onAck, onError, onAuth }) {
  let timer;
  let running = false;
  let stopped = false;
  let refresh = false;
  let refreshAt = 0;
  let minServerTime = "";

  function schedule(delay = 250) {
    clearTimeout(timer);
    if (!stopped && online()) timer = setTimeout(run, Math.max(0, Math.min(delay, 2_147_483_647)));
  }

  async function run() {
    if (stopped || running || !online()) return;
    running = true;
    let batch = [];
    let acknowledged = false;
    try {
      const entries = await store.entries();
      if (stopped) return;
      const ready = entries.filter((row) => !row.rejected && !row.manual && row.retryAt <= Date.now())
        .sort((a, b) => a.queuedAt - b.queuedAt || a.eventId.localeCompare(b.eventId));
      if (ready.length) {
        const { kind } = ready[0];
        batch = ready.filter((row) => row.kind === kind).slice(0, MAX_BATCH);
        const endpoint = kind === "attempt" ? "attempts:sync" : "lesson-events:sync";
        const response = await request(endpoint, { method: "POST", body: { events: batch.map((row) => row.event) } });
        if (stopped) return;
        const results = validateAck(response, batch);
        await store.update([...results.keys()], (row) => {
          const result = results.get(row.eventId);
          return result.status === "rejected" ? { ...row, rejected: result.reason || "invalid_event" } : null;
        });
        if (stopped) return;
        acknowledged = true;
        onAck(batch, results);
        minServerTime = response.serverTime > minServerTime ? response.serverTime : minServerTime;
        refresh = true;
        refreshAt = 0;
      }
      if (refresh && Date.now() >= refreshAt) {
        const state = await request("state");
        if (stopped) return;
        if (state.serverTime < minServerTime) throw new Error("Learning state predates the acknowledgement");
        await onState(state);
        refresh = false;
      }
    } catch (error) {
      if (stopped) return;
      if (error.status === 401 || error.status === 403) {
        stop();
        onAuth(error.status);
        return;
      }
      if (batch.length && !acknowledged) {
        const retryable = !error.status || RETRYABLE.has(error.status);
        try {
          await store.update(batch.map(({ eventId }) => eventId), (row) => {
            if (row.rejected) return row;
            const failures = row.failures + 1;
            const manual = !retryable || failures >= MAX_FAILURES;
            return { ...row, failures, manual, retryAt: Date.now() + retryDelay(failures, error.retryAfter) };
          });
        } catch { onError("同期の状態を保存できませんでした。再試行してください。"); stop(); }
      } else {
        refresh = true;
        refreshAt = Date.now() + retryDelay(3, error.retryAfter);
      }
      if (!stopped) onError("同期を完了できませんでした。接続を確認し、必要なら再試行してください。");
    } finally {
      running = false;
      if (!stopped) {
        try {
          const entries = await store.entries();
          if (stopped) return;
          onEntries(entries);
          const next = Math.min(refresh ? refreshAt : Infinity,
            ...entries.filter((row) => !row.rejected && !row.manual).map((row) => row.retryAt));
          if (Number.isFinite(next)) schedule(next <= Date.now() ? 250 : next - Date.now());
        } catch { onError("保存済みの学習データを読み込めませんでした。"); }
      }
    }
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  return {
    schedule,
    reconnect() {
      refresh = true;
      refreshAt = 0;
      schedule(0);
    },
    async retry() {
      const records = await store.entries();
      await store.update(records.filter((row) => !row.rejected).map(({ eventId }) => eventId),
        (row) => row.rejected ? row : { ...row, manual: false, failures: 0, retryAt: 0 });
      refresh = true;
      refreshAt = 0;
      schedule(0);
    },
    stop,
  };
}
