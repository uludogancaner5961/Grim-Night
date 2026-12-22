// Eşya kullanımı, bırakma ve verme. Her eşyanın etkisi burada sunucu tarafında uygulanır.
import { GAME, NOISE, GE, ITEMS, ZONE_NAME, ROOM_NAME, DIARY_PAGES, isBlocked } from '@grim/shared';
import { unlockDoor } from '../game/interactions.js';

function forwardPoint(s, p, maxDist) {
  // oyuncunun baktığı yönde, duvara çarpana kadar ilerle
  const L = s.W.levels[p.lvl];
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  let x = p.x;
  let z = p.z;
  for (let d = 0.25; d <= maxDist; d += 0.25) {
    const nx = p.x + fx * d;
    const nz = p.z + fz * d;
    if (isBlocked(L, s.doors, Math.floor(nx), Math.floor(nz))) break;
    x = nx;
    z = nz;
  }
  return { x, z };
}

export function useItem(s, p, slot, msg) {
  const st = p.inv.slots[slot];
  if (!st) return;
  const def = ITEMS[st.type];
  if (p.channel) return s.toast(p.id, 'Şu an başka bir şey yapıyorsun.', 'warn');
  const hiddenOk = ['read', 'diary', 'map', 'decode', 'radio', 'map_piece', 'photo', 'drink'].includes(def.use);
  if (p.hidden >= 0 && !hiddenOk) return s.toast(p.id, 'Saklanırken bunu kullanamazsın.', 'warn');
  switch (def.use) {
    case 'toggle_flashlight':
      return s.eventTo(p.id, { type: 'toggle_flashlight' });
    case 'battery': {
      if (!p.inv.has('flashlight')) return s.toast(p.id, 'Takacak bir el fenerin yok.', 'warn');
      if (p.battery >= 99) return s.toast(p.id, 'El fenerinin pili zaten dolu.', 'info');
      p.flashlight = false;
      return s.startChannel(p, 'battery', GAME.BATTERY_SWAP_TIME, 'Pil değiştiriliyor…', () => {
        if (!p.inv.has('battery')) return;
        p.inv.consume('battery', 1);
        p.battery = 100;
        s.sendInv(p);
        s.eventTo(p.id, { type: GE.SOUND, sound: 'battery_in', self: true });
      }, { noise: { r: NOISE.batterySwap, type: 'click', every: 1.2 } });
    }
    case 'heal': {
      if (p.health >= p.maxHealth - 1 && !p.bleeding) return s.toast(p.id, 'Sağlığın zaten dolu.', 'info');
      return s.startChannel(p, 'heal', def.channel, `${def.name} kullanılıyor…`, () => {
        if (!p.inv.has(st.type)) return;
        p.inv.consume(st.type, 1);
        p.health = Math.min(p.maxHealth, p.health + def.heal);
        p.bleeding = false;
        s.sendInv(p);
        s.eventTo(p.id, { type: GE.SOUND, sound: 'bandage', self: true });
      });
    }
    case 'throw_light': {
      const pt = forwardPoint(s, p, 7);
      p.inv.takeFromSlot(slot, 1);
      s.sendInv(p);
      const id = s.nextLightId++;
      const l = { id, kind: 'glow', lvl: p.lvl, x: pt.x, z: pt.z, expires: s.time + 90, from: { x: p.x, z: p.z } };
      s.lights.set(id, l);
      s.event({ type: GE.LIGHT_SPAWN, light: l });
      s.noise(p.lvl, pt.x, pt.z, NOISE.throw * 0.6, 'throw', p.id);
      return;
    }
    case 'toggle_lighter':
      if (p.lighterFuel <= 0) return s.toast(p.id, 'Çakmağın yakıtı kalmadı.', 'warn');
      return s.eventTo(p.id, { type: 'toggle_lighter' });
    case 'place_candle': {
      if (!p.inv.has('lighter')) return s.toast(p.id, 'Mumu yakmak için bir çakmak gerekiyor.', 'warn');
      const pt = forwardPoint(s, p, 1.0);
      p.inv.takeFromSlot(slot, 1);
      s.sendInv(p);
      const id = s.nextLightId++;
      const l = { id, kind: 'candle', lvl: p.lvl, x: pt.x, z: pt.z, expires: s.time + 180 };
      s.lights.set(id, l);
      s.event({ type: GE.LIGHT_SPAWN, light: l });
      return;
    }
    case 'radio': {
      // tarama: en yakın yaratığın uzaklığına göre parazit şiddeti
      let best = Infinity;
      for (const c of s.creatures) if (!c.banished && c.lvl === p.lvl) best = Math.min(best, Math.hypot(c.x - p.x, c.z - p.z));
      const level = best < 12 ? 3 : best < 25 ? 2 : best < 45 ? 1 : 0;
      const txt = ['Telsiz sessiz. Yakında bir şey yok gibi.', 'Hafif bir parazit… uzakta bir şey var.', 'Parazit güçleniyor. Yaratık yakın olabilir!', 'Telsiz çıldırmış gibi cızırdıyor! ÇOK yakın!'][level];
      s.eventTo(p.id, { type: GE.SOUND, sound: 'radio_static', self: true, level });
      return s.toast(p.id, txt + ' (Konuşmak için T tuşunu basılı tut.)', level >= 2 ? 'danger' : 'info');
    }
    case 'key':
    case 'card':
      return s.toast(p.id, `${def.name}: ilgili kapıya yaklaşıp E ile etkileşime geç.`, 'info');
    case 'tool':
      return s.toast(p.id, `${def.name}: ${def.purpose}`, 'info');
    case 'install':
      return s.toast(p.id, `${def.name}: ${def.purpose}`, 'info');
    case 'shrine':
    case 'burn':
      return s.toast(p.id, `${def.name}: ${def.purpose}`, 'info');
    case 'read': {
      const pos = st.data?.positions || [];
      const decoded = !st.data?.symbols || p.inv.has('mystic_symbol');
      const digits = pos.map((i) => ({ pos: i, digit: Number(s.W.code[i]) }));
      return s.eventTo(p.id, { type: GE.NOTE, kind: 'code', title: 'Şifre Notu', digits, length: s.W.code.length, symbols: !decoded });
    }
    case 'decode':
      return s.toast(p.id, 'Tabletteki semboller şifre notlarındaki işaretlerle eşleşiyor. Notlar artık okunabilir.', 'info');
    case 'map':
      return s.eventTo(p.id, { type: GE.MAP, full: true });
    case 'map_piece': {
      const zones = st.data?.zones || [];
      if (!zones.length) return s.toast(p.id, 'Parça o kadar yıpranmış ki hiçbir şey seçilmiyor.', 'warn');
      return s.eventTo(p.id, { type: GE.MAP, zones, title: 'Harita parçası: ' + zones.map((z) => ZONE_NAME[z]).join(', ') });
    }
    case 'photo': {
      const clue = diaryClue(s, p);
      return s.eventTo(p.id, { type: GE.NOTE, kind: 'photo', title: 'Eski Fotoğraf', text: 'Solmuş bir fotoğraf. Arkasında kurşun kalemle yazılmış bir not var:', clue });
    }
    case 'drink':
      return s.startChannel(p, 'drink', def.channel, 'İçiliyor…', () => {
        if (!p.inv.has(st.type)) return;
        p.inv.consume(st.type, 1);
        p.stamina = 100;
        p.exhausted = false;
        p.energyT = 30;
        s.sendInv(p);
        s.toast(p.id, 'Enerji yerine geldi. 30 saniye boyunca daha az yorulacaksın.', 'success');
      }, { noise: { r: 3, type: 'step', every: 1 } });
    case 'fuel': {
      if (p.inv.has('lighter') && p.lighterFuel < 149) {
        return s.startChannel(p, 'install', 1.4, 'Çakmak dolduruluyor…', () => {
          if (!p.inv.has('fuel_can')) return;
          p.lighterFuel = 150;
          s.toast(p.id, 'Çakmağın yakıtı doldu. Bidonda jeneratör için yeterince yakıt kaldı.', 'success');
        });
      }
      return s.toast(p.id, `${def.name}: ${def.purpose}`, 'info');
    }
    case 'lockpick': {
      // önündeki, anahtarla açılan kilitli kapı
      const range = GAME.INTERACT_RANGE + 0.3;
      let best = null;
      for (const d of s.W.doors) {
        const ds = s.doors[d.id];
        if (d.lvl !== p.lvl || ds.open || ds.hidden || !ds.lock) continue;
        const dx = d.x + 0.5 - p.x;
        const dz = d.z + 0.5 - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > range) continue;
        const facing = (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / Math.max(0.01, dist);
        if (facing < 0.3) continue;
        if (!best || dist < best.dist) best = { d, ds, dist };
      }
      if (!best) return s.toast(p.id, 'Maymuncuk: kilitli bir kapıya yaklaşıp ona bak.', 'info');
      if (best.ds.lock.type !== 'key') return s.toast(p.id, 'Bu kilit maymuncukla açılmaz.', 'warn');
      const hard = s.difficulty === 'hard';
      return s.startChannel(p, 'lockpick', hard ? 9 : 6.5, 'Kilit maymuncukla zorlanıyor…', () => {
        const cur = p.inv.slots[slot];
        if (!cur || cur.type !== 'lockpick' || !best.ds.lock) return;
        if (Math.random() < (hard ? 0.55 : 0.7)) {
          unlockDoor(s, p, best.d.id, 'Kilidi maymuncukla açtın!');
          return;
        }
        cur.charges = (cur.charges ?? def.charges) - 1;
        s.event({ type: GE.SOUND, sound: 'pliers_cut', lvl: p.lvl, x: best.d.x + 0.5, z: best.d.z + 0.5 });
        if (cur.charges <= 0) {
          p.inv.slots[slot] = null;
          s.toast(p.id, 'Son kanca da kırıldı. Maymuncuk seti işe yaramaz.', 'warn');
        } else s.toast(p.id, `Kanca kırıldı! (${cur.charges} deneme kaldı)`, 'warn');
        s.sendInv(p);
      }, { still: true, noise: { r: 8, type: 'metal', every: 1.4, sound: 'unlock' } });
    }
    case 'diary': {
      const page = DIARY_PAGES[(st.data?.page ?? 0) % DIARY_PAGES.length];
      const clue = diaryClue(s, p);
      return s.eventTo(p.id, { type: GE.NOTE, kind: 'diary', title: page.title, text: page.text, clue });
    }
    case 'charge': {
      if (!p.inv.has('flashlight')) return s.toast(p.id, 'Şarj edecek bir el fenerin yok.', 'warn');
      if (p.battery >= 98) return s.toast(p.id, 'Pil zaten dolu.', 'info');
      p.flashlight = false;
      return s.startChannel(p, 'charge', def.channel, 'Dinamo çevriliyor…', () => {
        const cur = p.inv.slots[slot];
        if (!cur || cur.type !== 'charger') return;
        p.battery = Math.min(100, p.battery + 45);
        cur.charges = (cur.charges ?? def.charges) - 1;
        if (cur.charges <= 0) {
          p.inv.slots[slot] = null;
          s.toast(p.id, 'Şarj cihazı bozuldu.', 'warn');
        }
        s.sendInv(p);
      }, { noise: { r: 9, type: 'dynamo', every: 1, sound: 'dynamo' } });
    }
    case 'throw_noise': {
      const pt = forwardPoint(s, p, 8);
      p.inv.takeFromSlot(slot, 1);
      s.sendInv(p);
      const it = s.spawnItem('noise_toy', p.lvl, pt.x, 0.05, pt.z);
      s.emitters.push({ itemId: it.id, lvl: p.lvl, x: pt.x, z: pt.z, r: 26, type: 'toy', sound: 'music_box', delay: 0.6, dur: 8, tick: 0 });
      s.noise(p.lvl, pt.x, pt.z, NOISE.throw, 'throw', p.id);
      return;
    }
    case 'place_sensor': {
      p.inv.takeFromSlot(slot, 1);
      s.sendInv(p);
      const id = s.nextLightId++;
      const sensor = { id, lvl: p.lvl, x: p.x, z: p.z, owner: p.id, cool: 2 };
      s.sensors.set(id, sensor);
      s.event({ type: GE.SENSOR, sensor: { id, lvl: p.lvl, x: p.x, z: p.z } });
      return s.toast(p.id, 'Sensör yerleştirildi. Yaratık yaklaşırsa takım uyarılacak.', 'success');
    }
    case 'flash': {
      const cur = p.inv.slots[slot];
      cur.charges = (cur.charges ?? def.charges) - 1;
      s.event({ type: GE.FLASH, pid: p.id, lvl: p.lvl, x: p.x, z: p.z, yaw: p.yaw });
      s.noise(p.lvl, p.x, p.z, 6, 'flash', p.id);
      let hit = 0;
      for (const c of s.creatures) {
        if (c.banished || c.lvl !== p.lvl) continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d > 13) continue;
        const want = Math.atan2(-(c.x - p.x), -(c.z - p.z));
        let diff = want - p.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.6) continue;
        if (!c.los(p.x, p.z)) continue;
        c.stun(c.type === 'mannequin' ? 6 : c.type === 'hollow' ? 2.5 : 3.5);
        hit++;
      }
      if (cur.charges <= 0) {
        p.inv.slots[slot] = null;
        s.toast(p.id, 'Kameranın filmi bitti.', 'warn');
      } else if (hit) s.toast(p.id, `Flaş! Yaratık sersemledi. (${cur.charges} film kaldı)`, 'success');
      else s.toast(p.id, `${cur.charges} film kaldı.`, 'info');
      s.sendInv(p);
      return;
    }
    case 'place_recorder': {
      const pt = forwardPoint(s, p, 1.2);
      p.inv.takeFromSlot(slot, 1);
      s.sendInv(p);
      const it = s.spawnItem('recorder', p.lvl, pt.x, 0.05, pt.z);
      s.emitters.push({ itemId: it.id, lvl: p.lvl, x: pt.x, z: pt.z, r: 20, type: 'recorder', sound: 'recorder_steps', delay: 5, dur: 6, tick: 0 });
      return s.toast(p.id, 'Kayıt cihazı 5 saniye sonra ayak sesleri çalacak.', 'info');
    }
    default:
      return null;
  }
}

function diaryClue(s, p) {
  // henüz kimsenin envanterinde olmayan, dünyada duran önemli eşyalardan birinin yerini fısılda
  const important = ['mansion_key', 'basement_key', 'storage_key', 'lab_card', 'fuse', 'gate_part', 'code_note', 'screwdriver', 'pliers', 'hammer', 'rope', 'secret_key', 'mystic_symbol'];
  const cands = [...s.items.values()].filter((it) => important.includes(it.type));
  if (!cands.length) return 'Sayfanın kenarında silik bir not var ama okunamıyor.';
  // oyuncuya en uzak olmayan, rastgele birini seç
  const it = cands[Math.floor(Math.random() * cands.length)];
  const L = s.W.levels[it.lvl];
  const zone = ZONE_NAME[L.zone[L.i(Math.floor(it.x), Math.floor(it.z))]];
  const room = it.room >= 0 ? ROOM_NAME[s.W.rooms[it.room].type] : null;
  return `Kenara karalanmış: "${ITEMS[it.type].name} … ${zone}${room ? ', ' + room : ''}…"`;
}

export function dropItem(s, p, slot, msg) {
  const st = p.inv.slots[slot];
  if (!st || p.channel) return;
  if (p.hidden >= 0) return s.toast(p.id, 'Saklanırken eşya bırakamazsın.', 'warn');
  const all = !!msg.all;
  const taken = p.inv.takeFromSlot(slot, all ? st.count : 1);
  if (st.type === 'flashlight' && !p.inv.has('flashlight')) p.flashlight = false;
  if (st.type === 'lighter' && !p.inv.has('lighter')) p.lighterOn = false;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  for (let n = 0; n < taken.count; n++) {
    s.spawnItem(taken.type, p.lvl, p.x + fx * 0.7 + n * 0.06, 0.03, p.z + fz * 0.7 + n * 0.04, taken.data, taken.charges);
  }
  // düşen eşyanın sesi yaratıklar tarafından duyulur
  s.noise(p.lvl, p.x + fx * 0.7, p.z + fz * 0.7, NOISE.drop * (p.crouch ? 0.5 : 1), 'drop', p.id);
  s.event({ type: GE.SOUND, sound: 'drop', lvl: p.lvl, x: p.x + fx * 0.7, z: p.z + fz * 0.7 });
  s.sendInv(p);
}

export function giveItem(s, p, slot, toId) {
  const st = p.inv.slots[slot];
  const q = s.players.get(toId);
  if (!st || !q || q === p || !q.alive || q.escaped || q.lvl !== p.lvl) return;
  if (Math.hypot(q.x - p.x, q.z - p.z) > GAME.GIVE_RANGE) return s.toast(p.id, `${q.name} çok uzakta.`, 'warn');
  const cap = q.inv.capacityFor(st.type, st.data);
  if (cap <= 0) return s.toast(p.id, `${q.name} oyuncusunun envanteri dolu.`, 'warn');
  const taken = p.inv.takeFromSlot(slot, Math.min(cap, st.count));
  const data = taken.data || (taken.charges != null ? { charges: taken.charges } : null);
  q.inv.add(taken.type, data, taken.count);
  if (taken.type === 'flashlight' && !p.inv.has('flashlight')) p.flashlight = false;
  s.sendInv(p);
  s.sendInv(q);
  s.toast(p.id, `${ITEMS[taken.type].name} → ${q.name}`, 'success');
  s.toast(q.id, `${p.name} sana ${ITEMS[taken.type].name} verdi.`, 'success');
}
