// Supabase yapılandırma ve bağlantı denetimi:  npm run check:supabase
// .env dosyasını okur, anahtarların doğru alanlarda olduğunu denetler (değerleri yazdırmaz) ve yapılandırma
// varsa canlı bağlantıyı, tabloları, istatistik fonksiyonunu ve RLS'yi yalnızca okuma yaparak test eder.
import { CONFIG } from '../server/src/config.js';
import { supabaseStatus } from '../server/src/database/supabase.js';
import { checkSupabase } from '../server/src/database/diagnose.js';

const mark = { info: '  ✓', warn: '  !', error: '  ✗' };
const st = supabaseStatus();
console.log('GRIM NIGHT – Supabase denetimi\n');
console.log('Yapılandırma (.env):');
for (const l of st.lines) console.log(`${mark[l.level]} ${l.text}`);
console.log(`\n  İstemci (kayıt/giriş): ${st.clientEnabled ? 'açık' : 'kapalı'}`);
console.log(`  Sunucu (oturum doğrulama, maç/istatistik kaydı): ${st.serverEnabled ? 'açık' : 'kapalı'}`);
console.log(`  İstemciye gönderilen anahtar türü: ${st.clientEnabled ? 'yalnızca herkese açık anahtar' : 'yok'} (gizli anahtar asla gönderilmez)`);
if (!CONFIG.supabaseUrl && !CONFIG.supabaseAnonKey && !CONFIG.supabaseServiceKey) {
  console.log('\nSupabase kullanmak için: .env.example dosyasını .env olarak kopyala ve Supabase değerlerini doldur (README > Supabase kurulumu).');
  process.exit(0);
}
console.log('\nCanlı bağlantı testi (yalnızca okuma):');
const r = await checkSupabase({ status: st });
for (const l of r.lines) console.log(`${mark[l.level]} ${l.text}`);
const hasConfigError = st.lines.some((l) => l.level === 'error');
console.log(r.ok && !hasConfigError ? '\nSonuç: Supabase hazır.' : '\nSonuç: Supabase tam çalışmıyor. Oyun yine de misafir modunda başlatılabilir.');
process.exit(r.ok && !hasConfigError ? 0 : 1);
