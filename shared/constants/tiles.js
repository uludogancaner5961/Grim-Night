// Döşeme (tile) türleri. 1 tile = 1 metre.
export const T = {
  ROCK: 0,
  GRASS: 1,
  PATH: 2,
  WOOD: 3,
  TILE: 4,
  CONCRETE: 5,
  WALL: 6,
  TREE: 7,
  FENCE: 8,
  METAL: 9,
  CARPET: 10,
  DIRT: 11,
};

export const SOLID_TILES = new Uint8Array(16);
SOLID_TILES[T.ROCK] = 1;
SOLID_TILES[T.WALL] = 1;
SOLID_TILES[T.TREE] = 1;
SOLID_TILES[T.FENCE] = 1;

// Ayak sesi yüzey türü
export const SURFACE_OF = {
  [T.GRASS]: 'grass',
  [T.PATH]: 'dirt',
  [T.WOOD]: 'wood',
  [T.TILE]: 'tile',
  [T.CONCRETE]: 'concrete',
  [T.METAL]: 'metal',
  [T.CARPET]: 'carpet',
  [T.DIRT]: 'dirt',
};

export const ZONE = {
  NONE: 0,
  FOREST: 1,
  VILLAGE: 2,
  MANSION: 3,
  HOSPITAL: 4,
  WAREHOUSE: 5,
  BASEMENT: 6,
  TUNNELS: 7,
  LAB: 8,
  SECRET: 9,
  ESCAPE: 10,
};

export const ZONE_NAME = {
  0: 'Bilinmeyen',
  1: 'Karanlık Orman',
  2: 'Terk Edilmiş Köy',
  3: 'Eski Malikâne',
  4: 'Terk Edilmiş Hastane',
  5: 'Depolar',
  6: 'Bodrum Katları',
  7: 'Gizli Tüneller',
  8: 'Yeraltı Laboratuvarı',
  9: 'Gizli Oda',
  10: 'Kaçış Noktası',
};

// İlerleme alanları (kilit/anahtar grafiği düğümleri)
export const AREA = {
  NONE: 0,
  OUTDOOR: 1,
  MANSION: 2,
  MANSION_SECRET: 3,
  BASEMENT: 4,
  WAREHOUSE_A: 5,
  WAREHOUSE_B: 6,
  HOSPITAL: 7,
  HOSPITAL_LOWER: 8,
  TUNNELS: 9,
  LAB: 10,
  LAB_CORE: 11,
  SECRET: 12,
  ESCAPE: 13,
  VILLAGE_LOCKED: 14,
};

export const AREA_NAME = {
  1: 'orman ve köy',
  2: 'malikâne',
  3: 'malikânenin gizli odası',
  4: 'malikâne bodrumu',
  5: 'büyük depo',
  6: 'zincirli depo',
  7: 'hastane',
  8: 'hastane alt katı',
  9: 'tüneller',
  10: 'laboratuvar',
  11: 'laboratuvar çekirdeği',
  12: 'gizli oda',
  13: 'kaçış noktası',
  14: 'kilitli köy evi',
};

export const LEVEL_NAME = ['Yüzey', 'Yeraltı'];
