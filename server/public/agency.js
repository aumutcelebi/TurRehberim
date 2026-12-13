'use strict';
/* Tur Rehberim Business — acente paneli. app.js içindeki yardımcıları (h, api, button, card…) kullanır. */

const agencyStore = {
  get() { try { return JSON.parse(localStorage.getItem('tr-agency')); } catch { return null; } },
  set(a) { try { a ? localStorage.setItem('tr-agency', JSON.stringify(a)) : localStorage.removeItem('tr-agency'); } catch {} },
};
let agencySession = agencyStore.get();
function setAgencySession(a) { agencySession = a; agencyStore.set(a); }
const AT = () => ({ token: agencySession.token });

const money = (n, cur) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur || 'TRY', maximumFractionDigits: 2 }).format(n || 0);
const starTxt = (r) => (r && r.count ? `★ ${r.avg.toFixed(1)} (${r.count})` : '—');
const PHASE = { active: ['Aktif', 'ok'], upcoming: ['Gelecek', ''], past: ['Geçmiş', 'mutedpill'] };

function downloadCsv(name, rows) {
  // Excel'de formül olarak çalışabilecek hücreler (=, +, -, @ ile başlayan) metne çevrilir
  const esc = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) && isNaN(Number(t)) ? "'" + t : t).replace(/"/g, '""')}"`; };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

function table(headers, rows, onRow) {
  return h('div', { class: 'tblwrap' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
    h('tbody', {}, rows.map((r, i) => h('tr', { class: onRow ? 'clickable' : '', onclick: onRow ? () => onRow(i) : null }, r.map((c) => h('td', {}, c)))))));
}
const kpi = (value, label, icon) => h('div', { class: 'tile kpi' }, h('div', { class: 'tileicon' }, icon), h('div', { class: 'tilenum' }, value), h('div', { class: 'muted' }, label));

/** Ekstra tur yönetimi — rehberin tur sayfasında ve acente panelinde ortak */
function ExtrasManager(tourId, token, opts = {}) {
  const T = { token };
  const list = h('div', { class: 'stack' }, spinner());
  const f = { title: '', description: '', date: '', time: '', price: '', capacity: '' };
  const inp = (key, ph, attrs = {}) => h('input', { ...attrs, placeholder: ph, oninput: (e) => (f[key] = e.target.value) });
  const els = { title: inp('title', 'ör. Balon turu, Türk gecesi'), description: inp('description', 'Kısa açıklama (neler dahil?)'), date: inp('date', '', { type: 'date' }), time: inp('time', '', { type: 'time' }), price: inp('price', 'Kişi başı fiyat', { inputmode: 'decimal' }), capacity: inp('capacity', 'Kontenjan (boş: sınırsız)', { inputmode: 'numeric' }) };
  const err = h('p', { class: 'error' });
  let sig = '';
  const load = async (force) => {
    try {
      const { extras } = await api(`/api/tours/${tourId}/extras`, T);
      const s = JSON.stringify(extras);
      if (s === sig && !force) return;
      sig = s;
      list.replaceChildren(
        extras.length ? null : muted('Henüz ekstra tur eklenmedi. Ekleyince turistler "Günüm" ekranından katılmak istediklerini bildirir.'),
        extras.map((e) => card(
          h('div', { class: 'row' }, h('h2', {}, e.title), h('span', { class: 'pill' + (e.open ? '' : ' mutedpill') }, e.open ? 'KAYIT AÇIK' : 'KAPALI')),
          muted([e.date && fmtDate(e.date), e.time, money(e.price, e.currency) + ' / kişi', e.capacity ? `${e.reserved} / ${e.capacity} kişi` : `${e.reserved} kişi`].filter(Boolean).join(' · ')),
          e.description ? muted(e.description) : null,
          h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Tahsil edilen / beklenen'), h('b', {}, `${money(e.paidTotal, e.currency)} / ${money(e.expectedTotal, e.currency)}`)),
          e.reservations.length
            ? h('div', {}, e.reservations.map((r) => h('div', { class: 'participant' },
                h('div', { class: 'pname' }, h('b', {}, `${r.name} · ${r.count} kişi`), h('span', { class: 'muted' }, money(r.count * e.price, e.currency))),
                h('label', { class: 'toggle paid' }, 'Ödendi', h('input', { type: 'checkbox', checked: r.paid, onchange: async (ev) => {
                  await api(`/api/reservations/${r.id}/paid`, { ...T, body: { paid: ev.target.checked } }); load(true); opts.onChange?.();
                } })))))
            : muted('Henüz rezervasyon yok.'),
          h('div', { class: 'grid2' },
            button(e.open ? 'Kayıtları Kapat' : 'Kayıtları Aç', async () => { await api(`/api/extras/${e.id}`, { ...T, method: 'PUT', body: { open: !e.open } }); load(true); }, 'secondary small'),
            button('Sil', async () => {
              if (!confirm(`"${e.title}" ve rezervasyonları silinsin mi?`)) return;
              await api(`/api/extras/${e.id}`, { ...T, method: 'DELETE' }); load(true); opts.onChange?.();
            }, 'ghost small')))));
    } catch (e) { if (!sig) list.replaceChildren(h('p', { class: 'error' }, e.message)); }
  };
  load();
  // Liste ekrandan kalktıysa (başka ekrana geçildi) kendiliğinden durur
  const timer = setInterval(() => (list.isConnected ? load() : clearInterval(timer)), 8000);
  onLeave(() => clearInterval(timer));
  return h('div', { class: 'stack' }, list,
    h('details', { class: 'card' }, h('summary', {}, '+ Ekstra tur ekle'),
      h('div', { class: 'stack', style: 'margin-top:12px' }, els.title, els.description, h('div', { class: 'grid2' }, els.date, els.time), h('div', { class: 'grid2' }, els.price, els.capacity), err,
        muted('Ödeme şimdilik elden alınır; aldığınızda kişinin yanındaki "Ödendi" kutusunu işaretleyin.'),
        button('Ekstra Turu Yayınla', async () => {
          err.textContent = '';
          try {
            await api(`/api/tours/${tourId}/extras`, { ...T, body: { ...f, price: String(f.price).replace(',', '.') } });
            for (const k of Object.keys(f)) { f[k] = ''; els[k].value = ''; }
            load(true); opts.onChange?.();
          } catch (e) { err.textContent = e.message; }
        }, 'small'))));
}

// ================= Giriş / başvuru =================
function AgencyFields(a = {}) {
  const v = { name: a.name || '', contactName: a.contactName || '', phone: a.phone || '', tursabNo: a.tursabNo || '', taxNo: a.taxNo || '' };
  const inp = (k, ph) => h('input', { placeholder: ph, value: v[k], oninput: (e) => (v[k] = e.target.value) });
  return { values: () => v, nodes: [
    field('Acente adı *', inp('name', 'ör. Anadolu Turizm')), field('Yetkili kişi *', inp('contactName', 'Ad Soyad')),
    field('Telefon *', inp('phone', '0212 xxx xx xx')), field('TÜRSAB belge no *', inp('tursabNo', 'ör. A-1234')), field('Vergi no', inp('taxNo', 'İsteğe bağlı'))] };
}

function AgencyAuthView(mode = 'login') {
  const email = h('input', { type: 'email', placeholder: 'acente@mail.com', autocomplete: 'email' });
  const pass = h('input', { type: 'password', placeholder: 'En az 8 karakter', autocomplete: mode === 'login' ? 'current-password' : 'new-password' });
  const fields = mode === 'register' ? AgencyFields() : null;
  const consent = ConsentBox('Acente ve yetkili kişi bilgilerimin');
  const err = h('p', { class: 'error' });
  $app.append(
    topbar('Tur Rehberim Business', { back: () => { history.replaceState(null, '', location.pathname); home(); } }),
    h('h1', {}, mode === 'login' ? 'Acente Girişi' : 'Acente Başvurusu'),
    muted(mode === 'login' ? 'Turlarınızı, rehberlerinizi ve müşterilerinizi tek panelden yönetin.' : 'Bilgilerinizi gönderin; başvurunuz onaylandığında panel açılır.'),
    fields ? fields.nodes : null, field('E-posta *', email), field('Şifre *', pass), mode === 'register' ? consent.node : forgotNote(), err,
    button(mode === 'login' ? 'Giriş Yap' : 'Başvuruyu Gönder', async () => {
      err.textContent = '';
      if (mode === 'register' && !consent.checked) { err.textContent = 'Devam etmek için onay kutusunu işaretleyin.'; return; }
      try {
        const r = await api(mode === 'login' ? '/api/agencies/login' : '/api/agencies/register', { body: { email: email.value, password: pass.value, consent: true, ...(fields ? fields.values() : {}) } });
        setAgencySession({ token: r.token });
        show(AgencyView);
      } catch (e) { err.textContent = e.message; }
    }, 'big'),
    h('button', { class: 'btn ghost', onclick: () => show(AgencyAuthView, mode === 'login' ? 'register' : 'login') }, mode === 'login' ? 'Hesabınız yok mu? Başvurun' : 'Zaten hesabınız var mı? Giriş yapın'));
}

// ================= Panel =================
// Rehber bulma: aramada listelenmeyi seçmiş onaylı rehberler (iletişim bilgisi yok); davet kabul edilince görünür
function GuideFinder() {
  const from = h('input', { type: 'date' }), to = h('input', { type: 'date' });
  const lang = h('select', {}, h('option', { value: '' }, 'Her dil'), LANGS_ALL.map((l) => h('option', { value: l }, LANG_NAMES[l])));
  const region = h('input', { placeholder: 'Bölge (ör. Kapadokya)' });
  const out = h('div', { class: 'stack' }), msg = h('p', { class: 'error' });
  const search = async () => {
    msg.textContent = ''; out.replaceChildren(spinner());
    try {
      const q = new URLSearchParams({ from: from.value, to: to.value, lang: lang.value, region: region.value });
      const { guides } = await api('/api/agency/guide-search?' + q, AT());
      out.replaceChildren(...(guides.length ? guides.map((g) => card(
        h('div', { class: 'row' }, h('b', {}, g.name), h('span', { class: 'pill ' + (g.available ? 'ok' : 'mutedpill') }, g.available ? 'Müsait' : 'O tarihlerde meşgul')),
        muted([g.langCodes.map((c) => LANG_NAMES[c]).join(', '), g.languages].filter(Boolean).join(' · ') || 'Dil belirtilmemiş'),
        g.regions ? muted('📍 ' + g.regions) : null, g.bio ? h('p', {}, g.bio) : null,
        muted(`Kokart: ${g.kokartType || '—'} · Puan: ${starTxt(g.rating)}`),
        button('Davet et', async () => {
          try { await api('/api/agency/guides/invite-listed', { ...AT(), body: { guideId: g.guideId } }); alert('Davet gönderildi. Rehber kabul edince listenizde görünür.'); show(AgencyView, 'guides'); } catch (e) { alert(e.message); }
        }, 'small'))) : [muted('Bu ölçütlerde rehber bulunamadı.')]));
    } catch (e) { out.replaceChildren(); msg.textContent = e.message; }
  };
  return card(h('b', {}, '🔎 Rehber bul'), muted('Aramada listelenmeyi seçen onaylı rehberleri dil, bölge ve müsaitliğe göre bulun.'),
    h('div', { class: 'grid2' }, field('Başlangıç', from), field('Bitiş', to)), h('div', { class: 'grid2' }, field('Dil', lang), field('Bölge', region)),
    button('Ara', search, 'small'), msg, out);
}

const AGENCY_NAV = [['home', 'Özet'], ['live', 'Canlı'], ['tours', 'Turlar'], ['guides', 'Rehberler'], ['customers', 'Müşteriler'], ['suppliers', 'Tedarikçiler'], ['extras', 'Ekstra Turlar'], ['finance', 'Finans'], ['satisfaction', 'Memnuniyet'], ['reports', 'Raporlar'], ['brand', 'Kurumsal Kimlik'], ['staff', 'Kullanıcılar']];
// Çalışan rolüne göre görünmeyen bölümler (sunucu da ayrıca engeller)
const HIDDEN_FOR = { operations: ['finance', 'brand', 'staff'], finance: ['brand', 'staff'] };
const ROLE_LABEL = { operations: 'Operasyon', finance: 'Muhasebe' };
let agencyProfile = null, agencyStaff = null;
const canMoney = () => agencyStaff?.role !== 'operations';

async function AgencyView(section = 'home', arg) {
  if (!agencySession) return show(AgencyAuthView);
  const gen = viewGen;
  $app.classList.add('wide');
  const logout = h('button', { class: 'link', onclick: () => { setAgencySession(null); history.replaceState(null, '', location.pathname); home(); } }, 'Çıkış');
  const body = h('div', { class: 'stack' }, spinner());
  $app.append(topbar('Tur Rehberim Business', { right: logout }), body);
  try {
    ({ agency: agencyProfile, staff: agencyStaff } = await api('/api/agencies/me', AT()));
  } catch (e) {
    if (e.status === 401) { setAgencySession(null); return show(AgencyAuthView); }
    body.replaceChildren(h('p', { class: 'error' }, e.message)); return;
  }
  if (gen !== viewGen) return; // beklerken başka ekrana geçildi
  const a = agencyProfile;
  if (a.status !== 'approved') {
    $app.classList.remove('wide');
    if (a.status === 'pending') {
      body.replaceChildren(card(h('div', { class: 'bigicon' }, '⏳'), h('h2', {}, 'Başvurunuz inceleniyor'), muted(`${a.name} için TÜRSAB belge bilgileriniz kontrol ediliyor. Onaylandığında panel açılır.`)),
        button('Durumu Yenile', () => show(AgencyView), 'secondary'));
    } else {
      const fields = AgencyFields(a); const err = h('p', { class: 'error' });
      body.replaceChildren(card(h('h2', {}, 'Başvurunuz onaylanmadı'), a.reviewNote ? h('p', { class: 'error' }, a.reviewNote) : null), fields.nodes, err,
        button('Yeniden Gönder', async () => { try { await api('/api/agencies/me/application', { ...AT(), method: 'PUT', body: fields.values() }); show(AgencyView); } catch (e) { err.textContent = e.message; } }, 'big'));
    }
    return;
  }
  const nav = h('div', { class: 'chips nav' }, AGENCY_NAV.filter(([k]) => !(HIDDEN_FOR[agencyStaff?.role] || []).includes(k)).map(([k, l]) => h('button', { class: 'chip' + (k === section ? ' active' : ''), onclick: () => show(AgencyView, k) }, l)));
  const content = h('div', { class: 'stack' }, spinner());
  body.replaceChildren(
    h('div', { class: 'agencyhead' }, a.brand.logo ? h('img', { src: srv(a.brand.logo), alt: '' }) : h('div', { class: 'logoph' }, '🏢'), h('div', {}, h('h1', {}, a.name), muted(agencyStaff ? `${agencyStaff.name} · ${ROLE_LABEL[agencyStaff.role]}` : 'Acente yönetim paneli'))),
    nav, content);
  try {
    content.replaceChildren(await AGENCY_SECTIONS[section](arg));
  } catch (e) { content.replaceChildren(h('p', { class: 'error' }, e.message)); }
}

const AGENCY_SECTIONS = {
  // ---- Canlı operasyon ----
  async live() {
    const gen = viewGen;
    const box = h('div', { class: 'stack' }, spinner());
    const map = MiniMap();
    const mapCard = card(h('b', {}, 'Harita: rehberler ve kayıp bildirimleri'), map.el);
    let sig = '';
    const load = async () => {
      let r;
      try { r = await api('/api/agency/live', AT()); } catch { return; }
      const s = JSON.stringify(r.tours);
      if (s === sig) return;
      sig = s;
      const alerts = r.tours.flatMap((t) => t.alerts.map((a) => ({ ...a, tour: t.title })));
      const pts = [...r.tours.filter((t) => t.guideLocation).map((t) => ({ ...t.guideLocation, emoji: '🧑‍✈️', label: `${t.guideName} — ${t.title}` })),
        ...alerts.filter((a) => a.lat !== null).map((a) => ({ lat: a.lat, lng: a.lng, emoji: '🆘', label: `${a.name} — ${a.tour}` }))];
      mapCard.hidden = !pts.length;
      map.update(pts);
      box.replaceChildren(
        h('div', { class: 'tiles four' }, kpi(r.tours.length, 'sahadaki tur', '🧳'), kpi(r.tours.filter((t) => t.live).length, 'canlı anlatım', '🎙️'), kpi(r.tours.reduce((a, t) => a + t.activeNow, 0), 'uygulaması açık turist', '🟢'), kpi(alerts.length, 'açık kayıp bildirimi', '🆘')),
        alerts.map((a) => h('div', { class: 'card alertcard' }, h('h2', {}, `🆘 ${a.name} grubu kaybetti — ${a.tour}`),
          muted(`${hhmm(a.at)} · ${ago(a.at)} · ${a.seenAt ? 'rehber gördü' : 'rehber henüz görmedi'}`), a.lat !== null ? h('a', { href: mapUrl(a), target: '_blank', rel: 'noopener' }, '📍 Konumu haritada aç') : muted('Konum paylaşılmadı.'))),
        r.tours.length ? h('div', { class: 'cols2' }, r.tours.map((t) => h('div', { class: 'card clickable' + (t.live ? ' live' : ''), onclick: () => show(AgencyView, 'tour', t.id) },
          h('div', { class: 'row' }, h('h2', {}, t.title), t.live ? h('span', { class: 'badge' }, '● CANLI') : null),
          muted(`Rehber: ${t.guideName || 'atanmadı'}${t.day ? ` · ${t.day.title}${t.day.city ? ' · ' + t.day.city : ''}` : ''}`),
          h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Katılımcı'), h('b', {}, `${t.activeNow} aktif / ${t.participants}`)),
          t.day ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Program'), h('b', {}, `${t.day.done} / ${t.day.total} tamamlandı`)) : null,
          t.next ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Sıradaki'), h('b', {}, `${t.next.time ? t.next.time + ' · ' : ''}${t.next.title}`)) : null,
          t.meeting ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Buluşma noktası'), h('b', {}, `${t.meeting.time ? t.meeting.time + ' · ' : ''}${t.meeting.name}`)) : null,
          t.rollCall ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Yoklama açık'), h('b', { class: t.rollCall.ready < t.rollCall.total ? 'error' : 'ok' }, `${t.rollCall.ready} / ${t.rollCall.total} hazır`)) : null,
          h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Rehber konumu'), h('b', {}, t.guideLocation ? `paylaşılıyor · ${ago(t.guideLocation.at)}` : 'paylaşılmıyor')),
          t.openQuestions ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Yanıt bekleyen soru'), h('b', {}, String(t.openQuestions))) : null,
          t.lastAnnouncement ? muted(`📣 ${hhmm(t.lastAnnouncement.at)} · ${t.lastAnnouncement.text}`) : null)))
          : muted('Şu anda sahada tur yok. Tarihi bugünü kapsayan turlar burada canlı izlenir.'),
        muted(`Kendiliğinden yenilenir · son güncelleme ${hhmm(r.at)}`));
    };
    await load();
    if (gen !== viewGen) return h('div');
    const timer = setInterval(load, 8000);
    onLeave(() => clearInterval(timer));
    return h('div', { class: 'stack' }, box, mapCard);
  },

  // ---- Tedarikçiler ----
  async suppliers() {
    let { suppliers } = await api('/api/agency/suppliers', AT());
    const TYPE = { hotel: '🏨 Otel', restaurant: '🍽️ Restoran', other: '📦 Diğer' };
    const f = { type: 'hotel', name: '', phone: '', address: '', note: '' };
    const inp = (k, ph) => h('input', { placeholder: ph, oninput: (e) => (f[k] = e.target.value) });
    const els = [inp('name', 'Ad (ör. Göreme Kaya Otel)'), inp('phone', 'Telefon'), inp('address', 'Adres'), inp('note', 'Not (ör. anlaşmalı fiyat)')];
    const err = h('p', { class: 'error' });
    const box = h('div');
    const render = () => box.replaceChildren(suppliers.length ? table(['Tedarikçi', 'Tür', 'Telefon', 'Adres', 'Not', 'Puan', 'Kullanıldığı tur', ''],
      suppliers.map((x) => [h('b', {}, x.name), TYPE[x.type], x.phone || '—', x.address || '—', x.note || '—', starTxt(x.rating), String(x.tourCount),
        h('button', { class: 'link danger', onclick: async () => { if (!confirm(`"${x.name}" listeden silinsin mi? Geçmiş yorumlar silinmez.`)) return; ({ suppliers } = await api(`/api/agency/suppliers/${x.id}`, { ...AT(), method: 'DELETE' })); render(); } }, 'Sil')]))
      : muted('Henüz tedarikçi eklemediniz.'));
    render();
    return h('div', { class: 'stack' },
      muted('Çalıştığınız otel ve restoranları bir kez tanımlayın. Tur programında aktiviteye tedarikçi seçtiğinizde, farklı yazılsa bile tüm yorumlar aynı tedarikçide toplanır.'),
      box,
      card(h('b', {}, 'Tedarikçi ekle'), h('div', { class: 'grid4' }, select(Object.entries(TYPE), 'hotel', (v) => (f.type = v)), els[0], els[1], els[2]), els[3], err,
        button('Ekle', async () => { err.textContent = ''; try { ({ suppliers } = await api('/api/agency/suppliers', { ...AT(), body: f })); els.forEach((e) => (e.value = '')); Object.assign(f, { name: '', phone: '', address: '', note: '' }); render(); } catch (e) { err.textContent = e.message; } }, 'small')));
  },

  // ---- Kullanıcılar (çalışan hesapları) ----
  async staff() {
    let { staff } = await api('/api/agency/staff', AT());
    const f = { name: '', email: '', password: '', role: 'operations' };
    const inp = (k, ph, attrs = {}) => h('input', { ...attrs, placeholder: ph, oninput: (e) => (f[k] = e.target.value) });
    const els = [inp('name', 'Ad Soyad'), inp('email', 'E-posta', { type: 'email' }), inp('password', 'Geçici şifre (en az 8 karakter)', { type: 'password', autocomplete: 'new-password' })];
    const err = h('p', { class: 'error' });
    const box = h('div');
    const render = () => box.replaceChildren(staff.length ? table(['Kullanıcı', 'E-posta', 'Rol', '', ''],
      staff.map((u) => [h('b', {}, u.name), u.email,
        select(Object.entries(ROLE_LABEL), u.role, async (v) => { ({ staff } = await api(`/api/agency/staff/${u.id}`, { ...AT(), method: 'PUT', body: { role: v } })); render(); }),
        h('button', { class: 'link primary', onclick: async () => { const pw = prompt(`${u.name} için yeni şifre (en az 8 karakter):`); if (!pw) return; try { await api(`/api/agency/staff/${u.id}`, { ...AT(), method: 'PUT', body: { password: pw } }); alert('Şifre değiştirildi.'); } catch (e) { alert(e.message); } } }, 'Şifre değiştir'),
        h('button', { class: 'link danger', onclick: async () => { if (!confirm(`${u.name} kaldırılsın mı? Hemen çıkış yaptırılır.`)) return; ({ staff } = await api(`/api/agency/staff/${u.id}`, { ...AT(), method: 'DELETE' })); render(); } }, 'Kaldır')]))
      : muted('Henüz çalışan hesabı yok. Panele şu an yalnızca siz giriyorsunuz.'));
    render();
    return h('div', { class: 'stack narrow2' },
      muted('Çalışanlarınıza kendi girişlerini verin. Operasyon: turlar, rehberler, müşteriler, canlı takip; para bilgilerini görmez. Muhasebe: finans, tahsilat ve raporlar; tur ve müşteri bilgilerini değiştiremez.'),
      box,
      card(h('b', {}, 'Kullanıcı ekle'), h('div', { class: 'grid4' }, els[0], els[1], els[2], select(Object.entries(ROLE_LABEL), 'operations', (v) => (f.role = v))), err,
        button('Ekle', async () => { err.textContent = ''; try { ({ staff } = await api('/api/agency/staff', { ...AT(), body: f })); els.forEach((e) => (e.value = '')); Object.assign(f, { name: '', email: '', password: '' }); render(); } catch (e) { err.textContent = e.message; } }, 'small')));
  },

  // ---- Özet ----
  async home() {
    const r = await api('/api/agency/reports', AT());
    const t = r.totals, cur = r.currency;
    const live = r.tours.filter((x) => x.phase !== 'past').slice(0, 6);
    return h('div', { class: 'stack' },
      h('div', { class: 'tiles six' }, kpi(t.active, 'aktif tur', '🟢'), kpi(t.upcoming, 'gelecek tur', '📅'), kpi(t.past, 'geçmiş tur', '✅'), kpi(t.customers, 'müşteri', '👥'), kpi(t.guides, 'rehber', '🧑‍✈️'), kpi(t.rating.count ? t.rating.avg.toFixed(1) : '—', 'rehber puanı', '⭐')),
      canMoney() ? h('div', { class: 'tiles three' }, kpi(money(t.income, cur), 'gelir', '💰'), kpi(money(t.expense, cur), 'gider', '🧾'), kpi(money(t.net, cur), 'net', '📈')) : null,
      h('div', { class: 'row' }, h('h2', {}, 'Aktif ve yaklaşan turlar'), h('button', { class: 'btn small fit', onclick: () => show(TourFormView, null, agencyFormCtx()) }, '+ Yeni Tur')),
      live.length ? table(['Tur', 'Tarih', 'Rehber', 'Katılımcı', 'Durum'], live.map((x) => [h('b', {}, x.title), tourDates(x) || '—', x.guideName || h('span', { class: 'error' }, 'Atanmadı'), `${x.joined} / ${x.participants}`, h('span', { class: 'pill ' + PHASE[x.phase][1] }, PHASE[x.phase][0])]), (i) => show(AgencyView, 'tour', live[i].tourId))
        : muted('Henüz tur yok. İlk turunuzu oluşturun ve bir rehber görevlendirin.'));
  },

  // ---- Tur yönetimi ----
  async tours(filter = 'all') {
    const r = await api('/api/agency/reports', AT());
    const rows = r.tours.filter((x) => filter === 'all' || x.phase === filter);
    return h('div', { class: 'stack' },
      h('div', { class: 'row' },
        h('div', { class: 'chips' }, [['all', 'Tümü'], ['active', 'Aktif'], ['upcoming', 'Gelecek'], ['past', 'Geçmiş']].map(([k, l]) => h('button', { class: 'chip' + (filter === k ? ' active' : ''), onclick: () => show(AgencyView, 'tours', k) }, `${l} (${k === 'all' ? r.tours.length : r.tours.filter((x) => x.phase === k).length})`))),
        h('div', { class: 'copy' }, h('button', { class: 'btn ghost small fit', onclick: () => show(PdfTourView, agencyFormCtx()) }, "📄 PDF'den"), h('button', { class: 'btn small fit', onclick: () => show(TourFormView, null, agencyFormCtx()) }, '+ Yeni Tur'))),
      rows.length ? table(['Tur', 'Tarih', 'Rehber', 'Katılımcı', 'Program', 'Puan', 'Durum'],
        rows.map((x) => [h('b', {}, x.title), tourDates(x) || '—', x.guideName || h('span', { class: 'error' }, 'Atanmadı'), `${x.joined} / ${x.participants}`, `${x.done} / ${x.activities}`, starTxt(x.rating), h('span', { class: 'pill ' + PHASE[x.phase][1] }, PHASE[x.phase][0])]),
        (i) => show(AgencyView, 'tour', rows[i].tourId)) : muted('Bu listede tur yok.'));
  },

  // ---- Tek tur ----
  async tour(id) {
    let [{ tour }, { guides }, { participants }, { feedback }, rating, setup] = await Promise.all([
      api(`/api/tours/${id}`, AT()), api('/api/agency/guides', AT()), api(`/api/tours/${id}/participants`, AT()), api(`/api/tours/${id}/feedback`, AT()), api(`/api/tours/${id}/ratings`, AT()), api('/api/setup')]);
    const active = guides.filter((g) => g.status === 'active' && g.guide);
    const assignMsg = h('span', { class: 'ok' });
    const guideSel = select([['', '— Rehber atanmadı —'], ...active.map((g) => [g.guide.id, g.guide.name])], tour.guideId || '', async (v) => {
      try {
        const r = await api(`/api/tours/${id}`, { ...AT(), method: 'PUT', body: { guideId: v || null } });
        tour = r.tour;
        assignMsg.className = r.warnings?.length ? 'error' : 'ok';
        assignMsg.textContent = r.warnings?.length ? '⚠️ ' + r.warnings[0] : v ? '✓ Rehber görevlendirildi' : 'Rehber kaldırıldı';
      } catch (e) { assignMsg.className = 'error'; assignMsg.textContent = e.message; }
    });
    const joinUrl = `${setup.publicUrl || API_BASE || location.origin}/?kod=${tour.code}`;
    // Katılımcılar
    const pBox = h('div'), editBox = h('div');
    const pHead = h('h2', {});
    const cur = agencyProfile.currency;
    const reloadP = async () => { ({ participants } = await api(`/api/tours/${id}/participants`, AT())); renderP(); };
    const renderP = () => {
      pHead.textContent = `Katılımcılar (${participants.length})`;
      const paidTotal = participants.reduce((a, p) => a + (p.paid || 0), 0);
      saleLine.textContent = canMoney() && tour.price ? `Beklenen ${money(tour.price * participants.length, cur)} · tahsil edilen ${money(paidTotal, cur)} · kalan ${money(Math.max(0, tour.price * participants.length - paidTotal), cur)}` : '';
      pBox.replaceChildren(participants.length ? table(['Ad Soyad', 'Telefon', 'Oda', 'Grup', 'Özel talep', ...(canMoney() ? ['Ödenen'] : []), 'Durum', ''],
        participants.map((p) => [h('b', {}, p.name), p.phone || '—', p.room || '—', p.group || '—', [p.request, p.selfRequest && 'Turist: ' + p.selfRequest].filter(Boolean).join(' · ') || '—',
          ...(canMoney() ? [tour.price ? h('span', { class: (p.paid || 0) >= tour.price ? 'ok' : 'error' }, money(p.paid || 0, cur)) : money(p.paid || 0, cur)] : []),
          p.joined ? (p.active ? '🟢 Aktif' : 'Katıldı') : 'Henüz girmedi',
          h('button', { class: 'link primary', onclick: () => {
            editBox.replaceChildren(ParticipantEditor(p, { tourId: id, token: agencySession.token, agency: canMoney(), onSaved: (np) => { Object.assign(p, np); editBox.replaceChildren(); renderP(); }, onCancel: () => editBox.replaceChildren() }));
            editBox.scrollIntoView({ block: 'center' });
          } }, 'Düzenle')])) : muted('Henüz katılımcı yok. Müşteri listenizi aşağıdan ekleyebilir ya da katılım kodunu paylaşabilirsiniz.'));
    };
    // Satış: kişi başı tur fiyatı
    const saleLine = h('p', { class: 'muted' });
    const priceInp = h('input', { inputmode: 'decimal', placeholder: 'ör. 12500', value: tour.price || '' });
    const priceMsg = h('span', { class: 'ok' });
    const saleCard = canMoney() ? card(h('b', {}, `Kişi başı tur fiyatı (${cur})`),
      h('div', { class: 'copy' }, priceInp, button('Kaydet', async () => {
        const r = await api(`/api/tours/${id}`, { ...AT(), method: 'PUT', body: { price: String(priceInp.value).replace(',', '.') } });
        tour = r.tour; priceMsg.textContent = '✓ Kaydedildi'; renderP();
      }, 'secondary fit')), priceMsg, saleLine,
      muted('Her katılımcının ödediği tutarı listede "Düzenle" ile girin; finans ve raporlarda tur satışı olarak görünür.')) : null;
    renderP();
    const nf = { firstName: '', lastName: '', phone: '', request: '' };
    const ni = (k, ph) => h('input', { placeholder: ph, oninput: (e) => (nf[k] = e.target.value) });
    const nEls = [ni('firstName', 'Ad'), ni('lastName', 'Soyad'), ni('phone', 'Telefon'), ni('request', 'Özel talep')];
    const addErr = h('p', { class: 'error' });
    const album = AlbumSection(tour, { role: 'agency', token: agencySession.token, onTour: (t2) => { tour.albumOpen = t2.albumOpen; } });
    album.refresh();
    const fbRows = tour.days.flatMap((d) => d.items).filter((i) => feedback[i.id]).map((i) => [(TYPES[i.type] || TYPES.activity)[0] + ' ' + i.title, starTxt(feedback[i.id])]);
    return h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('div', {}, h('h2', {}, tour.title), muted(`${tourDates(tour) || 'Tarih belirtilmedi'} · ${tour.days.length} gün · Kod: ${tour.code}`)),
        h('button', { class: 'link', onclick: () => show(AgencyView, 'tours') }, '‹ Turlar')),
      h('div', { class: 'cols2' },
        card(h('b', {}, 'Görevli rehber'), active.length ? guideSel : muted('Önce "Rehberler" bölümünden bir rehber davet edin.'), assignMsg,
          muted('Rehber bu turu kendi uygulamasında görür; yayını, yoklamayı ve programı o yönetir.')),
        card(h('b', {}, 'Katılım bağlantısı'), h('div', { class: 'copy' }, h('input', { value: joinUrl, readonly: true }), h('button', { class: 'btn secondary', onclick: async (e) => { try { await navigator.clipboard.writeText(joinUrl); e.target.textContent = 'Kopyalandı'; } catch {} } }, 'Kopyala')),
          rating.count ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Genel tur puanı'), h('b', { class: 'stars' }, `★ ${rating.avg.toFixed(1)} · ${rating.count} kişi`)) : muted('Tur puanı son gün açılır.'))),
      saleCard, pHead, pBox, PrintMenu(() => ({ tour, participants, brand: agencyProfile?.brand })), editBox,
      h('details', { class: 'card' }, h('summary', {}, '+ Müşteri ekle'), h('div', { class: 'stack', style: 'margin-top:12px' }, h('div', { class: 'grid2' }, nEls[0], nEls[1]), h('div', { class: 'grid2' }, nEls[2], nEls[3]), addErr,
        button('Ekle', async () => { addErr.textContent = ''; try { const r = await api(`/api/tours/${id}/participants`, { ...AT(), body: nf }); participants.push(r.participant); nEls.forEach((x) => (x.value = '')); Object.keys(nf).forEach((k) => (nf[k] = '')); renderP(); } catch (e) { addErr.textContent = e.message; } }, 'small'))),
      BulkAddBox({ tourId: id, token: agencySession.token, onDone: reloadP }),
      AssistantsBox(() => tour, agencySession.token, true, (t2) => { tour = t2; }),
      h('div', { class: 'row' }, h('h2', {}, 'Program'), h('button', { class: 'link primary', onclick: () => show(TourFormView, tour, agencyFormCtx()) }, '✎ Turu düzenle')),
      OverviewProgram(tour),
      fbRows.length ? h('div', { class: 'stack' }, h('h2', {}, 'Aktivite değerlendirmeleri'), table(['Aktivite', 'Puan'], fbRows)) : null,
      h('h2', {}, 'Ekstra turlar'), ExtrasManager(id, agencySession.token),
      // Ortak albüm: acente açıp kapatır, her fotoğrafı görür ve siler, arşivi indirir
      card(album),
      h('div', { class: 'grid2' },
        button('⧉ Yeni tarihlerle kopyala', () => show(CopyTourView, tour, agencyFormCtx()), 'secondary'),
        button('Turu Sil', async () => { if (!confirm('Bu tur ve tüm katılımcıları silinecek. Emin misiniz?')) return; await api(`/api/tours/${id}`, { ...AT(), method: 'DELETE' }); show(AgencyView, 'tours'); }, 'ghost')));
  },

  // ---- Rehber yönetimi ----
  async guides() {
    const { guides } = await api('/api/agency/guides', AT());
    const email = h('input', { type: 'email', placeholder: 'rehber@mail.com' });
    const msg = h('p');
    return h('div', { class: 'stack' },
      card(h('b', {}, 'Rehber ekle'), muted('Rehberin Tur Rehberim hesabındaki e-posta adresini yazın. Rehber uygulamasında daveti kabul edince listenize eklenir ve tur görevlendirebilirsiniz.'),
        h('div', { class: 'copy' }, email, button('Davet Et', async () => {
          msg.className = 'error'; msg.textContent = '';
          try { const r = await api('/api/agency/guides', { ...AT(), body: { email: email.value } }); if (!r.registered) alert('Bu e-postayla kayıtlı bir rehber henüz yok. Rehber aynı e-postayla kayıt olduğunda daveti görecek.'); show(AgencyView, 'guides'); } catch (e) { msg.textContent = e.message; }
        }, 'fit')), msg),
      GuideFinder(),
      guides.length ? table(['Rehber', 'Durum', 'Diller', 'Telefon', 'Tur', 'Sizdeki puanı', 'Genel puanı', ''],
        guides.map((g) => [h('div', {}, h('b', {}, g.guide ? g.guide.name : '(kayıtlı değil)'), h('div', { class: 'muted' }, g.email || 'İletişim bilgisi davet kabul edilince görünür')),
          g.status === 'active' ? h('span', { class: 'pill ok' }, 'Aktif') : h('span', { class: 'pill mutedpill' }, 'Davet bekliyor'),
          g.guide?.languages || '—', g.guide?.phone || '—', String(g.tourCount), starTxt(g.rating), starTxt(g.overall),
          h('button', { class: 'link danger', onclick: async () => { if (!confirm('Rehber listenizden çıkarılsın mı? Atandığı turlar etkilenmez.')) return; await api(`/api/agency/guides/${g.linkId}`, { ...AT(), method: 'DELETE' }); show(AgencyView, 'guides'); } }, 'Çıkar')]))
        : muted('Henüz rehber eklemediniz.'),
      guides.some((g) => g.tours?.length) ? h('div', { class: 'stack' }, h('h2', {}, '📅 Rehber takvimi'), muted('Aktif ve yaklaşan görevler. Aynı tarihlere denk gelen görevler kırmızı işaretlenir.'),
        guides.filter((g) => g.guide && g.tours.length).map((g) => card(h('b', {}, g.guide.name),
          g.tours.map((t) => h('div', { class: 'inforow clickable', onclick: () => show(AgencyView, 'tour', t.id) },
            h('span', { class: t.conflict ? 'error' : '' }, (t.conflict ? '⚠️ ' : '') + t.title), h('b', { class: t.conflict ? 'error' : '' }, [t.startDate, t.endDate].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).map(fmtDate).join(' – ') || 'Tarihsiz')))))) : null);
  },

  // ---- Müşteri yönetimi ----
  async customers() {
    const { customers } = await api('/api/agency/customers', AT());
    const q = h('input', { placeholder: 'Ad, tur ya da telefon ara' });
    const box = h('div');
    const render = () => {
      const s = q.value.toLocaleLowerCase('tr');
      const rows = customers.filter((c) => !s || [c.name, c.tourTitle, c.phone, c.request].join(' ').toLocaleLowerCase('tr').includes(s));
      box.replaceChildren(rows.length ? table(['Müşteri', 'Tur', 'Telefon', 'Özel talep', 'Ekstra', 'Tur puanı', 'Durum'],
        rows.map((c) => [h('b', {}, c.name), c.tourTitle, c.phone ? h('a', { href: telHref(c.phone) }, c.phone) : '—', c.request || '—', c.extras ? String(c.extras) : '—', c.rating ? stars(c.rating) : '—', c.joined ? 'Katıldı' : 'Henüz girmedi']),
        (i) => show(AgencyView, 'tour', rows[i].tourId)) : muted('Kayıt bulunamadı.'));
    };
    q.addEventListener('input', render); render();
    const withReq = customers.filter((c) => c.request).length;
    return h('div', { class: 'stack' },
      h('div', { class: 'tiles three' }, kpi(customers.length, 'müşteri', '👥'), kpi(withReq, 'özel talep', '📝'), kpi(customers.filter((c) => c.hasAccount).length, 'pasaport hesabı', '🧭')),
      h('div', { class: 'copy' }, q, h('button', { class: 'btn secondary', onclick: () => downloadCsv('musteriler.csv', [['Müşteri', 'Tur', 'Tarih', 'Telefon', 'Özel talep', 'Durum'], ...customers.map((c) => [c.name, c.tourTitle, c.startDate, c.phone, c.request, c.joined ? 'Katıldı' : 'Girmedi'])]) }, 'CSV indir')),
      box, muted('Telefon ve özel talebi düzenlemek için müşterinin satırına tıklayıp tur sayfasını açın.'));
  },

  // ---- Ekstra turlar ----
  async extras(tourId) {
    const [{ extras }, { tours }] = await Promise.all([api('/api/agency/extras', AT()), api('/api/tours', AT())]);
    const cur = agencyProfile.currency;
    const paid = extras.reduce((a, e) => a + e.paidTotal, 0), expected = extras.reduce((a, e) => a + e.expectedTotal, 0);
    const sel = tourId || tours[0]?.id;
    return h('div', { class: 'stack' },
      h('div', { class: 'tiles three' }, kpi(extras.length, 'ekstra tur', '🎟️'), kpi(extras.reduce((a, e) => a + e.reserved, 0), 'rezervasyon (kişi)', '🙋'), kpi(`${money(paid, cur)}`, `tahsil edildi · ${money(expected - paid, cur)} bekliyor`, '💰')),
      extras.length ? table(['Ekstra tur', 'Tur', 'Tarih', 'Fiyat', 'Rezervasyon', 'Tahsilat'], extras.map((e) => [h('b', {}, e.title), e.tourTitle, [e.date && fmtDate(e.date), e.time].filter(Boolean).join(' ') || '—', money(e.price, e.currency), e.capacity ? `${e.reserved} / ${e.capacity}` : String(e.reserved), `${money(e.paidTotal, e.currency)} / ${money(e.expectedTotal, e.currency)}`]), (i) => show(AgencyView, 'extras', extras[i].tourId)) : null,
      tours.length ? h('div', { class: 'stack' }, h('h2', {}, 'Tur seçip yönetin'),
        select(tours.map((t) => [t.id, t.title]), sel, (v) => show(AgencyView, 'extras', v)), ExtrasManager(sel, agencySession.token))
        : muted('Ekstra tur eklemek için önce bir tur oluşturun.'));
  },

  // ---- Finans ----
  async finance() {
    let fin = await api('/api/agency/finance', AT());
    const { tours } = await api('/api/tours', AT());
    const box = h('div', { class: 'stack' });
    const f = { kind: 'expense', tourId: '', category: '', amount: '', date: todayStr(), description: '' };
    const catBox = h('div');
    const renderCat = () => { f.category = fin.categories[f.kind][0]; catBox.replaceChildren(select(fin.categories[f.kind].map((c) => [c, c]), f.category, (v) => (f.category = v))); };
    renderCat();
    const amount = h('input', { placeholder: 'Tutar', inputmode: 'decimal', oninput: (e) => (f.amount = e.target.value) });
    const desc = h('input', { placeholder: 'Açıklama (ör. 2 gece otel, 20 oda)', oninput: (e) => (f.description = e.target.value) });
    const err = h('p', { class: 'error' });
    const render = () => {
      const c = fin.currency, t = fin.totals;
      box.replaceChildren(
        h('div', { class: 'tiles four' }, kpi(money(t.sales + t.income + t.extraPaid, c), 'toplam gelir', '💰'), kpi(money(t.expense, c), 'toplam gider', '🧾'), kpi(money(t.net, c), 'net', '📈'), kpi(money(t.salesPending + t.extraPending, c), 'bekleyen alacak', '⏳')),
        h('h2', {}, 'Tur bazında'),
        fin.tours.length ? table(['Tur', 'Tur satışı (tahsil)', 'Tur satışı (kalan)', 'Diğer gelir', 'Ekstra tur (tahsil)', 'Ekstra tur (bekleyen)', 'Gider', 'Net'], fin.tours.map((x) => [h('div', {}, h('b', {}, x.title), x.price ? h('div', { class: 'muted' }, `${x.people} kişi × ${money(x.price, c)}`) : null), money(x.sales, c), money(x.salesPending, c), money(x.income, c), money(x.extraPaid, c), money(x.extraPending, c), money(x.expense, c), h('b', { class: x.net < 0 ? 'error' : 'ok' }, money(x.net, c))])) : muted('Henüz tur yok.'),
        h('div', { class: 'row' }, h('h2', {}, 'Kayıtlar'), h('button', { class: 'btn secondary small fit', onclick: () => downloadCsv('finans.csv', [['Tarih', 'Tür', 'Tur', 'Kategori', 'Açıklama', 'Tutar', 'Para birimi'], ...fin.entries.map((e) => [e.date, e.kind === 'income' ? 'Gelir' : 'Gider', e.tourTitle, e.category, e.description, e.amount, c])]) }, 'CSV indir')),
        fin.entries.length ? table(['Tarih', 'Tür', 'Tur', 'Kategori', 'Açıklama', 'Tutar', ''], fin.entries.map((e) => [fmtDate(e.date), e.kind === 'income' ? h('span', { class: 'ok' }, 'Gelir') : h('span', { class: 'error' }, 'Gider'), e.tourTitle, e.category, e.description || '—', h('b', {}, money(e.amount, c)),
          h('button', { class: 'link danger', onclick: async () => { fin = await api(`/api/agency/finance/${e.id}`, { ...AT(), method: 'DELETE' }); render(); } }, 'Sil')])) : muted('Henüz kayıt yok. Ekstra turlardan tahsil edilen tutarlar gelire kendiliğinden eklenir.'));
    };
    render();
    return h('div', { class: 'stack' }, box,
      card(h('b', {}, 'Gelir / gider ekle'),
        h('div', { class: 'grid4' }, select([['expense', 'Gider'], ['income', 'Gelir']], f.kind, (v) => { f.kind = v; renderCat(); }),
          select([['', 'Genel (tura bağlı değil)'], ...tours.map((t) => [t.id, t.title])], '', (v) => (f.tourId = v)), catBox, amount),
        h('div', { class: 'grid2' }, h('input', { type: 'date', value: f.date, oninput: (e) => (f.date = e.target.value) }), desc), err,
        button('Kaydet', async () => { err.textContent = ''; try { fin = await api('/api/agency/finance', { ...AT(), body: { ...f, amount: String(f.amount).replace(',', '.') } }); amount.value = desc.value = ''; f.amount = f.description = ''; render(); } catch (e) { err.textContent = e.message; } }, 'small')),
      muted(`Tutarlar ${fin.currency} olarak tutulur; para birimini "Kurumsal Kimlik" bölümünden değiştirebilirsiniz.`));
  },

  // ---- Memnuniyet ----
  async satisfaction() {
    const s = await api('/api/agency/satisfaction', AT());
    const group = (title, icon, arr, empty) => h('div', { class: 'stack' }, h('h2', {}, `${icon} ${title}`),
      arr.length ? arr.map((g) => h('details', { class: 'card' },
        h('summary', {}, h('b', {}, g.name || g.title), h('span', { class: 'stars', style: 'float:right' }, `★ ${g.avg.toFixed(1)} · ${g.count} değerlendirme`)),
        g.list.map((r) => h('div', { class: 'review' }, h('div', { class: 'row' }, h('b', {}, r.name), h('span', { class: 'stars' }, stars(r.rating))), r.comment ? h('p', {}, r.comment) : null, muted(`${r.tourTitle} · ${fmtDateTime(r.createdAt)}`)))))
        : muted(empty));
    return h('div', { class: 'stack' },
      h('div', { class: 'tiles four' }, kpi(s.overall.count ? s.overall.avg.toFixed(1) : '—', `genel tur puanı (${s.overall.count})`, '⭐'), kpi(s.guides.length, 'puanlanan rehber', '🧑‍✈️'), kpi(s.hotels.length, 'puanlanan otel', '🏨'), kpi(s.restaurants.length, 'puanlanan restoran', '🍽️')),
      h('div', { class: 'cols2' },
        group('Rehberler', '🧑‍✈️', s.guides, 'Henüz tur değerlendirmesi yok. Katılımcılar turun son günü genel puan verir.'),
        group('Oteller', '🏨', s.hotels, 'Programdaki "Konaklama" türündeki aktivitelere gelen yorumlar burada toplanır.')),
      h('div', { class: 'cols2' },
        group('Restoranlar', '🍽️', s.restaurants, 'Programdaki "Yemek" türündeki aktivitelere gelen yorumlar burada toplanır.'),
        group('Aktiviteler ve gezilen yerler', '📍', s.activities, 'Henüz aktivite yorumu yok.')));
  },

  // ---- Raporlama ----
  async reports() {
    const r = await api('/api/agency/reports', AT());
    const c = r.currency, showMoney = canMoney();
    const range = { from: '', to: '' };
    const box = h('div', { class: 'stack' });
    const inRange = (x, from, to) => (!from && !to) || (x.startDate && (!from || x.startDate >= from) && (!to || x.startDate <= to));
    const sumOf = (rows) => {
      const rated = rows.filter((x) => x.rating.count);
      const n = rated.reduce((a, x) => a + x.rating.count, 0);
      return { tours: rows.length, customers: rows.reduce((a, x) => a + x.participants, 0), income: rows.reduce((a, x) => a + (x.income || 0), 0), expense: rows.reduce((a, x) => a + (x.expense || 0), 0), net: rows.reduce((a, x) => a + (x.net || 0), 0),
        rating: n ? rated.reduce((a, x) => a + x.rating.avg * x.rating.count, 0) / n : null };
    };
    const shift = (d, days) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };
    const render = () => {
      const rows = r.tours.filter((x) => inRange(x, range.from, range.to));
      const cur = sumOf(rows);
      // Karşılaştırma: seçilen aralıkla aynı uzunluktaki bir önceki dönem
      let prev = null, prevLabel = '';
      if (range.from && range.to && range.to >= range.from) {
        const len = Math.round((new Date(range.to) - new Date(range.from)) / 864e5) + 1;
        const pf = shift(range.from, -len), pt = shift(range.from, -1);
        prev = sumOf(r.tours.filter((x) => inRange(x, pf, pt)));
        prevLabel = `${fmtDate(pf)} – ${fmtDate(pt)}`;
      }
      const delta = (a, b, fmt) => (prev ? h('div', { class: 'muted' }, `önceki dönem: ${fmt(b)}`) : null);
      const tile = (value, label, icon, prevVal, fmt = String) => h('div', { class: 'tile kpi' }, h('div', { class: 'tileicon' }, icon), h('div', { class: 'tilenum' }, fmt(value)), h('div', { class: 'muted' }, label), prev ? delta(value, prevVal, fmt) : null);
      const max = Math.max(1, ...rows.map((x) => Math.abs(x.net || 0)));
      box.replaceChildren(
        h('div', { class: 'tiles four' }, tile(cur.tours, 'tur', '🧳', prev?.tours), tile(cur.customers, 'müşteri', '👥', prev?.customers),
          tile(cur.rating, 'tur puanı', '⭐', prev?.rating, (v) => (v ? v.toFixed(1) : '—')), showMoney ? tile(cur.net, 'net', '📈', prev?.net, (v) => money(v, c)) : null),
        prev ? muted(`Karşılaştırılan önceki dönem: ${prevLabel} (başlangıç tarihi bu aralıkta olan turlar).`) : null,
        rows.length ? table(['Tur', 'Rehber', 'Katılım', 'Program', 'Tur puanı', 'Aktivite puanı', 'Ekstra', ...(showMoney ? ['Gelir', 'Gider', 'Net'] : [])],
          rows.map((x) => [h('div', {}, h('b', {}, x.title), h('div', { class: 'muted' }, tourDates(x) || '—')), x.guideName || '—',
            `${x.joined} / ${x.participants}` + (x.participants ? ` (%${Math.round((x.joined / x.participants) * 100)})` : ''),
            `${x.done} / ${x.activities}`, starTxt(x.rating), starTxt(x.feedback), String(x.extraReservations),
            ...(showMoney ? [money(x.income, c), money(x.expense, c), h('b', { class: x.net < 0 ? 'error' : 'ok' }, money(x.net, c))] : [])]),
          (i) => show(AgencyView, 'tour', rows[i].tourId)) : muted(range.from || range.to ? 'Bu tarih aralığında başlayan tur yok.' : 'Rapor için henüz tur yok.'),
        rows.length && showMoney ? h('div', { class: 'stack' }, h('h2', {}, 'Tur başına net sonuç'),
          card(rows.map((x) => h('div', { class: 'barrow' }, h('span', { class: 'barlabel' }, x.title), h('div', { class: 'bar' }, h('div', { class: x.net < 0 ? 'neg' : '', style: `width:${(Math.abs(x.net) / max) * 100}%` })), h('b', { class: 'barval' }, money(x.net, c)))))) : null,
        h('button', { class: 'btn secondary small fit', onclick: () => downloadCsv('tur-raporu.csv', [['Tur', 'Rehber', 'Başlangıç', 'Bitiş', 'Gün', 'Katılımcı', 'Uygulamaya giren', 'Aktivite', 'Tamamlanan', 'Tur puanı', 'Puan sayısı', 'Aktivite puanı', 'Ekstra rezervasyon', ...(showMoney ? ['Gelir', 'Gider', 'Net'] : [])],
          ...rows.map((x) => [x.title, x.guideName, x.startDate, x.endDate, x.days, x.participants, x.joined, x.activities, x.done, x.rating.avg?.toFixed(2) || '', x.rating.count, x.feedback.avg?.toFixed(2) || '', x.extraReservations, ...(showMoney ? [x.income, x.expense, x.net] : [])])]) }, 'CSV indir (seçili aralık)'),
        muted('Katılım: uygulamaya giren / listedeki kişi. Program: tamamlandı işaretlenen / toplam aktivite. Tarih filtresi turun başlangıç tarihine bakar.'));
    };
    const dateInp = (k) => h('input', { type: 'date', oninput: (e) => { range[k] = e.target.value; render(); } });
    const fromEl = dateInp('from'), toEl = dateInp('to');
    const preset = (label, from, to) => h('button', { class: 'chip', onclick: () => { range.from = fromEl.value = from; range.to = toEl.value = to; render(); } }, label);
    const today = todayStr(), y = today.slice(0, 4), m = today.slice(0, 7);
    render();
    return h('div', { class: 'stack' }, h('h2', {}, 'Tur bazlı analiz'),
      h('div', { class: 'grid4' }, field('Başlangıç', fromEl), field('Bitiş', toEl)),
      h('div', { class: 'chips' }, preset('Tümü', '', ''), preset('Bu ay', m + '-01', shift(shift(m + '-01', 32).slice(0, 7) + '-01', -1)), preset('Son 90 gün', shift(today, -89), today), preset('Bu yıl', y + '-01-01', y + '-12-31')),
      box);
  },

  // ---- Kurumsal kimlik ----
  async brand() {
    const a = agencyProfile;
    let color = a.brand.color || '#12265a', logoData;
    const preview = h('div', { class: 'brandpreview' });
    const renderPreview = (src) => { preview.style.background = color; preview.replaceChildren(src ? h('img', { src, alt: '' }) : h('span', { class: 'logoph' }, '🏢'), h('div', {}, h('div', { class: 'hello1' }, a.name), h('div', { class: 'hello3' }, 'Turistler turlarınızda bu başlığı görür'))); };
    renderPreview(a.brand.logo);
    const colorInp = h('input', { type: 'color', value: color, oninput: (e) => { color = e.target.value; renderPreview(logoData || a.brand.logo); } });
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: async () => { if (file.files[0]) { logoData = await logoToDataUrl(file.files[0]); renderPreview(logoData); } } });
    let currency = a.currency;
    const msg = h('p');
    return h('div', { class: 'stack narrow' },
      h('h2', {}, 'Kurumsal kimlik'), muted('Logonuz ve renginiz, acentenize ait turlarda turistlerin ekranında görünür.'), preview,
      field('Logo (PNG ya da JPG)', file), field('Ana renk', colorInp),
      field('Para birimi (finans ve ekstra turlar)', select([['TRY', 'Türk lirası (₺)'], ['EUR', 'Euro (€)'], ['USD', 'ABD doları ($)'], ['GBP', 'İngiliz sterlini (£)']], currency, (v) => (currency = v))),
      msg,
      h('div', { class: 'grid2' },
        button('Kaydet', async () => { msg.className = 'error'; msg.textContent = ''; try { ({ agency: agencyProfile } = await api('/api/agencies/me/brand', { ...AT(), method: 'PUT', body: { color, currency, logo: logoData } })); msg.className = 'ok'; msg.textContent = '✓ Kaydedildi'; } catch (e) { msg.textContent = e.message; } }),
        a.brand.logo ? button('Logoyu kaldır', async () => { ({ agency: agencyProfile } = await api('/api/agencies/me/brand', { ...AT(), method: 'PUT', body: { logo: null } })); show(AgencyView, 'brand'); }, 'ghost') : h('span')));
  },
};

// Logoyu küçültüp PNG olarak hazırlar (saydamlık korunur)
function logoToDataUrl(file, max = 400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Logo okunamadı'));
    img.src = url;
  });
}

// Tur formu ve kopyalama ekranı acente adına çalışırken kullanılan bağlam
function agencyFormCtx() {
  return {
    token: agencySession.token, agency: true,
    back: (tour) => (tour ? show(AgencyView, 'tour', tour.id) : show(AgencyView, 'tours')),
    done: (tour) => show(AgencyView, 'tour', tour.id),
  };
}
