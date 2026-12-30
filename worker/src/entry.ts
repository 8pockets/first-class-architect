import { DurableObject } from "cloudflare:workers";
import { createJournalQueue, type JournalWrite } from "./steel.ts";

import { createWorker } from "./index.ts";
import records from "../../_site-worker-records.json" with { type: "json" };

export default createWorker(fetch, records);

export class JournalLock extends DurableObject<Env> {
  #enqueue = createJournalQueue(this.ctx.storage.kv);

  run(write: JournalWrite, ids: string[]) {
    return this.#enqueue(write, ids);
  }
}
