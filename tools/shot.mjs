// Kullanım: node tools/shot.mjs <url-query> <out.png> [timeoutMs] [w] [h]
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const [query, out, timeout = '90000', w = '1280', h = '720'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
const base = process.env.BASE || 'http://localhost:3000/';
await page.goto(base + (query.startsWith('?') ? query : '?' + query), { waitUntil: 'load' });
try {
  await page.waitForFunction(() => document.title.startsWith('PREVIEW_') || document.title.startsWith('READY'), null, { timeout: +timeout });
} catch (e) { logs.push('TIMEOUT waiting ready'); }
const title = await page.title();
await page.screenshot({ path: out });
console.log('title:', title);
for (const l of logs.filter((l) => !l.includes('fonts.g')).slice(0, 25)) console.log(l);
await browser.close();
