import { test } from "node:test";
import assert from "node:assert/strict";
import { subscriptions } from "../src/lib/recurring.js";
import { render as contas } from "../src/screens/settings/bills.js";

const today = "2026-11-27";
const charge = (d, desc, amt, src = "card", cluster = "serv") => ({ d, desc, amt, src, cluster, cat: "Services" });
// Ajustes › Contas with these lists.
const render = (subscriptions, lists = {}, recurring = []) => contas({ subscriptions, recurring }, { data: { lists } });
const rows = ["2026-08-12", "2026-09-12", "2026-10-12", "2026-11-12"].flatMap((d) => [charge(d, "Plano Streaming", 39.9), charge(d.replace(/12$/, "05"), "Clube Socio", 100, "card", "leis")]);

test("found charges, a renewal with no charge (yearly) and a conta paid by boleto add up per month and per year", () => {
  const lists = {
    renewals: [{ name: "Clube Socio", date: "2027-01-05", every: "month" }, { name: "Seguro Anual", date: "2026-12-20", amount: 1200, every: "year" }],
    monthly: [{ name: "Internet", day: 10, amount: 100, match: ["NET SERV"] }, { name: "Plano Streaming", day: 12, amount: 39.9, match: ["Plano Streaming"] }],
  };
  const s = subscriptions(rows, { lists, today });
  assert.deepEqual(s.monthly.map((m) => [m.name, m.src]), [["Clube Socio", "card"], ["Internet", "list"], ["Plano Streaming", "card"]]);
  assert.equal(s.monthly[0].renews, "2027-01-05");
  assert.deepEqual(s.yearly.map((y) => [y.name, y.days]), [["Seguro Anual", 23]]);
  assert.equal(Math.round(s.perMonth * 100) / 100, 100 + 100 + 39.9 + 100);
  assert.equal(Math.round(s.perYear), Math.round((339.9) * 12));
  const html = render(s, lists);
  assert.match(html, /<b>Seguro Anual<\/b> <span class="chip bad">em 23 d<\/span>/);
  assert.match(html, /<b>R\$ 1\.200,00<\/b><small>R\$ 100\/mês<\/small>/);
  assert.match(html, /R\$ 340<\/span><span class="muted">por mês/);
});

test("nothing recurring: no total card", () => {
  assert.doesNotMatch(render(subscriptions([], { lists: {}, today })), /Assinaturas e mensalidades/);
});

test("names read like a person's; an ignored charge leaves the total, one on a list cannot be ignored", async () => {
  const { niceName } = await import("../src/lib/recurring.js");
  assert.deepEqual(["Op P*fatura Op", "Milhas Clube Milhas", "Google Youtube", "Google One"].map(niceName), ["Op", "Clube Milhas", "YouTube", "Google One"]);
  const key = "card:plano streaming";
  const s = subscriptions(rows, { lists: {}, today, ignored: [key] });
  assert.deepEqual(s.monthly.map((m) => [m.name, m.ref]), [["Clube Socio", "found"]]);
  assert.equal(s.perMonth, 100);
  const lists = { monthly: [{ name: "Streaming", day: 12, amount: 39.9, match: ["Plano Streaming"] }] };
  assert.equal(subscriptions(rows, { lists, today, ignored: [key] }).monthly.find((m) => m.ref === "monthly:0").amount, 39.9);
});

test("one charge counts once: a renamed merchant matched by price, and a conta that is also a renewal", () => {
  const renamed = [["2026-09-27", "Lojax G1sk"], ["2026-10-27", "Lojax One"], ["2026-11-26", "Lojax Lojax*One"]].map(([d, n]) => charge(d, n, 9.99));
  const one = { monthly: [{ name: "Lojax One", day: 27, amount: 9.99, match: ["Lojax One 2"], card: true }] };
  const s = subscriptions(renamed, { lists: one, today });
  assert.deepEqual(s.monthly.map((m) => [m.ref, m.amount]), [["monthly:0", 9.99]]);
  assert.equal(s.perMonth, 9.99);
  const both = { monthly: [{ name: "Clube", day: 5, amount: 100, match: ["Clube Socio"] }], renewals: [{ name: "Clube Socio", date: "2027-01-05", amount: 100, every: "month" }] };
  assert.equal(subscriptions(rows.filter((r) => r.desc === "Clube Socio"), { lists: both, today }).perMonth, 100);
});

test("a row shows the last charge, not the listed amount, so the rows add up to the total", () => {
  const lists = { monthly: [{ name: "Streaming", day: 12, amount: 42, match: ["Plano Streaming"], card: true }] };
  const html = render(subscriptions(rows, { lists, today }), lists);
  assert.match(html, /<b>R\$ 39,90<\/b><small>R\$ 479\/ano<\/small>/);
  assert.doesNotMatch(html, /42,00/);
});

test("a fixed price that goes up is a raise: a chip on the row and one Telegram warning in that cycle", async () => {
  const { cycleWarnings, newWarnings } = await import("../src/lib/warnings.js");
  const plan = ["2026-08-24", "2026-09-24", "2026-10-24"].map((d) => charge(d, "Socio Clube", 259.9, "card", "leis")).concat(charge("2026-11-24", "Socio Clube", 289.9, "card", "leis"));
  const s = subscriptions(plan, { lists: {}, today });
  assert.deepEqual(s.monthly[0].raise, { from: 259.9, to: 289.9, since: "2026-11-24" });
  assert.match(render(s, {}, [{ ...s.monthly[0], n: 4 }]), /▲ \+R\$ 30,00 desde 24\/11/);
  const v = { today, month: { month: "2026-12", start: "2026-11-26", daysLeft: 29, clusters: [] }, subscriptions: s };
  assert.equal(cycleWarnings(v).items.length, 0); // charged before this cycle began
  const w = cycleWarnings({ ...v, month: { ...v.month, start: "2026-11-20" } });
  const [msg] = newWarnings({}, w, today);
  assert.match(msg, /Socio Clube ficou mais caro<\/b>\nR\$ 259,90 → <b>R\$ 289,90<\/b> · \+R\$ 30,00 \(12%\)\ncobrado em 24\/11 · R\$ 360 a mais por ano/);
  // a bill that varies a little every month is not a raise; nor is a jump past 50 %
  const varying = [["2026-08-05", 61.2], ["2026-09-05", 69.8], ["2026-10-05", 66.4], ["2026-11-05", 72.1]].map(([d, a]) => charge(d, "Op Fatura", a, "card", "bills"));
  assert.equal(subscriptions(varying, { lists: {}, today }).monthly.find((m) => m.raise), undefined);
  const big = plan.slice(0, 3).concat(charge("2026-11-24", "Socio Clube", 500, "card", "leis"));
  assert.equal(subscriptions(big, { lists: {}, today }).monthly.length, 0);
});

test("a charge that changes its name but keeps its price and day is still one subscription", () => {
  const xs = [charge("2026-09-20", "Streamco.Com", 20.9), charge("2026-10-20", "Streamco.Com", 20.9), charge("2026-11-20", "Streamco Entretenimento", 20.9),
    charge("2026-10-03", "Padaria Boa", 15), charge("2026-11-03", "Padaria Nova", 15)];
  const s = subscriptions(xs, { lists: {}, today });
  assert.deepEqual(s.monthly.map((m) => [m.name, m.amount]), [["Streamco", 20.9]]);
});
