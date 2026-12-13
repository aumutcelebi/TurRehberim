'use strict';
/* Tur Rehberim — ek bileşenler: saat dilimi, katılımcı düzenleme, toplu ekleme, sorular, program kaydırma, yardımcı rehber, ana ekrana ekleme.
   app.js içindeki yardımcıları (h, api, button, card, muted, field…) kullanır; onlar çağrı anında hazırdır. */

// ---- Saat dilimi: "bugün" ve "şimdi" turun bulunduğu yere göre hesaplanır ----
let activeTz = '';
function tzNow(tz = activeTz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), hour: Number(p.hour) };
  } catch {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, minutes: d.getHours() * 60 + d.getMinutes(), hour: d.getHours() };
  }
}

// ---- Kalkış geri sayımı: buluşma saatine kalan süre (turun yerel saatiyle) ----
const DEP_WINDOW_AFTER = 30; // kalkıştan kaç dakika sonra kaybolur
let depBand = null; // { key, text, until }: sayfa içi uyarı, ekran yeniden çizilse de bir süre görünür kalır
const depSeen = new Set(); // yerel saklama yazılamasa da aynı uyarı tekrarlanmasın
/** Kalan dakika (kalkıştan sonra negatif); buluşma yoksa, bugüne ait değilse ya da kalkıştan 30 dk geçtiyse null. */
function departureLeft(tour, now = tzNow(tour.timezone || '')) {
  const m = tour.meeting;
  if (!m || !m.time || !m.date || m.date !== now.date) return null;
  const [H, M] = m.time.split(':').map(Number);
  const left = H * 60 + M - now.minutes;
  return left < -DEP_WINDOW_AFTER ? null : left;
}
/** Uyarı eşiği ilk kez aşıldıysa true (aynı buluşma kaydı = aynı updatedAt için bir daha true dönmez). */
function depFirstTime(meeting, threshold) {
  const key = `tr-dep-${meeting.updatedAt}-${threshold}`;
  if (depSeen.has(key)) return false;
  depSeen.add(key);
  try { if (localStorage.getItem(key)) return false; localStorage.setItem(key, '1'); } catch {}
  return true;
}
const DEP_EARLY_MIN = 7; // "10 dakika kaldı" uyarısı yalnızca 10–7 dk kala; daha geç açılırsa eşik sessizce işaretlenir
const DEP_LATE_MAX = 2; // "Kalkış saati geldi" uyarısı en geç kalkıştan 2 dk sonraya kadar; sonra sessizce işaretlenir
/** Eşik aşıldıysa uyarıyı bir kez tetikler (band durumu + titreşim). Tek ateşleme noktası: kart ve izleyici bunu çağırır.
    Uyarı yalnızca eşiğin hemen ardından gelir: uygulama 3 dk kala ya da kalkıştan çok sonra açılırsa yanlış/geç metin ve
    titreşim olmaz (geri sayım kartı zaten gerçek süreyi gösterir). */
function depCheck(tour) {
  const left = departureLeft(tour);
  if (left === null) return null;
  const m = tour.meeting;
  let fire = null;
  if (left <= 10 && depFirstTime(m, 10) && left >= DEP_EARLY_MIN) fire = 10;
  if (left <= 0 && depFirstTime(m, 0) && left >= -DEP_LATE_MAX) fire = 0;
  if (fire !== null) {
    depBand = { key: `${m.updatedAt}-${fire}`, text: fire === 0 ? 'Kalkış saati geldi!' : 'Kalkışa 10 dakika kaldı!', until: Date.now() + 120000 };
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
  }
  return left;
}
/** Uyarı bandı (yoksa null): tur ekranının her sekmesinde görünsün diye izleyici de kullanır. */
function depBandEl(tour, onDismiss) {
  const m = tour.meeting;
  if (!m || !depBand || !depBand.key.startsWith(m.updatedAt + '-') || Date.now() >= depBand.until) return null;
  return h('div', { class: 'depwarn', role: 'alert' }, h('b', {}, depBand.text), h('button', { class: 'link', type: 'button', onclick: () => { depBand = null; onDismiss(); } }, 'Tamam'));
}
/** Turist tur ekranı için izleyici: hangi sekmede olursa olsun 30 sn'de bir kontrol eder, bandı döndürülen kutuda gösterir. */
function DepartureWatcher(getTour) {
  const box = h('div', {});
  const tick = () => { const t = getTour(); if (!t) return; depCheck(t); box.replaceChildren(...[depBandEl(t, tick)].filter(Boolean)); };
  const timer = setInterval(tick, 30000);
  onLeave(() => clearInterval(timer));
  return { el: box, tick };
}
function DepartureCountdown(tour, { compact = false, band = true } = {}) {
  if (departureLeft(tour) === null) return null;
  const el = h('div', { class: 'card depcard' + (compact ? ' compact' : '') });
  let timer = null, wasConnected = false;
  const stop = () => { clearInterval(timer); timer = null; };
  const fill = () => {
    if (wasConnected && !el.isConnected) { stop(); return; } // ekran yeniden çizildi / terk edildi
    wasConnected = wasConnected || el.isConnected;
    const left = depCheck(tour);
    if (left === null) { el.hidden = true; stop(); return; }
    const m = tour.meeting;
    const txt = left <= 0 ? 'Kalkış saati geldi' : left >= 60 ? `${Math.floor(left / 60)} sa ${left % 60} dk kaldı` : `${left} dk kaldı`;
    el.replaceChildren(band ? depBandEl(tour, fill) : null,
      compact
        ? h('div', { class: 'row' }, h('b', {}, `🚌 ${m.time} · ${m.name}`), h('span', { class: 'pill' }, txt))
        : [h('span', { class: 'time' }, 'Kalkışa kalan süre'), h('div', { class: 'depleft' }, txt), h('div', { class: 'meetname' }, `${m.time} · ${m.name}`)]);
  };
  fill();
  timer = setInterval(fill, 30000);
  onLeave(stop);
  return el;
}

// ---- Katılımcı düzenleme (rehber ve acente) ----
function ParticipantEditor(p, { tourId, token, agency, onSaved, onCancel }) {
  const v = { phone: p.phone || '', room: p.room || '', group: p.group || '', note: p.note || '', request: p.request || '', paid: p.paid || '' };
  const inp = (k, ph, attrs = {}) => h('input', { ...attrs, placeholder: ph, value: v[k], oninput: (e) => (v[k] = e.target.value) });
  const err = h('p', { class: 'error' });
  return h('div', { class: 'itemform' },
    h('b', {}, p.name),
    h('div', { class: 'grid2' }, field('Telefon', inp('phone', '05xx…', { type: 'tel' })), field('Oda no', inp('room', 'ör. 204'))),
    h('div', { class: 'grid2' }, field('Grup / otobüs', inp('group', 'ör. Otobüs 1')), agency ? field('Ödenen tutar', inp('paid', '0', { inputmode: 'decimal' })) : field('Rehber notu', inp('note', 'ör. yaşlı, yavaş yürür'))),
    agency ? field('Not', inp('note', 'İç not')) : null,
    field('Özel talep', inp('request', 'ör. vejetaryen')), err,
    h('div', { class: 'grid2' },
      button('Kaydet', async () => {
        err.textContent = '';
        try {
          const r = await api(`/api/tours/${tourId}/participants/${p.id}`, { token, method: 'PUT', body: { ...v, ...(agency ? { paid: String(v.paid).replace(',', '.') } : { paid: undefined }) } });
          onSaved(r.participant);
        } catch (e) { err.textContent = e.message; }
      }, 'small'),
      button('Vazgeç', () => onCancel(), 'ghost small')));
}

// ---- Toplu katılımcı ekleme: listeyi yapıştır ----
function parseBulk(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const cols = (line.includes('\t') ? line.split('\t') : line.split(/[;|]/)).map((c) => c.trim());
    return { name: cols[0] || '', phone: cols[1] || '', room: cols[2] || '', group: cols[3] || '', request: cols[4] || '' };
  }).filter((r) => r.name && !/^(ad|ad soyad|isim|name)$/i.test(r.name));
}
function BulkAddBox({ tourId, token, onDone }) {
  const ta = h('textarea', { style: 'min-height:140px', placeholder: 'Her satıra bir kişi:\nAyşe Demir\nMehmet Yılmaz; 0533 111 22 33; 204; Otobüs 1; vejetaryen' });
  const info = h('p', { class: 'muted' });
  const out = h('div');
  ta.addEventListener('input', () => { const n = parseBulk(ta.value).length; info.textContent = n ? `${n} kişi algılandı` : ''; });
  return h('details', { class: 'card' }, h('summary', {}, '📋 Toplu ekle (listeyi yapıştır)'),
    h('div', { class: 'stack', style: 'margin-top:12px' },
      muted('Excel\'den kopyalayıp yapıştırabilirsiniz. Sütun sırası: Ad Soyad, Telefon, Oda, Grup, Özel talep. Yalnızca ad soyad zorunlu; elle yazarken sütunları noktalı virgülle ayırın.'),
      ta, info,
      button('Listeyi Ekle', async () => {
        const rows = parseBulk(ta.value);
        if (!rows.length) { out.replaceChildren(h('p', { class: 'error' }, 'Listede kişi bulunamadı.')); return; }
        try {
          const r = await api(`/api/tours/${tourId}/participants/bulk`, { token, body: { rows } });
          ta.value = ''; info.textContent = '';
          out.replaceChildren(h('p', { class: 'ok' }, `✓ ${r.added} kişi eklendi.`),
            r.skipped.length ? h('p', { class: 'muted' }, `Atlananlar (${r.skipped.length}): ` + r.skipped.map((x) => `${x.name} — ${x.reason}`).join('; ')) : null);
          onDone();
        } catch (e) { out.replaceChildren(h('p', { class: 'error' }, e.message)); }
      }, 'small'), out));
}

// ---- Programı kaydır ----
function ShiftBox(day, post, onDone) {
  let minutes = 30;
  const announce = h('input', { type: 'checkbox', checked: true });
  const msg = h('span', { class: 'muted' });
  return h('details', { class: 'card' }, h('summary', {}, '⏱️ Gecikme var mı? Kalan programı kaydır'),
    h('div', { class: 'stack', style: 'margin-top:12px' },
      muted('Bu günün tamamlanmamış aktivitelerinin saati topluca değişir.'),
      select([['15', '15 dk ertele'], ['30', '30 dk ertele'], ['45', '45 dk ertele'], ['60', '1 saat ertele'], ['-15', '15 dk öne al'], ['-30', '30 dk öne al']], '30', (v) => (minutes = Number(v))),
      h('label', { class: 'toggle' }, 'Katılımcılara duyuru olarak bildir', announce),
      button('Programı Kaydır', async () => {
        msg.textContent = '';
        try { const r = await post('/shift', { dayId: day.id, minutes, announce: announce.checked }); onDone(r.tour, r.moved); } catch (e) { msg.textContent = e.message; }
      }, 'secondary small'), msg));
}

// ---- Yardımcı rehber / tur lideri ----
function AssistantsBox(getTour, token, canManage, onChange) {
  const box = h('div', { class: 'stack' });
  const email = h('input', { type: 'email', placeholder: 'Yardımcı rehberin e-postası' });
  const err = h('p', { class: 'error' });
  const render = () => {
    const tour = getTour();
    box.replaceChildren(
      tour.assistants.length ? tour.assistants.map((a) => h('div', { class: 'participant' }, h('div', { class: 'pname' }, h('b', {}, a.name), h('span', { class: 'muted' }, 'Yardımcı rehber')),
        canManage ? h('button', { class: 'link danger', onclick: async () => { const r = await api(`/api/tours/${tour.id}/assistants/${a.id}`, { token, method: 'DELETE' }); onChange(r.tour); render(); } }, 'Çıkar') : null))
        : muted('Yardımcı rehber yok.'),
      canManage ? h('div', { class: 'copy' }, email, button('Ekle', async () => {
        err.textContent = '';
        try { const r = await api(`/api/tours/${tour.id}/assistants`, { token, body: { email: email.value } }); email.value = ''; onChange(r.tour); render(); } catch (e) { err.textContent = e.message; }
      }, 'secondary fit')) : null,
      canManage ? err : null);
  };
  render();
  return card(h('b', {}, '🧑‍🤝‍🧑 Yardımcı rehber / tur lideri'),
    muted('Eklediğiniz onaylı rehber bu turu kendi hesabında görür; yayın, yoklama, duyuru ve programı o da yönetebilir. Turu silemez.'), box);
}

// ---- Rehbere yazılı soru (turist) ----
function AskGuideCard(tourId, T, questions, drafts, reload) {
  const ta = h('textarea', { placeholder: 'Sorunuzu yazın; rehberiniz uygun olduğunda yanıtlar.', value: drafts.get('q') || '', oninput: (e) => drafts.set('q', e.target.value) });
  const err = h('p', { class: 'error' });
  return h('div', { class: 'card' }, h('h2', {}, '💬 Rehbere sor'), ta, err,
    button('Soruyu Gönder', async () => {
      err.textContent = '';
      if (!ta.value.trim()) return;
      try { await api(`/api/tours/${tourId}/questions`, { ...T, body: { text: ta.value } }); drafts.delete('q'); await reload(); } catch (e) { err.textContent = e.message; }
    }, 'secondary small'),
    questions.map((q) => h('div', { class: 'review' }, h('p', {}, h('b', {}, 'Siz: '), q.text),
      q.answer ? h('p', { class: 'answer' }, h('b', {}, 'Rehber: '), q.answer) : h('span', { class: 'muted' }, 'Yanıt bekleniyor…'))));
}

// ---- Sorular (rehber) ----
function GuideQuestions(post, onAnswered) {
  const el = h('div', { class: 'stack' });
  const drafts = new Map(), known = new Set();
  let sig = '';
  return {
    el,
    update(questions) {
      const s = JSON.stringify(questions.map((q) => [q.id, q.answer]));
      if (s === sig || el.contains(document.activeElement)) return;
      sig = s;
      if (questions.some((q) => !q.answer && !known.has(q.id))) attention();
      questions.forEach((q) => known.add(q.id));
      const open = questions.filter((q) => !q.answer), done = questions.filter((q) => q.answer);
      el.replaceChildren(
        open.length ? null : muted('Bekleyen soru yok. Katılımcılar "Günüm" ekranından yazılı soru sorabilir.'),
        open.map((q) => {
          const inp = h('input', { placeholder: 'Yanıtınız', value: drafts.get(q.id) || '', oninput: (e) => drafts.set(q.id, e.target.value) });
          const send = button('Yanıtla', async () => { if (!inp.value.trim()) return; await post(`/questions/${q.id}/answer`, { text: inp.value }); drafts.delete(q.id); sig = ''; onAnswered(); }, 'small fit');
          inp.addEventListener('keydown', (e) => e.key === 'Enter' && send.click());
          return h('div', { class: 'itemform' }, h('div', { class: 'row' }, h('b', {}, q.name), h('span', { class: 'muted' }, ago(q.at))), h('p', {}, q.text), h('div', { class: 'copy' }, inp, send));
        }),
        done.length ? h('details', {}, h('summary', {}, `Yanıtlananlar (${done.length})`),
          done.map((q) => h('div', { class: 'review' }, h('p', {}, h('b', {}, q.name + ': '), q.text), h('p', { class: 'answer' }, '↳ ' + q.answer)))) : null);
      return open.length;
    },
  };
}

// ---- Ana ekrana ekleme ipucu ----
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
function InstallHint() {
  let dismissed = false;
  try { dismissed = localStorage.getItem('tr-install') === '1'; } catch {}
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  if (dismissed || standalone) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const el = h('div', { class: 'card installhint' });
  const close = () => { try { localStorage.setItem('tr-install', '1'); } catch {} el.hidden = true; };
  el.append(h('b', {}, '📲 Uygulamayı ana ekranınıza ekleyin'),
    muted(ios ? 'Safari\'de alttaki Paylaş düğmesine, sonra "Ana Ekrana Ekle"ye dokunun. Böylece her seferinde bağlantı aramazsınız.'
      : installEvent ? 'Tek dokunuşla ana ekranınıza ekleyin; her seferinde bağlantı aramazsınız.'
        : 'Tarayıcı menüsünden (⋮) "Ana ekrana ekle"yi seçin. Böylece her seferinde bağlantı aramazsınız.'),
    h('div', { class: 'grid2' },
      installEvent ? button('Ana Ekrana Ekle', async () => { installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; close(); }, 'small') : h('span'),
      button('Kapat', close, 'ghost small')));
  return el;
}

// ---- Yapay zekâ seyahat asistanı (turist) ----
function AssistantChat({ tourId, T, msgs, getLoc, onBack }) {
  const list = h('div', { class: 'chat' });
  const ta = h('textarea', { placeholder: 'ör. 2 saat serbest zamanım var, nereleri gezebilirim?', style: 'min-height:60px' });
  const err = h('p', { class: 'error' });
  let busy = false;
  const bubble = (m) => { const b = h('div', { class: 'bubble ' + (m.role === 'user' ? 'me' : 'ai') }); b.textContent = m.content; return b; };
  const render = () => {
    list.replaceChildren(
      msgs.length ? null : h('div', { class: 'stack', style: 'gap:8px' }, muted('Tur programınızı, saati ve (izin verirseniz) konumunuzu dikkate alarak öneri verir. Örnek sorular:'),
        ['2 saat serbest zamanım var, yakında nereleri gezebilirim?', 'Bu şehirde ne yenir?', 'Bugün gezdiğimiz yerin hikâyesi nedir?'].map((q) => h('button', { class: 'chip', style: 'text-align:left', onclick: () => send(tx(q)) }, q))),
      msgs.map(bubble),
      busy ? h('div', { class: 'bubble ai' }, 'Yazıyor…') : null);
    list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  async function send(text) {
    text = (text || ta.value).trim();
    if (!text || busy) return;
    err.textContent = '';
    msgs.push({ role: 'user', content: text });
    ta.value = ''; busy = true; render();
    try {
      const loc = getLoc();
      const r = await api(`/api/tours/${tourId}/assistant`, { ...T, body: { messages: msgs, ...(loc ? { lat: loc.lat, lng: loc.lng } : {}) } });
      msgs.push({ role: 'assistant', content: r.answer });
    } catch (e) { msgs.pop(); ta.value = text; err.textContent = e.message; }
    busy = false; render();
  }
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  render();
  return h('div', { class: 'stack' },
    h('div', { class: 'row' }, h('h2', {}, '✨ Seyahat asistanı'), h('button', { class: 'link primary', onclick: onBack }, '‹ Günüm')),
    list, ta, err, button('Gönder', () => send()),
    msgs.length ? h('button', { class: 'link', onclick: () => { msgs.length = 0; render(); } }, 'Konuşmayı temizle') : null,
    muted('Sorularınız yanıt üretmek için OpenAI\'ye gönderilir; adınız gönderilmez, kişisel bilgi yazmayın. Yanıtlar hatalı olabilir: program ve saatler için rehberiniz esastır.'));
}

// ---- PDF'den tur taslağı (rehber / acente) ----
function PdfTourView(ctx = {}) {
  const token = ctx.token || session.token;
  if (ctx.agency) $app.classList.add('wide');
  const back = () => (ctx.back ? ctx.back(null) : show(GuideToursView));
  const file = h('input', { type: 'file', accept: 'application/pdf' });
  const msg = h('p', { class: 'muted' });
  const toDataUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Dosya okunamadı')); r.readAsDataURL(f); });
  $app.append(topbar("PDF'den Tur", { back }),
    h('div', { class: 'stack narrow' },
      h('h1', {}, "PDF'den tur oluştur"),
      muted('Acentenin gönderdiği program PDF\'ini yükleyin. Yapay zekâ günleri, saatleri, şehirleri ve aktiviteleri okuyup tur formunu doldurur; siz kontrol edip kaydedersiniz. Kaydetmeden önce hiçbir şey oluşturulmaz.'),
      field('Program dosyası (PDF, en fazla 8 MB)', file), msg,
      button('Programı Oku', async () => {
        const f = file.files[0];
        msg.className = 'error';
        if (!f) { msg.textContent = 'Bir PDF dosyası seçin.'; return; }
        if (f.size > 8e6) { msg.textContent = 'Dosya 8 MB\'den büyük.'; return; }
        msg.className = 'muted'; msg.textContent = 'Belge okunuyor… Bu 1-2 dakika sürebilir, sayfayı kapatmayın.';
        try {
          const r = await api('/api/ai/tour-from-pdf', { token, body: { file: await toDataUrl(f), filename: f.name } });
          show(TourFormView, null, { ...ctx, draft: r.draft, notes: r.notes });
        } catch (e) { msg.className = 'error'; msg.textContent = e.message; }
      }, 'big'),
      muted('Belge, okunması için OpenAI\'ye gönderilir. İçinde müşteri listesi gibi kişisel veri bulunan dosyaları yüklemeyin. Sonuç hatalı ya da eksik olabilir; saatleri ve tarihleri mutlaka kontrol edin.')));
}

// ================= Hesap silme (KVKK ve App Store kuralı: kullanıcı hesabını uygulamadan silebilmeli) =================
function DeleteAccountBox({ title, warn, onDelete }) {
  const pass = h('input', { type: 'password', placeholder: 'Şifreniz', autocomplete: 'current-password' });
  const err = h('p', { class: 'error' });
  return h('details', { class: 'dangerbox' }, h('summary', {}, title), muted(warn), field('Onaylamak için şifrenizi yazın', pass), err,
    button('Hesabımı Kalıcı Olarak Sil', async () => {
      err.textContent = '';
      if (!pass.value) { err.textContent = tx('Şifrenizi yazın.'); return; }
      if (!confirm(tx('Hesabınız kalıcı olarak silinecek. Bu işlem geri alınamaz. Emin misiniz?'))) return;
      try { await onDelete(pass.value); } catch (e) { err.textContent = e.message; }
    }, 'danger small'));
}

function DeleteTravelerBox(after) {
  return DeleteAccountBox({
    title: 'Pasaport hesabımı sil',
    warn: 'Hesabınız, e-posta adresiniz ve pasaport damgalarınız silinir. Katıldığınız turlardaki kaydınız rehberinizin listesinde kalır; onu tur ekranındaki "Turdan ayrıl ve verilerimi sil" ile silebilirsiniz.',
    onDelete: async (password) => { await api('/api/travelers/me', { method: 'DELETE', token: traveler.token, body: { password } }); setTraveler(null); after(); },
  });
}

function DeleteGuideBox() {
  return DeleteAccountBox({
    title: 'Rehber hesabımı sil',
    warn: 'Hesabınız, kokart bilgileriniz ve kendi oluşturduğunuz turlar (katılımcı listeleriyle birlikte) silinir. Bir acentenin size verdiği turlar acentede kalır, yalnızca sizin göreviniz kaldırılır.',
    onDelete: async (password) => { await api('/api/guides/me', { method: 'DELETE', token: session.token, body: { password } }); setSession(null); home(); },
  });
}

// ================= Ortak tur albümü =================
/** Görseli küçültür: en uzun kenar maxSide, JPEG ~0.8. Tuval yeniden kodladığı için EXIF (konum, cihaz) atılır.
    file: File/Blob ya da çözülmüş görsel (ImageBitmap / <img>). → { dataUrl, w, h } */
async function resizeImage(file, maxSide = 1600, quality = 0.8) {
  let src = file, close = null;
  if (file instanceof Blob) {
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); close = () => src.close?.(); }
    catch {
      // createImageBitmap yoksa ya da biçimi tanımıyorsa <img> ile dene
      const url = URL.createObjectURL(file);
      try {
        src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(tx('Fotoğraf okunamadı.'))); i.src = url; });
      } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
    }
  }
  try {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    if (!sw || !sh) throw new Error(tx('Fotoğraf okunamadı.'));
    const k = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * k)), hh = Math.max(1, Math.round(sh * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = hh;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); // saydam PNG'ler siyah olmasın
    g.drawImage(src, 0, 0, w, hh);
    return { dataUrl: c.toDataURL('image/jpeg', quality), w, h: hh };
  } finally { close?.(); }
}
const ALBUM_MAX_BYTES = 2.4e6; // sunucu sınırı 2,5 MB; base64 ¾ oranında
const dataUrlBytes = (u) => Math.floor((u.length - u.indexOf(',') - 1) * 3 / 4);

/** Yetki isteyen görseli indirir (<img> başlık gönderemez) → blob: adresi; olmazsa null */
async function authBlobUrl(path, token) {
  try {
    const r = await fetch(API_BASE + path, { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) return null;
    return URL.createObjectURL(await r.blob());
  } catch { return null; }
}

/**
 * Albüm bölümü (turist, rehber ve acente paneli). role: 'tourist' | 'guide' | 'agency'. token: oturum.
 * onTour(t): rehber albümü açıp kapatınca güncel tur. Dönen öğede refresh() ve dispose() vardır;
 * dispose blob adreslerini bırakır ve yenileme zamanlayıcısını durdurur (ekrandan çıkınca da kendiliğinden çağrılır).
 */
function AlbumSection(tour, { role = 'tourist', token, onTour } = {}) {
  const staff = role !== 'tourist';
  const base = `/api/tours/${tour.id}/photos`;
  const urls = new Map(); // "id/k" → blob: adresi
  let disposed = false, data = { photos: [], albumOpen: tour.albumOpen, consentNeeded: false, max: 0, count: 0 }, consented = false;
  const el = h('div', { class: 'stack album' });
  const grid = h('div', { class: 'albumgrid' });
  const msg = h('p', { class: 'muted' });
  const err = h('p', { class: 'error' });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const consentCb = h('input', { type: 'checkbox' });
  const consentBox = h('label', { class: 'consent albumconsent' }, consentCb, h('span', {}, 'Yüklediğin fotoğrafları bu turdaki herkes görür; istediğin zaman silebilirsin'));
  const head = h('div', { class: 'stack', style: 'gap:8px' });

  // Önizlemeler sırayla (en fazla 4 aynı anda) indirilir
  const queue = [];
  let running = 0;
  const pump = () => {
    while (running < 4 && queue.length && !disposed) {
      const [key, img] = queue.shift();
      running++;
      authBlobUrl(`${base}/${key}`, token).then((u) => {
        running--;
        if (disposed) { if (u) URL.revokeObjectURL(u); return; }
        if (u) { urls.set(key, u); img.src = u; }
        pump();
      });
    }
  };
  const thumb = (p) => {
    const img = h('img', { alt: p.byName, loading: 'lazy' });
    const key = `${p.id}/k`;
    if (urls.has(key)) img.src = urls.get(key); else { queue.push([key, img]); }
    return h('button', { class: 'albumthumb', type: 'button', 'data-id': p.id, title: p.byName, onclick: () => openPhoto(p) }, img,
      p.mine ? h('span', { class: 'albummine' }, 'Sen') : null);
  };

  function openPhoto(p) {
    const big = h('img', { alt: p.byName });
    const ov = h('div', { class: 'albumov', role: 'dialog' });
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    const key = `${p.id}/b`;
    big.src = urls.get(`${p.id}/k`) || '';
    if (urls.has(key)) big.src = urls.get(key);
    else authBlobUrl(`${base}/${key}`, token).then((u) => { if (!u) return; if (disposed) { URL.revokeObjectURL(u); return; } urls.set(key, u); big.src = u; });
    const delErr = h('p', { class: 'error' });
    ov.append(h('div', { class: 'albumbox' }, big,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, p.byName, ' · ', fmtDate(p.at.slice(0, 10)), ' ', hhmm(p.at)),
        h('button', { class: 'link', type: 'button', onclick: close }, 'Kapat')),
      p.canDelete ? button('Fotoğrafı sil', async () => {
        if (!confirm(tx('Bu fotoğraf silinsin mi?'))) return;
        try { await api(`${base}/${p.id}`, { token, method: 'DELETE' }); close(); forget(p.id); await refresh(); } catch (e) { delErr.textContent = e.message; }
      }, 'danger small') : null, delErr));
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.append(ov);
    onLeave(close);
  }
  const forget = (id) => { for (const s of ['k', 'b']) { const u = urls.get(`${id}/${s}`); if (u) { URL.revokeObjectURL(u); urls.delete(`${id}/${s}`); } } };

  async function upload(files) {
    err.textContent = '';
    if (!files.length) return;
    const needConsent = !staff && data.consentNeeded && !consented;
    if (needConsent && !consentCb.checked) { err.textContent = tx('Önce onay kutusunu işaretleyin.'); file.value = ''; return; }
    let done = 0;
    for (const f of files) {
      if (disposed) return;
      msg.replaceChildren(h('span', {}, 'Yükleniyor…'), ` ${done + 1}/${files.length}`);
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => f);
        let big = await resizeImage(bmp, 1600, 0.8);
        if (dataUrlBytes(big.dataUrl) > ALBUM_MAX_BYTES) big = await resizeImage(bmp, 1600, 0.6);
        const small = await resizeImage(bmp, 400, 0.7);
        bmp.close?.();
        await api(base, { token, body: { image: big.dataUrl, thumb: small.dataUrl, w: big.w, h: big.h, ...(needConsent ? { consent: true } : {}) } });
        consented = true; done++;
      } catch (e) { err.textContent = e.message; break; }
    }
    msg.textContent = '';
    file.value = '';
    await refresh();
  }
  file.addEventListener('change', () => upload([...file.files]));

  // Turist arşivi tur bitince (son günden SONRA, turun saat dilimindeki tarihe göre) ve albüm açıkken indirir; ekip her zaman
  const canZip = () => staff || Boolean(data.albumOpen && tour.endDate && tzNow(tour.timezone || '').date > tour.endDate);
  // iPhone uygulaması blob: adresini indiremez (Capacitor bu gezinmeyi iptal edip sisteme devreder): sunucudan kısa ömürlü,
  // tek kullanımlık bir bağlantı alınır ve sistem tarayıcısında (_blank) açılır. Bağlantı önceden alınır ki dokunuşta
  // window.open eşzamanlı çağrılsın (WKWebView kullanıcı hareketi dışındaki açılır pencereyi engelleyebilir).
  let zipLink = null; // { url, until }
  async function fetchZipLink() {
    const r = await api(base + '.zip/link', { token, method: 'POST' });
    return { url: new URL(srv(r.url), location.href).href, until: Date.now() + Math.max(0, (r.expiresIn || 0) - 30) * 1000 };
  }
  function prefetchZipLink() {
    if (!NATIVE || disposed || (zipLink && Date.now() < zipLink.until)) return;
    zipLink = { url: '', until: Infinity }; // istek sürüyor
    fetchZipLink().then((l) => { zipLink = disposed ? null : l; }, () => { zipLink = null; });
  }
  async function openZipInBrowser(b) {
    let l = zipLink && zipLink.url && Date.now() < zipLink.until ? zipLink : null;
    zipLink = null;
    try {
      if (!l) { b.disabled = true; l = await fetchZipLink(); }
      window.open(l.url, '_blank');
    } catch (e) { err.textContent = e.message; }
    b.disabled = false;
    prefetchZipLink();
  }
  async function downloadZip(b) {
    err.textContent = '';
    if (NATIVE) return openZipInBrowser(b);
    const t = b.textContent;
    b.disabled = true; b.textContent = tx('Albüm hazırlanıyor…');
    try {
      const r = await fetch(API_BASE + base + '.zip', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error(tx((await r.json().catch(() => ({}))).error || 'Bir hata oluştu'));
      const u = URL.createObjectURL(await r.blob());
      const a = h('a', { href: u, download: (tour.title || 'tur').replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' - albüm.zip' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch (e) { err.textContent = e.message; }
    b.disabled = false; b.textContent = t;
  }

  function render() {
    const open = data.albumOpen;
    head.replaceChildren(
      h('h2', {}, '📷 Albüm'),
      staff ? h('label', { class: 'toggle' }, 'Ortak albüm açık', h('input', { type: 'checkbox', checked: open, onchange: async (e) => {
        err.textContent = '';
        try { const r = await api(`/api/tours/${tour.id}`, { token, method: 'PUT', body: { albumOpen: e.target.checked } }); tour.albumOpen = r.tour.albumOpen; onTour?.(r.tour); await refresh(); }
        catch (x) { e.target.checked = !e.target.checked; err.textContent = x.message; }
      } })) : null,
      staff ? muted(open ? 'Turistler fotoğraf yükleyebilir ve birbirinin fotoğraflarını görür. Kapatınca yeni yükleme durur, turistler albümü göremez; siz görmeye ve silmeye devam edersiniz.'
        : 'Albüm kapalı: turistler fotoğraf yükleyemez ve albümü göremez. Açınca turist ekranında "📷 Albüm" sekmesi görünür.') : muted('Turdaki herkesin fotoğrafları. Fotoğraf yükleyin, büyütmek için dokunun.'),
      staff ? muted(`${data.count} / ${data.max} fotoğraf · Her fotoğrafı silebilirsiniz.`) : null,
      open && !staff && data.consentNeeded && !consented ? consentBox : null,
      open ? h('div', { class: 'grid2' }, button('📤 Fotoğraf yükle', () => { err.textContent = ''; file.click(); }, 'small'),
        canZip() && data.photos.length ? h('button', { class: 'btn secondary small', type: 'button', onclick: (e) => downloadZip(e.currentTarget) }, 'Albümü indir (.zip)') : h('span'))
        : (staff && data.photos.length ? h('button', { class: 'btn secondary small', type: 'button', onclick: (e) => downloadZip(e.currentTarget) }, 'Albümü indir (.zip)') : null),
      msg, err, file);
    if ((open ? canZip() : staff) && data.photos.length) prefetchZipLink();
    // Albümde olmayan fotoğrafların adreslerini bırak
    const ids = new Set(data.photos.map((p) => p.id));
    for (const k of [...urls.keys()]) if (!ids.has(k.split('/')[0])) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
    queue.length = 0;
    grid.replaceChildren(...(data.photos.length ? data.photos.map(thumb) : [muted(staff || open ? 'Henüz fotoğraf yok.' : '')]));
    pump();
  }
  let sig = '';
  async function refresh() {
    if (disposed) return;
    try {
      const d = await api(base, { token });
      if (disposed) return;
      const s = JSON.stringify(d);
      if (s === sig) return;
      sig = s; data = d;
      render();
    } catch (e) { err.textContent = e.message; }
  }
  function dispose() {
    disposed = true;
    clearInterval(timer);
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear(); queue.length = 0;
  }
  el.append(head, grid);
  render();
  // Başkalarının yeni fotoğrafları: görünürken 30 sn'de bir liste yenilenir (değişmediyse ekran çizilmez)
  const timer = setInterval(() => { if (el.isConnected && !el.closest('[hidden]') && document.visibilityState === 'visible') refresh(); }, 30000);
  onLeave(dispose);
  el.refresh = refresh;
  el.dispose = dispose;
  return el;
}

// ---- Hatıra kartı: tur sonunda paylaşılabilir/indirilebilir görsel (tarayıcıda canvas ile çizilir) ----
const MEMORY_W = 1080, MEMORY_H = 1350;
/** Tur son günündeyse ya da bittiyse (turun saat dilimine göre) kart gösterilir. */
function memoryCardDue(tour) {
  if (tour.phase === 'past') return true;
  return Boolean(tour.endDate && tzNow(tour.timezone || '').date >= tour.endDate);
}
/** Pasaporttaki ile aynı kural: tarihi gelmiş ya da aktivitesi tamamlanmış günlerin yerleri */
function memoryPlaces(tour) {
  const today = tzNow(tour.timezone || '').date;
  const locs = (tour.days || []).filter((d) => (d.date && d.date <= today) || d.items.some((i) => i.done)).map((d) => d.location).filter(Boolean);
  const countries = [];
  for (const l of locs) if ((l.cc || l.country) && !countries.some((c) => (c.cc || c.name) === (l.cc || l.country))) countries.push({ cc: l.cc, name: l.country || l.cc });
  return { countries, cities: [...new Set(locs.map((l) => l.city || l.name).filter(Boolean))] };
}
async function memoryLogo(tour) {
  const logo = tour.brand?.logo;
  if (!logo) return null;
  try {
    const r = await fetch(srv(logo));
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch { return null; }
}
/** Yuvarlak köşeli dikdörtgen yolu: ctx.roundRect yoksa (iOS 15 Safari) arcTo ile çizilir. */
function roundRectPath(ctx, x, y, w, hh, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') { ctx.roundRect(x, y, w, hh, r); return; }
  r = Math.max(0, Math.min(r, w / 2, hh / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, '…'); }
  return lines;
}
/** Çizim, sabit bölgelere göre planlanır: altta imza/rehber bölgesi, onun üstünde sayaç kutusu; akan içerik (başlık, tarih, bayrak,
    şehir) kalan yüksekliğe sığana dek küçültülür. Yerleşim ölçüleri döndürülür (test için). */
function drawMemoryCard(canvas, tour, logoBmp) {
  const ctx = canvas.getContext('2d'), W = MEMORY_W, H = MEMORY_H, lang = trLang();
  const FOOTER_TOP = H - 240, BOX_H = 170, BOX_TOP = FOOTER_TOP - 20 - BOX_H, FLOW_MAX = BOX_TOP - 24;
  const color = /^#[0-9a-f]{6}$/i.test(tour.brand?.color || '') ? tour.brand.color : '#1f3a68';
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, color); g.addColorStop(1, '#0b1733');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (const [x, y, r] of [[950, 160, 260], [80, 1180, 320], [880, 1050, 140]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const font = (px, w = 700) => (ctx.font = `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`);
  const dfmt = (v) => { try { return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(v + 'T12:00')); } catch { return v; } };
  const dates = [...new Set([tour.startDate, tour.endDate].filter(Boolean))].map(dfmt).join(' – ');
  const { countries, cities } = memoryPlaces(tour);
  // Akan içerik: draw=false iken yalnızca yüksekliği ölçer. k: yazı ölçeği, cl: en çok şehir satırı
  const flow = (k, cl, draw) => {
    const say = (t, y) => { if (draw) ctx.fillText(t, W / 2, y); };
    let y = 120;
    if (logoBmp) {
      const sc = Math.min(160 / logoBmp.height, 360 / logoBmp.width), lw = logoBmp.width * sc, lh = logoBmp.height * sc;
      if (draw) {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        roundRectPath(ctx, W / 2 - lw / 2 - 24, y - 12, lw + 48, lh + 24, 24); ctx.fill();
        ctx.drawImage(logoBmp, W / 2 - lw / 2, y, lw, lh);
      }
      y += lh + 60 * k + 10;
    } else y += 30;
    ctx.fillStyle = '#fff';
    font(34 * k, 600); if (draw) ctx.globalAlpha = 0.8;
    say(tx('🎴 Hatıra kartım').replace('🎴 ', '').toUpperCase(), y); ctx.globalAlpha = 1;
    y += 80 * k;
    font(78 * k, 800);
    for (const l of wrapLines(ctx, tour.title, W - 160, 3)) { say(l, y); y += 96 * k; }
    font(38 * k, 500); if (draw) ctx.globalAlpha = 0.9;
    say(dates, y + 6 * k); ctx.globalAlpha = 1; y += 70 * k;
    if (countries.length) {
      font(64 * k, 400); say(countries.slice(0, 8).map((c) => flag(c.cc)).join(' '), y); y += 56 * k;
      font(32 * k, 600);
      for (const l of wrapLines(ctx, countries.map((c) => c.name).join(' · '), W - 200, 2)) { say(l, y + 14 * k); y += 44 * k; }
      y += 14 * k;
    }
    if (cities.length && cl > 0) {
      font(38 * k, 700);
      for (const l of wrapLines(ctx, '🏙️ ' + cities.join(' · '), W - 200, cl)) { say(l, y); y += 54 * k; }
    }
    return y;
  };
  let k = 1, cl = 3;
  while (flow(k, cl, false) > FLOW_MAX && k > 0.5) k = Math.round((k - 0.05) * 100) / 100;
  while (flow(k, cl, false) > FLOW_MAX && cl > 0) cl--;
  const flowEnd = flow(k, cl, true);
  const done = (tour.days || []).reduce((n, d) => n + d.items.filter((i) => i.done).length, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; roundRectPath(ctx, W / 2 - 230, BOX_TOP, 460, BOX_H, 28); ctx.fill();
  ctx.fillStyle = '#fff'; font(84, 800); ctx.fillText(String(done), W / 2, BOX_TOP + 88);
  font(30, 500); ctx.fillText(tx('aktivite tamamlandı'), W / 2, BOX_TOP + 136);
  font(36, 600);
  if (tour.guideName) ctx.fillText(`${tx('Rehber')}: ${tour.guideName}`, W / 2, H - 190);
  font(30, 500); ctx.globalAlpha = 0.85;
  if (tour.agencyName) ctx.fillText(tour.agencyName, W / 2, H - 140);
  ctx.globalAlpha = 0.7; font(28, 600); ctx.fillText('Tur Rehberim', W / 2, H - 70); ctx.globalAlpha = 1;
  return { flowEnd, boxTop: BOX_TOP, boxBottom: BOX_TOP + BOX_H, footerTop: H - 190 - 36, scale: k, cityLines: cl };
}
// Kart tur başına bir kez kurulur; ekran yeniden çizilince aynı düğüm kullanılır (boş tuval, logo isteği, yeni blob adresi yok)
const memCards = new Map();
function MemoryCard(tour) {
  const { color, logo } = tour.brand || {};
  const done = (tour.days || []).reduce((n, d) => n + d.items.filter((i) => i.done).length, 0);
  const key = JSON.stringify([trLang(), done, color, logo, tour.title, tour.startDate, tour.endDate, tour.guideName, tour.agencyName, memoryPlaces(tour)]);
  const old = memCards.get(tour.id);
  if (old?.key === key) return old.el;
  old?.dispose();
  const canvas = h('canvas', { class: 'memcanvas', width: MEMORY_W, height: MEMORY_H });
  const dl = h('a', { class: 'btn small', download: 'hatira-karti.png', style: 'display:none;text-align:center;text-decoration:none' }, 'İndir');
  const share = h('button', { class: 'btn small secondary', style: 'display:none' }, 'Paylaş');
  // iPhone uygulamasında blob: indirme çalışmaz: paylaşım yoksa kart <img> olarak gösterilir, basılı tutup kaydedilir
  const saveImg = h('img', { class: 'memcanvas memimg', alt: tx('🎴 Hatıra kartım'), hidden: true });
  const saveHint = h('p', { class: 'muted', hidden: true }, 'Kaydetmek için görsele basılı tutun.');
  const el = h('div', { class: 'card memcard' }, h('h2', {}, '🎴 Hatıra kartım'), canvas, saveImg, saveHint, h('div', { class: 'grid2' }, dl, share));
  let url = '', gone = false;
  const dispose = () => { gone = true; if (url) { URL.revokeObjectURL(url); url = ''; } if (memCards.get(tour.id)?.dispose === dispose) memCards.delete(tour.id); };
  onLeave(dispose);
  (async () => {
    const lg = await memoryLogo(tour);
    if (gone) return;
    try { drawMemoryCard(canvas, tour, lg); } finally { lg?.close?.(); }
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (gone) return;
    if (!blob) throw new Error('toBlob boş döndü');
    const name = `${String(tour.title || 'tur').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'tur'}-hatira.png`;
    url = URL.createObjectURL(blob);
    const file = new File([blob], name, { type: 'image/png' });
    let canShare = false;
    try { canShare = Boolean(navigator.canShare?.({ files: [file] })); } catch {}
    if (canShare) {
      share.style.display = '';
      share.addEventListener('click', () => { navigator.share({ files: [file], title: tour.title }).catch(() => {}); });
    }
    if (!NATIVE) { dl.href = url; dl.download = name; dl.style.display = ''; }
    else if (!canShare) { saveImg.src = url; saveImg.hidden = false; saveHint.hidden = false; canvas.hidden = true; }
  })().catch((e) => {
    // Çizilemeyen (boş) kart gösterilmez
    console.warn('Hatıra kartı çizilemedi:', e);
    el.hidden = true;
  });
  memCards.set(tour.id, { key, el, dispose });
  return el;
}

// ---- Bildirimler (Web Push): turist ve rehber kartı ----
// Durumlar: native (uygulama: yakında), needsInstall (iPhone, ana ekrana eklenmemiş), unsupported/notReady (kart yok;
// rehber + localhost'ta kurulum uyarısı), denied, off, on. "Açık" bilgisi yalnızca telefonda hatırlanır
// (tr-push-<rol>-<turId|guide>) ve her seferinde gerçek abonelikle doğrulanır. Hiçbir adım hata fırlatmaz.
const b64uToBytes = (s) => {
  const raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(s).length / 4) * 4, '='));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
function PushCard(role, getTourId) {
  const el = h('div', { class: 'card pushcard' });
  el.hidden = true;
  const memKey = () => `tr-push-${role}-${role === 'guide' ? 'guide' : getTourId()}`;
  const remembered = () => { try { return localStorage.getItem(memKey()) === '1'; } catch { return false; } };
  const remember = (on) => { try { on ? localStorage.setItem(memKey(), '1') : localStorage.removeItem(memKey()); } catch {} };
  const lang = () => (role === 'guide' ? 'tr' : typeof trLang === 'function' ? trLang() : 'tr');
  const set = (...kids) => { kids = kids.filter(Boolean); el.replaceChildren(...kids); el.hidden = !kids.length; };
  const head = h('b', {}, '🔔 Bildirimler');
  const ua = navigator.userAgent || '';
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const standalone = () => Boolean(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
  const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let reg = null, errText = '';
  const err = () => (errText ? h('p', { class: 'error' }, errText) : null);

  const perm = () => { try { return Notification.permission; } catch { return 'default'; } };
  const getSub = async () => { try { return (await reg?.pushManager?.getSubscription()) || null; } catch { return null; } };
  /** Tarayıcıdaki abonelik şu anki sunucu anahtarıyla mı oluşturulmuş? (VAPID yeniden üretildiyse eski abonelik işe yaramaz.) Okunamazsa "aynı" sayılır. */
  const sameKey = (sub, key) => {
    try {
      const have = sub?.options?.applicationServerKey;
      if (!have || !key) return true;
      const a = new Uint8Array(have), b = b64uToBytes(key);
      return a.length === b.length && a.every((v, i) => v === b[i]);
    } catch { return true; }
  };
  /** Anahtarı uymayan aboneliği iptal eder; uygunsa olduğu gibi döndürür, değilse null. */
  const usable = async (sub, key) => {
    if (!sub || sameKey(sub, key)) return sub;
    try { await sub.unsubscribe(); } catch {}
    return null;
  };
  const register = (sub) => api('/api/push/subscribe', { token: session.token, body: { subscription: sub.toJSON(), lang: lang() } });

  async function enable() {
    errText = '';
    try {
      let p = perm();
      if (p === 'default') p = await Notification.requestPermission();
      if (p === 'denied') return render('denied');
      if (p !== 'granted') { errText = 'Bildirim izni verilmedi.'; return render('off'); }
      const { key } = await api('/api/push/key');
      const sub = (await usable(await getSub(), key)) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) }));
      await register(sub);
      remember(true);
      render('on');
    } catch (e) {
      errText = e?.status ? e.message : 'Bildirimler açılamadı. Tekrar deneyin.';
      render('off');
    }
  }
  async function disable() {
    errText = '';
    try {
      const sub = await getSub();
      if (sub) await api('/api/push/subscribe', { token: session.token, method: 'DELETE', body: { endpoint: sub.endpoint } });
      remember(false);
      render('off');
    } catch (e) {
      errText = e?.status ? e.message : 'Bildirimler kapatılamadı. Tekrar deneyin.';
      render('on');
    }
  }
  function render(state) {
    if (state === 'on') {
      return set(h('div', { class: 'row' }, h('b', { class: 'ok' }, '🔔 Bildirimler açık'), button('Bildirimleri kapat', disable, 'ghost small')), err());
    }
    if (state === 'denied') return set(head, muted('Bildirimler engellenmiş. Tarayıcı ayarlarından izin verin.'));
    set(head, muted(role === 'guide' ? 'Turistlerin soruları, "grubumu kaybettim" bildirimleri ve yoklama yanıtları telefonunuza gelsin.' : 'Rehberin duyuruları, yoklama ve kalkış hatırlatmaları telefonunuza gelsin.'),
      button('🔔 Bildirimleri aç', enable, 'small'), err());
  }

  (async () => {
    try {
      if (NATIVE) return set(head, muted('Uygulama bildirimleri yakında'));
      if (ios && !standalone() && !('PushManager' in window)) {
        return set(head, muted('iPhone\'da bildirim almak için uygulamayı önce ana ekrana ekleyin:'),
          h('ol', { class: 'pushsteps' }, h('li', {}, 'Safari\'de alttaki Paylaş düğmesine dokunun'), h('li', {}, '"Ana Ekrana Ekle"yi seçin'), h('li', {}, 'Uygulamayı ana ekrandan açıp bildirimleri açın')));
      }
      if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
      const { ready, key } = await api('/api/push/key');
      if (!ready) {
        if (role === 'guide' && isLocalHost) set(head, h('p', { class: 'error' }, 'Bildirimler için kurulumda e-posta girin'), h('a', { href: '/#kurulum' }, 'Kurulum sayfasını aç →'));
        return;
      }
      if (perm() === 'denied') return render('denied');
      reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 5000))]);
      if (!reg?.pushManager) return;
      const sub = await usable(await getSub(), key);
      if (sub && remembered()) {
        render('on');
        register(sub).catch(() => {}); // dil değiştiyse ya da sunucu kaydı silindiyse yenilenir
      } else {
        remember(false);
        render('off');
      }
    } catch { /* kart gizli kalır */ }
  })();
  return el;
}
