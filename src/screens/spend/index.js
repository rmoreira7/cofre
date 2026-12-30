// Gastos: Ciclo · Grupos · Fatura · Parcelas · Viagens · Histórico, and Buscar behind the 🔍 in the title bar. The sub-tabs share
// the app's derived view as their context.
import { tabbedScreen } from "../../ui/tabbed.js";
import { header } from "../../ui/shell.js";
import * as cycle from "./cycle.js";
import * as groups from "./groups.js";
import * as bills from "./bills.js";
import * as history from "./history.js";
import * as trips from "./trips.js";
import * as search from "./search.js";

const FIND_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>`;
const subs = [cycle, groups, bills, bills.installments, trips, history, search];

export const screen = {
  tab: "spend",
  title: "Gastos",
  subs,
  head: (ctx) => header(ctx, "Gastos", `<button class="icon-btn${ctx.sub("spend", subs.map((s) => s.id)) === search.id ? " on" : ""}" data-sub="${search.id}" aria-label="Buscar gastos">${FIND_ICON}</button>`),
  context: (ctx) => ctx.view(),
};

export const { render } = tabbedScreen(screen);
