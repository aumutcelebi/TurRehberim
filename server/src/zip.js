// Bağımlılıksız, sıkıştırmasız ("store") zip yazıcı. JPEG zaten sıkıştırılmış olduğu için sıkıştırma kazandırmaz.
// zipParts dosyaları teker teker okuyup parça parça üretir (bellekte aynı anda tek dosya durur); zipStore hepsini birleştirir.
// Zip64 yok: toplam boyut 4 GB'ın, kayıt sayısı 65535'in altında kalmalı (albüm: en fazla 400 × 2,5 MB).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// MS-DOS tarih/saat (yerel saat; 1980 öncesi 1980'e çekilir)
function dosTime(d) {
  const y = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const FLAG_UTF8 = 0x0800; // dosya adları UTF-8

/**
 * Zip arşivinin parçalarını sırayla üretir.
 * @param {Iterable<{name: string, data?: Buffer, read?: () => Buffer, date?: Date}>} files
 * @returns {Generator<Buffer>}
 */
function* zipParts(files) {
  const central = [];
  let offset = 0;
  for (const f of files) {
    const data = f.data || f.read();
    const name = Buffer.from(String(f.name), 'utf8');
    const crc = crc32(data);
    const { time, date } = dosTime(f.date || new Date());
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // yerel dosya başlığı
    local.writeUInt16LE(20, 4); // gereken sürüm 2.0
    local.writeUInt16LE(FLAG_UTF8, 6);
    local.writeUInt16LE(0, 8); // yöntem: store
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); // sıkıştırılmış boyut
    local.writeUInt32LE(data.length, 22); // gerçek boyut
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // ek alan yok
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); // merkez dizin kaydı
    cen.writeUInt16LE(20, 4); // oluşturan sürüm
    cen.writeUInt16LE(20, 6); // gereken sürüm
    cen.writeUInt16LE(FLAG_UTF8, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(time, 12);
    cen.writeUInt16LE(date, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    // 30: ek alan, 32: yorum, 34: disk no, 36: iç öznitelik = 0
    cen.writeUInt32LE(0, 38); // dış öznitelik
    cen.writeUInt32LE(offset, 42); // yerel başlığın konumu
    central.push(Buffer.concat([cen, name]));
    yield Buffer.concat([local, name]);
    yield data;
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // merkez dizin sonu
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20); // yorum yok
  yield dir;
  yield end;
}

/** @param {{name: string, data: Buffer}[]} files @returns {Buffer} */
const zipStore = (files) => Buffer.concat([...zipParts(files)]);

module.exports = { zipStore, zipParts, crc32 };
