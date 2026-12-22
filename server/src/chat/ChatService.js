// Yazılı sohbet: yalnızca aynı odadaki oyuncular arasında mesajlaşma, hızlı mesajlar, susturma ve oda geçmişi.
//
// Kurallar
// - Mesaj yalnızca gönderenin odasındaki bağlı oyunculara gider (başka odalara asla).
// - Bir oyuncu birini susturduysa o kişinin mesajları ona hiç gönderilmez (susturma sunucuda uygulanır).
// - Oyun sürerken ölen oyuncuların mesajları yalnızca diğer ölü oyunculara gider (sesli sohbetle aynı kural).
// - Hızlı mesajlar oyunda gönderenin konumunu taşır; ölüler hızlı mesaj gönderemez.
// - Mesaj metni temizlenir ve uzunluğu sınırlanır; istemciler metni her zaman textContent ile gösterir.
import { EV, CHAT, QUICK_MESSAGES, cleanChatText } from '@grim/shared';

let seq = 0;

export class ChatService {
  constructor(io) {
    this.io = io;
  }

  history(room) {
    if (!room.chat) room.chat = [];
    return room.chat;
  }

  // gönderenin oyundaki durumu: { alive, lvl, x, z } ya da null (lobi)
  gameState(room, id) {
    if (room.state !== 'playing' || !room.session) return null;
    return room.session.players.get(id) || null;
  }

  // alıcı bu mesajı görebilir mi?
  canSee(room, msg, member, identityOf) {
    if (msg.kind !== 'system') {
      const who = identityOf(member.id);
      if (who?.muted?.has(msg.from)) return false;
    }
    if (msg.scope === 'ghost') {
      const st = this.gameState(room, member.id);
      if (st && st.alive) return false;
    }
    return true;
  }

  deliver(room, msg, identityOf) {
    const hist = this.history(room);
    hist.push(msg);
    if (hist.length > CHAT.HISTORY) hist.splice(0, hist.length - CHAT.HISTORY);
    let n = 0;
    for (const m of room.players.values()) {
      if (!m.connected || !m.socketId) continue;
      if (!this.canSee(room, msg, m, identityOf)) continue;
      this.io.to(m.socketId).emit(EV.CHAT_MSG, msg);
      n++;
    }
    return n;
  }

  // Oyuncu mesajı. Dönüş: { ok, error?, msg? }
  send(room, identity, raw, identityOf) {
    if (!room) return { ok: false, error: 'Mesaj göndermek için bir odada olmalısın.' };
    const member = room.players.get(identity.id);
    if (!member) return { ok: false, error: 'Bu odada değilsin.' };
    const st = this.gameState(room, identity.id);
    const quickId = typeof raw.quick === 'string' ? raw.quick : null;
    const msg = {
      id: ++seq,
      t: Date.now(),
      from: identity.id,
      name: member.name,
      scope: room.state === 'playing' ? 'game' : 'lobby',
      kind: 'chat',
    };
    if (quickId) {
      const q = QUICK_MESSAGES[quickId];
      if (!q) return { ok: false, error: 'Bilinmeyen hızlı mesaj.' };
      if (st && !st.alive) return { ok: false, error: 'Ölüyken hızlı mesaj gönderemezsin.' };
      msg.kind = 'quick';
      msg.quick = quickId;
      msg.text = q.text;
      if (st) msg.pos = { lvl: st.lvl, x: Math.round(st.x * 10) / 10, z: Math.round(st.z * 10) / 10 };
    } else {
      const text = cleanChatText(raw.text);
      if (!text) return { ok: false, error: 'Boş mesaj gönderilemez.' };
      msg.text = text;
    }
    if (st && !st.alive) msg.scope = 'ghost';
    this.deliver(room, msg, identityOf);
    return { ok: true, msg };
  }

  // Sistem satırı (katıldı, ayrıldı, bağlantı koptu…)
  system(room, text, identityOf) {
    return this.deliver(room, { id: ++seq, t: Date.now(), kind: 'system', scope: room.state === 'playing' ? 'game' : 'lobby', text }, identityOf);
  }

  // Yeni katılan ya da geri bağlanan oyuncuya oda geçmişi
  sendHistory(room, member, identityOf) {
    if (!member?.socketId) return;
    const list = this.history(room).filter((m) => this.canSee(room, m, member, identityOf)).slice(-CHAT.HISTORY_SEND);
    this.io.to(member.socketId).emit(EV.CHAT_HISTORY, { messages: list });
  }
}
