// Genel oyun sabitleri (sunucu + istemci ortak)
export const GAME = {
  MAX_PLAYERS: 8,
  TICK_RATE: 15,               // sunucu simülasyon/snapshot hızı (Hz)
  INPUT_RATE: 15,              // istemcinin konum gönderme hızı (Hz)
  INTERP_DELAY: 0.12,          // uzak oyuncular için enterpolasyon gecikmesi (sn)
  RECONNECT_GRACE: 90,         // oyun sırasında bağlantı kopunca yuva tutma süresi (sn)
  LOBBY_RECONNECT_GRACE: 30,

  PLAYER_RADIUS: 0.32,
  PLAYER_HEIGHT: 1.7,
  CROUCH_HEIGHT: 1.05,
  WALK_SPEED: 2.6,
  RUN_SPEED: 5.2,
  CROUCH_SPEED: 1.3,
  SPEED_TOLERANCE: 1.35,       // sunucu hız doğrulamasında tolerans çarpanı

  INTERACT_RANGE: 2.4,
  GIVE_RANGE: 3.5,
  PICKUP_RANGE: 2.6,

  INVENTORY_QUICK: 5,
  INVENTORY_BAG: 10,

  BATTERY_SWAP_TIME: 2.6,
  VOICE_RANGE: 22,
  LEVEL_Y: [0, -40],
  WALL_H: 3.2,
};

// Gürültü seviyeleri (metre cinsinden duyulma yarıçapı, zorlukla çarpılır)
export const NOISE = {
  walk: 4,
  run: 13,
  crouch: 1.2,
  door: 10,
  drop: 9,
  throw: 7,
  toy: 26,
  recorder: 20,
  speak: 7,
  jam: 22,
  batterySwap: 3,
  hammer: 18,
  pliers: 8,
  generator: 16,
};
