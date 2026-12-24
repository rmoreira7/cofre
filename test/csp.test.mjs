// A host missing from connect-src only fails in a browser ("Failed to fetch"); node's fetch has no such policy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const csp = readFileSync(new URL("index.html", root), "utf8").match(/connect-src ([^;]+)/)[1].split(/\s+/);
const LINKS = new Set(["https://accounts.google.com"]); // opened as pages, never fetched

test("every host the app calls is allowed by the page's connect-src", () => {
  const missing = new Set();
  for (const f of readdirSync(new URL("src/", root), { recursive: true }).filter((x) => x.endsWith(".js"))) {
    const code = readFileSync(new URL(`src/${f}`, root), "utf8").replace(/^\s*\/\/.*$/gm, "");
    for (const [h] of code.matchAll(/(?:https|wss):\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/g)) if (!csp.includes(h) && !LINKS.has(h)) missing.add(`${f}: ${h}`);
  }
  assert.deepEqual([...missing], []);
});

test("the rules file's host is allowed", () => assert.ok(csp.includes("https://gist.githubusercontent.com")));
