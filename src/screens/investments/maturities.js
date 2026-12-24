// Investimentos › Vencimentos: the maturity ladder (today and in 12 months), and one list of what matures with how to
// reinvest it (90 days · 12 months · all).
import { brl, mil, pct, MES, esc } from "../../lib/format.js";
import { bankName } from "../../lib/model.js";
import { maturitiesIcs } from "../../lib/ics.js";
import { calendarEvents, syncCalendar, SCOPE } from "../../lib/gcal.js";
import { requestToken } from "../../lib/gauth.js";
import { listsOf } from "../../lib/lists.js";
import { localToday } from "../../lib/format.js";
import { download } from "../../ui/shell.js";
import { earnTiles } from "../../ui/earn.js";

export const id = "maturities";
export const label = "Vencimentos";

let filter = "365";

export function render(t) {
  const { mat, lad, reserve } = t;
  const sub = mat.total ? `${[...new Set(mat.rows.map((r) => bankName(r.bank) + (r.joint ? " (conjunta)" : "")))].join(" + ")} · ${mil(mat.total)}` : "";
  return `    <div class="row mb10"><div class="sub">${esc(sub)}</div><span class="row"><button class="lnk" data-a="gcal">${CAL_ICON} Google Agenda</button><button class="lnk muted" data-a="ics">.ics</button></span></div>
    <div class="muted sm mb10" data-gstat role="status"></div>
    <div class="card muted sm" data-icshint hidden>${ICS_HINT}</div>
    ${lad.total ? ladderCard(lad, reserve, t.kept) : ""}
    <div class="seg">${[["90", "90 dias"], ["365", "12 meses"], ["all", "Todos"]].map(([f, l]) => `<button data-f="${f}" class="${f === filter ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="card" data-list></div>
`;
}

export function bind(pane, t, ctx) {
  const { mat } = t;
  const list = pane.querySelector("[data-list]");
  const paint = () => {
    const rows = mat.rows.filter((r) => r.days >= 0 && (filter === "all" || r.days <= +filter));
    const dates = [...new Set(rows.map((r) => r.due))].sort();
    const plan = new Map(t.lad.plan.map((p) => [p.due, p]));
    const liquid = mat.liquid.map((p) => `<div class="mat"><div class="date soon"><b>D+0</b><small>diária</small></div><div><b>${esc(p.bankName)} · ${esc(p.label)}${p.joint ? " · conjunta" : ""}</b><div class="muted">${esc(p.rate)}</div><div class="mt4"><span class="chip">liquidez diária</span></div></div><b>${brl(p.balance)}</b></div>`);
    list.innerHTML = `<div class="row"><div class="label">Vence e reinveste</div><span class="muted sm">${dates.length} ${dates.length === 1 ? "data" : "datas"}</span></div>${
      dates.map((d) => dateRow(rows.filter((r) => r.due === d), plan.get(d))).concat(liquid).join("") || '<div class="muted mt6">Nada neste período.</div>'}
      ${dates.length ? `<div class="muted sm mt8">Toque numa linha para ver aplicado, receita e IR. O plano cobre 12 meses, um CDB a cada ~R$ 7 mil, e se refaz com o que de fato venceu e foi aplicado.</div>` : ""}`;
  };

  const gstat = pane.querySelector("[data-gstat]");
  let syncing = false;
  const gcal = async () => {
    const g = ctx.data.gcal;
    if (!g?.clientId) { ctx.go("settings", "connections"); return; }
    if (syncing) return;
    syncing = true; gstat.className = "muted sm mb10"; gstat.textContent = "Entrando no Google…";
    try {
      const token = await requestToken({ clientId: g.clientId, scope: SCOPE });
      gstat.textContent = "Enviando para a agenda…";
      const today = localToday(), money = (n) => brl(n, 2);
      const want = await calendarEvents({ mat: mat.rows, cards: t.cards, ...listsOf(ctx.data), snapshot: ctx.data.snapshot, today, bankName, money });
      const r = await syncCalendar(want, { token, calId: g.calId, today });
      await ctx.update((d) => ({ ...d, gcal: { ...(d.gcal || {}), calId: r.calId, last: { at: new Date().toISOString(), total: want.length } } }));
      const kinds = { maturity: 0, bill: 0, renewal: 0 };
      for (const e of want) if (e.extendedProperties.private.kind in kinds) kinds[e.extendedProperties.private.kind]++;
      const what = [kinds.maturity && `${kinds.maturity} vencimentos`, kinds.bill && `${kinds.bill} faturas`, kinds.renewal && `${kinds.renewal} renovações`].filter(Boolean).join(", ");
      const bits = [r.added && `${r.added} novos`, r.updated && `${r.updated} atualizados`, r.removed && `${r.removed} removidos`].filter(Boolean);
      gstat.className = "ok sm mb10";
      gstat.textContent = `Agenda Cofre em dia: ${what || "nada pela frente"}${bits.length ? ` (${bits.join(", ")})` : ", nada mudou"}.`;
    } catch (e) {
      gstat.className = "bad sm mb10";
      gstat.textContent = e.status === 403 ? "O Google recusou: confira se a Google Calendar API está ativa e o escopo calendar.app.created foi adicionado." : e.message;
    } finally { syncing = false; }
  };
  pane.onclick = (e) => {
    if (e.target.closest('[data-a="gcal"]')) { gcal(); return; }
    const f = e.target.closest("[data-f]")?.dataset.f;
    if (f) { filter = f; pane.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", b.dataset.f === f)); paint(); }
    if (e.target.closest('[data-a="ics"]')) download("cofre-vencimentos.ics", new Blob([maturitiesIcs(mat.rows.filter((r) => r.days >= 0), { bankName, money: (n) => brl(n, 2) })], { type: "text/calendar" })), pane.querySelector("[data-icshint]").hidden = false;
  };
  paint();
}

// Google Calendar drops colors from imported files, so the color comes from the calendar the events go into.
const ICS_HINT = `<b>Na cor Tangerina, no Google Agenda:</b> no computador, em calendar.google.com, crie uma agenda <b>Cofre</b> e mude a cor dela para <b>Tangerina</b> (uma vez só). Depois: Configurações › Importar e exportar › escolha o arquivo e a agenda Cofre. Importar de novo atualiza os eventos, sem duplicar.`;
const CAL_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>`;
const termTxt = (m) => (m % 12 === 0 ? `${m / 12} ${m === 12 ? "ano" : "anos"}` : `${m} meses`);
const pc = (x) => pct(x * 100, 1);
const toneOf = (share, t) => (Math.abs(share - t) <= 0.03 ? "on" : share > t ? "over" : "under");

// The ladder: one bar per rung against the equal share, and a thin one for where the plan lands in 12 months. The
// daily-liquidity reserve is not a rung: one line under it.
function ladderCard(l, reserve, kept = 0) {
  const t = 1 / l.now.length, plan = l.plan.length > 0, p0 = (x) => pct(x * 100, 0);
  const scale = Math.max(t, ...l.now.map((r) => r.share), ...(plan ? l.with : [])) * 1.05;
  return `<div class="card">
    <div class="row"><div class="label">Escada de vencimentos</div><span class="muted sm">meta ${pc(t)} cada</span></div>
    <div class="r2 hd"><span></span><span></span><span>hoje</span><span>${plan ? `${MES[Number(l.end.slice(5, 7)) - 1]}/${l.end.slice(2, 4)}` : ""}</span></div>
    ${l.now.map((r, k) => `<div class="r2"><span class="k">${r.label}</span><div class="bars"><i class="${toneOf(r.share, t)}" style="width:${(r.share / scale) * 100}%"></i>${plan ? `<i class="fut" style="width:${(l.with[k] / scale) * 100}%"></i>` : ""}<u style="left:${(t / scale) * 100}%"></u></div><b>${p0(r.share)}</b><span class="muted">${plan ? p0(l.with[k]) : ""}</span></div>`).join("")}
    <div class="muted sm mt6">Barra cheia: hoje (laranja sobra, azul falta). ${plan ? "Barra fina: em 12 meses, seguindo o plano. " : ""}Traço: meta.</div>
    ${plan ? `<div class="muted sm">Sem o plano, o maior degrau seria ${p0(Math.max(...l.without))}; com ele, ${p0(Math.max(...l.with))}.</div>` : ""}
    ${reserve > 0 ? `<div class="muted sm mt6">Fora da escada: reserva diária no Nubank, <b class="ink">${brl(reserve)}</b>${kept ? ` livres e ${brl(kept)} separados para a fatura` : ""}.</div>` : ""}
  </div>`;
}

// One due date: what matures (the plan splits the day's sum, so its papers go together), where to reinvest it, and on a
// tap what each paper earned.
function dateRow(rs, plan) {
  const d = rs[0].due, days = rs[0].days, one = rs.length === 1, sum = rs.reduce((a, r) => a + r.balance, 0);
  const gain = rs.every((r) => r.earn) ? rs.reduce((a, r) => a + r.earn.gain, 0) : null;
  const rate = (r) => esc(r.rates.length > 2 ? `${r.n} títulos` : r.rates.join(" / "));
  const tags = [...new Set(rs.flatMap((r) => [r.tag === "brb" ? '<span class="chip bad chip-s">não renovar</span>' : r.tag === "conc" ? '<span class="chip warn chip-s">concentração</span>' : "", r.joint ? `<span class="chip joint chip-s">conjunta · ${esc(bankName(r.bank))}</span>` : ""]))].filter(Boolean).join(" ");
  const buys = plan ? `<span class="rv"><em>Reinvestir</em>${plan.buys.map((b) => `<span class="lbuy">${plan.buys.length > 1 ? `${brl(b.amount)} → ` : ""}${termTxt(b.months)}</span>`).join("")}</span>` : "";
  return `<details class="mv"><summary><span class="date${days <= 90 ? " soon" : ""}"><b>${Number(d.slice(8, 10))}</b><small>${MES[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}</small></span>
      <span class="n"><b>${rs.map((r) => `${esc(r.issuer)}${r.n > 1 ? ` ×${r.n}` : ""}`).join(" + ")}</b><small>${one ? `${rate(rs[0])} · ` : ""}em ${days} dias</small>${tags}</span>
      <span class="a"><b>${brl(sum)}</b>${gain != null ? `<small class="${gain < 0 ? "bad" : "ok"}">${gain < 0 ? "−" : "+"} ${brl(Math.abs(gain))}</small>` : ""}</span>${buys}</summary>
    ${rs.map((r) => `${one ? "" : `<div class="row sm mt8"><b>${esc(r.issuer)} · ${rate(r)}</b><b>${brl(r.balance)}</b></div>`}${earnTiles(r.earn) || (one ? '<div class="muted sm mt6">Sem o valor aplicado deste título.</div>' : "")}`).join("")}</details>`;
}
