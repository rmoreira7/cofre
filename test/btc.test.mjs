import test from "node:test";
import assert from "node:assert/strict";
import { validBtc, btcView, btcAlert, btcQuote } from "../src/lib/btc.js";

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
