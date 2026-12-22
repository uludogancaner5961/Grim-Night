// Rastgele korku olayları. Ölçülü kullanılır: kovalanırken tetiklenmez, her oyuncu için zamanlayıcıyla seyrek gelir.
import { GE, isBlocked, lineOfSight } from '@grim/shared';

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pointAhead(s, p, minD, maxD) {
  const L = s.W.levels[p.lvl];
  for (let t = 0; t < 20; t++) {
    const d = minD + Math.random() * (maxD - minD);
    const a = p.yaw + (Math.random() - 0.5) * 0.7;
    const x = p.x - Math.sin(a) * d;
    const z = p.z - Math.cos(a) * d;
    if (!L.inb(Math.floor(x), Math.floor(z))) continue;
    if (isBlocked(L, s.doors, Math.floor(x), Math.floor(z))) continue;
    if (!lineOfSight(L, s.doors, p.x, p.z, x, z)) continue;
    return { x, z };
  }
  return null;
}

export function runScare(s, p) {
  if (!p.alive || p.escaped || p.hidden >= 0 || !p.connected) return;
  // kovalanırken ek korku olayı yok
  for (const c of s.creatures) {
    if (c.lvl === p.lvl && !c.banished && Math.hypot(c.x - p.x, c.z - p.z) < 16 && (c.state === 'chase' || c.state === 'attack' || c.state === 'lunge')) return;
  }
  const kinds = [
    ['flicker', 3],
    ['footsteps', 3],
    ['whisper', 2],
    ['door_slam', 2],
    ['silhouette', 1.5],
    ['shift', 1.5],
    ['knock', 2],
  ];
  if (p.inv.has('radio')) kinds.push(['radio', 2.5]);
  if (s.players.size > 1) kinds.push(['mimic', 1.2]);
  const total = kinds.reduce((a, k) => a + k[1], 0);
  let r = Math.random() * total;
  let kind = kinds[0][0];
  for (const [k, w] of kinds) {
    r -= w;
    if (r <= 0) {
      kind = k;
      break;
    }
  }
  const L = s.W.levels[p.lvl];
  switch (kind) {
    case 'flicker': {
      const lamps = s.W.lamps.filter((l) => l.lvl === p.lvl && Math.hypot(l.x - p.x, l.z - p.z) < 16).map((l) => l.id);
      // lambalar herkes için titrer/söner (ortak korku)
      s.event({ type: GE.SCARE, kind: 'flicker', lamps, dur: 3 + Math.random() * 3, lvl: p.lvl, x: p.x, z: p.z });
      return;
    }
    case 'footsteps': {
      const bx = p.x + Math.sin(p.yaw) * 6;
      const bz = p.z + Math.cos(p.yaw) * 6;
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'footsteps', x: bx, z: bz, lvl: p.lvl });
    }
    case 'whisper': {
      const bx = p.x + Math.sin(p.yaw) * 1.5;
      const bz = p.z + Math.cos(p.yaw) * 1.5;
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'whisper', x: bx, z: bz, lvl: p.lvl });
    }
    case 'knock': {
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'knock', x: p.x + (Math.random() - 0.5) * 6, z: p.z + (Math.random() - 0.5) * 6, lvl: p.lvl });
    }
    case 'door_slam': {
      const ds = s.W.doors.filter((d) => d.lvl === p.lvl && s.doors[d.id].open && !s.doors[d.id].lock && d.group < 0 && Math.hypot(d.x - p.x, d.z - p.z) < 14 && Math.hypot(d.x - p.x, d.z - p.z) > 2);
      const d = ds.length ? pick(ds) : null;
      if (d) {
        const occ = [...s.players.values()].some((q) => q.lvl === d.lvl && Math.floor(q.x) === d.x && Math.floor(q.z) === d.z);
        if (!occ) {
          s.setDoor(d.id, false, 'scare', { slam: true });
          s.noise(d.lvl, d.x + 0.5, d.z + 0.5, 12, 'door', null);
          return;
        }
      }
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'knock', x: p.x + 3, z: p.z, lvl: p.lvl });
    }
    case 'silhouette': {
      const pt = pointAhead(s, p, 16, 28);
      if (!pt) return;
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'silhouette', x: pt.x, z: pt.z, lvl: p.lvl });
    }
    case 'mimic': {
      const others = [...s.players.values()].filter((q) => q !== p);
      const q = pick(others);
      const pt = pointAhead(s, p, 14, 24);
      if (!pt || !q) return;
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'mimic', skin: q.skin, name: q.name, x: pt.x, z: pt.z, lvl: p.lvl });
    }
    case 'radio':
      return s.eventTo(p.id, { type: GE.SCARE, kind: 'radio' });
    case 'shift': {
      // oyuncunun bulunmadığı yakın bir odadaki küçük bir eşyanın yeri değişir
      const curRoom = L.room[L.i(Math.floor(p.x), Math.floor(p.z))];
      const its = [...s.items.values()].filter((it) => it.lvl === p.lvl && !it.progression && it.room >= 0 && it.room !== curRoom && Math.hypot(it.x - p.x, it.z - p.z) < 25);
      if (!its.length) return;
      const it = pick(its);
      const room = s.W.rooms[it.room];
      for (let t = 0; t < 10; t++) {
        const x = room.x0 + 0.5 + Math.random() * (room.x1 - room.x0);
        const z = room.z0 + 0.5 + Math.random() * (room.z1 - room.z0);
        if (isBlocked(L, s.doors, Math.floor(x), Math.floor(z))) continue;
        it.x = x;
        it.z = z;
        it.y = 0.03;
        s.event({ type: GE.ITEM_MOVE, id: it.id, x, y: it.y, z });
        return;
      }
      return;
    }
    default:
      return null;
  }
}
