import test from "node:test";
import assert from "node:assert/strict";
import { tripDollars, logDollars, dollars } from "../src/lib/tripmoney.js";

const snap = (v, extra = {}) => ({ items: [{ label: "wise", accounts: [{ type: "BANK", currencyCode: "USD", balance: v }, { type: "BANK", currencyCode: "BRL", balance: 9 }], ...extra }] });
const trip = { id: "t", start: "2027-03-01", end: "2027-03-10", extras: [{ name: "Hotel", amount: 200, currency: "USD", due: "2027-03-05" }, { name: "Taxa", amount: 50, currency: "BRL" }] };
const at = (today, v, log = [], perDay = 100) => tripDollars(trip, { snapshot: snap(v), log, perDay, today, rate: 5 });

test("before: the extras in dollars plus the days, less the balance", () => {
  const m = at("2027-02-01", 500);
  assert.deepEqual([m.phase, m.days, m.miss, m.missBrl, m.covers], ["before", 10, 700, 3500, 30]);
  assert.ok(at("2027-02-01", 5000).miss < 0);
  assert.equal(at("2027-02-01", 100).covers, 0, "never a negative day");
});

test("during: what was spent is the fall of the balance; the hotel is set aside, and is not daily spending once paid", () => {
  const log = [{ d: "2027-02-28", v: 1200 }, { d: "2027-03-02", v: 1100 }, { d: "2027-03-04", v: 900 }];
  const m = at("2027-03-04", 900, log);
  assert.deepEqual([m.day, m.spent, m.avg, m.due, m.left], [4, 300, 100, 200, 100]);
  const paid = at("2027-03-06", 600, [...log, { d: "2027-03-05", v: 650 }, { d: "2027-03-06", v: 600 }]);
  assert.deepEqual([paid.spent, paid.due, paid.left], [400, 0, 120]);
  assert.deepEqual([at("2027-03-01", 1200).spent, at("2027-03-01", 1200).avg], [null, null]);
});

test("during: money added is not negative spending; after: total and average", () => {
  const log = [{ d: "2027-02-28", v: 300 }, { d: "2027-03-02", v: 250 }, { d: "2027-03-03", v: 900 }, { d: "2027-03-10", v: 850 }];
  assert.equal(at("2027-03-10", 850, log).spent, 100);
  const m = at("2027-03-12", 850, log);
  assert.deepEqual([m.phase, m.spent, m.avg], ["after", 100, 10]);
});

test("no dates or nothing in dollars: no card; the log skips a bank that failed", () => {
  assert.equal(tripDollars({ ...trip, extras: [] }, { snapshot: snap(1), today: "2027-02-01" }), null);
  assert.equal(tripDollars({ ...trip, start: null }, { snapshot: snap(1), today: "2027-02-01" }), null);
  assert.equal(dollars({ items: [] }), null);
  const one = logDollars([], snap(10), "2027-03-01");
  assert.deepEqual(logDollars(one, snap(8), "2027-03-01"), [{ d: "2027-03-01", v: 8 }]);
  assert.deepEqual(logDollars(one, snap(8, { stale: true }), "2027-03-02"), one);
});
