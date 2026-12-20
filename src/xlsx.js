/*
 * Süzgeç — Excel (.xlsx) işleyici
 * Çalışma sayfalarındaki metin ve sayısal hücreleri tarar; yapıyı JSZip ile
 * koruyarak temizler. Paylaşılan dizgede kalan kişisel veriyi silmek için
 * değiştirilen hücreler satır içi metne çevrilir, kullanılmayan dizgeler temizlenir.
 * İlk sürüm: @ofgmr (PR #1). Yorum, pivot önbelleği, grafik, dış bağlantı, üst/alt bilgi
 * ve sayfa adı uyarıları ile belge özelliklerinin temizlenmesi sonradan eklendi.
 */
(function (root) {
  'use strict';
  var SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  function Hucre(deger) { this._t = deger == null ? '' : String(deger); this.orijinal = this._t; }
  Object.defineProperty(Hucre.prototype, 'textContent', {
    get: function () { return this._t; },
    set: function (v) { this._t = v == null ? '' : String(v); }
  });

  function xmlOku(str) {
    var doc = new DOMParser().parseFromString(str, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Excel XML okunamadı.');
    return doc;
  }
  function xmlYaz(doc) {
    var s = new XMLSerializer().serializeToString(doc);
    if (s.indexOf('<?xml') !== 0) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + s;
    return s;
  }
  function yerel(el, ad) {
    return el.getElementsByTagNameNS(SS, ad).length
      ? el.getElementsByTagNameNS(SS, ad)
      : el.getElementsByTagName(ad);
  }
  function ilkYerel(el, ad) {
    var liste = yerel(el, ad);
    return liste.length ? liste[0] : null;
  }
  function metinTopla(el) {
    if (!el) return '';
    var tler = el.getElementsByTagNameNS(SS, 't');
    if (!tler.length) tler = el.getElementsByTagName('t');
    var out = '';
    for (var i = 0; i < tler.length; i++) out += tler[i].textContent || '';
    return out;
  }
  function metinTopla2(el) { return el ? (el.textContent || '').trim() : ''; }
  function refCoz(ref) {
    var m = /^([A-Za-z]+)(\d+)$/.exec(ref || '');
    if (!m) return { col: 0, row: 0 };
    var col = 0, harf = m[1].toUpperCase();
    for (var i = 0; i < harf.length; i++) col = col * 26 + (harf.charCodeAt(i) - 64);
    return { col: col, row: parseInt(m[2], 10) };
  }
  function hucreSirala(a, b) {
    var aa = refCoz(a.ref), bb = refCoz(b.ref);
    return aa.row - bb.row || aa.col - bb.col;
  }

  function paylasilanOku(doc) {
    if (!doc) return [];
    var si = yerel(doc.documentElement, 'si');
    var out = [];
    for (var i = 0; i < si.length; i++) out.push(metinTopla(si[i]));
    return out;
  }

  function hucreMetni(c, paylasilan) {
    var tip = c.getAttribute('t') || '';
    if (tip === 's') {
      var v = ilkYerel(c, 'v');
      var idx = v ? parseInt(v.textContent, 10) : NaN;
      return isFinite(idx) ? (paylasilan[idx] || '') : '';
    }
    if (tip === 'inlineStr') return metinTopla(ilkYerel(c, 'is') || c);
    if (tip === 'str' || tip === 'b' || tip === 'e') {
      var vs = ilkYerel(c, 'v');
      return vs ? String(vs.textContent || '') : '';
    }
    var vn = ilkYerel(c, 'v');
    return vn ? String(vn.textContent || '') : '';
  }

  async function relHaritasi(zip) {
    var f = zip.file('xl/_rels/workbook.xml.rels');
    var map = {};
    if (!f) return map;
    var doc = xmlOku(await f.async('string'));
    var rels = doc.getElementsByTagName('Relationship');
    for (var i = 0; i < rels.length; i++) {
      var id = rels[i].getAttribute('Id');
      var hedef = rels[i].getAttribute('Target') || '';
      if (!id || !hedef) continue;
      if (hedef.indexOf('/') === 0) map[id] = hedef.replace(/^\//, '');
      else map[id] = 'xl/' + hedef.replace(/^\.\//, '');
    }
    return map;
  }

  async function oku(arrayBuffer) {
    var zip = await JSZip.loadAsync(arrayBuffer);
    if (!zip.file('xl/workbook.xml')) throw new Error('Geçerli bir Excel (.xlsx) dosyası değil.');
    var uyarilar = [];
    var wb = xmlOku(await zip.file('xl/workbook.xml').async('string'));
    var paylasilan = [];
    var sstDosya = zip.file('xl/sharedStrings.xml');
    var sstDoc = null;
    if (sstDosya) {
      sstDoc = xmlOku(await sstDosya.async('string'));
      paylasilan = paylasilanOku(sstDoc);
    }
    var idYol = await relHaritasi(zip);
    var sheetEls = yerel(wb.documentElement, 'sheet');
    var harita = new root.Suzgec.MetinHaritasi();
    var sayfalar = [];
    var oncekiSatir = null;

    for (var s = 0; s < sheetEls.length; s++) {
      var ad = sheetEls[s].getAttribute('name') || ('Sayfa' + (s + 1));
      var rid = sheetEls[s].getAttributeNS(DOC_REL, 'id') || sheetEls[s].getAttribute('r:id');
      var yol = rid && idYol[rid];
      if (!yol || !zip.file(yol)) {
        uyarilar.push('Çalışma sayfası okunamadı: ' + ad);
        continue;
      }
      var sdoc = xmlOku(await zip.file(yol).async('string'));
      var hücreEls = yerel(sdoc.documentElement, 'c');
      var kayitlar = [];
      for (var i = 0; i < hücreEls.length; i++) {
        var c = hücreEls[i];
        var ref = c.getAttribute('r') || '';
        if (!ref) continue;
        // Formülün hesaplanmış metnini de tara; yazarken formül kaldırılır
        var metin = hucreMetni(c, paylasilan);
        if (!metin) continue;
        var h = new Hucre(metin);
        kayitlar.push({ ref: ref, el: c, hucre: h, tip: c.getAttribute('t') || '' });
      }
      kayitlar.sort(hucreSirala);
      if (sayfalar.length) { harita.ayirici('\n\n'); oncekiSatir = null; }
      harita.ayirici('[' + ad + ']\n');
      for (var k = 0; k < kayitlar.length; k++) {
        var kayit = kayitlar[k];
        var yer = refCoz(kayit.ref);
        if (oncekiSatir !== null && yer.row !== oncekiSatir) harita.ayirici('\n');
        else if (oncekiSatir !== null && yer.row === oncekiSatir) harita.ayirici('\t');
        harita.ekle(kayit.hucre);
        oncekiSatir = yer.row;
      }
      sayfalar.push({ ad: ad, yol: yol, doc: sdoc, hucreler: kayitlar });
    }

    if (!sayfalar.length) uyarilar.push('Excel dosyasında okunabilir hücre bulunamadı.');
    var adlar = Object.keys(zip.files);
    function var_(re) { return adlar.some(function (n) { return re.test(n); }); }
    if (var_(/^xl\/media\//)) uyarilar.push('Dosyada görsel var. Görsellerdeki kişisel veri temizlenmez.');
    if (var_(/^xl\/(comments\d*\.xml|threadedComments\/)/)) uyarilar.push('Dosyada hücre yorumları var. Yorumlar temizlenmez; paylaşmadan önce silin ya da Word olarak indirin.');
    if (var_(/^xl\/pivotCache\//)) uyarilar.push('Dosyada pivot tablo önbelleği var. Önbellek verinin kopyasını taşır ve temizlenmez; Word olarak indirmeniz önerilir.');
    if (var_(/^xl\/charts\//)) uyarilar.push('Dosyada grafik var. Grafik içindeki etiketler temizlenmez.');
    if (var_(/^xl\/externalLinks\//)) uyarilar.push('Dosyada başka dosyalara bağlantı var. Bağlantı adresleri temizlenmez.');
    var ozelAd = sayfalar.filter(function (s) { return !/^(Sayfa|Sheet|Tablo)\s*\d+$/i.test(s.ad); }).map(function (s) { return s.ad; });
    if (ozelAd.length) uyarilar.push('Sayfa adları temizlenmez: ' + ozelAd.join(', ') + '. Kişisel veri içeriyorsa adı Excel\'de değiştirin.');
    if (sayfalar.some(function (s) { return yerel(s.doc.documentElement, 'headerFooter').length && metinTopla2(yerel(s.doc.documentElement, 'headerFooter')[0]); }))
      uyarilar.push('Sayfalarda üst/alt bilgi var. Üst/alt bilgi temizlenmez.');
    return {
      tur: 'xlsx', zip: zip, sayfalar: sayfalar, sstDoc: sstDoc, paylasilan: paylasilan,
      harita: harita, metin: harita.bitir(), uyarilar: uyarilar
    };
  }

  function satirlariYaz(doc, el, metin) {
    while (el.firstChild) el.removeChild(el.firstChild);
    el.setAttribute('t', 'inlineStr');
    // Eski değer / formül düğümlerini temizle
    var is = doc.createElementNS(SS, 'is');
    var t = doc.createElementNS(SS, 't');
    if (/^\s|\s$/.test(metin)) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = metin;
    is.appendChild(t);
    el.appendChild(is);
  }

  async function yaz(belge, bulgular, mod) {
    var C = root.Suzgec.core;
    belge.harita.uygula(bulgular, function (b) { return C.yerineKonacak(b, mod); });
    var zip = belge.zip;
    var kullanilanDizge = {};

    belge.sayfalar.forEach(function (sayfa) {
      sayfa.hucreler.forEach(function (kayit) {
        var yeni = kayit.hucre.textContent;
        if (yeni === kayit.hucre.orijinal && kayit.tip === 's') {
          var v = ilkYerel(kayit.el, 'v');
          var idx = v ? parseInt(v.textContent, 10) : -1;
          if (idx >= 0) kullanilanDizge[idx] = true;
          return;
        }
        if (yeni === kayit.hucre.orijinal && kayit.tip !== 's') {
          // Değişmemiş hücreyi (sayı, formül, satır içi metin) olduğu gibi bırak
          return;
        }
        satirlariYaz(sayfa.doc, kayit.el, yeni);
      });
      zip.file(sayfa.yol, xmlYaz(sayfa.doc));
    });

    // Paylaşılan dizgede kişisel veri kalmasın: kullanılmayanları boşalt, kullanılanları olduğu gibi bırak
    if (belge.sstDoc) {
      var si = yerel(belge.sstDoc.documentElement, 'si');
      for (var i = 0; i < si.length; i++) {
        if (!kullanilanDizge[i]) {
          while (si[i].firstChild) si[i].removeChild(si[i].firstChild);
          var t = belge.sstDoc.createElementNS(SS, 't');
          t.textContent = '';
          si[i].appendChild(t);
        }
      }
      belge.sstDoc.documentElement.setAttribute('count', String(si.length));
      belge.sstDoc.documentElement.setAttribute('uniqueCount', String(si.length));
      zip.file('xl/sharedStrings.xml', xmlYaz(belge.sstDoc));
    }

    var core = zip.file('docProps/core.xml');
    if (core) {
      var cd = xmlOku(await core.async('string'));
      var hepsi = cd.getElementsByTagName('*');
      for (var j = 0; j < hepsi.length; j++) {
        var ad = hepsi[j].localName;
        if (ad === 'creator' || ad === 'lastModifiedBy') hepsi[j].textContent = 'Süzgeç';
        if (ad === 'lastPrinted' || ad === 'title' || ad === 'subject' || ad === 'keywords' || ad === 'description' || ad === 'category') hepsi[j].textContent = '';
      }
      zip.file('docProps/core.xml', xmlYaz(cd));
    }

    var app = zip.file('docProps/app.xml');
    if (app) {
      var ad2 = xmlOku(await app.async('string'));
      var tum = ad2.getElementsByTagName('*');
      for (var a = 0; a < tum.length; a++) {
        if (tum[a].localName === 'Company' || tum[a].localName === 'Manager') tum[a].textContent = '';
      }
      zip.file('docProps/app.xml', xmlYaz(ad2));
    }

    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  var api = {
    oku: oku, yaz: yaz, uzanti: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
  root.Suzgec = root.Suzgec || {};
  root.Suzgec.xlsx = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : typeof global !== 'undefined' ? global : this);
