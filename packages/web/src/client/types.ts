// The public types of the client (specs contracts/client-api.md).
import type { Descriptor, Envelope, GraphDocument, IndexSpec } from "../data/types.js";
import type { ApplicationOptions, ExportEnvelope, LossReport, StorageStatus } from "../application/types.js";
import type { Reason } from "../errors.js";
import type { Events, ListenOptions } from "./events.js";
import type { Priority } from "./lane.js";
import type { Status } from "./status.js";
import type { Unsubscribe, Update } from "./subscriptions.js";

export type GraphSource =
  /** A descriptor (ADR-003), as data or as a URL; its `data.url` locates the data. Allows a store. */
  | { descriptor: Descriptor | string }
  /** A data document alone, as data or as a URL. No revision, no store; indexes come from the caller. */
  | { document: GraphDocument | string; indexes?: IndexSpec[] };

/** Open a stored graph read-only, as it is (ADR-009 amendment 2026-11-28): no seed, no migration, no catalog write. */
export interface InspectOptions {
  /** The store's name as `listGraphs` gives it: `app-<name>` or `rel-<id>`. */
  store: string;
  /** What to do while another tab holds the store: wait for it (default) or fail with `store-locked` after the bounded retry. */
  whenLocked?: "wait" | "fail";
}

export interface ClientOptions {
  /** URL of the engine binary, handed to the engine's init (FR-007). */
  engineUrl: string | URL;
  /** The graph to load. Exactly one of `graph`, `application` and `inspect` is given. */
  graph?: GraphSource;
  /** Application mode (ADR-009): one named, durable, versioned graph written by the visitor. */
  application?: ApplicationOptions;
  /** Inspect a stored graph read-only. Exactly one of `graph`, `application` and `inspect` is given. */
  inspect?: InspectOptions;
  /** Profile. "client-routing" is `persistent`; "multi-page" is `per-page` (FR-028). */
  navigation: "client-routing" | "multi-page";
  /** Use the store (needs a descriptor, FR-023). Default: false for client-routing, true for multi-page. */
  store?: boolean;
  /** Timeout applied to run() when none is given. Default 10000. */
  visitorTimeoutMs?: number;
  /** Target of the issue link in failure wording (FR-034). */
  issueUrl?: string;
  /** Replace the worker constructor (tests, adapters that must place the worker). */
  workerFactory?: () => Worker;
}

export interface Diagnostic {
  reason:
    | Reason
    | "invalid-document"
    | "invalid-descriptor"
    | "mismatch"
    | "store"
    | "store-unmarked"
    | "store-newer"
    | "import-interrupted"
    | "store-lost"
    | "store-unreadable"
    | "unavailable"
    | "store-missing"
    | "store-locked"
    | "migration-failed";
  failures: number;
  engineError: string | null;
}

/** What `query` and `run` resolve with: the engine's envelope, and where the statement stands (ADR-001 amendment 2026-12-07). */
export type Stamped = Envelope & {
  /** The statement's id, as on its `statement` event. */
  id: string;
  /** The graph state after the statement: a read reports the revision it read, a write the revision including itself. */
  revision: number;
  generation: number;
};

export interface Run {
  result: Promise<Stamped>;
  stop(): void;
  /** The statement's id, available at once. */
  id: string;
}

/** The options of `query` and `run`. */
export interface CallOptions {
  /** Milliseconds after which the statement is ended by replacing the instance; `null` means none (for `run`, instead of the visitor timeout). */
  timeoutMs?: number | null;
  priority?: Priority;
  /** A string a tool chooses so that a page can tell its statements from the tool's (specs/015). */
  label?: string;
  /** With `priority: "low"`: after this many milliseconds held, the statement is sent as a normal one would be (specs/016). */
  maxWaitMs?: number;
}

/** What a ready client is (ADR-001 amendment 2026-11-27). */
export interface ClientInfo {
  /** The store's name (`app-<name>`, `rel-<id>`); null for a graph that lives in memory only. */
  name: string | null;
  kind: "application" | "cache" | "memory";
  /** True for a client created with `inspect`; false for every other. */
  readOnly: boolean;
  /** The version of the engine instance the worker loaded; null when the engine does not say. */
  engine: string | null;
}

export interface Client {
  readonly generation: number;
  /** Rises by one on each statement that wrote (the engine's change counters say so); restarts at 0 with each generation. */
  readonly revision: number;
  /** Null until the status is `ready`. */
  readonly info: ClientInfo | null;
  readonly status: Status;
  /** Present when status is "failed". */
  readonly diagnostic: Diagnostic | null;
  /**
   * `priority: "low"` holds the statement until the page has nothing else in flight or waiting; it cannot interrupt a
   * statement already running. A `timeoutMs` replaces the instance when it fires, which discards a graph held in memory.
   */
  query(statement: string, params?: object | null, opts?: CallOptions): Promise<Stamped>;
  run(statement: string, params?: object | null, opts?: CallOptions): Run;
  subscribe(statement: string, params: object | null, listener: (update: Update) => void): Unsubscribe;
  onGeneration(listener: (generation: number) => void | Promise<void>): Unsubscribe;
  addScoped(document: GraphDocument, scope: string): Promise<void>;
  dropScope(scope: string): Promise<void>;
  /** Drop every scope this client added (a page leaving). */
  dropAllScopes(): Promise<void>;
  /** `options.params` is honoured for the `statement` event: the payload then carries the parameters (cut at 4 KiB). */
  on<E extends keyof Events>(event: E, listener: (payload: Events[E]) => void, options?: ListenOptions): Unsubscribe;
  /** What the page can say about whether its data is stored (application mode; otherwise memory-only values). */
  readonly storage: StorageStatus;
  /** Reset the store and seed it again: the only call that discards stored data (application mode). */
  resetApplication(): Promise<void>;
  exportApplication(opts?: { allowLoss?: boolean }): Promise<{ envelope: ExportEnvelope; losses: LossReport }>;
  importApplication(envelope: ExportEnvelope): Promise<void>;
  /** Ask the browser for persistent storage, from a user action. Never called by the core itself. */
  requestPersistence(): Promise<boolean>;
  storageEstimate(): Promise<{ usage: number | null; quota: number | null }>;
  retry(): void;
  failureMessage(): string;
  destroy(): void;
}
