// Basit JSON dosya tabanlı veri deposu (MVP).
// İleride PostgreSQL / Supabase gibi gerçek bir veritabanına taşınacak.
const fs = require('fs');
const path = require('path');

// DATA_DIR: bulut sunucusunda kalıcı diskin bağlandığı klasör
const FILE = process.env.DATA_FILE || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'db.json');
const empty = () => ({ guides: [], tours: [], participants: [], feedback: [], tourRatings: [], tourists: [], alerts: [], agencies: [], agencyGuides: [], extras: [], reservations: [], finance: [], resets: [], questions: [], suppliers: [], photos: [], admin: null });

let db = empty();

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } // elektrik kesilse de yarım dosya kalmasın
  fs.renameSync(tmp, FILE);
}

const BACKUP_DIR = path.join(path.dirname(FILE), 'backups');
const backupNames = () => { try { return fs.readdirSync(BACKUP_DIR).filter((f) => /^db-.*\.json$/.test(f)).sort(); } catch { return []; } };

// Veri dosyası bozuksa (ör. yazarken elektrik kesildi) ASLA boş veriyle üzerine yazılmaz:
// bozuk dosya kenara alınır ve okunabilen en yeni yedekten devam edilir.
function load() {
  if (!fs.existsSync(FILE)) return save();
  try {
    db = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
    return;
  } catch (e) {
    const aside = FILE.replace(/\.json$/, '') + `.bozuk-${Date.now()}.json`;
    try { fs.copyFileSync(FILE, aside); } catch {}
    console.error(`Veri dosyası okunamadı (${e.message}). Bozuk kopya: ${aside}`);
  }
  for (const name of backupNames().reverse()) {
    try {
      db = { ...empty(), ...JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, name), 'utf8')) };
      console.error(`Veri şu yedekten geri yüklendi: ${name}`);
      return save();
    } catch {}
  }
  throw new Error('Veri dosyası bozuk ve okunabilir yedek yok. Veri kaybını önlemek için sunucu başlatılmadı; data klasörünü kontrol edin.');
}

load();

// Otomatik yedek: açılışta ve 6 saatte bir veri dosyasının kopyası alınır, son 30 kopya saklanır.
function backup() {
  try {
    if (!fs.existsSync(FILE)) return null;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const text = fs.readFileSync(FILE, 'utf8');
    JSON.parse(text); // bozuk dosya yedeklenip sağlam yedeklerin yerini almasın (önce doğrula, sonra kopyala)
    const name = `db-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`; // saniyeli: aynı dakikadaki yedekler birbirini ezmesin
    fs.writeFileSync(path.join(BACKUP_DIR, name), text);
    const all = backupNames();
    for (const old of all.slice(0, Math.max(0, all.length - 30))) fs.unlinkSync(path.join(BACKUP_DIR, old));
    return name;
  } catch (e) {
    console.error('Yedek alınamadı:', e.message);
    return null;
  }
}
const listBackups = () => backupNames().reverse();
backup();
setInterval(backup, 6 * 3600e3).unref();

module.exports = {
  get db() {
    return db;
  },
  save,
  backup,
  listBackups,
  dir: path.dirname(FILE),
};
