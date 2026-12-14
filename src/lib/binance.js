// Binance, read-only: the total of every wallet (spot, funding, earn…) in BRL, as one more item of the snapshot. The
// phone calls Binance directly (its API answers browsers: Access-Control-Allow-Origin *), signing on the device with
// WebCrypto; the key and secret reach the phone inside the sealed rules file (`binance`), never typed in, never in
// this repository. The GitHub watcher cannot do the same: Binance refuses US addresses (HTTP 451).
//
// The money is an account of type CRYPTO: it counts in Patrimônio, but it is not checking (no "dinheiro parado"
// decision) and not an investment position (a price swing is not "rendimento").
const API = "https://api.binance.com";
const PRICES = "https://data-api.binance.vision";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sign(secret, query, subtle = globalThis.crypto.subtle) {
  const k = await subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await subtle.sign("HMAC", k, new TextEncoder().encode(query)));
}

// Binance's error codes, in words the person can act on.
function why(status, body) {
  if (status === 451) return "Binance bloqueou a região desta conexão (451).";
  const code = body?.code;
  if (code === -2015 || code === -2014 || code === -1022) return "Binance recusou a chave: confira se ela existe, se tem leitura habilitada e se não está presa a um IP.";
  if (code === -1021) return "O relógio do celular está fora do horário da Binance.";
  return body?.msg ? `Binance: ${body.msg}` : `Binance respondeu ${status}.`;
}

async function json(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return null; }
}

// → a snapshot item: { label: "binance", item, accounts: [{ type: "CRYPTO", balance (BRL) }], investments: [], wallets }.
export async function pullBinance({ key, secret, fetch = globalThis.fetch, now = Date.now }) {
  const query = `recvWindow=10000&timestamp=${now()}`;
  const res = await fetch(`${API}/sapi/v1/asset/wallet/balance?${query}&signature=${await sign(secret, query)}`, { headers: { "X-MBX-APIKEY": key } });
  const body = await json(res);
  if (!res.ok || !Array.isArray(body)) throw new Error(why(res.status, body));
  // Each wallet's balance is in BTC (the endpoint's default quote asset).
  const wallets = body.map((w) => ({ name: w.walletName, btc: Number(w.balance) || 0 })).filter((w) => w.btc > 0);
  const btc = wallets.reduce((a, w) => a + w.btc, 0);
  let brl = 0;
  if (btc > 0) {
    const p = await json(await fetch(`${PRICES}/api/v3/ticker/price?symbol=BTCBRL`));
    const price = Number(p?.price);
    if (!(price > 0)) throw new Error("Sem a cotação BTC/BRL da Binance.");
    brl = Math.round(btc * price * 100) / 100;
  }
  const at = new Date(now()).toISOString();
  return {
    label: "binance",
    item: { id: "binance", status: "UPDATED", lastUpdatedAt: at, resourcesCollectedAt: at },
    accounts: [{ id: "binance", type: "CRYPTO", name: "Binance", balance: brl, currencyCode: "BRL", reserved: [], transactions: [] }],
    investments: [],
    wallets,
  };
}

export const validBinance = (b) => b && typeof b.key === "string" && typeof b.secret === "string" && /^[A-Za-z0-9]{32,128}$/.test(b.key) && /^[A-Za-z0-9]{32,128}$/.test(b.secret);
