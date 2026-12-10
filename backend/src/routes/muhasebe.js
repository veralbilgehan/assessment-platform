/**
 * BigSafer Muhasebe — bigsafer-sheets e-tablosunun program karşılığı
 *
 * Hesap kuralları e-tablodaki formüllerle birebir aynıdır:
 *   Borç   = ALACAK veya GİDER satırının tutarı      (Hareketler!G)
 *   Alacak = GELİR  veya BORÇ  satırının tutarı      (Hareketler!H)
 *   Bakiye = Fatura(ALACAK) + Ödeme(GİDER) − Tahsilat(GELİR) − Gelen Fatura(BORÇ)   (Özet!F, Ekstre!B8)
 *   Ekstre yürüyen bakiye = Σ(Borç − Alacak)         (Ekstre!I)
 *   Aylık net fark = Fatura + Ödeme − Tahsilat − Gelen Ft.  (Ekstre!P)
 * Farkı: tablodaki formüller yalnızca 2–800. satırları ve sayı olarak girilmiş tutarları topluyordu;
 * burada tüm kayıtlar hesaba katılır.
 */
const { Router } = require('express');
const pool = require('../db/pool');
const { requireRole } = require('../middleware/auth');

const router = Router();
// Şirketin finansal verisi: yalnızca yöneticiler erişir
router.use(requireRole('admin'));

const TURLER = ['ALACAK', 'GELİR', 'BORÇ', 'GİDER'];
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const hata = (res, kod, mesaj) => res.status(kod).json({ hata: mesaj });
const bos = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
const sayiMi = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));
const tarihMi = (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v);

/* SUM(...) FILTER kalıbı — tür bazında toplamlar */
const TUR_TOPLAM = `
  COALESCE(SUM(tutar) FILTER (WHERE islem_turu = 'ALACAK'), 0)::float8 AS fatura,
  COALESCE(SUM(tutar) FILTER (WHERE islem_turu = 'GELİR'),  0)::float8 AS tahsilat,
  COALESCE(SUM(tutar) FILTER (WHERE islem_turu = 'BORÇ'),   0)::float8 AS gelen_fatura,
  COALESCE(SUM(tutar) FILTER (WHERE islem_turu = 'GİDER'),  0)::float8 AS odeme`;

const bakiyeEkle = (r) => ({ ...r, bakiye: r.fatura + r.odeme - r.tahsilat - r.gelen_fatura });

/* ═══════════════════════ PANO ═══════════════════════ */
router.get('/pano', async (req, res, next) => {
  try {
    const { rows: [s] } = await pool.query(`SELECT ${TUR_TOPLAM}, count(*)::int AS hareket_sayisi FROM muh_hareketler`);
    const yil = sayiMi(req.query.yil) ? +req.query.yil : null;
    const { rows: yillar } = await pool.query(
      `SELECT DISTINCT EXTRACT(YEAR FROM tarih)::int AS yil FROM muh_hareketler WHERE tarih IS NOT NULL ORDER BY 1 DESC`);
    const seciliYil = yil ?? (yillar[0] ? yillar[0].yil : new Date().getFullYear());
    const aylik = await aylikDagilim(null, seciliYil);
    res.json({
      kalemler: {
        giden_faturalar: s.fatura,                               // Pano!B3
        bankaya_gelen: s.tahsilat,                               // Pano!B4
        tahsil_edilmemis: s.fatura - s.tahsilat,                 // Pano!B5
        gelen_faturalar: s.gelen_fatura,                         // Pano!B6
        bankadan_giden: s.odeme,                                 // Pano!B7
        borc_gider_farki: s.gelen_fatura - s.odeme,              // Pano!B8
        kasa_banka: s.tahsilat - s.odeme,                        // Pano!B9
        net_durum: (s.fatura - s.tahsilat) - (s.gelen_fatura - s.odeme), // Pano!B10
      },
      hareket_sayisi: s.hareket_sayisi,
      yillar: yillar.map(y => y.yil),
      yil: seciliYil,
      aylik,
    });
  } catch (e) { next(e); }
});

async function aylikDagilim(cari, yil) {
  const params = [yil];
  let sart = 'tarih IS NOT NULL AND EXTRACT(YEAR FROM tarih) = $1';
  if (cari) { params.push(cari); sart += ` AND cari = $${params.length}`; }
  const { rows } = await pool.query(
    `SELECT EXTRACT(MONTH FROM tarih)::int AS ay, ${TUR_TOPLAM} FROM muh_hareketler WHERE ${sart} GROUP BY 1`, params);
  const harita = Object.fromEntries(rows.map(r => [r.ay, r]));
  return AYLAR.map((ad, i) => {
    const r = harita[i + 1] || { fatura: 0, tahsilat: 0, gelen_fatura: 0, odeme: 0 };
    return { ay: i + 1, donem: ad, fatura: r.fatura, tahsilat: r.tahsilat, gelen_fatura: r.gelen_fatura, odeme: r.odeme,
             net: r.fatura + r.odeme - r.tahsilat - r.gelen_fatura };
  });
}

/* ═══════════════════════ FİRMA BİLGİSİ (Pano A15:B20) ═══════════════════════ */
router.get('/firma', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT anahtar, etiket, deger FROM muh_firma_bilgisi ORDER BY sira');
    res.json(rows);
  } catch (e) { next(e); }
});

router.put('/firma', async (req, res, next) => {
  try {
    const degerler = req.body || {};
    for (const [anahtar, deger] of Object.entries(degerler)) {
      await pool.query('UPDATE muh_firma_bilgisi SET deger = $2 WHERE anahtar = $1', [anahtar, bos(deger)]);
    }
    const { rows } = await pool.query('SELECT anahtar, etiket, deger FROM muh_firma_bilgisi ORDER BY sira');
    res.json(rows);
  } catch (e) { next(e); }
});

/* ═══════════════════════ MÜŞTERİLER ═══════════════════════ */
router.get('/musteriler', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT m.*, COALESCE(o.fatura,0)::float8 AS fatura, COALESCE(o.tahsilat,0)::float8 AS tahsilat,
             COALESCE(o.gelen_fatura,0)::float8 AS gelen_fatura, COALESCE(o.odeme,0)::float8 AS odeme,
             COALESCE(o.adet,0)::int AS hareket_sayisi
      FROM muh_musteriler m
      LEFT JOIN (SELECT cari, ${TUR_TOPLAM}, count(*) AS adet FROM muh_hareketler GROUP BY cari) o ON o.cari = m.unvan
      ORDER BY m.unvan`);
    res.json(rows.map(bakiyeEkle));
  } catch (e) { next(e); }
});

const MUSTERI_ALAN = ['unvan', 'vergi_no', 'adres', 'ilgili_kisi', 'iletisim', 'proje_referans'];

router.post('/musteriler', async (req, res, next) => {
  try {
    const d = Object.fromEntries(MUSTERI_ALAN.map(a => [a, bos(req.body[a])]));
    if (!d.unvan) return hata(res, 400, 'Firma / Ünvan zorunludur');
    const { rows: [m] } = await pool.query(
      `INSERT INTO muh_musteriler (${MUSTERI_ALAN.join(',')}) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      MUSTERI_ALAN.map(a => d[a]));
    res.status(201).json(m);
  } catch (e) {
    if (e.code === '23505') return hata(res, 409, 'Bu ünvanla kayıtlı bir müşteri zaten var');
    next(e);
  }
});

router.put('/musteriler/:id', async (req, res, next) => {
  const c = await pool.connect();
  try {
    const d = Object.fromEntries(MUSTERI_ALAN.map(a => [a, bos(req.body[a])]));
    if (!d.unvan) return hata(res, 400, 'Firma / Ünvan zorunludur');
    await c.query('BEGIN');
    const { rows: [eski] } = await c.query('SELECT unvan FROM muh_musteriler WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!eski) { await c.query('ROLLBACK'); return hata(res, 404, 'Müşteri bulunamadı'); }
    const { rows: [m] } = await c.query(
      `UPDATE muh_musteriler SET unvan=$2, vergi_no=$3, adres=$4, ilgili_kisi=$5, iletisim=$6, proje_referans=$7, guncelleme=now()
       WHERE id=$1 RETURNING *`, [req.params.id, ...MUSTERI_ALAN.map(a => d[a])]);
    // Ünvan değiştiyse cari hareketler de yeni ünvana taşınır (tablodaki eşleşme ünvan üzerindendir)
    let tasinan = 0;
    if (eski.unvan !== d.unvan && req.body.hareketleri_tasi !== false) {
      const r = await c.query('UPDATE muh_hareketler SET cari = $2, guncelleme = now() WHERE cari = $1', [eski.unvan, d.unvan]);
      tasinan = r.rowCount;
    }
    await c.query('COMMIT');
    res.json({ ...m, tasinan_hareket: tasinan });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (e.code === '23505') return hata(res, 409, 'Bu ünvanla kayıtlı bir müşteri zaten var');
    next(e);
  } finally { c.release(); }
});

router.delete('/musteriler/:id', async (req, res, next) => {
  try {
    const r = await pool.query('DELETE FROM muh_musteriler WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return hata(res, 404, 'Müşteri bulunamadı');
    res.json({ silindi: true });   // cari hareketler silinmez; Özet'te "listede olmayan cari" olarak görünmeye devam eder
  } catch (e) { next(e); }
});

/* Cari adları (müşteri listesi + hareketlerde geçen tüm cariler) — form önerileri için */
router.get('/cariler', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT ad, bool_or(musteri) AS musteri FROM (
        SELECT unvan AS ad, TRUE AS musteri FROM muh_musteriler
        UNION ALL SELECT DISTINCT cari, FALSE FROM muh_hareketler) x
      GROUP BY ad ORDER BY ad`);
    res.json(rows);
  } catch (e) { next(e); }
});

/* ═══════════════════════ CARİ HAREKETLER ═══════════════════════ */
/* Sayfa4 renk kuralları: 1 Pembe birebir aynı · 2 Sarı tutarı aynı · 3 Yeşil açıklaması aynı · 4 Mavi cari ünvanı aynı */
router.get('/hareketler', async (req, res, next) => {
  try {
    const { q, cari, tur, bas, bit, mukerrer } = req.query;
    const params = [];
    const sartlar = [];
    if (bos(q)) {
      params.push(`%${q.trim()}%`);
      sartlar.push(`(cari ILIKE $${params.length} OR aciklama ILIKE $${params.length} OR belge_no ILIKE $${params.length})`);
    }
    if (bos(cari)) { params.push(cari); sartlar.push(`cari = $${params.length}`); }
    if (TURLER.includes(tur)) { params.push(tur); sartlar.push(`islem_turu = $${params.length}`); }
    if (tarihMi(bas) && bas) { params.push(bas); sartlar.push(`tarih >= $${params.length}`); }
    if (tarihMi(bit) && bit) { params.push(bit); sartlar.push(`tarih <= $${params.length}`); }
    if (['1', '2', '3', '4'].includes(mukerrer)) { params.push(+mukerrer); sartlar.push(`seviye = $${params.length}`); }

    const { rows } = await pool.query(`
      WITH m AS (
        SELECT v.id, v.tarih::text AS tarih, v.cari, v.islem_turu, v.belge_no, v.aciklama,
               v.tutar::float8 AS tutar, v.borc::float8 AS borc, v.alacak::float8 AS alacak, v.kaynak_satir,
               CASE
                 WHEN count(*) OVER (PARTITION BY v.tarih, v.cari, v.islem_turu, v.belge_no, v.aciklama, v.tutar) > 1 THEN 1
                 WHEN count(*) OVER (PARTITION BY v.tutar) > 1 THEN 2
                 WHEN v.aciklama IS NOT NULL AND count(*) OVER (PARTITION BY v.aciklama) > 1 THEN 3
                 WHEN count(*) OVER (PARTITION BY v.cari) > 1 THEN 4
               END AS seviye
        FROM muh_hareketler_v v)
      SELECT * FROM m ${sartlar.length ? 'WHERE ' + sartlar.join(' AND ') : ''}
      ORDER BY tarih NULLS FIRST, id`, params);

    const toplam = rows.reduce((a, r) => ({ borc: a.borc + r.borc, alacak: a.alacak + r.alacak }), { borc: 0, alacak: 0 });
    res.json({ kayitlar: rows, toplam });
  } catch (e) { next(e); }
});

function hareketDogrula(b) {
  const d = {
    tarih: bos(b.tarih), cari: bos(b.cari), islem_turu: bos(b.islem_turu),
    belge_no: bos(b.belge_no), aciklama: bos(b.aciklama), tutar: b.tutar,
  };
  if (!d.cari) return [null, 'Cari zorunludur'];
  if (!TURLER.includes(d.islem_turu)) return [null, 'İşlem türü ALACAK, GELİR, BORÇ veya GİDER olmalıdır'];
  if (!sayiMi(d.tutar)) return [null, 'Tutar sayı olmalıdır'];
  if (!d.tarih || !tarihMi(d.tarih)) return [null, 'Tarih zorunludur (YYYY-AA-GG)'];
  d.tutar = Number(d.tutar);
  return [d, null];
}

router.post('/hareketler', async (req, res, next) => {
  try {
    const [d, h] = hareketDogrula(req.body);
    if (h) return hata(res, 400, h);
    const { rows: [r] } = await pool.query(
      `INSERT INTO muh_hareketler (tarih, cari, islem_turu, belge_no, aciklama, tutar) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [d.tarih, d.cari, d.islem_turu, d.belge_no, d.aciklama, d.tutar]);
    res.status(201).json(r);
  } catch (e) { next(e); }
});

router.put('/hareketler/:id', async (req, res, next) => {
  try {
    const [d, h] = hareketDogrula(req.body);
    if (h) return hata(res, 400, h);
    const r = await pool.query(
      `UPDATE muh_hareketler SET tarih=$2, cari=$3, islem_turu=$4, belge_no=$5, aciklama=$6, tutar=$7, guncelleme=now() WHERE id=$1`,
      [req.params.id, d.tarih, d.cari, d.islem_turu, d.belge_no, d.aciklama, d.tutar]);
    if (!r.rowCount) return hata(res, 404, 'Hareket bulunamadı');
    res.json({ guncellendi: true });
  } catch (e) { next(e); }
});

router.delete('/hareketler/:id', async (req, res, next) => {
  try {
    const r = await pool.query('DELETE FROM muh_hareketler WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return hata(res, 404, 'Hareket bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/* ═══════════════════════ ÖZET (cari bazında) ═══════════════════════ */
router.get('/ozet', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT h.cari, (m.id IS NOT NULL) AS musteri, ${TUR_TOPLAM}, count(*)::int AS hareket_sayisi
      FROM muh_hareketler h LEFT JOIN muh_musteriler m ON m.unvan = h.cari
      GROUP BY h.cari, m.id
      UNION ALL
      SELECT m.unvan, TRUE, 0, 0, 0, 0, 0 FROM muh_musteriler m
      WHERE NOT EXISTS (SELECT 1 FROM muh_hareketler h WHERE h.cari = m.unvan)
      ORDER BY 1`);
    res.json(rows.map(bakiyeEkle));
  } catch (e) { next(e); }
});

/* ═══════════════════════ EKSTRE ═══════════════════════ */
router.get('/ekstre', async (req, res, next) => {
  try {
    const cari = bos(req.query.cari);
    if (!cari) return hata(res, 400, 'Cari seçilmelidir');
    const { rows: [s] } = await pool.query(`SELECT ${TUR_TOPLAM} FROM muh_hareketler WHERE cari = $1`, [cari]);
    const { rows: yillar } = await pool.query(
      `SELECT DISTINCT EXTRACT(YEAR FROM tarih)::int AS yil FROM muh_hareketler WHERE cari = $1 AND tarih IS NOT NULL ORDER BY 1 DESC`, [cari]);
    const yil = sayiMi(req.query.yil) ? +req.query.yil : (yillar[0] ? yillar[0].yil : new Date().getFullYear());
    const { rows: satirlar } = await pool.query(`
      SELECT id, tarih::text AS tarih, cari, islem_turu, belge_no, aciklama, tutar::float8 AS tutar,
             borc::float8 AS borc, alacak::float8 AS alacak,
             SUM(borc - alacak) OVER (ORDER BY tarih NULLS FIRST, id)::float8 AS yuruyen_bakiye
      FROM muh_hareketler_v WHERE cari = $1 ORDER BY tarih NULLS FIRST, id`, [cari]);
    const { rows: [m] } = await pool.query('SELECT * FROM muh_musteriler WHERE unvan = $1', [cari]);
    res.json({
      cari, musteri: m || null, ozet: bakiyeEkle(s), yillar: yillar.map(y => y.yil), yil,
      aylik: await aylikDagilim(cari, yil), satirlar,
    });
  } catch (e) { next(e); }
});

/* ═══════════════════════ HİZMET KATALOĞU (Uygulama Fiyat Tablosu A:E) ═══════════════════════ */
router.get('/katalog', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, sira, ad, fiyat::float8 AS fiyat, periyot, secilebilir, secili FROM muh_hizmet_katalogu ORDER BY sira, id');
    res.json(rows);
  } catch (e) { next(e); }
});

function katalogDogrula(b) {
  const d = { ad: bos(b.ad), fiyat: bos(b.fiyat), periyot: bos(b.periyot), secilebilir: b.secilebilir !== false, secili: b.secili === true };
  if (!d.ad) return [null, 'Uygulama adı zorunludur'];
  if (d.fiyat !== null && !sayiMi(d.fiyat)) return [null, 'Fiyat sayı olmalıdır'];
  d.fiyat = d.fiyat === null ? null : Number(d.fiyat);
  return [d, null];
}

router.post('/katalog', async (req, res, next) => {
  try {
    const [d, h] = katalogDogrula(req.body);
    if (h) return hata(res, 400, h);
    const { rows: [r] } = await pool.query(
      `INSERT INTO muh_hizmet_katalogu (sira, ad, fiyat, periyot, secilebilir, secili)
       VALUES (COALESCE((SELECT max(sira) FROM muh_hizmet_katalogu), 0) + 1, $1,$2,$3,$4,$5) RETURNING id`,
      [d.ad, d.fiyat, d.periyot, d.secilebilir, d.secili]);
    res.status(201).json(r);
  } catch (e) { next(e); }
});

router.put('/katalog/:id', async (req, res, next) => {
  try {
    const [d, h] = katalogDogrula(req.body);
    if (h) return hata(res, 400, h);
    const r = await pool.query(
      'UPDATE muh_hizmet_katalogu SET ad=$2, fiyat=$3, periyot=$4, secilebilir=$5, secili=$6 WHERE id=$1',
      [req.params.id, d.ad, d.fiyat, d.periyot, d.secilebilir, d.secili]);
    if (!r.rowCount) return hata(res, 404, 'Kayıt bulunamadı');
    res.json({ guncellendi: true });
  } catch (e) { next(e); }
});

router.delete('/katalog/:id', async (req, res, next) => {
  try {
    const r = await pool.query('DELETE FROM muh_hizmet_katalogu WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return hata(res, 404, 'Kayıt bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/* ═══════════════════════ FİRMA HİZMETLERİ (Uygulama Fiyat Tablosu J:R) ═══════════════════════ */
router.get('/firma-hizmetleri', async (req, res, next) => {
  try {
    const { rows: yillar } = await pool.query('SELECT DISTINCT yil FROM muh_firma_hizmetleri ORDER BY yil DESC');
    const yil = sayiMi(req.query.yil) ? +req.query.yil : (yillar[0] ? yillar[0].yil : new Date().getFullYear());
    const { rows } = await pool.query(`
      SELECT id, yil, firma, birim, baslangic::text AS baslangic, hizmet, periyot, miktar::float8 AS miktar,
             birim_fiyat::float8 AS birim_fiyat, toplam::float8 AS toplam, sira
      FROM muh_firma_hizmetleri WHERE yil = $1 ORDER BY sira, id`, [yil]);
    res.json({ yil, yillar: yillar.map(y => y.yil), kayitlar: rows });
  } catch (e) { next(e); }
});

function firmaHizmetDogrula(b) {
  const d = {
    yil: b.yil, firma: bos(b.firma), birim: bos(b.birim), baslangic: bos(b.baslangic), hizmet: bos(b.hizmet),
    periyot: bos(b.periyot), miktar: b.miktar, birim_fiyat: b.birim_fiyat, toplam: b.toplam,
  };
  if (!sayiMi(d.yil)) return [null, 'Yıl zorunludur'];
  if (!d.firma) return [null, 'Firma zorunludur'];
  if (!d.hizmet) return [null, 'Hizmet zorunludur'];
  if (!sayiMi(d.miktar) || !sayiMi(d.birim_fiyat)) return [null, 'Miktar ve birim fiyat sayı olmalıdır'];
  if (d.baslangic && !tarihMi(d.baslangic)) return [null, 'Başlangıç tarihi YYYY-AA-GG olmalıdır'];
  d.yil = +d.yil; d.miktar = Number(d.miktar); d.birim_fiyat = Number(d.birim_fiyat);
  // Tablodaki formül: Toplam = Birim fiyat × Miktar (O*N). Elle girilen toplam varsa o kullanılır.
  d.toplam = sayiMi(d.toplam) ? Number(d.toplam) : d.miktar * d.birim_fiyat;
  return [d, null];
}

router.post('/firma-hizmetleri', async (req, res, next) => {
  try {
    const [d, h] = firmaHizmetDogrula(req.body);
    if (h) return hata(res, 400, h);
    // Yeni satır, aynı firmanın son satırının hemen altına yerleşir
    const { rows: [s] } = await pool.query(
      `SELECT COALESCE((SELECT max(sira) FROM muh_firma_hizmetleri WHERE yil=$1 AND firma=$2),
                       (SELECT max(sira) + 2 FROM muh_firma_hizmetleri WHERE yil=$1), 1) AS sira`, [d.yil, d.firma]);
    await pool.query('UPDATE muh_firma_hizmetleri SET sira = sira + 1 WHERE yil = $1 AND sira > $2', [d.yil, s.sira]);
    const { rows: [r] } = await pool.query(
      `INSERT INTO muh_firma_hizmetleri (yil, firma, birim, baslangic, hizmet, periyot, miktar, birim_fiyat, toplam, sira)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [d.yil, d.firma, d.birim, d.baslangic, d.hizmet, d.periyot, d.miktar, d.birim_fiyat, d.toplam, s.sira + 1]);
    res.status(201).json(r);
  } catch (e) { next(e); }
});

router.put('/firma-hizmetleri/:id', async (req, res, next) => {
  try {
    const [d, h] = firmaHizmetDogrula(req.body);
    if (h) return hata(res, 400, h);
    const r = await pool.query(
      `UPDATE muh_firma_hizmetleri SET yil=$2, firma=$3, birim=$4, baslangic=$5, hizmet=$6, periyot=$7, miktar=$8, birim_fiyat=$9, toplam=$10
       WHERE id=$1`,
      [req.params.id, d.yil, d.firma, d.birim, d.baslangic, d.hizmet, d.periyot, d.miktar, d.birim_fiyat, d.toplam]);
    if (!r.rowCount) return hata(res, 404, 'Kayıt bulunamadı');
    res.json({ guncellendi: true });
  } catch (e) { next(e); }
});

router.delete('/firma-hizmetleri/:id', async (req, res, next) => {
  try {
    const r = await pool.query('DELETE FROM muh_firma_hizmetleri WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return hata(res, 404, 'Kayıt bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/* ═══════════════════════ TEKLİFLER (Teklif Mektubu) ═══════════════════════ */
const teklifToplam = (t, kalemler) => {
  const ara = kalemler.reduce((a, k) => a + k.miktar * k.birim_fiyat, 0);     // G25 = SUM(G16:G24)
  const iskonto = ara * t.iskonto_orani;                                       // G26 = G25*F26
  const matrah = ara - iskonto;                                                // G27 = G25-G26
  const kdv = matrah * t.kdv_orani;                                            // G28 = G27*F28
  return { ara_toplam: ara, iskonto, matrah, kdv, genel_toplam: matrah + kdv }; // G29 = G27+G28
};

const TEKLIF_SEC = `
  SELECT t.id, t.teklif_no, t.duzenleme_tarihi::text AS duzenleme_tarihi, t.gecerlilik_tarihi::text AS gecerlilik_tarihi,
         t.durum, t.musteri_id, t.iskonto_orani::float8 AS iskonto_orani, t.kdv_orani::float8 AS kdv_orani,
         t.para_birimi, t.odeme_sekli, t.gecerlilik_notu, t.not_metni, m.unvan AS musteri_unvan
  FROM muh_teklifler t LEFT JOIN muh_musteriler m ON m.id = t.musteri_id`;
const KALEM_SEC = `SELECT id, teklif_id, sira, aciklama, periyot, miktar::float8 AS miktar, birim_fiyat::float8 AS birim_fiyat
                   FROM muh_teklif_kalemleri`;

router.get('/teklifler', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`${TEKLIF_SEC} ORDER BY t.duzenleme_tarihi DESC, t.id DESC`);
    const { rows: kalemler } = await pool.query(KALEM_SEC);
    res.json(rows.map(t => ({ ...t, ...teklifToplam(t, kalemler.filter(k => k.teklif_id === t.id)) })));
  } catch (e) { next(e); }
});

router.get('/teklifler/yeni-no', async (req, res, next) => {
  try {
    const yil = new Date().getFullYear();
    const { rows: [r] } = await pool.query(
      `SELECT COALESCE(max(substring(teklif_no FROM '^TEK-${yil}-(\\d+)$')::int), 0) + 1 AS n FROM muh_teklifler`);
    res.json({ teklif_no: `TEK-${yil}-${String(r.n).padStart(4, '0')}` });
  } catch (e) { next(e); }
});

router.get('/teklifler/:id', async (req, res, next) => {
  try {
    const { rows: [t] } = await pool.query(`${TEKLIF_SEC} WHERE t.id = $1`, [req.params.id]);
    if (!t) return hata(res, 404, 'Teklif bulunamadı');
    const { rows: kalemler } = await pool.query(`${KALEM_SEC} WHERE teklif_id = $1 ORDER BY sira, id`, [t.id]);
    const { rows: [musteri] } = await pool.query('SELECT * FROM muh_musteriler WHERE id = $1', [t.musteri_id || 0]);
    const { rows: firma } = await pool.query('SELECT anahtar, etiket, deger FROM muh_firma_bilgisi ORDER BY sira');
    const { rows: sartlar } = await pool.query('SELECT sira, baslik, metin FROM muh_teklif_sartlari ORDER BY sira');
    res.json({ ...t, kalemler, musteri: musteri || null, firma, sartlar, ...teklifToplam(t, kalemler) });
  } catch (e) { next(e); }
});

function teklifDogrula(b) {
  const d = {
    teklif_no: bos(b.teklif_no), duzenleme_tarihi: bos(b.duzenleme_tarihi), gecerlilik_tarihi: bos(b.gecerlilik_tarihi),
    durum: bos(b.durum) || 'Onay Bekliyor', musteri_id: sayiMi(b.musteri_id) ? +b.musteri_id : null,
    iskonto_orani: sayiMi(b.iskonto_orani) ? Number(b.iskonto_orani) : 0,
    kdv_orani: sayiMi(b.kdv_orani) ? Number(b.kdv_orani) : 0.20,
    para_birimi: bos(b.para_birimi), odeme_sekli: bos(b.odeme_sekli), gecerlilik_notu: bos(b.gecerlilik_notu), not_metni: bos(b.not_metni),
    kalemler: Array.isArray(b.kalemler) ? b.kalemler : [],
  };
  if (!d.teklif_no) return [null, 'Teklif no zorunludur'];
  if (!d.duzenleme_tarihi || !tarihMi(d.duzenleme_tarihi)) return [null, 'Düzenleme tarihi zorunludur'];
  if (d.gecerlilik_tarihi && !tarihMi(d.gecerlilik_tarihi)) return [null, 'Geçerlilik tarihi YYYY-AA-GG olmalıdır'];
  if (d.iskonto_orani < 0 || d.iskonto_orani >= 1) return [null, 'İskonto oranı 0 ile 1 arasında olmalıdır'];
  for (const k of d.kalemler) {
    if (!bos(k.aciklama)) return [null, 'Her kalemin açıklaması olmalıdır'];
    if (!sayiMi(k.miktar) || !sayiMi(k.birim_fiyat)) return [null, `"${k.aciklama}" için miktar ve birim fiyat sayı olmalıdır`];
  }
  return [d, null];
}

async function teklifKaydet(c, id, d) {
  const alanlar = [d.teklif_no, d.duzenleme_tarihi, d.gecerlilik_tarihi, d.durum, d.musteri_id, d.iskonto_orani, d.kdv_orani,
                   d.para_birimi, d.odeme_sekli, d.gecerlilik_notu, d.not_metni];
  if (id) {
    const r = await c.query(
      `UPDATE muh_teklifler SET teklif_no=$2, duzenleme_tarihi=$3, gecerlilik_tarihi=$4, durum=$5, musteri_id=$6, iskonto_orani=$7,
              kdv_orani=$8, para_birimi=$9, odeme_sekli=$10, gecerlilik_notu=$11, not_metni=$12, guncelleme=now() WHERE id=$1`,
      [id, ...alanlar]);
    if (!r.rowCount) return null;
    await c.query('DELETE FROM muh_teklif_kalemleri WHERE teklif_id = $1', [id]);
  } else {
    const { rows: [r] } = await c.query(
      `INSERT INTO muh_teklifler (teklif_no, duzenleme_tarihi, gecerlilik_tarihi, durum, musteri_id, iskonto_orani, kdv_orani,
                                  para_birimi, odeme_sekli, gecerlilik_notu, not_metni)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, alanlar);
    id = r.id;
  }
  for (const [i, k] of d.kalemler.entries()) {
    await c.query(
      'INSERT INTO muh_teklif_kalemleri (teklif_id, sira, aciklama, periyot, miktar, birim_fiyat) VALUES ($1,$2,$3,$4,$5,$6)',
      [id, i + 1, bos(k.aciklama), bos(k.periyot), Number(k.miktar), Number(k.birim_fiyat)]);
  }
  return id;
}

for (const [yol, yontem] of [['/teklifler', 'post'], ['/teklifler/:id', 'put']]) {
  router[yontem](yol, async (req, res, next) => {
    const [d, h] = teklifDogrula(req.body);
    if (h) return hata(res, 400, h);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const id = await teklifKaydet(c, yontem === 'put' ? req.params.id : null, d);
      if (!id) { await c.query('ROLLBACK'); return hata(res, 404, 'Teklif bulunamadı'); }
      await c.query('COMMIT');
      res.status(yontem === 'post' ? 201 : 200).json({ id });
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      if (e.code === '23505') return hata(res, 409, 'Bu teklif numarası zaten kullanılıyor');
      next(e);
    } finally { c.release(); }
  });
}

router.delete('/teklifler/:id', async (req, res, next) => {
  try {
    const r = await pool.query('DELETE FROM muh_teklifler WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return hata(res, 404, 'Teklif bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

router.get('/teklif-sartlari', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT sira, baslik, metin FROM muh_teklif_sartlari ORDER BY sira');
    res.json(rows);
  } catch (e) { next(e); }
});

module.exports = router;
