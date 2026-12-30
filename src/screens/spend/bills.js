// Gastos › Fatura: each card's open bill and its lines. Gastos › Parcelas: the bills after it, one bar per month (only the
// installments already posted), and the lines of the month tapped. Apart again since 0.53.0 (Rafael: the merged one of
// 0.49.0 hid which bill is the current one). Rebuilt from the snapshot on every refresh.
import { brl, pct, ddmm, esc, MES } from "../../lib/format.js";
import { bankName } from "../../lib/model.js";

export const id = "bills";
export const label = "Fatura";

const FIRST = 12;
let picked = null; // Parcelas: "YYYY-MM"; null = the next bill
const showAll = { open: false, ahead: false };

const mon = (ym) => `${MES[Number(ym.slice(5)) - 1]}/${ym.slice(2, 4)}`;
const k = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(n)));

export function enter() { showAll.open = false; }

const aheadOf = (t) => (t.bills || []).filter((m) => !m.open);
const total = (months) => months.reduce((a, m) => a + m.amount, 0);

export function render(t) {
  const open = (t.bills || []).find((m) => m.open), ahead = aheadOf(t);
  const top = topCard(t.cards);
  const link = ahead.length ? `<button class="card tap-card sum-card" data-go="spend:installments"><div class="row"><span><b>${brl(total(ahead))}</b> já parcelado nas próximas faturas</span><span class="lnk">Parcelas</span></div></button>` : "";
  return `${top || (open ? "" : '<div class="card empty"><b>Sem fatura aberta</b>Nenhum cartão com fatura agora.</div>')}${open ? linesCard(open, showAll.open, 0) : ""}${link}`;
}

export function bind(pane, t, ctx, { repaint }) {
  pane.onclick = (e) => {
    if (e.target.closest('[data-a="all-lines"]')) { showAll.open = true; repaint(); }
  };
}

export const installments = {
  id: "installments",
  label: "Parcelas",
  enter() { picked = null; showAll.ahead = false; },
  render(t) {
    const months = aheadOf(t);
    if (!months.length) return '<div class="card empty"><b>Nada parcelado</b>Nenhuma parcela lançada para depois da fatura aberta.</div>';
    const sel = months.find((m) => m.month === picked) || months[0];
    return `${monthsCard(months, sel)}${linesCard(sel, showAll.ahead, typicalOf(t.cards, sel))}`;
  },
  bind(pane, t, ctx, { repaint }) {
    pane.onclick = (e) => {
      const m = e.target.closest("[data-bm]")?.dataset.bm;
      if (m) { picked = m; showAll.ahead = false; repaint(); return; }
      if (e.target.closest('[data-a="all-lines"]')) { showAll.ahead = true; repaint(); }
    };
  },
};

// What the cards on this bill usually close at (median of the last bills), for a month that only has installments yet.
const typicalOf = (cards, m) => (m.open ? 0 : Math.max(0, ...cards.filter((c) => m.rows.some((r) => r.bank === c.bank)).map((c) => c.typical || 0)));

// The bill to pay now, and the other cards' under it. A card that tags its charges (Nubank) leads.
function topCard(cards) {
  const live = cards.filter((c) => c.bill > 0 || c.used > 0);
  const main = live.find((c) => c.exact) || live[0];
  if (!main) return "";
  const state = (c) => `${c.closed ? "fechada" : "aberta"}${c.due ? `, vence ${ddmm(c.due)}` : ""}${c.closed && c.partPaid ? ` · ${brl(c.partPaid)} já pagos` : ""}`;
  const lim = (c) => (c.limit ? `${pct((c.used / c.limit) * 100, 0)} do limite` : "");
  const paid = (c) => (c.paid ? `<span class="ok sm nw">✓ ${mon(c.paid.due.slice(0, 7))} paga, ${brl(c.paid.total)}</span>` : "");
  const others = live.filter((c) => c !== main).map((c) => `<div><span class="l"><b>${esc(c.name)} · ${brl(c.bill)}</b><small>${[state(c), lim(c)].filter(Boolean).join(" · ")}</small></span>${paid(c)}</div>`).join("");
  return `<div class="card">
      <div class="row"><div class="label">Fatura · ${esc(main.name)}</div>${paid(main)}</div>
      <div class="hero-row mt6"><span class="kpi">${brl(main.bill)}</span><span class="muted">${state(main)}</span></div>
      ${lim(main) ? `<div class="muted sm">${lim(main)}</div>` : ""}
      ${others ? `<div class="list mt6">${others}</div>` : ""}
    </div>`;
}

// One bar per bill after the open one; tap a bar to list its lines.
function monthsCard(months, sel) {
  const max = Math.max(...months.map((m) => m.amount), 1);
  return `<div class="card"><div class="label">Próximas faturas</div>
      <div class="hero-row mt6"><span class="kpi">${brl(total(months))}</span><span class="muted">já parcelado</span></div>
      <div class="bill-bars pick" role="tablist">${months.map((m) => `<button role="tab" data-bm="${m.month}" class="${m === sel ? "sel" : ""}" aria-selected="${m === sel}" aria-label="Fatura de ${mon(m.month)}: ${brl(m.amount)}">
          <b>${k(m.amount)}</b><i style="height:${Math.max(3, (m.amount / max) * 72)}px"></i><span>${MES[Number(m.month.slice(5)) - 1]}</span></button>`).join("")}</div>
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
