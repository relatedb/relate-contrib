export type Reason = "trap" | "timeout" | "lost" | "stopped" | "failed" | "unsupported" | "worker-error" | "invalid-document" | "export-loss";

/** Why the client replaced the worker that a `lost` statement was waiting on (ADR-001 amendment 2026-12-07); the values of the `replaced` event. */
export type Cause = "stopped" | "timeout" | "trap" | "worker-error";

/** Why a call to the client did not produce a result. Engine errors are not GraphErrors: they arrive in the envelope. */
export class GraphError extends Error {
  readonly reason: Reason;
  readonly engineError: string | undefined;
  /** Set on a `lost` rejection that comes from a replacement of the worker; absent on every other rejection. */
  declare cause?: Cause;
  /** Set for `export-loss`: what the export format could not carry. */
  losses?: import("./application/types.js").LossReport;

  constructor(reason: Reason, message?: string, engineError?: string) {
    super(message ?? reason);
    this.name = "GraphError";
    this.reason = reason;
    this.engineError = engineError;
  }
}
