// Tur Rehberim — yazdırılabilir listeler (oda, grup/otobüs, otel). Rehber ve acente ekranlarında kullanılır (Türkçe).
// Sayfa DOM ile kurulur (innerHTML yok). Yeni pencere açılamazsa aynı sayfada tam ekran katman gösterilir. iPhone uygulamasında
// (NATIVE) pencere de window.print() de çalışmaz: doğrudan katman açılır, Yazdır yerine kısa ipucu ve (varsa) Paylaş düğmesi gelir.
// Telefon yalnızca grup listesinde; rehber notu ve kişisel kod hiçbir listede yer almaz.
const PRINT_KINDS = { rooms: 'Oda listesi', groups: 'Grup / otobüs listesi', hotel: 'Otele gönderilecek liste' };
const PRINT_CSS = `
@page { size: A4; margin: 15mm; }
* { box-sizing: border-box; }
body.printdoc, .printov .printdoc { font: 12pt/1.4 -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #000; background: #fff; margin: 0; padding: 0; }
.printdoc { max-width: 190mm; margin: 0 auto; padding: 12px; }
.printdoc .phead { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 14px; }
.printdoc .phead img { max-height: 18mm; max-width: 45mm; object-fit: contain; }
.printdoc h1 { font-size: 18pt; margin: 0 0 2px; }
.printdoc .psub { font-size: 11pt; margin: 0; }
.printdoc .pgroup { page-break-inside: avoid; break-inside: avoid; margin: 0 0 14px; }
.printdoc h2 { font-size: 13pt; margin: 0 0 4px; }
.printdoc table { width: 100%; border-collapse: collapse; font-size: 11pt; }
.printdoc th, .printdoc td { border: 1px solid #000; padding: 5px 7px; text-align: left; vertical-align: top; }
.printdoc th { background: #eee; }
.printdoc td.sig { width: 45mm; height: 11mm; }
.printdoc tr { page-break-inside: avoid; break-inside: avoid; }
.printbar { position: sticky; top: 0; display: flex; gap: 8px; justify-content: flex-end; padding: 8px 12px; background: #f3f3f3; border-bottom: 1px solid #ccc; font-family: sans-serif; }
.printbar button { font-size: 14px; padding: 8px 14px; }
.printbar .printhint { flex: 1; margin: 0; align-self: center; font-size: 13px; color: #333; }
@media print { .printbar { display: none !important; } }
`;
const PRINT_OVERLAY_CSS = `
.printov { position: fixed; inset: 0; z-index: 99999; background: #fff; overflow: auto; -webkit-overflow-scrolling: touch; }
@media print { body > *:not(.printov) { display: none !important; } .printov { position: static; overflow: visible; } }
`;

const printNative = () => typeof NATIVE !== 'undefined' && NATIVE;

function printSortRoom(a, b) { return String(a).localeCompare(String(b), 'tr', { numeric: true }); }

// Katılımcıları başlığa göre gruplar; boş başlık en sona ("emptyLabel" altında) gider
function printGroupBy(list, key, emptyLabel, titleOf) {
  const m = new Map();
  for (const p of list) { const k = String(p[key] || '').trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  const keys = [...m.keys()].filter(Boolean).sort(printSortRoom);
  const out = keys.map((k) => ({ title: titleOf(k), people: m.get(k) }));
  if (m.has('')) out.push({ title: emptyLabel, people: m.get('') });
  for (const g of out) g.people.sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr'));
  return out;
}
const printReq = (p) => [p.request, p.selfRequest && 'Turist: ' + p.selfRequest].filter(Boolean).join(' · ');

// Liste sayfasının içeriğini verilen belgede (doc) kurar ve bir <div class="printdoc"> döndürür
function buildPrintDoc(doc, kind, tour, participants, brand) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const table = (heads, rows) => {
    const t = el('table'), tr = el('tr');
    heads.forEach((x) => tr.append(el('th', '', x)));
    t.append(el('thead')); t.firstChild.append(tr);
    const tb = el('tbody');
    rows.forEach((r) => { const row = el('tr'); r.forEach((c) => { if (c && c.nodeType) row.append(c); else row.append(el('td', '', c)); }); tb.append(row); });
    t.append(tb); return t;
  };
  const root = el('div', 'printdoc');
  const head = el('div', 'phead');
  const logo = brand?.logo || tour.brand?.logo;
  if (logo) {
    const img = el('img'); img.alt = '';
    const u = typeof srv === 'function' ? srv(logo) : logo;
    img.src = /^\//.test(u) ? location.origin + u : u;
    head.append(img);
  }
  const tt = el('div');
  tt.append(el('h1', '', tour.title));
  const dates = typeof tourDates === 'function' ? tourDates(tour) : '';
  tt.append(el('p', 'psub', [PRINT_KINDS[kind], dates, 'Yazdırma: ' + new Date().toLocaleDateString('tr-TR')].filter(Boolean).join(' · ')));
  head.append(tt); root.append(head);
  const list = participants || [];
  if (!list.length) root.append(el('p', '', 'Listelenecek katılımcı yok.'));
  if (kind === 'rooms') {
    for (const g of printGroupBy(list, 'room', 'Odası belirtilmemiş', (k) => 'Oda ' + k)) {
      const sec = el('section', 'pgroup'); sec.append(el('h2', '', g.title));
      sec.append(table(['Ad Soyad', 'Özel talepler'], g.people.map((p) => [p.name, printReq(p) || '—'])));
      root.append(sec);
    }
  } else if (kind === 'groups') {
    for (const g of printGroupBy(list, 'group', 'Grupsuz', (k) => k)) {
      const sec = el('section', 'pgroup'); sec.append(el('h2', '', g.title));
      sec.append(table(['Ad Soyad', 'Telefon', 'İmza'], g.people.map((p) => [p.name, p.phone || '—', el('td', 'sig')])));
      root.append(sec);
    }
  } else {
    const sec = el('section', 'pgroup');
    const sorted = [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr'));
    sec.append(table(['Ad Soyad', 'Oda', 'Özel talepler'], sorted.map((p) => [p.name, p.room || '—', printReq(p) || '—'])));
    root.append(sec);
  }
  return root;
}

// kind: 'rooms' | 'groups' | 'hotel'. Yeni pencerede açar; açılamazsa aynı sayfada tam ekran katman gösterir.
function printList(kind, tour, participants, brand) {
  if (!PRINT_KINDS[kind]) return;
  let w = null;
  if (!printNative()) try { w = window.open('', '_blank'); } catch { w = null; }
  if (w && w.document) {
    const d = w.document;
    d.title = `${tour.title} — ${PRINT_KINDS[kind]}`;
    d.documentElement.lang = 'tr';
    const st = d.createElement('style'); st.textContent = PRINT_CSS; d.head.append(st);
    const bar = d.createElement('div'); bar.className = 'printbar';
    const pb = d.createElement('button'); pb.textContent = '🖨️ Yazdır'; pb.onclick = () => w.print();
    bar.append(pb);
    d.body.className = 'printdoc'; d.body.replaceChildren(bar, buildPrintDoc(d, kind, tour, participants, brand));
    return;
  }
  // Pencere açılamadı (iPhone uygulaması / açılır pencere engeli): sayfa içi katman
  if (!document.getElementById('print-ov-css')) { const st = document.createElement('style'); st.id = 'print-ov-css'; st.textContent = PRINT_CSS + PRINT_OVERLAY_CSS; document.head.append(st); }
  document.querySelector('.printov')?.remove();
  const ov = document.createElement('div'); ov.className = 'printov';
  const bar = document.createElement('div'); bar.className = 'printbar';
  const doc = buildPrintDoc(document, kind, tour, participants, brand);
  const btn = (text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; return b; };
  if (printNative()) {
    // Uygulamanın web görünümü window.print()'i yok sayar: liste metin olarak paylaşılabilir
    const hint = document.createElement('p'); hint.className = 'printhint';
    hint.textContent = 'Uygulamada yazdırılamıyor. Listeyi Paylaş ile gönderebilir ya da yazdırmak için web sürümünden açabilirsiniz.';
    bar.append(hint);
    if (navigator.share) bar.append(btn('📤 Paylaş', () => navigator.share({ title: `${tour.title} — ${PRINT_KINDS[kind]}`, text: doc.innerText }).catch(() => {})));
  } else bar.append(btn('🖨️ Yazdır', () => window.print()));
  bar.append(btn('✕ Kapat', () => ov.remove()));
  ov.append(bar, doc);
  document.body.append(ov);
}

// "🖨️ Yazdır" açılır menüsü. getData: () => ({ tour, participants, brand })
function PrintMenu(getData) {
  const det = h('details', { class: 'card' }, h('summary', {}, '🖨️ Yazdır'));
  det.append(h('div', { class: 'stack', style: 'margin-top:10px' },
    Object.entries(PRINT_KINDS).map(([k, label]) => h('button', { class: 'btn secondary', type: 'button', 'data-print': k, onclick: () => { const d = getData(); printList(k, d.tour, d.participants, d.brand); det.open = false; } }, label)),
    h('p', { class: 'muted' }, printNative()
      ? 'Liste uygulamada açılır; Paylaş ile gönderebilirsiniz. Yazdırmak ya da PDF almak için web sürümünü kullanın. Otel listesinde telefon ve notlar yer almaz.'
      : 'Açılan sayfada Yazdır → "PDF olarak kaydet" ile dosya alabilirsiniz. Otel listesinde telefon ve notlar yer almaz.')));
  return det;
}
