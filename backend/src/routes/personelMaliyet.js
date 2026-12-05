/**
 * Personel maliyeti — personel kartları (elle / İK programından aktarım), yasal parametreler, hesaplama
 * Hesap kuralları: src/services/personelMaliyet.js
 */
const { Router } = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const pool = require('../db/pool');
const { requireRole } = require('../middleware/auth');
const { hesapla } = require('../services/personelMaliyet');

const router = Router();
// Ücret bilgisi içerir: yalnızca yöneticiler erişir
router.use(requireRole('admin'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const hata = (res, kod, mesaj) => res.status(kod).json({ hata: mesaj });

const KADEMELER = {
  personel: 'Personel', uzman: 'Uzman', yonetici: 'Yönetici', mudur_yardimcisi: 'Müdür Yardımcısı',
  mudur: 'Müdür', direktor: 'Direktör', genel_mudur_yardimcisi: 'Genel Müdür Yardımcısı', genel_mudur: 'Genel Müdür',
};
const YAKALAR = { mavi: 'Mavi yaka', beyaz: 'Beyaz yaka' };
const SAYI_ALANLARI = ['brut_ucret', 'yillik_ikramiye', 'yemek', 'yol', 'saglik_sigortasi', 'bes', 'diger_yan_hak',
  'aylik_fazla_mesai_saat', 'kullanilmamis_izin_gun'];
const ALANLAR = ['sicil_no', 'ad_soyad', 'departman', 'yaka', 'kademe', 'ise_giris', 'cikis', 'dogum_tarihi', ...SAYI_ALANLARI];

/** Başlık / değer eşleştirmesi için: küçük harf, Türkçe karakter ve noktalama yok */
const sade = (s) => String(s ?? '').toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');
const metin = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());

function sayiCoz(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/\s|₺|TL/gi, '');
  if (s === '') return null;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');                                               // 45.000
  else if (/,\d{1,2}$/.test(s) || (s.includes(',') && !s.includes('.'))) s = s.replace(/\./g, '').replace(',', '.');   // 45.000,50
  else s = s.replace(/,/g, '');                                                                                // 45,000.50
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
function tarihCoz(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : 'hata';
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return 'hata';
}
const gecerliTarih = (s) => s && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
/** Tanınan kademe → kısa anahtar; İK programının kendi kademesi (ör. "Şef / Takım Lideri") → yazıldığı gibi */
const kademeCoz = (v) => {
  const m = metin(v);
  if (!m) return null;
  if (KADEMELER[m]) return m;
  const x = sade(m);
  return Object.keys(KADEMELER).find(k => sade(KADEMELER[k]) === x || sade(k) === x) || m;
};
/** İK dökümlerinin alt satırındaki "TOPLAM", "ORTALAMA" gibi özet satırları */
const ozetSatiriMi = (r) => {
  const ilk = metin(r.find(c => metin(c)));
  return !!ilk && /^(genel\s*)?(toplam|ortalama|ort\.)/i.test(ilk.toLocaleLowerCase('tr'));
};
const yakaCoz = (v) => {
  if (!metin(v)) return null;
  const x = sade(v).replace(/yaka$/, '');
  return x === 'mavi' || x === 'beyaz' ? x : 'hata';
};

/** Elle girilen ve aktarılan kayıt için ortak doğrulama → { kayit, hatalar[] } */
function dogrula(g) {
  const h = [];
  const k = {
    sicil_no: metin(g.sicil_no), ad_soyad: metin(g.ad_soyad), departman: metin(g.departman),
    yaka: yakaCoz(g.yaka), kademe: kademeCoz(g.kademe),
    ise_giris: tarihCoz(g.ise_giris), cikis: tarihCoz(g.cikis), dogum_tarihi: tarihCoz(g.dogum_tarihi),
  };
  if (!k.ad_soyad) h.push('Ad soyad zorunlu');
  if (k.yaka === 'hata') h.push(`Yaka "${g.yaka}" tanınmadı (Mavi / Beyaz)`);
  for (const [a, ad] of [['ise_giris', 'İşe giriş'], ['cikis', 'Çıkış'], ['dogum_tarihi', 'Doğum tarihi']]) {
    if (k[a] && (k[a] === 'hata' || !gecerliTarih(k[a]))) h.push(`${ad} tarihi "${g[a]}" okunamadı`);
  }
  if (!k.ise_giris) h.push('İşe giriş tarihi zorunlu');
  if (k.ise_giris && k.cikis && k.cikis < k.ise_giris) h.push('Çıkış tarihi işe girişten önce olamaz');
  for (const a of SAYI_ALANLARI) {
    const v = sayiCoz(g[a]);
    if (Number.isNaN(v)) h.push(`${a} "${g[a]}" sayı değil`);
    else if (v !== null && v < 0) h.push(`${a} eksi olamaz`);
    k[a] = v ?? 0;
  }
  if (!(sayiCoz(g.brut_ucret) > 0)) h.push('Brüt ücret zorunlu');
  return { kayit: k, hatalar: h };
}

function varlikDogrula(liste) {
  const h = [];
  const v = (Array.isArray(liste) ? liste : []).map((x, i) => {
    const r = { ad: metin(x.ad), bedel: sayiCoz(x.bedel), faydali_omur_yil: sayiCoz(x.faydali_omur_yil), alim_tarihi: tarihCoz(x.alim_tarihi) };
    if (!r.ad) h.push(`Varlık ${i + 1}: ad zorunlu`);
    if (!(r.bedel >= 0)) h.push(`Varlık ${i + 1}: bedel geçersiz`);
    if (!(r.faydali_omur_yil > 0)) h.push(`Varlık ${i + 1}: faydalı ömür geçersiz`);
    if (!gecerliTarih(r.alim_tarihi)) h.push(`Varlık ${i + 1}: alım tarihi geçersiz`);
    return r;
  });
  return { varliklar: v, hatalar: h };
}

const PERSONEL_SORGU = `
  SELECT p.*, to_char(p.ise_giris,'YYYY-MM-DD') AS ise_giris, to_char(p.cikis,'YYYY-MM-DD') AS cikis,
         to_char(p.dogum_tarihi,'YYYY-MM-DD') AS dogum_tarihi,
         COALESCE((SELECT json_agg(json_build_object('id', v.id, 'ad', v.ad, 'bedel', v.bedel::float8,
                    'faydali_omur_yil', v.faydali_omur_yil::float8, 'alim_tarihi', to_char(v.alim_tarihi,'YYYY-MM-DD')) ORDER BY v.id)
                   FROM pm_varliklar v WHERE v.personel_id = p.id), '[]') AS varliklar
  FROM pm_personel p`;
const sayilastir = (r) => ({ ...r, ...Object.fromEntries(SAYI_ALANLARI.map(a => [a, Number(r[a])])) });

/* ═══════════════════════ PERSONEL ═══════════════════════ */
router.get('/personel', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`${PERSONEL_SORGU} ORDER BY p.departman NULLS LAST, p.ad_soyad`);
    res.json({ kayitlar: rows.map(sayilastir), kademeler: KADEMELER, yakalar: YAKALAR });
  } catch (e) { next(e); }
});

async function personelYaz(req, res, next, id) {
  const { kayit, hatalar } = dogrula(req.body || {});
  const v = varlikDogrula(req.body?.varliklar);
  if (hatalar.length || v.hatalar.length) return hata(res, 400, [...hatalar, ...v.hatalar].join(' · '));
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const deg = ALANLAR.map(a => kayit[a]);
    let pid = id;
    if (id) {
      const { rowCount } = await c.query(
        `UPDATE pm_personel SET ${ALANLAR.map((a, i) => `${a} = $${i + 1}`).join(', ')}, guncelleme = now() WHERE id = $${ALANLAR.length + 1}`,
        [...deg, id]);
      if (!rowCount) { await c.query('ROLLBACK'); return hata(res, 404, 'Personel bulunamadı'); }
      await c.query('DELETE FROM pm_varliklar WHERE personel_id = $1', [id]);
    } else {
      const { rows: [r] } = await c.query(
        `INSERT INTO pm_personel (${ALANLAR.join(',')}, kaynak) VALUES (${ALANLAR.map((_, i) => `$${i + 1}`).join(',')}, 'elle') RETURNING id`, deg);
      pid = r.id;
    }
    for (const x of v.varliklar) {
      await c.query('INSERT INTO pm_varliklar (personel_id, ad, bedel, faydali_omur_yil, alim_tarihi) VALUES ($1,$2,$3,$4,$5)',
        [pid, x.ad, x.bedel, x.faydali_omur_yil, x.alim_tarihi]);
    }
    await c.query('COMMIT');
    const { rows: [p] } = await pool.query(`${PERSONEL_SORGU} WHERE p.id = $1`, [pid]);
    res.status(id ? 200 : 201).json(sayilastir(p));
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (e.code === '23505') return hata(res, 409, 'Bu sicil numarasıyla kayıtlı bir personel zaten var');
    next(e);
  } finally { c.release(); }
}
router.post('/personel', (req, res, next) => personelYaz(req, res, next, null));
router.put('/personel/:id', (req, res, next) => personelYaz(req, res, next, +req.params.id));

router.delete('/personel/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM pm_personel WHERE id = $1', [req.params.id]);
    if (!rowCount) return hata(res, 404, 'Personel bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/* ═══════════════════════ İK PROGRAMINDAN AKTARIM ═══════════════════════ */
const SABLON_BASLIKLAR = [
  ['sicil_no', 'Sicil No'], ['ad_soyad', 'Ad Soyad'], ['departman', 'Departman'], ['yaka', 'Yaka'], ['kademe', 'Kademe'],
  ['ise_giris', 'İşe Giriş Tarihi'], ['cikis', 'Çıkış Tarihi'], ['dogum_tarihi', 'Doğum Tarihi'],
  ['brut_ucret', 'Aylık Brüt Ücret'], ['yillik_ikramiye', 'Yıllık İkramiye'], ['yemek', 'Aylık Yemek'], ['yol', 'Aylık Yol'],
  ['saglik_sigortasi', 'Aylık Özel Sağlık Sigortası'], ['bes', 'Aylık BES İşveren Katkısı'], ['diger_yan_hak', 'Aylık Diğer Yan Hak'],
  ['aylik_fazla_mesai_saat', 'Aylık Fazla Mesai Saati'], ['kullanilmamis_izin_gun', 'Kullanılmamış İzin Günü'],
];
/** İK programlarının farklı başlık adları → alan */
const ESANLAMLILAR = {
  sicil_no: ['sicil', 'sicilno', 'personelno', 'personelkodu', 'sicilnumarasi'],
  ad_soyad: ['adsoyad', 'adisoyadi', 'adsoyadi', 'personel', 'personeladi', 'calisan'],
  departman: ['departman', 'bolum', 'birim', 'departmanadi'],
  yaka: ['yaka', 'yakatipi', 'yakaturu'],
  kademe: ['kademe', 'unvankademesi', 'seviye', 'pozisyonseviyesi', 'gorevseviyesi'],
  ise_giris: ['isegiris', 'isegiristarihi', 'giristarihi', 'isebaslama','isebaslamatarihi'],
  cikis: ['cikis', 'cikistarihi', 'istencikis', 'istencikistarihi'],
  dogum_tarihi: ['dogumtarihi', 'dogum'],
  brut_ucret: ['aylikbrutucret', 'brutucret', 'brutmaas', 'aylikbrut', 'brut'],
  yillik_ikramiye: ['yillikikramiye', 'ikramiye'],
  yemek: ['aylikyemek', 'yemek', 'yemekyardimi'],
  yol: ['aylikyol', 'yol', 'yolyardimi'],
  saglik_sigortasi: ['aylikozelsagliksigortasi', 'ozelsagliksigortasi', 'sagliksigortasi', 'oss'],
  bes: ['aylikbesisverenkatkisi', 'besisverenkatkisi', 'bes'],
  diger_yan_hak: ['aylikdigeryanhak', 'digeryanhak', 'digeryanhaklar', 'yanhak'],
  aylik_fazla_mesai_saat: ['aylikfazlamesaisaati', 'fazlamesaisaati', 'fazlamesai', 'fmsaat'],
  kullanilmamis_izin_gun: ['kullanilmamisizingunu', 'izinbakiyesi', 'kalanizin', 'kalanizingunu'],
};

router.get('/ik-sablon', (req, res) => {
  const ws = XLSX.utils.aoa_to_sheet([SABLON_BASLIKLAR.map(b => b[1])]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Personel');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="personel-maliyet-sablon.xlsx"');
  res.send(buf);
});

/** Dosyayı okur ve doğrular; kaydet=1 ise sicil numarasına göre ekler/günceller */
router.post('/ik-aktar', upload.single('dosya'), async (req, res, next) => {
  if (!req.file) return hata(res, 400, 'Dosya seçilmedi (.xlsx, .xls veya .csv)');
  let satirlar;
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: false, raw: false, codepage: 65001 });
    satirlar = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
  } catch {
    return hata(res, 400, 'Dosya okunamadı');
  }
  const basSatir = satirlar.findIndex(r => r.some(c => metin(c)));
  if (basSatir < 0) return hata(res, 400, 'Dosya boş');
  const basliklar = satirlar[basSatir].map(sade);
  const sutun = {};
  const taninmayan = [];
  basliklar.forEach((b, i) => {
    if (!b) return;
    const alan = Object.keys(ESANLAMLILAR).find(a => ESANLAMLILAR[a].includes(b));
    if (alan && sutun[alan] === undefined) sutun[alan] = i;
    else if (!alan) taninmayan.push(satirlar[basSatir][i]);
  });
  const eksikSutun = ['sicil_no', 'ad_soyad', 'ise_giris', 'brut_ucret'].filter(a => sutun[a] === undefined);
  if (eksikSutun.length) {
    return hata(res, 400, `Zorunlu sütun bulunamadı: ${eksikSutun.map(a => SABLON_BASLIKLAR.find(b => b[0] === a)[1]).join(', ')}`);
  }

  const gecerli = [], hatali = [], atlanan = [], gorulen = new Set();
  satirlar.slice(basSatir + 1).forEach((r, i) => {
    if (!r.some(c => metin(c))) return;
    if (ozetSatiriMi(r)) { atlanan.push({ satir: basSatir + i + 2, metin: metin(r.find(c => metin(c))) }); return; }
    const ham = Object.fromEntries(Object.entries(sutun).map(([a, idx]) => [a, r[idx]]));
    const { kayit, hatalar } = dogrula(ham);
    if (!kayit.sicil_no) hatalar.push('Sicil no zorunlu (aktarımda eşleştirme anahtarı)');
    else if (gorulen.has(kayit.sicil_no)) hatalar.push(`Sicil no ${kayit.sicil_no} dosyada tekrar ediyor`);
    if (kayit.sicil_no) gorulen.add(kayit.sicil_no);
    const satir = basSatir + i + 2;
    if (hatalar.length) hatali.push({ satir, sicil_no: kayit.sicil_no, ad_soyad: kayit.ad_soyad, hatalar });
    else gecerli.push({ satir, ...kayit });
  });

  const kaydet = req.body?.kaydet === '1';
  if (!kaydet) return res.json({ gecerli, hatali, atlanan, taninmayan_sutunlar: taninmayan, kaydedildi: false });
  if (hatali.length) return hata(res, 400, 'Hatalı satırlar düzeltilmeden aktarım yapılmaz');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    let eklenen = 0, guncellenen = 0;
    // Dosyada bulunmayan sütunlar mevcut kayıtta korunur
    const yazilan = ALANLAR.filter(a => a === 'sicil_no' || sutun[a] !== undefined);
    for (const k of gecerli) {
      const { rows: [r] } = await c.query(
        `INSERT INTO pm_personel (${yazilan.join(',')}, kaynak, aktarim_tarihi)
         VALUES (${yazilan.map((_, i) => `$${i + 1}`).join(',')}, 'ik', now())
         ON CONFLICT (sicil_no) DO UPDATE SET ${yazilan.filter(a => a !== 'sicil_no').map(a => `${a} = EXCLUDED.${a}`).join(', ')},
           kaynak = 'ik', aktarim_tarihi = now(), guncelleme = now()
         RETURNING (xmax = 0) AS yeni`,
        yazilan.map(a => k[a]));
      if (r.yeni) eklenen++; else guncellenen++;
    }
    await c.query('COMMIT');
    res.json({ kaydedildi: true, eklenen, guncellenen, atlanan, taninmayan_sutunlar: taninmayan });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    next(e);
  } finally { c.release(); }
});

/* ═══════════════════════ PARAMETRELER ═══════════════════════ */
const PARAMETRE_TANIMLARI = {
  asgari_ucret_brut:      { ad: 'Brüt asgari ücret (SGK alt sınırı)', birim: 'TL' },
  sgk_tavan:              { ad: 'SGK prime esas kazanç üst sınırı', birim: 'TL' },
  sgk_isveren_orani:      { ad: 'SGK işveren prim oranı', birim: '%' },
  issizlik_isveren_orani: { ad: 'İşsizlik sigortası işveren oranı', birim: '%' },
  sgk_tesvik_puani:       { ad: 'SGK işveren teşvik indirimi', birim: 'puan' },
  kidem_tavani:           { ad: 'Kıdem tazminatı tavanı', birim: 'TL' },
  fazla_mesai_carpani:    { ad: 'Fazla mesai çarpanı', birim: '×' },
  aylik_calisma_saati:    { ad: 'Aylık çalışma saati (saat ücreti böleni)', birim: 'saat' },
};

router.get('/parametreler', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger::float8 AS deger, kaynak
                                       FROM pm_parametreler ORDER BY anahtar, baslangic`);
    res.json({ kayitlar: rows, tanimlar: PARAMETRE_TANIMLARI });
  } catch (e) { next(e); }
});

router.put('/parametreler', async (req, res, next) => {
  try {
    const { baslangic, anahtar, kaynak } = req.body || {};
    const deger = sayiCoz(req.body?.deger);
    if (!PARAMETRE_TANIMLARI[anahtar]) return hata(res, 400, 'Parametre tanınmadı');
    if (!gecerliTarih(baslangic)) return hata(res, 400, 'Geçerlilik başlangıcı geçersiz');
    if (deger === null || Number.isNaN(deger) || deger < 0) return hata(res, 400, 'Değer geçersiz');
    await pool.query(`INSERT INTO pm_parametreler (baslangic, anahtar, deger, kaynak) VALUES ($1,$2,$3,$4)
                      ON CONFLICT (baslangic, anahtar) DO UPDATE SET deger = EXCLUDED.deger, kaynak = EXCLUDED.kaynak`,
      [baslangic, anahtar, deger, metin(kaynak)]);
    res.json({ kaydedildi: true });
  } catch (e) { next(e); }
});

router.delete('/parametreler', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM pm_parametreler WHERE baslangic = $1 AND anahtar = $2',
      [req.query.baslangic, req.query.anahtar]);
    if (!rowCount) return hata(res, 404, 'Parametre bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/* ═══════════════════════ HESAPLAMA ═══════════════════════ */
/**
 * body: { secim: { personel_ids?, departmanlar?, yakalar?, kademeler?, cikanlar_dahil? },
 *         donem: { tur, baslangic?, bitis? }, hesap_tarihi, ucret_artis_yuzde?, tavan_artis_yuzde?, grupla? }
 * Seçim alanları birlikte (VE) uygulanır; boş bırakılan alan filtre değildir.
 */
router.post('/hesapla', async (req, res, next) => {
  try {
    const s = req.body?.secim || {};
    const kosul = [], deg = [];
    const ekle = (sql, v) => { deg.push(v); kosul.push(sql.replace('$', `$${deg.length}`)); };
    if (Array.isArray(s.personel_ids) && s.personel_ids.length) ekle('p.id = ANY($::int[])', s.personel_ids.map(Number));
    if (Array.isArray(s.departmanlar) && s.departmanlar.length) ekle('p.departman = ANY($::text[])', s.departmanlar);
    if (Array.isArray(s.yakalar) && s.yakalar.length) ekle('p.yaka = ANY($::text[])', s.yakalar);
    if (Array.isArray(s.kademeler) && s.kademeler.length) ekle('p.kademe = ANY($::text[])', s.kademeler);
    const { rows: personeller } = await pool.query(
      `${PERSONEL_SORGU}${kosul.length ? ' WHERE ' + kosul.join(' AND ') : ''} ORDER BY p.departman NULLS LAST, p.ad_soyad`, deg);
    if (!personeller.length) return hata(res, 400, 'Seçime uyan personel yok');
    const { rows: parametreler } = await pool.query(`SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger FROM pm_parametreler`);
    try {
      res.json(hesapla(personeller, parametreler, req.body));
    } catch (e) {
      return hata(res, 400, e.message);
    }
  } catch (e) { next(e); }
});

module.exports = router;
