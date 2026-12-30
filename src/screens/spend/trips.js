// Gastos › Viagens: each trip from the rules file's `projects` (src/lib/projects.js), whole: what is already billed,
// on the open bill, the installments still to come, what is paid outside the card, and every purchase. It counts in
// the cycle target like any other spending; this shows it in one place. Início keeps one row per trip.
import { brl, ddmm, esc, MES } from "../../lib/format.js";
import { niceName } from "../../lib/recurring.js";
import { bankName } from "../../lib/model.js";
import { tripDollars, DAILY } from "../../lib/tripmoney.js";

export const id = "trips";
export const label = "Viagens";

const days = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
export function tripChip(p, today) {
  if (!p.start) return "";
  const d = days(today, p.start);
  return d > 0 ? `faltam ${d} dias` : p.end && today <= p.end ? "em viagem" : "terminou";
}
const mon = (ym) => `${MES[Number(ym.slice(5)) - 1]}/${ym.slice(2, 4)}`;
const fx = (e) => (e.currency === "BRL" ? brl(e.amount, 2) : `${e.currency === "USD" ? "US$" : e.currency} ${e.amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const us = (n, d = 2) => `US$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const dailyOf = (ctx, p) => ctx?.data?.settings?.tripDaily?.[p.id] ?? DAILY;
const money = (p, t, ctx, perDay = dailyOf(ctx, p)) => tripDollars(p, { snapshot: ctx?.data?.snapshot, log: ctx?.data?.usdLog, perDay, today: t.today, rate: ctx?.data?.snapshot?.fx?.USD || null });

const line = (l, small, v, tone = "") => `<div><span class="l">${l}${small ? `<small>${small}</small>` : ""}</span><b class="nw ${tone}">${v}</b></div>`;
function dollarHead(m) {
  if (m.phase === "before") return `<div class="hero-row mt6"><span class="kpi">${us(Math.abs(m.miss))}</span><span class="muted">${m.miss > 0 ? "para comprar" : "de sobra"}</span></div>
      <div class="muted sm">${m.miss <= 0 ? "o saldo em dólar já cobre" : m.missBrl ? `≈ ${brl(m.missBrl)} no dólar de hoje, sem taxas` : "sem a cotação de hoje"}</div>`;
  if (m.phase === "after") return `<div class="hero-row mt6"><span class="kpi">${m.spent == null ? "—" : us(m.spent)}</span><span class="muted">gastos no dia a dia</span></div>`;
  return `<div class="hero-row mt6"><span class="kpi${m.left < 0 ? " bad" : ""}">${us(Math.max(0, m.left), 0)}</span><span class="muted">por dia até o fim</span></div>
      <div class="muted sm">${m.left < 0 ? `faltam ${us(m.due - m.balance)} para o que ainda vai pagar` : m.due ? `já separados ${us(m.due)} que ainda vai pagar` : "contando hoje"}</div>`;
}
function dollarRows(m) {
  const bal = `Saldo ${m.banks.length === 1 ? `na ${esc(bankName(m.banks[0]))}` : "em dólar"}`;
  if (m.phase === "before") return `<div class="list">${m.extras.map((e) => line(esc(e.name), e.due ? `paga em ${ddmm(e.due)}` : "", us(e.amount))).join("")}${line("Dia a dia", `${m.days} dias × ${us(m.perDay, 0)}`, us(m.daily))}${line(bal, "", `− ${us(m.balance)}`, "ok")}</div>
      <div class="muted sm">Só com o saldo de hoje, dá <b class="ink">${us(m.covers, 0)} por dia</b>.</div>`;
  const none = m.spent == null;
  return `<div class="list">${m.phase === "during" ? line("Gasto até agora", none ? "aparece depois de duas atualizações na viagem" : "pela queda do saldo em dólar", none ? "—" : us(m.spent)) : ""}${line("Média por dia", `planejado ${us(m.perDay, 0)}`, none ? "—" : us(m.avg, 0), !none && m.avg > m.perDay * 1.1 ? "bad" : "")}${line(bal, "", us(m.balance))}</div>
      <div class="muted xs">Compras em outro cartão ficam fora.</div>`;
}
function dollarCard(p, m) {
  if (!m) return "";
  return `<div class="card" data-usd="${esc(p.id)}"><div class="row"><span class="label">Dólar da viagem</span>${m.phase === "during" ? `<span class="chip">dia ${m.day} de ${m.days}</span>` : m.rate ? `<span class="muted sm">US$ 1 = ${brl(m.rate, 2)}</span>` : ""}</div>
      <div data-usd-head>${dollarHead(m)}</div>
      ${m.phase === "after" ? "" : `<label class="blk mt10"><span class="row"><span>Gasto por dia</span><b data-usd-day>${us(m.perDay, 0)}</b></span><input type="range" min="10" max="300" step="5" value="${m.perDay}" aria-label="Gasto por dia em dólar"></label>`}
      <div data-usd-rows>${dollarRows(m)}</div></div>`;
}

// The slider redraws what is around it, never itself (that would end the drag); the choice is saved when it is let go.
export function bind(pane, t, ctx) {
  pane.querySelectorAll("[data-usd]").forEach((el) => {
    const p = t.projects.find((x) => x.id === el.dataset.usd), r = el.querySelector("input");
    if (!r) return;
    r.addEventListener("input", () => {
      const m = money(p, t, ctx, Number(r.value));
      el.querySelector("[data-usd-day]").textContent = us(m.perDay, 0);
      el.querySelector("[data-usd-head]").innerHTML = dollarHead(m);
      el.querySelector("[data-usd-rows]").innerHTML = dollarRows(m);
    });
    r.addEventListener("change", () => ctx.update((d) => ({ ...d, settings: { ...(d.settings || {}), tripDaily: { ...(d.settings?.tripDaily || {}), [p.id]: Number(r.value) } } })));
  });
}

export function render(t, ctx) {
  const list = t.projects || [];
  if (!list.length) return '<div class="card empty"><b>Nenhuma viagem</b>Uma viagem entra pelo arquivo de regras (<code>projects</code>): as compras dela no cartão, pelo nome e dia, e o que é pago fora.</div>';
  return list.map((p) => card(p, t.today, dollarCard(p, money(p, t, ctx)))).join("");
}

function card(p, today, usd) {
  const chip = tripChip(p, today);
  const when = p.start ? `${ddmm(p.start)}${p.end ? ` → ${ddmm(p.end)}/${p.end.slice(2, 4)}` : ""}` : "";
  const parts = [["Já faturado", p.billed], ["Na fatura aberta (este ciclo)", p.open], [`Parcelas por vir${p.lastAhead ? ` · até ${mon(p.lastAhead)}` : ""}`, p.ahead]].filter(([, v]) => v > 0);
  const extras = p.extras.map((e) => `<div><span class="l">${esc(e.name)}<small>${e.due ? `paga em ${ddmm(e.due)}` : "fora do cartão"}</small></span><span class="nw">${fx(e)}${e.currency !== "BRL" ? `<small class="muted"> ${e.brl ? `≈ ${brl(e.brl)}` : "sem cotação"}</small>` : ""}</span></div>`).join("");
  const buys = p.buys.map((b) => `<div><span class="l"><span class="find" data-find="${esc(niceName(b.name))}">${esc(niceName(b.name))}</span><small>${ddmm(b.bought)}${b.n > 1 ? ` · ${b.n}x` : " · à vista"}</small></span><b class="nw">${brl(b.amount, 2)}</b></div>`).join("");
  return `<div class="card">
      <div class="row"><div class="label">${esc(p.name)}${when ? ` · ${when}` : ""}</div>${chip ? `<span class="chip">${chip}</span>` : ""}</div>
      <div class="row mt6"><div class="hero-row"><span class="kpi">${brl(p.total)}</span><span class="muted">no total</span></div></div>
      <div class="muted sm">${brl(p.card)} no cartão${p.outside ? ` · ${brl(p.outside)} fora` : ""}</div>
      <div class="dlist mt8">${parts.map(([l, v]) => `<div><span>${l}</span><span>${brl(v)}</span></div>`).join("")}</div>
    </div>
    ${usd}
    ${extras ? `<div class="sec">Pago fora do cartão</div><div class="card"><div class="list">${extras}</div></div>` : ""}
    ${buys ? `<div class="sec">Compras no cartão · ${p.buys.length}</div><div class="card"><div class="list">${buys}</div></div>` : ""}`;
}
