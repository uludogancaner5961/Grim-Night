// Zorluk ayarları. Sunucu bu değerleri otoriter olarak kullanır, istemci yalnızca görselleştirir.
export const DIFFICULTY = {
  normal: {
    id: 'normal',
    label: 'NORMAL',
    // Yaratık
    creatureSpeedWalk: 1.7,
    creatureSpeedRun: 4.6,
    hearingMult: 1.0,
    visionRange: 16,
    visionRangeLit: 26,
    chaseMemory: 6,          // görüş kaybolduktan sonra takip süresi (sn)
    searchTime: 14,          // arama durumunun süresi
    hideCheckChance: 0.25,   // saklanma noktasını kontrol etme olasılığı
    attackDamage: 45,
    stalkChance: 0.12,
    // Loot
    batteries: 11,
    medkits: 3,
    bandages: 6,
    glowsticks: 6,
    candles: 4,
    // Bulmaca
    fuseCount: 3,
    codeLength: 4,
    codeNotes: 1,
    needsSymbol: false,
    coopWindow: 1.5,         // bırakılan kolun "tutuluyor" sayılmaya devam ettiği süre (sn)
    // Pil
    batteryDrain: 0.28,      // %/sn
    // İpucu
    hintCooldown: 8,
    hintLimit: Infinity,
    // Korku olayları
    scareMin: 70,
    scareMax: 150,
    // Oyuncu
    maxHealth: 100,
    staminaDrain: 16,
    staminaRegen: 12,
    bleedChance: 0.2,
  },
  hard: {
    id: 'hard',
    label: 'ZOR',
    creatureSpeedWalk: 2.0,
    creatureSpeedRun: 5.3,
    hearingMult: 1.45,
    visionRange: 20,
    visionRangeLit: 32,
    chaseMemory: 11,
    searchTime: 28,
    hideCheckChance: 0.5,
    attackDamage: 65,
    stalkChance: 0.22,
    batteries: 5,
    medkits: 1,
    bandages: 3,
    glowsticks: 3,
    candles: 2,
    fuseCount: 4,
    codeLength: 5,
    codeNotes: 2,
    needsSymbol: true,
    coopWindow: 0.6,
    batteryDrain: 0.42,
    hintCooldown: 45,
    hintLimit: 6,
    scareMin: 35,
    scareMax: 90,
    maxHealth: 100,
    staminaDrain: 22,
    staminaRegen: 9,
    bleedChance: 0.45,
  },
};

export function getDifficulty(id) {
  return DIFFICULTY[id] || DIFFICULTY.normal;
}
