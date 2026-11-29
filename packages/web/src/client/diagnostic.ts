// The wording for a `failed` status (FR-034): what failed, how often, the engine's text, and a suggestion to
// report it as an issue. It only builds text; nothing is sent anywhere.
export interface DiagnosticLike {
  reason: string;
  failures: number;
  engineError: string | null;
}

const INSPECT_MISSING = "The browser holds no stored graph with that name, so there is nothing to inspect. Nothing was created.";
const INSPECT_LOCKED = "Another tab holds this stored graph, and a stored graph can be open in one place at a time. Close it there and try again.";
const UNCHANGED = "The stored data was not changed.";
const RESET = "Calling resetApplication() discards it and starts again from the seed.";

/** What each application failure means for the visitor's data (ADR-010 2.3, ADR-009 2.4). */
const LIFECYCLE: Record<string, string> = {
  "store-unmarked": `The browser holds data for this application that the page cannot identify (the catalog has no entry for it). ${UNCHANGED} ${RESET}`,
  "store-lost": `The browser's record says this application's stored data was filled, and it is now empty: the data is gone. ${UNCHANGED} ${RESET}`,
  "store-newer": `The browser holds data written by a newer version of this application than this page. ${UNCHANGED} ${RESET}`,
  "import-interrupted": `An import into this application did not finish. ${UNCHANGED} ${RESET}`,
  "store-unreadable": `The browser's stored data for this application could not be opened. ${UNCHANGED} ${RESET}`,
  unavailable: "This browser offers no storage for the application's data, and the application does not run without it.",
  "store-missing": INSPECT_MISSING,
  "store-locked": INSPECT_LOCKED,
  "migration-failed": "Updating the stored data to this version of the application failed. The data is at the last version completed.",
};

/** What each failure means for a client that only inspects a stored graph (specs/012): nothing is ever changed, and nothing is reset. */
const INSPECT: Record<string, string> = {
  "store-missing": INSPECT_MISSING,
  "store-locked": INSPECT_LOCKED,
  "store-unreadable": "The browser's stored graph could not be opened for reading. The stored data was not changed.",
  unavailable: "This browser offers no storage, so there is no stored graph to inspect.",
};

export function diagnosticMessage(diagnostic: DiagnosticLike | null, issueUrl?: string, mode: "inspect" | null = null): string {
  if (!diagnostic) return "";
  const inspect = mode === "inspect" ? INSPECT[diagnostic.reason] : undefined;
  if (inspect) return diagnostic.engineError ? `${inspect}\nDetails: ${diagnostic.engineError}` : inspect;
  if (diagnostic.reason === "unsupported") {
    return `This browser cannot run the graph (${diagnostic.engineError ?? "unsupported"}).`;
  }
  const lifecycle = LIFECYCLE[diagnostic.reason];
  if (lifecycle) {
    const lines = [lifecycle];
    if (diagnostic.engineError) lines.push(`Details: ${diagnostic.engineError}`);
    return lines.join("\n");
  }
  const attempts = diagnostic.failures === 1 ? "1 attempt" : `${diagnostic.failures} attempts`;
  const lines = [`The graph could not be loaded after ${attempts} (${diagnostic.reason}).`];
  if (diagnostic.engineError) lines.push(`Details: ${diagnostic.engineError}`);
  lines.push(
    issueUrl
      ? `Please report this as an issue at ${issueUrl} and include the details above.`
      : "Please report this as an issue and include the details above.",
  );
  return lines.join("\n");
}
