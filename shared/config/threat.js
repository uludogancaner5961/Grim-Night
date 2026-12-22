// Tehdit aşamaları ve takım hakkı. Sunucu ve istemci aynı tanımları kullanır; süreleri sunucu yönetir.
//
// Aşamalar yalnızca bir sayaç değildir: sunucudaki ThreatDirector yaratıkların ortaya çıkışını, algı
// mesafelerini, hızlarını, şüphe eşiklerini, takip sürelerini ve binalara girip giremeyeceklerini bu tabloya göre
// ayarlar.

export const TEAM_LIVES = 5;

// Ölen oyuncunun yeniden doğmadan önce seyirci olarak beklediği süre (saniye)
export const RESPAWN_DELAY = { normal: 20, hard: 32 };
// Yeniden doğma noktası çevresinde aktif yaratık bulunmaması gereken mesafe (metre)
export const RESPAWN_SAFE_DIST = 22;

export const THREAT_PHASES = [
  { id: 0, key: 'explore', name: 'Keşif', at: 0 },
  { id: 1, key: 'first', name: 'İlk Tehdit', at: 180 },
  { id: 2, key: 'rising', name: 'Artan Tehlike', at: 360 },
  { id: 3, key: 'hunt', name: 'Av Başladı', at: 600 },
];

export function phaseAt(t) {
  let ph = THREAT_PHASES[0];
  for (const p of THREAT_PHASES) if (t >= p.at) ph = p;
  return ph;
}

// Aşama başına yapay zekâ çarpanları.
//  hear/vision/speed/chase/search/hide/stalk: zorluk değerlerinin çarpanları
//  chaseDist: oyuncuyu bu mesafeden yakın görürse doğrudan kovalar; uzaktaysa önce şüphelenir ve araştırır
//  chaseSusp: kovalamaya geçmek için gereken şüphe birikimi
//  noiseErr: duyduğu sesin yerini tahmin ederken yaptığı hata (metre) – yaratıklar yanlış yöne gidebilir
//  huntLoud: Sürüngenin doğrudan avlanmaya geçtiği ses şiddeti
//  indoor: yüzeydeki binalara girebilir mi
export const PHASE_MODS = {
  0: { hear: 0.6, vision: 0.7, speed: 0.85, chase: 0.6, search: 0.6, hide: 0.5, stalk: 0.5, chaseDist: 4, chaseSusp: 1.2, noiseErr: 6, huntLoud: 0.8, indoor: false },
  1: { hear: 0.75, vision: 0.8, speed: 0.88, chase: 0.7, search: 0.7, hide: 0.6, stalk: 1.0, chaseDist: 5, chaseSusp: 0.95, noiseErr: 4.5, huntLoud: 0.65, indoor: false },
  2: { hear: 0.92, vision: 0.95, speed: 0.95, chase: 0.9, search: 0.9, hide: 0.85, stalk: 1.0, chaseDist: 8, chaseSusp: 0.8, noiseErr: 2.5, huntLoud: 0.45, indoor: true },
  3: { hear: 1.1, vision: 1.05, speed: 1.04, chase: 1.15, search: 1.2, hide: 1.0, stalk: 1.25, chaseDist: 11, chaseSusp: 0.6, noiseErr: 1.2, huntLoud: 0.35, indoor: true },
};

// Zor modda her aşama bir sonrakine doğru kayar (yoğunluk artar); süreler aynı kalır.
export const HARD_SHIFT = 0.35;

// Ortaya çıkış takvimi: [tür, aşama, aşama içindeki en erken saniye, en geç saniye]
// Ana canavar (Bekçi) 2. aşamada gelir ve 3. aşamada daha aktif olur. Takviyeler 3. aşamada katılır.
export const SPAWN_PLAN = {
  normal: [
    ['hollow', 1, 5, 40],
    ['crawler', 1, 25, 90],
    ['mannequin', 2, 0, 50],
    ['warden', 2, 20, 80],
    ['crawler+', 3, 20, 80],
  ],
  hard: [
    ['hollow', 1, 0, 25],
    ['crawler', 1, 10, 50],
    ['crawler', 1, 50, 110],
    ['mannequin', 2, 0, 30],
    ['warden', 2, 5, 45],
    ['crawler+', 3, 10, 50],
    ['hollow+', 3, 40, 100],
  ],
};
