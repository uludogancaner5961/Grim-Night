// Socket.io olay adları (istemci <-> sunucu)
export const EV = {
  // bağlantı / kimlik
  HELLO: 'auth:hello',
  WELCOME: 'auth:welcome',

  // oda
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_READY: 'room:ready',
  ROOM_DIFFICULTY: 'room:difficulty',
  ROOM_START: 'room:start',
  ROOM_APPEARANCE: 'room:appearance',
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  ROOM_NOTIFY: 'room:notify',
  ROOM_INVITE: 'room:invite',
  INVITE_RECEIVED: 'room:inviteReceived',

  // oyun
  GAME_START: 'game:start',
  GAME_INPUT: 'game:input',
  GAME_SNAPSHOT: 'game:snapshot',
  GAME_EVENT: 'game:event',
  GAME_CORRECT: 'game:correct',
  GAME_INTERACT: 'game:interact',
  GAME_HOLD: 'game:hold',
  GAME_KEYPAD: 'game:keypad',
  GAME_HINT: 'game:hint',
  GAME_SPECTATE: 'game:spectate',
  GAME_OVER: 'game:over',
  GAME_FULLSTATE: 'game:fullstate',
  GAME_SELF: 'game:self',

  // envanter
  INV_STATE: 'inv:state',
  INV_MOVE: 'inv:move',
  INV_USE: 'inv:use',
  INV_DROP: 'inv:drop',
  INV_GIVE: 'inv:give',
  INV_SELECT: 'inv:select',
  INV_CANCEL: 'inv:cancel',

  // ses
  VOICE_SIGNAL: 'voice:signal',
  VOICE_STATE: 'voice:state',

  // yazılı sohbet
  CHAT_SEND: 'chat:send',
  CHAT_MSG: 'chat:msg',
  CHAT_HISTORY: 'chat:history',
  CHAT_MUTE: 'chat:mute',

  // presence
  PRESENCE: 'presence:online',
};

// GAME_EVENT alt türleri
export const GE = {
  ITEM_SPAWN: 'item_spawn',
  ITEM_REMOVE: 'item_remove',
  ITEM_MOVE: 'item_move',
  DOOR: 'door',
  PORTAL: 'portal',
  MACHINE: 'machine',
  POWER: 'power',
  NOISE: 'noise',
  SOUND: 'sound',
  OBJECTIVE: 'objective',
  PLAYER_HURT: 'player_hurt',
  PLAYER_DEAD: 'player_dead',
  PLAYER_ESCAPED: 'player_escaped',
  SCARE: 'scare',
  LIGHT_SPAWN: 'light_spawn',
  LIGHT_REMOVE: 'light_remove',
  SENSOR: 'sensor',
  SENSOR_ALERT: 'sensor_alert',
  FLASH: 'flash',
  STUN: 'stun',
  CHANNEL: 'channel',
  TOAST: 'toast',
  NOTE: 'note',
  MAP: 'map',
  TELEPORT: 'teleport',
  HIDE: 'hide',
  CREATURE_SPOT: 'creature_spot',
  LEVER: 'lever',
  BANISH: 'banish',
  JAM: 'jam',
  TEAM_LIVES: 'team_lives',
  PLAYER_RESPAWN: 'player_respawn',
  THREAT: 'threat',
  JUMPSCARE: 'jumpscare',
};
