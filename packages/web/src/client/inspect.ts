// The inspect half of the client (ADR-009 amendment 2026-11-28, specs/012): checking the option, the storage status of a store
// that may be held by another tab, and the page leaving. There is no seed, no migration and no catalog on this path.
import { splitStoreName } from "../catalog/file.js";
import { StorageHolder } from "../application/storage.js";
import type { StorageStatus } from "../application/types.js";
import type { InspectInit, StorageMessage } from "../worker/protocol.js";
import { PageWatch } from "./page-watch.js";
import type { ClientOptions, ClientInfo, InspectOptions } from "./types.js";

/** Check the option when the client is created; throws before anything starts. */
export function validateInspect(options: InspectOptions): Required<InspectOptions> {
  if (options === null || typeof options !== "object") throw new Error("inspect must be an object");
  const { store, whenLocked } = options;
  if (typeof store !== "string" || splitStoreName(store) === null) {
    throw new Error("inspect.store must be a stored graph's name as listGraphs gives it: app-<name> or rel-<id>, the name of letters, digits, dash and underscore");
  }
  if (whenLocked !== undefined && whenLocked !== "wait" && whenLocked !== "fail") throw new Error('inspect.whenLocked must be "wait" or "fail"');
  return { store, whenLocked: whenLocked ?? "wait" };
}

export class InspectSupport {
  readonly inspect: Required<InspectOptions>;
  readonly holder: StorageHolder;
  /** The page has been hidden and its worker ended; a restore from the back-forward cache starts it again. */
  released = false;
  private readonly page = new PageWatch();

  constructor(options: ClientOptions, onStorage: (status: StorageStatus) => void) {
    this.inspect = validateInspect(options.inspect as InspectOptions);
    this.holder = new StorageHolder(onStorage);
  }

  /** The inspect part of the init message. */
  init(): InspectInit {
    return { store: this.inspect.store, whenLocked: this.inspect.whenLocked };
  }

  /** What the client says it is: the store's name and, from its prefix, whether it is an application's or a cache's. */
  info(): Pick<ClientInfo, "name" | "kind"> {
    const parts = splitStoreName(this.inspect.store)!;
    return { name: this.inspect.store, kind: parts.kind };
  }

  onStorage(msg: StorageMessage): void {
    this.holder.apply({ kind: msg.kind, ...(msg.reason ? { reason: msg.reason } : {}) });
  }

  watchPage(onHide: () => void, onRestore: () => void): void {
    this.page.watch(onHide, onRestore);
  }

  unwatchPage(): void {
    this.page.unwatch();
  }
}
