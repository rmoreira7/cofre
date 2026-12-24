// Investimentos › Carteira: wealth by bank (the joint account included, tagged); tap a bank for its positions.
import { brl, mil, pct, ddmm, esc, when } from "../../lib/format.js";
import { BANKS } from "../../lib/model.js";
import { btcView, usd } from "../../lib/btc.js";

export const id = "wallet";
export const label = "Carteira";

let openBank = null;
// Início's bank rows open their bank here.
export const showBank = (label) => { openBank = label; };
const money2 = (n) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function render(t, ctx) {
  const b = t.wealth.banks.find((x) => x.label === openBank);
  return `${wealthCard(t.wealth, openBank)}${btcCard(btcView(ctx?.data?.rules?.btc, ctx?.data?.snapshot?.btc))}${b ? positionsCard(b) : ""}`;
}

export function bind(pane, t, ctx, { repaint }) {
  pane.onclick = (e) => {
    const b = e.target.closest("[data-bank]")?.dataset.bank;
    if (b) { openBank = openBank === b ? null : b; repaint(); if (openBank) pane.querySelector("[data-positions]")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  };
}

// Wealth (the joint account included, tagged): total, the split by bank, the big banks as tiles, the small ones (and foreign money) as lines.
function wealthCard(mine, open) {
  const big = mine.banks.filter((b) => b.invested > 0 && b.count > 0);
  const small = mine.banks.filter((b) => !big.includes(b) && b.total);
  const stack = mine.banks.filter((b) => b.total > 0).map((b) => `<div style="width:${(b.total / mine.total) * 100}%;background:${BANKS[b.label]?.color || "var(--ink-3)"}"></div>`).join("");
  const sub = (b) => [
    ...(b.foreign || []).map((f) => `${f.currency} ${money2(f.amount)}${f.brl ? "" : " · sem cotação"}`),
    ...b.reserved.map((r) => `${r.label} ${brl(r.balance)}`),
  ].join(" · ");
  return `<div class="card">
      <div class="label">Patrimônio</div>
      <div class="big">${mil(mine.total)}</div>
      <div class="stack">${stack}</div>
      <div class="split">${big.map((b) => `<button class="tile tap${open === b.label ? " on" : ""}" data-bank="${b.label}" aria-expanded="${open === b.label}"><span class="muted"><i class="bankdot" style="background:${BANKS[b.label]?.color}"></i>${esc(b.name)}${b.joint ? ' <span class="chip joint chip-s">conjunta</span>' : ""}</span><b>${mil(b.total)}</b><span class="muted">${b.cdiAvg ? `~${pct(b.cdiAvg, 0)} CDI · ` : ""}${b.count} ${b.count === 1 ? "título" : "títulos"}</span></button>`).join("")}</div>
      ${small.length ? `<div class="list mt6">${small.map((b) => `<div><span class="l"><span><i class="bankdot" style="background:${BANKS[b.label]?.color || "var(--ink-3)"}"></i>${esc(b.name)}${b.joint ? ' <span class="chip joint chip-s">conjunta</span>' : ""}</span>${sub(b) ? `<small>${esc(sub(b))}</small>` : ""}</span><span class="muted">${brl(b.total, 2)}</span></div>`).join("")}</div>` : ""}
      ${mine.banks.filter((b) => b.household > 0).map((b) => `<div class="muted sm mt6">Conta corrente do ${esc(b.name)} (${brl(b.household)}) fora do total: é da casa. Aqui entram só as aplicações.</div>`).join("")}
    </div>`;
}

// The Bitcoin purchase (rules file) at the public price: works without the Binance key. The bar runs from one alert
// limit to the other, the price paid in the middle. A price swing is not "rendimento": it stays out of Rendimentos.
function btcCard(b) {
  if (!b) return "";
  const tone = (n) => (Math.abs(n) < 0.005 ? "" : n < 0 ? "bad" : "ok"), sign = (n) => (Math.abs(n) < 0.005 ? "" : n < 0 ? "− " : "+ ");
  const pos = Math.max(2, Math.min(98, 50 + (b.change / 0.1) * 50));
  return `<div class="card"><div class="row"><div class="label">Bitcoin</div>${b.hit ? `<span class="chip ${b.hit === "up" ? "ok" : "bad"}">passou de ${b.hit === "up" ? "+" : "−"}10%</span>` : ""}</div>
      <div class="hero-row mt6"><span class="kpi">${brl(b.value)}</span><b class="${tone(b.change) || "muted"}">${sign(b.change)}${pct(Math.abs(b.change) * 100, 1)}</b></div>
      <div class="muted sm">${usd(b.btc, 6)} BTC · US$ ${usd(b.now)}, ${when(b.at).text}</div>
      <div class="rng"><i style="left:${Math.min(50, pos)}%;width:${Math.abs(pos - 50)}%;background:var(${b.change < 0 ? "--bad" : "--ok"})"></i><s></s><u style="left:${pos}%"></u></div>
      <div class="row muted xs"><span>avisa em US$ ${usd(b.low)}</span><span>pago</span><span>US$ ${usd(b.high)}</span></div>
      <div class="list mt6"><div><span class="l">Você pagou<small>${ddmm(b.d)}/${b.d.slice(2, 4)} · US$ ${usd(b.paid)} por BTC</small></span><b class="nw">${usd(b.usdt, 2)} USDT</b></div>
        <div><span class="l">Resultado em dólar</span><b class="nw ${tone(b.gainUsd)}">${sign(b.gainUsd)}${usd(Math.abs(b.gainUsd), 2)} USDT</b></div>
        <div><span class="l">Resultado em real<small>com o dólar a R$ ${usd(b.rate, 2)}</small></span><b class="nw ${tone(b.gainBrl)}">${sign(b.gainBrl)}${brl(Math.abs(b.gainBrl))}</b></div></div>
    </div>`;
}

// One bank's positions, the next to mature first; daily-liquidity money (no due date, or redeemable any day) at the end.
function positionsCard(b) {
  const at = (p) => (p.liquid || !p.due ? "9999" : p.due);
  const list = [...b.positions].sort((x, y) => at(x).localeCompare(at(y)) || y.balance - x.balance);
  return `<div class="card" data-positions>
      <div class="row"><div class="label">${esc(b.name)} · ${list.length} ${list.length === 1 ? "posição" : "posições"}</div><b>${mil(b.invested)}</b></div>
      <div class="list mt6">${list.map((p) => `<div><span class="l">${esc(p.issuer)}<small>${esc(p.subtype || "")}${p.rate && p.rate !== "–" ? ` · ${esc(p.rate)}` : ""}${p.due && !p.liquid ? ` · vence ${ddmm(p.due)}/${p.due.slice(2, 4)}` : " · liquidez diária"}</small></span><b>${brl(p.balance)}</b></div>`).join("")}</div>
    </div>`;
}
