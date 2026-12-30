import test from "node:test";
import assert from "node:assert/strict";
import { validBtc, btcView, btcAlert, btcQuote, btcHistory } from "../src/lib/btc.js";
import { trendChart } from "../src/screens/investments/trend.js";

const b = { d: "2026-11-01", usdt: 100, btc: 0.002, brl: 5 };
const at = (usd, brl = 5) => btcView(b, { usd, brl, at: "2026-11-24T10:00:00Z" });

test("the result in dollars and in reais apart: the second moves with the dollar too", () => {
  const v = at(50000, 5.5);
  assert.equal(v.paid, 50000);
  assert.equal(v.gainUsd, 0);
  assert.ok(Math.abs(v.gainBrl - 50) < 1e-9);
  assert.equal(v.hit, null);
  assert.equal(btcView(b, null), null);
  assert.ok(!validBtc({ ...b, btc: 0 }));
});

test("the alert speaks once per crossing, and again after the price came back inside", () => {
  const up = btcAlert(at(56000));
  assert.equal(up.side, "up");
  assert.match(up.text, /subiu 12,0%/);
  assert.equal(btcAlert(at(57000), "up").text, null);
  assert.equal(btcAlert(at(52000), "up").side, null);
  assert.match(btcAlert(at(44000), "up").text, /caiu 12,0%/);
});

test("the quote asks for the two public prices only", async () => {
  const asked = [];
  const q = await btcQuote({ now: () => 0, fetch: async (u) => { asked.push(u.split("?")[1]); return { ok: true, json: async () => ({ price: "5" }) }; } });
  assert.deepEqual(asked, ["symbol=BTCUSDT", "symbol=USDTBRL"]);
  assert.equal(q.usd, 5);
});

test("the result in reais is what Bitcoin did plus what the dollar did", () => {
  const v = at(45000, 5.5);
  assert.ok(Math.abs(v.byBtc + v.byFx - v.gainBrl) < 1e-9);
  assert.ok(v.byBtc < 0 && v.byFx > 0);
});

test("the alert leads with dollars", () => {
  const lines = btcAlert(at(56000)).text.split("\n");
  assert.match(lines[2], /US\$ 112,00.*\+ US\$ 12,00/);
  assert.match(lines[3], /^Em real:/);
});

test("the history: daily closes of both pairs, or an error, never half of it", async () => {
  const k = [[Date.UTC(2026, 10, 1), "", "", "", "10"], [Date.UTC(2026, 10, 2), "", "", "", "11"]];
  const h = await btcHistory({ fetch: async () => ({ ok: true, json: async () => k }) });
  assert.deepEqual(h, { btc: [["2026-11-01", 10], ["2026-11-02", 11]], fx: [["2026-11-01", 10], ["2026-11-02", 11]] });
  await assert.rejects(btcHistory({ fetch: async (u) => ({ ok: !u.includes("USDTBRL"), json: async () => k }) }), /USDTBRL/);
});

test("the chart: change since the first day shown, and the day under the finger", () => {
  const days = [["2026-10-31", 40000], ["2026-11-01", 50000], ["2026-11-02", 44000]];
  assert.match(trendChart("btc", at(44000), days, 7), /US\$ 44\.000<\/b> <b class="sm ok">\+ 10,0%.*/);
  assert.match(trendChart("btc", at(44000), days, 1), /− 12,0%/);
  assert.match(trendChart("btc", at(44000), days, 7, 1), /US\$ 50\.000.*>01\/11<\/text><\/svg>$/s);
  assert.doesNotMatch(trendChart("fx", at(44000), [["2026-11-01", 5], ["2026-11-02", 5]], 7), /NaN/);
});
