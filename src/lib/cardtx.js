// Ghost installments that Pluggy keeps after the card issuer changed a plan.
//  1. Anticipation: the brought-forward installment posts again with a new date and the original row stays.
//     Keep the earliest row per (plan, installment number); then trim any number with more copies than the plan has.
//  2. Reversed purchase: a refund of exactly installment 1's amount within 5 days of the purchase cancels the plan.
//     Drop installments ≥ 2 of one copy per refund.

const stem = (d) => d.split("|").at(-1).replace(/\s*\d+\/\d+\s*$/, "").trim().toLowerCase();
const meta = (t) => t.creditCardMetadata || t.card || {};
const REFUND = /estorno/i;
const cents = (n) => Math.round(n * 100);

function planKey(t) {
  const m = meta(t);
  return `${stem(t.description)}|${(m.purchaseDate || "").slice(0, 10)}|${m.totalInstallments}`;
}

export function ghostIds(transactions) {
  const plans = new Map();
  for (const t of transactions) {
    const m = meta(t);
    if (m.paymentType !== "INSTALLMENT" || !m.installmentNumber) continue;
    const k = planKey(t);
    if (!plans.has(k)) plans.set(k, []);
    plans.get(k).push(t);
  }
  const drop = new Set();
  const refunds = transactions.filter((t) => t.amount < 0 && REFUND.test(t.description));
  const usedRefunds = new Set();

  for (const rows of plans.values()) {
    const byNum = new Map();
    for (const t of rows) {
      const n = meta(t).installmentNumber;
      if (!byNum.has(n)) byNum.set(n, []);
      byNum.get(n).push(t);
    }
    // How many purchases share this plan: installment 1 is never brought forward, so its rows count them (two identical
    // tickets bought together = two 1/N rows, both real; the bank bills both plans). Each number keeps that many rows,
    // the earliest first: a brought-forward copy is dated before the original it replaces. Without installment 1 in
    // the data (a plan older than it): only the earliest date of each number, then the fewest rows any number has.
    const kept = (n) => byNum.get(n).filter((t) => !drop.has(t.id));
    const early = (xs) => [...xs].sort((a, b) => a.date.localeCompare(b.date));
    if (byNum.has(1)) {
      const copies = byNum.get(1).length;
      for (const xs of byNum.values()) early(xs).slice(copies).forEach((t) => drop.add(t.id));
    } else {
      for (const xs of byNum.values()) {
        const dates = [...new Set(xs.map((t) => t.date.slice(0, 10)))].sort();
        if (dates.length > 1) for (const t of xs) if (t.date.slice(0, 10) !== dates[0]) drop.add(t.id);
      }
      const fewest = Math.min(...[...byNum.keys()].map((n) => kept(n).length));
      for (const n of byNum.keys()) kept(n).slice(fewest).forEach((t) => drop.add(t.id));
    }
    const copies = Math.min(...[...byNum.keys()].map((n) => kept(n).length));

    // 2. reversed purchase: refunds of installment 1's exact amount, ≤ 5 days after the purchase
    const first = byNum.has(1) ? kept(1) : [];
    if (!first.length) continue;
    const bought = (meta(first[0]).purchaseDate || first[0].date).slice(0, 10);
    const limit = new Date(Date.parse(bought + "T12:00:00Z") + 5 * 864e5).toISOString().slice(0, 10);
    const hits = refunds.filter((r) => !usedRefunds.has(r.id) && cents(-r.amount) === cents(first[0].amount) && r.date.slice(0, 10) >= bought && r.date.slice(0, 10) <= limit);
    const cancelled = Math.min(hits.length, copies);
    hits.slice(0, cancelled).forEach((r) => usedRefunds.add(r.id));
    if (cancelled) for (const n of byNum.keys()) if (n >= 2) kept(n).slice(0, cancelled).forEach((t) => drop.add(t.id));
  }
  return drop;
}

// Pluggy's bill month for installments not yet on a closed bill drifts when one falls on the closing day (Nubank's 26th):
// 2/6 of a purchase made on 26/11 lands in January although the bank puts it in February. Checked against Nubank's own
// future-bill statements: one installment per bill, so installment n sits (n − a) bills after the plan's anchor a,
// the latest installment already on a closed bill (else the plan's first row). Rows on a closed bill stay as they are.
const ym = (iso) => iso.slice(0, 7);
const plusMonths = (m, n) => { const [y, mo] = m.split("-").map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
export function alignInstallments(transactions, lastClose) {
  // A brought-forward row (bringForward) is on the bill it was paid with: it never anchors its plan nor moves. Where it
  // would have been is kept as `sched`, the month its spending belongs to.
  if (!lastClose) return transactions;
  const plans = new Map();
  for (const t of transactions) {
    const m = meta(t);
    if (m.paymentType !== "INSTALLMENT" || !m.installmentNumber || !m.billForecastDate) continue;
    const k = planKey(t);
    if (!plans.has(k)) plans.set(k, []);
    plans.get(k).push(t);
  }
  const fix = new Map(), sched = new Map();
  for (const all of plans.values()) {
    const rows = all.filter((t) => !meta(t).broughtOn);
    if (!rows.length) continue;
    const closed = rows.filter((t) => t.date.slice(0, 10) < lastClose);
    const pool = closed.length ? closed : rows;
    const a = pool.reduce((x, t) => ((closed.length ? meta(t).installmentNumber > meta(x).installmentNumber : meta(t).installmentNumber < meta(x).installmentNumber) ? t : x));
    const an = meta(a).installmentNumber, am = ym(meta(a).billForecastDate);
    for (const t of all) {
      const m = meta(t), n = m.installmentNumber;
      if (m.broughtOn) { sched.set(t, plusMonths(am, n - an)); continue; }
      if (t.date.slice(0, 10) < lastClose || n <= an) continue;
      const want = plusMonths(am, n - an);
      if (ym(m.billForecastDate) !== want) fix.set(t, `${want}${m.billForecastDate.slice(7)}`);
    }
  }
  // The discount goes with the installments brought forward that day.
  const byDay = new Map([...transactions.filter((t) => meta(t).sched).map((t) => [t, meta(t).sched]), ...sched].map(([t, m]) => [meta(t).broughtOn, m]));
  for (const t of transactions) if (DISCOUNT.test(t.description || "") && byDay.has(t.date.slice(0, 10))) sched.set(t, byDay.get(t.date.slice(0, 10)));
  if (!fix.size && !sched.size) return transactions;
  return transactions.map((t) => (fix.has(t) ? withMeta(t, { billForecastDate: fix.get(t) }) : sched.has(t) ? withMeta(t, { sched: sched.get(t) }) : t));
}

const withMeta = (t, patch) => {
  const key = t.card && !t.creditCardMetadata ? "card" : "creditCardMetadata";
  return { ...t, [key]: { ...t[key], ...patch } };
};

// Installments brought forward ("antecipar parcelas"): the owner pays a later installment now, with a discount. The bank
// puts it on the open bill and the payment settles it, so the bill to pay does not change. Pluggy sends the payment
// and the "Desconto Antecipação" at once, but moves the installment days later, or not at all; without it the payment
// would look like part of the bill already paid. On each day with a discount and a payment:
//   1. the installment already moved (dated well before its turn) is marked;
//   2. else the one plan whose next installments, less the discount, make the payment (rounded up to the real) is moved;
//   3. else (none, or more than one plan fits) the amount paid goes on the bill as one line, "Parcela antecipada".
// Marked rows carry `broughtOn`; alignInstallments then gives them `sched`. Periods before FROM keep the numbers they
// closed with.
export const DISCOUNT = /^Desconto Antecipa[cç][aã]o\s*/i;
const FROM = "2026-11-26", EARLY_DAYS = 10, LAG_DAYS = 3;
const dateOf = (t) => t.date.slice(0, 10);
const plusDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// The bill a day falls on: the first one closing after it, else the one after the last known.
function billMonthOf(d, bills) {
  const bs = (bills || []).filter((b) => b.billClosingDate && b.dueDate).sort((a, b) => a.billClosingDate.localeCompare(b.billClosingDate));
  const b = bs.find((x) => x.billClosingDate.slice(0, 10) > d);
  return b ? ym(b.dueDate) : bs.length ? plusMonths(ym(bs.at(-1).dueDate), 1) : null;
}

export function bringForward(transactions, bills) {
  const days = [...new Set(transactions.filter((t) => t.amount < 0 && dateOf(t) >= FROM && DISCOUNT.test(t.description || "")).map(dateOf))].sort();
  if (!days.length) return transactions;
  const totals = new Set((bills || []).map((b) => cents(b.totalAmount || 0)));
  const plans = new Map();
  for (const t of transactions) {
    const m = meta(t);
    if (m.paymentType !== "INSTALLMENT" || !(m.installmentNumber > 1) || !m.purchaseDate) continue;
    const k = planKey(t);
    if (!plans.has(k)) plans.set(k, []);
    plans.get(k).push(t);
  }
  const turn = (t) => { const b = meta(t).purchaseDate.slice(0, 10); return `${plusMonths(ym(b), meta(t).installmentNumber - 1)}-${b.slice(8)}`; };
  const patch = new Map(), added = [];
  const bring = (t, d) => patch.set(t, { d, month: billMonthOf(d, bills) });
  for (const d of days) {
    const moved = [...plans.values()].flat().filter((t) => !patch.has(t) && dateOf(t) <= d && dateOf(t) >= plusDays(d, -LAG_DAYS) && plusDays(dateOf(t), EARLY_DAYS) < turn(t));
    if (moved.length) { moved.forEach((t) => bring(t, d)); continue; }
    const off = transactions.filter((t) => dateOf(t) === d && t.amount < 0 && DISCOUNT.test(t.description || "")).reduce((a, t) => a - t.amount, 0);
    // The day's payments, less one that settles a closed bill whole.
    const paid = transactions.filter((t) => dateOf(t) === d && t.amount < 0 && t.operationType === "PAGAMENTO_FATURA" && !totals.has(cents(-t.amount))).reduce((a, t) => a - t.amount, 0);
    if (!(paid > 0)) continue;
    const fits = [];
    for (const rows of plans.values()) {
      const next = rows.filter((t) => !patch.has(t) && dateOf(t) > plusDays(d, EARLY_DAYS)).sort((a, b) => meta(a).installmentNumber - meta(b).installmentNumber);
      let sum = 0;
      for (let i = 0; i < next.length; i++) {
        sum += next[i].amount;
        const net = sum - off;
        if (cents(net) <= cents(paid) && cents(net) > cents(paid) - 100) { fits.push(next.slice(0, i + 1)); break; }
      }
    }
    if (fits.length === 1) fits[0].forEach((t) => bring(t, d));
    else {
      const month = billMonthOf(d, bills);
      if (month) added.push({ id: `brought-${d}`, date: `${d}T12:00:00.000Z`, amount: Math.round((paid + off) * 100) / 100, description: "Parcela antecipada", operationType: "X", category: null, status: "PENDING",
        creditCardMetadata: { billForecastDate: month, paymentType: "SINGLE", broughtOn: d, sched: plusMonths(month, 1) } });
    }
  }
  if (!patch.size && !added.length) return transactions;
  return transactions.map((t) => {
    const p = patch.get(t);
    if (!p) return t;
    const m = withMeta(t, { broughtOn: p.d, ...(p.month && { billForecastDate: p.month }) });
    return { ...m, date: `${p.d}T12:00:00.000Z` };
  }).concat(added);
}

export function cleanCard(transactions) {
  const g = ghostIds(transactions);
  return g.size ? transactions.filter((t) => !g.has(t.id)) : transactions;
}

// Refund credits ("IOF de volta de …", "Estorno de …", and the statements' `Crédito de "<merchant>"`) net against spending in the category of the charge they reverse:
// the positive card charge of the same amount from 60 days before to 3 days after (IOF reversals can post a day early),
// nearest date first, each charge used once; failing that, the latest charge from the same merchant within 365 days.
// IOF reversals only match IOF charges. Unmatched → null, except a refund
// within 60 days of the card's first row: its charge may predate the data, so it is left out (no entry).
export const REFUND_DESC = /^(IOF de volta de|Estorno de|Crédito de)\s*/i;
export const refundTarget = (desc) => desc.replace(REFUND_DESC, "").replace(/^"(.*)"$/, "$1").replace(/\s*-\s*NuPay\s*$/i, "");
const IOF = /^IOF\b/i;
const day = (t) => Date.parse(t.date.slice(0, 10) + "T12:00:00Z") / 864e5;

const merchant = (d) => d.toLowerCase().replace(/\s*-\s*parcela\s*\d+\/\d+\s*$/, "").replace(/\s+/g, " ").trim();

export function isRefund(t) {
  return t.amount < 0 && t.operationType !== "PAGAMENTO_FATURA" && REFUND_DESC.test(t.description);
}

export function refundMatches(transactions) {
  const charges = transactions.filter((t) => t.amount > 0);
  const used = new Set(), out = new Map();
  const first = Math.min(...transactions.map(day));
  for (const r of transactions.filter(isRefund).sort((a, b) => a.date.localeCompare(b.date))) {
    const iof = IOF.test(r.description);
    let best = null;
    for (const c of charges) {
      if (used.has(c) || cents(c.amount) !== cents(-r.amount) || IOF.test(c.description) !== iof) continue;
      const gap = day(r) - day(c);
      if (gap < -3 || gap > 60) continue;
      if (!best || Math.abs(gap) < Math.abs(day(r) - day(best))) best = c;
    }
    if (best) used.add(best);
    else {
      // No charge of the same amount (partial refund, exchange-rate difference): the latest charge from the same
      // merchant in the 365 days before. Not marked used — one purchase can have several partial refunds.
      const name = merchant(refundTarget(r.description));
      for (const c of charges) {
        const gap = day(r) - day(c);
        if (gap >= 0 && gap <= 365 && IOF.test(c.description) === iof && merchant(c.description) === name && (!best || day(c) > day(best))) best = c;
      }
    }
    if (best || day(r) - first > 60) out.set(r, best);
  }
  return out;
}
