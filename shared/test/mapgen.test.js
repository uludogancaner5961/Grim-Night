import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, validateWorld, getDifficulty, ITEMS } from '../index.js';

test('120 rastgele seed: her dünya çözülebilir', () => {
  let retries = 0;
  for (let s = 1; s <= 60; s++) {
    for (const d of ['normal', 'hard']) {
      const W = generateWorld((s * 2654435761) >>> 0, d);
      retries += W.attempt;
      const v = validateWorld(W, getDifficulty(d));
      assert.ok(v.ok, `seed ${s} ${d}: ${v.reason}`);
    }
  }
  assert.ok(retries / 120 < 0.5, 'too many retries: ' + retries);
});

test('aynı seed => birebir aynı dünya (determinizm)', () => {
  const a = generateWorld(123456789, 'hard');
  const b = generateWorld(123456789, 'hard');
  assert.deepEqual(Array.from(a.levels[0].tiles), Array.from(b.levels[0].tiles));
  assert.deepEqual(Array.from(a.levels[1].tiles), Array.from(b.levels[1].tiles));
  assert.deepEqual(a.items.map((i) => [i.type, i.x, i.z]), b.items.map((i) => [i.type, i.x, i.z]));
  assert.equal(a.code, b.code);
});

test('farklı seed => farklı düzen ve görev sırası', () => {
  const orders = new Set();
  for (let s = 1; s <= 20; s++) {
    const W = generateWorld(s * 31337, 'normal');
    orders.add(W.objectives.map((o) => o.id).join('|'));
  }
  assert.ok(orders.size >= 8, 'görev sıraları çok benzer: ' + orders.size);
});

test('her eşyanın tanımı ve gerçek bir kullanım türü var', () => {
  for (const [id, def] of Object.entries(ITEMS)) {
    assert.ok(def.name && def.desc && def.purpose && def.use, id);
  }
});

test('zorluk farkı: zor modda daha az pil, daha uzun şifre', () => {
  const n = generateWorld(42, 'normal');
  const h = generateWorld(42, 'hard');
  const bat = (W) => W.items.filter((i) => i.type === 'battery').length;
  assert.ok(bat(h) < bat(n));
  assert.ok(h.code.length > n.code.length);
  assert.ok(h.items.some((i) => i.type === 'mystic_symbol'));
});
