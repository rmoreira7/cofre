// Início › Agenda: everything dated ahead, 30 or 90 days, by month: card bills, contas do mês, renewals, maturities and
// the forecast salary. A filter keeps only what there is to pay.
import { brl, daysBetween, esc, MESES, ddmm } from "../../lib/format.js";
import { agendaTotals, keptShort } from "../../lib/agenda.js";
import { agendaRow } from "../../ui/agenda.js";

export const id = "agenda";
export const label = "Agenda";

let range = "30", only = "all";
const KINDS = { all: () => true, pay: (e) => e.pay, in: (e) => e.kind === "salary", mat: (e) => e.kind === "maturity" || e.kind === "renewal" };

export function render(t) {
  const { v } = t;
  const list = (v.agenda || []).filter((e) => (e.late || daysBetween(v.today, e.date) <= +range) && KINDS[only](e));
  const tot = agendaTotals(list);
  const months = [];
  for (const e of list) {
    const m = e.late ? "late" : e.date.slice(0, 7);
    if (months.at(-1)?.m !== m) months.push({ m, rows: [] });
    months.at(-1).rows.push(e);
  }
  const head = (m) => (m === "late" ? "Atrasadas" : `${MESES[Number(m.slice(5)) - 1]}${m.slice(0, 4) !== v.today.slice(0, 4) ? ` ${m.slice(0, 4)}` : ""}`);
  return `<div class="seg">${[["30", "30 dias"], ["90", "90 dias"]].map(([k, l]) => `<button data-r="${k}" class="${k === range ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="seg mt6">${[["all", "Tudo"], ["pay", "A pagar"], ["in", "Entra"], ["mat", "Vence · renova"]].map(([k, l]) => `<button data-o="${k}" class="${k === only ? "on" : ""}">${l}</button>`).join("")}</div>
    ${reserveAlert(v, (v.agenda || []).filter((e) => e.late || daysBetween(v.today, e.date) <= +range))}
    <div class="card"><div class="label">No período</div><div class="split">
      <div class="tile"><span class="muted sm">A pagar</span><b>${brl(tot.pay)}</b><span class="muted sm">${tot.reserve ? `${brl(tot.out)} da conta · ${brl(tot.reserve)} da reserva` : "faturas e contas"}</span></div>
      <div class="tile"><span class="muted sm">Entra</span><b class="ok">${brl(tot.in)}</b><span class="muted sm">salário previsto</span></div>
    </div></div>
    ${months.length ? months.map((g) => `<div class="card"><div class="label">${esc(head(g.m))}</div><div class="tl mt6">${g.rows.map((e) => agendaRow(e)).join("")}</div></div>`).join("")
      : '<div class="card empty"><b>Nada neste período</b>Nenhuma conta, vencimento ou renovação.</div>'}
    <div class="muted xs">"~" = valor de referência; faturas futuras: a média das últimas 6, ou as parcelas já lançadas se forem mais; o valor certo aparece quando a cobrança entra. Contas do mês e renovações: Ajustes › Contas.</div>`;
}

// No checking-balance forecast (Rafael, 2026-12-14): he keeps ~R$ 500 in the account and moves the rest to the
// Cofrinho, so a running account balance only shows noise. What stays is the one warning that matters there: the
// reserve set apart for the Nubank bill would not cover it.
function reserveAlert(v, list) {
  const c = v.cash, ks = c?.earmark ? keptShort(list) : null;
  if (!ks) return "";
  return `<div class="card alert-card"><div class="label">Reserva da fatura</div>
    <div class="muted mt6"><b class="bad">A fatura de ${ddmm(ks.date)} passa a reserva em ${brl(ks.short)}</b>: complete antes. Separados ${brl(c.earmark)} de ${brl(c.reserve)} no Cofrinho.</div></div>`;
}

export function bind(pane, t, ctx, { repaint }) {
  pane.onclick = (e) => {
    const r = e.target.closest("[data-r]")?.dataset.r, o = e.target.closest("[data-o]")?.dataset.o;
    if (r) { range = r; repaint(); }
    if (o) { only = o; repaint(); }
  };
}
