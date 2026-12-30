// The view: everything the screens show, derived from the vault's data once per data change. Pure (no DOM), so the
// screens can be rendered against it in tests.
import { compileRules } from "./categorize.js";
import { spendRows, incomeRows, leftover, salaryForecast, monthView, byMonth, sum, monthRange, cardCycles, BANK_CODES, DEFAULT_TARGET, clusterTrends, limitsOf } from "./spend.js";
import { holdings, cards, maturities as maturityLadder, fgc, primaryEntity, alerts, installmentsAhead, billMonths, itemStatus } from "./model.js";
import { daysBetween, localToday } from "./format.js";
import { agenda, cashOf } from "./agenda.js";
import { listsOf } from "./lists.js";
import { closing, period } from "./closing.js";
import { projectsView } from "./projects.js";
import { pace, paceCurve, weekBudget } from "./pace.js";
import { recurring, subscriptions } from "./recurring.js";
import { income as investIncome, mergeLog, monthlyHistory, maturityEarnings } from "./income.js";

export function buildView(data, today) {
  const rules = data.rules;
  const compiled = compileRules(rules, data.userOverrides || {});
  const snap = data.snapshot;
  const s = data.settings || {};
  const me = primaryEntity(rules);
  const lists = listsOf(data);
  const cycles = s.monthMode === "calendar" ? null : cardCycles(snap, { rules, entity: me });
  const rows = spendRows(snap, { rules, compiled, entity: me, today, cycles });
  const mine = holdings(snap, rules, me);
  const month = monthView(rows, { today, target: s.target ?? DEFAULT_TARGET, limits: limitsOf(rules, s), cycles });
  const m = byMonth(rows, "cluster", null, cycles ? "cyc" : "m");
  const last12 = monthRange(month.history[0].month, month.history.at(-2).month);
  const last3 = last12.slice(-3);
  const avg3 = last3.reduce((a, k) => a + sum(m[k]), 0) / (last3.length || 1);
  const avgN = last12.length;
  const avg12 = last12.reduce((a, k) => a + sum(m[k]), 0) / (avgN || 1);
  const income = incomeRows(snap, { rules, compiled, entity: me, today, cycles });
  const key = cycles ? "cyc" : "m";
  // Months with income data only: before Pluggy's first month there is none (the bill history has spending only).
  const firstIncome = income.reduce((a, r) => (r[key] && r[key] < a ? r[key] : a), "9999");
  const pastLeft = leftover(income, rows, last12.filter((k) => k > firstIncome), key);
  const avg = (f) => pastLeft.reduce((a, r) => a + r[f], 0) / (pastLeft.length || 1);
  const salaryFrom = [...new Set(income.filter((r) => r.kind === "salary").map((r) => BANK_CODES[r.from] || `banco ${r.from}`))];
  const left = { now: leftover(income, rows, [month.month], key)[0], n: pastLeft.length, avg: { left: avg("regular"), salary: avg("salary"), other: avg("other"), spent: avg("spent"), oneOff: pastLeft.reduce((a, r) => a + r.oneOff, 0) }, history: pastLeft, salaryFrom };
  const trends = clusterTrends(m, last12);
  // The group limits cover card + accounts; the target only the card. What usually leaves the accounts per period
  // (median of the last 12) bridges the two in Ajustes › Metas.
  const acc = byMonth(rows, "cluster", "account", key);
  const accSeries = last12.map((k) => sum(acc[k])).sort((a, b) => a - b), h = accSeries.length >> 1;
  const accountUsual = !accSeries.length ? 0 : Math.round(accSeries.length % 2 ? accSeries[h] : (accSeries[h - 1] + accSeries[h]) / 2);
  // Wealth, maturities and the FGC check cover every connected account, the joint one (Itaú) included. Spending,
  // income and Projeção stay on the owner's accounts: the joint account's flows are the household's, not his.
  const wealth = holdings(snap, rules, null);
  const v = {
    today, rows, mine, wealth, month, avg12, avgN, avg3, left, trends, accountUsual,
    cards: cards(snap, rules, me, today),
    mat: maturityLadder(wealth, today),
    guarantee: fgc(wealth),
    income: investIncome(snap, rules, snap.cdi?.daily ?? null),
    ipca: snap.ipca || null,
    daysTo: (iso) => daysBetween(today, iso),
  };
  for (const r of v.mat.rows) r.earn = maturityEarnings(r, today, snap.cdi?.daily ?? null);
  v.installments = installmentsAhead(snap, rules, me, today);
  v.bills = billMonths(snap, rules, me, today);
  v.projects = projectsView(snap, rules, me, v.cards, today, snap.fx || {});
  v.history = monthlyHistory(mergeLog(rules?.invHistory, data.invLog), Object.fromEntries(v.income.banks.map((b) => [b.label, b.net])));
  v.alerts = alerts(v, { idleCash: s.idleCash ?? 5000, cdbMin: s.cdbMin ?? 110 });
  const pOpts = { rows, income, cycles, target: s.target ?? DEFAULT_TARGET, limits: limitsOf(rules, s), log: mergeLog(rules?.invHistory, data.invLog), own: mine.banks.map((b) => b.label) };
  v.closing = closing({ ...pOpts, month, bills: v.bills, today });
  // Gastos › Histórico: every past period on the chart, summarised like the month-end one.
  v.periods = Object.fromEntries((month.long || month.history).filter((h) => h.month !== month.month).map((h) => [h.month, { ...period(h.month, pOpts), cardOnly: Boolean(h.cardOnly) }]));
  v.pace = pace(month, { rows, cycles, monthly: lists.monthly, renewals: lists.renewals, snapshot: snap, records: data.decisions, today });
  v.curve = paceCurve(month, { rows, cycles, today });
  // The last day the card's bank has sent data for: after it the curve is flat for lack of data, not of spending.
  const cardBank = v.cards.find((c) => c.exact)?.bank, seen = itemStatus(snap).find((x) => x.label === cardBank)?.collected;
  v.cardDataTo = seen ? localToday(new Date(seen)) : null;
  v.week = weekBudget(month, v.pace, rows, { today, cycles });
  // hiddenSubs: what was hidden in Gastos › Assinaturas, before that screen joined Ajustes › Contas (0.49.0).
  const ignored = [...(data.ignoredRecurring || []), ...(data.hiddenSubs || [])];
  v.recurring = recurring(rows, { lists, ignored, today });
  v.subscriptions = subscriptions(rows, { lists, ignored, today });
  v.cash = cashOf(mine, { earmark: s.billReserve || 0 });
  v.agenda = agenda({ cards: v.cards, bills: v.bills, mat: v.mat, salary: salaryForecast(income, { today, days: 90, plan: rules.projection?.salary }), monthly: lists.monthly, renewals: lists.renewals, snapshot: snap, records: data.decisions, cash: v.cash, today, days: 90 });
  v.timeline = v.agenda.filter((e) => e.late || daysBetween(today, e.date) <= 30);
  return v;
}
