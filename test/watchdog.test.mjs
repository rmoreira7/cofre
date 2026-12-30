import test from "node:test";
import assert from "node:assert/strict";
import { runMissing, runWarning } from "../src/lib/watchdog.js";

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m), iso = (...a) => at(...a).toISOString();

test("the daily run is missing from 09:00 on, not before; never seen is not stopped", () => {
  assert.equal(runMissing(iso(29, 8), at(30, 8, 59)), false);
  assert.equal(runMissing(iso(29, 8), at(30, 9)), true);
  assert.equal(runMissing(iso(30, 8), at(30, 23)), false);
  assert.equal(runMissing(iso(28, 8), at(30, 7)), true, "yesterday's never came");
  assert.equal(runMissing(null, at(30, 12)), false);
});

test("Telegram is told once a day while it is stopped, and never at night", () => {
  const s = { run: { at: iso(29, 8) } };
  assert.equal(runWarning(s, at(30, 7)), null);
  assert.match(runWarning(s, at(30, 9, 2)), /não rodou hoje/);
  assert.equal(runWarning(s, at(30, 9, 12)), null);
  assert.ok(runWarning(s, at(31, 9, 2)));
  assert.equal(runWarning({ run: { at: iso(30, 8) } }, at(30, 12)), null);
  assert.equal(runWarning({}, at(30, 12)), null);
});
