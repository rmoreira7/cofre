// Gastos › Fatura: the open bill and the ones after it (only the installments already posted), one bar each, and the
// lines of the one picked. Rebuilt from the snapshot on every refresh.
import { brl, pct, ddmm, esc, MES } from "../../lib/format.js";
import { bankName } from "../../lib/model.js";

export const id = "bills";
export const label = "Fatura";

const FIRST = 12;
let picked = null; // "YYYY-MM"; null = the open bill
let showAll = false;

const mon = (ym) => `${MES[Number(ym.slice(5)) - 1]}/${ym.slice(2, 4)}`;
const k = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(n)));

// Opened again from anywhere: back to the open bill.
export function enter() { picked = null; showAll = false; }

export function render(t) {
  const months = t.bills || [];
  const sel = months.find((m) => m.month === picked) || months.find((m) => m.open) || months[0];
  const top = topCard(t.cards, months, sel);
  if (!top && !sel) return '<div class="card empty"><b>Sem fatura aberta</b>Nenhum cartão com fatura agora.</div>';
  return `${top}${sel ? linesCard(sel, showAll, typicalOf(t.cards, sel)) : ""}`;
}

export function bind(pane, t, ctx, { repaint }) {
  pane.onclick = (e) => {
    const m = e.target.closest("[data-bm]")?.dataset.bm;
    if (m) { picked = m; showAll = false; repaint(); return; }
    if (e.target.closest('[data-a="all-lines"]')) { showAll = true; repaint(); }
  };
}

// What the cards on this bill usually close at (median of the last bills), for a month that only has installments yet.
const typicalOf = (cards, m) => (m.open ? 0 : Math.max(0, ...cards.filter((c) => m.rows.some((r) => r.bank === c.bank)).map((c) => c.typical || 0)));

// The bill to pay now, the other cards' under it, and one bar per bill: the open one, then what is already in
// installments. Tap a bar to list its lines. A card that tags its charges (Nubank) leads: only it has the bars.
function topCard(cards, months, sel) {
  const live = cards.filter((c) => c.bill > 0 || c.used > 0);
  const main = live.find((c) => c.exact) || live[0];
  const ahead = months.filter((m) => !m.open).reduce((a, m) => a + m.amount, 0);
  if (!main && !months.length) return "";
  const state = (c) => `${c.closed ? "fechada" : "aberta"}${c.due ? `, vence ${ddmm(c.due)}` : ""}${c.closed && c.partPaid ? ` · ${brl(c.partPaid)} já pagos` : ""}`;
  const lim = (c) => (c.limit ? `${pct((c.used / c.limit) * 100, 0)} do limite` : "");
  const paid = (c) => (c.paid ? `<span class="ok sm nw">✓ ${mon(c.paid.due.slice(0, 7))} paga, ${brl(c.paid.total)}</span>` : "");
  const others = live.filter((c) => c !== main).map((c) => `<div><span class="l"><b>${esc(c.name)} · ${brl(c.bill)}</b><small>${[state(c), lim(c)].filter(Boolean).join(" · ")}</small></span>${paid(c)}</div>`).join("");
  const sub = main ? [ahead ? `+ ${brl(ahead)} já parcelado nas próximas` : "", lim(main)].filter(Boolean).join(" · ") : "";
  const max = Math.max(...months.map((m) => m.amount), 1);
  return `<div class="card">
      ${main ? `<div class="row"><div class="label">Fatura · ${esc(main.name)}</div>${paid(main)}</div>
      <div class="hero-row mt6"><span class="kpi">${brl(main.bill)}</span><span class="muted">${state(main)}</span></div>` : `<div class="row"><div class="label">Já parcelado</div><b>${brl(ahead)}</b></div>`}
      ${sub ? `<div class="muted sm">${sub}</div>` : ""}
      ${others ? `<div class="list mt6">${others}</div>` : ""}
      ${months.length > 1 ? `<div class="bill-bars pick" role="tablist">${months.map((m) => `<button role="tab" data-bm="${m.month}" class="${m === sel ? "sel" : ""}" aria-selected="${m === sel}" aria-label="Fatura de ${mon(m.month)}: ${brl(m.amount)}">
          <b>${k(m.amount)}</b><i style="height:${Math.max(3, (m.amount / max) * 72)}px"></i><span>${MES[Number(m.month.slice(5)) - 1]}</span></button>`).join("")}</div>` : ""}
    </div>`;
}

function linesCard(m, all, typical) {
  const rows = all ? m.rows : m.rows.slice(0, FIRST);
  const banks = [...new Set(m.rows.map((r) => r.bank))];
  const sub = m.open
    ? `${m.rows.length} lançamentos · ${brl(m.charges)}${m.early ? ` − ${brl(m.early)} já pagos` : ""}`
    : `${m.rows.length} ${m.rows.length === 1 ? "parcela já lançada" : "parcelas já lançadas"}${typical > m.amount ? ` · deve fechar em <b class="ink">~${brl(typical)}</b> com as compras novas` : " · compras novas entram a cada atualização"}`;
  return `<div class="card">
      <div class="row"><div class="label">Fatura de ${mon(m.month)}${banks.length === 1 ? ` · ${esc(bankName(banks[0]))}` : ""}</div><b>${brl(m.amount)}</b></div>
      <div class="muted sm">${sub}</div>
      <div class="list mt6">${rows.map((r) => {
        const last = r.n && r.of && r.n === r.of;
        const when = r.date ? `compra ${ddmm(r.date)}` : "";
        return `<div><span class="l"><span class="find" data-find="${esc(r.name)}">${esc(r.name)}</span><small>${when}${r.brought ? ` · antecipada ${ddmm(r.brought)}` : last ? " · última" : r.of ? "" : " · à vista"}</small></span><span class="nw">${r.of ? `<span class="pl">${r.n}/${r.of}</span> ` : ""}<b>${brl(r.amount, 2)}</b></span></div>`;
      }).join("")}</div>
      ${m.rows.length > rows.length ? `<button class="lnk mt6" data-a="all-lines">mostrar todas (${m.rows.length}) ›</button>` : ""}
    </div>`;
}
