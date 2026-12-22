# GRIM NIGHT

Tarayıcıda oynanan, 8 kişiye kadar gerçek zamanlı multiplayer, prosedürel dünyalı 3D korku oyunu.
Three.js istemci, Node.js + Socket.io otoriter sunucu, Supabase hesap/istatistik altyapısı.

---

## Hızlı başlangıç

Gereksinim: **Node.js 22.12 veya üstü** (Vite 8 ve supabase-js 2.120 bunu gerektirir). Sürümünü `node -v` ile
kontrol et; eskiyse https://nodejs.org adresinden güncel LTS sürümünü kur.

```bash
npm install
cp .env.example .env          # Windows (cmd): copy .env.example .env   | PowerShell: Copy-Item .env.example .env
npm run dev                   # sunucu :3000 + istemci :5173
```

`npm run dev` her şey hazır olduğunda şu satırı yazar ve oyunun adresini gösterir:

```
[grim-dev] GRIM NIGHT hazır. İstemci sunucuya bağlanabiliyor.
[grim-dev] Oyunu aç:   http://localhost:5173
```

`.env` olmadan da çalışır (misafir modu). Arkadaşların aynı ağdaysa üretim derlemesini kullan (aşağıda) ve
`http://<bilgisayarın-ip>:3000` adresini paylaş.

Üretim:

```bash
npm run build                 # client/dist oluşturur
npm start                     # sunucu hem API'yi hem derlenmiş istemciyi :3000'den sunar
```

Testler ve denetimler:

```bash
npm test                      # harita, sunucu, sohbet, başlatma ve Supabase yapılandırma testleri
npm run check:supabase        # .env içindeki Supabase değerlerini ve canlı bağlantıyı denetler
```

- **Harita testi:** 120 seed'de dünyanın çözülebilir olduğunu, aynı seed'in aynı dünyayı ürettiğini, görev sıralarının değiştiğini ve zorluk farklarını doğrular.
- **Sunucu testi:** Gerçek Socket.io istemcileriyle şunları uçtan uca oynar: lobi kuralları, hareket hilesi reddi, eşya toplama, bütün kilit türleri, elektrik, şifre, geçitler, yeniden bağlanma, iki kişilik kol mekanizması, kaçış (kazanma) ve yaratık saldırısıyla ölüm (kaybetme).
- **Takım ve aşama testi:** İki oyuncudan biri ölünce takım hakkının 5'ten 4'e düşmesi, diğerinin oyuna devam etmesi, ölünün seyirci olması ve arkadaşını izlemesi (sunucu senkronu), yeniden doğma, eşzamanlı ölümlerde doğru hak hesabı, hak bitince bir kez kaybetme. Tehdit aşamalarında yaratıkların seed takvimiyle tek tek, oyunculardan uzakta ortaya çıkması ve aşamaya göre algı değişimi.
- **Eşya testi:** Enerji içeceği, maymuncuk (başarılı/başarısız deneme, kartlı kilitte işe yaramaması), harita parçası, fotoğraf, yakıt bidonu ve jeneratör (kablo + yakıt + vana kolu, şarj noktası).
- **Sohbet testi:** Yalnızca aynı odaya teslim, metin temizleme, hız sınırı, susturma, geçmiş, hızlı mesaj konumu, ölü oyuncu kanalı.
- **Başlatma testi:** Sunucunun doğrudan açılması, dolu portta anlaşılır hata, `/api/config` yanıtında gizli anahtar olmaması.

### Windows notları ve sorun giderme

`npm run dev` kabuk (cmd) kullanmadan doğrudan Node ile iki süreç başlatır, bu yüzden `C:\Program Files\nodejs`
gibi boşluk içeren yollar sorun çıkarmaz. Süreçlerden biri hata verirse diğeri de kapatılır. CTRL+C ikisini de
kapatır; Windows'ta süreç ağacı `taskkill /T` ile kapatılır.

| Mesaj | Ne yapmalı |
|---|---|
| `Node.js 22.12 veya üstü gerekli` | Node.js'i güncelle, terminali kapatıp yeniden aç. |
| `Bağımlılıklar kurulu değil` | Proje klasöründe `npm install` çalıştır. |
| `Sunucu portu 3000 kullanılamıyor (EADDRINUSE)` | Açık kalmış eski sunucuyu kapat (`netstat -ano \| findstr :3000` ile bul) ya da `.env` içinde `PORT=3001` yaz. |
| `... (EACCES)` | Windows bu portu ayırmış olabilir; `.env` içinde başka bir `PORT` seç (örneğin 3100). |
| `Port 5173 dolu; istemci 5174 portunda açılacak` | Bilgi mesajı. Yazılan adresi aç. |
| `Sunucu başlarken hata verdi` | Hemen üstündeki `[sunucu]` satırları asıl hatayı gösterir. |
| `Supabase: ...` uyarıları | Yalnızca hesap/istatistik özelliklerini etkiler; oyun misafir modunda yine başlar. `npm run check:supabase` ile ayrıntıya bak. |

CTRL+C'den sonra Windows "Toplu iş sonlandırılsın mı (E/H)?" diye sorarsa `E` yaz; bu soru npm/cmd'nin kendisinden gelir.

---

## Supabase kurulumu

1. supabase.com üzerinde bir proje oluştur.
2. SQL Editor'da `supabase/migrations/0001_grim_night_init.sql` dosyasının tamamını çalıştır.
   Ya da Supabase CLI ile `supabase db push` kullan.
3. Project Settings > API'den şunları `.env` dosyasına yaz:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (istemciye gider; RLS ile korunur)
   - `SUPABASE_SERVICE_ROLE_KEY` (yalnızca sunucuda kalır; asla istemciye koyma)
4. İstersen Authentication > Providers > Email bölümünden e-posta doğrulamasını açıp kapatabilirsin.
5. `npm run check:supabase` çalıştır. Bu komut:
   - anahtarların doğru alanlarda olup olmadığını denetler (değerleri ekrana yazmaz),
   - projeye ulaşılıp ulaşılmadığını, tabloların ve `apply_match_result` fonksiyonunun var olup olmadığını kontrol eder,
   - RLS'nin giriş yapmamış kullanıcıdan maç kayıtlarını gizleyip gizlemediğine bakar.
   Yalnızca okuma isteği yapar, veritabanına hiçbir şey yazmaz.
6. Sunucuyu yeniden başlat. Ana menüde "Giriş yap" görünecek.

Güvenlik:
- **Gizli anahtar istemciye gitmez:** `SUPABASE_SERVICE_ROLE_KEY` yalnızca sunucuda kullanılır. İstemci `/api/config` üzerinden yalnızca URL ve herkese açık anahtarı alır.
- **Yanlış alana yazılan anahtar engellenir:** Gizli bir anahtar (service_role ya da `sb_secret_`) yanlışlıkla `SUPABASE_ANON_KEY` alanına yazılırsa sunucu onu istemciye göndermez, girişi kapatır ve açık bir hata yazar.
- **Supabase sorunları oyunu durdurmaz:** Sunucu açılışta Supabase durumunu ayrı satırlarda bildirir. Bağlantı başarısız olsa bile oyun misafir modunda başlar.
- **Oyun durumu bellekte tutulur:** Odalar ve süren oyun durumu sunucu belleğindedir; bu, gerçek zamanlı oyun ve yeniden bağlanma için böyle tasarlandı. Supabase'e hesaplar, profiller, arkadaşlıklar ve oyun bittiğinde maç sonucu ile istatistikler yazılır. Süren bir oyun yarıda kaydedilip sonra devam ettirilemez.

Şema şunları içerir:
- **Tablolar:** `profiles`, `player_stats`, `matches`, `match_players`, `friendships`.
- **Tetikleyici:** Kayıt olunca otomatik profil ve istatistik satırı açılır.
- **RLS:** Herkes yalnızca kendi istatistiğini ve geçmişini görür. Arkadaşlık isteğini yalnızca alıcı kabul eder.
- **`apply_match_result` RPC:** Yalnızca `service_role` çağırabilir. Maç sonuçlarını oyun sunucusu yazar, istemciler istatistiklerini değiştiremez.

Supabase yapılandırılmamışsa oyun misafir modunda tam olarak oynanır. Profil, istatistik ve arkadaş ekranları
bunu açıkça belirten bir uyarı gösterir; sahte veri gösterilmez.

---

## Kontroller

| Tuş | İşlev |
|---|---|
| W A S D | Hareket |
| Fare | Kamera |
| Shift | Koş (gürültülü, dayanıklılık harcar) |
| Ctrl / C | Eğil (sessiz) |
| E | Topla, etkileşim, saklan/çık. Kollarda basılı tut |
| R | Kolu çekiç ya da halatla sabitle (tek kişilik çözüm, çok gürültülü) |
| F | El feneri |
| I / Tab | Envanter (açıkken hareket durur) |
| H | Bağlama göre ipucu (sağ üstteki düğmeyle de) |
| M | Harita (eski harita ya da harita parçası bulduysan) |
| Sol / sağ tık, ← → , Boşluk | Seyirciyken izlenen oyuncuyu değiştir |
| G | Seçili eşyayı bırak (düşen eşyanın sesi duyulur) |
| 1–5 / tekerlek | Hızlı yuva |
| Sol tık | Seçili eşyayı kullan |
| X | Süren eylemi iptal et |
| V | Bas-konuş (ayarlardan açılırsa) |
| T | Telsizle konuş (telsiz gerekir) |
| ESC | Menü: oyuna dön, ayarlar, ses ayarları, kontroller, oyundan ayrıl |

---

## Neler çalışıyor

### Multiplayer ve lobi
- **Odalar:** En fazla 8 kişilik odalar. Oda oluşturma, 6 haneli kodla katılma, kodu ve davet bağlantısını kopyalama, Web Share ile paylaşma.
- **Arkadaş daveti:** Supabase'de arkadaş olan ve çevrimiçi olan oyunculara gerçek zamanlı davet gider.
- **Lobi akışı:** Hazır sistemi. Oyunu yalnızca oda sahibi, herkes hazırken başlatabilir. Zorluk kartları da yalnızca oda sahibine açık.
- **Kapasite ve kopmalar:**
  - Dolu oda engellenir; ayrılan oyuncunun yeri boşalır.
  - Oda sahibi ayrılırsa sahiplik devredilir.
  - Kopan oyuncu oturum jetonuyla geri döner. Süre lobide 30 sn, oyunda 90 sn. Oyuna kaldığı yerden devam eder.
- **Bağımsız oturumlar:** Her oda kendi `GameSession`'ını çalıştırır; odalar birbirini etkilemez.
- **Otoriter sunucu:** Sunucu şunları doğrular:
  - Hareket: hız bütçesi + paylaşılan çarpışma kodu. Hile düzeltmesi testle doğrulandı.
  - Mesafe: eşya toplama ve etkileşimler.
  - Envanter: kapasite ve istifleme.
  - Oyun kuralları: kilit gereksinimleri, elektrik, şifre ve kollar.
- **Ağ optimizasyonu:**
  - 15 Hz sıkıştırılmış snapshot.
  - Uzak oyuncu ve yaratıklarda 120 ms enterpolasyon.
  - Yerel oyuncuda istemci taraflı tahmin.
  - İstek türüne göre hız sınırlama.

### Yeni eşyalar
- **Enerji içeceği:** Dayanıklılığı doldurur; 30 sn koşu yorgunluğu azalır.
- **Maymuncuk seti:** Anahtarla açılan kilitleri gürültülü bir denemeyle açar (normal modda 6,5 sn, zor modda 9 sn). Başarısız denemede kanca kırılır; 3 hakkı vardır. Kartlı, şifreli, zincirli ve tahtalı kapılarda işe yaramaz.
- **Harita parçası:** Haritanın bir ya da iki bölgesini açar. Açılan bölgeler M tuşuyla görülür.
- **Eski fotoğraf:** Henüz bulunmamış önemli bir eşyanın bölgesini gösterir.
- **Jeneratör (isteğe bağlı, garajda ya da depoda):** Elektrik kablosu, yakıt bidonu ve vana kolu takılınca çok gürültülü bir marşla çalışır. Çalışınca binasının bütün ışıklarını yakar ve fener şarj noktası olur. Yakıt bidonu çakmağı da doldurur.

### Bina çeşitliliği
Köy evlerine ek olarak iki katlı aile evleri, eski apartmanlar, garajlar, yıkık evler ve orman kulübeleri vardır. Sayıları ve yerleri seed'e göre değişir.
- **İçler:** Odalar her seferinde farklı bölünür ve eşyalandırılır.
- **Bodrumlar:** Bazı evlerde yalnızca evin içindeki merdivenle inilen gerçek bir bodrum vardır.
- **Yıkık evler:** Duvarlarının bir kısmı çökmüştür ve çatıları yoktur.
- **Boş evler:** Her evde eşya olmak zorunda değildir.
- **Erişilemeyen ganimet:** Mobilyayla kapanmış bir köşede kalan isteğe bağlı ganimet dünyadan çıkarılır. Görev eşyaları her zaman ulaşılabilirdir.

### Aydınlatma
- **Gece:** Sisli bir gece mavisidir; ay ışığı alan yerler fenersiz de seçilir, ama fener hâlâ önemlidir.
- **Lambalar:** Evlerde kendi kendine yanan masa, tavan ve koridor lambaları vardır; bir kısmı bozuk ya da titrektir. Hastane ve malikâne koridorlarında loş kırmızı acil durum ışıkları yanar.
- **Gölgeler:** Yüksek ve Ultra ayarlarda en yakın lamba gölge düşürür.
- **Parlaklık:** Ayarlar > Görüntü > Parlaklık.

### Prosedürel dünya (seed'li, deterministik)
- **Yüzey (192×192 m):**
  - Gürültü tabanlı karanlık orman, köy meydanı ve evler, malikâne (BSP odalar), hastane (koridor düzeni).
  - İki depo, mezarlık, sunak ve kuyu.
- **Yeraltı (128×128 m):**
  - Laboratuvar (şifreli çekirdek odası), iki bodrum, mahzen ve gizli oda.
  - Hepsi dolambaçlı tünellerle bağlı.
- **Her oyunda değişenler:**
  - Bina yerleşimi, oda bağlantıları, kilitli kapılar, anahtar/araç/sigorta konumları.
  - Şifre, giriş ve kaçış noktası (yüzey kapısı ya da yeraltı acil çıkışı), yaratık başlangıçları.
- **Garanti çözülebilirlik:**
  - Anahtarlar her zaman kilitten önce erişilen bölgelere yerleştirilir.
  - Ardından tile düzeyinde bir doğrulayıcı, boş envanterle oyunun sonuna kadar oynanabildiğini kanıtlar.
  - Her kilidin açılabilir, her eşyanın erişilebilir olduğunu da kontrol eder.
- **Aynı dünya, ayrı üretim:** Sunucu ve bütün istemciler aynı seed'den aynı dünyayı üretir; yalnızca dinamik durum ağdan gelir.

### Doğma ve takılma güvenliği
- **Doğma noktaları:** Harita üretiminden sonra 8 nokta seçilir. Her noktada oyuncunun bütün gövdesi (yalnızca orta karesi değil) hiçbir duvara, mobilyaya ya da modele değmez ve önünde en az 2,5 m açık yol vardır.
- **Yan yana başlangıç:** Oyuncular bakış yönüne dik bir sıra halinde dizilir, aralarında en az 1,2 m olur. Kimse bir arkadaşının sırtına bakarak başlamaz. Uygun olmayan nokta yerine kurallara uyan en yakın nokta seçilir.
- **Başlangıç arabası:** Oyuncunun önüne değil, yanına park edilir.
- **Yeniden doğma:** Arkadaşın yanındaki karo merkezlerine, gövdeye göre doğrulanarak ve görüş hattında yapılır. Kapı eşiği seçilmez.
- **Takılma bekçisi (sunucu):** Bir oyuncunun gövdesi bir engelin içinde kalırsa 0,6 sn içinde en yakın güvenli noktaya alınır ve "Takıldığın yerden güvenli bir noktaya alındın." uyarısını görür. Duvara doğru yürümek takılma sayılmaz.
- **Kapılar:** Eşiğinde oyuncu duran kapı kapanmaz (oyuncu ya da korku olayı kapatmaya çalışsa bile).
- **Birinci şahıs kamera:** Eller ve tutulan eşya ayrı bir katmanda, sabit 70° görüş açılı kendi kamerasıyla çizilir. Duvara girmez, oyunun FOV ayarı ve jumpscare yakınlaşması onları büyütemez. Kendi karakter modelin hiçbir zaman kendi kameranda çizilmez. Bozuk kayıtlı ayarlar (ör. geçersiz FOV) açılışta güvenli aralığa çekilir.

### Görev zinciri
Kilit grafiğinin açılış sırası rastgele olduğu için her oyunda farklı bir zincir oluşur. Örnekler:
- Malikâne anahtarı ya da arka kapıyı çekiçle kırmak.
- Zincirli depo, sigortalarla elektrik, hastane servis merdiveni.
- Kuyudan halatla inmek, laboratuvar kartı, şifre notları (zor modda semboller + taş tablet).
- Havalandırmanın arkasındaki gizli geçit, kaçış mekanizması parçaları.
- İki kolu aynı anda çekmek. Tek kişiyle de mümkün: bir kolu sabitlersin ama çok gürültülüdür.
- Bütün oyuncularla kaçış noktasına ulaşmak.

### Takım hakkı, ölüm ve seyirci modu
- **Ortak hak:** Her oyunun takım için toplam 5 dirilme hakkı vardır (oyuncu sayısından bağımsız). Sağ üstte değil, sol üstte `TAKIM HAKKI: 5/5` olarak görünür.
- **Ölüm:** Her ölüm 1 hak düşürür. Ölen oyuncunun eşyaları yere düşer; oyuncu oyundan atılmaz, seyirci olur.
- **Seyirci:** Kamera otomatik olarak hayatta kalan bir arkadaşa geçer. Sol tık / → / Boşluk ile sonraki, sağ tık / ← ile önceki oyuncuya geçilir. Panelde izlenen oyuncunun sağlığı, durumu ve takımın listesi görünür. Seyirci eşya alamaz, kapı açamaz, yaratıklara etki edemez. İzlenen oyuncu da "X seni izliyor" bilgisini görür.
- **Yeniden doğma:** Hak kaldıysa ölen oyuncu 20 sn (zor: 32 sn) sonra yaratık olmayan güvenli bir noktada, tercihen bir arkadaşının yanında yeniden doğar; feneriyle ve %60 sağlıkla döner.
- **Kaybetme:** Hak 0'a inince oyun kaybedilir. Aynı anda gelen ölümler sunucuda tek tek sayılır; hak asla 0'ın altına inmez.

### Tehdit aşamaları (sunucu yönetir)
| Süre | Aşama | Ne olur |
|---|---|---|
| 0–3 dk | Keşif | Hiçbir yaratık yoktur. Uzaklardan ayak sesleri, kapı gıcırtıları ve belirsiz sesler gelir. |
| 3–6 dk | İlk Tehdit | Oyuk ve Sürüngen ayrı zamanlarda ortaya çıkar. Algıları düşüktür, binalara girmezler, uzaktan gördüklerinde önce şüphelenip araştırırlar. |
| 6–10 dk | Artan Tehlike | Soluk Hemşire ve Bekçi gelir. Binalara girebilirler, algıları artar. |
| 10+ dk | Av Başladı | Bekçi daha hızlı ve dikkatlidir, takviye yaratıklar katılır, saklanma yerlerini daha sık kontrol ederler. |

- **Ortaya çıkış:** Zamanlar ve noktalar seed'e bağlıdır. Bir oyuncuya 25 m'den yakın ya da görüş alanındaki noktalar atlanır.
- **Duyma hatası:** Yaratıklar duydukları sesin yerini aşamaya göre hatalı tahmin eder; yanlış yöne gidebilirler.
- **Zor mod:** Süreler aynıdır, yoğunluk artar: algı daha yüksek ve daha fazla yaratık gelir.
- **Gösterge:** Sol üstte küçük, sakin bir tehdit göstergesi vardır.

### Jumpscare
- **Yaratığa özgü:** Saldırıda o yaratığa özgü bir yakın plan oynar: Bekçi atılır, yandan yakalar ya da aşağıdan yükselir; Sürüngen yerden sıçrar ya da zikzakla gelir; Hemşire ışık her söndüğünde biraz daha yakında belirir ya da başını yana yatırır; Oyuk karanlıktan ya da yukarıdan çıkar.
- **Çeşitlilik:** Aynı varyant art arda gelmez.
- **Efektler:** Ekran sarsıntısı, yırtılma bozulması, renk ayrışması, kısa parlama, kararma ve ani ses kullanılır. Süre 1,5 sn'nin altındadır; hareket kilitlenmez.
- **Ayar:** Ayarlar > Korku efektleri bölümünde "Korku efekti yoğunluğu" ve "Ani parlamaları azalt" seçenekleri vardır.

### Envanter ve 38 eşya
- **Yapı:** 5 hızlı yuva + 10 çanta yuvası. Sürükle-bırak, istifleme, kullanma, yere bırakma ve yakındaki oyuncuya verme.
- **Görsel:** Her eşyanın kendi 3D modeli, bu modelden render edilen ikonu, açıklaması, toplama animasyonu ve sesi var.
- **İşlev:** Her eşyanın sunucuda gerçek bir etkisi var (`server/src/inventory/itemEffects.js`). Örnekler:
  - Kamera flaşı yaratıkları sersemletir.
  - Gürültü oyuncağı ve kayıt cihazı yaratıkları yanıltır.
  - Sensör takımı uyarır.
  - Madalyon sunakta Oyuk'u kovar.
  - Lanetli bebek bütün yaratıkları sersemletir.
  - Günlükler önemli bir eşyanın yerini fısıldar.
  - Eski harita gerçek haritayı gösterir.

### El feneri ve pil
- **Işık:** Gerçek zamanlı SpotLight. Lens desenli doku, gölge ve el sallanması var.
- **Pil:** HUD'da yüzde ve hücre göstergesi var. Pil yalnızca açıkken azalır; bitince ışık söner, azalınca titrer.
- **Pil değiştirme:** Animasyonlu ve 2,6 sn sürer. Bu sırada hareket edemezsin.
- **Diğer ışık kaynakları:** Çakmak, mum, ışık çubuğu, şarj cihazı.
- **Gerçek karanlık:** Karanlık post-process ile değil, sahnede ışık olmamasından gelir. Sabit boyutlu ışık havuzu en yakın lambalara atanır; ışık sayısı değişmediği için shader'lar yeniden derlenmez.

### Yaratıklar
- **Bekçi (ana yaratık):**
  - Durumları: devriye, sinsi takip, şüphelenme, araştırma, kovalama, arama, saldırı, geri çekilme.
  - Duyduğu sesler: koşma, eşya düşürme, kapılar, konuşma (ses etkinliği).
  - Görüşü ışığa, eğilmeye ve görüş hattına bağlı.
  - Kapı durumlarını hatırlar.
  - Saklanırken gördüğü yere bakar, yakındaki saklanma yerlerini olasılıkla kontrol eder.
  - Takımdan kopan yalnız oyuncuyu hedefler ve geçitlerden takip eder.
- **Sürüngen (tüneller):** Kördür, sese aşırı duyarlıdır.
- **Soluk Hemşire (hastane):** Işığınla ona bakılırken hareket edemez.
- **Oyuk (orman):** Işığa çekilir; teması sağlığı ve pili tüketir.
- **Zorluk etkisi:** Zorluk seviyesi yaratıkların hızını, duyuşunu, hafızasını, hasarını ve saklanma yeri kontrol olasılığını değiştirir.

### Korku ve ses
- **Prosedürel sesler:** Bütün sesler Web Audio ile sentezlenir:
  - Yüzeye göre 7 tür ayak sesi, kapı gıcırtısı, rüzgâr, nefes, uzak çığlıklar.
  - Müzik kutusu, telsiz paraziti, kalp atışı.
- **3B ses:** HRTF konumsal ses, duvar arkasında boğulma, oda yankısı.
- **Korku olayları:**
  - Lamba titremesi/sönmesi (herkes görür).
  - Kapının kendiliğinden çarpması.
  - Uzaktaki siluet ve oyuncu taklidi yapan bir kopya.
  - Arkadan ayak sesi ve fısıltılar, telsizde anlaşılmaz sesler.
  - Bir odadaki eşyaların yer değiştirmesi.
- **Ölçü:** Kovalanırken korku olayı tetiklenmez; ani korku vurguları ölçülü tutulur.
- **İpucu sistemi:**
  - Tehlikeye, pile, sağlığa, yakındaki kilitlere, takımın dağılmasına ve sıradaki göreve göre ipucu verir.
  - Aynı ipucunu tekrarlamaz, tamamlanmış görevler için ipucu vermez.
  - Zor modda 6 hak ve uzun bekleme süresi vardır.

### Saklanma
- **Yerler:** Gardırop, dolap, yatak altı, masa altı, karanlık köşe ve orman çalılıkları.
- **Kamera:** Her saklanma türünün kendi bakış açısı ve sınırı var.
- **Güvenlik:** Hiçbir yer tam güvenli değil.

### Sesli sohbet
- **Bağlantı:** Gerçek WebRTC bağlantısı; sinyalleşme Socket.io üzerinden yapılır.
- **Ses kuralları:**
  - Mesafeyle azalır, duvar arkasında boğuklaşır, oda bazlıdır.
  - Telsiz kanalı mesafeden bağımsızdır.
  - Ölen oyuncular yalnızca birbirlerini duyar, canlıları izler.
- **Dürüst arayüz:** Mikrofon izni yoksa arayüz bunu açıkça gösterir.
- **TURN:** İnternet üzerinden farklı ağlardaki oyuncular için `.env` içinde bir TURN sunucusu tanımlamanı öneririm.

### Grafik ve arayüz
- **Sahneler:** Sinematik 3D ana menü (sis, malikâne silueti, ağaçlar arasında beliren yaratık, fare paralaksı). Karakter modelleriyle 3D lobi.
- **HUD:** Animasyonlu sağlık/dayanıklılık, özel pil göstergesi, ikonlu hızlı yuvalar, görev bildirimleri, ipucu paneli.
- **Post-processing:** Bloom, açılıp kapatılabilen hareket bulanıklığı, vinyet, gren, kromatik sapma, hasar ve korku efektleri. Gren çarpımsaldır; karanlık alanlarda karıncalanma yapmaz.
- **Ortam:** Sis, toz, ay gölgeleri.
- **Ayarlar:**
  - Düşük / Orta / Yüksek / Ultra ön ayarları.
  - Çözünürlük ölçeği, FPS sınırı, gölge/ışık/efekt kalitesi.
  - Görüş mesafesi, FOV, kamera hassasiyeti, ses seviyeleri.
- **Performans:**
  - Chunk tabanlı birleştirilmiş geometri ve mesafe kırpma.
  - Bölgesel instancing ile mobilyalar; ağaçlarda iki seviyeli LOD.
  - Yalnızca bulunulan katın render edilmesi.

---

## Karakter ve yaratık modelleri – açık durum bildirimi

Spesifikasyon hazır lisanslı GLB modeller (Sketchfab, Quaternius, Kenney, Mixamo) istiyordu. Bu proje
geliştirilirken bu sitelere ağ erişimi yoktu, bu yüzden **hiçbir hazır GLB modeli indirilemedi.**

Bunun yerine şu yapıldı:
- **SDF heykel sistemi (`client/src/characters/`):**
  - Bütün insan ve yaratık modelleri koddan üretilir.
  - Yuvarlatılmış koni, elipsoid ve torus ilkelleri yumuşak birleştirme/çıkarma ile tek parça organik bir gövdede kaynaşır.
  - Gövde Surface Nets ile mesh'e dönüştürülür ve iskelete bağlanır (SkinnedMesh).
- **Model kalitesi:**
  - PBR malzeme, bölgeye göre roughness, shader içinde prosedürel normal ayrıntısı (deri kırışıkları, damarlar, kumaş).
  - Gerçek yüz ve diş mesh'leri, parlayan göz bölgeleri.
- **Animasyon:** Prosedürel iskelet animasyonları: yürüme, koşma, eğilme, fener tutma, eşya kullanma, saldırı, seğirme, donma pozları.
- **Çeşitlilik:**
  - 8 farklı oyuncu görünümü.
  - 4 birbirinden farklı yaratık: Bekçi, Sürüngen, Soluk Hemşire, Oyuk.
  - Birinci şahıs eller de SDF ile modellenmiş ve feneri kavrar.

Bu modeller basit kutu/silindir yığınları değildir. Ancak profesyonel bir sanatçının ZBrush/Blender'da
heykelleştirip dokuladığı AAA modellerin **yerini tutmaz.** Bunu kalan en önemli eksik olarak görüyorum.

### Gerçek GLB modelleri ekleme (hazır hat)

1. Modeli Blender'da hazırla:
   - Y yukarı ve +Z ileri yönde olsun, ölçek metre olsun.
   - İnsan yaklaşık 1,75 m, Bekçi yaklaşık 2,7 m olmalı.
2. Mixamo kullanıyorsan iskeleti ve animasyonları (Idle, Walk, Run, Crouch Walk, Attack) aynı dosyaya "With Skin" olarak indir.
3. Blender'da *File > Export > glTF 2.0 (.glb)* ile dışa aktar:
   - Animasyonları "NLA tracks" olarak işaretle.
   - Draco sıkıştırmasını isteğe bağlı aç.
4. Dosyayı `client/public/models/` içine koy ve `manifest.json`'a ekle:
   ```json
   { "models": [{ "type": "warden", "file": "warden.glb", "scale": 1 }] }
   ```
   Desteklenen türler: `human`, `warden`, `crawler`, `mannequin`, `hollow`.
5. Oyun açılışta manifest'i okur ve bu türler için prosedürel model yerine GLB'yi kullanır.

GLB içindeki animasyon klipleri adlarına göre otomatik eşlenir. Ad içinde şu kelimeler aranır:
`idle`, `walk`, `run`, `crouch`/`sneak`, `attack`, `death`, `look`/`search`. Örneğin Mixamo'nun "Zombie Walk"
klibi yürüme durumunda oynar. Eşleşme bulunamazsa ilk klip oynar.

Kalite kontrolü için modelleri önizleme sayfasında inceleyebilirsin:
`http://localhost:5173/?preview=models` (parametreler: `which=warden,crawler`, `anim=walk|run|attack|frozen`).

---

## Bilinen sınırlamalar ve sonraki adımlar

- **Yazılı sohbet:** Sunucu tarafı hazır ve testli: oda kapsamı, hızlı mesajlar, susturma, geçmiş, ölü oyuncu kanalı. Lobi ve oyun içi sohbet arayüzü henüz yok.
- **İki ve üç katlı binaların üst katları:** Aile evleri ve apartmanların üst katları dışarıdan pencereleriyle görünür, ama içine girilemez. Oyun alanı zemin kat ve bodrumlardır; gerçek üst katlar üçüncü bir oyun katı gerektirir.
- **Evlerde gizli odalar:** Gizli oda malikânede ve yeraltında vardır; yeni ev türlerine gizli oda eklenmedi.
- **GLB karakterler:** Klip eşlemesi ada göre yapılır. Birinci şahıs eller ve isim etiketi kemiği (sağ el) yalnızca SDF modellerde vardır.
- **Sesler:** Tamamen sentezlenmiş prosedürel seslerdir. Kayıtlı (Foley) ses dosyaları atmosferi belirgin biçimde iyileştirir. `client/src/audio/AudioEngine.js` içindeki `buffer()` fonksiyonuna dosya yükleme eklemek yeterli.
- **Dünya geometrisi:** Duvarlar 1 m kalınlığındaki tile'lardan oluşur; eski taş yapı görünümü verir. İnce iç duvarlar için kenar tabanlı bir duvar sistemi daha gerçekçi olur.
- **Fizik:** Yalnızca katlar arası merdiven/kapak/kuyu geçişleri var; zıplama ve fizik tabanlı eşya fırlatma yok (fırlatılan eşyalar bakılan yöndeki ilk engele kadar ilerler).
- **Üretim dağıtımı:** Tek süreçli Node sunucusudur. Yatay ölçekleme için Socket.io Redis adapter ve odaların süreçlere yapışkan dağıtımı gerekir.
- **Tarayıcı testleri:** Bu depo headless tarayıcıda yazılımsal (SwiftShader) render ile ekran görüntüsü alarak denendi. Gerçek GPU'lu farklı tarayıcılarda (özellikle Safari) ayrıca performans testi yapılmalı.

---

## Mimari

```
shared/                 sunucu + istemci ortak kodu (saf JS, deterministik)
  config/               zorluk ve oyun sabitleri
  constants/            tile/zone/alan türleri, 31 eşya, mobilya katalogları
  events/               Socket.io olay adları
  src/rng.js            motor bağımsız seed'li RNG + değer gürültüsü
  src/grid.js           tile seviyeleri, AABB çarpışma, görüş hattı, A*
  src/mapgen/           yüzey, yeraltı, binalar (BSP/koridor), eşyalandırma, kilit-anahtar ilerlemesi
  src/validate.js       çözülebilirlik doğrulayıcısı
server/src/
  rooms/                oda yönetimi, kimlik/yeniden bağlanma jetonları
  networking/           Socket.io işleyicileri, girdi temizleme, hız sınırlama
  game/                 GameSession (otoriter döngü), etkileşimler, ipuçları, korku olayları
  inventory/            envanter + 31 eşyanın etkileri
  ai/                   Bekçi, Sürüngen, Soluk Hemşire, Oyuk
  database/             Supabase (service role): token doğrulama, maç kaydı, arkadaşlık
client/src/
  core/                 App durum makinesi, render, post-processing, ayarlar, giriş
  world/                prosedürel dokular, birleştirilmiş geometri, kapılar, mobilyalar, ağaçlar, ışık havuzu, gökyüzü
  characters/           SDF heykel, tasarımlar, iskelet fabrikası, prosedürel animatörler
  items/                eşya modelleri ve ikon render'ı
  player/               birinci şahıs kontrolcü, el feneri, eldeki modeller
  multiplayer/          Socket.io istemcisi, uzak oyuncu/yaratık görünümleri, WebRTC sesli sohbet
  audio/                prosedürel ses sentezi ve konumsal ses motoru
  systems/              GameClient, etkileşim hedefleme, korku efektleri
  ui/ scenes/ styles/   menü, lobi, HUD, kaplamalar, ayarlar; menü/lobi 3D sahneleri
supabase/migrations/    şema, tetikleyiciler, RLS, RPC
```
