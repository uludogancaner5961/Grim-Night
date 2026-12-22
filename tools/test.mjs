// Test çalıştırıcı (Windows/Linux/macOS): *.test.js dosyalarını bulur ve node --test ile çalıştırır.
// Kabuk joker karakterlerine (*.test.js) güvenmez; Windows cmd bunları genişletmez.
// Kullanım: node tools/test.mjs [klasör ...]   (varsayılan: shared/test server/test)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const flags = process.argv.slice(2).filter((a) => a.startsWith('-'));
const targets = dirs.length ? dirs.map((d) => path.resolve(process.cwd(), d)) : [path.join(root, 'shared', 'test'), path.join(root, 'server', 'test')];
const files = [];
for (const d of targets) {
  if (!fs.existsSync(d)) {
    console.error(`Test klasörü bulunamadı: ${d}`);
    process.exit(1);
  }
  for (const f of fs.readdirSync(d).sort()) if (f.endsWith('.test.js')) files.push(path.join(d, f));
}
if (!files.length) {
  console.error('Çalıştırılacak test dosyası bulunamadı.');
  process.exit(1);
}
const child = spawn(process.execPath, ['--test', ...flags, ...files], { stdio: 'inherit', cwd: root, shell: false });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 1));
