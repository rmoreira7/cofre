// Investimentos › Rendimentos: income after tax. First what each month really earned, measured position by position
// between refreshes, next to what the CDI of the same business days would give; then the estimate per month at today's
// CDI (each position taxed at its own maturity bracket). Every bank counts, the joint account (tagged) too.
import { brl, pct, esc, ddmm, MES, MESES } from "../../lib/format.js";
import { BANKS, bankName } from "../../lib/model.js";
import { realReturn } from "../../lib/income.js";

export const id = "income";
export const label = "Rendimentos";

let picked = null;
export const enter = () => { picked = null; };
const SHOWN = 6;
const color = (b) => BANKS[b]?.color || "var(--ink-3)";
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

export function render(t) {
  const x = t.income;
  if (!x?.all.n) return '<div class="card empty"><b>Sem aplicações</b>Nenhuma aplicação nas contas conectadas.</div>';
  return `${monthCard(t.history, x, t.today)}${paceCard(x, t.left?.avg?.salary, t.ipca)}${how(t.history, x)}`;
}

export function bind(pane, t, ctx, { repaint }) {
  pane.onclick = (e) => {
    const m = e.target.closest("[data-im]")?.dataset.im;
    if (m) { picked = m; repaint(); }
  };
}

// One month: everything measured, and the ratio to the expected over the banks that have one. A bank whose money moved
// mid-period has no estimate: it still counts in what was measured, and the line names it.
export function monthTotals(m) {
  const all = Object.entries(m.banks), est = all.filter(([, v]) => v.estimated > 0);
  const sum = (xs, k) => xs.reduce((a, [, v]) => a + v[k], 0);
  return { measured: sum(all, "measured"), ratio: est.length ? sum(est, "measured") / sum(est, "estimated") : null, without: all.filter(([, v]) => !(v.estimated > 0)).map(([b]) => b) };
}

function monthCard(hist, x, today) {
  if (!hist?.length) return `<div class="card"><div class="label">Medido por mês</div><div class="muted mt6">Começa a medir na próxima atualização: cada uma guarda as aplicações, e o rendimento de um mês é a diferença entre elas.</div></div>`;
  const months = hist.slice(-SHOWN), m = months.find((h) => h.month === picked) || months.at(-1), now = m.month === today.slice(0, 7);
  const order = new Map(x.banks.map((b, i) => [b.label, i])), joint = new Set(x.banks.filter((b) => b.joint).map((b) => b.label));
  const banksOf = (h) => Object.keys(h.banks).sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99) || a.localeCompare(b));
  const s = monthTotals(m), max = Math.max(1, ...months.map((h) => monthTotals(h).measured));
  const bar = (h) => {
    const v = monthTotals(h).measured;
    return `<button data-im="${h.month}" class="${h === m ? "on" : ""}" aria-pressed="${h === m}"><b>${brl(v)}</b><span class="col" style="height:${Math.max(3, (Math.max(0, v) / max) * 84)}px">${banksOf(h).map((b) => `<i style="flex:${Math.max(0, h.banks[b].measured)};background:${color(b)}"></i>`).join("")}</span>${MES[Number(h.month.slice(5)) - 1]}${h.partial ? "*" : ""}</button>`;
  };
  const row = (b) => {
    const v = m.banks[b];
    return `<div><span class="l"><span><i class="bankdot" style="background:${color(b)}"></i><b>${esc(bankName(b))}</b>${joint.has(b) ? ' <span class="chip joint chip-s">conjunta</span>' : ""}</span><small>${v.estimated > 0 ? `esperado ${brl(v.estimated)}` : "sem comparação neste mês"}</small></span><b class="nw">${brl(v.measured)}</b></div>`;
  };
  return `<div class="card">
      <div class="label">${MESES[Number(m.month.slice(5)) - 1]}${now ? ", até agora" : m.partial ? `, desde ${ddmm(m.from)}` : ` de ${m.month.slice(0, 4)}`}</div>
      <div class="hero-row mt6"><span class="big">${brl(s.measured)}</span><span class="muted">líquido</span></div>
      <div class="muted sm">${many(m.bd, "dia útil", "dias úteis")}${s.ratio != null ? ` · <b class="${s.ratio >= 0.97 ? "ok" : "warn"}">${pct(s.ratio * 100, 0)} do esperado</b>${s.without.length ? ` (sem ${esc(s.without.map(bankName).join(", "))})` : ""}` : ""}</div>
      <div class="im-bars">${months.map(bar).join("")}</div>
      <div class="list">${banksOf(m).map(row).join("")}</div>
    </div>`;
}

// The income after tax, split in what only makes up for inflation and what is left. Without the IPCA, nothing.
function realPart(o, ipca) {
  const r = realReturn(o, ipca?.year);
  if (!r) return "";
  const dot = (c) => `<i class="bankdot" style="background:var(${c})"></i>`, bad = r.real < 0;
  return `${r.eaten > 0 && !bad ? `<div class="split2"><i style="flex:${r.eaten};background:var(--ink-3)"></i><i style="flex:${r.real};background:var(--ok)"></i></div>` : ""}
      <div class="list"><div><span class="l"><span>${dot("--ink-3")}Só repõe a inflação</span><small>IPCA de ${pct(ipca.year, 2)} em 12 meses, até ${MES[Number(ipca.month.slice(5)) - 1]}/${ipca.month.slice(2, 4)}</small></span><b class="nw">${brl(r.eaten)}</b></div>
      <div><span class="l"><span>${dot(bad ? "--bad" : "--ok")}<b>Ganho real</b></span><small>${bad ? "seu dinheiro perde poder de compra" : "o que aumenta seu poder de compra"}</small></span><b class="nw ${bad ? "bad" : "ok"}">${brl(r.real)}</b></div></div>
      <div class="muted sm">Depois do IR e da inflação, rende <b class="ink">${pct(r.year * 100)} ao ano</b>.</div>`;
}

function paceCard(x, salary, ipca) {
  const o = x.all, gain = `<div class="yl"><span><b>Ganho até hoje</b><small>nos títulos que você tem agora, já sem IR</small></span><b class="nw ${o.gain < 0 ? "bad" : "ok"}">${o.gain < 0 ? "− " : "+ "}${brl(Math.abs(o.gain))}</b></div>`;
  if (!x.cdiDaily || !(o.net > 0)) return `<div class="card"><div class="label">No ritmo de hoje</div><div class="muted sm mt6">Sem a taxa do CDI de hoje: atualize para estimar o rendimento por mês.</div>${gain}</div>`;
  return `<div class="card"><div class="label">No ritmo de hoje</div>
      <div class="hero-row mt6"><span class="kpi">≈ ${brl(o.net)}</span><span class="muted">/mês líquido</span></div>
      <div class="muted sm">${pct((o.net / o.balance) * 100, 2)} ao mês${salary ? ` · ${pct((o.net / salary) * 100, 0)} do seu salário` : ""}${x.cdiAnnual ? ` · CDI ${pct(x.cdiAnnual * 100, 2)} a.a.` : ""}</div>
      ${realPart(o, ipca)}
      ${gain}</div>`;
}

function how(hist, x) {
  const u = x.all.unrated, first = hist?.[0];
  return `<details class="how"><summary>Como o Cofre mede</summary>
      <p>Compara cada aplicação entre uma atualização e outra, já sem o IR. Um resgate não vira perda e um vencimento não derruba o mês. O esperado usa o CDI dos mesmos dias úteis; um banco fica sem comparação quando a maior parte do dinheiro dele mudou de lugar no mês.</p>
      ${first?.partial ? `<p>* Começa em ${ddmm(first.from)}, na primeira atualização com as aplicações.</p>` : ""}
      <p>O que já venceu e foi reaplicado não entra no ganho até hoje.${u ? ` ${many(u, "aplicação", "aplicações")} sem taxa conhecida (IPCA ou fundo) ${u === 1 ? "fica" : "ficam"} fora do ritmo por mês.` : ""}</p></details>`;
}
