// Gastos › Ciclo: the detail behind Início's cycle card. How the spending got here day by day, what is inside and
// outside the target, and what came in against what went out.
import { brl, MESES, ddmm, MES, esc } from "../../lib/format.js";
import { ONE_OFF } from "../../lib/spend.js";
import { paceLabel } from "../../lib/pace.js";

export const id = "cycle";
export const label = "Ciclo";

export function render(t) {
  const { month: v, left: l, pace: p } = t;
  return `${curveCard(t, v, p)}
    ${insideCard(t, v, p)}
    ${leftoverCard(v, l)}`;
}

// The way here: the card's spending day by day against the way that closes on the target.
function curveCard(t, v, p) {
  const m = Number(v.month.slice(5, 7));
  const say = v.over ? `Passou <b class="bad">${brl(-v.left)}</b> da meta.`
    : p.early ? "Começo do ciclo: cedo para comparar."
    : `Para fechar na meta, hoje estaria em <b class="ink">${brl(p.expected)}</b>.`;
  return `<div class="card">
      <div class="row"><div class="label">${v.cycle ? `Ciclo ${ddmm(v.start)} → ${ddmm(v.end)}` : MESES[m - 1]}</div><span class="chip ${p.tone}">${paceLabel(p, brl)}</span></div>
      <div class="hero-row mt6"><span class="kpi${v.over ? " bad" : ""}">${brl(v.spent)}</span><span class="muted">de ${brl(v.target)} no cartão</span></div>
      ${chart(t.curve, v, t.cardDataTo)}
      <div class="ckey"><span><i style="background:var(${v.over ? "--bad" : "--brand"})"></i>este ${v.cycle ? "ciclo" : "mês"}</span><span><i style="background:var(--ink-3)"></i>ritmo para fechar na meta</span></div>
      <div class="muted sm mt6">${say}${p.projected ? ` Como está indo, fecha em <b class="ink">~${brl(p.projected)}</b>.` : ""}</div>
      <div class="muted xs mt6">${p.usual ? `Ritmo com a forma dos últimos ${p.usual} ${v.cycle ? "ciclos" : "meses"}; as parcelas contam desde o 1º dia.` : "Sem 3 períodos anteriores: ritmo linear."}</div>
    </div>`;
}

// Dashed after dataTo: days the bank has not sent yet.
function chart(curve, v, dataTo) {
  if (!curve?.length) return "";
  const W = 350, H = 168, T = 18, B = 22, X = 4, n = curve.length;
  const max = Math.max(v.target, ...curve.map((c) => Math.max(c.usual, c.spent || 0))) * 1.06;
  const x = (i) => X + (i * (W - 2 * X)) / Math.max(1, n - 1), y = (a) => T + (1 - Math.max(0, a) / max) * (H - T - B);
  const path = (pts) => pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join("");
  const real = curve.filter((c) => c.spent != null).map((c, i) => [x(i), y(c.spent), c.d]);
  if (!real.length) return "";
  const known = dataTo ? real.filter((r) => r[2] <= dataTo) : real, solid = known.length ? known : real.slice(0, 1);
  const gap = real.slice(solid.length - 1), [ex, ey] = real.at(-1), color = `var(${v.over ? "--bad" : "--brand"})`;
  const mid = real.length > 4 && real.length < n - 3; // "hoje" would run into the dates at either end
  return `<svg class="curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gasto no cartão dia a dia: ${brl(v.spent)} até hoje, meta ${brl(v.target)}">
      <line x1="${X}" x2="${W - X}" y1="${y(v.target).toFixed(1)}" y2="${y(v.target).toFixed(1)}" stroke="var(--ink-3)" stroke-dasharray="2 4"/><text x="${X}" y="${(y(v.target) - 5).toFixed(1)}">meta ${brl(v.target)}</text>
      <path d="${path(curve.map((c, i) => [x(i), y(c.usual)]))}" fill="none" stroke="var(--ink-3)" stroke-width="2"/>
      <path d="${path(solid)}L${solid.at(-1)[0].toFixed(1)} ${y(0)}L${solid[0][0].toFixed(1)} ${y(0)}Z" fill="${color}" opacity=".13"/>
      <path d="${path(solid)}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
      ${gap.length > 1 ? `<path d="${path(gap)}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 4"/>` : ""}
      <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4.5" fill="${color}"/>
      <text x="${X}" y="${H - 5}">${ddmm(v.start)}</text>${mid ? `<text x="${ex.toFixed(1)}" y="${H - 5}" text-anchor="middle">hoje</text>` : ""}<text x="${W - X}" y="${H - 5}" text-anchor="end">${ddmm(v.end)}</text></svg>`;
}

// What still comes out of the target before the close, what part of it is a trip, and what never passes by the card.
function insideCard(t, v, p) {
  const row = (name, sub, amount) => `<div><span class="l">${name}<small>${sub}</small></span><b class="nw">${brl(amount)}</b></div>`;
  const inside = [...p.committed.map((c) => row(esc(c.name), `ainda vem, ${ddmm(c.date)}`, c.amount)),
    ...(t.projects || []).filter((x) => x.open > 0).map((x) => row(esc(x.name), "parte da viagem já no gasto", x.open))].join("");
  const out = v.accountSpent > 0 ? row("Pix e conta", "não passa pelo cartão", v.accountSpent) : "";
  if (!inside && !out) return "";
  return `<div class="card">${inside ? `<div class="label">Dentro da meta</div><div class="list">${inside}</div>` : ""}
      ${out ? `<div class="label${inside ? " mt10" : ""}">Fora da meta</div><div class="list">${out}</div>` : ""}</div>`;
}

const tone = (x) => (x < 0 ? "bad" : "ok");
const num = (n) => Math.round(n).toLocaleString("pt-BR");
const signed = (x) => `${x < 0 ? "−" : "+"} ${brl(Math.abs(x))}`;

// What came in, what went out and what is left this cycle, with the past cycles' leftover as context.
function leftoverCard(m, l) {
  const now = l?.now;
  if (!now && !l?.n) return "";
  const bars = l?.history.map((h) => h.regular) || [];
  const max = Math.max(1, ...bars.map(Math.abs));
  const spark = bars.map((x, i) => `<i style="height:${Math.max(6, (Math.abs(x) / max) * 100)}%;background:var(${x < 0 ? "--bad" : "--brand"})" title="${MES[Number(l.history[i].month.slice(5)) - 1]}: ${brl(x)}"></i>`).join("");
  return `<div class="card">
      <div class="label">Entradas · gastos · sobra</div>
      ${now ? `<div class="stats">
        <div class="stat"><span class="muted sm">Entradas</span><b>${brl(now.income)}</b><span class="muted sm">salário ${num(now.salary)}</span></div>
        <div class="stat"><span class="muted sm">Gastos</span><b>${brl(now.spent)}</b>${m.yearAgo ? `<span class="muted sm">cartão ${num(m.yearAgo.cardNow)}</span>` : ""}</div>
        <div class="stat"><span class="muted sm">Sobra</span><b class="${tone(now.left)}">${signed(now.left)}</b><span class="muted sm">até agora</span></div>
      </div>` : ""}
      ${l?.n ? `<div class="row muted sm mt8"><span>Média ${l.n} ciclos: sobra <b class="${tone(l.avg.left)}">${brl(l.avg.left)}</b></span>${m.yearAgo ? `<span>há 1 ano (cartão): ${brl(m.yearAgo.card)}</span>` : ""}</div>
      <div class="spark" role="img" aria-label="Sobra por ciclo">${spark}</div>
      ${l.avg.oneOff ? `<div class="muted xs">Sem entradas avulsas ≥ ${brl(ONE_OFF)} (${brl(l.avg.oneOff)} no período).</div>` : ""}` : ""}
    </div>`;
}
