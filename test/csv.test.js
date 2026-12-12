// CSV işleyici testleri — çalıştırma: node test/csv.test.js
'use strict';
const assert = require('assert');
const C = require('../src/core.js');
global.Suzgec = global.Suzgec || {};
global.Suzgec.core = C;
require('../src/metin-haritasi.js');
const CSV = require('../src/csv.js');

let gecen = 0, kalan = 0;
async function t(ad, fn) {
  try {
    await fn();
    gecen++;
    console.log('  ✓ ' + ad);
  } catch (e) {
    kalan++;
    console.log('  ✗ ' + ad + '\n    ' + (e.stack || e.message));
  }
}

(async () => {
  console.log('Ayırıcı ve ayrıştırma');
  await t('virgüllü CSV', () => {
    const s = CSV.ayikla('ad,soyad,tel\nAyşe,Yılmaz,0532 123 45 67', ',');
    assert.deepStrictEqual(s, [['ad', 'soyad', 'tel'], ['Ayşe', 'Yılmaz', '0532 123 45 67']]);
  });
  await t('noktalı virgüllü ve tırnaklı alan', () => {
    const s = CSV.ayikla('ad;not\n"Yılmaz; Ayşe";"satır\niçi"', ';');
    assert.strictEqual(s[1][0], 'Yılmaz; Ayşe');
    assert.strictEqual(s[1][1], 'satır\niçi');
  });
  await t('çift tırnak kaçışı', () => {
    assert.deepStrictEqual(CSV.ayikla('a,"b""c",d', ','), [['a', 'b"c', 'd']]);
  });
  await t('ayırıcı seçimi noktalı virgül', () => assert.strictEqual(CSV.ayiriciSec('a;b;c\n1;2;3'), ';'));
  await t('ayırıcı seçimi virgül', () => assert.strictEqual(CSV.ayiriciSec('a,b,c\n1;2;3'), ','));

  console.log('Yazma');
  await t('yazdır tırnaklar', () => {
    assert.strictEqual(CSV.yazdir([['a', 'b;c', 'd']], ';'), 'a;"b;c";d');
  });

  console.log('oku / yaz + tespit');
  await t('TCKN ve telefon hücrelerde bulunur ve temizlenir', async () => {
    const ham = 'ad;tckn;tel\nAhmet Yılmaz;10000000146;0532 123 45 67\n';
    const belge = await CSV.oku(new TextEncoder().encode(ham).buffer);
    const bulgular = C.tespitEt(belge.metin, {});
    C.etiketAta([bulgular]);
    assert(bulgular.some(b => b.kat === 'TCKN' && b.secili));
    assert(bulgular.some(b => b.kat === 'TELEFON' && b.secili));
    assert(bulgular.some(b => b.kat === 'KISI' && b.secili));
    const cikti = await CSV.yaz(belge, bulgular, 'etiket');
    const metin = new TextDecoder().decode(cikti).replace(/^\uFEFF/, '');
    assert(!/10000000146/.test(metin));
    assert(!/0532 123 45 67/.test(metin));
    assert(/\[TCKN-1\]/.test(metin));
    assert(/\[TELEFON-1\]/.test(metin));
    assert(/\[KİŞİ-1\]/.test(metin));
    assert(metin.indexOf(';') >= 0);
  });

  await t('yapı korunur (sütun sayısı)', async () => {
    const ham = 'a,b,c\n1,2,3\n';
    const belge = await CSV.oku(new TextEncoder().encode(ham).buffer);
    const cikti = new TextDecoder().decode(await CSV.yaz(belge, [], 'karart')).replace(/^\uFEFF/, '');
    const satirlar = CSV.ayikla(cikti, ',');
    assert.strictEqual(satirlar[0].length, 3);
    assert.strictEqual(satirlar[1].length, 3);
  });

  await t('Markdown düz metin gibi taranır', async () => {
    // MD, metin modülünü kullanır; burada yalnızca tespit motorunun MD içeriğinde çalıştığını doğrularız
    const md = '# Dilekçe\n\nDavacı **Ahmet Yılmaz**, TCKN `10000000146`.\n';
    const bulgular = C.tespitEt(md, {});
    assert(bulgular.some(b => b.kat === 'TCKN'));
    assert(bulgular.some(b => b.kat === 'KISI'));
  });

  console.log('\n' + gecen + ' geçti, ' + kalan + ' kaldı');
  process.exit(kalan ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
