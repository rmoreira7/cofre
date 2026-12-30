# cofre

A personal finance PWA that runs entirely on the phone.

- The site serves **code only**. No data, keys or personal rules are ever committed or hosted.
- The phone talks directly to the [Pluggy](https://pluggy.ai) Open Finance API, and keeps credentials and the
  data snapshot encrypted in IndexedDB (WebCrypto, PIN-derived key).
- No framework, no runtime dependencies. Besides Pluggy, the phone calls two public APIs with nothing personal in
  the request: AwesomeAPI (currency codes, for foreign balances) and the Central Bank (today's CDI, for Rendimentos).
- Binance, when the rules file carries a read-only key: the phone signs the request itself (WebCrypto HMAC), asks the
  WebSocket API (the REST one refuses web pages) and adds Spot + flexible Earn, in BRL at Binance's public prices, to
  Patrimônio. The watcher cannot (Binance refuses US
  addresses, where GitHub's runners are).
- Bitcoin, when the rules file carries a purchase (`btc`): Carteira compares it with Binance's public price, and the watcher
  sends one message each time the price crosses ±10% of what was paid (`src/lib/btc.js`). The result is in dollars first; two
  charts show BTC/USDT and USDT/BRL over 7, 30 or 90 days (`src/screens/investments/trend.js`).
- The eye on Início hides every amount in the whole app (`src/ui/mask.js`). It masks the drawn text only: what is sent to
  Telegram or Google Agenda keeps the real numbers.
- Installments brought forward ("antecipar") go on the bill they were paid with, and count as spending in the month they
  were due in, so they never eat the current cycle's target (`bringForward` in `src/lib/cardtx.js`).

## Leak gate

`scripts/check-no-personal-data.sh` runs in CI on every push (generic patterns) and locally before every
push with a private denylist kept outside the repo:

```bash
DENYLIST=/path/outside/repo/denylist.txt scripts/install-hooks.sh
```

## Daily watcher

`watch/` runs once a day from `.github/workflows/watch.yml` (08:00 BRT). It pulls Pluggy with the same `src/lib`
the app uses and sends the decisions that are due to a private Telegram chat: maturities at D-7/3/1/0 with the
ladder's split, a new fixed-income purchase that breaks a reinvestment rule (`src/lib/purchases.js`: under the CDB
floor, an LCA/LCI at its CDB equivalent; BRB; an issuer ≥ 40% of that bank's fixed income; past the FGC limit; a term
beyond the ladder's 48 months; once per purchase, never the joint account's), card bills at D-3/1, renewals (subscriptions, annual plans) at D-30/7/1/0, and a Monday message: last week's spending and the cycle (built on the phone, `src/lib/weekly.js`), what falls due
this week, idle cash with its cost per business day (own accounts only: a joint account's checking is the household's and stays out of the total), FGC, failed banks, expiring consents. Mid-cycle warnings (a group past its limit, the target passed, spending well
above the usual pace) are built on the phone (`src/lib/warnings.js`) and sent once each per cycle. The renewal list is a private Actions secret (`COFRE_RENEWALS`)
and a `renewals` list in the rules file, never in this repository.

A Telegram call that hits a network blip is retried (3 tries; `watch/net.mjs`). A message that still fails is skipped,
not fatal (`watch/send.mjs`): the others go out, the state is still saved, nothing is recorded for the lost one (it is
tried again on the next run), and the next run opens by saying how many did not arrive.

The daily run writes `run.at` in its state as its last step. If that is missing by 09:00, the taps job says so on Telegram,
once a day, and the app shows it on Início (`src/lib/watchdog.js`); the app also covers a scheduler that stopped entirely.

Each decision is its own Telegram message with **✓ Feito / ⏰ Adiar** buttons (then **↩ Desfazer**). `taps.yml` picks up
the taps every ~10 minutes from 07:00 to 23:00 (started by cron-job.org; a network blip skips the run) and edits the message; the daily run stops repeating a decided item, checks it against the
bank data with the app's `outcome()`, and reports once (confirmed, or not found: it then speaks again). That memory is
`state.enc` on the `watch-state` branch, AES-256-GCM with the `COFRE_STATE_KEY` secret: public repository, unreadable
file. Decision ids are the app's (`src/lib/decisions.js`). This is
the one place data leaves the phone: the message text goes through Telegram. Credentials live only in the repo's
Actions secrets, and the logs carry counts only.

**Phone ↔ Telegram.** The app's Início › Decisões and the Telegram buttons are the same decisions (same ids),
merged per decision: the latest change wins, an undo included (kept as a timestamped tombstone so it travels too,
`src/lib/sync.js`). The phone reads the watcher's `state.enc` through the GitHub API (public ciphertext, no token) and
writes its own `phone.enc` to a **secret gist** with a fine-grained token that has only *Gists: read and write*: it
can touch no repository, so a leaked phone token can never change the code Pages serves. The watcher reads the gist
(`COFRE_PHONE_GIST`) on every taps and daily run and edits each message whose decision changed on the phone. One
writer per file: the watcher writes only `state.enc`, the phone only `phone.enc`. The key, the gist id and the
token reach the phone inside the rules file (`sync`), never typed in. `phone.enc` also carries the categories picked on
the phone, which the laptop reads into its `user_overrides.json` (`finance/pluggy/pull_overrides.mjs`); the rules file
can carry group `limits` set on the laptop, under any limit set on the phone (`limitsOf`).

With `OPENAI_API_KEY` set, each maturity message gets a one- or two-sentence explanation (`watch/explain.mjs`,
Responses API, `store: false`). OpenAI receives only that decision's facts as the rules computed them (issuer,
amount, date, suggested split, which ladder rungs are below and above the target, CDI cost per business day). The
model compares nothing itself (given the shares and the target it got above/below wrong in testing); every number in
its reply must appear verbatim in those facts, and a reply that does not, or that leaks a field name, is dropped.

## Architecture

```
src/
  lib/        pure domain logic, no DOM: Pluggy client, vault, categorize, spend, model, income, ladder, projection…
    view.js   the view: everything the screens show, derived from the vault's data once per change
  ui/         chrome shared by every screen
    shell.js  title bar, empty state, download helper
    tabbed.js tabbedScreen(): a tab = header + sub-tab pills + one pane per sub-tab
  screens/
    home.js   Início: a summary whose rows open the sub-tab where each thing is dealt with
    <tab>/index.js       the tab: its sub-tabs, and the context they share (built once per render)
    <tab>/<sub-tab>.js   one sub-tab: id, label, render(t, ctx) → HTML, optional bind(pane, t, ctx, { repaint, rerender })
  main.js     vault, refresh, routing (a tab opens on its first sub-tab), auto-lock
```

- **Tabs:** Gastos (Ciclo · Grupos · Fatura · Viagens · Histórico, Buscar behind the 🔍) · Investimentos (Carteira · Rendimentos · Vencimentos · Regras) ·
  Projeção (Cenários · Real × plano · Premissas) · Ajustes (Conexões · Contas · Metas · Segurança · App).
- A sub-tab owns its pane: `repaint()` redraws only it (UI state changed), `rerender()` the whole tab (data changed). A
  sub-tab that throws shows an error in its own pane and the others still work.
- Links between tabs are `data-go="tab:sub"`; pills are `data-sub="id"`. Both are handled once, in `main.js`.
- Adding a module: `node scripts/update-shell.mjs` refreshes the service worker's cache list (a test fails until you do).
- Tests: `npm test`. Besides the `lib` tests, every sub-tab is rendered against a fictional snapshot, and a static check
  fails when a screen module calls a function it never imports.
