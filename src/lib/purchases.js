// New fixed-income purchases checked against the reinvestment rules, once each, by the daily watcher (watch/run.mjs):
// a CDI rate under the CDB floor, BRB, an issuer at or past the concentration share of that bank's fixed income, an
// issuer past the FGC limit, a term longer than the ladder ever buys. Only a purchase that breaks one gets a message.
// A daily-liquidity CDB is reserve money, not a ladder purchase: it is left out, and so are the joint account's
// purchases (not the owner's to decide; they still count toward each issuer's FGC total). A tax-exempt LCA/LCI is held
// to the floor at its CDB equivalent for its term.
import { shortIssuer, holdings, fgc, dailyLiquid, bankName, primaryEntity, AUTO_RENEW, CONCENTRATION, FGC_LIMIT } from "./model.js";
import { entityOf } from "./categorize.js";
import { irRate } from "./cdblca.js";
import { TERMS } from "./ladder.js";
import { brl, esc, daysBetween, MES } from "./format.js";

export const RECENT_DAYS = 10;
const LONGEST = Math.max(...TERMS);
const num = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

// snap: a slim() snapshot; rules: { entities }. → [{ id, text }], the newest purchase first.
export function purchaseChecks(snap, rules, { today, cdbMin = 110 }) {
  const guarantee = fgc(holdings(snap, rules, null));
  const out = [];
  const me = primaryEntity(rules);
  for (const it of snap.items) {
    if (it.error || AUTO_RENEW.has(it.label) || (me && entityOf(it.label, rules) !== me)) continue; // Nubank's caixinhas: the reserve
    const fixed = (it.investments || []).filter((i) => i.type === "FIXED_INCOME" && i.balance > 0);
    const total = fixed.reduce((a, i) => a + i.balance, 0);
    const issuerOf = (i) => shortIssuer(i.issuer || i.name);
    const issuers = new Set(fixed.map(issuerOf));
    for (const i of fixed) {
      const bought = i.purchaseDate?.slice(0, 10), age = bought ? daysBetween(bought, today) : -1;
      if (age < 0 || age > RECENT_DAYS || dailyLiquid(i)) continue;
      const issuer = issuerOf(i), why = [];
      if (/^BRB\b/.test(issuer)) why.push("BRB: a regra é não comprar mais");
      const due = i.dueDate?.slice(0, 10), days = due ? daysBetween(bought, due) : 0, months = days / 30.44;
      if (i.rateType === "CDI" && i.rate) {
        const eq = i.taxExempt ? i.rate / (1 - irRate(days)) : i.rate;
        if (eq < cdbMin) why.push(`${num(i.rate)}% CDI${i.taxExempt ? ` isento (≈ ${Math.round(eq)}% num CDB do mesmo prazo)` : ""}, abaixo do mínimo de ${cdbMin}%`);
      }
      const share = fixed.filter((x) => issuerOf(x) === issuer).reduce((a, x) => a + x.balance, 0) / (total || 1);
      if (issuers.size > 1 && share >= CONCENTRATION) why.push(`${esc(issuer)} já é ${Math.round(share * 100)}% da renda fixa na ${esc(bankName(it.label))}: a próxima vai para outro emissor`);
      const g = guarantee.issuers.find((e) => e.issuer === issuer);
      if (g?.over) why.push(`${esc(issuer)} soma ${brl(g.amount)}, acima dos ${brl(FGC_LIMIT)} do FGC`);
      if (months > LONGEST + 1) why.push(`prazo de ${Math.round(months)} meses, além dos ${LONGEST} que a escada usa`);
      if (!why.length) continue;
      const rate = i.rateType === "CDI" && i.rate ? `${num(i.rate)}% CDI` : i.fixedAnnualRate ? `${num(i.fixedAnnualRate)}% a.a.` : "";
      const term = due ? ` · vence ${MES[Number(due.slice(5, 7)) - 1]}/${due.slice(2, 4)}` : "";
      out.push({ id: `buy:${i.id}`, bought, text: [`⚠️ <b>Compra nova: ${esc(i.subtype || "título")} ${esc(issuer)}</b> ${brl(i.balance)}${rate ? ` · ${rate}` : ""}${term}`, ...why.map((w) => `• ${w}`)].join("\n") });
    }
  }
  return out.sort((a, b) => b.bought.localeCompare(a.bought));
}
