/**
 * Migration 007 + Excel aktarımı: Mesleki Beceri & Yetkinlik Matrisi
 *
 *   node src/db/migrate7.js "C:\Users\bilge\Downloads\Mesleki_beceri_yetkinlik_e-tablo.xlsx"
 *   node src/db/migrate7.js <xlsx> --dry      (veritabanına yazmaz, yalnızca sayıları gösterir)
 *
 * Aktarım idempotenttir: bym_* veri tabloları her çalıştırmada boşaltılıp yeniden doldurulur
 * (bym_test_konfig ve test_* tabloları korunur). Hücre metinleri olduğu gibi alınır.
 */
require('dotenv').config({ override: true });
const fs   = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { Pool } = require('pg');

const SEKTOR_SAYFALARI = [
  'Denizcilik', 'Havacılık', 'İnşaat', 'Enerji', 'Otomotiv', 'Sağlık', 'Gıda',
  'Tekstil & Deri', 'Metal & Makine', 'Bilişim & Medya', 'Tarım & Hayvancılık', 'Finans & Hizmetler',
];

const t = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

function oku(wb, ad) {
  const ws = wb.Sheets[ad];
  if (!ws) throw new Error(`Excel'de "${ad}" sayfası bulunamadı`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
}

function ayristir(xlsxYolu) {
  const wb = XLSX.readFile(xlsxYolu);
  const veri = {};

  /* Seviye ve Puan — başlık: Seviye | Seviye No | Ad (BM) | Ad (Yetkinlik) | Puan | Bant alt */
  veri.seviyeler = oku(wb, 'Seviye ve Puan')
    .filter(r => /^[A-E]$/.test(String(r[0]).trim()) && r[1] !== '')
    .map(r => ({ seviye: t(r[0]), seviye_no: +r[1], ad_beceri: t(r[2]), ad_yetkinlik: t(r[3]), puan: r[4] === '' ? null : +r[4], bant_alt: r[5] === '' ? null : +r[5] }));

  /* BECERI MATRISI — 4. satır başlık */
  const bm = oku(wb, 'BECERI MATRISI');
  const bmBaslik = bm.findIndex(r => String(r[0]).trim() === 'Sektör');
  veri.beceriMatrisi = bm.slice(bmBaslik + 1)
    .map((r, i) => ({ r, satir: bmBaslik + 2 + i }))
    .filter(({ r }) => t(r[0]))
    .map(({ r, satir }) => ({
      satir_no: satir, sektor: t(r[0]), alt_sektor: t(r[1]), fonksiyon: t(r[2]), beceri_adi: t(r[3]), tanim: t(r[4]),
      a: t(r[5]), b: t(r[6]), c: t(r[7]), d: t(r[8]), e: t(r[9]),
    }));

  /* Sayfa2 — sol blok (A–C) fonksiyon listesi, sağ blok (D–K) genel yetkinlikler */
  const s2 = oku(wb, 'Sayfa2');
  veri.sayfa2Fonksiyonlar = s2.slice(1)
    .map((r, i) => ({ r, satir: i + 2 }))
    .filter(({ r }) => t(r[0]) || t(r[1]) || t(r[2]))
    .map(({ r, satir }) => ({ satir_no: satir, sektor: t(r[0]), alt_sektor: t(r[1]), fonksiyon: t(r[2]) }));
  veri.genelYetkinlikler = s2
    .filter(r => t(r[3]) && t(r[4]) && String(r[3]).trim() !== 'Kategori')
    .map(r => ({ kategori: t(r[3]), yetkinlik: t(r[4]), tanim: t(r[5]), a: t(r[6]), b: t(r[7]), c: t(r[8]), d: t(r[9]), e: t(r[10]) }));

  /* 12 sektör sayfası */
  veri.sektorProfilleri = [];
  for (const ad of SEKTOR_SAYFALARI) {
    oku(wb, ad).slice(1).forEach((r, i) => {
      if (!t(r[3])) return;
      veri.sektorProfilleri.push({
        ana_sektor: ad, satir_no: i + 2, alt_sektor: t(r[0]), fonksiyon: t(r[1]), kategori: t(r[2]), yetkinlik: t(r[3]),
        tanim: t(r[4]), a: t(r[5]), b: t(r[6]), c: t(r[7]), d: t(r[8]), e: t(r[9]),
      });
    });
  }

  /* Cevap Anahtarı — Soru ID | a→ … e→ */
  const anahtar = {};
  oku(wb, 'Cevap Anahtarı').forEach(r => {
    const id = t(r[0]);
    if (!id || !/^(MB|SO|GY)-/.test(id)) return;
    anahtar[id] = { a: +r[1], b: +r[2], c: +r[3], d: +r[4], e: +r[5] };
  });

  /* Soru Formu */
  veri.sorular = oku(wb, 'Soru Formu')
    .filter(r => /^(MB|SO|GY)-/.test(String(r[1]).trim()))
    .map(r => ({
      soru_id: t(r[1]), sira: r[0] === '' ? null : +r[0], bolum: t(r[2]), kategori: t(r[3]),
      sektor: t(r[4]), alt_sektor: t(r[5]), fonksiyon: t(r[6]), beceri: t(r[7]), alt_gosterge: t(r[8]),
      tanim: t(r[9]), soru: t(r[10]),
      secenekler: { a: t(r[11]), b: t(r[12]), c: t(r[13]), d: t(r[14]), e: t(r[15]) },
      cevap_anahtari: anahtar[t(r[1])] || null,
    }));

  /* Profil Eşleştirme — 3. satır başlık */
  const pe = oku(wb, 'Profil Eşleştirme');
  const peBaslik = pe.findIndex(r => String(r[0]).trim() === 'Sektör Sayfası');
  veri.profilEslestirme = pe.slice(peBaslik + 1)
    .filter(r => t(r[0]))
    .map(r => ({
      sektor_sayfasi: t(r[0]), alt_sektor: t(r[1]), fonksiyon: t(r[2]), kategori: t(r[3]), beceri: t(r[4]),
      soru_idleri: (t(r[5]) || '').split(',').map(s => s.trim()).filter(Boolean), notlar: t(r[6]),
    }));

  /* Kılavuz */
  veri.kilavuz = oku(wb, 'Kılavuz').map(r => t(r[0])).filter(Boolean).map((metin, i) => ({ sira: i + 1, metin }));

  return veri;
}

async function yaz(veri) {
  const pool = new Pool({
    host: process.env.DB_HOST, port: process.env.DB_PORT, database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  });
  const c = await pool.connect();
  try {
    await c.query(fs.readFileSync(path.join(__dirname, 'migrations', '007_beceri_yetkinlik_matrisi.sql'), 'utf8'));
    console.log('✓ Migration 007 uygulandı');

    await c.query('BEGIN');
    await c.query(`TRUNCATE bym_seviye_olcegi, bym_beceri_matrisi, bym_genel_yetkinlikler, bym_sayfa2_fonksiyonlar,
                   bym_sektor_profilleri, bym_soru_havuzu, bym_profil_eslestirme, bym_kilavuz RESTART IDENTITY`);

    for (const s of veri.seviyeler) {
      await c.query('INSERT INTO bym_seviye_olcegi VALUES ($1,$2,$3,$4,$5,$6)',
        [s.seviye, s.seviye_no, s.ad_beceri, s.ad_yetkinlik, s.puan, s.bant_alt]);
    }
    for (const r of veri.beceriMatrisi) {
      await c.query(`INSERT INTO bym_beceri_matrisi (satir_no, sektor, alt_sektor, fonksiyon, beceri_adi, tanim,
                       seviye_a, seviye_b, seviye_c, seviye_d, seviye_e) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [r.satir_no, r.sektor, r.alt_sektor, r.fonksiyon, r.beceri_adi, r.tanim, r.a, r.b, r.c, r.d, r.e]);
    }
    for (const r of veri.genelYetkinlikler) {
      await c.query(`INSERT INTO bym_genel_yetkinlikler (kategori, yetkinlik, tanim, seviye_a, seviye_b, seviye_c, seviye_d, seviye_e)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [r.kategori, r.yetkinlik, r.tanim, r.a, r.b, r.c, r.d, r.e]);
    }
    for (const r of veri.sayfa2Fonksiyonlar) {
      await c.query('INSERT INTO bym_sayfa2_fonksiyonlar (satir_no, sektor, alt_sektor, fonksiyon) VALUES ($1,$2,$3,$4)',
        [r.satir_no, r.sektor, r.alt_sektor, r.fonksiyon]);
    }
    for (const r of veri.sektorProfilleri) {
      await c.query(`INSERT INTO bym_sektor_profilleri (ana_sektor, satir_no, alt_sektor, fonksiyon, kategori, yetkinlik, tanim,
                       seviye_a, seviye_b, seviye_c, seviye_d, seviye_e) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [r.ana_sektor, r.satir_no, r.alt_sektor, r.fonksiyon, r.kategori, r.yetkinlik, r.tanim, r.a, r.b, r.c, r.d, r.e]);
    }
    for (const q of veri.sorular) {
      await c.query(`INSERT INTO bym_soru_havuzu (soru_id, sira, bolum, kategori, sektor, alt_sektor, fonksiyon, beceri,
                       alt_gosterge, tanim, soru, secenekler, cevap_anahtari) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [q.soru_id, q.sira, q.bolum, q.kategori, q.sektor, q.alt_sektor, q.fonksiyon, q.beceri, q.alt_gosterge, q.tanim, q.soru,
         JSON.stringify(q.secenekler), q.cevap_anahtari ? JSON.stringify(q.cevap_anahtari) : null]);
    }
    for (const p of veri.profilEslestirme) {
      await c.query(`INSERT INTO bym_profil_eslestirme (sektor_sayfasi, alt_sektor, fonksiyon, kategori, beceri, soru_idleri, notlar)
                     VALUES ($1,$2,$3,$4,$5,$6,$7)`, [p.sektor_sayfasi, p.alt_sektor, p.fonksiyon, p.kategori, p.beceri, p.soru_idleri, p.notlar]);
    }
    for (const k of veri.kilavuz) {
      await c.query('INSERT INTO bym_kilavuz (sira, metin) VALUES ($1,$2)', [k.sira, k.metin]);
    }
    await c.query('COMMIT');
    console.log('✓ Excel verisi aktarıldı');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

function ozet(veri) {
  const anahtarsiz = veri.sorular.filter(q => !q.cevap_anahtari).map(q => q.soru_id);
  console.table({
    'Seviye ölçeği':        veri.seviyeler.length,
    'Beceri matrisi satırı': veri.beceriMatrisi.length,
    '  └ beceri tanımlı':   veri.beceriMatrisi.filter(r => r.beceri_adi).length,
    'Genel yetkinlik':      veri.genelYetkinlikler.length,
    'Sayfa2 fonksiyon':     veri.sayfa2Fonksiyonlar.length,
    'Sektör profil satırı': veri.sektorProfilleri.length,
    'Soru havuzu':          veri.sorular.length,
    'Profil eşleştirme':    veri.profilEslestirme.length,
    'Kılavuz satırı':       veri.kilavuz.length,
  });
  if (anahtarsiz.length) console.warn('⚠ Cevap anahtarı bulunamayan sorular:', anahtarsiz.join(', '));
}

async function run() {
  const xlsxYolu = process.argv[2];
  if (!xlsxYolu || !fs.existsSync(xlsxYolu)) {
    console.error('Kullanım: node src/db/migrate7.js <xlsx-yolu> [--dry]');
    process.exit(1);
  }
  const veri = ayristir(xlsxYolu);
  ozet(veri);
  if (process.argv.includes('--dry')) return console.log('(--dry: veritabanına yazılmadı)');
  await yaz(veri);
}

if (require.main === module) {
  run().catch(e => { console.error('Migration 007 hatası:', e.message || e); process.exit(1); });
}

module.exports = { ayristir };
