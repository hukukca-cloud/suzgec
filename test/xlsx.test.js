// Excel işleyici testleri — çalıştırma: node test/xlsx.test.js
'use strict';
const assert = require('assert');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
global.DOMParser = DOMParser;
global.XMLSerializer = XMLSerializer;
global.JSZip = require('jszip');
const C = require('../src/core.js');
global.Suzgec = global.Suzgec || {};
global.Suzgec.core = C;
require('../src/metin-haritasi.js');
const X = require('../src/xlsx.js');

let gecen = 0, kalan = 0;
async function t(ad, fn) {
  try { await fn(); gecen++; console.log('  ✓ ' + ad); }
  catch (e) { kalan++; console.log('  ✗ ' + ad + '\n    ' + (e.stack || e.message)); }
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

async function ornekDosya(ek) {
  ek = ek || {};
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('xl/workbook.xml', `<?xml version="1.0"?><workbook xmlns="${NS}" xmlns:r="${R}"><sheets><sheet name="${ek.sayfaAdi || 'Sayfa1'}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`);
  z.file('xl/sharedStrings.xml', `<?xml version="1.0"?><sst xmlns="${NS}" count="3" uniqueCount="3"><si><t>Ad Soyad</t></si><si><t>Ayşe Yılmaz</t></si><si><t>T.C. Kimlik No</t></si></sst>`);
  z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c><c r="C1"><v>42</v></c></row>
<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>10000000146</v></c><c r="C2"><f>C1*2</f><v>84</v></c></row>
</sheetData></worksheet>`);
  z.file('docProps/app.xml', '<?xml version="1.0"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Company>Yılmaz Hukuk Bürosu</Company><Manager>Ayşe Yılmaz</Manager></Properties>');
  z.file('docProps/core.xml', '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Ayşe Yılmaz</dc:creator><dc:title>Ayşe Yılmaz müvekkil listesi</dc:title></cp:coreProperties>');
  if (ek.yorum) z.file('xl/comments1.xml', '<comments/>');
  if (ek.pivot) z.file('xl/pivotCache/pivotCacheRecords1.xml', '<pivotCacheRecords/>');
  return z.generateAsync({ type: 'arraybuffer' });
}

async function hepsiniOku(veri) {
  const z = await JSZip.loadAsync(veri);
  let s = '';
  for (const ad of Object.keys(z.files)) if (!z.files[ad].dir) s += await z.file(ad).async('string');
  return s;
}

(async () => {
  console.log('Okuma');
  const belge = await X.oku(await ornekDosya());
  await t('hücreler satır sırasıyla metne dönüşür', () => {
    assert.ok(belge.metin.indexOf('Ayşe Yılmaz') > 0);
    assert.ok(belge.metin.indexOf('10000000146') > 0);
  });
  const bulgular = C.tespitEt(belge.metin, {});
  await t('kimlik no ve isim tespit edilir', () => {
    const metinler = bulgular.map(b => b.text);
    assert.ok(metinler.includes('10000000146'), metinler.join('|'));
    assert.ok(metinler.some(m => /Ayşe Yılmaz/.test(m)), metinler.join('|'));
  });

  console.log('Yazma');
  C.etiketAta([bulgular]);
  const cikti = await X.yaz(belge, bulgular, 'etiket');
  const tum = await hepsiniOku(cikti);
  await t('kişisel veri çıktının hiçbir parçasında kalmaz (hücre, paylaşılan dizge, özellikler)', () => {
    assert.ok(tum.indexOf('Ayşe') < 0, 'Ayşe kaldı');
    assert.ok(tum.indexOf('Yılmaz') < 0, 'Yılmaz kaldı');
    assert.ok(tum.indexOf('10000000146') < 0, 'TCKN kaldı');
  });
  await t('değişmeyen formül korunur', () => assert.ok(tum.indexOf('<f>C1*2</f>') >= 0));
  await t('değişmeyen başlık paylaşılan dizgede kalır', () => assert.ok(tum.indexOf('Ad Soyad') >= 0));

  console.log('Uyarılar');
  const riskli = await X.oku(await ornekDosya({ yorum: true, pivot: true, sayfaAdi: 'Ayşe dosyası' }));
  await t('yorum, pivot önbelleği ve özel sayfa adı için uyarı verilir', () => {
    const u = riskli.uyarilar.join(' | ');
    assert.ok(/yorum/i.test(u), u);
    assert.ok(/pivot/i.test(u), u);
    assert.ok(/Ayşe dosyası/.test(u), u);
  });
  await t('olağan dosyada uyarı yok', () => assert.deepStrictEqual(belge.uyarilar, []));

  console.log(`\n${gecen} geçti, ${kalan} kaldı`);
  process.exit(kalan ? 1 : 0);
})();
