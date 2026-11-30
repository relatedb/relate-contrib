// covers-sr: FR-008
import { describe, expect, it } from "vitest";
import { entryFor } from "../lib/changelog.js";

const log = "# @relate/contrib-web\n\n## 0.1.5\n\n### Patch Changes\n\n- a: one\n- b: two\n\n## 0.1.4\n\n### Patch Changes\n\n- c: three\n";

describe("a version's changelog entry", () => {
  it("is the text under its heading, up to the next heading", () => {
    expect(entryFor(log, "0.1.5")).toBe("### Patch Changes\n\n- a: one\n- b: two");
  });
  it("is the text to the end of the file for the last entry", () => {
    expect(entryFor(log, "0.1.4")).toBe("### Patch Changes\n\n- c: three");
  });
  it("is null when there is no entry, or an empty one", () => {
    expect(entryFor(log, "0.2.0")).toBeNull();
    expect(entryFor("## 1.0.0\n\n## 0.9.0\n- x", "1.0.0")).toBeNull();
  });
});
