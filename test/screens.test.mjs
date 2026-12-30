// Every tab's sub-tabs render against a fictional snapshot without throwing: catches a screen module that uses a helper
// it never imported (only fails at render time, never at parse time). The bind() side needs a DOM and is covered by the
// browser end-to-end run.
import test from "node:test";
import assert from "node:assert/strict";
import { buildView } from "../src/lib/view.js";
import { screen as home } from "../src/screens/home/index.js";
import { screen as spend } from "../src/screens/spend/index.js";
import { screen as investments } from "../src/screens/investments/index.js";
import { screen as projection } from "../src/screens/projection/index.js";
import { screen as settings } from "../src/screens/settings/index.js";

const today = "2026-11-24";
const tx = (id, date, amount, description, extra = {}) => ({ id, date, amount, description, operationType: extra.op, category: extra.cat || "Restaurants", status: "POSTED", ...(extra.card && { card: extra.card }) });
const charge = (id, date, amount, bill, desc, n, of) => tx(id, date, amount, desc, { card: { billForecastDate: `${bill}-03`, paymentType: n ? "INSTALLMENT" : "SINGLE", installmentNumber: n, totalInstallments: of, purchaseDate: date } });
const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const next = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const cardTx = months.flatMap((m, i) => [charge(`c${i}a`, `${m}-10`, 300 + i * 10, next(m, 1), "Restaurante Teste"), charge(`c${i}b`, `${m}-12`, 120, next(m, 1), "Mercado Teste")])
  .concat([charge("p1", "2026-11-07", 90, "2026-12", "Loja Parcelada 1/3", 1, 3), charge("p2", "2026-11-07", 90, "2027-01", "Loja Parcelada 2/3", 2, 3), charge("p3", "2026-11-07", 90, "2027-02", "Loja Parcelada 3/3", 3, 3)]);
const bankTx = months.flatMap((m, i) => [tx(`s${i}`, `${m}-05`, 900, "Transferência recebida", { cat: "Same person transfer" }), tx(`d${i}`, `${m}-15`, -80, "Conta de luz", { cat: "Electricity" })]);
const inv = (id, issuer, balance, orig, due, extra = {}) => ({ id, name: issuer, issuer, type: "FIXED_INCOME", subtype: "CDB", status: "ACTIVE", balance, amountOriginal: orig, rate: 110, rateType: "CDI", dueDate: due, purchaseDate: "2025-06-01", taxes: (balance - orig) * 0.2, quantity: 1, ...extra });
const snapshot = {
  at: `${today}T10:00:00Z`,
  cdi: { daily: 0.05, date: today },
  items: [
    { label: "nubank", item: { status: "UPDATED", consentExpiresAt: "2027-11-05", resourcesCollectedAt: `${today}T09:00:00Z` }, accounts: [
      { id: "card", type: "CREDIT", balance: 1200, currencyCode: "BRL", credit: { balanceDueDate: "2026-12-03", creditLimit: 5000 }, bills: [{ dueDate: "2026-11-03", totalAmount: 400 }], transactions: cardTx },
      { id: "acc", type: "BANK", balance: 1500, currencyCode: "BRL", reserved: [], transactions: bankTx },
    ], investments: [inv("n1", "Emissor A", 1100, 1000, "2028-06-01")] },
    { label: "xp", item: { status: "UPDATED", consentExpiresAt: "2027-11-06" }, accounts: [{ id: "x", type: "BANK", balance: 20, currencyCode: "BRL", reserved: [], transactions: [] }],
      investments: [inv("x1", "Emissor B", 2000, 1800, "2026-12-01"), inv("x2", "Emissor C", 3000, 2900, "2027-09-01"), inv("x3", "Emissor D", 4000, 4000, "2029-01-01", { subtype: "LCA", taxes: 0 })] },
    { label: "itau", item: { status: "UPDATED", consentExpiresAt: "2027-11-06" }, accounts: [{ id: "i", type: "BANK", balance: 9000, currencyCode: "BRL", reserved: [], transactions: [] }],
      investments: [inv("i1", "Emissor E", 5000, 5000, "2027-11-22", { subtype: "LCA", taxes: 0 })] },
  ],
};
const p = { salary: [{ from: "2020-01", net: 1000 }], thirteenth: { months: [11, 12], share: 0.5 }, vacation: { month: 1, amount: 300, from_year: 2031 }, cdi: { 2026: 14, 2027: 13, 2028: 12 }, cdi_pct: 110, ir: 15, from: "2026-11-06" };
const rules = {
  renewals: [{ name: "Plano Teste", date: "2027-03-01", amount: 20, every: "month" }],
  format: "cofre-rules", v: 1, entities: { me: { banks: ["nubank", "xp"] }, mom: { banks: ["itau"] } }, entity_rules: {}, desc_rules: [], overrides: {}, learned: {}, projection: p,
  wealth: [{ d: "2026-11-06", banks: { nubank: 2500, xp: 9000 } }],
  invHistory: [{ v: 2, d: "2026-11-06", p: { n1: [1090, 1000, 1, "nubank"], x1: [1990, 1800, 1, "xp"], x2: [2990, 2900, 1, "xp"], x3: [3990, 4000, 1, "xp"], i1: [4990, 5000, 1, "itau"] } }],
};
const data = { v: 1, settings: { target: 700 }, credentials: { clientId: "id", clientSecret: "s", items: [{ label: "nubank", id: "0".repeat(36) }] }, rules, snapshot, userOverrides: {}, decisions: { "idle:itau": { status: "done", at: "2026-11-20", d: { id: "idle:itau", kind: "idle", title: "Investir o parado no Itaú", amount: 4000, bank: "itau", due: "2026-11-20" } } },
  invLog: [{ v: 2, d: today, p: { n1: [1100, 1000, 1, "nubank"], x1: [2000, 1800, 1, "xp"], x2: [3000, 2900, 1, "xp"], x3: [4000, 4000, 1, "xp"], i1: [5000, 5000, 1, "itau"] } }] };
let view = null;
const ctx = { data, version: "test", progress: "", busy: false, bio: { available: false, enrolled: false }, view: () => (view ||= buildView(data, today)), sub: (tab, ids) => ids[0] };

test("the view builds from the fixture", () => {
  const v = ctx.view();
  assert.ok(v.month && v.wealth.total > 0 && v.income.own.n === 4 && v.bills.length === 3 && v.history.length === 1);
});

test("Início › Resumo links into the sub-tabs; Decisões lists what is open and what was decided", () => {
  const t = home.context(ctx);
  const html = home.subs.find((x) => x.id === "summary").render(t, ctx);
  for (const go of ["spend:cycle", "investments:wallet", "home:agenda", "home:decisions"]) assert.match(html, new RegExp(`data-go="${go}"`));
  const dec = home.subs.find((x) => x.id === "decisions");
  assert.match(dec.label(t), /^Decisões · \d+$/);
  const page = dec.render(t, ctx);
  assert.match(page, /data-act="done"/);
  assert.match(page, /Decididas/);
  assert.match(page, /Próximas/);
});

for (const s of [home, spend, investments, projection, settings]) {
  test(`${s.title}: every sub-tab renders`, () => {
    const t = s.context(ctx);
    for (const sub of s.subs) {
      assert.ok(sub.id && sub.label, `${s.tab}: a sub-tab without id/label`);
      const html = sub.render(t, ctx);
      assert.equal(typeof html, "string", `${s.tab}/${sub.id}`);
      assert.ok(html.length > 50, `${s.tab}/${sub.id} rendered almost nothing`);
    }
  });
}

test("Fatura: only the open bill, with a way to Parcelas; Parcelas: one bar per later bill, a tapped one lists its lines", () => {
  const t = spend.context(ctx), bills = spend.subs.find((x) => x.id === "bills"), ahead = spend.subs.find((x) => x.id === "installments");
  const open = bills.render(t, ctx);
  assert.match(open, /Fatura de dez\/26/);
  assert.doesNotMatch(open, /data-bm=/);
  assert.match(open, /data-go="spend:installments"[\s\S]*R\$ 180<\/b> já parcelado nas próximas/);
  const first = ahead.render(t, ctx);
  assert.deepEqual([...first.matchAll(/data-bm="([^"]+)" class="(sel)?"/g)].map((m) => [m[1], m[2]]), [["2027-01", "sel"], ["2027-02", undefined]]);
  assert.match(first, /<span class="pl">2\/3<\/span>/);
  assert.doesNotMatch(first, /Restaurante Teste/);
  const pane = {};
  ahead.bind(pane, t, ctx, { repaint() {} });
  pane.onclick({ target: { closest: (sel) => (sel === "[data-bm]" ? { dataset: { bm: "2027-02" } } : null) } });
  assert.match(ahead.render(t, ctx), /Fatura de fev\/27/);
  ahead.enter();
  assert.match(ahead.render(t, ctx), /Fatura de jan\/27/);
  assert.match(ahead.render({ ...t, bills: t.bills.filter((m) => m.open) }, ctx), /Nada parcelado/);
});

test("Gastos has six pills; Buscar has none and opens from the title bar", async () => {
  const { subTabs } = await import("../src/ui/tabbed.js");
  const pills = [...subTabs(spend.subs, "cycle", {}).matchAll(/data-sub="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(pills, ["cycle", "groups", "bills", "installments", "trips", "history"]);
  assert.match(spend.head(ctx), /class="icon-btn" data-sub="search"/);
  assert.match(spend.head({ ...ctx, sub: () => "search" }), /class="icon-btn on" data-sub="search"/);
});

test("Ciclo: the curve ends today on the cycle's spending, dashed after the bank's last data", () => {
  const t = spend.context(ctx), cycle = spend.subs.find((x) => x.id === "cycle");
  const last = t.curve.filter((c) => c.spent != null).at(-1);
  assert.equal(last.d, today);
  assert.equal(last.spent, t.month.spent);
  assert.equal(last.usual, t.pace.expected);
  assert.equal(t.cardDataTo, today);
  assert.doesNotMatch(cycle.render(t, ctx), /stroke-dasharray="3 4"/);
  assert.match(cycle.render({ ...t, cardDataTo: "2026-11-20" }, ctx), /stroke-dasharray="3 4"/);
});

test("Agenda: card bills (open and installments ahead), contas do mês with paid/late, renewals; 30 or 90 days", async () => {
  const { agenda, agendaTotals } = await import("../src/lib/agenda.js");
  const v = ctx.view();
  const monthly = [{ name: "Conta A", day: 10, amount: 200 }, { name: "Conta B", day: 20, amount: 70, match: ["Mercado Teste"] }];
  const list = agenda({ ...v, cards: v.cards, bills: v.bills, mat: v.mat, monthly, renewals: [{ name: "Plano Teste", date: "2027-01-15", amount: 20 }], snapshot: data.snapshot, today, days: 90 });
  const kinds = list.map((e) => `${e.kind}:${e.date}`);
  assert.ok(kinds.includes("bill:2026-12-03"));
  assert.ok(list.some((e) => e.kind === "bill" && e.partial && e.date.startsWith("2027-01")), "installments ahead, on the card's due day");
  assert.ok(kinds.includes("monthly:2026-12-10"));
  assert.ok(list.some((e) => e.kind === "renewal"));
  const t = agendaTotals(list.filter((e) => e.date <= "2026-12-24"));
  assert.ok(t.out >= 560 + 200);
  const home = await import("../src/screens/home/index.js");
  const html = home.screen.subs.find((x) => x.id === "agenda").render(home.screen.context(ctx), ctx);
  assert.match(html, /A pagar/);
  assert.match(html, /Dezembro/);
  assert.match(home.screen.subs.find((x) => x.id === "summary").render(home.screen.context(ctx), ctx), /data-go="home:agenda"/);
});

test("Rendimentos opens on the measured month, the joint account counted with the others; a tapped month replaces it", () => {
  const sub = investments.subs.find((x) => x.id === "income"), t = investments.context(ctx);
  const html = sub.render(t, ctx);
  assert.ok(html.indexOf("Novembro, até agora") >= 0 && html.indexOf("Novembro, até agora") < html.indexOf("No ritmo de hoje"));
  assert.match(html, /conjunta/);
  const total = Object.values(t.history[0].banks).reduce((a, b) => a + b.measured, 0);
  assert.match(html, new RegExp(`<span class="big">R\\$ ${Math.round(total)}</span>`));
  const two = { ...t, history: [{ ...t.history[0], month: "2026-10", partial: true, banks: { xp: { measured: 77, estimated: null } } }, { ...t.history[0], partial: false }] };
  const pane = {};
  sub.bind(pane, two, ctx, { repaint() {} });
  pane.onclick({ target: { closest: () => ({ dataset: { im: "2026-10" } }) } });
  const oct = sub.render(two, ctx);
  assert.match(oct, /<span class="big">R\$ 77<\/span>/);
  assert.match(oct, /sem comparação neste mês/);
  assert.doesNotMatch(oct, /do esperado/);
  sub.enter();
  assert.match(sub.render(two, ctx), /Novembro, até agora/);
});

test("Rendimentos: the ratio to the expected leaves out a bank with no estimate, and names it", async () => {
  const { monthTotals } = await import("../src/screens/investments/income.js");
  const s = monthTotals({ banks: { xp: { measured: 90, estimated: 100 }, itau: { measured: 50, estimated: null } } });
  assert.deepEqual(s, { measured: 140, ratio: 0.9, without: ["itau"] });
});

test("Carteira: every title is counted, daily-liquidity ones too, and they add up by issuer", async () => {
  const { byIssuer, showBank } = await import("../src/screens/investments/wallet.js");
  const sub = investments.subs.find((x) => x.id === "wallet"), t = investments.context(ctx);
  const daily = { issuer: "Emissor E", balance: 700, cdi: 100, rate: "100% CDI", due: "2031-10-28", liquid: true };
  const banks = t.wealth.banks.map((b) => (b.label === "itau" ? { ...b, positions: [...b.positions, daily] } : b));
  const html = sub.render({ ...t, wealth: { ...t.wealth, banks } }, ctx);
  const row = html.slice(html.indexOf('data-bank="itau"'));
  assert.match(row.slice(0, 400), /2 títulos/);
  const [e] = byIssuer(banks.find((b) => b.label === "itau"));
  assert.deepEqual([e.n, e.sum, e.due, e.rate], [2, 5700, "2027-11-22", "100 a 110% CDI"]);
  assert.equal(byIssuer(banks.find((b) => b.label === "nubank"))[0].due, null);
  showBank("xp");
  assert.match(sub.render(t, ctx), /data-bank="xp" open/);
  showBank(null);
});

test("Carteira: crypto, foreign and near-empty banks keep a line", () => {
  const sub = investments.subs.find((x) => x.id === "wallet"), t = investments.context(ctx);
  const bank = (label, name, total, extra = {}) => ({ label, name, total, invested: 0, checking: total, household: 0, crypto: 0, positions: [], foreign: [], reserved: [], ...extra });
  const html = sub.render({ ...t, wealth: { ...t.wealth, banks: [...t.wealth.banks, bank("binance", "Binance", 900, { crypto: 900 }), bank("neon", "Neon", 0.5), bank("wise", "Wise", 0, { foreign: [{ currency: "USD", amount: 12.5, brl: null }] })] } }, ctx);
  assert.match(html, /<b>Binance<\/b><small>Spot e Earn flexível/);
  assert.match(html, /Menos de R\$ 10: Neon R\$ 0,50</);
  assert.match(html, /USD 12,50 · sem cotação/);
});

test("Regras: the concentration comes first, the FGC warns past the limit, the calculator answers", async () => {
  const { verdict } = await import("../src/screens/investments/rules.js");
  const sub = investments.subs.find((x) => x.id === "rules"), t = investments.context(ctx);
  const html = sub.render({ ...t, mat: { ...t.mat, conc: [{ issuer: "Emissor B", bank: "xp", share: 0.5, joint: false }] }, guarantee: { limit: 250000, issuers: [{ issuer: "Emissor B", amount: 260000, share: 1.04, over: true, banks: ["xp"], joint: false }] } }, ctx);
  assert.ok(html.indexOf("Emissor B é 50%") < html.indexOf("Para reinvestir"));
  assert.match(html, /10,0 mil acima: mova para outro emissor/);
  assert.match(verdict(0.1365, { cdb: 2, h: 2, lca: 88 }), /CDB ganha.*91,8%/);
  assert.match(verdict(0.1365, { cdb: 2, h: 0, lca: 95 }), /LCA ganha.*exige 9 meses/);
});

test("the receita of a maturity: Próximos 30 dias, Vencimentos and the decision card", () => {
  const t = home.context(ctx);
  assert.match(home.subs.find((x) => x.id === "summary").render(t, ctx), /\+ R\$ 200 de receita · aplicou R\$ 1\.800/);
  assert.match(home.subs.find((x) => x.id === "decisions").render(t, ctx), /Rendeu \+ R\$ 200 líquidos<\/b><\/span> sobre R\$ 1\.800 aplicados em 01\/06\/25/);
  const mat = investments.context(ctx).mat.rows.find((r) => r.issuer === "Emissor B");
  assert.equal(mat.earn.gain, 200);
  assert.equal(mat.earn.tax, 40);
  assert.ok(mat.earn.est, "a CDI bond with today's CDI gets the estimate");
});

test("Carteira: last year's 31/12 balances until December; this year's from December on", async () => {
  const { keepYearEnd } = await import("../src/lib/yearend.js");
  const inc = investments.subs.find((x) => x.id === "wallet");
  const t = investments.context(ctx);
  const yearEnd = keepYearEnd(keepYearEnd({}, data.snapshot, "2025-12-31"), data.snapshot, "2026-11-20");
  const nov = inc.render(t, { ...ctx, data: { ...data, yearEnd } });
  assert.match(nov, /Saldos de 31\/12\/2025/);
  assert.match(nov, /Todos os bancos guardados em 31\/12/);
  const dec = inc.render({ ...t, today: "2026-12-05" }, { ...ctx, data: { ...data, yearEnd } });
  assert.match(dec, /Saldos de 31\/12\/2026/);
  assert.match(dec, /em 20\/11/);
  assert.match(dec, /Atualize o Cofre no dia 31\/12/);
});

test("Gastos › Histórico: one bar per closed period, the latest picked, its groups and largest purchases; no Fechamento on Início", () => {
  const t = spend.context(ctx);
  const html = spend.subs.find((x) => x.id === "history").render(t, ctx);
  const bars = html.match(/data-hm="/g) || [];
  assert.ok(bars.length >= 5);
  assert.match(html, /data-hm="2026-10" class="sel/);
  assert.match(html, /Por grupo/);
  assert.match(html, /Maiores gastos/);
  assert.match(html, /Restaurante Teste/);
  assert.doesNotMatch(home.subs.find((x) => x.id === "summary").render(home.context(ctx), ctx), /Fechamento/);
});

test("Histórico: a group far from its usual gets ▲/▼; a small gap does not", async () => {
  const { vsUsual } = await import("../src/screens/spend/history.js");
  assert.equal(vsUsual(3900, 3000), 900);
  assert.equal(vsUsual(2000, 3000), -1000);
  assert.equal(vsUsual(3100, 3000), null);
  assert.equal(vsUsual(250, 100), 150);
  assert.equal(vsUsual(50, 100), null);
  assert.equal(vsUsual(500, 0), null);
});
test("Projeção: Meta = the card's target plus the usual Pix e conta, to the R$ 100", () => {
  const base = ctx.view();
  const c2 = { ...ctx, data: { ...data, settings: { ...(data.settings || {}), target: 7000 } }, view: () => ({ ...base, accountUsual: 1234 }) };
  const t = projection.context(c2);
  assert.deepEqual([t.cardTarget, t.accountUsual, t.target], [7000, 1234, 8200]);
  if (t.scns.some((x) => x[0] === "meta")) assert.equal(t.scns.find((x) => x[0] === "meta")[2], 8200);
  assert.match(projection.subs.find((x) => x.id === "assumptions").render(t, c2), /meta do cartão R\$ 7\.000 \+ Pix e conta usual R\$ 1\.234/);
});

test("Início › Resumo: Patrimônio by bank comes first; the bills have no card of their own", () => {
  const html = home.subs.find((x) => x.id === "summary").render(home.context(ctx), ctx);
  assert.ok(html.indexOf("Patrimônio") < html.indexOf('data-go="spend:cycle"'));
  assert.deepEqual([...html.matchAll(/data-wb="([^"]+)"/g)].map((m) => m[1]).sort(), ["itau", "nubank", "xp"]);
  assert.match(html, /data-a="eye"/);
  assert.doesNotMatch(html, /Faturas<\/div>/);
  assert.doesNotMatch(html, /− ~/);
});

test("Vencimentos: one list, each due date with its reinvestment plan; no separate plan card", () => {
  const t = investments.context(ctx), sub = investments.subs.find((x) => x.id === "maturities");
  const html = sub.render(t, ctx);
  assert.doesNotMatch(html, /Como reinvestir|Em 12 meses/);
  const list = { innerHTML: "" };
  sub.bind({ querySelector: (q) => (q === "[data-list]" ? list : {}), querySelectorAll: () => [] }, t, ctx);
  const dates = t.mat.rows.filter((r) => r.days >= 0 && r.days <= 365).map((r) => r.due);
  assert.equal((list.innerHTML.match(/class="mv"/g) || []).length, new Set(dates).size);
  assert.equal((list.innerHTML.match(/Reinvestir/g) || []).length, t.lad.plan.length);
  assert.match(list.innerHTML, /Receita líquida/);
});

test("Conexões: Binance is always a row, and its chip says what is missing", () => {
  const sub = settings.subs.find((x) => x.id === "connections");
  const chip = (binance, item) => {
    const d = { ...data, rules: { ...rules, ...(binance && { binance: { key: "k", secret: "s" } }) }, snapshot: { ...snapshot, items: [...snapshot.items, ...(item ? [item] : [])] } };
    const html = sub.render({}, { ...ctx, data: d });
    return html.slice(html.indexOf('data-c="binance"')).match(/<span class="chip \w+">([^<]+)</)[1];
  };
  const read = { label: "binance", item: { lastUpdatedAt: `${today}T10:00:00Z`, status: "UPDATED" }, accounts: [{ type: "CRYPTO", balance: 90 }], investments: [] };
  assert.equal(chip(false), "sem chave");
  assert.equal(chip(true), "pendente");
  assert.equal(chip(true, read), "conectada");
  assert.equal(chip(true, { ...read, stale: true, why: "Binance bloqueou a região desta conexão (451)." }), "região bloqueada");
  assert.equal(chip(true, { label: "binance", error: "Binance recusou a chave: confira" }), "chave recusada");
});

test("Carteira: the Bitcoin card needs the purchase and a price; dollars first, what was paid in view, reais apart", () => {
  const sub = investments.subs.find((x) => x.id === "wallet"), t = investments.context(ctx);
  assert.doesNotMatch(sub.render(t, ctx), /Bitcoin/);
  const days = { btc: [["2026-10-31", 40000], ["2026-11-01", 50000], [today, 55000]], fx: [["2026-10-31", 5], ["2026-11-01", 5], [today, 5.4]] };
  const card = (extra) => sub.render(t, { ...ctx, data: { ...data, rules: { ...rules, btc: { d: "2026-11-01", usdt: 100, btc: 0.002, brl: 5 } }, snapshot: { ...snapshot, items: [...snapshot.items, { label: "binance", accounts: [], investments: [], wallets: [{ name: "BTC", qty: 0.003, brl: 1 }, { name: "LDBTC", qty: 0.001, brl: 1 }] }], btc: { usd: 56000, brl: 5.5, at: `${today}T10:00:00Z`, ...extra } } } });
  const html = card({ days });
  assert.match(html, /<span class="k2">US\$ 112,00<\/span>/);
  assert.match(html, /Sua compra em 01\/11<\/small><b>US\$ 50\.000 por BTC<\/b><span>0,00200 BTC por US\$ 100,00/);
  assert.match(html, /\+ US\$ 12,00/);
  assert.match(html, /passou de \+10%/);
  assert.match(html, /0,00400 BTC na Binance/);
  assert.equal((html.match(/data-chart=/g) || []).length, 2);
  assert.match(card({}), /próxima atualização/); // a snapshot from before the charts
  assert.doesNotMatch(card({ days }) + card({}), /NaN|undefined/);
});

test("0.53.0: the stopped daily run shows on Início only after a sync; the real return; the trip in dollars", () => {
  const sum = home.subs.find((x) => x.id === "summary"), t = home.context(ctx), old = { ...data, watchRun: "2020-01-01T11:00:00Z" };
  assert.match(sum.render(t, { ...ctx, data: old, sync: { at: new Date(), err: null } }), /Aviso diário parado/);
  assert.doesNotMatch(sum.render(t, { ...ctx, data: old, sync: { at: new Date(), err: "sem rede" } }), /Aviso diário parado/);
  assert.doesNotMatch(sum.render(t, { ...ctx, data: old }), /Aviso diário parado/);
  const inc = investments.subs.find((x) => x.id === "income"), it = investments.context(ctx);
  assert.doesNotMatch(inc.render(it, ctx), /Ganho real/);
  assert.match(inc.render({ ...it, ipca: { year: 4.5, month: "2026-10" } }, ctx), /IPCA de 4,50% em 12 meses, até out\/26[\s\S]*Ganho real/);
  const trips = spend.subs.find((x) => x.id === "trips"), p = { id: "t", name: "Viagem Teste", start: "2027-03-01", end: "2027-03-10", card: 0, billed: 0, open: 0, ahead: 0, outside: 0, total: 0, buys: [], extras: [{ name: "Hotel", amount: 200, currency: "USD", brl: 1000 }] };
  const html = trips.render({ projects: [p], today }, ctx);
  assert.match(html, /US\$ 1\.400,00<\/span><span class="muted">para comprar/);
  assert.match(html, /10 dias × US\$ 120/);
  assert.match(trips.render({ projects: [p], today }, { ...ctx, data: { ...data, settings: { tripDaily: { t: 50 } } } }), /10 dias × US\$ 50/);
});
