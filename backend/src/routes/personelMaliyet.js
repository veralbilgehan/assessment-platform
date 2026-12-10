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
const { raporUret } = require('../services/personelMaliyetRaporu');
const { degerlemeBelgesi, degerlemeEkSayfalari } = require('../services/degerlemeRaporu');
const { zipYaz } = require('../services/zip');
const katki = require('../services/personelKatki');
const { katkiBelgesi } = require('../services/katkiRaporu');
const { humaniusBelgesi } = require('../services/humaniusRaporu');
const crypto = require('crypto');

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

/**
 * İK dosyasını (xlsx / xls / csv) okur ve satırları doğrular.
 * @returns { gecerli, hatali, atlanan, taninmayan, sutun, veriSatiri } — okunamazsa { hata }
 */
function ikDosyasiCoz(buffer) {
  let satirlar;
  try {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false, raw: false, codepage: 65001 });
    satirlar = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
  } catch {
    return { hata: 'Dosya okunamadı' };
  }
  const basSatir = satirlar.findIndex(r => r.some(c => metin(c)));
  if (basSatir < 0) return { hata: 'Dosya boş' };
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
    return { hata: `Zorunlu sütun bulunamadı: ${eksikSutun.map(a => SABLON_BASLIKLAR.find(b => b[0] === a)[1]).join(', ')}` };
  }

  const gecerli = [], hatali = [], atlanan = [], gorulen = new Set();
  let veriSatiri = 0;
  satirlar.slice(basSatir + 1).forEach((r, i) => {
    if (!r.some(c => metin(c))) return;
    if (ozetSatiriMi(r)) { atlanan.push({ satir: basSatir + i + 2, metin: metin(r.find(c => metin(c))) }); return; }
    veriSatiri++;
    const ham = Object.fromEntries(Object.entries(sutun).map(([a, idx]) => [a, r[idx]]));
    const { kayit, hatalar } = dogrula(ham);
    if (!kayit.sicil_no) hatalar.push('Sicil no zorunlu (aktarımda eşleştirme anahtarı)');
    else if (gorulen.has(kayit.sicil_no)) hatalar.push(`Sicil no ${kayit.sicil_no} dosyada tekrar ediyor`);
    if (kayit.sicil_no) gorulen.add(kayit.sicil_no);
    const satir = basSatir + i + 2;
    if (hatalar.length) hatali.push({ satir, sicil_no: kayit.sicil_no, ad_soyad: kayit.ad_soyad, hatalar });
    else gecerli.push({ satir, ...kayit });
  });
  return { gecerli, hatali, atlanan, taninmayan, sutun, veriSatiri };
}

/** Dosyayı okur ve doğrular; kaydet=1 ise sicil numarasına göre ekler/günceller */
router.post('/ik-aktar', upload.single('dosya'), async (req, res, next) => {
  if (!req.file) return hata(res, 400, 'Dosya seçilmedi (.xlsx, .xls veya .csv)');
  const cozum = ikDosyasiCoz(req.file.buffer);
  if (cozum.hata) return hata(res, 400, cozum.hata);
  const { gecerli, hatali, atlanan, taninmayan, sutun } = cozum;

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
async function seciliPersonel(s = {}) {
  const kosul = [], deg = [];
  const ekle = (sql, v) => { deg.push(v); kosul.push(sql.replace('$', `$${deg.length}`)); };
  if (Array.isArray(s.personel_ids) && s.personel_ids.length) ekle('p.id = ANY($::int[])', s.personel_ids.map(Number));
  if (Array.isArray(s.departmanlar) && s.departmanlar.length) ekle('p.departman = ANY($::text[])', s.departmanlar);
  if (Array.isArray(s.yakalar) && s.yakalar.length) ekle('p.yaka = ANY($::text[])', s.yakalar);
  if (Array.isArray(s.kademeler) && s.kademeler.length) ekle('p.kademe = ANY($::text[])', s.kademeler);
  const { rows } = await pool.query(
    `${PERSONEL_SORGU}${kosul.length ? ' WHERE ' + kosul.join(' AND ') : ''} ORDER BY p.departman NULLS LAST, p.ad_soyad`, deg);
  return rows;
}

/** Raporun başlığında seçimin okunur özeti */
function secimMetni(s = {}) {
  const parca = [];
  if (s.personel_ids?.length) parca.push(`${s.personel_ids.length} seçili kişi`);
  if (s.departmanlar?.length) parca.push(`departman: ${s.departmanlar.join(', ')}`);
  if (s.yakalar?.length) parca.push(`yaka: ${s.yakalar.map(y => YAKALAR[y] || y).join(', ')}`);
  if (s.kademeler?.length) parca.push(`kademe: ${s.kademeler.map(k => KADEMELER[k] || k).join(', ')}`);
  return parca.length ? parca.join('; ') : 'tüm personel';
}

router.post('/hesapla', async (req, res, next) => {
  try {
    const personeller = await seciliPersonel(req.body?.secim);
    if (!personeller.length) return hata(res, 400, 'Seçime uyan personel yok');
    const { rows: parametreler } = await pool.query(`SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger FROM pm_parametreler`);
    try {
      res.json(hesapla(personeller, parametreler, req.body));
    } catch (e) {
      return hata(res, 400, e.message);
    }
  } catch (e) { next(e); }
});

/* ═══════════════════════ EXCEL RAPORU ═══════════════════════ */
const RAPOR_DONEMLERI = ['gunluk', 'aylik', 'yillik', 'yil5', 'yil10', 'yil20', 'yil25', 'tum'];
const RAPOR_AYRINTI = ['aylik', 'yillik', 'tum'];

/**
 * body: { secim, hesap_tarihi, ucret_artis_yuzde?, tavan_artis_yuzde? }
 * Kayıtlı personel kartları ve parametrelerle tüm standart dönemleri hesaplar, .xlsx döndürür.
 */
router.post('/rapor', async (req, res, next) => {
  try {
    const body = req.body || {};
    const personeller = await seciliPersonel(body.secim);
    if (!personeller.length) return hata(res, 400, 'Seçime uyan personel yok');
    const { rows: parametreler } = await pool.query(
      `SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger::float8 AS deger, kaynak FROM pm_parametreler`);
    const istek = {
      hesap_tarihi: body.hesap_tarihi,
      ucret_artis_yuzde: Number(body.ucret_artis_yuzde) || 0,
      tavan_artis_yuzde: Number(body.tavan_artis_yuzde) || 0,
    };
    let senaryolar;
    try {
      senaryolar = RAPOR_DONEMLERI.map(tur => ({ kod: tur, ...hesapla(personeller, parametreler, { ...istek, donem: { tur } }) }));
    } catch (e) {
      return hata(res, 400, e.message);
    }
    const buf = raporUret({
      senaryolar, ayrinti: RAPOR_AYRINTI, parametreler, tanimlar: PARAMETRE_TANIMLARI,
      kademeler: KADEMELER, yakalar: YAKALAR,
      bilgi: { ...istek, kisi_sayisi: personeller.length, secim_metni: secimMetni(body.secim) },
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="personel-maliyet-raporu-${istek.hesap_tarihi}.xlsx"`);
    res.send(buf);
  } catch (e) { next(e); }
});

/* ═══════════════════════ DEĞERLEME VE DENETİM RAPORU ═══════════════════════ */
/** Rapor formunda değiştirilebilen alanlar (kaynak veri değişmez, yalnızca rapora uygulanır) */
const DUZENLENEBILIR = [...SAYI_ALANLARI, 'cikis'];

/**
 * Kaynak kayıtlara formdaki düzeltmeleri uygular.
 * istek: { duzenlemeler: { anahtar: { alan: değer } }, cikarilanlar: [anahtar], planli: [{ departman, yaka, kademe, kisi_sayisi, brut_ucret, yillik_ikramiye, aylik_yan_hak, ise_giris }] }
 * @returns { kisiler, degisiklikler, cikarilanlar, planli, hatalar }
 */
function duzeltmeleriUygula(kaynak, istek) {
  const hatalar = [];
  const harita = new Map(kaynak.map(k => [k.anahtar, k]));
  const cikar = new Set((Array.isArray(istek.cikarilanlar) ? istek.cikarilanlar : []).map(String));
  const duz = istek.duzenlemeler && typeof istek.duzenlemeler === 'object' && !Array.isArray(istek.duzenlemeler) ? istek.duzenlemeler : {};
  for (const a of [...cikar, ...Object.keys(duz)]) if (!harita.has(a)) hatalar.push(`Kaynakta bulunmayan kayıt: ${a}`);

  const kisiler = [], degisiklikler = [], cikarilanlar = [];
  for (const k of kaynak) {
    if (cikar.has(k.anahtar)) { cikarilanlar.push(k); continue; }
    const d = duz[k.anahtar] || {};
    const birlesik = { ...k };
    for (const [alan, deger] of Object.entries(d)) {
      if (!DUZENLENEBILIR.includes(alan)) hatalar.push(`${k.ad_soyad}: "${alan}" alanı rapor formunda değiştirilemez`);
      else birlesik[alan] = deger;
    }
    const { kayit, hatalar: h } = dogrula(birlesik);
    if (h.length) { hatalar.push(`${k.ad_soyad}${k.sicil_no ? ` (${k.sicil_no})` : ''}: ${h.join(', ')}`); continue; }
    const yeni = { ...k, ...Object.fromEntries(DUZENLENEBILIR.map(a => [a, kayit[a]])) };
    for (const alan of DUZENLENEBILIR) {
      const eski = alan === 'cikis' ? k.cikis || null : Number(k[alan]) || 0;
      const son = alan === 'cikis' ? yeni.cikis || null : Number(yeni[alan]) || 0;
      if (eski !== son) degisiklikler.push({ anahtar: k.anahtar, sicil_no: k.sicil_no, ad_soyad: k.ad_soyad, departman: k.departman, alan, kaynak: eski, yeni: son });
    }
    kisiler.push(yeni);
  }

  const planli = [];
  (Array.isArray(istek.planli) ? istek.planli : []).forEach((p, i) => {
    const no = i + 1;
    const kisiSayisi = Number(p?.kisi_sayisi);
    const ham = {
      ad_soyad: `Planlı işe alım ${no}`, departman: p?.departman, yaka: p?.yaka, kademe: p?.kademe, ise_giris: p?.ise_giris,
      brut_ucret: p?.brut_ucret, yillik_ikramiye: p?.yillik_ikramiye, diger_yan_hak: p?.aylik_yan_hak,
    };
    const { kayit, hatalar: h } = dogrula(ham);
    if (!kayit.departman) h.push('Departman zorunlu');
    if (!Number.isInteger(kisiSayisi) || kisiSayisi < 1 || kisiSayisi > 500) h.push('Kişi sayısı 1–500 arası tam sayı olmalı');
    if (h.length) { hatalar.push(`Planlı işe alım ${no}: ${h.join(', ')}`); return; }
    planli.push({
      departman: kayit.departman, yaka: kayit.yaka, kademe: kayit.kademe, kisi_sayisi: kisiSayisi, ise_giris: kayit.ise_giris,
      brut_ucret: kayit.brut_ucret, yillik_ikramiye: kayit.yillik_ikramiye, aylik_yan_hak: kayit.diger_yan_hak,
    });
    for (let j = 1; j <= kisiSayisi; j++) {
      kisiler.push({
        ...kayit, sicil_no: `PLAN-${no}-${String(j).padStart(3, '0')}`, ad_soyad: `Planlı işe alım ${no}.${j}`,
        cikis: null, dogum_tarihi: null, varliklar: [],
      });
    }
  });
  if (kisiler.length > 5000) hatalar.push('Raporda en fazla 5000 kişi olabilir');
  return { kisiler, degisiklikler, cikarilanlar, planli, hatalar };
}

/** multer dosya adını latin1 olarak çözer; UTF-8 adları düzelt */
const dosyaAdi = (ad) => (/[ÃÄÅ]/.test(ad) ? Buffer.from(ad, 'latin1').toString('utf8') : ad);

/**
 * multipart: istek (JSON) + dosya (kaynak 'dosya' ise İK programı Excel/CSV)
 * istek: { kaynak: 'kayitli' | 'dosya', sirket, hazirlayan?, hesap_tarihi, ucret_artis_yuzde?, tavan_artis_yuzde?,
 *          duzenlemeler?, cikarilanlar?, planli? }
 * Yanıt: .zip — Word raporu + Excel eki
 */
router.post('/degerleme-raporu', upload.single('dosya'), async (req, res, next) => {
  try {
    let istek;
    try { istek = JSON.parse(req.body?.istek || '{}'); } catch { return hata(res, 400, 'Rapor isteği okunamadı'); }
    const artis = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));
    const bilgi = {
      sirket: metin(istek.sirket), hazirlayan: metin(istek.hazirlayan), hesap_tarihi: istek.hesap_tarihi,
      ucret_artis_yuzde: artis(istek.ucret_artis_yuzde), tavan_artis_yuzde: artis(istek.tavan_artis_yuzde),
    };
    if (!bilgi.sirket) return hata(res, 400, 'Şirket adı zorunlu');
    if (!gecerliTarih(bilgi.hesap_tarihi)) return hata(res, 400, 'Değerleme tarihi geçersiz');
    for (const [a, ad] of [['ucret_artis_yuzde', 'Ücret artışı'], ['tavan_artis_yuzde', 'Tavan artışı']]) {
      if (!Number.isFinite(bilgi[a]) || bilgi[a] < -50 || bilgi[a] > 500) return hata(res, 400, `${ad} oranı geçersiz`);
    }

    let kaynak, kaynakBilgi;
    if (istek.kaynak === 'dosya') {
      if (!req.file) return hata(res, 400, 'İK dosyası seçilmedi (.xlsx, .xls veya .csv)');
      const c = ikDosyasiCoz(req.file.buffer);
      if (c.hata) return hata(res, 400, c.hata);
      if (!c.gecerli.length) return hata(res, 400, 'Dosyada geçerli personel satırı yok');
      kaynak = c.gecerli.map(({ satir, ...g }) => ({ ...g, varliklar: [], anahtar: `s${g.sicil_no}` }));
      kaynakBilgi = {
        tur: 'dosya', dosya_adi: dosyaAdi(req.file.originalname), boyut: req.file.size,
        sha256: crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
        veri_satiri: c.veriSatiri, gecerli: c.gecerli.length, hatali: c.hatali, atlanan: c.atlanan,
        taninmayan: c.taninmayan, sutunlar: Object.keys(c.sutun).map(x => SABLON_BASLIKLAR.find(b => b[0] === x)?.[1] || x),
      };
    } else {
      const { rows } = await pool.query(`${PERSONEL_SORGU} ORDER BY p.departman NULLS LAST, p.ad_soyad`);
      if (!rows.length) return hata(res, 400, 'Kayıtlı personel kartı yok');
      kaynak = rows.map(r => ({ ...sayilastir(r), anahtar: `p${r.id}` }));
      const son = rows.map(r => r.aktarim_tarihi).filter(Boolean).sort((a, b) => b - a)[0];
      kaynakBilgi = {
        tur: 'kayitli', kart_sayisi: rows.length, ik_sayisi: rows.filter(r => r.kaynak === 'ik').length,
        elle_sayisi: rows.filter(r => r.kaynak !== 'ik').length,
        son_aktarim: son ? new Date(son).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : null,
      };
    }

    const u = duzeltmeleriUygula(kaynak, istek);
    if (u.hatalar.length) return hata(res, 400, u.hatalar.slice(0, 8).join(' · ') + (u.hatalar.length > 8 ? ` · (+${u.hatalar.length - 8} hata)` : ''));
    if (!u.kisiler.length) return hata(res, 400, 'Raporda kişi kalmadı');
    u.kisiler.sort((a, b) => (a.departman || '￿').localeCompare(b.departman || '￿', 'tr') || a.ad_soyad.localeCompare(b.ad_soyad, 'tr'));

    const { rows: parametreler } = await pool.query(
      `SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger::float8 AS deger, kaynak FROM pm_parametreler`);
    const hesapIstek = { hesap_tarihi: bilgi.hesap_tarihi, ucret_artis_yuzde: bilgi.ucret_artis_yuzde, tavan_artis_yuzde: bilgi.tavan_artis_yuzde };
    const senaryo = (liste) => Object.fromEntries(RAPOR_DONEMLERI.map(tur => [tur, { kod: tur, ...hesapla(liste, parametreler, { ...hesapIstek, donem: { tur } }) }]));
    let S, K;
    try {
      S = senaryo(u.kisiler);
      K = senaryo(kaynak);
    } catch (e) {
      return hata(res, 400, e.message);
    }

    const ad = `personel-maliyeti-degerleme-${bilgi.hesap_tarihi}`;
    const ortak = {
      bilgi, kaynak: kaynakBilgi, kisiler: u.kisiler, kaynakKisiler: kaynak, degisiklikler: u.degisiklikler,
      cikarilanlar: u.cikarilanlar, planli: u.planli, S, K, parametreler, tanimlar: PARAMETRE_TANIMLARI,
      kademeler: KADEMELER, yakalar: YAKALAR, excelAdi: `${ad}-ek.xlsx`,
    };
    const plSay = u.planli.reduce((t, p) => t + p.kisi_sayisi, 0);
    const kaynakAd = kaynakBilgi.tur === 'dosya' ? `İK programı dosyası "${kaynakBilgi.dosya_adi}"` : 'uygulamadaki personel kartları';
    const xlsx = raporUret({
      senaryolar: RAPOR_DONEMLERI.map(kod => S[kod]), ayrinti: RAPOR_AYRINTI, parametreler, tanimlar: PARAMETRE_TANIMLARI,
      kademeler: KADEMELER, yakalar: YAKALAR,
      baslik: `${bilgi.sirket} — Personel Maliyeti Değerleme Raporu (Excel eki)`,
      ekSayfalar: degerlemeEkSayfalari(ortak),
      varsayimNotu: `• Dönemler değerleme tarihinden başlar. Gelecek yıllar düzeltilmiş verideki ücret ve yan haklarla, girilen yıllık artış oranlarıyla hesaplanır; formda girilen çıkış tarihleri${plSay ? ` ve ${plSay} planlı işe alım` : ''} dışında personel değişikliği varsayılmaz. Düzeltmeler 'Veri ve Düzeltmeler' sayfasındadır.`,
      veriNotu: `Personel verisi: ${kaynakAd} — ${u.kisiler.length} kişi, rapor formundaki düzeltmeler uygulanmış haliyle.`,
      bilgi: { ...hesapIstek, kisi_sayisi: u.kisiler.length, secim_metni: `${bilgi.sirket}; ${u.degisiklikler.length} düzeltme, ${u.cikarilanlar.length} kapsam dışı, ${plSay} planlı işe alım` },
    });
    const docx = degerlemeBelgesi(ortak);
    const paket = zipYaz([{ ad: `${ad}-rapor.docx`, veri: docx }, { ad: `${ad}-ek.xlsx`, veri: xlsx }]);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${ad}.zip"`);
    res.send(paket);
  } catch (e) { next(e); }
});

/* ═══════════════════════ GELİR KATKISI ANALİZİ ═══════════════════════ */
/**
 * Analiz = dönem + girdiler (kartlarda olmayan bilgiler). Girdiler Excel'den (puantaj / bordro dökümü) aktarılır
 * ya da soru-cevapla girilir; boş kalan ya da "bilinmiyor" denen bilgi raporda "bilgi bulunamadı" olarak yazılır.
 */
const ANALIZ_SORGU = `SELECT id, ad, sirket, to_char(baslangic,'YYYY-MM-DD') AS baslangic, to_char(bitis,'YYYY-MM-DD') AS bitis,
                             girdiler, olusturma, guncelleme FROM pm_katki_analizleri`;
const tumPersonel = async () => (await pool.query(`${PERSONEL_SORGU} ORDER BY p.departman NULLS LAST, p.ad_soyad`)).rows.map(sayilastir);
const tumParametreler = async () => (await pool.query(
  `SELECT to_char(baslangic,'YYYY-MM-DD') AS baslangic, anahtar, deger::float8 AS deger, kaynak FROM pm_parametreler`)).rows;
async function analizGetir(id) {
  const { rows: [a] } = await pool.query(`${ANALIZ_SORGU} WHERE id = $1`, [id]);
  return a || null;
}
function soruOzeti(sorular) {
  const ozet = { toplam: sorular.length, yanitli: 0, bilinmiyor: 0, bos: 0 };
  for (const s of sorular) ozet[s.durum === 'var' ? 'yanitli' : s.durum]++;
  return ozet;
}
const analizYaniti = (a, personeller) => {
  const s = katki.sorular(a, personeller);
  return { analiz: a, sorular: s, ozet: soruOzeti(s) };
};
function analizBasligiDogrula(g) {
  const k = { ad: metin(g.ad), sirket: metin(g.sirket), baslangic: tarihCoz(g.baslangic), bitis: tarihCoz(g.bitis) };
  if (!k.ad) return { hata: 'Analiz adı zorunlu' };
  if (!gecerliTarih(k.baslangic) || !gecerliTarih(k.bitis)) return { hata: 'Dönem başlangıç ve bitiş tarihi zorunlu' };
  if (k.bitis < k.baslangic) return { hata: 'Dönem bitişi başlangıçtan önce olamaz' };
  if ((Date.parse(k.bitis) - Date.parse(k.baslangic)) / 86400000 > 3 * 366) return { hata: 'Dönem en çok 3 yıl olabilir' };
  return { kayit: k };
}

router.get('/katki', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT id, ad, sirket, to_char(baslangic,'YYYY-MM-DD') AS baslangic, to_char(bitis,'YYYY-MM-DD') AS bitis, guncelleme
                                       FROM pm_katki_analizleri ORDER BY guncelleme DESC`);
    res.json({ kayitlar: rows });
  } catch (e) { next(e); }
});

router.post('/katki', async (req, res, next) => {
  try {
    const { kayit, hata: h } = analizBasligiDogrula(req.body || {});
    if (h) return hata(res, 400, h);
    const { rows: [r] } = await pool.query(
      'INSERT INTO pm_katki_analizleri (ad, sirket, baslangic, bitis) VALUES ($1,$2,$3,$4) RETURNING id',
      [kayit.ad, kayit.sirket, kayit.baslangic, kayit.bitis]);
    res.status(201).json(analizYaniti(await analizGetir(r.id), await tumPersonel()));
  } catch (e) { next(e); }
});

router.get('/katki/:id', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    res.json(analizYaniti(a, await tumPersonel()));
  } catch (e) { next(e); }
});

router.put('/katki/:id', async (req, res, next) => {
  try {
    const { kayit, hata: h } = analizBasligiDogrula(req.body || {});
    if (h) return hata(res, 400, h);
    const { rowCount } = await pool.query(
      'UPDATE pm_katki_analizleri SET ad = $1, sirket = $2, baslangic = $3, bitis = $4, guncelleme = now() WHERE id = $5',
      [kayit.ad, kayit.sirket, kayit.baslangic, kayit.bitis, req.params.id]);
    if (!rowCount) return hata(res, 404, 'Analiz bulunamadı');
    res.json(analizYaniti(await analizGetir(req.params.id), await tumPersonel()));
  } catch (e) { next(e); }
});

router.delete('/katki/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM pm_katki_analizleri WHERE id = $1', [req.params.id]);
    if (!rowCount) return hata(res, 404, 'Analiz bulunamadı');
    res.json({ silindi: true });
  } catch (e) { next(e); }
});

/** body: { yanitlar: [{ yol: [...], deger }] } — deger: sayı / seçenek / liste, 'bilinmiyor' ya da null (yanıtı sil) */
router.put('/katki/:id/yanitlar', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    const yanitlar = req.body?.yanitlar;
    if (!Array.isArray(yanitlar) || !yanitlar.length || yanitlar.length > 5000) return hata(res, 400, 'Yanıt listesi geçersiz');
    const personeller = await tumPersonel();
    let girdiler = a.girdiler || {};
    for (const y of yanitlar) {
      const d = katki.yanitDogrula(a, personeller, y?.yol, y?.deger);
      if (d.hata) return hata(res, 400, d.hata);
      girdiler = katki.yanitYaz(girdiler, d.yol, d.deger);
    }
    await pool.query('UPDATE pm_katki_analizleri SET girdiler = $1, guncelleme = now() WHERE id = $2', [girdiler, a.id]);
    res.json(analizYaniti(await analizGetir(a.id), personeller));
  } catch (e) { next(e); }
});

/** Kişi verisi şablonu: dönemde çalışanlar satır satır, dönem sütunları boş */
router.get('/katki/:id/puantaj-sablon', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    const kapsam = (await tumPersonel()).filter(p => katki.calisiyorMu(p, a.baslangic, a.bitis));
    const satirlar = [['Sicil No', 'Ad Soyad', 'Departman', ...katki.KISI_ALANLARI.map(x => x.sablon)],
      ...kapsam.map(p => [p.sicil_no || '', p.ad_soyad, p.departman || ''])];
    const ws = XLSX.utils.aoa_to_sheet(satirlar);
    ws['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 26 }, ...katki.KISI_ALANLARI.map(() => ({ wch: 20 }))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Kişi verisi');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="katki-kisi-verisi-${a.baslangic}-${a.bitis}.xlsx"`);
    res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  } catch (e) { next(e); }
});

/** Puantaj / bordro dökümünü okur: kaydet=1 ise boş olmayan hücreleri analize yazar (boş hücre soru olarak kalır) */
router.post('/katki/:id/puantaj', upload.single('dosya'), async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    if (!req.file) return hata(res, 400, 'Dosya seçilmedi (.xlsx, .xls veya .csv)');
    let satirlar;
    try {
      const wb = XLSX.read(req.file.buffer, { type: 'buffer', raw: false, codepage: 65001 });
      satirlar = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
    } catch { return hata(res, 400, 'Dosya okunamadı'); }
    const basSatir = satirlar.findIndex(r => r.some(c => metin(c)));
    if (basSatir < 0) return hata(res, 400, 'Dosya boş');
    const basliklar = satirlar[basSatir].map(sade);
    const sicilSut = basliklar.findIndex(b => ESANLAMLILAR.sicil_no.includes(b));
    if (sicilSut < 0) return hata(res, 400, 'Sicil No sütunu bulunamadı');
    const alanSut = {};
    for (const f of katki.KISI_ALANLARI) {
      const es = [...f.esanlam, sade(f.sablon)];
      const i = basliklar.findIndex((b, j) => j !== sicilSut && es.includes(b) && !Object.values(alanSut).includes(j));
      if (i >= 0) alanSut[f.anahtar] = i;
    }
    if (!Object.keys(alanSut).length) return hata(res, 400, `Tanınan veri sütunu yok. Beklenen sütunlar: ${katki.KISI_ALANLARI.map(f => f.sablon).join(', ')}`);

    const personeller = await tumPersonel();
    const kapsam = new Map(personeller.filter(p => katki.calisiyorMu(p, a.baslangic, a.bitis)).map(p => [String(p.sicil_no), p]));
    const eslesen = [], eslesmeyen = [], hatali = [];
    satirlar.slice(basSatir + 1).forEach((r, i) => {
      if (!r.some(c => metin(c)) || ozetSatiriMi(r)) return;
      const satir = basSatir + i + 2;
      const sicil = metin(r[sicilSut]);
      const p = sicil && kapsam.get(sicil);
      if (!p) { eslesmeyen.push({ satir, sicil_no: sicil }); return; }
      const degerler = {}, h = [];
      for (const [f, j] of Object.entries(alanSut)) {
        const v = sayiCoz(r[j]);
        if (v === null) continue;
        if (Number.isNaN(v) || v < 0) h.push(`${katki.KISI_ALANLARI.find(x => x.anahtar === f).ad}: "${r[j]}" geçersiz`);
        else degerler[f] = v;
      }
      if (h.length) hatali.push({ satir, sicil_no: sicil, ad_soyad: p.ad_soyad, hatalar: h });
      else eslesen.push({ satir, anahtar: katki.kisiAnahtari(p), sicil_no: sicil, ad_soyad: p.ad_soyad, degerler });
    });
    const alanlar = Object.keys(alanSut).map(f => katki.KISI_ALANLARI.find(x => x.anahtar === f).ad);
    const eksikHucre = eslesen.reduce((t, e) => t + Object.keys(alanSut).filter(f => !(f in e.degerler)).length, 0);
    const ozet = { eslesen: eslesen.length, eslesmeyen, hatali, alanlar, eksik_hucre: eksikHucre, kapsam: kapsam.size };
    if (req.body?.kaydet !== '1') return res.json({ ...ozet, ornek: eslesen.slice(0, 20), kaydedildi: false });
    if (hatali.length) return hata(res, 400, 'Hatalı hücreler düzeltilmeden aktarım yapılmaz');

    let g = structuredClone(a.girdiler || {});
    g.kisi_alanlari ||= {};
    g.kisiler ||= {};
    for (const f of Object.keys(alanSut)) g.kisi_alanlari[f] = 'veri';
    for (const e of eslesen) g.kisiler[e.anahtar] = { ...(g.kisiler[e.anahtar] || {}), ...e.degerler };
    g._aktarimlar = [...(g._aktarimlar || []), { dosya_adi: dosyaAdi(req.file.originalname), tarih: new Date().toISOString().slice(0, 10), eslesen: eslesen.length, alanlar }].slice(-20);
    await pool.query('UPDATE pm_katki_analizleri SET girdiler = $1, guncelleme = now() WHERE id = $2', [g, a.id]);
    res.json({ ...ozet, kaydedildi: true, ...analizYaniti(await analizGetir(a.id), personeller) });
  } catch (e) { next(e); }
});

async function katkiSonucu(a) {
  const personeller = await tumPersonel();
  return { sonuc: katki.katkiHesapla(a, personeller, await tumParametreler()), personeller };
}

router.post('/katki/:id/hesapla', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    try { res.json((await katkiSonucu(a)).sonuc); } catch (e) { if (e.message && !e.code) return hata(res, 400, e.message); throw e; }
  } catch (e) { next(e); }
});

/** body: { hazirlayan? } → Word raporu (.docx) */
router.post('/katki/:id/rapor', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Analiz bulunamadı');
    let r;
    try { r = await katkiSonucu(a); } catch (e) { if (e.message && !e.code) return hata(res, 400, e.message); throw e; }
    const son = r.personeller.map(p => p.aktarim_tarihi).filter(Boolean).sort((x, y) => y - x)[0];
    const docx = katkiBelgesi({
      sonuc: r.sonuc, analiz: a, hazirlayan: metin(req.body?.hazirlayan),
      kaynak: {
        kart_sayisi: r.personeller.length, aktarimlar: a.girdiler?._aktarimlar || [],
        son_aktarim: son ? new Date(son).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : null,
      },
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="personel-maliyet-katki-raporu-${a.baslangic}-${a.bitis}.docx"`);
    res.send(docx);
  } catch (e) { next(e); }
});

/* ═══════════════════════ HUMANIUS AKTARIMI ═══════════════════════ */
/**
 * Humanius dökümleri (personel listesi, bordro, izin, puantaj, masraf, zimmet) Excel'den aktarılır.
 * Akış: dosya → önizle (sütun eşleştirmesi önerilir, kullanıcı düzeltir) → kaydet (eşleştirme saklanır).
 * Kurallar ve alanlar: src/services/humaniusAktarim.js
 */
const H = require('../services/humaniusAktarim');
const turGecerli = (t) => Object.prototype.hasOwnProperty.call(H.TURLER, t);

function dokumOku(buf, sayfaAdi) {
  let wb;
  try { wb = XLSX.read(buf, { type: 'buffer', raw: false, codepage: 65001 }); } catch { return { hata: 'Dosya okunamadı (.xlsx, .xls ya da .csv olmalı)' }; }
  const adlar = sayfaAdi && wb.SheetNames.includes(sayfaAdi) ? [sayfaAdi] : wb.SheetNames;
  for (const ad of adlar) {
    const satirlar = XLSX.utils.sheet_to_json(wb.Sheets[ad], { header: 1, defval: '', raw: true });
    const basSatir = H.baslikSatiri(satirlar);
    if (basSatir >= 0) return { satirlar, basSatir, sayfa: ad, sayfalar: wb.SheetNames };
  }
  return { hata: 'Dosyada başlık satırı bulunamadı' };
}

async function kayitliEslesme(tur) {
  const { rows: [r] } = await pool.query('SELECT eslesme FROM pm_aktarim_eslesmeleri WHERE tur = $1', [tur]);
  return r?.eslesme || {};
}

/** Kart satırlarındaki yaka / kademe değerini çözer; okunamayanı hatalıya taşır */
function kartlariDuzelt(sonuc) {
  const kalan = [];
  for (const k of sonuc.kartlar) {
    if (k.yaka !== undefined) {
      const y = yakaCoz(k.yaka);
      if (y === 'hata') { sonuc.hatali.push({ satir: k.satir, sicil_no: k.sicil_no, ad_soyad: k.ad_soyad, hatalar: [`yaka "${k.yaka}" tanınmadı (Mavi / Beyaz)`] }); continue; }
      k.yaka = y;
    }
    if (k.kademe !== undefined) k.kademe = kademeCoz(k.kademe);
    kalan.push(k);
  }
  sonuc.kartlar = kalan;
}

/** İstekten dökümü okur, eşleştirmeyi kurar ve çözer (önizleme ile kaydetme aynı yolu izler) */
async function humaniusCoz(req) {
  const tur = req.params.tur;
  if (!turGecerli(tur)) return { kod: 404, hata: 'Döküm türü tanınmadı' };
  const T = H.TURLER[tur];
  if (!req.file) return { kod: 400, hata: 'Dosya seçilmedi (.xlsx, .xls veya .csv)' };
  let analiz = null;
  if (T.donemli || req.body?.analiz_id) {
    if (!req.body?.analiz_id) return { kod: 400, hata: 'Önce dönemi seçin' };
    analiz = await analizGetir(req.body.analiz_id);
    if (!analiz) return { kod: 404, hata: 'Dönem (analiz) bulunamadı' };
  }
  const d = dokumOku(req.file.buffer, metin(req.body?.sayfa));
  if (d.hata) return { kod: 400, hata: d.hata };
  let secim = {};
  if (req.body?.eslesme) {
    try { secim = JSON.parse(req.body.eslesme); } catch { return { kod: 400, hata: 'Eşleştirme okunamadı' }; }
  }
  const basliklar = d.satirlar[d.basSatir];
  const oneri = H.eslesmeOner(tur, basliklar, await kayitliEslesme(tur));
  const gecerliAlan = new Set(T.alanlar.map(a => a.anahtar));
  for (const [i, alan] of Object.entries(secim)) {
    const s = oneri[+i];
    if (!s || (alan !== '_yok' && alan !== null && !gecerliAlan.has(alan))) continue;
    if (s.kaynak === 'yoksay' && alan && alan !== '_yok') continue;   // kişisel veri sütunu aktarılamaz
    for (const x of oneri) if (x !== s && alan && x.alan === alan) { x.alan = null; x.kaynak = null; }
    s.alan = alan === '_yok' ? null : alan;
    s.kaynak = 'secim';
    s.yok = alan === '_yok';
  }
  const eslesme = Object.fromEntries(oneri.filter(s => s.alan).map(s => [s.i, s.alan]));
  const personeller = await tumPersonel();
  const sonuc = H.coz(tur, d.satirlar, d.basSatir, eslesme, { personeller, analiz, XLSX, kisiAnahtari: katki.kisiAnahtari });
  if (!sonuc.hata && T.hedef === 'kart') kartlariDuzelt(sonuc);
  // Önizlemede sütunun ilk dolu değeri gösterilir; kişisel veri sütunlarında gösterilmez
  const veri = d.satirlar.slice(d.basSatir + 1);
  const sutunlar = oneri.map(s => ({
    ...s, ornek: s.kaynak === 'yoksay' ? null : metin(veri.map(r => r[s.i]).find(v => metin(v))),
  }));
  return { tur, T, analiz, d, sutunlar, eslesme, sonuc, personeller };
}

router.get('/humanius/tanimlar', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT tur, eslesme, guncelleme FROM pm_aktarim_eslesmeleri');
    res.json({ turler: H.tanimlar(), kayitli: Object.fromEntries(rows.map(r => [r.tur, { sutun: Object.keys(r.eslesme).length, guncelleme: r.guncelleme }])) });
  } catch (e) { next(e); }
});

/** Aktarım günlüğü: dönem verisi için ilgili analizin, kart ve zimmet için genel */
router.get('/humanius/gunluk', async (req, res, next) => {
  try {
    const id = Number(req.query.analiz_id) || null;
    const { rows } = await pool.query(
      `SELECT id, tur, dosya_adi, analiz_id, ozet, tarih FROM pm_aktarim_gunlugu
        WHERE ($1::int IS NULL AND analiz_id IS NULL) OR analiz_id = $1 OR ($1::int IS NOT NULL AND analiz_id IS NULL)
        ORDER BY tarih DESC LIMIT 60`, [id]);
    res.json({ kayitlar: rows });
  } catch (e) { next(e); }
});

/** Boş şablon: dökümü elle hazırlamak isteyenler için başlık satırı */
router.get('/humanius/:tur/sablon', (req, res) => {
  if (!turGecerli(req.params.tur)) return hata(res, 404, 'Döküm türü tanınmadı');
  const ws = XLSX.utils.aoa_to_sheet([H.sablonBasliklari(req.params.tur)]);
  ws['!cols'] = H.sablonBasliklari(req.params.tur).map(b => ({ wch: Math.max(12, b.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, H.TURLER[req.params.tur].ad.replace(/[:\\/?*[\]]/g, '-').slice(0, 31));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="humanius-${req.params.tur}-sablon.xlsx"`);
  res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
});

/** multipart: dosya, analiz_id?, sayfa?, eslesme? (JSON { sütunİndeksi: alan | "_yok" }) → önizleme */
router.post('/humanius/:tur/onizle', upload.single('dosya'), async (req, res, next) => {
  try {
    const r = await humaniusCoz(req);
    if (r.hata) return hata(res, r.kod, r.hata);
    const { sonuc } = r;
    res.json({
      tur: r.tur, sayfa: r.d.sayfa, sayfalar: r.d.sayfalar, baslik_satiri: r.d.basSatir + 1, sutunlar: r.sutunlar,
      alanlar: r.T.alanlar.map(a => ({ anahtar: a.anahtar, ad: a.ad, kontrol: !!a.kontrol })),
      sonuc: sonuc.hata ? { hata: sonuc.hata } : {
        ozet: sonuc.ozet, hatali: sonuc.hatali, eslesmeyen: sonuc.eslesmeyen, atlanan: sonuc.atlanan, uyarilar: sonuc.uyarilar,
        ornek: sonuc.ornek, kartlar: sonuc.kartlar.slice(0, 30), varliklar: sonuc.varliklar.slice(0, 30), kontrol: sonuc.kontrol,
      },
    });
  } catch (e) { next(e); }
});

router.post('/humanius/:tur/kaydet', upload.single('dosya'), async (req, res, next) => {
  let c;
  try {
    const r = await humaniusCoz(req);
    if (r.hata) return hata(res, r.kod, r.hata);
    const { tur, T, analiz, sonuc, sutunlar } = r;
    if (sonuc.hata) return hata(res, 400, sonuc.hata);
    if (sonuc.hatali.length) return hata(res, 400, `${sonuc.hatali.length} satır hatalı; düzeltilmeden aktarım yapılmaz`);
    const dosya = dosyaAdi(req.file.originalname);
    const sonucOzet = { ...sonuc.ozet, eslesmeyen: sonuc.eslesmeyen.length, atlanan: sonuc.atlanan.length, uyari: sonuc.uyarilar.length };

    c = await pool.connect();
    await c.query('BEGIN');
    if (T.hedef === 'kart') {
      const yazilabilir = ['sicil_no', 'ad_soyad', 'departman', 'pozisyon', 'yaka', 'kademe', 'ise_giris', 'cikis', 'dogum_tarihi', 'brut_ucret', 'kullanilmamis_izin_gun'];
      const yazilan = yazilabilir.filter(a => a === 'sicil_no' || a === 'ad_soyad' || Object.values(r.eslesme).includes(a));
      let eklenen = 0, guncellenen = 0;
      for (const k of sonuc.kartlar) {
        const deger = (a) => (['brut_ucret', 'kullanilmamis_izin_gun'].includes(a) ? (k[a] ?? 0) : k[a] ?? null);
        // Yeni kartta ücret bilinmiyorsa 0 yazılır: ücret bordrodan gelir, gelmezse kişi hesaba katılmaz ("bilgi bulunamadı")
        const ekAlan = yazilan.includes('brut_ucret') ? [] : ['brut_ucret'];
        const { rows: [x] } = await c.query(
          `INSERT INTO pm_personel (${[...yazilan, ...ekAlan].join(',')}, kaynak, aktarim_tarihi)
           VALUES (${[...yazilan, ...ekAlan].map((_, i) => `${i + 1}`).join(',')}, 'ik', now())
           ON CONFLICT (sicil_no) DO UPDATE SET ${yazilan.filter(a => a !== 'sicil_no').map(a => `${a} = EXCLUDED.${a}`).join(', ')},
             kaynak = 'ik', aktarim_tarihi = now(), guncelleme = now()
           RETURNING (xmax = 0) AS yeni`,
          [...yazilan.map(deger), ...ekAlan.map(() => 0)]);
        if (x.yeni) eklenen++; else guncellenen++;
      }
      sonucOzet.eklenen = eklenen; sonucOzet.guncellenen = guncellenen;
    } else if (T.hedef === 'varlik') {
      // Dosyada geçerli zimmeti olan kişinin zimmet listesi dosyadakiyle değiştirilir
      const kisiler = [...new Set(sonuc.varliklar.map(v => v.personel_id))];
      if (kisiler.length) await c.query('DELETE FROM pm_varliklar WHERE personel_id = ANY($1)', [kisiler]);
      for (const v of sonuc.varliklar) {
        await c.query('INSERT INTO pm_varliklar (personel_id, ad, bedel, faydali_omur_yil, alim_tarihi) VALUES ($1,$2,$3,$4,$5)',
          [v.personel_id, v.ad, v.bedel, v.faydali_omur_yil, v.alim_tarihi]);
      }
    } else {
      const bilgi = { dosya_adi: dosya, tarih: new Date().toISOString().slice(0, 10), kisi: Object.keys(sonuc.kisiler).length, alanlar: sonuc.ozet.alanlar };
      let g = H.donemVerisiYaz(analiz.girdiler, tur, sonuc.kisiler, bilgi);
      g._aktarimlar = [...(g._aktarimlar || []), { dosya_adi: `${T.ad}: ${dosya}`, tarih: bilgi.tarih, eslesen: bilgi.kisi,
        alanlar: sonuc.ozet.alanlar.map(f => katki.KISI_ALANLARI.find(x => x.anahtar === f)?.ad || f) }].slice(-20);
      await c.query('UPDATE pm_katki_analizleri SET girdiler = $1, guncelleme = now() WHERE id = $2', [g, analiz.id]);
    }
    // İzin raporundaki kalan izin karta yazılır (kişinin son satırı)
    const kalan = new Map(sonuc.kartGuncelle.map(k => [k.personel_id, k]));
    for (const k of kalan.values()) {
      await c.query(`UPDATE pm_personel SET kullanilmamis_izin_gun = $1, guncelleme = now() WHERE id = $2`, [k.deger, k.personel_id]);
    }
    // Eşleştirme bir sonraki aktarım için saklanır
    const kayit = { ...(await kayitliEslesme(tur)) };
    for (const s of sutunlar) {
      if (!s.anahtar) continue;
      if (s.alan) kayit[s.anahtar] = s.alan;
      else if (s.yok) kayit[s.anahtar] = '_yok';
    }
    await c.query(`INSERT INTO pm_aktarim_eslesmeleri (tur, eslesme, guncelleme) VALUES ($1,$2,now())
                   ON CONFLICT (tur) DO UPDATE SET eslesme = EXCLUDED.eslesme, guncelleme = now()`, [tur, kayit]);
    await c.query('INSERT INTO pm_aktarim_gunlugu (tur, dosya_adi, analiz_id, ozet, kullanici_id) VALUES ($1,$2,$3,$4,$5)',
      [tur, dosya, T.donemli ? analiz.id : null, sonucOzet, req.user?.id || null]);
    await c.query('COMMIT');
    res.json({ kaydedildi: true, ozet: sonucOzet, uyarilar: sonuc.uyarilar, atlanan: sonuc.atlanan, eslesmeyen: sonuc.eslesmeyen });
  } catch (e) {
    if (c) await c.query('ROLLBACK').catch(() => {});
    next(e);
  } finally { c?.release(); }
});

/** Dönemden bir döküm türünün aktarımını geri alır (o türün verdiği değerler silinir, diğer dökümler kalır) */
router.delete('/humanius/:tur/donem/:id', async (req, res, next) => {
  try {
    if (!turGecerli(req.params.tur) || !H.TURLER[req.params.tur].donemli) return hata(res, 404, 'Döküm türü tanınmadı');
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Dönem (analiz) bulunamadı');
    if (!a.girdiler?._humanius?.[req.params.tur]) return hata(res, 404, 'Bu dönemde bu türden aktarım yok');
    const g = H.donemVerisiYaz(a.girdiler, req.params.tur, {}, {});
    delete g._humanius[req.params.tur];
    await pool.query('UPDATE pm_katki_analizleri SET girdiler = $1, guncelleme = now() WHERE id = $2', [g, a.id]);
    res.json(analizYaniti(await analizGetir(a.id), await tumPersonel()));
  } catch (e) { next(e); }
});

/** body: { tur: 'kisa' | 'ayrintili', hazirlayan? } → Word raporu */
router.post('/humanius/rapor/:id', async (req, res, next) => {
  try {
    const a = await analizGetir(req.params.id);
    if (!a) return hata(res, 404, 'Dönem (analiz) bulunamadı');
    const tur = req.body?.tur === 'kisa' ? 'kisa' : 'ayrintili';
    let r;
    try { r = await katkiSonucu(a); } catch (e) { if (e.message && !e.code) return hata(res, 400, e.message); throw e; }
    const { rows: gunluk } = await pool.query(
      'SELECT tur, dosya_adi, analiz_id, ozet, tarih FROM pm_aktarim_gunlugu WHERE analiz_id IS NULL OR analiz_id = $1 ORDER BY tarih DESC', [a.id]);
    const docx = humaniusBelgesi({ tur, sonuc: r.sonuc, analiz: a, gunluk, kart_sayisi: r.personeller.length, hazirlayan: metin(req.body?.hazirlayan) });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="personel-maliyeti-${tur === 'kisa' ? 'ozet' : 'ayrintili'}-${a.baslangic}-${a.bitis}.docx"`);
    res.send(docx);
  } catch (e) { next(e); }
});

module.exports = router;
