// Turist arayüzü sözlükleri: her dilde aynı metinler olmalı, kurallar Türkçe bırakmamalı.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(navLang = 'en-US') {
  const store = {};
  const ctx = {
    navigator: { language: navLang },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) },
    Intl, console,
  };
  vm.createContext(ctx);
  // Sınıf dışı let/const bildirimleri bağlamın nesnesine düşmez; sonda dışarı veriyoruz
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8') +
    '\n;({ LANGS_ALL, LANG_NAMES, DICT, RULES, tr1, tx, setLang, allowedLangs, trLang, get LANG() { return LANG; }, set i18nOn(v) { i18nOn = v; } })';
  return vm.runInContext(src, ctx);
}

test('Sözlükler: DE/FR/ES anahtarları EN ile aynı', () => {
  const I = load();
  assert.deepEqual([...I.LANGS_ALL], ['tr', 'en', 'de', 'fr', 'es']);
  assert.deepEqual(Object.keys(I.LANG_NAMES), [...I.LANGS_ALL]);
  const en = Object.keys(I.DICT.en);
  assert.ok(en.length > 300, 'EN sözlüğü taşınmamış');
  for (const L of ['de', 'fr', 'es']) {
    const keys = new Set(Object.keys(I.DICT[L] || {}));
    const missing = en.filter((k) => !keys.has(k));
    const extra = [...keys].filter((k) => !(k in I.DICT.en));
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, `${L} sözlüğü eksik/fazla`);
    const empty = [...keys].filter((k) => !String(I.DICT[L][k]).trim());
    assert.deepEqual(empty, [], `${L}: boş çeviri`);
  }
});

test('Kurallar her dilde Türkçe bırakmaz', () => {
  const I = load();
  I.i18nOn = true;
  const samples = ['12 Ara Per 14:30', '3. Gün', 'Günaydın, Ali 👋', '5 dk sonra', '1 Oca 2031', 'İyi akşamlar, Ayşe 👋', '2 sa önce', '1 kişi', '3 kişi', '2 sa 15 dk sonra'];
  for (const L of ['en', 'de', 'fr', 'es']) {
    I.setLang(L);
    assert.equal(I.LANG, L);
    for (const s of samples) {
      const out = I.tr1(s);
      assert.doesNotMatch(out, /Ara|Gün|Günaydın|akşam|dk|kişi|Oca|\bsa\b/, `${L}: ${s} → ${out}`);
    }
  }
  const day = { en: 'Day 3', de: 'Tag 3', fr: 'Jour 3', es: 'Día 3' };
  for (const [L, want] of Object.entries(day)) { I.setLang(L); assert.equal(I.tr1('3. Gün'), want); }
  I.setLang('de');
  assert.equal(I.tr1('12 Ara Per 14:30'), 'Do., 12. Dez. 14:30');
  assert.equal(I.tr1('Günaydın, Ali 👋'), 'Guten Morgen, Ali 👋');
  assert.equal(I.tx('Bugün'), 'Heute');
  I.setLang('fr');
  assert.equal(I.tr1('5 dk sonra'), 'dans 5 min');
  I.setLang('es');
  assert.equal(I.tr1('1 kişi'), '1 persona');
  assert.equal(I.tr1('23 dk kaldı'), 'quedan 23 min');
  I.setLang('en');
  assert.equal(I.tr1('23 dk kaldı'), '23 min left');
  assert.equal(I.tr1('1 sa 5 dk kaldı'), '1 h 5 min left');
  I.setLang('de');
  assert.equal(I.tr1('12 dk kaldı'), 'noch 12 Min.');
});

test('Eksik metin İngilizceye, o da yoksa Türkçeye düşer; Türkçe çevrilmez', () => {
  const I = load();
  I.i18nOn = true;
  I.setLang('de');
  delete I.DICT.de['Kapat'];
  assert.equal(I.tx('Kapat'), 'Close');
  assert.equal(I.tx('Sözlükte olmayan metin'), 'Sözlükte olmayan metin');
  I.setLang('tr');
  assert.equal(I.tx('Kapat'), 'Kapat');
  I.i18nOn = false;
  I.setLang('de');
  assert.equal(I.tx('Bugün'), 'Bugün', 'rehber ekranları Türkçe kalır');
});

test('allowedLangs: kayıtlı dil listede yoksa telefon dili, o da yoksa listenin ilki', () => {
  let I = load('en-US');
  assert.equal(I.LANG, 'en', 'telefon dili varsayılan');
  I.setLang('fr');
  I.allowedLangs(['tr', 'de']);
  assert.equal(I.LANG, 'tr');
  I.allowedLangs(['de', 'en']);
  assert.equal(I.LANG, 'en');
  I.allowedLangs(['fr', 'de']);
  assert.equal(I.LANG, 'fr', 'kayıtlı seçim listede');
  I.allowedLangs(null);
  assert.equal(I.LANG, 'fr');
  I = load('de-DE');
  assert.equal(I.LANG, 'de');
  I.setLang('es');
  I.allowedLangs(['tr', 'de']);
  assert.equal(I.LANG, 'de');
  I.allowedLangs(['xx']);
  assert.equal(I.LANG, 'es', 'geçersiz liste: tüm diller');
  I.i18nOn = true;
  assert.equal(I.trLang(), 'es');
  I.i18nOn = false;
  assert.equal(I.trLang(), 'tr');
  assert.equal(load('tr-TR').LANG, 'tr');
});

test('İnternetsiz durum satırı her dilde çevrilir, saat korunur', () => {
  const I = load();
  I.i18nOn = true;
  for (const L of ['en', 'de', 'fr', 'es']) {
    I.setLang(L);
    for (const s of ['📥 İnternetsiz kullanıma hazır · 14:30', '📥 İnternetsiz kullanıma kısmen hazır · 09:05']) {
      const out = I.tr1(s);
      assert.doesNotMatch(out, /İnternetsiz|kısmen|hazır/, `${L}: ${out}`);
      assert.match(out, /^📥 .+ · \d\d:\d\d$/, `${L}: ${out}`);
    }
  }
});

test('Son inceleme metinleri: veri silme fotoğrafları anar; kart kaydetme ipucu her dilde', () => {
  const I = load();
  const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const leave = 'Adınız, telefonunuz, özel talebiniz, sorularınız ve albüme yüklediğiniz fotoğraflar bu turdan silinir. Yazdığınız yorum ve puanlar isimsiz olarak kalır. Bu işlem geri alınamaz.';
  assert.ok(pub('app.js').includes(`'${leave}'`), 'app.js yeni metni kullanmalı');
  const hint = 'Kaydetmek için görsele basılı tutun.';
  assert.ok(pub('more.js').includes(`'${hint}'`), 'more.js ipucu');
  const photo = { en: /photo/i, de: /Foto/, fr: /photo/i, es: /foto/i };
  for (const L of ['en', 'de', 'fr', 'es']) {
    assert.match(I.DICT[L][leave] || '', photo[L], `${L}: veri silme metni`);
    assert.ok(I.DICT[L][hint], `${L}: ipucu`);
  }
});

// Turist cep kartı (Paket F, görev 7): ifadeler ve ipuçları cep.js'te durur; her biri beş dilde dolu olmalı.
function loadCep() {
  const ctx = { console, Intl, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'cep.js'), 'utf8') + '\n;({ PHRASES, TIPS })';
  return vm.runInContext(src, ctx);
}

test('Cep kartı: her ifade 4 turist dilinde anlam + okunuş, Türkçesi dolu; 14 ifade', () => {
  const { PHRASES } = loadCep();
  assert.equal(PHRASES.length, 14);
  for (const p of PHRASES) {
    assert.ok(typeof p.tr === 'string' && p.tr.trim(), 'Türkçe ifade boş');
    for (const L of ['en', 'de', 'fr', 'es']) {
      assert.ok(typeof p.mean?.[L] === 'string' && p.mean[L].trim(), `${p.tr}: ${L} anlamı boş`);
      assert.ok(typeof p.say?.[L] === 'string' && p.say[L].trim(), `${p.tr}: ${L} okunuşu boş`);
    }
    assert.deepEqual(Object.keys(p.mean).sort(), ['de', 'en', 'es', 'fr']);
    assert.deepEqual(Object.keys(p.say).sort(), ['de', 'en', 'es', 'fr']);
  }
  const trs = PHRASES.map((p) => p.tr);
  for (const w of ['Merhaba', 'Günaydın', 'Teşekkür ederim', 'Lütfen', 'Evet / Hayır', 'Ne kadar?', 'Hesap, lütfen', 'Tuvalet nerede?', 'Su', 'İndirim var mı?', 'Afiyet olsun', 'Çok güzel!', 'Anlamadım', 'Yardım edin!']) assert.ok(trs.includes(w), w + ' yok');
  const de = PHRASES.find((p) => p.tr === 'Teşekkür ederim');
  assert.match(de.mean.de, /Danke/);
  assert.equal(de.say.en, 'teh-shek-KOOR eh-deh-rim');
  assert.equal(de.say.de, 'te-schek-KÜR e-de-rim');
});

test('Cep kartı: ipuçları beş dilde dolu ve aynı sayıda; 112 geçer', () => {
  const { TIPS } = loadCep();
  assert.deepEqual(Object.keys(TIPS).sort(), ['de', 'en', 'es', 'fr', 'tr']);
  const n = TIPS.tr.length;
  assert.ok(n >= 5 && n <= 6, 'ipucu sayısı 5-6 olmalı');
  for (const L of Object.keys(TIPS)) {
    assert.equal(TIPS[L].length, n, `${L}: ipucu sayısı farklı`);
    for (const t of TIPS[L]) assert.ok(typeof t === 'string' && t.trim().length > 10, `${L}: boş ipucu`);
    assert.ok(TIPS[L].some((t) => t.includes('112')), `${L}: 112 yok`);
    assert.ok(TIPS[L].some((t) => /\b5\b.{1,10}\b10\b/.test(t)), `${L}: bahşiş oranı yok`);
  }
});

test('Cep kartı: tutar çözümleme ("1.234,50" dahil) ve vurgu düzeltmeleri', () => {
  const ctx = { console, Intl, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx);
  const { pocketParse, PHRASES } = vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'cep.js'), 'utf8') + '\n;({ pocketParse, PHRASES })', ctx);
  assert.equal(pocketParse('1.234,50'), 1234.5);
  assert.equal(pocketParse('12,5'), 12.5);
  assert.equal(pocketParse('12.5'), 12.5);
  assert.equal(pocketParse('100'), 100);
  assert.equal(pocketParse('1,234.50'), 1234.5);
  assert.equal(pocketParse('1,234,567.8'), 1234567.8);
  assert.equal(pocketParse('1.234.567,8'), 1234567.8);
  assert.equal(pocketParse('1,234'), 1.234);
  assert.ok(Number.isNaN(pocketParse('abc')) && Number.isNaN(pocketParse('')) && Number.isNaN(pocketParse('-5')));
  const say = (t, L) => PHRASES.find((p) => p.tr === t).say[L];
  assert.equal(say('Merhaba', 'en'), 'MEHR-hah-bah');
  assert.equal(say('Lütfen', 'de'), 'LÜT-fen');
  assert.equal(say('Teşekkür ederim', 'fr'), 'té-chèk-KUR é-dé-rime');
  assert.equal(say('İndirim var mı?', 'fr'), 'ine-di-rime VAR meu');
  assert.equal(say('Anlamadım', 'fr'), 'ane-LA-ma-deume');
});
