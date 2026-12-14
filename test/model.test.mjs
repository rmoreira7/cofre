import { test } from "node:test";
import assert from "node:assert/strict";
import { shortIssuer, rateLabel, nextDue, holdings, maturities, slim, alerts, fgc } from "../src/lib/model.js";

test("shortIssuer", () => {
  assert.deepEqual(["ALFA S.A.- CREDITO", "BRB S.A.", "BANCO GAMMA S.A.", "NU FINANCEIRA S.A. - SCFI", "BANCO DELTA S/A", "EPSILON SA CREDITO"].map(shortIssuer),
    ["Alfa", "BRB", "Gamma", "Nubank", "Delta", "Epsilon"]);
});

test("rateLabel", () => {
  assert.equal(rateLabel({ rateType: "CDI", rate: 110 }), "110% CDI");
  assert.equal(rateLabel({ fixedAnnualRate: 15.41 }), "15,41% a.a.");
  assert.equal(rateLabel({}), "–");
});

test("nextDue rolls a past due date forward monthly", () => {
  assert.equal(nextDue("2026-11-03", "2026-11-23"), "2026-12-03");
  assert.equal(nextDue("2026-11-30", "2026-11-23"), "2026-11-30");
  assert.equal(nextDue("2026-01-31", "2026-02-10"), "2026-02-28");
  assert.equal(nextDue(null, "2026-11-23"), null);
});

const rules = { entities: { me: { banks: ["xp", "mp"] }, mom: { banks: ["itau"] } } };
const pulled = {
  at: "2026-11-23T10:00:00Z",
  items: [
    { label: "xp", item: { status: "UPDATED" }, accounts: [{ id: "a", type: "BANK", balance: 100, transactions: [] }],
      investments: [
        { status: "ACTIVE", issuer: "BANCO GAMMA S.A.", balance: 600, rateType: "CDI", rate: 120, dueDate: "2027-01-10T00:00:00Z" },
        { status: "ACTIVE", issuer: "BANCO GAMMA S.A.", balance: 100, rateType: "CDI", rate: 110, dueDate: "2027-01-10T00:00:00Z" },
        { status: "ACTIVE", issuer: "BRB S.A.", balance: 200, rateType: "CDI", rate: 109, dueDate: "2027-03-03T00:00:00Z" },
        { status: "ACTIVE", issuer: "BANCO DELTA S/A", balance: 100, fixedAnnualRate: 12, dueDate: "2026-12-01T00:00:00Z" },
        { status: "ACTIVE", issuer: "BANCO ZETA S.A.", subtype: "CDB", balance: 70, rateType: "CDI", rate: 100.5, dueDate: "2027-05-24T00:00:00Z", gracePeriodDate: "2026-11-26T00:00:00Z" },
        { status: "ACTIVE", issuer: "BANCO THETA S.A.", balance: 10, rateType: "CDI", rate: 110, dueDate: "2027-02-18T00:00:00Z", gracePeriodDate: "2027-02-14T00:00:00Z" },
        { status: "TOTAL_WITHDRAWAL", issuer: "OLD", balance: 0 },
      ] },
    { label: "mp", item: { status: "UPDATED" }, accounts: [{ id: "b", type: "BANK", balance: 0, transactions: [], bankData: { reservedBalances: [{ name: "Cofrinho", availableAmounts: [{ amount: 50, remuneration: { postFixedIndexerPercentage: 1.4 } }] }] } }], investments: [] },
    { label: "itau", item: { status: "UPDATED" }, accounts: [{ id: "c", type: "BANK", balance: 999, transactions: [] }], investments: [] },
    { label: "neon", error: "boom" },
  ],
};

test("holdings: per entity (joint never mixed in), or every entity with the joint banks tagged", () => {
  const s = slim(pulled);
  assert.equal(s.items[0].investments.length, 6);
  const h = holdings(s, rules, "me");
  assert.equal(h.total, 1080 + 100 + 50);
  // The joint account's checking is the household's: out of the total, kept apart as `household` (2026-12-14).
  const mom = holdings(s, rules, "mom");
  assert.equal(mom.total, 0);
  assert.equal(mom.banks[0].household, 999);
  assert.equal(mom.banks[0].checking, 0);
  assert.equal(h.banks.find((b) => b.label === "mp").reserved[0].rate, "140% CDI");
  const all = holdings(s, rules, null);
  assert.equal(all.total, 1080 + 100 + 50);
  assert.equal(alerts({ wealth: all, mat: { rows: [] }, cards: [], today: "2026-11-23" }, { idleCash: 500 }).filter((a) => a.kind === "idle" && a.scope === "joint").length, 0);
  assert.ok(fgc(all).issuers.some((e) => e.amount >= 999), "the FGC check still counts the joint checking");
  assert.deepEqual(all.banks.map((b) => [b.label, b.joint]).sort(), [["itau", true], ["mp", false], ["xp", false]].sort());
});

test("maturities: grouped, tagged, concentration and BRB", () => {
  const m = maturities(holdings(slim(pulled), rules, "me"), "2026-11-23");
  assert.deepEqual(m.rows.map((r) => [r.due, r.issuer, r.n, r.tag]), [
    ["2026-12-01", "Delta", 1, null],
    ["2027-01-10", "Gamma", 2, "conc"],
    ["2027-02-18", "Theta", 1, null],
    ["2027-03-03", "BRB", 1, "brb"],
  ]);
  assert.equal(m.brbLast, "2027-03-03");
  assert.deepEqual(m.conc.map((c) => [c.issuer, c.share.toFixed(3)]), [["Gamma", (700 / 1080).toFixed(3)]]);
  // A CDB redeemable from the day after purchase is reserve money (D+0), not a May/27 maturity; a carência a few
  // days short of the due date (Theta) is a weekend shift and stays a maturity.
  assert.deepEqual(m.liquid.map((p) => [p.label, p.balance]).sort(), [["CDB Zeta", 70], ["Cofrinho", 50]]);
});

test("openBill: forecast month charges minus early payments; installments ahead", async () => {
  const { openBill } = await import("../src/lib/model.js");
  const t = (amount, f, op = "X") => ({ amount, operationType: op, card: { billForecastDate: f } });
  const acc = {
    balance: 1500,
    bills: [{ dueDate: "2026-11-03T00:00:00Z", totalAmount: 600 }],
    transactions: [t(900, "2026-12"), t(-50, "2026-12"), t(-600, "2026-12", "PAGAMENTO_FATURA"), t(-200, "2026-12", "PAGAMENTO_FATURA"), t(300, "2027-01"), t(100, "2027-02"), t(400, "2026-11")],
  };
  assert.deepEqual(openBill(acc, "2026-12-03"), { bill: 650, charges: 850, early: 200, ahead: 400, exact: true });
  assert.deepEqual(openBill({ balance: 46, transactions: [{ amount: 46 }] }, "2026-12-01"), { bill: 46, ahead: 0, exact: false });
});

test("openBill falls back to the balance when nothing is tagged for the bill", async () => {
  const { openBill } = await import("../src/lib/model.js");
  const acc = { balance: 46, bills: [], transactions: [{ amount: 46, operationType: "X", card: { billForecastDate: "2026-09" } }] };
  assert.deepEqual(openBill(acc, "2026-12-01"), { bill: 46, ahead: 0, exact: false });
});

test("freshness and auto-refresh follow Pluggy's daily sync", async () => {
  const { freshness, shouldAutoRefresh } = await import("../src/lib/model.js");
  const snap = { at: "2026-11-23T14:00:00Z", items: [
    { label: "a", item: { status: "UPDATED", resourcesCollectedAt: "2026-11-22T22:12:00Z", nextAutoSyncAt: "2026-11-23T22:12:00Z" }, accounts: [], investments: [] },
    { label: "b", item: { status: "UPDATED", resourcesCollectedAt: "2026-11-22T20:14:00Z", nextAutoSyncAt: "2026-11-23T20:14:00Z" }, accounts: [], investments: [] },
  ] };
  assert.deepEqual(freshness(snap), { bankAt: "2026-11-22T20:14:00Z", nextSync: "2026-11-23T20:14:00Z", pulledAt: snap.at });
  assert.equal(shouldAutoRefresh(snap, new Date("2026-11-23T18:00:00Z")), false);
  assert.equal(shouldAutoRefresh(snap, new Date("2026-11-23T20:30:00Z")), true);
  assert.equal(shouldAutoRefresh({ ...snap, at: "2026-11-23T20:40:00Z" }, new Date("2026-11-23T21:00:00Z")), false);
  assert.equal(shouldAutoRefresh(snap, new Date("2026-11-24T15:00:00Z")), true);
  assert.equal(shouldAutoRefresh(null), true);
});

test("alerts: bill soon, FGC over, maturity soon, idle cash; ranked", async () => {
  const { alerts } = await import("../src/lib/model.js");
  const bank = (name, checking, joint = false) => ({ name, checking, joint });
  const v = {
    today: "2026-11-23",
    wealth: { banks: [bank("A", 700), bank("B", 9000), bank("J", 87000, true)] },
    guarantee: { issuers: [{ issuer: "Big", amount: 260000, over: true, joint: true }, { issuer: "Ok", amount: 100, over: false }] },
    mat: { rows: [{ issuer: "Alfa", n: 1, due: "2026-12-08", days: 15, balance: 2000, tag: null }, { issuer: "BRB", n: 3, due: "2027-03-03", days: 100, balance: 9, tag: "brb" }] },
    cards: [{ name: "Card", due: "2026-11-26", bill: 500 }, { name: "Late", due: "2026-12-20", bill: 10 }],
  };
  const a = alerts(v, { idleCash: 5000 });
  assert.deepEqual(a.map((x) => [x.kind, x.bank || x.issuer, x.scope || ""]), [["bill", "Card", ""], ["fgc", "Big", ""], ["maturity", "Alfa", "mine"], ["idle", "J", "joint"], ["idle", "B", "mine"]]);
  assert.equal(a[1].over, 10000);
});

test("installmentsAhead: months after the open bill, grouped by plan", async () => {
  const { installmentsAhead } = await import("../src/lib/model.js");
  const t = (desc, amount, f, n, purchaseDate = "2026-11-07") => ({ description: desc, amount, operationType: "X", card: { paymentType: "INSTALLMENT", billForecastDate: f, installmentNumber: n, totalInstallments: 3, purchaseDate } });
  const snap = { items: [{ label: "nu", accounts: [{ type: "CREDIT", credit: { balanceDueDate: "2026-11-03" }, transactions: [
    t("Trip Example 1/3", 100, "2026-12", 1), t("Trip Example 2/3", 100, "2027-01", 2), t("Trip Example 3/3", 100, "2027-02", 3),
    t("Shop Example 2/3", 30, "2027-01", 2, "2026-10-01"), { description: "single", amount: 50, operationType: "X", card: { paymentType: "SINGLE", billForecastDate: "2027-01" } },
  ] }] }] };
  const r = installmentsAhead(snap, { entities: { me: { banks: ["nu"] } } }, "me", "2026-11-23");
  assert.deepEqual(r.months, [{ month: "2027-01", amount: 130 }, { month: "2027-02", amount: 100 }]);
  assert.equal(r.total, 230);
  assert.deepEqual(r.plans.map((p) => [p.name, p.left, p.per, p.last]), [["Trip Example", 2, 100, "2027-02"], ["Shop Example", 1, 30, "2027-01"]]);
});

test("maturities: Nubank's self-renewing daily-liquidity positions stay out of the ladder", () => {
  const bank = (label, issuer, due, balance) => ({ label, invested: balance, reserved: [], positions: [{ issuer, due, balance, rate: "100% CDI" }] });
  const m = maturities({ banks: [bank("nubank", "Nubank", "2027-01-01", 100), bank("other", "Acme", "2027-02-01", 50)] }, "2026-11-23");
  assert.deepEqual(m.rows.map((r) => [r.bank, r.due]), [["other", "2027-02-01"]]);
  assert.equal(m.total, 50);
});

test("fgc: one limit per issuer across banks; deposits, LCA/LCI and a bank's own checking count, CRA and funds don't", async () => {
  const { fgc } = await import("../src/lib/model.js");
  const pos = (issuer, subtype, balance) => ({ issuer, subtype, balance });
  const g = fgc({ banks: [
    { label: "xp", checking: 5000, joint: false, positions: [pos("Acme", "CDB", 150000), pos("Acme", "CRA", 90000), pos("Beta", "FIXED_INCOME_FUND", 80000)] },
    { label: "itau", checking: 30000, joint: true, positions: [pos("Acme", "LCA", 120000), pos("Itau Unibanco", "CDB", 10000)] },
  ] });
  assert.deepEqual(g.issuers.map((e) => [e.issuer, e.amount, e.banks.join("+"), e.over, e.joint]), [["Acme", 270000, "xp+itau", true, true], ["Itau Unibanco", 40000, "itau", false, true]]);
  assert.equal(g.total, 310000);
});


test("Wise: balance-only (transactions dropped), foreign balances in BRL at the snapshot's rates", async () => {
  const { slim, holdings, toBRL } = await import("../src/lib/model.js");
  const r = { ...rules, entities: { me: { banks: ["wise"] } } };
  const s = slim({ at: "x", items: [{ label: "wise", item: {}, investments: [], accounts: [
    { id: "u", type: "BANK", balance: 100, currencyCode: "USD", transactions: [{ id: "t", date: "2026-11-01T00:00:00Z", amount: 50, description: "Money added", operationType: "X" }] },
    { id: "b", type: "BANK", balance: 7.5, currencyCode: "BRL", transactions: [] },
  ] }] });
  assert.equal(s.items[0].accounts[0].transactions.length, 0);
  assert.equal(holdings(s, r, "me").total, 7.5);
  s.fx = { USD: 5.9 };
  const h = holdings(s, r, "me");
  assert.equal(Math.round(h.total * 100) / 100, 597.5);
  assert.deepEqual(h.banks[0].foreign, [{ currency: "USD", amount: 100, brl: 590 }]);
  assert.equal(toBRL(10, "EUR", { USD: 5 }), 0);
});

test("timeline: bills, maturities and forecast salary in the next 30 days, by date", async () => {
  const { timeline } = await import("../src/lib/model.js");
  const t = timeline({
    today: "2026-11-23",
    cards: [{ name: "Nu", due: "2026-12-03", bill: 100, early: 20 }, { name: "Zero", due: "2026-12-01", bill: 0 }, { name: "Far", due: "2027-01-10", bill: 5 }],
    mat: { rows: [{ due: "2026-12-08", days: 15, issuer: "Acme", n: 1, bank: "xp", rates: ["120% CDI"], balance: 2000 }, { due: "2027-02-10", days: 79, issuer: "Late", n: 1, bank: "itau", balance: 1, joint: true }] },
    salary: [{ date: "2026-12-05", amount: 7000, from: "237" }],
  });
  assert.deepEqual(t.map((e) => [e.date, e.kind, e.amount]), [["2026-12-03", "bill", -100], ["2026-12-05", "salary", 7000], ["2026-12-08", "maturity", 2000]]);
  assert.equal(t[0].early, 20);
  assert.equal(t[1].forecast, true);
});

import { billMonths, merchantOf } from "../src/lib/model.js";

test("merchantOf drops the n/N tail and the NuPay suffix", () => {
  assert.equal(merchantOf("Loja A 2/6"), "Loja A");
  assert.equal(merchantOf("x|Loja B - NuPay"), "Loja B");
});

test("billMonths: the open bill (charges − early payment) first, then the installments ahead, with their lines", () => {
  const card = (f, amount, extra = {}) => ({ id: f + amount, date: "2026-11-10", amount, description: extra.d || "Loja A", operationType: extra.op, card: { billForecastDate: `${f}-03`, paymentType: extra.n ? "INSTALLMENT" : "SINGLE", installmentNumber: extra.n, totalInstallments: extra.of, purchaseDate: "2026-11-07" } });
  const snap = { items: [{ label: "bank_a", accounts: [{ type: "CREDIT", balance: 900, credit: { balanceDueDate: "2026-12-03", creditLimit: 5000 }, bills: [{ dueDate: "2026-11-03", totalAmount: 100 }],
    transactions: [card("2026-12", 300), card("2026-12", 200, { n: 1, of: 3, d: "Loja B 1/3" }), card("2026-12", -150, { op: "PAGAMENTO_FATURA" }), card("2027-01", 200, { n: 2, of: 3, d: "Loja B 2/3" }), card("2027-02", 200, { n: 3, of: 3, d: "Loja B 3/3" }), card("2026-11", 99)] }] }] };
  const rules = { entities: { me: { banks: ["bank_a"] } } };
  const m = billMonths(snap, rules, "me", "2026-11-24");
  assert.deepEqual(m.map((x) => x.month), ["2026-12", "2027-01", "2027-02"]);
  assert.equal(m[0].open, true);
  assert.equal(m[0].charges, 500);
  assert.equal(m[0].early, 50); // paid 150 this month, 100 of it was the previous bill
  assert.equal(m[0].amount, 450);
  assert.equal(m[0].rows.length, 2); // the payment is not a line
  assert.deepEqual(m[1].rows.map((r) => [r.name, r.n, r.of]), [["Loja B", 2, 3]]);
  assert.equal(m[2].amount, 200);
});

test("a purchase in another currency counts what the card charged in reais; the original is kept", async () => {
  const { inAccountCurrency } = await import("../src/lib/model.js");
  const [usd, brl, wise] = inAccountCurrency([
    { id: "a", amount: 266.62, currencyCode: "USD", amountInAccountCurrency: 1402.55 },
    { id: "b", amount: -49.09, currencyCode: "BRL", amountInAccountCurrency: null },
    { id: "c", amount: -10, currencyCode: "USD", amountInAccountCurrency: 55 },
  ], { currencyCode: "BRL" });
  assert.equal(usd.amount, 1402.55);
  assert.deepEqual(usd.foreign, { amount: 266.62, currency: "USD" });
  assert.equal(brl.amount, -49.09);
  assert.equal(wise.amount, -55); // a credit stays a credit
  assert.equal(inAccountCurrency([{ amount: 20, currencyCode: "USD", amountInAccountCurrency: 20 }], { currencyCode: "USD" })[0].foreign, undefined);
});

test("holdings: Nubank's caixinhas stay positions of the reserve bank, not daily-liquidity rows", () => {
  const nu = { label: "nubank", item: { status: "UPDATED" }, accounts: [{ id: "n", type: "BANK", balance: 0, transactions: [] }],
    investments: [{ status: "ACTIVE", type: "FIXED_INCOME", subtype: "CDB", issuer: "NU FINANCEIRA S.A.", balance: 500, rateType: "CDI", rate: 100, dueDate: "2028-12-03T00:00:00Z", gracePeriodDate: "2026-12-04T00:00:00Z" }] };
  const h = holdings(slim({ at: "", items: [nu] }), { entities: { me: { banks: ["nubank"] } } }, "me");
  assert.equal(h.banks[0].count, 1);
  assert.deepEqual(h.banks[0].reserved, []);
});
