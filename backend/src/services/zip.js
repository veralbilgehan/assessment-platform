/**
 * Küçük ZIP yazıcı (deflate) — Word (.docx) paketleri ve çok dosyalı indirmeler için.
 * Dış bağımlılık yok: Node zlib (deflateRawSync, crc32).
 */
const zlib = require('zlib');

/** DOS tarih/saat alanları (yerel saat) */
function dosZamani(d = new Date()) {
  return {
    saat: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    tarih: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/**
 * @param dosyalar [{ ad: 'klasor/dosya.xml', veri: Buffer|string }]
 * @returns Buffer
 */
function zipYaz(dosyalar) {
  const { saat, tarih } = dosZamani();
  const yerel = [], merkez = [];
  let konum = 0;
  for (const d of dosyalar) {
    const ad = Buffer.from(d.ad, 'utf8');
    const veri = Buffer.isBuffer(d.veri) ? d.veri : Buffer.from(String(d.veri), 'utf8');
    const sikisik = zlib.deflateRawSync(veri, { level: 9 });
    const crc = zlib.crc32(veri);

    const b = Buffer.alloc(30);
    b.writeUInt32LE(0x04034b50, 0);
    b.writeUInt16LE(20, 4);            // gereken sürüm
    b.writeUInt16LE(0x0800, 6);        // UTF-8 dosya adı
    b.writeUInt16LE(8, 8);             // deflate
    b.writeUInt16LE(saat, 10);
    b.writeUInt16LE(tarih, 12);
    b.writeUInt32LE(crc, 14);
    b.writeUInt32LE(sikisik.length, 18);
    b.writeUInt32LE(veri.length, 22);
    b.writeUInt16LE(ad.length, 26);
    b.writeUInt16LE(0, 28);
    yerel.push(b, ad, sikisik);

    const m = Buffer.alloc(46);
    m.writeUInt32LE(0x02014b50, 0);
    m.writeUInt16LE(20, 4);            // oluşturan sürüm
    m.writeUInt16LE(20, 6);
    m.writeUInt16LE(0x0800, 8);
    m.writeUInt16LE(8, 10);
    m.writeUInt16LE(saat, 12);
    m.writeUInt16LE(tarih, 14);
    m.writeUInt32LE(crc, 16);
    m.writeUInt32LE(sikisik.length, 20);
    m.writeUInt32LE(veri.length, 24);
    m.writeUInt16LE(ad.length, 28);
    m.writeUInt32LE(konum, 42);        // yerel başlığın konumu (30–41 arası sıfır)
    merkez.push(m, ad);

    konum += 30 + ad.length + sikisik.length;
  }
  const merkezBuf = Buffer.concat(merkez);
  const son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0);
  son.writeUInt16LE(dosyalar.length, 8);
  son.writeUInt16LE(dosyalar.length, 10);
  son.writeUInt32LE(merkezBuf.length, 12);
  son.writeUInt32LE(konum, 16);
  return Buffer.concat([...yerel, merkezBuf, son]);
}

module.exports = { zipYaz };
