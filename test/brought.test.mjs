// Installments brought forward: what the bank did against what Pluggy shows of it (src/lib/cardtx.js bringForward).
import test from "node:test";
import assert from "node:assert/strict";
import { slim, cards, installmentsAhead } from "../src/lib/model.js";
import { spendRows, cardCycles } from "../src/lib/spend.js";
import { compileRules } from "../src/lib/categorize.js";

const today = "2026-12-20";
const inst = (n, date, f, amount = 100, desc = "Loja Viagem", bought = "2026-11-27", of = 4) => ({ id: `${desc}${n}`, date: `${date}T12:00:00Z`, amount, description: desc, status: "PENDING", creditCardMetadata: { billForecastDate: f, paymentType: "INSTALLMENT", installmentNumber: n, totalInstallments: of, purchaseDate: bought } });
const plan = () => [inst(1, "2026-11-27", "2027-01"), inst(2, "2026-12-27", "2027-02"), inst(3, "2027-01-27", "2027-03"), inst(4, "2027-02-27", "2027-04")];
const off = (d, amount) => ({ id: `d${d}`, date: `${d}T12:00:00Z`, amount: -amount, description: "Desconto Antecipação ", operationType: "OPERACOES_CREDITO", creditCardMetadata: { billForecastDate: "2027-01", paymentType: "SINGLE" } });
const pay = (d, amount) => ({ id: `p${d}${amount}`, date: `${d}T12:00:00Z`, amount: -amount, description: "Pagamento recebido", operationType: "PAGAMENTO_FATURA", creditCardMetadata: { billForecastDate: "2027-01", paymentType: "SINGLE" } });
const buy = { id: "b", date: "2026-12-05T12:00:00Z", amount: 500, description: "Mercado", creditCardMetadata: { billForecastDate: "2027-01", paymentType: "SINGLE" } };
const rules = { entities: { me: { banks: ["nubank"] } }, overrides: {}, learned: {} };
const bills = [["2026-10-26", "2026-11-03"], ["2026-11-26", "2026-12-03"]].map(([c, d]) => ({ billClosingDate: c, dueDate: d, totalAmount: 900 }));
function run(tx) {
  const snap = slim({ at: "", items: [{ label: "nubank", item: {}, investments: [], accounts: [{ id: "c", type: "CREDIT", balance: 0, creditData: { balanceDueDate: "2027-01-03" }, bills, transactions: [pay("2026-11-26", 900), buy, ...tx] }] }] });
  const cycles = cardCycles(snap, { rules, entity: "me" });
  const rows = spendRows(snap, { rules, compiled: compileRules(rules), entity: "me", today, cycles });
  const by = {}; for (const r of rows) by[r.cyc] = (by[r.cyc] || 0) + r.amt;
  const [c] = cards(snap, rules, "me", today);
  return { bill: c.bill, brought: c.brought, by, ahead: installmentsAhead(snap, rules, "me", today).total };
}

test("without anticipation nothing changes", () => {
  assert.deepEqual(run(plan()), { bill: 600, brought: undefined, by: { "2026-12": 600 }, ahead: 300 });
});

test("the installment the bank already moved: on the bill, outside the cycle's spending", () => {
  const tx = plan(); tx[1] = inst(2, "2026-12-10", "2027-01");
  // 100 − 4 = 96, paid on the spot: the bill to pay is still the 600 of the cycle.
  assert.deepEqual(run([...tx, off("2026-12-10", 4), pay("2026-12-10", 96)]), { bill: 600, brought: 96, by: { "2026-12": 600, "2027-01": 96 }, ahead: 200 });
});

test("not moved yet: the one plan whose next installments make the payment (rounded up) is moved", () => {
  const r = run([...plan(), off("2026-12-10", 4.6), pay("2026-12-10", 96)]);
  assert.ok(Math.abs(r.bill - 599.4) < 0.001);
  assert.equal(r.ahead, 200);
  assert.equal(r.by["2026-12"], 600);
  const two = run([...plan(), off("2026-12-10", 10), pay("2026-12-10", 190)]);
  assert.equal(two.bill, 600);
  assert.equal(two.ahead, 100);
});

test("two plans fit, or none: the amount paid goes on the bill as one line, the bill to pay is still right", () => {
  const other = [inst(1, "2026-11-28", "2027-01", 100, "Loja Dois", "2026-11-28"), inst(2, "2026-12-28", "2027-02", 100, "Loja Dois", "2026-11-28")];
  const r = run([...plan(), ...other, off("2026-12-10", 4), pay("2026-12-10", 96)]);
  assert.equal(r.bill, 700);
  assert.equal(r.brought, 96);
  assert.equal(r.by["2026-12"], 700);
  assert.equal(run([...plan(), off("2026-12-10", 4), pay("2026-12-10", 333)]).bill, 600);
});

test("a payment with no discount is an early payment of this bill, as before", () => {
  assert.equal(run([...plan(), pay("2026-12-10", 96)]).bill, 504);
});
