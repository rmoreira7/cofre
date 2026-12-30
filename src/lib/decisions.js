// Decisions: what is open, what was decided, and how it turned out. Pure, no DOM; shared by the app and the watcher.
import { daysBetween } from "./format.js";
import { maturityEarnings } from "./income.js";
import { paidSince } from "./model.js";

// Renewals (subscriptions, annual plans) come from the rules file's `renewals`: [{ name, date: "YYYY-MM-DD", note?,
// amount?, every?: "month" | "year" }]. The personal list lives on the laptop, never in this repository.
export function validRenewals(list) {
  return Array.isArray(list) && list.every((r) => r && typeof r.name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
    && (r.note == null || typeof r.note === "string") && (r.amount == null || Number.isFinite(r.amount)));
}

// The renewals still ahead, nearest first, with the days left; `within` days at most.
export function upcomingRenewals(list, today, within = 60) {
  return (list || []).map((r) => ({ ...r, days: daysBetween(today, r.date) }))
    .filter((r) => r.days >= 0 && r.days <= within)
    .sort((a, b) => a.days - b.days);
}

// The monthly charges of a plan priced per month (`every: "month"`): `date` is when the PLAN renews (often a year
// out), but it is charged every month on that day. One charge per month from today until the renewal, which keeps
// its own line. `within` days at most; a 31 in a shorter month falls on its last day.
export function renewalCharges(list, today, within = 60) {
  const end = new Date(Date.parse(today + "T12:00:00Z") + within * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const r of list || []) {
    if (r.every !== "month" || !(r.amount > 0)) continue;
    const day = Number(r.date.slice(8, 10));
    let [y, m] = today.split("-").map(Number);
    for (;;) {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const d = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
      if (d >= r.date || d > end) break;
      if (d >= today) out.push({ ...r, date: d, days: daysBetween(today, d) });
      if (++m > 12) { m = 1; y++; }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Monthly bills paid by hand (phone, internet, classes), from the rules file's `monthly`: [{ name, day: 1–31 | every:
// days, amount?, match?: [text in the transaction's description], note? }]. `day`: due on that day of every month.
// `every`: due that many days after the last matching payment, a Friday to Sunday moved to the Monday (a plan that renews from
// the day it is paid). Each due date is one decision, closed by itself when a matching transaction (card or account)
// shows up in the 25 days before it. `card`: charged on a credit card, so the money leaves with that card's bill.
const matches = (m) => Array.isArray(m.match) && m.match.length > 0 && m.match.every((x) => typeof x === "string" && x.trim());
export function validMonthly(list) {
  return Array.isArray(list) && list.every((m) => m && typeof m.name === "string"
    && (Number.isInteger(m.day) ? m.day >= 1 && m.day <= 31 && m.every == null : Number.isInteger(m.every) && m.every >= 7 && m.every <= 62 && matches(m))
    && (m.amount == null || Number.isFinite(m.amount)) && (m.note == null || typeof m.note === "string")
    && (m.match == null || matches(m)) && (m.card == null || typeof m.card === "boolean") && m.name.trim().length > 0);
}

const dueIn = (y, mo, day) => { const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${y}-${String(mo).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`; };
const words = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
// The store a conta's match text starts with, when it is a real word (5+ letters): "Google One" → "google".
const storeOf = (m) => { const w = words(m.match?.[0])[0] || ""; return w.length >= 5 ? w : null; };
// Every matching transaction in the snapshot, newest first: the description holds a match text, or, for a conta with a
// price, the same store charged that exact amount (the store renamed the charge: "Google G1sk002m" for Google One).
function paymentsOf(snapshot, m) {
  const keys = (m.match || []).map((x) => x.toLowerCase());
  const out = [];
  if (!keys.length) return out;
  const store = m.amount != null ? storeOf(m) : null;
  for (const it of snapshot?.items || []) {
    if (it.error) continue;
    for (const a of it.accounts || []) for (const t of a.transactions || []) {
      if (!t.date) continue;
      const desc = String(t.description || "").toLowerCase();
      const same = store && Math.abs(Math.abs(t.amount) - m.amount) < 0.005 && (a.type === "CREDIT" ? t.amount > 0 && m.card !== false : t.amount < 0 && !m.card) && words(desc).includes(store);
      if (same || keys.some((k) => desc.includes(k))) out.push({ date: t.date.slice(0, 10), amount: Math.abs(t.amount), bank: it.label });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
const weekday = (iso) => new Date(iso + "T12:00:00Z").getUTCDay();
// Friday to Sunday count as the weekend: the plan renews on the Monday after.
const TO_MONDAY = { 5: 3, 6: 2, 0: 1 };
export const toMonday = (iso) => addDays(iso, TO_MONDAY[weekday(iso)] || 0);

// The bill still to pay. By day: this month's until 3 days past its date, then next month's. Rolling (`every`): the
// last payment + every days, Monday to Thursday; null before the first payment is seen.
export function monthlyDue(m, today, snapshot = null) {
  if (m.every) {
    const last = paymentsOf(snapshot, m)[0];
    return last ? toMonday(addDays(last.date, m.every)) : null;
  }
  let y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  for (let k = 0; k < 3; k++) {
    const due = dueIn(y, mo, m.day);
    if (addDays(due, 3) >= today) return due;
    if (++mo === 13) { y++; mo = 1; }
  }
  return null;
}
// A charge on the card can reach the data days after it was made: until CARD_WAIT days past its date it is only waiting
// for the bank, then it is late, and stays so until CARD_LATE. monthlyDue has already moved on to the next month by then,
// so both are listed.
export const CARD_WAIT = 5, CARD_LATE = 10;
function overdueCard(m, today, snapshot) {
  if (!m.card || !m.day || !snapshot) return null;
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  const due = [dueIn(y, mo, m.day), mo === 1 ? dueIn(y - 1, 12, m.day) : dueIn(y, mo - 1, m.day)].find((d) => { const n = daysBetween(d, today); return n > 3 && n <= CARD_LATE; });
  return due && !monthlyPayment(snapshot, m, due) ? { ...m, due, days: daysBetween(today, due) } : null;
}
export const nextMonthly = (list, today, snapshot = null) => (list || []).flatMap((m) => {
  const due = monthlyDue(m, today, snapshot), old = overdueCard(m, today, snapshot);
  if (!due) return [];
  const last = m.every ? paymentsOf(snapshot, m)[0] : null;
  return [...(old ? [old] : []), { ...m, due, days: daysBetween(today, due), ...(last && { amount: m.amount ?? last.amount, last }) }];
});

// The transaction that paid a monthly bill due on `due`: matched by description, from 25 days before to 3 after.
export function monthlyPayment(snapshot, m, due) {
  const from = addDays(due, -25), to = addDays(due, 3);
  return paymentsOf(snapshot, m).find((t) => t.date >= from && t.date <= to) || null;
}

export const monthlyId = (m, due) => `mon:${m.name}:${due.slice(0, 7)}`;
// Paid as far as the app can tell: the charge is in the data, or you marked it paid (Decisões or Telegram). Your mark
// counts because a card charge can reach the data days late (measured on one card: half within 1.2 days, the slowest 4.2).
export function monthlyPaid(snapshot, m, due, records = null) {
  const p = monthlyPayment(snapshot, m, due);
  if (p) return p;
  const r = records?.[monthlyId(m, due)];
  return r && (r.status === "done" || r.status === "other") ? { date: r.at, amount: m.amount ?? null, manual: true } : null;
}

// What money parked in a checking account costs per business day at today's CDI (% per business day).
export const idleCost = (amount, cdiDaily) => (cdiDaily ? (amount * cdiDaily) / 100 : null);

// ---------- Open decisions ----------
// A decision: { id, kind, title, due, days, amount, bank, joint, detail, suggestion?, cost? }. The id is stable for as
// long as the situation is the same one (this maturity, this bill), so a record made on it keeps applying.
export const BILL_WINDOW = 10; // a bill becomes a decision this many days before it is due
export const MATURITY_WINDOW = 30;
export const MATURITY_GRACE = 10; // a maturity stays open this long after its date, while the money is not reinvested
export const RENEWAL_WINDOW = 30;
export const SNOOZE_DAYS = 7;
export const KEEP_DAYS = 180; // decided records older than this are dropped

const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const term = (m) => (m % 12 === 0 ? `${m / 12} ${m === 12 ? "ano" : "anos"}` : `${m} meses`);

// v: the app's view (cards, mat, wealth, guarantee); lad: the ladder simulation (its plan sizes each maturity's split).
export function candidates(v, { lad, renewals = [], monthly = [], snapshot = null, idleCash = 5000, cdbMin = 110, cdiDaily = null, today }) {
  const out = [];
  for (const c of v.cards) {
    if (!c.due || !(c.bill > 0)) continue;
    const days = daysBetween(today, c.due);
    if (days >= 0 && days <= BILL_WINDOW) out.push({ id: `bill:${c.bank}:${c.due}`, kind: "bill", title: `Pagar ${c.name}`, name: c.name, due: c.due, days, amount: c.bill, bank: c.bank,
      detail: c.exact && c.early ? { early: c.early, charges: c.charges } : null });
  }
  for (const r of v.mat.rows) {
    if (r.days > MATURITY_WINDOW || r.days < -MATURITY_GRACE) continue;
    const p = lad?.plan.find((x) => x.due === r.due);
    const rung = (m) => lad?.now.find((x) => m <= x.max)?.label;
    out.push({ id: `mat:${r.bank}:${r.issuer}:${r.due}`, kind: "maturity", title: `Reaplicar ${r.issuer}${r.n > 1 ? ` ×${r.n}` : ""}`, issuer: r.issuer, n: r.n, due: r.due, days: r.days, amount: r.balance, bank: r.bank, joint: Boolean(r.joint), brb: r.tag === "brb", cdbMin,
      suggestion: p?.buys.length ? p.buys.map((b) => ({ amount: b.amount, term: term(b.months), rung: rung(b.months) })) : null,
      rule: `CDB ≥ ${cdbMin}% CDI, outro emissor`, cost: idleCost(r.balance, cdiDaily), earn: r.earn !== undefined ? r.earn : maturityEarnings(r, today, cdiDaily) });
  }
  for (const b of v.wealth.banks) {
    if (!(b.checking > idleCash)) continue;
    // name is the bank's display name (for messages), bank its label (for the id and the checks).
    const amount = b.checking - idleCash;
    out.push({ id: `idle:${b.label}`, kind: "idle", title: `Investir o parado no ${b.name}`, name: b.name, due: today, days: 0, amount, bank: b.label, joint: b.joint,
      detail: { balance: b.checking, reserve: idleCash }, cost: idleCost(b.checking, cdiDaily) });
  }
  for (const e of v.guarantee?.issuers.filter((x) => x.over) || []) out.push({ id: `fgc:${e.issuer}`, kind: "fgc", title: `Tirar o excesso de ${e.issuer}`, issuer: e.issuer, due: today, days: 0, amount: e.over, joint: e.joint, detail: { total: e.amount } });
  for (const r of upcomingRenewals(renewals, today, RENEWAL_WINDOW)) out.push({ id: `ren:${r.name}:${r.date}`, kind: "renewal", title: `${r.name} renova`, name: r.name, due: r.date, days: r.days, amount: r.amount ?? null, every: r.every, detail: r.note || null });
  for (const m of nextMonthly(monthly, today, snapshot)) {
    // On a credit card it is charged by itself (YouTube, Google One): nothing to decide while it is due. CARD_WAIT
    // days past its date with no charge in the data, it opens so you can confirm it from the card's own app.
    if (m.days > BILL_WINDOW || (m.card && m.days > -CARD_WAIT) || monthlyPayment(snapshot, m, m.due)) continue;
    out.push({ id: monthlyId(m, m.due), kind: "monthly", title: `${m.card ? "Confirmar" : "Pagar"} ${m.name}`, name: m.name, due: m.due, days: m.days, amount: m.amount ?? null, match: m.match || [], ...(m.card && { card: true }), detail: m.note || null });
  }
  return out.sort((a, b) => a.days - b.days || (b.amount || 0) - (a.amount || 0));
}

// What is coming but not open yet: renewals within a year and maturities within 90 days, past the windows above.
export function upcoming(v, { renewals = [], today }) {
  const ren = upcomingRenewals(renewals, today, 365).filter((r) => r.days > RENEWAL_WINDOW).map((r) => ({ kind: "renewal", title: `${r.name} renova`, due: r.date, opens: addDays(r.date, -RENEWAL_WINDOW), detail: r.note || null }));
  const mat = v.mat.rows.filter((r) => r.days > MATURITY_WINDOW && r.days <= 90).map((r) => ({ kind: "maturity", title: `${r.issuer}${r.n > 1 ? ` ×${r.n}` : ""} vence`, due: r.due, opens: addDays(r.due, -MATURITY_WINDOW), amount: r.balance, joint: Boolean(r.joint) }));
  return [...mat, ...ren].sort((a, b) => a.due.localeCompare(b.due));
}

// ---------- Records and outcomes ----------
// records: { [id]: { status: "done" | "other" | "snoozed", at, ts, by?, until?, note?, d: the decision as it was } }
// ts (ms) orders the phone's and Telegram's records when they are merged (src/lib/sync.js); by: "app" | "telegram".

export function decide(records, d, status, { today, note = null, ts = Date.now(), by = null } = {}) {
  records = Object.fromEntries(Object.entries(records || {}).filter(([, r]) => daysBetween(r.at, today) <= KEEP_DAYS));
  const left = d.due ? daysBetween(today, d.due) : 0; // counted from today, not from when the decision was built
  const until = status === "snoozed" ? addDays(today, left > 0 ? Math.min(SNOOZE_DAYS, left) : SNOOZE_DAYS) : undefined;
  return { ...records, [d.id]: { status, at: today, ts, ...(by && { by }), ...(until && { until }), ...(note && { note }), d } };
}

export function undo(records, id) {
  const { [id]: _, ...rest } = records || {};
  return rest;
}

// Checked against the bank data: "ok" confirmed · "wait" not yet visible · "no" not found in the window · "manual"
// (nothing to check: renewals, or a different choice). With what was found, for the history line.
export function outcome(rec, snapshot, { today, idleCash = 5000 } = {}) {
  const d = rec.d;
  if (rec.status === "other" || d.kind === "renewal") return { state: "manual" };
  const item = snapshot?.items.find((it) => it.label === d.bank && !it.error);
  if (d.kind === "maturity") {
    const from = addDays(d.due, -3), to = addDays(d.due, 10);
    const bought = (item?.investments || []).filter((i) => i.purchaseDate && i.purchaseDate.slice(0, 10) >= from && i.purchaseDate.slice(0, 10) <= to);
    const total = bought.reduce((a, i) => a + (i.amountOriginal || i.balance || 0), 0);
    if (total >= 0.8 * d.amount) {
      const cdi = bought.filter((i) => i.rateType === "CDI" && i.rate);
      const w = cdi.reduce((a, i) => a + (i.amountOriginal || i.balance), 0);
      return { state: "ok", total, n: bought.length, cdi: w ? cdi.reduce((a, i) => a + i.rate * (i.amountOriginal || i.balance), 0) / w : null };
    }
    return { state: today > to ? "no" : "wait", total };
  }
  if (d.kind === "idle") {
    const balance = (item?.accounts || []).filter((a) => a.type !== "CREDIT").reduce((a, x) => a + (x.balance || 0), 0);
    if (balance <= idleCash * 1.2) return { state: "ok", balance };
    return { state: daysBetween(rec.at, today) > 7 ? "no" : "wait", balance };
  }
  if (d.kind === "bill") {
    const card = (item?.accounts || []).find((a) => a.type === "CREDIT");
    // On the card or by boleto from any account (the XP card is paid from the Nubank account).
    const paid = snapshot ? paidSince(snapshot, d.bank, card, addDays(rec.at, -3)).amount : 0;
    if (paid >= 0.9 * d.amount) return { state: "ok", paid };
    return { state: today > addDays(d.due, 3) ? "no" : "wait", paid };
  }
  if (d.kind === "monthly") {
    const paid = monthlyPayment(snapshot, d, d.due);
    if (paid) return { state: "ok", paid: paid.amount, date: paid.date };
    // On the card, confirming means you saw the charge where the data did not: nothing left to check.
    if (!d.match?.length || d.card) return { state: "manual" };
    return { state: today > addDays(d.due, 3) ? "no" : "wait" };
  }
  if (d.kind === "fgc") return { state: "wait" };
  return { state: "manual" };
}

// The three lists the Decisões tab shows. A snoozed decision comes back on its date; a decided one leaves "open", and
// returns only when its check fails ("no"): the money is still parked, the bill unpaid.
export function board(cands, records, snapshot, opts) {
  const open = [], snoozed = [], decided = [];
  for (const d of cands) {
    const r = records?.[d.id];
    if (!r) { open.push(d); continue; }
    if (r.status === "snoozed") { (r.until > opts.today ? snoozed : open).push(r.until > opts.today ? { ...d, until: r.until } : d); continue; }
    const o = outcome(r, snapshot, opts);
    if (o.state === "no") open.push({ ...d, failed: r.at });
  }
  for (const [id, r] of Object.entries(records || {})) {
    if (r.status === "snoozed") continue;
    decided.push({ id, ...r, outcome: outcome(r, snapshot, opts) });
  }
  decided.sort((a, b) => b.at.localeCompare(a.at));
  return { open, snoozed, decided };
}
