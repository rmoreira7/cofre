// Charges that come back every month (a subscription, a plan, a PIX to the same person) and are not yet a conta do mês
// or a renewal: offered in Ajustes › Contas, prefilled, so a forgotten one gets a due date and a check.
import { merchantOf } from "./model.js";
import { daysBetween } from "./format.js";

const WINDOW = 200;   // days of history looked at
const ACTIVE = 45;    // the last charge at most this many days ago
const TOLERANCE = 0.2; // each charge within ±20 % of the usual amount
const SKIP = new Set(["Interests charged", "Tax on financial operations", "Proceeds interests and dividends"]);
const monthly = (g) => g >= 20 && g <= 40, skipped = (g) => g >= 52 && g <= 70; // one month missed
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "");

// Some issuers pad the merchant to a fixed width and add the city and country ("LOJA X      CIDADE      BR"), and only
// on some months: the merchant is what comes before the padding.
const merchant = (desc) => merchantOf(desc).split(/\s{3,}/)[0].trim();
export const recurringKey = (r) => `${r.src}:${merchant(r.desc).toLowerCase().replace(/\s+/g, " ")}`;

// Covered: a conta's match text is in the charge, or a renewal's name and the merchant contain one another (single
// words would match too much: "clube" is in more than one plan).
// A store word: the first word of the name, 5+ letters ("Google Google*One 14m" → "google").
const storeWord = (s) => { const w = plain(niceName(s).split(/[\s.*]+/)[0]); return w.length >= 5 ? w : null; };

function isMonthly(m, r) {
  if ((m.match || []).some((x) => String(r.desc || "").toLowerCase().includes(x.toLowerCase()))) return true;
  // A merchant that renames its charge every few months (Google One: "G1sk002m", "One", "Google*One 14m") still is
  // the conta on the list when the store word, the price to the cent and the account type agree, as the agenda does.
  const w = storeWord(r.desc), c = (n) => Math.round(Math.abs(n) * 100);
  return Boolean(w && m.amount != null && c(m.amount) === c(r.amount) && Boolean(m.card) === Boolean(r.card) && storeWord(m.name) === w);
}
function isRenewal(x, r) {
  const p = plain(merchant(r.desc)), w = plain(x.name);
  return p.length >= 5 && w.length >= 5 && (p.includes(w) || w.includes(p));
}
const covered = (r, lists) => (lists.monthly || []).some((m) => isMonthly(m, r)) || (lists.renewals || []).some((x) => isRenewal(x, r));

// rows: spendRows(). → [{ key, name, src, card, amount, day | every, match, last, n }], the most recent first.
export function recurring(rows, { lists = {}, ignored = [], today }) {
  return detect(rows, today).filter((r) => !ignored.includes(r.key) && !covered(r, lists)).map(({ desc, cluster, raise, ...r }) => r);
}

// Every charge that keeps coming back monthly, whatever list it is in.
// A merchant that renames its charge ("Netflix.Com" → "Netflix Entretenimento") splits into two groups too short to
// count: what is left after the first pass is grouped again by the store's first word (5+ letters) and checked the same way.
function detect(rows, today) {
  const by = (xs, keyOf) => { const g = new Map(); for (const r of xs) { const k = keyOf(r); if (k) (g.get(k) || g.set(k, []).get(k)).push(r); } return g; };
  const live = rows.filter((r) => !(r.amt <= 0 || r.inst || r.hist || SKIP.has(r.cat) || daysBetween(r.d, today) > WINDOW));
  const out = [], used = new Set();
  for (const [key, xs] of by(live, recurringKey)) { const f = evaluate(key, xs, today); if (f) { out.push(f); xs.forEach((r) => used.add(r)); } }
  const first = (r) => { const w = plain(niceName(r.desc).split(/[\s.*]+/)[0]); return w.length >= 5 ? `${r.src}:~${w}` : null; };
  for (const [key, xs] of by(live.filter((r) => !used.has(r)), first)) {
    if (by(xs, recurringKey).size < 2) continue; // one name only: the first pass already said no
    const f = evaluate(key, xs, today);
    if (f) out.push(f);
  }
  return out.sort((a, b) => b.last.localeCompare(a.last));
}

function evaluate(key, xs, today) {
  {
    xs.sort((a, b) => a.d.localeCompare(b.d));
    // The trailing run of roughly monthly charges (a single missed month allowed).
    let i = xs.length - 1, good = 0;
    while (i > 0) {
      const g = daysBetween(xs[i - 1].d, xs[i].d);
      if (monthly(g)) good++; else if (!skipped(g)) break;
      i--;
    }
    let run = xs.slice(i);
    if (good < 2 || daysBetween(run.at(-1).d, today) > ACTIVE) return null;
    const stable = (r) => { const u = median(r.map((x) => x.amt)); return r.every((x) => Math.abs(x.amt - u) <= u * TOLERANCE); };
    // A price raise past the tolerance still is the same charge: the run before it held, the last is up to 50 % more.
    const before = run.slice(0, -1), jump = run.at(-1).amt / median(before.map((x) => x.amt));
    if (!stable(run) && !(before.length >= 2 && stable(before) && jump > 1 && jump <= 1.5)) return null;
    const last = run.at(-1);
    // Raised: a fixed price (the two charges before it equal to the cent) and the last one higher.
    const c = (n) => Math.round(n * 100), [p2, p1] = run.slice(-3, -1).map((x) => x.amt);
    const raise = run.length >= 3 && c(p1) === c(p2) && c(last.amt) - c(p1) >= Math.max(100, c(p1) * 0.03)
      ? { from: p1, to: last.amt, since: last.d } : null;
    const days = run.map((x) => Number(x.d.slice(8, 10)));
    // A fixed day of the month when the charges keep to it (month ends wrap: the 30th and the 2nd are 3 days apart).
    const day = Math.round(median(days)), drift = Math.max(...days.map((d) => Math.min(Math.abs(d - day), 31 - Math.abs(d - day))));
    const name = merchant(last.desc);
    return {
      key, name: name.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()), src: last.src, card: last.src === "card",
      amount: Math.round(last.amt * 100) / 100, match: [name],
      ...(drift <= 4 ? { day: Math.min(28, day) } : { every: Math.round(median(run.slice(1).map((x, j) => daysBetween(run[j].d, x.d)).filter(monthly))) }),
      last: last.d, n: run.length, desc: last.desc, cluster: last.cluster, ...(raise && { raise }),
    };
  }
}


// A statement merchant as a person would name it: "Op P*fatura Op" → "Op", "Milhas Clube Milhas" → "Clube Milhas",
// "Mp *Loja" → "Loja", "Uber *Trip" → "Uber", "Estorno de Loja - NuPay" → "Loja", "Google Youtube" → "YouTube".
// Before a "*" is the store, unless it is a payment processor's code (then the store comes after it). A word that
// comes back later moves there; one-letter and billing words go; a few brands get their own spelling.
const PROC = new Set(["mp", "dm", "mep", "ebw", "ebn", "zig", "ifd", "pg", "pag", "pags", "pagseguro", "cappta", "jim.com", "izi", "iz", "ec", "dl", "sumup", "stone", "pagar.me", "paypal", "mercadopago", "ppro", "emv", "pix"]);
const BILLING = new Set(["fatura", "credit", "entretenimento", "ltda", "ltda.", "eireli", "s/a", "s.a.", "pagamento", "pgto", "pgt", "assinatura", "mensalidade", "recorrente"]);
const BRAND = { youtube: "YouTube", ifood: "iFood", iphone: "iPhone", icloud: "iCloud", hbo: "HBO", tv: "TV", xp: "XP", mercadolivre: "Mercado Livre", amazonmktplc: "Amazon" };
const title = (x) => (x === x.toUpperCase() || x === x.toLowerCase() ? x.charAt(0).toUpperCase() + x.slice(1).toLowerCase() : x);
export function niceName(desc) {
  let t = String(desc || "").split("|").at(-1).trim()
    .replace(/^(IOF de volta de|Estorno de|Crédito de)\s*/i, "").replace(/^"(.*)"$/, "$1").replace(/\s*-\s*NuPay\s*$/i, "")
    .replace(/\s*-?\s*parcela\s*\d+\/\d+\s*$/i, "").replace(/\s\d{1,2}\/\d{1,2}\s*$/, "").split(/\s{3,}/)[0].replace(/_/g, " ").trim();
  const star = t.match(/^([^*]*)\*\s*(.*)$/);
  if (star) { const pre = star[1].trim(), post = star[2].trim(); t = !pre || PROC.has(pre.toLowerCase()) ? post || pre : pre; }
  let w = t.split(/\s+/).filter(Boolean);
  while (w.length > 1 && w.slice(1).some((x) => x.toLowerCase() === w[0].toLowerCase())) w.shift();
  w = w.filter((x, i, a) => a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
  const kept = w.filter((x) => !BILLING.has(x.toLowerCase()) && !(x.length === 1 && /[a-z]/i.test(x)));
  if (kept.length) w = kept;
  if (w.length > 1 && w[0].toLowerCase() === "google" && w[1].toLowerCase() === "youtube") w.shift();
  const out = w.map((x) => BRAND[x.toLowerCase()] || title(x)).join(" ");
  return out || String(desc || "").trim();
}
export const storeKey = (desc) => plain(niceName(desc));

// Ajustes › Contas: what keeps costing every month or year, added up. One item per row on that screen: each conta and
// renewal that has a price (the last charge found for it, or the listed amount while there is none), plus the charges
// found in no list and not ignored. The same charge never counts twice, so the total is the sum of the rows.
// → { monthly, yearly, perMonth, perYear }; an item is { key, ref: "monthly:0" | "renewals:0" | "found", name, amount,
// per: "month" | "year", src: "card" | "account" | "list", day?, renews?, days?, cluster?, raise? }.
export function subscriptions(rows, { lists = {}, today, ignored = [] }) {
  const found = detect(rows, today), taken = new Set(), monthly = [], yearly = [];
  const charged = (f, ref) => ({ key: f.key, ref, name: niceName(f.name), amount: f.amount, per: "month", src: f.src, day: f.day ?? null, cluster: f.cluster, ...(f.raise && { raise: f.raise }) });
  const add = (kind, x, i, is, extra) => {
    const ref = `${kind}:${i}`, hits = found.filter((f) => is(x, f)), f = hits.find((h) => !taken.has(h));
    hits.forEach((h) => taken.add(h));
    if (f) { monthly.push({ ...charged(f, ref), ...extra }); return; }
    if (hits.length || !(x.amount > 0)) return; // already counted on another row, or no price known
    const year = x.every === "year";
    (year ? yearly : monthly).push({ key: `list:${plain(x.name)}`, ref, name: x.name, amount: x.amount, per: year ? "year" : "month", src: "list", ...extra });
  };
  (lists.renewals || []).forEach((r, i) => { const days = daysBetween(today, r.date); add("renewals", r, i, isRenewal, days >= 0 ? { renews: r.date, days } : {}); });
  (lists.monthly || []).forEach((m, i) => add("monthly", { ...m, every: null }, i, isMonthly, { day: m.day ?? null }));
  for (const f of found) if (!taken.has(f) && !ignored.includes(f.key)) monthly.push(charged(f, "found"));
  monthly.sort((a, b) => b.amount - a.amount);
  yearly.sort((a, b) => (a.renews || "9").localeCompare(b.renews || "9"));
  const perMonth = monthly.reduce((s, m) => s + m.amount, 0) + yearly.reduce((s, y) => s + y.amount / 12, 0);
  return { monthly, yearly, perMonth, perYear: perMonth * 12 };
}
