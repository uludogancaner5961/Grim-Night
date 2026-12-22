// Bütün eşyaların tanımı. Her eşyanın gerçek bir işlevi vardır (sunucu: server/src/inventory/itemEffects.js).
// use: kullanım türü. channel: kullanırken hareketsiz kalma süresi (sn).
export const ITEM_CATEGORY = {
  survival: 'Hayatta Kalma',
  quest: 'Anahtar ve Görev',
  tool: 'Yardımcı Ekipman',
  rare: 'Nadir',
};

export const ITEMS = {
  // ---------------- Hayatta kalma ----------------
  flashlight: {
    name: 'El Feneri', category: 'survival', stack: 1, use: 'toggle_flashlight',
    desc: 'Pille çalışan güçlü bir el feneri. F tuşuyla açılır/kapanır.',
    purpose: 'Karanlıkta görmeni sağlar; ama ışığı yaratıkların dikkatini çekebilir.',
    sound: 'pickup_metal', accent: '#d8c27a',
  },
  battery: {
    name: 'Pil', category: 'survival', stack: 4, use: 'battery', channel: 2.6,
    desc: 'El feneri için yedek pil. Değiştirirken savunmasız kalırsın.',
    purpose: 'El fenerinin şarjını %100\'e çıkarır.',
    sound: 'pickup_small', accent: '#7ad87f',
  },
  energy_drink: {
    name: 'Enerji İçeceği', category: 'survival', stack: 3, use: 'drink', channel: 1.2,
    desc: 'Ezik bir teneke kutu. Bol kafein ve şeker.',
    purpose: 'Dayanıklılığını doldurur; 30 saniye boyunca koşarken çok daha az yorulursun.',
    sound: 'pickup_small', accent: '#4fc3f7',
  },
  medkit: {
    name: 'İlk Yardım Çantası', category: 'survival', stack: 1, use: 'heal', heal: 65, channel: 3.5,
    desc: 'Eski ama dolu bir ilk yardım çantası.',
    purpose: '65 sağlık yeniler ve kanamayı durdurur.',
    sound: 'pickup_bag', accent: '#e05555',
  },
  bandage: {
    name: 'Bandaj', category: 'survival', stack: 3, use: 'heal', heal: 20, channel: 1.8,
    desc: 'Sarılmış temiz bez.',
    purpose: '20 sağlık yeniler ve kanamayı durdurur.',
    sound: 'pickup_cloth', accent: '#e8e0cc',
  },
  glowstick: {
    name: 'Işık Çubuğu', category: 'survival', stack: 3, use: 'throw_light',
    desc: 'Kırınca 90 saniye yeşil ışık saçan kimyasal çubuk.',
    purpose: 'Fırlatılır; herkesin görebileceği geçici bir ışık kaynağı bırakır.',
    sound: 'pickup_small', accent: '#5dff8a',
  },
  lighter: {
    name: 'Çakmak', category: 'survival', stack: 1, use: 'toggle_lighter',
    desc: 'Benzinli metal çakmak. Yakıtı sınırlı.',
    purpose: 'Küçük bir ışık verir, mum ve lanetli bebeği yakmak için gerekir.',
    sound: 'pickup_metal', accent: '#ffb347',
  },
  candle: {
    name: 'Mum', category: 'survival', stack: 3, use: 'place_candle',
    desc: 'Kalın, eriyik izli bir mum.',
    purpose: 'Çakmağın varsa yere yanık mum koyar (3 dk ışık).',
    sound: 'pickup_small', accent: '#f4e3b5',
  },
  radio: {
    name: 'El Telsizi', category: 'survival', stack: 1, use: 'radio',
    desc: 'Cızırtılı bir el telsizi. T tuşuna basılı tutarak konuşulur.',
    purpose: 'Telsizi olan herkesle mesafeden bağımsız konuşursun; yaratık yaklaşınca parazit yapar.',
    sound: 'pickup_metal', accent: '#8fb3ff',
  },

  // ---------------- Anahtar ve görev ----------------
  mansion_key: {
    name: 'Malikâne Anahtarı', category: 'quest', stack: 1, use: 'key',
    desc: 'Ağır, işlemeli pirinç bir anahtar.',
    purpose: 'Malikânenin ön kapısını açar.',
    sound: 'pickup_key', accent: '#e0b040',
  },
  basement_key: {
    name: 'Bodrum Anahtarı', category: 'quest', stack: 1, use: 'key',
    desc: 'Paslı demir bir anahtar. Üzerinde "B" kazınmış.',
    purpose: 'Malikânenin bodrum merdiveni kapısını açar.',
    sound: 'pickup_key', accent: '#a07850',
  },
  storage_key: {
    name: 'Depo Anahtarı', category: 'quest', stack: 1, use: 'key',
    desc: 'Plastik etiketli bir anahtar: "DEPO-1".',
    purpose: 'Büyük deponun kapısını açar.',
    sound: 'pickup_key', accent: '#c0c0c0',
  },
  lab_card: {
    name: 'Laboratuvar Kartı', category: 'quest', stack: 1, use: 'card',
    desc: 'Manyetik şeritli bir erişim kartı. Fotoğraf kısmı kazınmış.',
    purpose: 'Elektrik varken laboratuvar kapısını açar.',
    sound: 'pickup_card', accent: '#4fc3f7',
  },
  code_note: {
    name: 'Şifre Notu', category: 'quest', stack: 1, use: 'read',
    desc: 'Aceleyle karalanmış bir not.',
    purpose: 'Laboratuvar çekirdeğinin tuş takımı şifresinin bir kısmını içerir.',
    sound: 'pickup_paper', accent: '#f0e6c8',
  },
  old_map: {
    name: 'Eski Harita', category: 'quest', stack: 1, use: 'map',
    desc: 'Bölgenin elle çizilmiş eski bir haritası.',
    purpose: 'Kullanınca bölgenin haritasını ve konumunu gösterir.',
    sound: 'pickup_paper', accent: '#c9a66b',
  },
  map_piece: {
    name: 'Harita Parçası', category: 'quest', stack: 1, use: 'map_piece',
    desc: 'Büyük bir haritadan yırtılmış, kenarları yanık bir parça.',
    purpose: 'Okununca haritanın bir bölgesi açılır. Açılan bölgeleri M tuşuyla görürsün.',
    sound: 'pickup_paper', accent: '#c9a66b',
  },
  photo: {
    name: 'Eski Fotoğraf', category: 'quest', stack: 1, use: 'photo',
    desc: 'Solmuş, kenarları kıvrılmış bir fotoğraf. Arkasına bir not düşülmüş.',
    purpose: 'Fotoğraftaki yer, henüz bulunmamış önemli bir eşyanın bulunduğu bölgeyi gösterir.',
    sound: 'pickup_paper', accent: '#bcaaa4',
  },
  diary: {
    name: 'Kayıp Günlük', category: 'quest', stack: 1, use: 'diary',
    desc: 'Nemden kabarmış sayfaları olan bir günlük.',
    purpose: 'Okununca henüz bulunmamış önemli bir eşyanın bulunduğu bölgeyi açığa çıkarır.',
    sound: 'pickup_paper', accent: '#8d6e63',
  },
  fuse: {
    name: 'Sigorta Parçası', category: 'quest', stack: 4, use: 'install',
    desc: 'Seramik gövdeli eski tip sigorta.',
    purpose: 'Sigorta kutusuna takılır. Hepsi takılınca elektrik geri gelir.',
    sound: 'pickup_small', accent: '#ffd54f',
  },
  cable: {
    name: 'Elektrik Kablosu', category: 'quest', stack: 1, use: 'install',
    desc: 'Kalın, bakır uçlu bir kablo makarası.',
    purpose: 'Jeneratörü binanın tesisatına bağlar (jeneratör için gereken üç parçadan biri).',
    sound: 'pickup_heavy', accent: '#ff8a65',
  },
  fuel_can: {
    name: 'Yakıt Bidonu', category: 'quest', stack: 1, use: 'fuel',
    desc: 'Yarısı dolu, paslı bir benzin bidonu.',
    purpose: 'Jeneratörün deposunu doldurur. Jeneratör yoksa çakmağının yakıtını tamamlar.',
    sound: 'pickup_heavy', accent: '#e53935',
  },
  valve_handle: {
    name: 'Vana Kolu', category: 'quest', stack: 1, use: 'install',
    desc: 'Dökme demir, tekerlek biçimli bir vana kolu.',
    purpose: 'Jeneratörün yakıt vanasına takılır (jeneratör için gereken üç parçadan biri).',
    sound: 'pickup_heavy', accent: '#78909c',
  },
  gate_part: {
    name: 'Kapı Mekanizması Parçası', category: 'quest', stack: 2, use: 'install',
    desc: 'Ağır bir dişli ve krank düzeneği.',
    purpose: 'Kaçış kapısının mekanizmasına takılır.',
    sound: 'pickup_heavy', accent: '#b0bec5',
  },

  // ---------------- Yardımcı ekipman ----------------
  screwdriver: {
    name: 'Tornavida', category: 'tool', stack: 1, use: 'tool',
    desc: 'Yıpranmış saplı yıldız tornavida.',
    purpose: 'Havalandırma kapaklarını söker; gizli geçitleri açar.',
    sound: 'pickup_metal', accent: '#ffca28',
  },
  pliers: {
    name: 'Pense', category: 'tool', stack: 1, use: 'tool',
    desc: 'Ağır hizmet tipi kesici pense.',
    purpose: 'Zincirleri ve kilitli kapaklardaki telleri keser.',
    sound: 'pickup_metal', accent: '#ef5350',
  },
  hammer: {
    name: 'Çekiç', category: 'tool', stack: 1, use: 'tool',
    desc: 'Pençeli marangoz çekici.',
    purpose: 'Tahtayla kapatılmış kapıları kırar. Kolu kilitlemek için de kullanılabilir.',
    sound: 'pickup_heavy', accent: '#8d6e63',
  },
  rope: {
    name: 'Halat', category: 'tool', stack: 1, use: 'tool',
    desc: 'Sağlam, uzun bir tırmanma halatı.',
    purpose: 'Ormandaki kuyudan tünellere inmeni sağlar; kaçış kolunu bağlamak için kullanılabilir.',
    sound: 'pickup_cloth', accent: '#bcaaa4',
  },
  lockpick: {
    name: 'Maymuncuk Seti', category: 'tool', stack: 1, use: 'lockpick', charges: 3,
    desc: 'Bir gerdirme anahtarı ve iki ince kanca.',
    purpose: 'Anahtarla açılan sıradan kilitleri açar (kartlı, şifreli, zincirli ve tahtalı kapılarda işe yaramaz). Ses çıkarır; kanca kırılabilir (3 deneme).',
    sound: 'pickup_metal', accent: '#90a4ae',
  },
  charger: {
    name: 'Pil Şarj Cihazı', category: 'tool', stack: 1, use: 'charge', channel: 5, charges: 3,
    desc: 'El tipi dinamo şarj cihazı. Çevirirken ses çıkarır.',
    purpose: 'El fenerine %45 şarj ekler (3 kullanım).',
    sound: 'pickup_metal', accent: '#9ccc65',
  },
  noise_toy: {
    name: 'Gürültü Çıkaran Oyuncak', category: 'tool', stack: 1, use: 'throw_noise',
    desc: 'Kurmalı, çalan bir müzik kutusu oyuncak.',
    purpose: 'Fırlatıldığı yerde 8 saniye çalar; yaratıkları oraya çeker. Tekrar toplanabilir.',
    sound: 'pickup_toy', accent: '#f48fb1',
  },
  sensor: {
    name: 'Hareket Sensörü', category: 'tool', stack: 2, use: 'place_sensor',
    desc: 'Pille çalışan küçük bir hareket sensörü.',
    purpose: 'Yere konur; yaratık yaklaşırsa bütün takıma uyarı verir.',
    sound: 'pickup_small', accent: '#ff7043',
  },
  camera: {
    name: 'Kamera', category: 'tool', stack: 1, use: 'flash', charges: 3,
    desc: 'Flaşlı eski bir fotoğraf makinesi. 3 film kaldı.',
    purpose: 'Flaş, önündeki yaratıkları birkaç saniye sersemletir.',
    sound: 'pickup_metal', accent: '#eeeeee',
  },
  recorder: {
    name: 'Ses Kayıt Cihazı', category: 'tool', stack: 1, use: 'place_recorder',
    desc: 'Kasetli bir ses kayıt cihazı.',
    purpose: 'Yere konur; 5 sn sonra kaydedilmiş ayak seslerini çalarak yaratıkları yanıltır.',
    sound: 'pickup_metal', accent: '#90a4ae',
  },

  // ---------------- Nadir ----------------
  secret_key: {
    name: 'Gizli Oda Anahtarı', category: 'rare', stack: 1, use: 'key',
    desc: 'Kafatası işlemeli, simsiyah bir anahtar.',
    purpose: 'Malikânedeki gizli odayı açar.',
    sound: 'pickup_key', accent: '#b388ff',
  },
  medallion: {
    name: 'Eski Madalyon', category: 'rare', stack: 1, use: 'shrine',
    desc: 'İçinde solmuş bir fotoğraf olan gümüş madalyon.',
    purpose: 'Ormandaki sunağa konunca Oyuk adlı yaratığı sonsuza dek kovar.',
    sound: 'pickup_key', accent: '#cfd8dc',
  },
  special_card: {
    name: 'Özel Erişim Kartı', category: 'rare', stack: 1, use: 'card',
    desc: 'Kırmızı şeritli yönetici kartı.',
    purpose: 'Laboratuvar kapısını elektrik olmasa bile açar.',
    sound: 'pickup_card', accent: '#ff5252',
  },
  mystic_symbol: {
    name: 'Gizemli Sembol', category: 'rare', stack: 1, use: 'decode',
    desc: 'Taşa oyulmuş, anlamı çözülmemiş bir sembol tableti.',
    purpose: 'Şifre notlarındaki sembolleri rakamlara çevirir.',
    sound: 'pickup_heavy', accent: '#7e57c2',
  },
  ritual_doll: {
    name: 'Lanetli Bebek', category: 'rare', stack: 1, use: 'burn',
    desc: 'Saç ve kumaştan yapılmış, ürkütücü bir bebek.',
    purpose: 'Çakmakla yakılınca bütün yaratıklar 25 saniye sersemler.',
    sound: 'pickup_cloth', accent: '#a1887f',
  },
};

export const ITEM_IDS = Object.keys(ITEMS);

export function itemDef(id) {
  return ITEMS[id];
}

// Anahtar benzeri eşyaların hangi kilit türünü açtığı
export const KEY_ITEMS = new Set(['mansion_key', 'basement_key', 'storage_key', 'secret_key']);
export const TOOL_ITEMS = new Set(['screwdriver', 'pliers', 'hammer', 'rope']);
export const CARD_ITEMS = new Set(['lab_card', 'special_card']);
