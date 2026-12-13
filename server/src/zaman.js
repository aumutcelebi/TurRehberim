'use strict';
// Zaman yardımcıları (saf işlevler; sunucu saatinden bağımsız sınanabilir).

// Bir anın verilen saat dilimindeki tarihi ve dakikası. Dilim boş ya da bozuksa sunucunun yerel saati.
function zoneParts(timeZone, now) {
  const fmt = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  let parts;
  try { parts = fmt(timeZone).formatToParts(now); } catch { parts = fmt('').formatToParts(now); }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Buluşma saatinin ('HH:MM') hangi tarihe denk geldiği: turun yerel saatinde henüz geçmediyse bugün, geçtiyse yarın.
 *  Saat yoksa ''. */
function meetingDate(timeZone, time, now = new Date()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
  if (!m) return '';
  const { date, minutes } = zoneParts(timeZone, now);
  return Number(m[1]) * 60 + Number(m[2]) >= minutes ? date : addDays(date, 1);
}

module.exports = { meetingDate, zoneParts, addDays };
