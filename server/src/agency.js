// Tur Rehberim Business — acente hesabı, rehber bağlantıları, ekstra tur satışı, finans, memnuniyet ve raporlar.
module.exports = function registerAgency(ctx) {
  const { app, store, auth, wrap, httpError, str, norm, num, newId, sign, bcrypt, requireApproved, toPublicTour, ratingsOf, localDate, getTour, fs, path, liveGuideLocation, lastSeen, ACTIVE_MS, tourToday, guideConflicts, LANGS, nameKey, limiter } = ctx;
  const db = () => store.db;
  const LOGO_DIR = path.join(store.dir, 'logos');
  const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP'];
  const now = () => new Date().toISOString();

  const agencyPublic = (a) => ({
    id: a.id, name: a.name, contactName: a.contactName, email: a.email, phone: a.phone, tursabNo: a.tursabNo, taxNo: a.taxNo || '',
    status: a.status, reviewNote: a.reviewNote || '', createdAt: a.createdAt, submittedAt: a.submittedAt || a.createdAt,
    currency: a.currency || 'TRY',
    brand: { color: a.brand?.color || '', logo: a.brand?.logoAt ? `/api/agencies/${a.id}/logo?v=${a.brand.logoAt}` : '' },
  });

  function applyApplication(a, body) {
    const name = str(body.name, 160), contactName = str(body.contactName, 120), phone = str(body.phone, 40), tursabNo = str(body.tursabNo, 40);
    if (!name || !contactName || !phone || !tursabNo) throw httpError(400, 'Acente adı, yetkili kişi, telefon ve TÜRSAB belge numarası gerekli');
    Object.assign(a, { name, contactName, phone, tursabNo, taxNo: str(body.taxNo, 40) });
  }

  const emailTaken = (email) => db().agencies.some((x) => x.email === email || (x.staff || []).some((u) => u.email === email));

  // ---------- Hesap ----------
  app.post('/api/agencies/register', wrap(async (req, res) => {
    const { email, password } = ctx.readCredentials(req.body);
    if (emailTaken(email)) throw httpError(409, 'Bu e-posta zaten kayıtlı');
    const a = { id: newId(), email, status: 'pending', currency: 'TRY', brand: {}, createdAt: now(), submittedAt: now(), ...ctx.requireConsent(req.body) };
    applyApplication(a, req.body);
    ctx.registerGuard(req);
    a.passwordHash = await bcrypt.hash(password, 10);
    if (emailTaken(email)) throw httpError(409, 'Bu e-posta zaten kayıtlı'); // özetleme sırasında aynı e-postayla kayıt tamamlanmış olabilir
    db().agencies.push(a);
    store.save();
    res.status(201).json({ token: sign({ role: 'agency', sub: a.id, pv: ctx.pvOf(a) }), agency: agencyPublic(a) });
  }));

  app.post('/api/agencies/login', wrap(async (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    let a = db().agencies.find((x) => x.email === email), staff = null;
    if (!a) for (const x of db().agencies) { staff = (x.staff || []).find((u) => u.email === email); if (staff) { a = x; break; } }
    const guard = ctx.loginGuard(req, email);
    if (!(await ctx.checkPassword(staff || a, req.body.password))) { guard.fail(); throw httpError(401, 'E-posta veya şifre hatalı'); }
    guard.ok();
    res.json({ token: sign({ role: 'agency', sub: a.id, pv: ctx.pvOf(staff || a), ...(staff ? { staffId: staff.id } : {}) }), agency: agencyPublic(a) });
  }));

  const staffPublic = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
  app.get('/api/agencies/me', auth('agency'), (req, res) => res.json({ agency: agencyPublic(req.agency), staff: req.staff ? staffPublic(req.staff) : null }));

  // ---------- Çalışan hesapları (yalnızca acente sahibi yönetir) ----------
  const STAFF_ROLES = ['operations', 'finance'];
  const ownerOnly = (req) => { if (req.staff) throw httpError(403, 'Bunu yalnızca acente sahibi yapabilir'); };

  app.get('/api/agency/staff', auth('agency'), (req, res) => { ownerOnly(req); res.json({ staff: (req.agency.staff || []).map(staffPublic) }); });

  app.post('/api/agency/staff', auth('agency'), requireApproved, wrap(async (req, res) => {
    ownerOnly(req);
    const name = str(req.body.name, 120), email = str(req.body.email, 200).toLowerCase(), password = String(req.body.password || '');
    if (!name) throw httpError(400, 'Kullanıcının adını yazın');
    ctx.readCredentials({ email, password });
    if (!STAFF_ROLES.includes(req.body.role)) throw httpError(400, 'Rol seçin');
    if (emailTaken(email)) throw httpError(409, 'Bu e-posta başka bir acente hesabında kullanılıyor');
    const passwordHash = await bcrypt.hash(password, 10);
    if (emailTaken(email)) throw httpError(409, 'Bu e-posta başka bir acente hesabında kullanılıyor');
    req.agency.staff = [...(req.agency.staff || []), { id: newId(), name, email, role: req.body.role, passwordHash, createdAt: now() }];
    store.save();
    res.status(201).json({ staff: req.agency.staff.map(staffPublic) });
  }));

  app.put('/api/agency/staff/:sid', auth('agency'), wrap(async (req, res) => {
    ownerOnly(req);
    const u = (req.agency.staff || []).find((x) => x.id === req.params.sid);
    if (!u) throw httpError(404, 'Kullanıcı bulunamadı');
    if (req.body.role !== undefined) { if (!STAFF_ROLES.includes(req.body.role)) throw httpError(400, 'Rol geçersiz'); u.role = req.body.role; }
    if (req.body.password) { if (String(req.body.password).length < 8) throw httpError(400, 'Şifre en az 8 karakter olmalı'); u.passwordHash = await bcrypt.hash(String(req.body.password), 10); }
    store.save();
    res.json({ staff: req.agency.staff.map(staffPublic) });
  }));

  app.delete('/api/agency/staff/:sid', auth('agency'), (req, res) => {
    ownerOnly(req);
    req.agency.staff = (req.agency.staff || []).filter((x) => x.id !== req.params.sid);
    store.save();
    res.json({ staff: req.agency.staff.map(staffPublic) });
  });

  app.put('/api/agencies/me/application', auth('agency'), (req, res) => {
    if (req.agency.status === 'approved') throw httpError(400, 'Hesabınız zaten onaylı');
    applyApplication(req.agency, req.body);
    Object.assign(req.agency, { status: 'pending', reviewNote: '', submittedAt: now() });
    store.save();
    res.json({ agency: agencyPublic(req.agency) });
  });

  // ---------- Kurumsal kimlik ----------
  app.put('/api/agencies/me/brand', auth('agency'), (req, res) => {
    if (req.staff) throw httpError(403, 'Bunu yalnızca acente sahibi yapabilir');
    const a = req.agency;
    a.brand = a.brand || {};
    if (req.body.color !== undefined) {
      const c = str(req.body.color, 7);
      if (c && !/^#[0-9a-fA-F]{6}$/.test(c)) throw httpError(400, 'Renk #RRGGBB biçiminde olmalı');
      a.brand.color = c;
    }
    if (req.body.currency !== undefined && CURRENCIES.includes(req.body.currency)) a.currency = req.body.currency;
    if (req.body.logo === null) {
      a.brand.logoAt = null;
    } else if (req.body.logo) {
      const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(req.body.logo);
      if (!m) throw httpError(400, 'Logo PNG ya da JPG olmalı');
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 1.5e6) throw httpError(400, 'Logo çok büyük');
      fs.mkdirSync(LOGO_DIR, { recursive: true });
      fs.writeFileSync(path.join(LOGO_DIR, a.id), buf);
      a.brand.logoType = m[1];
      a.brand.logoAt = Date.now();
    }
    store.save();
    res.json({ agency: agencyPublic(a) });
  });

  app.get('/api/agencies/:id/logo', (req, res) => {
    const a = db().agencies.find((x) => x.id === req.params.id);
    if (!a?.brand?.logoAt) throw httpError(404, 'Logo yok');
    res.type('image/' + a.brand.logoType).set('Cache-Control', 'public, max-age=86400').send(fs.readFileSync(path.join(LOGO_DIR, a.id)));
  });

  // ---------- Yönetici: acente başvuruları ----------
  app.get('/api/admin/agencies', auth('admin'), (_req, res) => {
    res.json({
      agencies: db().agencies
        .map((a) => ({ ...agencyPublic(a), tourCount: db().tours.filter((t) => t.agencyId === a.id).length, guideCount: db().agencyGuides.filter((l) => l.agencyId === a.id && l.status === 'active').length }))
        .sort((x, y) => y.submittedAt.localeCompare(x.submittedAt)),
    });
  });

  app.post('/api/admin/agencies/:id/decision', auth('admin'), (req, res) => {
    const a = db().agencies.find((x) => x.id === req.params.id);
    if (!a) throw httpError(404, 'Acente bulunamadı');
    if (!['approved', 'rejected', 'pending'].includes(req.body.status)) throw httpError(400, 'Geçersiz karar');
    Object.assign(a, { status: req.body.status, reviewNote: str(req.body.note, 500), reviewedAt: now() });
    store.save();
    res.json({ agency: agencyPublic(a) });
  });

  // ---------- Rehber yönetimi ----------
  const myTours = (agencyId) => db().tours.filter((t) => t.agencyId === agencyId);
  const guideRating = (guideId, agencyId) => ratingsOf(db().tourRatings.filter((r) => r.guideId === guideId && (!agencyId || r.agencyId === agencyId)));

  app.get('/api/agency/guides', auth('agency'), (req, res) => {
    const links = db().agencyGuides.filter((l) => l.agencyId === req.agency.id).map((l) => {
      const g = l.guideId && db().guides.find((x) => x.id === l.guideId);
      const tours = myTours(req.agency.id).filter((t) => g && t.guideId === g.id);
      return {
        // Rehber kabul edene kadar telefon gizli; aramadan davette e-posta da gizli
        linkId: l.id, status: l.status, email: l.status !== 'active' && l.viaSearch ? '' : g ? g.email : l.email, invitedAt: l.invitedAt,
        guide: g ? { id: g.id, name: g.name, phone: l.status === 'active' ? g.phone || '' : '', languages: g.languages || '', kokartType: g.kokartType || '', approved: g.status === 'approved' } : null,
        tourCount: tours.length,
        tours: tours.map((t) => { const pub = toPublicTour(t); return { id: t.id, title: t.title, startDate: pub.startDate, endDate: pub.endDate, phase: pub.phase, conflict: guideConflicts(t, req.agency.id).length > 0 }; })
          .filter((t) => t.phase !== 'past').sort((x, y) => (x.startDate || '9').localeCompare(y.startDate || '9')),
        rating: g ? guideRating(g.id, req.agency.id) : { count: 0, avg: null },
        overall: g ? guideRating(g.id) : { count: 0, avg: null },
      };
    });
    res.json({ guides: links });
  });

  // Rehber e-postasıyla davet edilir; rehber uygulamasından kabul edince acenteye bağlanır
  app.post('/api/agency/guides', auth('agency'), requireApproved, (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    if (!email.includes('@')) throw httpError(400, 'Rehberin e-posta adresini yazın');
    const g = db().guides.find((x) => x.email === email);
    if (db().agencyGuides.some((l) => l.agencyId === req.agency.id && (l.email === email || (g && l.guideId === g.id)))) throw httpError(409, 'Bu rehber zaten listenizde');
    db().agencyGuides.push({ id: newId(), agencyId: req.agency.id, guideId: g ? g.id : null, email, status: 'invited', invitedAt: now() });
    store.save();
    res.status(201).json({ ok: true, registered: Boolean(g) });
  });

  // ---------- Rehber bulma (rehber aramasında listelenmeyi seçmiş onaylı rehberler) ----------
  const LANG_NAMES = { tr: ['turkce', 'turkish', 'turkce'], en: ['ingilizce', 'english'], de: ['almanca', 'german', 'deutsch'], fr: ['fransizca', 'french', 'francais'], es: ['ispanyolca', 'spanish', 'espanol'] };
  const speaks = (g, code) => {
    if ((g.langCodes || []).length) return g.langCodes.includes(code);
    const k = nameKey(g.languages || '');
    return LANG_NAMES[code].some((n) => k.includes(n));
  };
  const guideLangs = (g) => (g.langCodes || []).length ? g.langCodes : LANGS.filter((c) => speaks(g, c));
  const searchLimit = limiter(Number(process.env.GUIDE_SEARCH_PER_MIN) || 30, 60000);
  const busy = (guideId, from, to) => db().tours.some((t) => {
    if (t.guideId !== guideId) return false;
    const p = toPublicTour(t);
    return p.startDate && p.startDate <= to && (p.endDate || p.startDate) >= from;
  });

  app.get('/api/agency/guide-search', auth('agency'), requireApproved, (req, res) => {
    if (req.staff?.role === 'finance') throw httpError(403, 'Bu işlem için yetkiniz yok'); // muhasebe rehber aramaz; sahip ve operasyon arar
    if (searchLimit.blocked(req.agency.id)) throw httpError(429, 'Çok sık arama yaptınız; bir dakika sonra tekrar deneyin');
    searchLimit.fail(req.agency.id);
    const dateOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
    let from = dateOk(req.query.from) || dateOk(req.query.to), to = dateOk(req.query.to) || from; // yalnızca "to" → tek gün
    if (from > to) [from, to] = [to, from]; // ters aralık
    const lang = LANGS.includes(req.query.lang) ? req.query.lang : '';
    const region = nameKey(str(req.query.region, 100));
    const guides = db().guides
      .filter((g) => g.status === 'approved' && g.listed)
      .filter((g) => !lang || speaks(g, lang))
      .filter((g) => !region || nameKey(g.regions || '').includes(region))
      .map((g) => ({
        guideId: g.id, name: g.name, langCodes: guideLangs(g), languages: g.languages || '', regions: g.regions || '', bio: g.bio || '',
        kokartType: g.kokartType || '', rating: guideRating(g.id), available: from ? !busy(g.id, from, to) : true,
      }))
      .sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name, 'tr'));
    res.json({ guides });
  });

  // Aramadan davet: rehber kabul edene kadar acente rehberin e-posta ve telefonunu görmez
  app.post('/api/agency/guides/invite-listed', auth('agency'), requireApproved, (req, res) => {
    const g = db().guides.find((x) => x.id === req.body.guideId && x.status === 'approved' && x.listed);
    if (!g) throw httpError(404, 'Rehber bulunamadı');
    if (db().agencyGuides.some((l) => l.agencyId === req.agency.id && (l.guideId === g.id || l.email === g.email))) throw httpError(409, 'Bu rehber zaten listenizde');
    db().agencyGuides.push({ id: newId(), agencyId: req.agency.id, guideId: g.id, email: '', status: 'invited', viaSearch: true, invitedAt: now() });
    store.save();
    res.status(201).json({ ok: true });
  });

  // Rehber acenteden ayrılınca acentenin turlarındaki görevleri (asıl / yardımcı rehber) de kalkar;
  // turlar ve katılımcı bilgileri acentede kalır.
  function detachGuide(agencyId, guideId) {
    if (!guideId) return;
    const phone = db().guides.find((g) => g.id === guideId)?.phone;
    for (const t of db().tours.filter((x) => x.agencyId === agencyId)) {
      if (t.guideId === guideId) {
        t.guideId = null;
        if (phone && t.info?.guidePhone === phone) t.info.guidePhone = ''; // ayrılan rehberin telefonu turistlere görünmesin
      }
      if ((t.assistants || []).includes(guideId)) t.assistants = t.assistants.filter((id) => id !== guideId);
    }
  }

  app.delete('/api/agency/guides/:linkId', auth('agency'), (req, res) => {
    const l = db().agencyGuides.find((x) => x.id === req.params.linkId && x.agencyId === req.agency.id);
    if (!l) throw httpError(404, 'Kayıt bulunamadı');
    db().agencyGuides = db().agencyGuides.filter((x) => x !== l);
    detachGuide(req.agency.id, l.guideId);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/guides/agency-links/:linkId/:action(accept|decline)', auth('guide'), (req, res) => {
    const l = db().agencyGuides.find((x) => x.id === req.params.linkId && (x.guideId === req.guide.id || (!x.guideId && x.email === req.guide.email)));
    if (!l) throw httpError(404, 'Davet bulunamadı');
    if (req.params.action === 'accept') Object.assign(l, { guideId: req.guide.id, status: 'active', acceptedAt: now() });
    else { db().agencyGuides = db().agencyGuides.filter((x) => x !== l); detachGuide(l.agencyId, req.guide.id); }
    store.save();
    res.json({ ok: true });
  });

  // ---------- Müşteri yönetimi ----------
  app.get('/api/agency/customers', auth('agency'), (req, res) => {
    const tours = myTours(req.agency.id);
    const customers = db().participants.filter((p) => tours.some((t) => t.id === p.tourId)).map((p) => {
      const t = tours.find((x) => x.id === p.tourId);
      const pub = toPublicTour(t);
      const rating = db().tourRatings.find((r) => r.tourId === t.id && r.participantId === p.id);
      return {
        id: p.id, name: p.name, tourId: t.id, tourTitle: t.title, startDate: pub.startDate, phone: p.phone || '', request: [p.request, p.selfRequest && `Turist: ${p.selfRequest}`].filter(Boolean).join(' · '),
        room: p.room || '', group: p.group || '', paid: p.paid || 0, price: t.price || 0,
        joined: Boolean(p.joinedAt), manual: Boolean(p.manual), hasAccount: Boolean(p.touristId), rating: rating && !rating.anonymous ? rating.rating : null,
        extras: db().reservations.filter((r) => r.participantId === p.id && r.status === 'reserved').length,
      };
    }).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '') || a.name.localeCompare(b.name, 'tr'));
    if (req.staff?.role === 'operations') for (const c of customers) { c.paid = null; c.price = null; } // operasyon çalışanı tahsilatı görmez
    res.json({ customers });
  });

  // ---------- Ekstra turlar ve rezervasyonlar ----------
  const reservedCount = (extraId) => db().reservations.filter((r) => r.extraId === extraId && r.status === 'reserved').reduce((a, r) => a + r.count, 0);

  const viewerFor = (req) => ({ ...req.user, ops: req.staff?.role === 'operations' });
  function extraPublic(e, viewer) {
    const reserved = reservedCount(e.id);
    const out = { id: e.id, tourId: e.tourId, title: e.title, description: e.description, date: e.date, time: e.time, price: e.price, currency: e.currency, capacity: e.capacity, open: e.open, reserved, left: e.capacity ? Math.max(0, e.capacity - reserved) : null };
    const rs = db().reservations.filter((r) => r.extraId === e.id && r.status === 'reserved');
    if (viewer.role === 'tourist') {
      const mine = rs.find((r) => r.participantId === viewer.sub);
      out.mine = mine ? { id: mine.id, count: mine.count, paid: mine.paid } : null;
    } else {
      // Operasyon çalışanı kimin katıldığını görür, tahsilatı görmez
      const money = !viewer.ops;
      out.reservations = rs.map((r) => ({ id: r.id, name: r.name, count: r.count, ...(money ? { paid: r.paid } : {}), createdAt: r.createdAt })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      if (money) {
        out.paidTotal = rs.filter((r) => r.paid).reduce((a, r) => a + r.count * e.price, 0);
        out.expectedTotal = rs.reduce((a, r) => a + r.count * e.price, 0);
      }
    }
    return out;
  }

  function cleanExtra(body, tour) {
    const title = str(body.title, 160);
    if (!title) throw httpError(400, 'Ekstra turun adını yazın');
    const price = num(body.price);
    if (price === null || price < 0) throw httpError(400, 'Geçerli bir fiyat yazın');
    const agency = tour.agencyId && db().agencies.find((a) => a.id === tour.agencyId);
    return {
      title, description: str(body.description, 1000),
      date: /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : '',
      time: /^\d{1,2}:\d{2}$/.test(str(body.time)) ? str(body.time).padStart(5, '0') : '',
      price: Math.round(price * 100) / 100,
      currency: CURRENCIES.includes(body.currency) ? body.currency : agency?.currency || 'TRY',
      capacity: Math.max(0, Math.round(num(body.capacity) || 0)), // 0 = sınırsız
      open: body.open === undefined ? true : Boolean(body.open),
    };
  }

  // Ekstra turun ait olduğu tura erişimi kontrol eder
  function extraFor(req) {
    const e = db().extras.find((x) => x.id === req.params.eid);
    if (!e) throw httpError(404, 'Ekstra tur bulunamadı');
    req.params.id = e.tourId;
    return { extra: e, tour: getTour(req) };
  }

  app.get('/api/tours/:id/extras', auth('guide', 'agency', 'tourist'), (req, res) => {
    const tour = getTour(req);
    let list = db().extras.filter((e) => e.tourId === tour.id);
    if (req.user.role === 'tourist') list = list.filter((e) => e.open || db().reservations.some((r) => r.extraId === e.id && r.participantId === req.user.sub && r.status === 'reserved'));
    res.json({ extras: list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((e) => extraPublic(e, viewerFor(req))) });
  });

  app.post('/api/tours/:id/extras', auth('guide', 'agency'), (req, res) => {
    const tour = getTour(req);
    const e = { id: newId(), tourId: tour.id, ...cleanExtra(req.body, tour), createdBy: req.user.role, createdAt: now() };
    db().extras.push(e);
    store.save();
    res.status(201).json({ extra: extraPublic(e, viewerFor(req)) });
  });

  app.put('/api/extras/:eid', auth('guide', 'agency'), (req, res) => {
    const { extra, tour } = extraFor(req);
    Object.assign(extra, cleanExtra({ ...extra, ...req.body }, tour));
    store.save();
    res.json({ extra: extraPublic(extra, viewerFor(req)) });
  });

  app.delete('/api/extras/:eid', auth('guide', 'agency'), (req, res) => {
    const { extra } = extraFor(req);
    db().extras = db().extras.filter((x) => x !== extra);
    db().reservations = db().reservations.filter((r) => r.extraId !== extra.id);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/extras/:eid/reserve', auth('tourist'), (req, res) => {
    const { extra } = extraFor(req);
    const count = Math.round(num(req.body.count) || 1);
    if (count < 1 || count > 10) throw httpError(400, 'Kişi sayısı 1 ile 10 arasında olmalı');
    const p = db().participants.find((x) => x.id === req.user.sub);
    let r = db().reservations.find((x) => x.extraId === extra.id && x.participantId === p.id && x.status === 'reserved');
    if (!r && !extra.open) throw httpError(409, 'Bu ekstra tur için kayıtlar kapandı');
    const others = reservedCount(extra.id) - (r ? r.count : 0);
    if (extra.capacity && others + count > extra.capacity) throw httpError(409, `Yalnızca ${Math.max(0, extra.capacity - others)} kişilik yer kaldı`);
    if (r) r.count = count;
    else db().reservations.push((r = { id: newId(), extraId: extra.id, tourId: extra.tourId, participantId: p.id, name: p.name, count, status: 'reserved', paid: false, createdAt: now() }));
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/extras/:eid/cancel', auth('tourist'), (req, res) => {
    const { extra } = extraFor(req);
    const r = db().reservations.find((x) => x.extraId === extra.id && x.participantId === req.user.sub && x.status === 'reserved');
    if (r?.paid) throw httpError(409, 'Ödemesi alınmış rezervasyon için rehberinizle görüşün');
    if (r) Object.assign(r, { status: 'cancelled', cancelledAt: now() });
    store.save();
    res.json({ ok: true });
  });

  // Ödeme elden alınır; rehber ya da acente "ödendi" işaretler
  app.post('/api/reservations/:rid/paid', auth('guide', 'agency'), (req, res) => {
    const r = db().reservations.find((x) => x.id === req.params.rid);
    if (!r) throw httpError(404, 'Rezervasyon bulunamadı');
    req.params.id = r.tourId;
    getTour(req);
    Object.assign(r, { paid: Boolean(req.body.paid), paidAt: req.body.paid ? now() : null });
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/agency/extras', auth('agency'), (req, res) => {
    const tours = myTours(req.agency.id);
    res.json({
      extras: db().extras.filter((e) => tours.some((t) => t.id === e.tourId))
        .map((e) => ({ ...extraPublic(e, viewerFor(req)), tourTitle: tours.find((t) => t.id === e.tourId).title }))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    });
  });

  // ---------- Finans ----------
  const CATEGORIES = { expense: ['Konaklama', 'Ulaşım', 'Yemek', 'Müze / giriş', 'Rehber ücreti', 'Diğer gider'], income: ['Tur satışı', 'Ekstra tur', 'Komisyon', 'Diğer gelir'] };

  function financeOf(agency) {
    const tours = myTours(agency.id);
    const entries = db().finance.filter((f) => f.agencyId === agency.id);
    const rows = tours.map((t) => {
      const mine = entries.filter((f) => f.tourId === t.id);
      const ex = db().extras.filter((e) => e.tourId === t.id);
      let extraPaid = 0, extraExpected = 0;
      for (const e of ex) for (const r of db().reservations.filter((x) => x.extraId === e.id && x.status === 'reserved')) {
        extraExpected += r.count * e.price;
        if (r.paid) extraPaid += r.count * e.price;
      }
      const income = mine.filter((f) => f.kind === 'income').reduce((a, f) => a + f.amount, 0);
      const expense = mine.filter((f) => f.kind === 'expense').reduce((a, f) => a + f.amount, 0);
      // Tur satışı: kişi başı fiyat × katılımcı; tahsil edilen = katılımcılara işlenen ödemeler
      const parts = db().participants.filter((p) => p.tourId === t.id);
      const sales = parts.reduce((a, p) => a + (p.paid || 0), 0);
      const salesExpected = (t.price || 0) * parts.length;
      return { tourId: t.id, title: t.title, startDate: toPublicTour(t).startDate, price: t.price || 0, people: parts.length, sales, salesPending: Math.max(0, salesExpected - sales), income, extraPaid, extraPending: extraExpected - extraPaid, expense, net: sales + income + extraPaid - expense };
    });
    const general = entries.filter((f) => !tours.some((t) => t.id === f.tourId));
    const gIncome = general.filter((f) => f.kind === 'income').reduce((a, f) => a + f.amount, 0);
    const gExpense = general.filter((f) => f.kind === 'expense').reduce((a, f) => a + f.amount, 0);
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    return {
      currency: agency.currency || 'TRY', categories: CATEGORIES,
      entries: entries.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt.localeCompare(a.createdAt))
        .map((f) => ({ ...f, tourTitle: tours.find((t) => t.id === f.tourId)?.title || (f.tourTitleSnap ? `${f.tourTitleSnap} (silindi)` : 'Genel') })),
      tours: rows.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '')),
      totals: { sales: sum('sales'), salesPending: sum('salesPending'), income: sum('income') + gIncome, extraPaid: sum('extraPaid'), extraPending: sum('extraPending'), expense: sum('expense') + gExpense, net: sum('net') + gIncome - gExpense },
    };
  }

  app.get('/api/agency/finance', auth('agency'), (req, res) => res.json(financeOf(req.agency)));

  app.post('/api/agency/finance', auth('agency'), requireApproved, (req, res) => {
    const kind = req.body.kind === 'income' ? 'income' : 'expense';
    const amount = num(req.body.amount);
    if (amount === null || amount <= 0) throw httpError(400, 'Tutarı yazın');
    const tourId = req.body.tourId && myTours(req.agency.id).some((t) => t.id === req.body.tourId) ? req.body.tourId : null;
    db().finance.push({
      id: newId(), agencyId: req.agency.id, tourId, kind, amount: Math.round(amount * 100) / 100,
      category: CATEGORIES[kind].includes(req.body.category) ? req.body.category : CATEGORIES[kind][CATEGORIES[kind].length - 1],
      description: str(req.body.description, 300), date: /^\d{4}-\d{2}-\d{2}$/.test(req.body.date || '') ? req.body.date : localDate(), createdAt: now(),
    });
    store.save();
    res.status(201).json(financeOf(req.agency));
  });

  app.delete('/api/agency/finance/:fid', auth('agency'), (req, res) => {
    db().finance = db().finance.filter((f) => !(f.id === req.params.fid && f.agencyId === req.agency.id));
    store.save();
    res.json(financeOf(req.agency));
  });

  // ---------- Memnuniyet ----------
  app.get('/api/agency/satisfaction', auth('agency'), (req, res) => {
    const tours = myTours(req.agency.id);
    const inAgency = (x) => x.agencyId === req.agency.id || tours.some((t) => t.id === x.tourId);
    // Rehberler: genel tur puanları
    const ratings = db().tourRatings.filter(inAgency);
    const guides = [];
    for (const r of ratings) {
      let g = guides.find((x) => x.guideId === r.guideId);
      if (!g) guides.push((g = { guideId: r.guideId, name: db().guides.find((x) => x.id === r.guideId)?.name || 'Rehber', list: [] }));
      g.list.push({ name: r.name, rating: r.rating, comment: r.comment, tourTitle: r.tourTitle, createdAt: r.createdAt });
    }
    // Otel / restoran / aktivite: aktivite yorumları, türüne göre
    const groups = { hotel: [], meal: [], activity: [] };
    const suppliers = db().suppliers.filter((x) => x.agencyId === req.agency.id);
    for (const f of db().feedback.filter(inAgency)) {
      let type = f.itemType, title = f.itemTitle;
      if (!type) {
        const item = tours.find((t) => t.id === f.tourId)?.days.flatMap((d) => d.items).find((i) => i.id === f.itemId);
        if (!item) continue;
        type = item.type; title = item.title;
      }
      // Tedarikçi seçilmişse yorumlar ona toplanır (yazım farkı aynı oteli bölmesin); seçilmemişse ada göre
      const liveItem = tours.find((t) => t.id === f.tourId)?.days.flatMap((d) => d.items).find((i) => i.id === f.itemId);
      const sup = suppliers.find((x) => x.id === (liveItem?.supplierId || f.supplierId)) || suppliers.find((x) => norm(x.name) === norm(title));
      if (sup) { type = sup.type === 'restaurant' ? 'meal' : sup.type === 'hotel' ? 'hotel' : type; title = sup.name; }
      const bucket = groups[type] || groups.activity;
      let g = bucket.find((x) => norm(x.title) === norm(title));
      if (!g) bucket.push((g = { title, supplierId: sup?.id || '', list: [] }));
      g.list.push({ name: f.name, rating: f.rating, comment: f.comment, tourTitle: f.tourTitle, createdAt: f.createdAt });
    }
    const finish = (arr) => arr.map((g) => ({ ...g, ...ratingsOf(g.list), list: g.list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) })).sort((a, b) => b.avg - a.avg);
    res.json({ overall: ratingsOf(ratings), guides: finish(guides), hotels: finish(groups.hotel), restaurants: finish(groups.meal), activities: finish(groups.activity) });
  });

  // ---------- Tedarikçiler (otel, restoran…) ----------
  const SUP_TYPES = ['hotel', 'restaurant', 'other'];
  function suppliersOf(agency) {
    const tours = myTours(agency.id);
    return db().suppliers.filter((x) => x.agencyId === agency.id).map((x) => {
      const fb = db().feedback.filter((f) => (f.agencyId === agency.id || tours.some((t) => t.id === f.tourId)) && (f.supplierId === x.id || norm(f.itemTitle || '') === norm(x.name)));
      const used = tours.filter((t) => t.days.some((d) => d.items.some((i) => i.supplierId === x.id))).length;
      return { ...x, rating: ratingsOf(fb), tourCount: used };
    }).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'tr'));
  }
  app.get('/api/agency/suppliers', auth('agency'), (req, res) => res.json({ suppliers: suppliersOf(req.agency) }));
  app.post('/api/agency/suppliers', auth('agency'), requireApproved, (req, res) => {
    const name = str(req.body.name, 160);
    if (!name) throw httpError(400, 'Tedarikçi adını yazın');
    if (db().suppliers.some((x) => x.agencyId === req.agency.id && norm(x.name) === norm(name))) throw httpError(409, 'Bu adla bir tedarikçi zaten var');
    db().suppliers.push({ id: newId(), agencyId: req.agency.id, name, type: SUP_TYPES.includes(req.body.type) ? req.body.type : 'other', phone: str(req.body.phone, 40), address: str(req.body.address, 300), note: str(req.body.note, 300), createdAt: now() });
    store.save();
    res.status(201).json({ suppliers: suppliersOf(req.agency) });
  });
  app.delete('/api/agency/suppliers/:sid', auth('agency'), (req, res) => {
    db().suppliers = db().suppliers.filter((x) => !(x.id === req.params.sid && x.agencyId === req.agency.id));
    store.save();
    res.json({ suppliers: suppliersOf(req.agency) });
  });

  // ---------- Canlı operasyon: şu an sahadaki turlar ----------
  app.get('/api/agency/live', auth('agency'), (req, res) => {
    const tours = myTours(req.agency.id).map((t) => ({ t, pub: toPublicTour(t) })).filter((x) => x.pub.phase === 'active');
    res.json({
      tours: tours.map(({ t, pub }) => {
        const parts = db().participants.filter((p) => p.tourId === t.id);
        const today = tourToday(t);
        const day = t.days.find((d) => d.id === t.currentDayId) || t.days.find((d) => d.date === today) || t.days[0];
        const next = day?.items.find((i) => !i.done);
        const rc = t.rollCall;
        return {
          id: t.id, title: t.title, guideName: pub.guideName, live: t.live.active, guideLocation: liveGuideLocation(t.id),
          participants: parts.length, activeNow: parts.filter((p) => Date.now() - (lastSeen.get(p.id) || 0) < ACTIVE_MS).length,
          day: day ? { title: day.title, done: day.items.filter((i) => i.done).length, total: day.items.length, city: day.location?.city || day.location?.name || '' } : null,
          next: next ? { title: next.title, time: next.time } : null,
          meeting: t.meeting ? { name: t.meeting.name, time: t.meeting.time } : null,
          rollCall: rc && rc.active ? { label: rc.label, ready: Object.keys(rc.responses).filter((id) => parts.some((p) => p.id === id)).length, total: parts.length } : null,
          alerts: db().alerts.filter((a) => a.tourId === t.id && !a.resolvedAt).map((a) => ({ name: a.name, at: a.at, seenAt: a.seenAt || null, lat: a.lat ?? null, lng: a.lng ?? null })),
          openQuestions: db().questions.filter((q) => q.tourId === t.id && !q.answer).length,
          lastAnnouncement: t.announcements[0] || null,
        };
      }),
      at: now(),
    });
  });

  // ---------- Raporlama ----------
  app.get('/api/agency/reports', auth('agency'), (req, res) => {
    const fin = financeOf(req.agency);
    const rows = myTours(req.agency.id).map((t) => {
      const pub = toPublicTour(t);
      const parts = db().participants.filter((p) => p.tourId === t.id);
      const items = t.days.flatMap((d) => d.items);
      const f = fin.tours.find((x) => x.tourId === t.id);
      const fb = db().feedback.filter((x) => x.tourId === t.id);
      return {
        tourId: t.id, title: t.title, guideName: pub.guideName, phase: pub.phase, startDate: pub.startDate, endDate: pub.endDate, days: t.days.length,
        participants: parts.length, joined: parts.filter((p) => p.joinedAt).length,
        activities: items.length, done: items.filter((i) => i.done).length,
        rating: ratingsOf(db().tourRatings.filter((r) => r.tourId === t.id)),
        feedback: ratingsOf(fb),
        extraReservations: db().reservations.filter((r) => r.tourId === t.id && r.status === 'reserved').reduce((a, r) => a + r.count, 0),
        income: f.sales + f.income + f.extraPaid, expense: f.expense, net: f.net,
      };
    }).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
    const hideMoney = req.staff?.role === 'operations';
    if (hideMoney) for (const r of rows) Object.assign(r, { income: null, expense: null, net: null });
    const count = (ph) => rows.filter((r) => r.phase === ph).length;
    const allRatings = db().tourRatings.filter((r) => rows.some((x) => x.tourId === r.tourId) || r.agencyId === req.agency.id);
    res.json({
      currency: fin.currency, tours: rows,
      totals: {
        active: count('active'), upcoming: count('upcoming'), past: count('past'),
        customers: rows.reduce((a, r) => a + r.participants, 0),
        guides: db().agencyGuides.filter((l) => l.agencyId === req.agency.id && l.status === 'active').length,
        rating: ratingsOf(allRatings), hideMoney, ...(hideMoney ? { income: null, expense: null, net: null, extraPending: null } : { income: (fin.totals.sales || 0) + fin.totals.income + fin.totals.extraPaid, expense: fin.totals.expense, net: fin.totals.net, extraPending: fin.totals.extraPending }),
      },
    });
  });
};
