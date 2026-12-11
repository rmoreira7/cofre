import { test } from "node:test";
import assert from "node:assert/strict";
import { purchaseChecks } from "../src/lib/purchases.js";

const inv = (o) => ({ type: "FIXED_INCOME", subtype: "CDB", status: "ACTIVE", rateType: "CDI", ...o });
const snap = {
  items: [
    { label: "xp", accounts: [{ type: "BANK", balance: 0 }], investments: [
      inv({ id: "old", issuer: "BANCO GAMMA S.A.", balance: 6000, rate: 120, purchaseDate: "2026-01-10", dueDate: "2028-01-10" }),
      inv({ id: "new", issuer: "BANCO GAMMA S.A.", balance: 1000, rate: 107, purchaseDate: "2026-12-09", dueDate: "2028-10-09" }),
      inv({ id: "ok", issuer: "BANCO KAPPA S.A.", balance: 2000, rate: 118, purchaseDate: "2026-12-08", dueDate: "2029-01-08" }),
      inv({ id: "daily", issuer: "BANCO DELTA S.A.", balance: 700, rate: 100.5, purchaseDate: "2026-12-08", dueDate: "2027-05-24", gracePeriodDate: "2026-12-09" }),
      inv({ id: "brb", issuer: "BRB S.A.", balance: 500, rate: 125, purchaseDate: "2026-12-07", dueDate: "2027-12-07" }),
      inv({ id: "long", issuer: "BANCO ALFA S.A.", balance: 500, rate: 125, purchaseDate: "2026-12-07", dueDate: "2031-12-07" }),
      inv({ id: "lca", subtype: "LCA", issuer: "BANCO ALFA S.A.", balance: 500, rate: 95, taxExempt: true, purchaseDate: "2026-12-07", dueDate: "2027-12-07" }),
      inv({ id: "stale", issuer: "BANCO GAMMA S.A.", balance: 100, rate: 90, purchaseDate: "2026-11-01", dueDate: "2027-11-01" }),
    ] },
    { label: "itau", accounts: [{ type: "BANK", balance: 0 }], investments: [inv({ id: "joint", issuer: "BANCO EPSILON S.A.", balance: 9000, rate: 80, purchaseDate: "2026-12-09", dueDate: "2027-12-09" })] },
  ],
};
const rules = { entities: { me: { banks: ["xp"] }, mom: { banks: ["itau"] } } };

test("purchaseChecks: each recent purchase that breaks a rule, once per purchase id", () => {
  const out = purchaseChecks(snap, rules, { today: "2026-12-11" });
  const by = Object.fromEntries(out.map((p) => [p.id, p.text]));
  assert.deepEqual(Object.keys(by).sort(), ["buy:brb", "buy:long", "buy:new"]);
  assert.match(by["buy:new"], /107% CDI, abaixo do mínimo de 110%/);
  assert.match(by["buy:new"], /Gamma já é 6\d% da renda fixa/);
  assert.match(by["buy:brb"], /BRB: a regra é não comprar mais/);
  assert.match(by["buy:long"], /prazo de 60 meses/);
  assert.equal(out[0].id, "buy:new");
});

test("purchaseChecks: an LCA is held to the floor at its CDB equivalent", () => {
  const out = purchaseChecks(snap, rules, { today: "2026-12-11", cdbMin: 116 });
  assert.match(out.find((p) => p.id === "buy:lca").text, /95% CDI isento \(≈ 115% num CDB do mesmo prazo\), abaixo do mínimo de 116%/);
});
