export function openLearningStore(userId) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`architect-study-learning-v1:${userId}`, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("outbox", { keyPath: "eventId" });
      request.result.createObjectStore("cache");
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("学習データを開けませんでした。ほかのタブを閉じてください。"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(storeFor(db));
    };
  });
}

function storeFor(db) {
  function transaction(names, mode, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error("学習データの操作を完了できませんでした。"));
      action(tx, (value) => { result = value; });
    });
  }

  function read(name, operation) {
    return transaction(name, "readonly", (tx, set) => {
      const request = operation(tx.objectStore(name));
      request.onsuccess = () => set(request.result);
    });
  }

  return {
    entries: () => read("outbox", (store) => store.getAll()),
    cache: (key) => read("cache", (store) => store.get(key)),
    putCache: (key, value) => transaction("cache", "readwrite", (tx) => {
      const cache = tx.objectStore("cache");
      if (key !== "state") {
        cache.put(value, key);
        return;
      }
      const existing = cache.get(key);
      existing.onsuccess = () => {
        if (!existing.result || existing.result.serverTime <= value.serverTime) cache.put(value, key);
      };
    }),
    enqueue: (record, flow) => transaction(flow ? ["outbox", "cache"] : "outbox", "readwrite", (tx) => {
      tx.objectStore("outbox").add({ ...record, failures: 0, retryAt: 0, queuedAt: Date.now() });
      if (flow) tx.objectStore("cache").put(flow, "flow");
    }),
    update: (ids, change) => transaction("outbox", "readwrite", (tx) => {
      const store = tx.objectStore("outbox");
      for (const id of ids) {
        const request = store.get(id);
        request.onsuccess = () => {
          if (!request.result) return;
          const row = change(request.result);
          if (row === null) store.delete(id);
          else store.put(row);
        };
      }
    }),
    clear: () => transaction(["outbox", "cache"], "readwrite", (tx) => {
      tx.objectStore("outbox").clear();
      tx.objectStore("cache").clear();
    }),
    close: () => db.close(),
  };
}
