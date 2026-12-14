import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { pullBinance, sign, validBinance } from "../src/lib/binance.js";
import { holdings, BANKS } from "../src/lib/model.js";
import { alerts } from "../src/lib/model.js";

const KEY = "k".repeat(64), SECRET = "s".repeat(64);
const reply = (status, body) => ({ ok: status === 200, status, text: async () => JSON.stringify(body) });

test("signs the query with HMAC-SHA256 of the secret (Binance's scheme)", async () => {
  const q = "recvWindow=10000&timestamp=1765700000000";
  assert.equal(await sign(SECRET, q), createHmac("sha256", SECRET).update(q).digest("hex"));
});

test("sums every wallet (in BTC) and converts it at BTC/BRL; the key goes in the header, never in the URL", async () => {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.includes("/sapi/v1/asset/wallet/balance")) return reply(200, [{ walletName: "Spot", balance: "0.01" }, { walletName: "Earn", balance: "0.005" }, { walletName: "Funding", balance: "0" }]);
    if (url.includes("ticker/price?symbol=BTCBRL")) return reply(200, { symbol: "BTCBRL", price: "600000" });
    throw new Error(url);
  };
  const it = await pullBinance({ key: KEY, secret: SECRET, fetch, now: () => 1765700000000 });
  assert.equal(it.label, "binance");
  assert.equal(it.accounts[0].type, "CRYPTO");
  assert.equal(it.accounts[0].balance, 9000);
  assert.deepEqual(it.wallets.map((w) => w.name), ["Spot", "Earn"]);
  const q = "recvWindow=10000&timestamp=1765700000000";
  assert.equal(calls[0].url, `https://api.binance.com/sapi/v1/asset/wallet/balance?${q}&signature=${createHmac("sha256", SECRET).update(q).digest("hex")}`);
  assert.equal(calls[0].opts.headers["X-MBX-APIKEY"], KEY);
  assert.ok(!calls.some((c) => c.url.includes(KEY) || c.url.includes(SECRET)));
});

test("a refused key and a blocked region come back in words", async () => {
  await assert.rejects(pullBinance({ key: KEY, secret: SECRET, fetch: async () => reply(401, { code: -2015, msg: "Invalid API-key, IP, or permissions for action." }) }), /recusou a chave/);
  await assert.rejects(pullBinance({ key: KEY, secret: SECRET, fetch: async () => reply(451, { code: 0, msg: "restricted location" }) }), /região/);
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
