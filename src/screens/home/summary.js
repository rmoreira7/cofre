// Início › Resumo (v2, mock inicio-v2 approved 2026-12-14): each card opens the sub-tab where it is dealt with, marked
// only by the › on its right edge. The cycle first, then Decisões (always shown, so an empty board reads "em dia").
import { brl, mil, ddmm, esc, MES } from "../../lib/format.js";
import { agendaRow } from "../../ui/agenda.js";
import { agendaTotals } from "../../lib/agenda.js";
import { paceLabel } from "../../lib/pace.js";
import { tripChip } from "../spend/trips.js";

export const id = "summary";
export const label = "Resumo";

export function render(t) {
  const { v, board, upcoming = [] } = t;
  return `${cycleSummary(v)}
    ${decisionsSummary(board.open, upcoming)}
    ${(v.projects || []).map((p) => tripRow(p, v.today)).join("")}
    ${foundSummary(v.recurring)}
    ${timelineCard(v.timeline)}
    ${wealthSummary(v)}
    ${billsSummary(v)}`;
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
  const p = m.target ? (spent / m.target) * 100 : 0;
  const free = over ? `<b class="bad">${brl(spent - m.target)} acima da meta</b>` : `${brl(v.pace ? v.pace.perDay : m.perDay)}/dia livre até ${ddmm(m.end)}`;
  return `<button class="card tap-card sum-card" data-go="spend:cycle">
      <div class="row"><div class="label">${m.cycle ? `Ciclo ${ddmm(m.start)} → ${ddmm(m.end)}` : `${MES[Number(m.month.slice(5)) - 1]}/${m.month.slice(2, 4)}`}</div><span class="chip${over ? " bad" : p > 80 ? " warn" : ""}">faltam ${m.daysLeft} ${m.daysLeft === 1 ? "dia" : "dias"}</span></div>
      <div class="hero-row mt6"><span class="kpi">${brl(spent)}</span><span class="muted">de ${brl(m.target)} no cartão</span></div>
      <div class="track goal-track mt8"><div class="fill" style="width:${Math.min(100, p)}%;background:var(${over ? "--bad" : p > 80 ? "--warn" : "--brand"})"></div></div>
      <div class="muted sm mt8">${v.pace ? `<b class="${v.pace.tone}">${paceLabel(v.pace, brl)}</b> · ` : ""}${free}</div>
      <div class="muted sm">Pix e conta ${brl(m.accountSpent)}${v.pace?.committedTotal ? ` · ainda vêm ${brl(v.pace.committedTotal)} de contas` : ""}</div>
      ${weekRow(v.week)}
    </button>`;
}

// Every connected bank together: what is his, and the joint account's investments he manages (its checking is the
// household's and is already out of the total, src/lib/model.js holdings).
function wealthSummary(v) {
  const x = v.income;
  const perMonth = x?.cdiDaily && x.all.net > 0;
  const joint = v.wealth.banks.filter((b) => b.joint && b.total > 0), managed = joint.reduce((a, b) => a + b.total, 0);
  return `<button class="card tap-card sum-card" data-go="investments:wallet">
      <div class="label">Patrimônio</div>
      <div class="hero-row mt6"><span class="kpi">${mil(v.wealth.total)}</span></div>
      ${perMonth ? `<div class="muted sm">rende ≈ <b class="ok">${brl(x.all.net)}/mês</b> líquido</div>` : ""}
      ${managed > 0 ? `<div class="split mt8"><div class="tile"><span class="muted sm">Seu</span><b>${mil(v.wealth.total - managed)}</b></div><div class="tile"><span class="muted sm">${joint.map((b) => esc(b.name)).join(" + ")} <span class="chip joint chip-s">sob sua gestão</span></span><b>${mil(managed)}</b><span class="muted sm">só as aplicações</span></div></div>` : ""}
    </button>`;
}

function billsSummary(v) {
  const live = v.cards.filter((c) => c.bill > 0 || c.used > 0);
  if (!live.length) return "";
  const ahead = v.installments?.total || 0;
  return `<button class="card tap-card sum-card" data-go="spend:bills">
      <div class="label">Faturas</div>
      <div class="muted">${live.map((c) => `${esc(c.name)} <b class="ink">${brl(c.bill)}</b>${c.due ? ` ${ddmm(c.due)}` : ""}`).join(" · ")}</div>
      ${live.some((c) => c.paid) ? `<div class="muted sm"><span class="ok">✓</span> ${live.filter((c) => c.paid).map((c) => `${esc(c.name)} ${MES[Number(c.paid.due.slice(5, 7)) - 1]} paga`).join(" · ")}</div>` : ""}
      ${ahead > 0 ? `<div class="muted sm">${brl(ahead)} já parcelado nas próximas</div>` : ""}
    </button>`;
}


// The next 30 days: what moves the accounts gets its own line; the small charges that only land on the card bill
// become one line (they are paid with the bill). The whole list (30 or 90 days) is Início › Agenda.
const SHOWN = 5;
const onCard = (e) => e.card && !e.late && !e.paid && e.kind !== "bill";
function timelineCard(list) {
  if (!list?.length) return "";
  const pay = agendaTotals(list).pay;
  const card = list.filter(onCard), rest = list.filter((e) => !onCard(e));
  const rows = rest.map((e) => ({ date: e.date, html: agendaRow(e) }));
  if (card.length > 1) rows.push({ date: card[0].date, html: cardRow(card) });
  else if (card.length) rows.push({ date: card[0].date, html: agendaRow(card[0]) });
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const shown = rows.slice(0, SHOWN), hidden = rows.slice(SHOWN).length;
  return `<button class="card tap-card sum-card" data-go="home:agenda">
    <div class="row"><div class="label">Próximos 30 dias</div><span class="muted sm">${pay ? `a pagar ${brl(pay)}` : "entra · sai · vence"}</span></div>
    <div class="tl mt6">${shown.map((r) => r.html).join("")}</div>
    ${hidden ? `<div class="muted sm">+ ${hidden} na Agenda</div>` : ""}</button>`;
}

function cardRow(list) {
  const total = list.reduce((a, e) => a + Math.abs(e.amount || 0), 0);
  const [, mo, d] = list[0].date.split("-"), last = list.at(-1).date;
  const names = [...list].sort((a, b) => Math.abs(b.amount || 0) - Math.abs(a.amount || 0)).map((e) => `${esc(e.name)} ${Math.round(Math.abs(e.amount || 0))}`).join(" · ");
  return `<div><span class="d"><b>${d}</b>${MES[Number(mo) - 1]}</span><i class="dot" style="background:var(--c-bills)"></i><span class="t">${list.length} cobranças no cartão até ${ddmm(last)}<small>${names}</small></span><span class="amt"><b>− ~${brl(total)}</b></span></div>`;
}

// This week against its own budget (src/lib/pace.js weekBudget), in one line at the foot of the cycle card.
function weekRow(w) {
  if (!w) return "";
  if (w.over) return `<div class="wk1"><span><b class="ink">Semana</b> ${brl(w.spent)}</span><span class="bad">${brl(w.by)} acima da meta</span></div>`;
  const pct = Math.min(100, (w.spent / w.budget) * 100), over = w.left < 0;
  return `<div class="wk1"><span><b class="ink">Semana</b> ${brl(w.spent)} de ${brl(w.budget)}</span><span class="mini"><i style="width:${pct}%;background:var(${over ? "--bad" : pct > 80 ? "--warn" : "--brand"})"></i></span><span>${over ? `<b class="bad">${brl(-w.left)} acima</b>` : `sobram <b class="ink">${brl(w.left)}</b>`}</span></div>`;
}
