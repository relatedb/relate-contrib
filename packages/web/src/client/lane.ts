// The low-priority lane (ADR-001 amendment 2026-11-28, specs/013): statements the page marked `priority: "low"`, held by the
// client and sent to the worker one at a time, only when nothing else of the page's is in flight or waiting.
import type { Envelope } from "../data/types.js";
import { GraphError } from "../errors.js";
import type { Origin } from "./statements.js";

export type Priority = "normal" | "low";

/** A held statement: what to send, and the caller's promise. */
export interface Held {
  statement: string;
  paramsJson: string | null;
  timeoutMs: number | undefined;
  origin: Origin;
  statementId: string;
  label: string | null;
  resolve: (value: Envelope) => void;
  reject: (reason: GraphError) => void;
  /** The bound on the hold (specs/016): a timer that sends the statement when it has waited this long. */
  timer?: ReturnType<typeof setTimeout>;
  /** Told the request id when the statement is sent, so that a stop can reach it. */
  onSent?: (id: number | null) => void;
}

/** The option's value, or a TypeError naming the allowed ones. */
export function readPriority(value: unknown): Priority {
  if (value === undefined || value === "normal") return "normal";
  if (value === "low") return "low";
  throw new TypeError(`priority must be "normal" or "low", not ${JSON.stringify(value)}`);
}

/** The ordered queue of held statements. */
export class Lane {
  private held: Held[] = [];

  get size(): number {
    return this.held.length;
  }

  push(entry: Held): void {
    this.held.push(entry);
  }

  shift(): Held | undefined {
    const next = this.held.shift();
    if (next?.timer !== undefined) clearTimeout(next.timer);
    return next;
  }

  /** Remove one entry; false when it was already sent. */
  remove(entry: Held): boolean {
    const i = this.held.indexOf(entry);
    if (i < 0) return false;
    this.held.splice(i, 1);
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    return true;
  }

  /** Reject every held entry and empty the lane. */
  rejectAll(error: GraphError): void {
    const all = this.held;
    this.held = [];
    for (const entry of all) {
      if (entry.timer !== undefined) clearTimeout(entry.timer);
      entry.reject(error);
    }
  }
}
