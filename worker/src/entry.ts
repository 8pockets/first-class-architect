import { DurableObject } from "cloudflare:workers";
import { createJournalQueue } from "./steel.ts";

export { default } from "./index.ts";

export class JournalLock extends DurableObject<Env> {
  #enqueue = createJournalQueue();

  run(write: () => Promise<void>) {
    return this.#enqueue(write);
  }
}
