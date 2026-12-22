// H tuşu ipucu sistemi: oyuncunun konumuna, envanterine, takımına ve görev ilerlemesine göre ipucu üretir.
// Tamamlanmış görevler için ipucu vermez, aynı ipucunu tekrar tekrar göstermez. Zor modda sınırlıdır.
import { ITEMS, ZONE_NAME, AREA_NAME, ROOM_NAME } from '@grim/shared';

const DIRS = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
function direction(dx, dz) {
  // -z = kuzey
  const a = Math.atan2(dx, -dz);
  const i = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return DIRS[i];
}

function zoneOf(s, lvl, x, z) {
  const L = s.W.levels[lvl];
  return L.zone[L.i(Math.floor(x), Math.floor(z))];
}

function holderOf(s, type) {
  for (const q of s.players.values()) if (q.alive && q.inv.has(type)) return q;
  return null;
}

function worldItems(s, type) {
  return [...s.items.values()].filter((it) => it.type === type);
}

function itemLocationHint(s, p, type, vague) {
  const name = ITEMS[type].name;
  const holder = holderOf(s, type);
  if (holder === p) return null;
  if (holder) return { key: 'holder:' + type, text: `${name} ${holder.name} adlı oyuncuda. Onunla buluşun.` };
  const its = worldItems(s, type);
  if (!its.length) return null;
  // en yakın olanı seç
  its.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  const it = its[0];
  const zone = ZONE_NAME[zoneOf(s, it.lvl, it.x, it.z)];
  const sameLvl = it.lvl === p.lvl;
  const d = Math.hypot(it.x - p.x, it.z - p.z);
  const room = it.room >= 0 ? ROOM_NAME[s.W.rooms[it.room].type] : null;
  if (vague) {
    if (sameLvl && d < 20) return { key: 'loc:' + type + ':near', text: `${name} çok uzakta olmayabilir. Etrafı iyice ara.` };
    return { key: 'loc:' + type, text: `${name} için ${zone} bölgesine bakmak isteyebilirsin.` };
  }
  if (sameLvl && d < 25 && room) return { key: 'loc:' + type + ':room', text: `${name} yakınlarda, bir ${room} içinde olabilir.` };
  if (!sameLvl) return { key: 'loc:' + type + ':lvl', text: `${name} ${it.lvl === 1 ? 'yerin altında' : 'yüzeyde'}, ${zone} bölgesinde olabilir.` };
  return { key: 'loc:' + type, text: `${name} ${zone} bölgesinde, ${direction(it.x - p.x, it.z - p.z)} tarafında olabilir.` };
}

function candidates(s, p) {
  const out = [];
  const D = s.D;
  const hard = D.id === 'hard';
  const L = s.W.levels[p.lvl];

  // 1) tehlike
  for (const c of s.creatures) {
    if (c.banished || c.lvl !== p.lvl) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d > 20) continue;
    if (c.type === 'hollow' && (p.flashlight || p.lighterOn)) out.push({ key: 'danger:hollow', prio: 100, text: 'Ormanda ışığa çekilen bir şey var. Feneri kapatmayı dene.' });
    else if (c.type === 'crawler') out.push({ key: 'danger:crawler', prio: 100, text: 'Yakında bir şey sürünüyor. Koşma; eğil ve sessiz kal.' });
    else if (c.type === 'mannequin') out.push({ key: 'danger:mannequin', prio: 100, text: 'Hemşireden gözünü ayırma. Işığını onun üzerinde tut.' });
    else if (c.type === 'warden' && c.state === 'stalk') out.push({ key: 'danger:stalk', prio: 95, text: 'Biri seni izliyor olabilir. Arkana bak.' });
    else if (c.type === 'warden') out.push({ key: 'danger:warden', prio: 100, text: 'Yaratık yakınlarda olabilir. Sessiz ol.' });
  }

  // 2) pil / sağlık
  if (p.battery < 25 && !p.inv.has('battery')) {
    const its = worldItems(s, 'battery').filter((it) => it.lvl === p.lvl).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    if (its.length && Math.hypot(its[0].x - p.x, its[0].z - p.z) < 35) out.push({ key: 'battery:near', prio: 80, text: `Yakınlarda bir pil olabilir. ${direction(its[0].x - p.x, its[0].z - p.z)} tarafına bak.` });
    else out.push({ key: 'battery:far', prio: 70, text: 'Pilin azalıyor. Masaların ve rafların üzerine bak; şarj cihazı da işe yarar.' });
  }
  if (p.health < 40) {
    if (p.inv.has('bandage') || p.inv.has('medkit')) out.push({ key: 'heal:have', prio: 85, text: 'Yaralısın. Envanterindeki tıbbi malzemeyi kullan (I).' });
    else out.push({ key: 'heal:find', prio: 60, text: 'Yaralısın. Hastane ve banyolarda tıbbi malzeme bulunabilir.' });
  }

  // 3) yakındaki kilitli kapı
  for (const d of s.W.doors) {
    if (d.lvl !== p.lvl) continue;
    const ds = s.doors[d.id];
    if (!ds.lock || Math.hypot(d.x + 0.5 - p.x, d.z + 0.5 - p.z) > 4) continue;
    const l = ds.lock;
    let text = null;
    if (l.type === 'power') text = s.power ? 'Elektrik geldi; bu kapı artık açılabilir.' : 'Bu kapının açılması için elektrik gerekiyor.';
    else if (l.type === 'card') text = p.inv.has('lab_card') && !s.power ? 'Kartın var ama okuyucu elektriksiz çalışmıyor.' : 'Laboratuvara ulaşmak için bir erişim kartı gerekiyor.';
    else if (l.type === 'key') text = p.inv.has(l.item) ? `${ITEMS[l.item].name} sende. Kapıyı aç (E).` : `Bu kapı için ${ITEMS[l.item].name.toLowerCase()} gerekiyor.`;
    else if (l.type === 'tool') text = l.look === 'boards' ? 'Tahtaları kırmak için bir çekiç işe yarar.' : l.look === 'chain' ? 'Zinciri kesmek için bir pense gerekiyor.' : null;
    else if (l.type === 'code') text = hard ? 'Şifrenin parçaları notlarda. Semboller bir taş tablette çözülebilir.' : 'Şifre bir notta yazıyor olabilir.';
    else if (l.type === 'escape') text = 'Kaçış kapısı mekanizmayla açılır: parçaları tak, iki kolu çek.';
    if (text) out.push({ key: 'door:' + d.id + ':' + l.type + ':' + (s.power ? 1 : 0), prio: 75, text });
  }

  // 4) takım dağılımı
  const mates = [...s.players.values()].filter((q) => q !== p && q.alive && !q.escaped && q.connected);
  if (mates.length) {
    const far = mates.filter((q) => q.lvl !== p.lvl || Math.hypot(q.x - p.x, q.z - p.z) > 55);
    if (far.length && s.time - p.farHintAt > 90) out.push({ key: 'team:far:' + Math.floor(s.time / 90), prio: 40, text: far.length === mates.length ? 'Arkadaşlarından oldukça uzaktasın. Birlikte hareket etmek daha güvenli.' : `${far[0].name} senden oldukça uzakta.`, far: true });
  }

  // 5) sıradaki görev
  const next = s.objectives.find((o) => !o.done && o.required) || s.objectives.find((o) => !o.done);
  if (next) {
    const vague = hard;
    if (next.kind === 'edge') {
      const e = s.W.edges[next.edge];
      for (const t of e.req) {
        if (t.item) {
          if (p.inv.has(t.item)) {
            const ref = e.kind === 'door' ? s.W.doors[e.refs[0]] : s.W.portals[e.refs[0]].a;
            const zone = ZONE_NAME[zoneOf(s, ref.lvl, ref.x, ref.z)];
            out.push({ key: 'obj:' + next.id + ':have', prio: 50, text: `${ITEMS[t.item].name} sende. ${AREA_NAME[e.b] ? AREA_NAME[e.b][0].toUpperCase() + AREA_NAME[e.b].slice(1) : 'Hedef'} girişi ${zone} bölgesinde.` });
          } else {
            const h = itemLocationHint(s, p, t.item, vague);
            if (h) out.push({ ...h, key: 'obj:' + next.id + ':' + h.key, prio: 50 });
          }
        } else if (t.power && !s.power) out.push(...powerHints(s, p, vague));
      }
    } else if (next.kind === 'power') out.push(...powerHints(s, p, vague));
    else if (next.kind === 'gate_parts') {
      const mech = s.machines.find((m) => m.type === 'gate_mech');
      if (p.inv.has('gate_part')) out.push({ key: 'gate:have', prio: 50, text: `Mekanizma parçası sende. Mekanizma ${ZONE_NAME[zoneOf(s, mech.lvl, mech.x, mech.z)]} bölgesinde.` });
      else {
        const h = itemLocationHint(s, p, 'gate_part', vague);
        if (h) out.push({ ...h, key: 'gate:' + h.key, prio: 50 });
      }
    } else if (next.kind === 'levers') out.push({ key: 'levers', prio: 50, text: 'İki kolu aynı anda çekmelisiniz. Yalnızsan kollardan birini çekiç ya da halatla sabitle (R).' });
    else if (next.kind === 'escape') out.push({ key: 'escape', prio: 90, text: 'Kaçış yolu açık! Bütün oyuncular kaçış noktasında toplanmalı.' });
  }
  void L;
  return out;
}

function powerHints(s, p, vague) {
  const fb = s.machines.find((m) => m.type === 'fusebox');
  const out = [];
  if (!fb) return out;
  const zone = ZONE_NAME[zoneOf(s, fb.lvl, fb.x, fb.z)];
  if (p.inv.has('fuse')) out.push({ key: 'power:box', prio: 52, text: `Sigorta kutusu ${zone} bölgesinde. Elindeki sigortaları tak (${fb.progress}/${fb.count}).` });
  const h = itemLocationHint(s, p, 'fuse', vague);
  if (h) out.push({ ...h, key: 'power:' + h.key + ':' + fb.progress, prio: 50 });
  return out;
}

export function computeHint(s, p) {
  const D = s.D;
  const remaining = D.hintLimit === Infinity ? null : Math.max(0, D.hintLimit - p.hintsUsed);
  if (s.time - p.hintAt < D.hintCooldown) {
    return { text: `İpucu için biraz bekle (${Math.ceil(D.hintCooldown - (s.time - p.hintAt))} sn).`, cooldown: true, remaining };
  }
  if (remaining === 0) return { text: 'Bu zorlukta ipucu hakkın bitti.', exhausted: true, remaining: 0 };
  const cands = candidates(s, p);
  // tamamlanmış görevlere ait ya da çok gösterilmiş ipuçlarını ele
  const fresh = cands.filter((c) => (p.shownHints.get(c.key) || 0) < (c.key.startsWith('danger') ? 3 : 1));
  const pool = fresh.length ? fresh : [];
  if (!pool.length) {
    return { text: 'Şu an söyleyebileceğim yeni bir şey yok. Keşfetmeye devam et… ve arkana bakmayı unutma.', remaining };
  }
  pool.sort((a, b) => b.prio - a.prio);
  const h = pool[0];
  p.shownHints.set(h.key, (p.shownHints.get(h.key) || 0) + 1);
  if (h.far) p.farHintAt = s.time;
  p.hintAt = s.time;
  p.hintsUsed++;
  return { text: h.text, remaining: remaining === null ? null : remaining - 1 };
}
