// The Bitcoin card's two trend charts, BTC/USDT and Dólar/Real, over 7, 30 or 90 days. Apart, never on one axis: their
// scales have nothing in common. A finger along a chart reads that day.
import { ddmm, pct } from "../../lib/format.js";
import { usd, PERIODS } from "../../lib/btc.js";

const W = 350, H = 132, TOP = 14, BASE = 108, X = 5;
const KINDS = {
  btc: { name: "BTC / USDT", color: "var(--brand)", paid: "você pagou", text: (n) => `US$ ${usd(n)}` },
  fx: { name: "Dólar / Real", color: "var(--c-travel)", paid: "no dia da compra", text: (n) => `R$ ${usd(n, 2)}` },
};

// at = the day under the finger (index), or null for today. The change is always from the first day shown.
export function trendChart(kind, b, days, n, at = null) {
  const k = KINDS[kind], pts = days.slice(-n - 1), last = pts.length - 1, i = at == null ? last : Math.max(0, Math.min(last, at));
  const paid = kind === "btc" ? b.paid : b.brl, all = [...pts.map((p) => p[1]), paid];
  const lo0 = Math.min(...all), hi0 = Math.max(...all), pad = (hi0 - lo0 || hi0) * 0.08, lo = lo0 - pad, hi = hi0 + pad;
  const x = (j) => (X + (j * (W - 2 * X)) / last).toFixed(1), y = (v) => (TOP + ((hi - v) / (hi - lo)) * (BASE - TOP)).toFixed(1);
  const line = (v, dash) => `<line x1="${X}" x2="${W - X}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ink-3)" stroke-dasharray="${dash}"/>`;
  const limits = kind === "btc" ? [["−10%", b.low], ["+10%", b.high]].filter(([, v]) => v > lo && v < hi) : [];
  const path = pts.map((p, j) => `${j ? "L" : "M"}${x(j)} ${y(p[1])}`).join(""), bought = pts.findIndex((p) => p[0] === b.d);
  const change = (pts[i][1] / pts[0][1] - 1) * 100, tone = kind === "fx" || Math.abs(change) < 0.05 ? "muted" : change < 0 ? "bad" : "ok";
  return `<div class="row"><b>${k.name}</b><span class="nw"><b>${k.text(pts[i][1])}</b> <b class="sm ${tone}">${change < 0 ? "− " : "+ "}${pct(Math.abs(change), 1)}</b></span></div>
      <div class="ckey"><span><i class="dash"></i>${k.paid} ${k.text(paid)}</span>${limits.length ? `<span><i class="dots"></i>avisa a ${limits.length === 2 ? "±10%" : limits[0][0]}</span>` : ""}</div>
      <svg class="curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="${k.name} nos últimos ${last} dias">${line(paid, "5 4")}${limits.map(([, v]) => line(v, "1 4")).join("")}
        <path d="${path}L${x(last)} ${BASE}L${x(0)} ${BASE}Z" fill="${k.color}" opacity=".12"/><path d="${path}" fill="none" stroke="${k.color}" stroke-width="2.5" stroke-linejoin="round"/>
        ${bought >= 0 ? `<circle cx="${x(bought)}" cy="${y(pts[bought][1])}" r="4" fill="var(--surface)" stroke="var(--ink)" stroke-width="2"/>` : ""}<circle cx="${x(i)}" cy="${y(pts[i][1])}" r="4.5" fill="${k.color}"/>
        <text x="${X}" y="${H - 5}">${ddmm(pts[0][0])}</text><text x="${W - X}" y="${H - 5}" text-anchor="end">${i === last ? "hoje" : ddmm(pts[i][0])}</text></svg>`;
}

// Today's point is the card's own price, so the chart and the value above it never disagree.
const withNow = (b, days) => ({ btc: [...days.btc.slice(0, -1), [days.btc.at(-1)[0], b.now]], fx: [...days.fx.slice(0, -1), [days.fx.at(-1)[0], b.rate]] });

export function trendCharts(b, days, n) {
  if (!days) return '<div class="muted sm mt10">Os gráficos aparecem na próxima atualização.</div>';
  const d = withNow(b, days);
  return `<div class="seg">${PERIODS.map((p) => `<button data-days="${p}" class="${p === n ? "on" : ""}" aria-pressed="${p === n}">${p} dias</button>`).join("")}</div>
      ${Object.keys(KINDS).map((k) => `<div class="tr" data-chart="${k}">${trendChart(k, b, d[k], n)}</div>`).join("")}`;
}

export function bindTrend(box, b, days, period) {
  if (!days) return;
  const d = withNow(b, days);
  box.querySelectorAll("[data-days]").forEach((el) => el.addEventListener("click", () => {
    period.set(Number(el.dataset.days));
    box.innerHTML = trendCharts(b, days, period.get());
    bindTrend(box, b, days, period);
  }));
  box.querySelectorAll("[data-chart]").forEach((el) => {
    const draw = (at) => { el.innerHTML = trendChart(el.dataset.chart, b, d[el.dataset.chart], period.get(), at); };
    let shown = null;
    const move = (e) => {
      const r = el.getBoundingClientRect(), n = Math.min(period.get(), d[el.dataset.chart].length - 1);
      const at = Math.max(0, Math.min(n, Math.round((((e.clientX - r.left) / r.width) * W - X) / (W - 2 * X) * n)));
      if (at !== shown) { shown = at; draw(at); }
    };
    // The chart is redrawn under the finger: the events stay on this box, which is not.
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture?.(e.pointerId); move(e); });
    el.addEventListener("pointermove", move);
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(end, () => { if (shown != null) { shown = null; draw(null); } });
  });
}
