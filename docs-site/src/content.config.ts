import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

// The sections scripts/docs/assemble.ts writes: .sections/<slug>/<version>[-unreleased]/<page>.md
export const collections = {
  sections: defineCollection({ loader: glob({ pattern: "*/*/*.md", base: ".sections", generateId: ({ entry }) => entry.replace(/\.md$/, "") }) }),
};
