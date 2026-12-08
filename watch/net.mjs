// Network failures and retries for the watcher's calls to Telegram and GitHub.

// A connection that never reached the server (timeout, DNS, reset), as opposed to an API answer saying no.
const NET = /^(ETIMEDOUT|ENETUNREACH|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR_\w+)$/;
export function isNetworkError(e) {
  for (let c = e, i = 0; c && i < 5; c = c.cause, i++) {
    if (NET.test(c.code || "") || (c.errors || []).some((x) => NET.test(x.code || ""))) return true;
  }
  return false;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs fn() up to `delays.length + 1` times while the failure is worth another try: a network blip, Telegram's
// "too many requests" (waits its retry_after, at most 30 s) or a server error. An API refusal fails at once.
export async function withRetry(fn, { delays = [2000, 6000], wait = sleep } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const again = isNetworkError(e) || e.status === 429 || e.status >= 500;
      if (!again || i >= delays.length) throw e;
      await wait(e.status === 429 && e.retryAfter ? Math.min(e.retryAfter * 1000, 30000) : delays[i]);
    }
  }
}
