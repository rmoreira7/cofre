// One Bitcoin purchase against today's public price (Investimentos › Carteira) and its ±10 % alert (watch/run.mjs).
// The purchase comes in the rules file (`btc`: { d, usdt, btc, brl }, brl = USDT/BRL that day); the price is public and
// asked with nothing personal in the request. Without the purchase there is no card and no alert.
import { brl, pct } from "./format.js";

const PRICES = "https://data-api.binance.vision/api/v3/ticker/price";
export const LIMIT = 0.1;

export const validBtc = (b) => Boolean(b && /^\d{4}-\d{2}-\d{2}$/.test(b.d) && [b.usdt, b.btc, b.brl].every((n) => Number.isFinite(n) && n > 0));

// → { usd, brl, at }: BTC in USDT, USDT in BRL.
export async function btcQuote({ fetch = globalThis.fetch, now = Date.now } = {}) {
  const one = async (s) => {
    const r = await fetch(`${PRICES}?symbol=${s}`), n = Number((await r.json()).price);
    if (!r.ok || !(n > 0)) throw new Error(`Sem a cotação ${s}.`);
    return n;
  };
  const [usd, real] = await Promise.all([one("BTCUSDT"), one("USDTBRL")]);
  return { usd, brl: real, at: new Date(now()).toISOString() };
}

// The result in dollars and in reais apart: the second also moves with the dollar.
export function btcView(b, q) {
  if (!validBtc(b) || !(q?.usd > 0) || !(q?.brl > 0)) return null;
  const paid = b.usdt / b.btc, usd = b.btc * q.usd, value = usd * q.brl, change = q.usd / paid - 1;
  return { ...b, paid, now: q.usd, rate: q.brl, at: q.at, value, change, gainUsd: usd - b.usdt, gainBrl: value - b.usdt * b.brl, low: paid * (1 - LIMIT), high: paid * (1 + LIMIT), hit: change >= LIMIT ? "up" : change <= -LIMIT ? "down" : null };
}

export const usd = (n, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

// The message when the price is past a limit, once per crossing: told = the side last reported. Back inside, it is
// forgotten, so the next crossing speaks again. → { side, text } (text null = nothing to send).
export function btcAlert(v, told = null) {
  if (!v?.hit) return { side: null, text: null };
  if (v.hit === told) return { side: told, text: null };
  const up = v.hit === "up", s = (n) => (n < 0 ? "−" : "+");
  return { side: v.hit, text: [`${up ? "📈" : "📉"} <b>Bitcoin ${up ? "subiu" : "caiu"} ${pct(Math.abs(v.change) * 100, 1)} desde a sua compra</b>`,
    `US$ ${usd(v.now)} agora · você pagou US$ ${usd(v.paid)}`, `Vale <b>${brl(v.value)}</b> · ${s(v.gainBrl)} ${brl(Math.abs(v.gainBrl))} em real, ${s(v.gainUsd)} ${usd(Math.abs(v.gainUsd), 2)} USDT`].join("\n") };
}
