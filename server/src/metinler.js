// Bildirim metinleri. Turist metinleri beş dilde (tr/en/de/fr/es); rehber metinleri Türkçe okunur ama tablo eksiksiz tutulur.
// Eksik dil ya da anahtar tr'ye düşer. Metinlere PIN, telefon, oda numarası girmez: yalnızca {label}, {time}, {place}, {name}, {text} yer tutucuları.
const M = {
  rollcall: {
    tr: 'Yoklama: {label}', en: 'Roll call: {label}', de: 'Anwesenheitskontrolle: {label}',
    fr: 'Appel : {label}', es: 'Pase de lista: {label}',
  },
  departure: {
    tr: 'Buluşma {time} · {place} — 10 dakika kaldı',
    en: 'Meeting at {time} · {place} — 10 minutes left',
    de: 'Treffpunkt {place}, {time} Uhr — noch 10 Minuten',
    fr: 'Rendez-vous {time} · {place} — encore 10 minutes',
    es: 'Encuentro a las {time} · {place} — quedan 10 minutos',
  },
  alertGuide: {
    tr: '{name} grubu kaybetti', en: '{name} lost the group', de: '{name} hat die Gruppe verloren',
    fr: '{name} a perdu le groupe', es: '{name} ha perdido al grupo',
  },
  questionGuide: {
    tr: '{name}: {text}', en: '{name}: {text}', de: '{name}: {text}', fr: '{name} : {text}', es: '{name}: {text}',
  },
  // Gün özeti (turist metinleri beş dilde; yer ve etkinlik adları rehberin yazdığı gibi gelir)
  sumToday: {
    tr: 'Bugün: {text}', en: 'Today: {text}', de: 'Heute: {text}', fr: "Aujourd'hui : {text}", es: 'Hoy: {text}',
  },
  sumTomorrow: {
    tr: 'Yarın: {title}', en: 'Tomorrow: {title}', de: 'Morgen: {title}', fr: 'Demain : {title}', es: 'Mañana: {title}',
  },
  sumFirst: {
    tr: 'ilk program {time} {title}', en: 'first up at {time}: {title}', de: 'erster Programmpunkt um {time}: {title}',
    fr: 'première activité à {time} : {title}', es: 'primera actividad a las {time}: {title}',
  },
  sumFirstNoTime: {
    tr: 'ilk program {title}', en: 'first up: {title}', de: 'erster Programmpunkt: {title}',
    fr: 'première activité : {title}', es: 'primera actividad: {title}',
  },
  sumMeeting: {
    tr: 'Buluşma {time}, {place}', en: 'Meet at {time}, {place}', de: 'Treffpunkt {time} Uhr, {place}',
    fr: 'Rendez-vous {time}, {place}', es: 'Encuentro a las {time}, {place}',
  },
  sumPrep: {
    tr: 'Hazırlık: {text}', en: 'Get ready: {text}', de: 'Bitte denken Sie an: {text}', fr: 'À prévoir : {text}', es: 'No olvides: {text}',
  },
  sumEnd: {
    tr: "Turumuz bugün sona erdi — hatıra kartınız Günüm'de",
    en: 'Our tour ended today — your memory card is in My Day',
    de: 'Unsere Tour ist heute zu Ende gegangen — Ihre Erinnerungskarte finden Sie unter „Heute“',
    fr: "Notre circuit s’est terminé aujourd’hui — votre carte souvenir est dans « Aujourd'hui »",
    es: 'Nuestro tour terminó hoy — tu tarjeta de recuerdo está en «Mi día»',
  },
  prepDress: {
    tr: 'omuzları ve dizleri örten kıyafet; kadınlar için başörtüsü', en: 'clothes covering shoulders and knees; a headscarf for women',
    de: 'Kleidung, die Schultern und Knie bedeckt; Kopftuch für Frauen', fr: 'vêtements couvrant épaules et genoux ; foulard pour les femmes',
    es: 'ropa que cubra hombros y rodillas; pañuelo para las mujeres',
  },
  prepPassport: { tr: 'pasaport ve bagaj', en: 'passport and luggage', de: 'Reisepass und Gepäck', fr: 'passeport et bagages', es: 'pasaporte y equipaje' },
  prepShoes: { tr: 'rahat ayakkabı', en: 'comfortable shoes', de: 'bequeme Schuhe', fr: 'chaussures confortables', es: 'calzado cómodo' },
  prepUmbrella: { tr: 'şemsiye', en: 'umbrella', de: 'Regenschirm', fr: 'parapluie', es: 'paraguas' },
  prepCoat: { tr: 'kalın mont', en: 'a warm coat', de: 'warme Jacke', fr: 'manteau chaud', es: 'abrigo grueso' },
  prepHat: {
    tr: 'şapka, güneş kremi, su', en: 'hat, sunscreen, water', de: 'Hut, Sonnencreme, Wasser', fr: 'chapeau, crème solaire, eau', es: 'sombrero, protector solar, agua',
  },
  prepWind: { tr: 'rüzgârlık', en: 'windbreaker', de: 'Windjacke', fr: 'coupe-vent', es: 'cortavientos' },
  // Rehbere (Türkçe)
  sumHeadsUp: {
    tr: 'Akşam özeti 20:00\'de gidecek — önizle ya da kapat', en: 'The evening summary goes out at 20:00 — preview or turn it off',
    de: 'Die Abendzusammenfassung geht um 20:00 raus — Vorschau oder ausschalten', fr: 'Le résumé du soir part à 20h00 — aperçu ou désactivation',
    es: 'El resumen de la noche sale a las 20:00 — vista previa o desactivar',
  },
};
const KEYS = Object.keys(M);
/** t('de', 'rollcall', { label }) → metin; dil ya da anahtar eksikse tr, o da yoksa boş. */
function t(lang, key, vars = {}) {
  const row = M[key] || {};
  const s = row[lang] || row.tr || '';
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])));
}
module.exports = { t, KEYS, M };
