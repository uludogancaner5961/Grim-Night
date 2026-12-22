// Doğma noktaları: oyuncu hiçbir duvarın, mobilyanın ya da modelin (araba dahil) içinde başlamaz; önü açıktır;
// çok oyunculu başlangıçta oyuncular yan yana dizilir (kimse bir arkadaşının sırtına bakarak başlamaz).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, positionFree, moveBox, nearestFree, GAME } from '../index.js';

const FWD = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] };

test('100 dünya x 8 doğma noktası: gövde serbest, dışarıda, önü 2,5 m açık, birbirinin önünde değil', () => {
  for (let s = 1; s <= 100; s++) {
    const d = s % 3 === 0 ? 'hard' : 'normal';
    const W = generateWorld((s * 2246822519) >>> 0, d);
    const L = W.levels[0];
    const shut = W.doors.map(() => ({ open: false }));
    const f = FWD[W.spawn.side];
    const lv = [-f[1], f[0]];
    assert.equal(W.spawnPoints.length, 8);
    for (const [i, p] of W.spawnPoints.entries()) {
      const tag = `seed ${s} nokta ${i} (${p.x}, ${p.z})`;
      assert.ok(positionFree(L, shut, p.x, p.z, GAME.PLAYER_RADIUS + 0.02), `${tag}: gövde bir engele değiyor`);
      assert.equal(L.building[L.i(Math.floor(p.x), Math.floor(p.z))], -1, `${tag}: bina içinde`);
      let x = p.x;
      let z = p.z;
      for (let k = 0; k < 10; k++) [x, z] = moveBox(L, shut, x, z, f[0] * 0.25, f[1] * 0.25, GAME.PLAYER_RADIUS);
      assert.ok(Math.hypot(x - p.x, z - p.z) > 2.4, `${tag}: önü kapalı`);
      for (const q of W.spawnPoints.slice(0, i)) {
        const rx = p.x - q.x;
        const rz = p.z - q.z;
        assert.ok(Math.hypot(rx, rz) >= 1.2, `${tag}: başka bir noktaya çok yakın`);
        const inLine = Math.abs(rx * lv[0] + rz * lv[1]) < 0.9 && Math.abs(rx * f[0] + rz * f[1]) < 5;
        assert.ok(!inLine, `${tag}: bir arkadaşın tam önünde/arkasında`);
      }
    }
    // başlangıç arabası oyuncunun yanında; önünde değil
    const car = W.props.find((p) => p.type === 'car' && Math.hypot(p.cx - W.spawn.x, p.cz - W.spawn.z) < 7);
    assert.ok(car, `seed ${s}: başlangıç arabası yok`);
    const along = (car.cx - W.spawn.x) * f[0] + (car.cz - W.spawn.z) * f[1];
    const side = Math.abs((car.cx - W.spawn.x) * lv[0] + (car.cz - W.spawn.z) * lv[1]);
    assert.ok(side > 2.5 || along < 0, `seed ${s}: araba oyuncunun önünde`);
  }
});

test('nearestFree: engelin içindeki bir noktaya en yakın serbest karo merkezini bulur', () => {
  const W = generateWorld(42, 'normal');
  const L = W.levels[0];
  const doors = W.doors.map(() => ({ open: false }));
  const b = W.buildings.find((o) => o.lvl === 0);
  const wx = b.x + 0.5;
  const wz = b.z + 0.5; // bina köşe duvarı
  assert.ok(!positionFree(L, doors, wx, wz, GAME.PLAYER_RADIUS));
  const f = nearestFree(L, doors, wx, wz, GAME.PLAYER_RADIUS, 8);
  assert.ok(f && positionFree(L, doors, f.x, f.z, GAME.PLAYER_RADIUS));
  assert.ok(Math.hypot(f.x - wx, f.z - wz) <= 2.2);
});
