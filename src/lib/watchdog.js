// Did the daily run (watch/run.mjs, 08:00) happen? It writes `run.at` in its state as its last step, so a run that failed
// half way counts as missing. Asked in two places: the taps job, which tells Telegram once a day, and the app, which
// also covers the case where the scheduler itself stopped (then no job is left to tell).
import { localToday, daysBetween } from "./format.js";

export const DUE_HOUR = 9; // an hour of slack after 08:00

// at: when the last complete run ended (ISO). Null (never seen) is not "stopped": there is nothing to compare with.
export function runMissing(at, now = new Date()) {
  if (!at) return false;
  const behind = daysBetween(localToday(new Date(at)), localToday(now));
  return now.getHours() >= DUE_HOUR ? behind >= 1 : behind >= 2;
}

// The taps job's message, once per day while it is stopped. → text or null; marks state.runWarned.
export function runWarning(state, now = new Date()) {
  const today = localToday(now);
  if (now.getHours() < DUE_HOUR || !runMissing(state.run?.at, now) || state.runWarned === today) return null;
  state.runWarned = today;
  return "⚠️ <b>O aviso das 08:00 não rodou hoje</b>\nAbra o Cofre para ver o que vence. Eu aviso quando voltar.";
}
