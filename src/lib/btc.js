// One Bitcoin purchase against today's public price (Investimentos › Carteira) and its ±10 % alert (watch/run.mjs).
// The purchase comes in the rules file (`btc`: { d, usdt, btc, brl }, brl = USDT/BRL that day); the price is public and
// asked with nothing personal in the request. Without the purchase there is no card and no alert.
import { brl, pct } from "./format.js";

const API = "https://data-api.binance.vision/api/v3", PRICES = `${API}/ticker/price`;
export const PERIODS = [7, 30, 90];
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

// The daily closes behind the two trend charts → { btc: [[day, price]…], fx: [[day, price]…] }, oldest first, today last.
export async function btcHistory({ fetch = globalThis.fetch } = {}) {
  const one = async (s) => {
    const r = await fetch(`${API}/klines?symbol=${s}&interval=1d&limit=${PERIODS.at(-1) + 1}`), rows = r.ok ? await r.json() : null;
    const days = Array.isArray(rows) ? rows.map((k) => [new Date(k[0]).toISOString().slice(0, 10), Number(k[4])]).filter((p) => p[1] > 0) : [];
    if (days.length < 2) throw new Error(`Sem o histórico ${s}.`);
    return days;
  };
  const [btc, fx] = await Promise.all([one("BTCUSDT"), one("USDTBRL")]);
  return { btc, fx };
}

// The result in dollars and in reais apart: the second also moves with the dollar. byBtc + byFx = gainBrl.
export function btcView(b, q) {
  if (!validBtc(b) || !(q?.usd > 0) || !(q?.brl > 0)) return null;
  const paid = b.usdt / b.btc, usd = b.btc * q.usd, value = usd * q.brl, change = q.usd / paid - 1;
  return { ...b, paid, now: q.usd, rate: q.brl, at: q.at, value, change, gainUsd: usd - b.usdt, gainBrl: value - b.usdt * b.brl, byBtc: (usd - b.usdt) * b.brl, byFx: usd * (q.brl - b.brl), usdNow: usd, low: paid * (1 - LIMIT), high: paid * (1 + LIMIT), hit: change >= LIMIT ? "up" : change <= -LIMIT ? "down" : null };
}

export const usd = (n, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

// The message when the price is past a limit, once per crossing: told = the side last reported. Back inside, it is
// forgotten, so the next crossing speaks again. → { side, text } (text null = nothing to send).
export function btcAlert(v, told = null) {
  if (!v?.hit) return { side: null, text: null };
  if (v.hit === told) return { side: told, text: null };
  const up = v.hit === "up", s = (n) => (n < 0 ? "−" : "+");
  return { side: v.hit, text: [`${up ? "📈" : "📉"} <b>Bitcoin ${up ? "subiu" : "caiu"} ${pct(Math.abs(v.change) * 100, 1)} desde a sua compra</b>`,
    `US$ ${usd(v.now)} agora · você pagou US$ ${usd(v.paid)}`, `Vale <b>US$ ${usd(v.usdNow, 2)}</b> · ${s(v.gainUsd)} US$ ${usd(Math.abs(v.gainUsd), 2)}`, `Em real: ${brl(v.value)} · ${s(v.gainBrl)} ${brl(Math.abs(v.gainBrl))}`].join("\n") };
}
