/*
 * Süzgeç — CSV işleyici
 * Virgül veya noktalı virgül ayırıcılı CSV dosyalarını satır/hücre yapısını
 * koruyarak tarar ve temizler. Metin haritası, her hücreyi ayrı bir parça gibi işler.
 */
(function (root) {
  'use strict';

  function coz(arrayBuffer) {
    var bayt = new Uint8Array(arrayBuffer);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bayt); }
    catch (e) {
      try { return new TextDecoder('windows-1254').decode(bayt); } catch (e2) { return new TextDecoder('utf-8').decode(bayt); }
    }
  }

  function Hucre(deger) { this._t = deger == null ? '' : String(deger); }
  Object.defineProperty(Hucre.prototype, 'textContent', {
    get: function () { return this._t; },
    set: function (v) { this._t = v == null ? '' : String(v); }
  });

  function ayiriciSec(metin) {
    var ilk = metin.split(/\r\n|\n|\r/)[0] || '';
    var virgul = 0, noktali = 0, tirnak = false;
    for (var i = 0; i < ilk.length; i++) {
      var c = ilk.charAt(i);
      if (c === '"') tirnak = !tirnak;
      else if (!tirnak) {
        if (c === ',') virgul++;
        else if (c === ';') noktali++;
      }
    }
    return noktali > virgul ? ';' : ',';
  }

  function csvAyikla(metin, ayirici) {
    var satirlar = [], satir = [], alan = '', i = 0, tirnak = false;
    while (i < metin.length) {
      var c = metin.charAt(i);
      if (tirnak) {
        if (c === '"') {
          if (metin.charAt(i + 1) === '"') { alan += '"'; i += 2; continue; }
          tirnak = false; i++; continue;
        }
        alan += c; i++; continue;
      }
      if (c === '"') { tirnak = true; i++; continue; }
      if (c === ayirici) { satir.push(alan); alan = ''; i++; continue; }
      if (c === '\n') { satir.push(alan); satirlar.push(satir); satir = []; alan = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      alan += c; i++;
    }
    if (tirnak) throw new Error('CSV dosyasında kapanmamış tırnak işareti var.');
    if (alan.length || satir.length) { satir.push(alan); satirlar.push(satir); }
    // Dosya sonundaki tek boş satırı yok say
    if (satirlar.length && satirlar[satirlar.length - 1].length === 1 && satirlar[satirlar.length - 1][0] === '') satirlar.pop();
    return satirlar;
  }

  function csvYaz(satirlar, ayirici) {
    function alanYaz(s) {
      s = String(s == null ? '' : s);
      if (/["\r\n]/.test(s) || s.indexOf(ayirici) >= 0) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    return satirlar.map(function (satir) {
      return satir.map(alanYaz).join(ayirici);
    }).join('\r\n');
  }

  async function oku(arrayBuffer) {
    var ham = coz(arrayBuffer).replace(/^\uFEFF/, '');
    var uyarilar = [];
    if (!ham.trim()) uyarilar.push('CSV dosyası boş görünüyor.');
    var ayirici = ayiriciSec(ham);
    var hamSatirlar = csvAyikla(ham, ayirici);
    var harita = new root.Suzgec.MetinHaritasi();
    var satirlar = [];
    for (var r = 0; r < hamSatirlar.length; r++) {
      var satir = [], hucreler = hamSatirlar[r];
      for (var c = 0; c < hucreler.length; c++) {
        var h = new Hucre(hucreler[c]);
        satir.push(h);
        harita.ekle(h);
        if (c + 1 < hucreler.length) harita.ayirici('\t');
      }
      satirlar.push(satir);
      if (r + 1 < hamSatirlar.length) harita.ayirici('\n');
    }
    return { tur: 'csv', ayirici: ayirici, satirlar: satirlar, harita: harita, metin: harita.bitir(), uyarilar: uyarilar };
  }

  async function yaz(belge, bulgular, mod) {
    var C = root.Suzgec.core;
    belge.harita.uygula(bulgular, function (b) { return C.yerineKonacak(b, mod); });
    var satirlar = belge.satirlar.map(function (satir) {
      return satir.map(function (h) { return h.textContent; });
    });
    return new TextEncoder().encode('\uFEFF' + csvYaz(satirlar, belge.ayirici));
  }

  var api = {
    oku: oku, yaz: yaz, ayikla: csvAyikla, yazdir: csvYaz, ayiriciSec: ayiriciSec,
    uzanti: 'csv', mime: 'text/csv;charset=utf-8'
  };
  root.Suzgec = root.Suzgec || {};
  root.Suzgec.csv = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : typeof global !== 'undefined' ? global : this);
