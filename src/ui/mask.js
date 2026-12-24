// "Esconder valores" (the eye on Início's Patrimônio): every amount on screen becomes •••, in the whole app. It works on
// the text already drawn, never on the data or on the formatters, so what is sent out (Telegram, Google Agenda, the
// backup) always has the real numbers. A new screen is masked before it is painted (MutationObserver). The choice is kept
// on this phone; showing again puts the original text back in place.
const KEY = "cofre.hide", DOTS = "•••";
const AMOUNTS = [
  [/(R\$|US\$|USD|EUR)\s?\d[\d.,]*\d?(\s?mil(?!\w))?/g, `$1 ${DOTS}`],
  [/(?<![\d/])\d{1,3}(\.\d{3})+(,\d+)?(?![\d%])/g, DOTS],
  [/(?<![\d.,/])\d+,\d{2,}(?![\d%])(?!\s*%)/g, DOTS],
  [/(?<![\d.,/])\d+(,\d+)?\s?(k|mil)(?![\wà-ú])/g, DOTS],
];
export const maskText = (s) => AMOUNTS.reduce((t, [rx, to]) => t.replace(rx, to), s);

const ATTRS = ["aria-label", "title"];
export function createMask(root, { storage = globalThis.localStorage, Observer = globalThis.MutationObserver, doc = globalThis.document } = {}) {
  let hidden = false;
  try { hidden = storage.getItem(KEY) === "1"; } catch { /* private mode */ }
  const kept = new Map(); // text node or [element, attribute] → what it said
  const text = (n) => { const m = maskText(n.data); if (m !== n.data) { kept.set(n, n.data); n.data = m; } };
  const attrs = (el) => { for (const a of ATTRS) { const v = el.getAttribute?.(a), m = v && maskText(v); if (v && m !== v) { kept.set([el, a], v); el.setAttribute(a, m); } } };
  const walk = (n) => {
    if (n.nodeType === 3) { text(n); return; }
    if (n.nodeType !== 1) return;
    attrs(n);
    for (const c of n.childNodes) walk(c);
  };
  const seen = new Observer((list) => { if (hidden) for (const m of list) m.addedNodes.forEach(walk); });
  const apply = () => { doc.body.classList.toggle("values-hidden", hidden); };
  seen.observe(root, { childList: true, subtree: true });
  apply();
  return {
    get hidden() { return hidden; },
    toggle() {
      hidden = !hidden;
      try { storage.setItem(KEY, hidden ? "1" : "0"); } catch { /* private mode */ }
      if (hidden) walk(root);
      else { for (const [k, v] of kept) { if (Array.isArray(k)) k[0].setAttribute(k[1], v); else k.data = v; } kept.clear(); }
      apply();
      return hidden;
    },
    // A new screen replaces the old one: its nodes are gone, so is what they said.
    forget: () => kept.clear(),
  };
}
