// Sends the daily run's messages one by one. A message that still fails after the client's retries is skipped, not
// fatal: the rest go out, nothing is recorded for the skipped one (a decision due tomorrow too comes back, a warning
// and the month-end summary are tried again), and the next run opens by saying how many did not arrive.
// Logs carry counts and error codes only.
import { decisionText } from "./decide.mjs";
import { buttons, sig } from "./taps.mjs";
import { markWarned } from "../src/lib/warnings.js";

const why = (e) => e.cause?.code || e.code || e.description || e.message;

export function unsentNote(state, today) {
  const u = state.unsent;
  if (!u || u.at >= today) return null;
  delete state.unsent;
  const n = u.n === 1 ? "1 mensagem não chegou" : `${u.n} mensagens não chegaram`;
  return `⚠️ Em ${u.at.slice(8, 10)}/${u.at.slice(5, 7)}, ${n} (falha de conexão com o Telegram). O que ainda vale está nas mensagens de hoje e em Início › Decisões.`;
}

// reports: [{ id, state, text }], recorded in state.reported once sent. week, close: strings or null.
// urgent: decide()'s due decisions. warns: pendingWarnings().
export async function sendAll(tg, state, { today, withState, reports, urgent, week, close, warns }) {
  let sent = 0, failed = 0;
  const attempt = async (text, kb) => {
    try {
      const m = await tg.send(text, kb);
      sent++;
      return m;
    } catch (e) {
      failed++;
      console.log(`::warning::telegram send failed: ${why(e)}`);
      return null;
    }
  };
  // A note that itself fails carries its count over instead of counting as a new loss.
  const before = state.unsent;
  const note = withState ? unsentNote(state, today) : null;
  let carry = 0;
  if (note && !(await attempt(note))) { failed--; carry = before.n; }
  for (const r of reports) if (await attempt(r.text)) state.reported[r.id] = r.state;
  for (const u of urgent) {
    const text = decisionText(u);
    const n = withState ? state.seq + 1 : null;
    const m = await attempt(text, withState ? buttons(n) : null);
    if (m && withState) {
      state.seq = n;
      state.messages[n] = { id: u.id, d: u.d, text, at: today, mid: m.message_id, seen: sig(state, u.id) };
    }
  }
  if (week) await attempt(week);
  if (close && (await attempt(close))) state.closing.sent = true;
  for (const w of warns) if (await attempt(w.text)) markWarned(state, w);
  const lost = failed + carry + (state.unsent?.at === today ? state.unsent.n : 0);
  if (lost && withState) state.unsent = { at: today, n: lost };
  return { sent, failed };
}
