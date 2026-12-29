/**
 * No import cycle in `module/scripts/`: two files that import each other only hold as long as neither reads the other on load, and
 * the evaluation order then depends on which was imported first.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = join(import.meta.dirname, "../module/scripts");
const walk = dir => readdirSync(dir).flatMap(name => {
  const full = join(dir, name);
  return statSync(full).isDirectory() ? walk(full) : (name.endsWith(".mjs") ? [full] : []);
});
const IMPORT = /^\s*(?:import|export)\s[^;]*?from\s*["'](\.[^"']+)["']/gm;

describe("imports", () => {
  it("aucun cycle", () => {
    const files = walk(ROOT);
    const graph = new Map(files.map(f => [f, [...readFileSync(f, "utf8").matchAll(IMPORT)].map(m => resolve(dirname(f), m[1]))]));
    const cycles = new Set();
    const state = new Map();   // 1: being visited, 2: visited
    const visit = (file, stack) => {
      if ( state.get(file) === 2 ) return;
      if ( state.get(file) === 1 ) {
        cycles.add(stack.slice(stack.indexOf(file)).map(f => relative(ROOT, f)).join(" → "));
        return;
      }
      state.set(file, 1);
      for ( const next of graph.get(file) ?? [] ) visit(next, [...stack, file]);
      state.set(file, 2);
    };
    for ( const file of files ) visit(file, []);
    expect([...cycles]).toEqual([]);
  });
});
