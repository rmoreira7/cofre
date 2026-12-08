import test from "node:test";
import assert from "node:assert/strict";
import { createTelegram } from "../watch/telegram.mjs";
import { withRetry } from "../watch/net.mjs";
import { sendAll } from "../watch/send.mjs";
import { pendingWarnings } from "../src/lib/warnings.js";
import { EMPTY } from "../watch/state.mjs";

const blip = () => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new AggregateError([Object.assign(new Error("x"), { code: "ETIMEDOUT" })]), { code: "ETIMEDOUT" }) });
const ok = (result) => ({ status: 200, json: async () => ({ ok: true, result }) });
const no = (status, extra = {}) => ({ status, json: async () => ({ ok: false, description: `err ${status}`, ...extra }) });
const noWait = async () => {};

test("telegram: a connection timeout is retried and the message goes out", async () => {
  let n = 0;
  const tg = createTelegram({ token: "t", chatId: 1, wait: noWait, fetch: async () => (++n < 3 ? Promise.reject(blip()) : ok({ message_id: 7 })) });
  assert.equal((await tg.send("oi")).message_id, 7);
  assert.equal(n, 3);
});

test("telegram: gives up after 3 tries, and an API refusal is not retried", async () => {
  let n = 0;
  const down = createTelegram({ token: "t", chatId: 1, wait: noWait, fetch: async () => { n++; throw blip(); } });
  await assert.rejects(down.send("oi"));
  assert.equal(n, 3);
  n = 0;
  const bad = createTelegram({ token: "t", chatId: 1, wait: noWait, fetch: async () => { n++; return no(400); } });
  await assert.rejects(bad.send("oi"), /err 400/);
  assert.equal(n, 1);
});

test("retry: 429 waits Telegram's retry_after (capped at 30 s), a 5xx the backoff", async () => {
  const waits = [];
  let n = 0;
  const r = await withRetry(async () => {
    n++;
    if (n === 1) throw Object.assign(new Error("429"), { status: 429, retryAfter: 90 });
    if (n === 2) throw Object.assign(new Error("502"), { status: 502 });
    return "ok";
  }, { wait: async (ms) => waits.push(ms) });
  assert.equal(r, "ok");
  assert.deepEqual(waits, [30000, 6000]);
});

// A fake client: messages whose text matches `fail` never arrive.
const fakeTg = (fail = /$^/) => {
  const sent = [];
  let id = 100;
  return { sent, send: async (text) => { if (fail.test(text)) throw blip(); sent.push(text); return { message_id: ++id }; } };
};
const dec = (id, text) => ({ id, d: { id, kind: "bill" }, text });
const base = () => ({ ...structuredClone(EMPTY), seq: 5, closing: { sent: false } });
const warnSet = { cycle: "2026-12", at: "2026-12-07", daysLeft: 20, items: [{ id: "w1", kind: "target", spent: 7100, target: 7000 }, { id: "w2", kind: "pace", spent: 5000, projected: 8600, target: 7000 }] };

test("sendAll: one message lost does not stop the others, and nothing is recorded for it", async () => {
  const s = base(), tg = fakeTg(/FALHA/);
  const r = await sendAll(tg, s, {
    today: "2026-12-07", withState: true,
    reports: [{ id: "r1", state: "ok", text: "✅ ok" }, { id: "r2", state: "no", text: "FALHA report" }],
    urgent: [dec("a", "FALHA decisão"), dec("b", "🧾 Fatura")],
    week: "📅 semana", close: "FALHA fechamento", warns: [],
  });
  assert.deepEqual(r, { sent: 3, failed: 3 });
  assert.deepEqual(tg.sent, ["✅ ok", "🧾 Fatura", "📅 semana"]);
  assert.deepEqual(s.reported, { r1: "ok" }); // r2 is reported again tomorrow
  assert.equal(s.seq, 6); // the failed decision used no number
  assert.deepEqual(Object.values(s.messages).map((m) => m.id), ["b"]);
  assert.equal(s.closing.sent, false); // tried again on the next run
  assert.deepEqual(s.unsent, { at: "2026-12-07", n: 3 });
});

test("sendAll: a warning is marked sent only when it arrived", async () => {
  const s = base();
  const warns = pendingWarnings(s, warnSet, "2026-12-07");
  assert.equal(warns.length, 2);
  await sendAll({ send: async (t) => { if (t === warns[0].text) throw blip(); return { message_id: 1 }; } }, s, { today: "2026-12-07", withState: true, reports: [], urgent: [], week: null, close: null, warns });
  assert.deepEqual(s.warned, { cycle: "2026-12", ids: ["w2"] });
  assert.deepEqual(pendingWarnings(s, warnSet, "2026-12-08").map((w) => w.id), ["w1"]);
});

test("sendAll: the next run opens by saying how many did not arrive, once", async () => {
  const s = { ...base(), unsent: { at: "2026-12-07", n: 2 } }, tg = fakeTg();
  await sendAll(tg, s, { today: "2026-12-08", withState: true, reports: [], urgent: [], week: null, close: null, warns: [] });
  assert.match(tg.sent[0], /Em 07\/12, 2 mensagens não chegaram/);
  assert.equal(s.unsent, undefined);
  await sendAll(tg, s, { today: "2026-12-09", withState: true, reports: [], urgent: [], week: null, close: null, warns: [] });
  assert.equal(tg.sent.length, 1);
});

test("sendAll: when that note fails too, its count carries over", async () => {
  const s = { ...base(), unsent: { at: "2026-12-07", n: 2 } };
  const r = await sendAll(fakeTg(/não chegaram|FALHA/), s, { today: "2026-12-08", withState: true, reports: [], urgent: [dec("a", "FALHA")], week: null, close: null, warns: [] });
  assert.equal(r.failed, 1);
  assert.deepEqual(s.unsent, { at: "2026-12-08", n: 3 });
});
