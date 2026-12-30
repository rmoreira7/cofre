// Início › Resumo (mock inicio-vencimentos-v1, approved 2026-12-24): Patrimônio by bank first, then the cycle and Decisões
// (always shown, so an empty board reads "em dia"). Each card opens the sub-tab where it is dealt with, marked only by the
// › on its right edge. No card for the bills: Decisões and Próximos 30 dias already have them.
import { brl, mil, pct, ddmm, esc, MES, when as asOf } from "../../lib/format.js";
import { BANKS } from "../../lib/model.js";
import { showBank } from "../investments/wallet.js";
import { agendaRow } from "../../ui/agenda.js";
import { agendaTotals } from "../../lib/agenda.js";
import { paceLabel } from "../../lib/pace.js";
import { tripChip } from "../spend/trips.js";
import { runMissing } from "../../lib/watchdog.js";

export const id = "summary";
export const label = "Resumo";

export function render(t, ctx) {
  const { v, board, upcoming = [] } = t;
  return `${wealthSummary(v)}
    ${watchAlert(ctx)}
    ${cycleSummary(v)}
    ${decisionsSummary(board.open, upcoming)}
    ${timelineCard(v.timeline)}
    ${(v.projects || []).map((p) => tripRow(p, v.today)).join("")}
    ${foundSummary(v.recurring)}`;
}

// Only when the daily Telegram message stopped, and only after this phone has asked: offline it cannot know.
export const watchStopped = (ctx) => Boolean(ctx?.sync && !ctx.sync.err && runMissing(ctx.data?.watchRun));
function watchAlert(ctx) {
  return watchStopped(ctx) ? `<button class="card tap-card sum-card alert-card" data-watchdog data-go="settings:connections"><div class="label">Aviso diário parado</div>
      <div class="mt6">Último aviso: ${asOf(ctx.data.watchRun).text}. Confira as decisões aqui no app.</div></button>` : "";
}

const money = (n) => brl(n, Math.abs(n) < 100 ? 2 : 0);
const when = (d) => (d.days <= 0 ? "hoje" : ddmm(d.due));

// The open decisions, by deadline; the details and the buttons are in Início › Decisões. With none open, one line with
// the next to open.
function decisionsSummary(open, upcoming) {
  if (!open.length) {
    const n = upcoming[0];
    return `<button class="card tap-card sum-card" data-go="home:decisions">
      <div class="row"><div class="label">Decisões</div><span class="muted sm">nenhuma aberta</span></div>
      <div class="muted mt6">${n ? `Próxima: <b class="ink">${esc(n.title)}</b> · abre em ${ddmm(n.opens)}` : "Nada para decidir nos próximos 90 dias."}</div>
    </button>`;
  }
  const shown = open.slice(0, 5);
  return `<button class="card tap-card sum-card alert-card" data-go="home:decisions">
      <div class="row"><div class="label">Decisões</div><span class="chip warn">${open.length} ${open.length === 1 ? "aberta" : "abertas"}</span></div>
      <div class="dlist">${shown.map((d) => `<div><span><b>${when(d)}</b> ${esc(d.title)}${d.joint ? " <small>conjunta</small>" : ""}</span><span class="nw${d.kind === "idle" ? " warn" : ""}">${d.kind === "idle" && d.cost ? `~${money(d.cost)}/dia útil` : d.amount != null ? brl(d.amount) : ""}</span></div>`).join("")}</div>
      ${open.length > shown.length ? `<div class="muted sm">+ ${open.length - shown.length} outras</div>` : ""}
    </button>`;
}

// A trip: one row; the details are in Gastos › Viagens.
function tripRow(p, today) {
  return `<button class="card tap-card sum-card" data-go="spend:trips">
      <div class="row"><div class="label">Viagem · ${esc(p.name)}</div>${tripChip(p, today) ? `<span class="chip">${tripChip(p, today)}</span>` : ""}</div>
      <div class="muted"><b class="ink">${brl(p.total)}</b> no total${p.open ? ` · ${brl(p.open)} nesta fatura` : ""}</div>
    </button>`;
}

// Monthly charges found in the statements that are in no list: a nudge to Ajustes › Contas.
function foundSummary(found) {
  if (!found?.length) return "";
  return `<button class="card tap-card sum-card" data-go="settings:bills">
      <div class="row"><div class="label">Cobranças recorrentes</div><span class="chip warn">${found.length} ${found.length === 1 ? "nova" : "novas"}</span></div>
      <div class="muted mt6">${found.slice(0, 3).map((r) => `${esc(r.name)} <b class="ink">${brl(r.amount, 2)}</b>`).join(" · ")}</div>
    </button>`;
}

function cycleSummary(v) {
  const m = v.month;
  const { spent, over } = m;
  // Later installments paid now: outside the target, they belong to the months they were due in (src/lib/cardtx.js).
  const brought = v.cards.reduce((a, c) => a + (c.brought || 0), 0);
  const later = (v.bills || []).filter((b) => !b.open).reduce((a, b) => a + b.amount, 0); // the same total as Gastos › Parcelas
  const p = m.target ? (spent / m.target) * 100 : 0;
  const free = over ? `<b class="bad">${brl(spent - m.target)} acima da meta</b>` : `${brl(v.pace ? v.pace.perDay : m.perDay)}/dia livre até ${ddmm(m.end)}`;
  return `<button class="card tap-card sum-card" data-go="spend:cycle">
      <div class="row"><div class="label">${m.cycle ? `Ciclo ${ddmm(m.start)} → ${ddmm(m.end)}` : `${MES[Number(m.month.slice(5)) - 1]}/${m.month.slice(2, 4)}`}</div><span class="chip${over ? " bad" : p > 80 ? " warn" : ""}">faltam ${m.daysLeft} ${m.daysLeft === 1 ? "dia" : "dias"}</span></div>
      <div class="hero-row mt6"><span class="kpi">${brl(spent)}</span><span class="muted">de ${brl(m.target)} no cartão</span></div>
      <div class="track goal-track mt8"><div class="fill" style="width:${Math.min(100, p)}%;background:var(${over ? "--bad" : p > 80 ? "--warn" : "--brand"})"></div></div>
      <div class="muted sm mt8">${v.pace && !over ? `<b class="${v.pace.tone}">${paceLabel(v.pace, brl)}</b> · ` : ""}${free}</div>
      <div class="muted sm">Pix e conta ${brl(m.accountSpent)}${v.pace?.committedTotal ? ` · ainda vêm ${brl(v.pace.committedTotal)} de contas` : ""}</div>
      ${weekRow(v.week)}
      ${brought > 0 ? `<div class="brought"><span>Antecipado de faturas futuras<b>${brl(brought)}</b></span><span class="chip ok">já pago</span></div>` : ""}
      ${later > 0 ? `<div class="muted sm mt6">${brl(later)} já parcelado nas próximas faturas</div>` : ""}
    </button>`;
}

// Every connected bank together, one row each (a tap opens its positions in Carteira): what is his, and the joint
// account's investments he manages (its checking is the household's and is already out of the total, src/lib/model.js
// holdings). Banks with no investments share the last line.
const EYE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>`;
const dot = (b) => `<i class="bankdot" style="background:${BANKS[b.label]?.color || "var(--ink-3)"}"></i>`;
function wealthSummary(v) {
  const x = v.income, total = v.wealth.total;
  const banks = v.wealth.banks.filter((b) => b.total > 0), big = banks.filter((b) => b.invested > 0), small = banks.filter((b) => !(b.invested > 0));
  const managed = banks.filter((b) => b.joint).reduce((a, b) => a + b.total, 0);
  const net = (b) => (x?.cdiDaily && x.banks.find((k) => k.label === b.label)?.net) || 0;
  const line = [x?.cdiDaily && x.all.net > 0 ? `rende ≈ <b class="ok">${brl(x.all.net)}/mês</b> líquido` : "", managed > 0 ? `seu ${mil(total - managed)}` : ""].filter(Boolean).join(" · ");
  return `<div class="card">
      <div class="row"><div class="label">Patrimônio</div><button class="eye" data-a="eye" aria-label="Mostrar ou esconder valores">${EYE}</button></div>
      <div class="big">${mil(total)}</div>
      ${line ? `<div class="muted sm">${line}</div>` : ""}
      <div class="stack">${banks.map((b) => `<div style="width:${(b.total / total) * 100}%;background:${BANKS[b.label]?.color || "var(--ink-3)"}"></div>`).join("")}</div>
      ${big.map((b) => `<button class="wb" data-go="investments:wallet" data-wb="${esc(b.label)}">${dot(b)}<span class="n"><b>${esc(b.name)}</b>${b.joint ? ' <span class="chip joint chip-s">sob sua gestão</span>' : ""}<small>${net(b) > 0 ? `rende ≈ ${brl(net(b))}/mês` : b.joint ? "só as aplicações" : "aplicações e conta"}</small></span><span class="a"><b>${mil(b.total)}</b><small>${pct((b.total / total) * 100, 0)}</small></span></button>`).join("")}
      ${small.length ? `<div class="wsmall">${small.map((b) => `<span>${dot(b)}${esc(b.name)} <b>${brl(b.total)}</b></span>`).join("")}</div>` : ""}
    </div>`;
}

export function bind(pane, t, ctx) {
  pane.onclick = (e) => {
    if (e.target.closest('[data-a="eye"]')) ctx.toggleValues();
    const b = e.target.closest("[data-wb]")?.dataset.wb;
    if (b) showBank(b); // main.js then follows data-go to Carteira
  };
}

// The next 30 days, one line per item (the grouped card charges of 0.47.0 were rolled back, Rafael 2026-12-14); the
// whole list (30 or 90 days) is Início › Agenda.
const SHOWN = 7;
function timelineCard(list) {
  if (!list?.length) return "";
  const pay = agendaTotals(list).pay;
  return `<button class="card tap-card sum-card" data-go="home:agenda">
    <div class="row"><div class="label">Próximos 30 dias</div><span class="muted sm">${pay ? `a pagar ${brl(pay)}` : "entra · sai · vence"}</span></div>
    <div class="tl mt6">${list.slice(0, SHOWN).map(agendaRow).join("")}</div>
    ${list.length > SHOWN ? `<div class="muted sm">+ ${list.length - SHOWN} na Agenda</div>` : ""}</button>`;
}

// This week against its own budget (src/lib/pace.js weekBudget), in one line at the foot of the cycle card.
function weekRow(w) {
  if (!w) return "";
  if (w.over) return `<div class="wk1"><span><b class="ink">Semana</b> ${brl(w.spent)}</span><span class="bad">${brl(w.by)} acima da meta</span></div>`;
  const pct = Math.min(100, (w.spent / w.budget) * 100), over = w.left < 0;
  return `<div class="wk1"><span><b class="ink">Semana</b> ${brl(w.spent)} de ${brl(w.budget)}</span><span class="mini"><i style="width:${pct}%;background:var(${over ? "--bad" : pct > 80 ? "--warn" : "--brand"})"></i></span><span>${over ? `<b class="bad">${brl(-w.left)} acima</b>` : `sobram <b class="ink">${brl(w.left)}</b>`}</span></div>`;
}
