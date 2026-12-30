// The dollars of a trip: how many are missing before it, how many are left per day during it. The card bought with
// (Wise) sends its balance but not its purchases, so what was spent is how much the dollar balance fell between
// refreshes (`usdLog`, one point per day). Money added in between hides that much spending on the same day only.
import { daysBetween } from "./format.js";

export const DAILY = 120, KEEP = 200;

export function dollars(snapshot) {
  const acc = (snapshot?.items || []).filter((it) => !it.error).flatMap((it) => (it.accounts || []).filter((a) => a.type !== "CREDIT" && a.currencyCode === "USD").map((a) => ({ bank: it.label, stale: Boolean(it.stale), v: a.balance || 0 })));
  return acc.length ? { total: acc.reduce((a, x) => a + x.v, 0), banks: [...new Set(acc.map((x) => x.bank))], stale: acc.some((x) => x.stale) } : null;
}

// One point per day, the last refresh of the day wins; a bank that failed adds none.
export function logDollars(log, snapshot, today) {
  const now = dollars(snapshot), rest = (log || []).filter((p) => p.d !== today);
  return !now || now.stale ? log || [] : [...rest, { d: today, v: Math.round(now.total * 100) / 100 }].slice(-KEEP);
}

// p: a trip from projectsView(). Null when it has no dates or nothing in dollars. phase: before | during | after.
export function tripDollars(p, { snapshot, log = [], perDay = DAILY, today, rate = null }) {
  const extras = (p.extras || []).filter((e) => e.currency === "USD");
  if (!p.start || !p.end || !extras.length) return null;
  const days = daysBetween(p.start, p.end) + 1, have = dollars(snapshot), balance = have?.total || 0;
  const base = { days, perDay, balance, banks: have?.banks || [], rate, extras };
  if (today < p.start) {
    const fixed = extras.reduce((a, e) => a + e.amount, 0), miss = fixed + perDay * days - balance;
    return { ...base, phase: "before", daily: perDay * days, miss, missBrl: rate ? miss * rate : null, covers: Math.max(0, (balance - fixed) / days) };
  }
  const from = log.filter((x) => x.d <= p.start).at(-1), pts = [...(from ? [from] : []), ...log.filter((x) => x.d > (from?.d || "") && x.d >= p.start && x.d <= p.end)];
  const falls = pts.slice(1).map((x, i) => ({ d: x.d, v: Math.max(0, pts[i].v - x.v) }));
  // An extra (the hotel) paid with these dollars is the first fall that fits it from its day on; it is not daily spending.
  // Past its day with no such fall, it was paid some other way.
  let due = 0;
  for (const e of extras) {
    const f = falls.find((x) => (!e.due || x.d >= e.due) && x.v >= e.amount * 0.98);
    if (f) f.v = Math.max(0, f.v - e.amount); else if (!e.due || e.due >= today) due += e.amount;
  }
  const spent = pts.length > 1 ? falls.reduce((a, x) => a + x.v, 0) : null;
  if (today > p.end) return { ...base, phase: "after", spent, avg: spent == null ? null : spent / days };
  const day = daysBetween(p.start, today) + 1, left = (balance - due) / (days - day + 1);
  return { ...base, phase: "during", day, due, left, spent, avg: spent == null ? null : spent / Math.max(1, day - 1) };
}
