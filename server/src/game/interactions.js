// Etkileşimler: eşya toplama, kapılar, geçitler, makineler, saklanma, tuş takımı ve kollar.
// Hepsi sunucuda mesafe, envanter ve durum kontrolüyle doğrulanır.
import { GAME, NOISE, GE, ITEMS } from '@grim/shared';

const near = (p, x, z, r) => Math.hypot(p.x - x, p.z - z) <= r;

export function handleInteract(s, p, msg) {
  const id = msg.id | 0;
  switch (msg.kind) {
    case 'item':
      return pickup(s, p, id);
    case 'door':
      return door(s, p, id);
    case 'portal':
      return portal(s, p, id);
    case 'machine':
      return machine(s, p, id, !!msg.alt);
    case 'hide':
      return hide(s, p, id);
    case 'unhide':
      return unhide(s, p);
    default:
      return null;
  }
}

function busy(s, p) {
  if (p.channel) {
    s.toast(p.id, 'Şu an başka bir şey yapıyorsun.', 'warn');
    return true;
  }
  if (p.hidden >= 0) {
    s.toast(p.id, 'Saklanırken bunu yapamazsın.', 'warn');
    return true;
  }
  return false;
}

// ---------------- eşya toplama ----------------
function pickup(s, p, id) {
  const it = s.items.get(id);
  if (!it || it.lvl !== p.lvl || p.hidden >= 0) return;
  if (!near(p, it.x, it.z, GAME.PICKUP_RANGE + 0.25)) return s.toast(p.id, 'Çok uzak.', 'warn');
  const data = it.data || (it.charges != null ? { charges: it.charges } : null);
  if (!p.inv.hasSpaceFor(it.type, data)) return s.toast(p.id, 'Envanterin dolu! (G ile bir şey bırak)', 'warn');
  const res = p.inv.add(it.type, data);
  if (res < 0) return s.toast(p.id, 'Envanterin dolu!', 'warn');
  // aktif yayıcıyı (çalan oyuncak, kayıt cihazı) durdur
  s.emitters = s.emitters.filter((e) => e.itemId !== it.id);
  s.removeItem(id, p.id);
  p.stats.items++;
  s.sendInv(p);
  s.eventTo(p.id, { type: GE.SOUND, sound: ITEMS[it.type].sound, self: true });
  if (it.type === 'code_note' || it.type === 'diary') s.eventTo(p.id, { type: GE.TOAST, text: `${ITEMS[it.type].name} alındı. Envanterden okuyabilirsin.`, tone: 'info' });
}

// ---------------- kapılar ----------------
function door(s, p, id) {
  const d = s.W.doors[id];
  if (!d || d.lvl !== p.lvl) return;
  const ds = s.doors[id];
  if (!near(p, d.x + 0.5, d.z + 0.5, GAME.INTERACT_RANGE + 0.3)) return;
  if (busy(s, p)) return;
  if (ds.hidden) {
    if (p.inv.has('screwdriver')) {
      s.startChannel(p, 'unscrew', 2.4, 'Havalandırma kapağı sökülüyor…', () => {
        ds.hidden = false;
        ds.lock = null;
        s.setDoor(id, true, p.id, { revealed: true });
        s.noise(p.lvl, p.x, p.z, 7, 'metal', p.id);
        s.event({ type: GE.SOUND, sound: 'vent_off', lvl: d.lvl, x: d.x + 0.5, z: d.z + 0.5 });
        s.onDoorUnlocked(id);
        s.toast(p.id, 'Gizli bir geçit buldun!', 'success');
      }, { noise: { r: 4, type: 'metal', every: 0.8 } });
    } else s.toast(p.id, 'Vidalı bir havalandırma kapağı. Arkasından soğuk hava geliyor…', 'info');
    return;
  }
  if (ds.lock) return tryUnlock(s, p, id, d, ds);
  // aç / kapat
  const opening = !ds.open;
  if (!opening && occupied(s, d)) return s.toast(p.id, 'Kapı aralığında biri var.', 'warn');
  if (!s.setDoor(id, opening, p.id)) return s.toast(p.id, 'Kapı kapanmıyor: eşikte duruyorsun.', 'warn');
  s.noise(p.lvl, d.x + 0.5, d.z + 0.5, d.kind === 'gate' ? NOISE.door * 1.6 : NOISE.door * (p.crouch ? 0.6 : 1), 'door', p.id);
}

function occupied(s, d) {
  for (const q of s.players.values()) if (q.alive && q.lvl === d.lvl && Math.floor(q.x) === d.x && Math.floor(q.z) === d.z) return true;
  for (const c of s.creatures) if (c.lvl === d.lvl && Math.floor(c.x) === d.x && Math.floor(c.z) === d.z) return true;
  return false;
}

export function unlockDoor(s, p, id, label, sound = 'unlock') {
  const d = s.W.doors[id];
  const ids = d.group >= 0 ? s.W.doors.filter((o) => o.group === d.group).map((o) => o.id) : [id];
  for (const did of ids) s.doors[did].lock = null;
  s.event({ type: GE.SOUND, sound, lvl: d.lvl, x: d.x + 0.5, z: d.z + 0.5 });
  s.setDoor(id, true, p.id, { unlocked: true });
  s.onDoorUnlocked(id);
  if (label) s.toast(p.id, label, 'success');
}

function tryUnlock(s, p, id, d, ds) {
  const L = ds.lock;
  switch (L.type) {
    case 'key': {
      if (p.inv.has(L.item)) return unlockDoor(s, p, id, `${ITEMS[L.item].name} ile kilit açıldı.`);
      return s.toast(p.id, `Kilitli. ${ITEMS[L.item].name} gerekiyor.`, 'warn');
    }
    case 'tool': {
      if (!p.inv.has(L.item)) {
        if (L.look === 'boards') return s.toast(p.id, 'Kapı kalın tahtalarla çakılmış. Kırmak için bir alet lazım.', 'warn');
        if (L.look === 'chain') return s.toast(p.id, 'Kapı ağır bir zincirle bağlanmış. Kesmek için bir alet lazım.', 'warn');
        return s.toast(p.id, `${ITEMS[L.item].name} gerekiyor.`, 'warn');
      }
      if (L.item === 'hammer') {
        return s.startChannel(p, 'hammer', 3.4, 'Tahtalar kırılıyor…', () => unlockDoor(s, p, id, 'Tahtaları kırdın!', 'boards_break'), { noise: { r: NOISE.hammer, type: 'hammer', every: 0.85, sound: 'hammer_hit' } });
      }
      if (L.item === 'pliers') {
        return s.startChannel(p, 'pliers', 1.8, 'Zincir kesiliyor…', () => unlockDoor(s, p, id, 'Zinciri kestin!', 'chain_cut'), { noise: { r: NOISE.pliers, type: 'metal', every: 0.9, sound: 'pliers_cut' } });
      }
      return unlockDoor(s, p, id, null);
    }
    case 'power': {
      if (s.power) return unlockDoor(s, p, id, 'Elektronik kilit açıldı.', 'beep_ok');
      s.event({ type: GE.SOUND, sound: 'beep_no', lvl: d.lvl, x: d.x + 0.5, z: d.z + 0.5 });
      return s.toast(p.id, 'Bu kapının açılması için elektrik gerekiyor.', 'warn');
    }
    case 'card': {
      if (p.inv.has('special_card')) return unlockDoor(s, p, id, 'Özel erişim kartı kabul edildi.', 'beep_ok');
      if (p.inv.has('lab_card')) {
        if (s.power) return unlockDoor(s, p, id, 'Erişim kartı kabul edildi.', 'beep_ok');
        return s.toast(p.id, 'Kart okuyucu çalışmıyor. Önce elektriği getirmelisin.', 'warn');
      }
      s.event({ type: GE.SOUND, sound: 'beep_no', lvl: d.lvl, x: d.x + 0.5, z: d.z + 0.5 });
      return s.toast(p.id, 'Kart okuyucu. Bir erişim kartı gerekiyor.', 'warn');
    }
    case 'code': {
      const kp = s.machines.find((m) => m.type === 'keypad' && m.doorId === id);
      if (kp) s.eventTo(p.id, { type: 'keypad', machine: kp.id, length: s.W.code.length });
      return;
    }
    case 'escape':
      return s.toast(p.id, 'Kapı kilitli. Mekanizma parçaları takılıp iki kol çekilince açılır.', 'warn');
    default:
      return null;
  }
}

// ---------------- geçitler (merdiven/kapak/kuyu) ----------------
function portal(s, p, id) {
  const P = s.W.portals[id];
  if (!P) return;
  const ps = s.portals[id];
  let from = null;
  let to = null;
  for (const [a, b] of [[P.a, P.b], [P.b, P.a]]) {
    if (a.lvl === p.lvl && near(p, a.x + 0.5, a.z + 0.5, GAME.INTERACT_RANGE + 0.4)) {
      from = a;
      to = b;
    }
  }
  if (!from) return;
  if (busy(s, p)) return;
  if (ps.lock) {
    const L = ps.lock;
    if (from === P.b) return s.toast(p.id, L.item === 'rope' ? 'Kuyunun duvarları kaygan. Yukarıdan bir halat sarkıtılmamış.' : 'Kapak üstten zincirlenmiş.', 'warn');
    if (!p.inv.has(L.item)) return s.toast(p.id, L.item === 'rope' ? 'Kuyu çok derin. İnmek için bir halat lazım.' : 'Kapak zincirle kilitlenmiş. Bir pense lazım.', 'warn');
    const label = L.item === 'rope' ? 'Halat bağlanıyor…' : 'Zincir kesiliyor…';
    return s.startChannel(p, L.item === 'rope' ? 'rope' : 'pliers', L.item === 'rope' ? 2.2 : 1.8, label, () => {
      if (L.item === 'rope') p.inv.consume('rope', 1);
      ps.lock = null;
      s.event({ type: GE.PORTAL, id, lock: false });
      s.event({ type: GE.SOUND, sound: L.item === 'rope' ? 'rope_tie' : 'chain_cut', lvl: from.lvl, x: from.x + 0.5, z: from.z + 0.5 });
      s.onPortalUnlocked(id);
      s.sendInv(p);
      s.toast(p.id, L.item === 'rope' ? 'Halatı bağladın. Artık aşağı inebilirsin.' : 'Kapağın zincirini kestin.', 'success');
    }, { noise: { r: 6, type: 'metal', every: 1 } });
  }
  const spot = s.freeNear(to.lvl, to.x, to.z);
  if (!spot) return s.toast(p.id, 'Geçidin diğer tarafı tıkalı.', 'warn');
  s.lastPortalUse.set(p.id, { t: s.time, from: { ...from }, to: { ...to } });
  s.noise(from.lvl, from.x + 0.5, from.z + 0.5, 7, 'stairs', p.id);
  p.lvl = to.lvl;
  p.x = spot.x;
  p.z = spot.z;
  p.moveBudget = 0;
  p.stepAcc = 0;
  s.noise(to.lvl, spot.x, spot.z, 7, 'stairs', p.id);
  s.releaseLevers(p);
  s.eventTo(p.id, { type: GE.TELEPORT, lvl: p.lvl, x: p.x, z: p.z, kind: P.kind });
  s.event({ type: GE.SOUND, sound: P.kind === 'well' ? 'rope_climb' : P.kind === 'hatch' ? 'hatch' : 'stairs', lvl: from.lvl, x: from.x + 0.5, z: from.z + 0.5, except: p.id });
}

// ---------------- makineler ----------------
function machine(s, p, id, alt) {
  const m = s.machines[id];
  if (!m || m.lvl !== p.lvl) return;
  if (!near(p, m.x + 0.5, m.z + 0.5, GAME.INTERACT_RANGE + 0.5)) return;
  if (busy(s, p)) return;
  switch (m.type) {
    case 'fusebox':
    case 'gate_mech':
      return install(s, p, m);
    case 'keypad':
      return s.eventTo(p.id, { type: 'keypad', machine: m.id, length: s.W.code.length });
    case 'lever':
      return alt ? jamLever(s, p, m) : s.toast(p.id, 'Kolu çekmek için E tuşunu basılı tut.', 'info');
    case 'shrine':
      return shrine(s, p, m);
    case 'generator':
      return generator(s, p, m);
    default:
      return null;
  }
}

// ---------------- jeneratör (isteğe bağlı) ----------------
// Çalışması için üç parça gerekir: elektrik kablosu, yakıt bidonu ve vana kolu. Çalışınca bulunduğu binanın
// lambaları yanar ve jeneratör el feneri pilleri için şarj noktası olur. Çalıştırmak çok gürültülüdür.
export const GENERATOR_PARTS = ['cable', 'fuel_can', 'valve_handle'];
const PART_VERB = { cable: 'Kablo bağlanıyor…', fuel_can: 'Depo dolduruluyor…', valve_handle: 'Vana kolu takılıyor…' };

function generator(s, p, m) {
  m.have ||= {};
  if (m.done) {
    if (!p.inv.has('flashlight')) return s.toast(p.id, 'Jeneratör çalışıyor. Şarj edecek bir el fenerin yok.', 'info');
    if (p.battery >= 98) return s.toast(p.id, 'El fenerinin pili zaten dolu.', 'info');
    p.flashlight = false;
    return s.startChannel(p, 'charge', 4, 'Pil jeneratörden şarj ediliyor…', () => {
      p.battery = 100;
      s.eventTo(p.id, { type: GE.SOUND, sound: 'battery_in', self: true });
    }, { noise: { r: 7, type: 'generator', every: 1.5 } });
  }
  const missing = GENERATOR_PARTS.filter((t) => !m.have[t]);
  const part = missing.find((t) => p.inv.has(t));
  if (!part) {
    const list = GENERATOR_PARTS.map((t) => `${ITEMS[t].name} ${m.have[t] ? '✓' : '✗'}`).join(', ');
    return s.toast(p.id, `Jeneratör çalışmıyor: ${list}.`, 'warn');
  }
  return s.startChannel(p, 'install', 1.8, PART_VERB[part], () => {
    if (!p.inv.has(part) || m.have[part]) return;
    p.inv.consume(part, 1);
    m.have[part] = true;
    m.progress = GENERATOR_PARTS.filter((t) => m.have[t]).length;
    s.sendInv(p);
    s.event({ type: GE.MACHINE, id: m.id, progress: m.progress, done: false });
    s.event({ type: GE.SOUND, sound: part === 'fuel_can' ? 'drip' : 'gear_in', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
    s.noise(m.lvl, m.x + 0.5, m.z + 0.5, 6, 'metal', p.id);
    if (m.progress < GENERATOR_PARTS.length) return s.toast(p.id, `Jeneratör: ${m.progress}/${GENERATOR_PARTS.length} parça hazır.`, 'info');
    // bütün parçalar tamam: marş (gürültülü)
    s.startChannel(p, 'install', 3.2, 'Jeneratörün ipi çekiliyor…', () => {
      m.done = true;
      s.event({ type: GE.MACHINE, id: m.id, progress: m.progress, done: true, building: m.building });
      s.event({ type: GE.SOUND, sound: 'power_on', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
      s.noise(m.lvl, m.x + 0.5, m.z + 0.5, NOISE.generator * 1.6, 'generator', p.id);
      s.toastAll('Bir jeneratör çalıştı: binanın ışıkları yandı. Jeneratörden fener şarj edilebilir.', 'success');
    }, { noise: { r: NOISE.generator, type: 'generator', every: 1.1, sound: 'lever_crank' } });
  });
}

function install(s, p, m) {
  const label = m.type === 'fusebox' ? 'Sigorta kutusu' : 'Mekanizma';
  if (m.done) return s.toast(p.id, m.type === 'fusebox' ? 'Elektrik zaten çalışıyor.' : 'Mekanizma hazır. Kolları çekin.', 'info');
  if (!p.inv.has(m.need)) return s.toast(p.id, `${label}: ${m.progress}/${m.count} ${ITEMS[m.need].name.toLowerCase()} takılı.`, 'warn');
  s.startChannel(p, 'install', 1.3, `${ITEMS[m.need].name} takılıyor…`, () => {
    if (!p.inv.has(m.need) || m.done) return;
    p.inv.consume(m.need, 1);
    m.progress++;
    s.sendInv(p);
    s.event({ type: GE.MACHINE, id: m.id, progress: m.progress, done: false });
    s.event({ type: GE.SOUND, sound: m.type === 'fusebox' ? 'fuse_in' : 'gear_in', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
    s.noise(m.lvl, m.x + 0.5, m.z + 0.5, 6, 'metal', p.id);
    if (m.type === 'fusebox') s.progressObjective('power', m.progress);
    else s.progressObjective('gate_parts', m.progress);
    if (m.progress >= m.count) {
      m.done = true;
      s.event({ type: GE.MACHINE, id: m.id, progress: m.progress, done: true });
      if (m.type === 'fusebox') {
        s.power = true;
        s.event({ type: GE.POWER, on: true, x: m.x, z: m.z, lvl: m.lvl });
        s.noise(m.lvl, m.x + 0.5, m.z + 0.5, NOISE.generator * 2, 'generator', p.id);
        s.toastAll('Elektrik geri geldi! Işıklar ve elektronik kilitler çalışıyor.', 'success');
        s.completeObjective('power');
      } else {
        s.completeObjective('gate_parts');
        s.toastAll(s.power ? 'Mekanizma hazır! İki kolu aynı anda çekin.' : 'Mekanizma hazır ama elektrik yok.', 'success');
      }
    } else s.toast(p.id, `${label}: ${m.progress}/${m.count}`, 'info');
  });
}

function shrine(s, p, m) {
  if (p.inv.has('medallion')) {
    return s.startChannel(p, 'shrine', 2.2, 'Madalyon sunağa yerleştiriliyor…', () => {
      p.inv.consume('medallion', 1);
      s.sendInv(p);
      for (const c of s.creatures) if (c.type === 'hollow') c.banished = true;
      s.threat?.banish('hollow');
      s.event({ type: GE.BANISH, creature: 'hollow', x: m.x, z: m.z });
      s.toastAll('Ormandaki gölge bir çığlıkla dağıldı. Oyuk kovuldu!', 'success');
    });
  }
  if (p.inv.has('ritual_doll')) {
    if (!p.inv.has('lighter')) return s.toast(p.id, 'Bebeği sunakta yakmak için bir çakmak gerekiyor.', 'warn');
    return s.startChannel(p, 'burn', 2.6, 'Lanetli bebek yakılıyor…', () => {
      p.inv.consume('ritual_doll', 1);
      s.sendInv(p);
      for (const c of s.creatures) c.stun(25);
      s.event({ type: GE.STUN, all: true, dur: 25, x: m.x, z: m.z, lvl: m.lvl });
      s.toastAll('Uzaklardan acı dolu çığlıklar yükseliyor… Yaratıklar sersemledi (25 sn).', 'success');
    });
  }
  s.toast(p.id, 'Eski bir taş sunak. Üzerinde madalyon biçiminde bir oyuk ve yanık izleri var.', 'info');
}

function jamLever(s, p, m) {
  if (m.jammed) return s.toast(p.id, 'Bu kol zaten sabitlenmiş.', 'info');
  const tool = p.inv.has('hammer') ? 'hammer' : p.inv.has('rope') ? 'rope' : null;
  if (!tool) return s.toast(p.id, 'Kolu sabitlemek için çekiç ya da halat gerekiyor.', 'warn');
  s.startChannel(p, 'jam', 6, tool === 'hammer' ? 'Kol çekiçle sıkıştırılıyor… (çok gürültülü!)' : 'Kol halatla bağlanıyor… (gürültülü!)', () => {
    m.jammed = true;
    if (tool === 'rope') p.inv.consume('rope', 1);
    s.sendInv(p);
    s.event({ type: GE.LEVER, id: m.id, held: true, jammed: true });
    s.toast(p.id, 'Kol sabitlendi. Şimdi diğer kolu çek!', 'success');
  }, { noise: { r: NOISE.jam, type: 'jam', every: 1, sound: 'hammer_hit' } });
}

// ---------------- saklanma ----------------
function hide(s, p, id) {
  const h = s.hides[id];
  if (!h || h.lvl !== p.lvl) return;
  if (p.hidden >= 0) return unhide(s, p);
  if (p.channel) return;
  if (!near(p, h.entry.x, h.entry.z, 1.9) && !near(p, h.x, h.z, 1.9)) return s.toast(p.id, 'Saklanmak için daha yakına gel.', 'warn');
  const st = s.hideState[id];
  if (st.occupant) return s.toast(p.id, 'Burada zaten biri saklanıyor.', 'warn');
  st.occupant = p.id;
  p.hidden = id;
  p.running = false;
  s.releaseLevers(p);
  // bir yaratık onu görüyorsa saklandığı yeri bilir
  for (const c of s.creatures) {
    if (c.banished || c.lvl !== p.lvl) continue;
    const saw = (c.state === 'chase' && c.target === p && c.dist(p) < 14) || (c.dist(p) < 10 && c.los(p.x, p.z) && c.type === 'warden' && c.state !== 'patrol');
    if (saw) {
      st.seenEnterBy = c.id;
      st.seenAt = s.time;
      st.knownBy = c.id;
    }
  }
  s.noise(p.lvl, h.x, h.z, h.type === 'wardrobe' || h.type === 'locker' ? 4 : 2, 'hide', p.id);
  s.event({ type: GE.HIDE, pid: p.id, hide: id });
}

function unhide(s, p) {
  if (p.hidden < 0) return;
  const h = s.hides[p.hidden];
  s.hideState[p.hidden].occupant = null;
  s.hideState[p.hidden].knownBy = null;
  p.hidden = -1;
  p.x = h.entry.x;
  p.z = h.entry.z;
  p.moveBudget = 0;
  s.correct(p);
  s.noise(p.lvl, h.x, h.z, 3, 'hide', p.id);
  s.event({ type: GE.HIDE, pid: p.id, hide: -1 });
}

// ---------------- kol tutma ----------------
export function handleHold(s, p, msg) {
  const m = s.machines[msg.id | 0];
  if (!m || m.type !== 'lever') return;
  if (msg.on) {
    if (m.lvl !== p.lvl || !near(p, m.x + 0.5, m.z + 0.5, GAME.INTERACT_RANGE + 0.4) || p.hidden >= 0 || p.channel) return;
    const mech = s.machines.find((q) => q.type === 'gate_mech');
    if (!s.power) return s.toast(p.id, 'Kol kımıldamıyor. Elektrik yok.', 'warn');
    if (!mech || !mech.done) return s.toast(p.id, `Kol boşta dönüyor. Mekanizmaya parçalar takılmalı (${mech ? mech.progress : 0}/2).`, 'warn');
    m.holders.set(p.id, s.time);
    s.event({ type: GE.LEVER, id: m.id, held: true, by: p.id });
    const other = s.machines.find((q) => q.id === m.pair);
    if (other && !other.jammed && other.holders.size === 0) s.toast(p.id, 'Diğer kol da aynı anda çekilmeli!', 'info');
  } else if (m.holders.has(p.id)) {
    m.holders.delete(p.id);
    m.lastHeld = s.time;
    s.event({ type: GE.LEVER, id: m.id, held: m.holders.size > 0 || m.jammed });
  }
}

// ---------------- tuş takımı ----------------
export function handleKeypad(s, p, msg) {
  const m = s.machines[msg.machine | 0];
  if (!m || m.type !== 'keypad' || m.lvl !== p.lvl) return;
  if (!near(p, m.x + 0.5, m.z + 0.5, GAME.INTERACT_RANGE + 1)) return;
  const code = String(msg.code || '').replace(/\D/g, '').slice(0, 8);
  const ds = s.doors[m.doorId];
  if (!ds.lock) return;
  if (code === s.W.code) {
    s.event({ type: GE.SOUND, sound: 'beep_ok', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
    s.eventTo(p.id, { type: 'keypad_result', ok: true });
    const d = s.W.doors[m.doorId];
    s.doors[m.doorId].lock = null;
    s.setDoor(m.doorId, true, p.id, { unlocked: true });
    s.onDoorUnlocked(d.id);
    s.toast(p.id, 'Şifre doğru! Çekirdek kapısı açıldı.', 'success');
  } else {
    s.keypadFails++;
    s.event({ type: GE.SOUND, sound: 'beep_no', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
    s.eventTo(p.id, { type: 'keypad_result', ok: false });
    s.noise(m.lvl, m.x + 0.5, m.z + 0.5, 8, 'beep', p.id);
    if (s.D.id === 'hard' && s.keypadFails % 3 === 0) {
      s.noise(m.lvl, m.x + 0.5, m.z + 0.5, 40, 'alarm', p.id);
      s.event({ type: GE.SOUND, sound: 'alarm', lvl: m.lvl, x: m.x + 0.5, z: m.z + 0.5 });
      s.toast(p.id, 'Yanlış şifre! Alarm çaldı!', 'danger');
    }
  }
}
