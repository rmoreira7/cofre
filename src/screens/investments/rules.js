// Investimentos › Regras: what to watch first (concentration), the reinvestment rules, the FGC per issuer, and the
// CDB × LCA break-even calculator.
import { pct, mil, ddmmyyyy, esc } from "../../lib/format.js";
import { HORIZONS, CDB_RATES, LCA_MIN_DAYS, breakEven } from "../../lib/cdblca.js";
import { bankName } from "../../lib/model.js";

export const id = "rules";
export const label = "Regras";

let calc = { cdb: 2, h: 2, lca: 88 };
const cdiOf = (ctx) => ((ctx.data.settings || {}).cdi ?? 13.65) / 100;
const JOINT = ' <span class="chip joint chip-s">conjunta</span>';

export function render(t, ctx) {
  const { mat, guarantee } = t, cdi = cdiOf(ctx), cdbMin = (ctx.data.settings || {}).cdbMin ?? 110;
  return `${mat.conc.map((c) => `<div class="card alert-card"><div class="label">Atenção</div><div class="mt6"><b>${esc(c.issuer)} é ${pct(c.share * 100, 0)} da ${esc(bankName(c.bank))}</b>${c.joint ? JOINT : ""}</div><div class="muted sm">Aplique o próximo dinheiro em outros emissores.</div></div>`).join("")}
    <div class="card">
      <div class="label">Para reinvestir</div>
      <div class="rule"><i class="r-ok">1</i><span><b>Liquidez primeiro:</b> dinheiro novo em até 12 meses ou liquidez diária, para a entrada do imóvel.</span></div>
      <div class="rule"><i class="r-ok">2</i><span><b>CDB de ${cdbMin}% do CDI ou mais.</b></span></div>
      ${mat.brbLast ? `<div class="rule"><i class="r-bad">✕</i><span><b>Sem BRB:</b> os atuais ficam até ${ddmmyyyy(mat.brbLast)}.</span></div>` : ""}
    </div>
    ${fgcCard(guarantee)}
    <div class="card">
      <div class="row"><div class="label">CDB ou LCA?</div><span class="muted sm">CDI ${pct(cdi * 100, 2)}</span></div>
      <div class="calc">
        <label>CDB<select data-c="cdb">${CDB_RATES.map((c, i) => `<option value="${i}" ${i === calc.cdb ? "selected" : ""}>${c}%</option>`).join("")}</select></label>
        <label>Prazo<select data-c="h">${HORIZONS.map((h, i) => `<option value="${i}" ${i === calc.h ? "selected" : ""}>${h.label}</option>`).join("")}</select></label>
        <label>LCA<input data-c="lca" type="number" inputmode="decimal" value="${calc.lca}" step="0.5" min="50" max="130"></label>
      </div>
      <div data-v>${verdict(cdi, calc)}</div>
      <div class="muted sm mt8">LCA e LCI são isentas de IR. A LCA prende o dinheiro por pelo menos 9 meses.</div>
    </div>`;
}

export function bind(pane, t, ctx) {
  pane.querySelectorAll("[data-c]").forEach((inp) => inp.addEventListener("input", () => {
    calc = { ...calc, [inp.dataset.c]: Number(inp.value) || 0 };
    pane.querySelector("[data-v]").innerHTML = verdict(cdiOf(ctx), calc);
  }));
}

export function verdict(cdi, c) {
  const h = HORIZONS[c.h], be = breakEven(cdi, CDB_RATES[c.cdb], h), win = c.lca > be;
  return `<div class="verdict ${win ? "lca" : "cdb"}"><b>${win ? "LCA" : "CDB"} ganha</b><br>Em ${h.label}, a LCA empata com o CDB de ${CDB_RATES[c.cdb]}% a partir de <b>${pct(be)}</b> do CDI.${h.days < LCA_MIN_DAYS ? " Mas a LCA exige 9 meses." : ""}</div>`;
}

// FGC: the largest issuers (at least 40% of the limit, up to 4, and every one over it), summed across every bank, the
// joint one included.
function fgcCard(g) {
  const all = g?.issuers || [], big = all.filter((e) => e.share >= 0.4 || e.over).slice(0, Math.max(4, all.filter((e) => e.over).length));
  if (!all.length) return "";
  const others = all.length - big.length;
  const row = (e) => `<div class="fg"><span>${esc(e.issuer)}${e.joint ? JOINT : ""}${e.banks.length > 1 ? `<small class="block">${e.banks.map((b) => esc(bankName(b))).join(" + ")}</small>` : ""}</span><b class="${e.over ? "bad" : e.share >= 0.9 ? "warn" : ""}">${mil(e.amount)}</b><div class="track"><div class="fill" style="width:${Math.min(100, e.share * 100)}%;background:var(${e.over ? "--bad" : e.share >= 0.9 ? "--warn" : "--brand"})"></div></div>${e.over ? `<small class="bad">${mil(e.amount - g.limit)} acima: mova para outro emissor</small>` : e.share >= 0.9 ? '<small class="warn">perto do limite</small>' : ""}</div>`;
  return `<div class="card"><div class="row"><div class="label">Garantia do FGC</div><span class="muted sm">até R$ ${g.limit / 1000} mil por emissor</span></div>
      ${big.map(row).join("")}
      ${others ? `<div class="muted sm mt8">${big.length ? "Outros " : ""}${others} ${others === 1 ? "emissor" : "emissores"} ${big.length ? "com menos" : "abaixo de 40% do limite"}.</div>` : ""}</div>`;
}
