// Yazılı sohbet: sınırlar ve hızlı mesajlar (sunucu ve istemci aynı tanımları kullanır)
export const CHAT = {
  MAX_LEN: 200,
  HISTORY: 60, // oda başına saklanan son mesaj sayısı
  HISTORY_SEND: 40, // yeni katılana gönderilen mesaj sayısı
};

// Hızlı mesajlar. Oyun içinde gönderenin konumu da eklenir; alıcılar dünyada bir işaret görür.
export const QUICK_MESSAGES = {
  help: { text: 'Yardım et!', tone: 'danger', key: '1' },
  run: { text: 'Kaç!', tone: 'danger', key: '2' },
  come: { text: 'Buraya gel!', tone: 'info', key: '3' },
  monster: { text: 'Canavar burada!', tone: 'danger', key: '4' },
};
export const QUICK_IDS = Object.keys(QUICK_MESSAGES);

// Mesaj metnini temizler: kontrol karakterleri atılır, boşluklar sadeleşir, uzunluk sınırlanır.
// Boş metin için null döner.
export function cleanChatText(v) {
  const s = String(v ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT.MAX_LEN);
  return s.length ? s : null;
}
