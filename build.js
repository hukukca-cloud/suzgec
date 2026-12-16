#!/usr/bin/env node
/*
 * Süzgeç — derleme betiği
 * Tüm kaynakları ve üçüncü taraf kütüphaneleri tek bir, ağ bağlantısı gerektirmeyen
 * HTML dosyasında birleştirir: dist/suzgec.html
 * Kullanım: npm install && node build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const kok = __dirname;
const paket = require('./package.json');
const oku = (p) => fs.readFileSync(path.join(kok, p), 'utf8');

const betikler = [
  ['JSZip ' + require('./node_modules/jszip/package.json').version + ' (MIT)', 'node_modules/jszip/dist/jszip.min.js'],
  ['pdf.js ' + require('./node_modules/pdfjs-dist/package.json').version + ' (Apache-2.0)', 'node_modules/pdfjs-dist/build/pdf.min.js'],
  ['pdf.js worker — ana iş parçacığında çalışır (Apache-2.0)', 'node_modules/pdfjs-dist/build/pdf.worker.min.js'],
  ['Süzgeç: ad sözlüğü', 'src/adlar.js'],
  ['Süzgeç: tespit motoru', 'src/core.js'],
  ['Süzgeç: metin haritası', 'src/metin-haritasi.js'],
  ['Süzgeç: Word işleyici', 'src/docx.js'],
  ['Süzgeç: UDF işleyici', 'src/udf.js'],
  ['Süzgeç: PDF işleyici', 'src/pdf.js'],
  ['Süzgeç: Word üretici', 'src/word-uret.js'],
  ['Süzgeç: düz metin işleyici', 'src/metin.js'],
  ['Süzgeç: CSV işleyici', 'src/csv.js'],
  ['Süzgeç: Excel işleyici', 'src/xlsx.js'],
  ['Süzgeç: geri yerleştirme', 'src/geri.js'],
  ['Süzgeç: arayüz', 'src/ui.js']
];

function guvenli(js, ad) {
  // Satır içi <script> içinde betiği erken kapatabilecek diziler kaçırılır
  let s = js.replace(/<\/script/gi, '<\\/script');
  if (s.includes('<!--')) throw new Error(ad + ': <!-- dizisi içeriyor; elle incelenmeli');
  if (/<\/script/i.test(s)) throw new Error(ad + ': kaçırılamayan </script dizisi');
  return s;
}

let bolumler = betikler.map(([ad, dosya]) => `<!-- ${ad} -->\n<script>\n${guvenli(oku(dosya), dosya)}\n</script>`);

let html = oku('src/sablon.html')
  .replace('__SURUM__', paket.version)
  .replace('__SCRIPTS__', () => bolumler.join('\n'));

// Ağ çağrısı yapabilecek kalıpların yalnızca kütüphane kodunda bulunduğunu doğrulamak için uygulama kodu denetimi
for (const [, dosya] of betikler.filter(([, d]) => d.startsWith('src/'))) {
  const kod = oku(dosya);
  for (const yasak of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'importScripts', 'navigator.sendBeacon', '.src = ', 'new Image']) {
    if (kod.includes(yasak)) throw new Error(`${dosya} yasak ifade içeriyor: ${yasak}`);
  }
}

fs.mkdirSync(path.join(kok, 'dist'), { recursive: true });
const hedef = path.join(kok, 'dist', 'suzgec.html');
fs.writeFileSync(hedef, html);
const ozet = crypto.createHash('sha256').update(html).digest('hex');
fs.writeFileSync(path.join(kok, 'dist', 'suzgec.html.sha256'), `${ozet}  suzgec.html\n`);
console.log(`dist/suzgec.html oluşturuldu (${(html.length / 1048576).toFixed(2)} MB)\nSHA-256: ${ozet}`);
