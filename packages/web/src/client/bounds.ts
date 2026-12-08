// The two bounds a caller can put on a statement call (ADR-001 amendment 2026-12-07, specs/016): `timeoutMs: null` for none,
// and `maxWaitMs` for how long a low-priority statement is held.
import type { Priority } from "./lane.js";

/** The option's value: a number, `null` (none) or undefined (not given), or a TypeError saying what it must be. */
export function readTimeout(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value === "number") return value;
  throw new TypeError(`timeoutMs must be a number or null, not ${JSON.stringify(value)}`);
}

/** The option's value, or a TypeError. Only a low-priority statement can wait, so any other statement refuses it. */
export function readMaxWait(value: unknown, priority: Priority): number | undefined {
  if (value === undefined) return undefined;
  if (priority !== "low") throw new TypeError('maxWaitMs applies only with priority: "low"');
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new TypeError(`maxWaitMs must be a positive, finite number of milliseconds, not ${JSON.stringify(value)}`);
}
