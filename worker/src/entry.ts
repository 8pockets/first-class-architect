import { DurableObject } from "cloudflare:workers";
import { createJournalQueue, type JournalWrite } from "./steel.ts";

export { default } from "./index.ts";

export class JournalLock extends DurableObject<Env> {
  #enqueue = createJournalQueue(this.ctx.storage.kv);

  run(write: JournalWrite, ids: string[]) {
    return this.#enqueue(write, ids);
  }
}
