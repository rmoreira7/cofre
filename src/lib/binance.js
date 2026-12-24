// Binance, read-only: the Spot wallet (flexible Earn shows up in it as LD… assets) in BRL, as one more item of the
// snapshot. The phone asks Binance's WebSocket API: the private REST endpoints refuse every web page (their CORS
// preflight rejects X-MBX-APIKEY), and a WebSocket has no preflight. The Funding wallet and locked Earn have no
// WebSocket method, so they are not in the total. The phone signs with WebCrypto; the key and secret reach it inside
// the sealed rules file (`binance`), never typed in, never in this repository. The GitHub watcher cannot do the same:
// Binance refuses US addresses.
//
// The money is an account of type CRYPTO: it counts in Patrimônio, but it is not checking (no "dinheiro parado"
// decision) and not an investment position (a price swing is not "rendimento").
const API = "wss://ws-api.binance.com/ws-api/v3";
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

// One request, one answer. A blocked region and no signal look the same here: the browser gives no status.
export function ask(method, params, { WebSocket = globalThis.WebSocket, timeout = 15000 } = {}) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(API);
    const end = (fn, v) => { clearTimeout(t); ws.onerror = ws.onclose = ws.onmessage = null; fn(v); try { ws.close(); } catch { /* already closed */ } };
    const lost = () => end(no, new Error("Sem conexão com a Binance: confira a internet e desligue a VPN do celular."));
    const t = setTimeout(lost, timeout);
    ws.onopen = () => ws.send(JSON.stringify({ id: "1", method, params }));
    ws.onerror = ws.onclose = lost;
    ws.onmessage = (e) => {
      let m = null;
      try { m = JSON.parse(e.data); } catch { /* falls in the error below */ }
      if (m?.status === 200) end(ok, m.result); else end(no, new Error(why(m?.status, m?.error)));
    };
  });
}

// BRL for one unit of an asset, or null: its own BRL pair, else through USDT or BTC.
export function priceIn(prices, asset) {
  const p = (s) => Number(prices.get(s)) || 0;
  if (asset === "BRL") return 1;
  return p(`${asset}BRL`) || p(`${asset}USDT`) * p("USDTBRL") || p(`${asset}BTC`) * p("BTCBRL") || null;
}

// → a snapshot item: { label: "binance", item, accounts: [{ type: "CRYPTO", balance (BRL) }], investments: [], wallets,
// unpriced: assets with no public price, left out of the total }.
export async function pullBinance({ key, secret, fetch = globalThis.fetch, WebSocket = globalThis.WebSocket, now = Date.now }) {
  const params = { apiKey: key, omitZeroBalances: true, recvWindow: 10000, timestamp: now() };
  const query = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const { balances } = await ask("account.status", { ...params, signature: await sign(secret, query) }, { WebSocket });
  const held = balances.map((b) => ({ name: b.asset, qty: Number(b.free) + Number(b.locked) })).filter((b) => b.qty > 0);
  const wallets = [], unpriced = [];
  if (held.length) {
    const list = await fetch(`${PRICES}/api/v3/ticker/price`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!Array.isArray(list)) throw new Error("Sem as cotações da Binance.");
    const prices = new Map(list.map((x) => [x.symbol, x.price]));
    for (const { name, qty } of held) {
      const unit = priceIn(prices, name) ?? (/^LD./.test(name) ? priceIn(prices, name.slice(2)) : null);
      if (unit) wallets.push({ name, qty, brl: Math.round(qty * unit * 100) / 100 }); else unpriced.push(name);
    }
  }
  const brl = Math.round(wallets.reduce((a, w) => a + w.brl, 0) * 100) / 100;
  const at = new Date(now()).toISOString();
  return {
    label: "binance",
    item: { id: "binance", status: "UPDATED", lastUpdatedAt: at, resourcesCollectedAt: at },
    accounts: [{ id: "binance", type: "CRYPTO", name: "Binance", balance: brl, currencyCode: "BRL", reserved: [], transactions: [] }],
    investments: [],
    wallets,
    unpriced,
  };
}

export const validBinance = (b) => b && typeof b.key === "string" && typeof b.secret === "string" && /^[A-Za-z0-9]{32,128}$/.test(b.key) && /^[A-Za-z0-9]{32,128}$/.test(b.secret);
