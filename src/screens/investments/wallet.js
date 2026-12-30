// Investimentos › Carteira: wealth with one row per bank (the joint account included, tagged) that opens its gain, its IR
// and its papers by issuer; the Bitcoin purchase; and everything about income tax in one card.
import { brl, mil, pct, ddmm, esc, when, daysBetween } from "../../lib/format.js";
import { BANKS, AUTO_RENEW, bankName } from "../../lib/model.js";
import { btcView, usd } from "../../lib/btc.js";
import { trendCharts, bindTrend } from "./trend.js";
import { yearEndSummary } from "../../lib/yearend.js";

export const id = "wallet";
export const label = "Carteira";

let openBank = null, period = 30, btcOpen = false;
// Início's bank rows open their bank here.
export const showBank = (label) => { openBank = label; };
const money2 = (n) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const dot = (label) => `<i class="bankdot" style="background:${BANKS[label]?.color || "var(--ink-3)"}"></i>`;
const JOINT = ' <span class="chip joint chip-s">conjunta</span>';
const TOP = 5, TINY = 10;

function btcArgs(ctx) {
  const snap = ctx?.data?.snapshot, q = snap?.btc;
  return [btcView(ctx?.data?.rules?.btc, q), q, snap?.items?.find((x) => x.label === "binance")?.wallets];
}

export function render(t, ctx) {
  return `${wealthCard(t.wealth, t.income)}${btcCard(...btcArgs(ctx))}${taxCard(t.income, ctx?.data?.yearEnd, t.today)}`;
}

export function bind(pane, t, ctx) {
  const box = pane.querySelector("[data-trend]");
  if (box) {
    const [b, q] = btcArgs(ctx);
    bindTrend(box, b, q?.days, { get: () => period, set: (n) => { period = n; } });
    pane.querySelector(".btc .det").addEventListener("toggle", (e) => { btcOpen = e.target.open; });
  }
  pane.querySelectorAll("[data-bank]").forEach((el) => el.addEventListener("toggle", () => {
    if (el.open) openBank = el.dataset.bank; else if (openBank === el.dataset.bank) openBank = null;
  }));
}

// A bank's papers by issuer, the largest first: how many, the range of rates, and the next to mature. A bank that renews
// its papers by itself (AUTO_RENEW) has no date to act on. Each paper with its own date is in Vencimentos.
export function byIssuer(b) {
  const groups = new Map();
  for (const p of b.positions) (groups.get(p.issuer) || groups.set(p.issuer, []).get(p.issuer)).push(p);
  return [...groups].map(([issuer, ps]) => {
    const cdis = ps.map((p) => p.cdi).filter(Boolean), lo = Math.round(Math.min(...cdis)), hi = Math.round(Math.max(...cdis));
    const other = [...new Set(ps.filter((p) => !p.cdi).map((p) => p.rate).filter((r) => r && r !== "–"))];
    const rate = cdis.length ? `${lo === hi ? "" : `${lo} a `}${pct(hi, 0)} CDI${cdis.length < ps.length ? " e outras taxas" : ""}` : other.length > 2 ? "taxas diferentes" : other.join(" / ") || "sem taxa";
    const due = AUTO_RENEW.has(b.label) ? null : ps.filter((p) => p.due && !p.liquid).map((p) => p.due).sort()[0] || null;
    return { issuer, n: ps.length, sum: ps.reduce((a, p) => a + p.balance, 0), rate, due };
  }).sort((a, b) => b.sum - a.sum);
}

function issuerRow(e) {
  const due = e.due ? `${e.n > 1 ? "próximo" : "vence"} ${ddmm(e.due)}/${e.due.slice(2, 4)}` : "liquidez diária";
  return `<div><span class="l">${esc(e.issuer)}<small>${many(e.n, "título", "títulos")} · ${esc(e.rate)} · ${due}</small></span><b class="nw">${brl(e.sum)}</b></div>`;
}

function bankRow(b, inc) {
  const list = byIssuer(b), rest = list.slice(TOP);
  return `<details class="bk" data-bank="${esc(b.label)}"${openBank === b.label ? " open" : ""}><summary>${dot(b.label)}<span class="n"><b>${esc(b.name)}</b>${b.joint ? JOINT : ""}<small>${many(b.positions.length, "título", "títulos")}${b.cdiAvg ? ` · ~${pct(b.cdiAvg, 0)} CDI` : ""}</small></span><span class="a"><b>${mil(b.total)}</b>${inc?.net > 0 ? `<small class="ok">+ ${brl(inc.net)}/mês</small>` : ""}</span><em class="cr">›</em></summary>
      <div class="bk-in">${inc ? `<div class="two"><div><small>Ganho até hoje</small><b>${brl(inc.gain)}</b></div><div><small>IR no resgate</small><b>${brl(inc.tax)}</b></div></div>` : ""}
        <div class="list">${list.slice(0, TOP).map(issuerRow).join("")}</div>
        ${rest.length ? `<details class="more"><summary class="lnk">Mais ${many(rest.length, "emissor", "emissores")} · ${brl(rest.reduce((a, e) => a + e.sum, 0))}</summary><div class="list">${rest.map(issuerRow).join("")}</div></details>` : ""}
        ${b.checking >= 1 ? `<div class="muted xs">Na conta: ${brl(b.checking)}</div>` : ""}</div></details>`;
}

// Banks with no investments: one flat row each; the ones with almost nothing share a small line.
function flatRow(b) {
  const sub = b.crypto > 0 ? "Spot e Earn flexível" : (b.foreign || []).map((f) => `${f.currency} ${money2(f.amount)}${f.brl ? "" : " · sem cotação"}`).join(" · ");
  return `<div class="bk flat">${dot(b.label)}<span class="n"><b>${esc(b.name)}</b>${b.joint ? JOINT : ""}${sub ? `<small>${esc(sub)}</small>` : ""}</span><span class="a"><b>${b.total >= 1e4 ? mil(b.total) : brl(b.total)}</b></span></div>`;
}

function wealthCard(w, income) {
  const perMonth = income?.cdiDaily && income.all.net > 0, inc = new Map((income?.banks || []).map((b) => [b.label, b]));
  const main = w.banks.filter((b) => b.positions.length), rest = w.banks.filter((b) => !b.positions.length && (b.total || b.foreign?.length)).sort((a, b) => b.total - a.total);
  // Foreign money with no rate today is worth 0 here: it keeps its row, so it never disappears.
  const tiny = rest.filter((b) => Math.abs(b.total) < TINY && !(b.foreign || []).some((f) => !f.brl));
  const stack = [...w.banks].filter((b) => b.total > 0).sort((a, b) => b.total - a.total).map((b) => `<div style="width:${(b.total / w.total) * 100}%;background:${BANKS[b.label]?.color || "var(--ink-3)"}"></div>`).join("");
  return `<div class="card">
      <div class="label">Patrimônio</div>
      <div class="big">${mil(w.total)}</div>
      ${perMonth ? `<div class="muted sm">rende ≈ <b class="ok">${brl(income.all.net)}/mês</b> líquido</div>` : ""}
      <div class="stack">${stack}</div>
      ${main.map((b) => bankRow(b, inc.get(b.label))).join("")}${rest.filter((b) => !tiny.includes(b)).map(flatRow).join("")}
      ${tiny.length ? `<div class="muted xs">Menos de R$ ${TINY}: ${tiny.map((b) => `${esc(b.name)} ${brl(b.total, 2)}`).join(", ")}</div>` : ""}
      ${w.banks.filter((b) => b.household > 0).map((b) => `<div class="muted xs">Conta corrente do ${esc(b.name)} (${brl(b.household)}) fora do total: é da casa.</div>`).join("")}
    </div>`;
}

// The Bitcoin purchase (rules file) at the public price, in dollars first: works without the Binance key. The bar runs
// from one alert limit to the other, the price paid in the middle. A price swing is not "rendimento": it stays out of
// Rendimentos.
function btcCard(b, q, wallets) {
  if (!b) return "";
  const tone = (n) => (Math.abs(n) < 0.005 ? "" : n < 0 ? "bad" : "ok"), sign = (n) => (Math.abs(n) < 0.005 ? "" : n < 0 ? "− " : "+ ");
  const pos = Math.max(2, Math.min(98, 50 + (b.change / 0.1) * 50));
  const inReal = (l, n) => `<div class="ind"><span>${l}</span><span class="nw ${tone(n)}">${sign(n)}${brl(Math.abs(n), 2)}</span></div>`;
  const held = (wallets || []).filter((w) => w.name === "BTC" || w.name === "LDBTC").reduce((a, w) => a + w.qty, 0);
  return `<div class="card btc"><div class="row"><span class="label">Bitcoin</span>${b.hit ? `<span class="chip ${b.hit === "up" ? "ok" : "bad"}">passou de ${b.hit === "up" ? "+" : "−"}10%</span>` : ""}</div>
      <div class="hero-row mt6"><span class="k2">US$ ${usd(b.usdNow, 2)}</span><b class="${tone(b.change * 100) || "muted"}">${sign(b.change * 100)}${pct(Math.abs(b.change) * 100, 1)}</b><span class="muted sm">${sign(b.gainUsd)}US$ ${usd(Math.abs(b.gainUsd), 2)}</span></div>
      <div class="buy"><small>Sua compra em ${ddmm(b.d)}</small><b>US$ ${usd(b.paid)} por BTC</b><span>${usd(b.btc, 5)} BTC por US$ ${usd(b.usdt, 2)}</span></div>
      <div class="rng"><i style="left:${Math.min(50, pos)}%;width:${Math.abs(pos - 50)}%;background:var(${b.change < 0 ? "--bad" : "--ok"})"></i><s></s><u style="left:${pos}%"></u></div>
      <div class="row muted xs"><span>avisa a −10%</span><span>pago</span><span>+10%</span></div>
      <div data-trend>${trendCharts(b, q?.days, period)}</div>
      <details class="det"${btcOpen ? " open" : ""}><summary>Detalhes<em class="cr">›</em></summary><div class="list">
        <div><span class="l">Preço agora<small>${when(b.at).text}</small></span><b class="nw">US$ ${usd(b.now)}</b></div>
        <div><span class="l">Resultado em real<small>vale ${brl(b.value, 2)}, dólar a R$ ${usd(b.rate, 2)}</small></span><b class="nw ${tone(b.gainBrl)}">${sign(b.gainBrl)}${brl(Math.abs(b.gainBrl), 2)}</b></div>
        ${inReal("pelo Bitcoin", b.byBtc)}${inReal("pelo dólar", b.byFx)}
        ${held > 0 ? `<div><span class="l">Todo o seu Bitcoin<small>${usd(held, 5)} BTC na Binance</small></span><b class="nw">US$ ${usd(held * b.now, 2)}</b></div>` : ""}
        <div><span class="l">Avisa no Telegram</span><span class="nw">US$ ${usd(b.low)} ou US$ ${usd(b.high)}</span></div></div></details>
    </div>`;
}

const BRACKET_COLOR = { 0: "--brand", 0.15: "--c-bills", 0.175: "--c-travel", 0.2: "--warn", 0.225: "--bad" };
function taxCard(x, yearEnd, today) {
  const ye = yearEndPart(yearEnd, today);
  if (!x?.all.n) return ye ? `<div class="card"><div class="label">Imposto de renda</div>${ye}</div>` : "";
  const rate = (r) => (r ? pct(r * 100, (r * 1000) % 10 ? 1 : 0) : "isento"), shown = x.brackets.filter((b) => b.share >= 0.005);
  return `<div class="card"><div class="label">Imposto de renda</div>
      <div class="hero-row mt6"><span class="k2">${brl(x.all.tax)}</span><span class="muted sm">no resgate, já fora do saldo</span></div>
      <div class="brk">${shown.map((b) => `<i style="flex:${b.share};background:var(${BRACKET_COLOR[b.rate] || "--ink-3"})"></i>`).join("")}</div>
      <div class="legend legend-2">${shown.map((b) => `<span><span class="bankdot" style="background:var(${BRACKET_COLOR[b.rate] || "--ink-3"})"></span>${rate(b.rate)} · ${mil(b.amount)}</span>`).join("")}</div>
      <div class="muted xs">Alíquota de cada título pelo prazo da compra até o vencimento.</div>
      ${ye}</div>`;
}

// The balances kept for the tax return: this year's from December on, last year's until the next December.
function yearEndPart(all, today) {
  const dec = today.slice(5, 7) === "12", year = dec ? today.slice(0, 4) : String(Number(today.slice(0, 4)) - 1);
  const ye = yearEndSummary(all, year);
  if (!ye && !dec) return "";
  const left = dec ? daysBetween(today, `${year}-12-31`) : 0;
  const [tone, chip, text] = ye?.done ? ["ok", "guardado", "Todos os bancos guardados em 31/12"]
    : dec ? ["warn", left ? `em ${many(left, "dia", "dias")}` : "hoje", "Atualize o Cofre no dia 31/12 para guardar"]
    : ["warn", "incompleto", "Nem todos os bancos foram guardados em 31/12"];
  const rows = (ye?.banks || []).map((b) => `<div><span class="l"><span>${dot(b.label)}<b>${esc(bankName(b.label))}</b></span><small>em ${ddmm(b.d)}${b.onTime ? " ✓" : ""} · conta ${brl(b.checking)} · ${many(b.positions, "aplicação", "aplicações")}</small></span><b class="nw">${brl(b.checking + b.invested)}</b></div>`).join("");
  const head = `<span><b>Saldos de 31/12/${year}</b><small>${text}</small></span><span class="chip ${tone}">${chip}</span>`;
  return rows ? `<details class="yl-more"><summary class="yl">${head}</summary><div class="list">${rows}</div><div class="muted xs">Para Bens e Direitos no IR ${Number(year) + 1}. O informe de rendimentos de cada banco é quem vale; isto serve para conferir.</div></details>`
    : `<div class="yl">${head}</div>`;
}
