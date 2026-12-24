import test from "node:test";
import assert from "node:assert/strict";
import { maskText, createMask } from "../src/ui/mask.js";
import { brl, mil } from "../src/lib/format.js";

test("every way the app writes an amount is hidden; dates, percentages and counts stay", () => {
  for (const s of [brl(5), brl(1234), brl(1234.5, 2), mil(123400), "US$ 12.345", "USD 12,50", "7,3k", "salário 12.000", "1.234,56"]) assert.doesNotMatch(maskText(s), /\d/, s);
  assert.equal(maskText(`rende ≈ ${brl(1234)}/mês`), "rende ≈ R$ •••/mês");
  for (const s of ["26/11 → 25/12", "116% CDI", "~102,5% CDI", "13,65%", "1.362%", "em 48 dias", "dez/26", "22 datas", "2/6", "12–18m", "Dados dos bancos: ontem, 17:01"]) assert.equal(maskText(s), s);
});

test("hiding masks what is drawn and what comes later; showing puts the text back; the choice is kept", () => {
  const text = (data) => ({ nodeType: 3, data }), el = (...childNodes) => ({ nodeType: 1, childNodes, getAttribute: () => null });
  const store = {}, storage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  let added; class Observer { constructor(f) { added = (n) => f([{ addedNodes: [n] }]); } observe() {} }
  const doc = { body: { classList: { toggle() {} } } };
  const a = text("R$ 100"), root = el(a), m = createMask(root, { storage, Observer, doc });
  assert.equal(m.hidden, false);
  m.toggle();
  assert.equal(a.data, "R$ •••");
  const later = text("R$ 7"); added(el(later));
  assert.equal(later.data, "R$ •••");
  assert.equal(createMask(root, { storage, Observer, doc }).hidden, true);
  m.toggle();
  assert.deepEqual([a.data, later.data], ["R$ 100", "R$ 7"]);
});
