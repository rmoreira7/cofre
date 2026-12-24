import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { pullBinance, priceIn, sign, validBinance } from "../src/lib/binance.js";
import { holdings, BANKS } from "../src/lib/model.js";
import { alerts } from "../src/lib/model.js";

const KEY = "k".repeat(64), SECRET = "s".repeat(64);
const PRICES = { BTCBRL: "600000", USDTBRL: "5", LDOUSDT: "0.2", BNBBTC: "0.01" };
const fetch = async (url) => ({ ok: true, json: async () => Object.entries(PRICES).map(([symbol, price]) => ({ symbol, price })) });
// answer: what Binance replies; null: the connection fails, as in a blocked region.
const socket = (answer, sent = []) => class {
  constructor(url) { this.url = url; queueMicrotask(() => (answer ? this.onopen() : this.onerror())); }
  send(m) { sent.push({ url: this.url, ...JSON.parse(m) }); queueMicrotask(() => this.onmessage({ data: JSON.stringify(answer) })); }
  close() { this.onclose?.(); }
};
const holds = (o) => ({ status: 200, result: { balances: Object.entries(o).map(([asset, free]) => ({ asset, free, locked: "0" })) } });

test("signs the query with HMAC-SHA256 of the secret (Binance's scheme)", async () => {
  const q = "recvWindow=10000&timestamp=1765700000000";
  assert.equal(await sign(SECRET, q), createHmac("sha256", SECRET).update(q).digest("hex"));
});

test("sums every asset in BRL: own pair, through USDT or BTC, flexible Earn (LD…); no price is said, not counted as 0", async () => {
  const sent = [];
  const WebSocket = socket(holds({ BTC: "0.01", LDBTC: "0.005", USDT: "10", LDO: "100", BNB: "1", BRL: "7", XYZ: "3" }), sent);
  const it = await pullBinance({ key: KEY, secret: SECRET, fetch, WebSocket, now: () => 1765700000000 });
  assert.equal(it.label, "binance");
  assert.equal(it.accounts[0].type, "CRYPTO");
  assert.equal(it.accounts[0].balance, 6000 + 3000 + 50 + 100 + 6000 + 7);
  assert.deepEqual(it.unpriced, ["XYZ"]);
  const q = `apiKey=${KEY}&omitZeroBalances=true&recvWindow=10000&timestamp=1765700000000`;
  assert.equal(sent[0].method, "account.status");
  assert.equal(sent[0].params.signature, createHmac("sha256", SECRET).update(q).digest("hex"));
  assert.ok(!sent[0].url.includes(KEY) && !JSON.stringify(sent).includes(SECRET));
});

test("an empty wallet is zero, without asking for prices", async () => {
  const it = await pullBinance({ key: KEY, secret: SECRET, fetch: () => assert.fail("asked"), WebSocket: socket(holds({})) });
  assert.equal(it.accounts[0].balance, 0);
});

test("LDO is a coin of its own, not flexible Earn of O", () => assert.equal(priceIn(new Map(Object.entries(PRICES)), "LDO"), 1));

test("a refused key, no connection and no prices come back in words", async () => {
  const pull = (answer, f = fetch) => pullBinance({ key: KEY, secret: SECRET, fetch: f, WebSocket: socket(answer) });
  await assert.rejects(pull({ status: 401, error: { code: -2015, msg: "Invalid API-key, IP, or permissions for action." } }), /recusou a chave/);
  await assert.rejects(pull(null), /VPN/);
  await assert.rejects(pull(holds({ BTC: "1" }), async () => ({ ok: false })), /cotações/);
});

test("Binance counts in Patrimônio, but is neither checking (no idle decision) nor an investment", () => {
  const rules = { entities: { me: { banks: ["nubank"], show_income: true } } };
  const snap = { items: [
    { label: "nubank", item: {}, accounts: [{ type: "BANK", balance: 1000, currencyCode: "BRL" }], investments: [] },
    { label: "binance", item: {}, accounts: [{ type: "CRYPTO", balance: 9000, currencyCode: "BRL" }], investments: [] },
  ] };
  const all = holdings(snap, rules, null);
  const b = all.banks.find((x) => x.label === "binance");
  assert.equal(all.total, 10000);
  assert.deepEqual([b.checking, b.invested, b.crypto, b.total, b.joint], [0, 0, 9000, 9000, false]);
  assert.equal(alerts({ wealth: all, mat: { rows: [] }, cards: [], today: "2026-12-14" }, { idleCash: 500 }).filter((a) => a.kind === "idle").map((a) => a.bank).join(), "Nubank");
  assert.equal(BANKS.binance.name, "Binance");
});

test("the rules file's key is checked before it is kept", () => {
  assert.ok(validBinance({ key: KEY, secret: SECRET }));
  assert.ok(!validBinance({ key: "short", secret: SECRET }));
  assert.ok(!validBinance({ key: KEY }));
});
