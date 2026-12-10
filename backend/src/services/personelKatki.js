/**
 * Personel maliyeti ve gelir katkısı analizi (saf fonksiyonlar, veritabanına dokunmaz)
 *
 * Kaynaklar
 *   • Personel kartları (pm_personel): ücret, ikramiye, yan haklar, giriş/çıkış → maliyet hesap motoru (personelMaliyet.js)
 *   • Analiz girdileri (pm_katki_analizleri.girdiler): kartlarda olmayan dönem bilgileri. Excel'den aktarılır
 *     ya da soru-cevap formuyla girilir. Girilmeyen ya da "bilinmiyor" denen bilgi uydurulmaz: raporda
 *     "bilgi bulunamadı" yazılır ve hesapta hangi yedek kuralın kullanıldığı açıkça belirtilir.
 *
 * Hesap
 *   Personel maliyeti = motorun dönem maliyeti (karşılıklar dahil; prim ikramiyeye eklenerek SGK matrahına girer)
 *                       + SGK primine tabi olmayan diğer ödemeler
 *   Fiili saat        = (iş günü − resmî tatil − dini bayram payı − kullanılan izin − rapor) × günlük saat + fazla mesai saati
 *   Genel gider payı  = her gider kalemi, seçilen anahtara göre (kişi / saat / maliyet / departman) kişilere dağıtılır
 *   Tam maliyet       = personel maliyeti + genel gider payı
 *   Destek payı       = destek birimlerinin tam maliyeti kâr merkezlerine seçilen anahtarla, merkez içinde saate göre dağıtılır
 *   Brüt kâr          = departman cirosu − doğrudan giderler (personel ve genel gider hariç)
 *   Kişi geliri       = kişisel ciro (varsa); yoksa departman cirosunun kalanı fiili saate göre
 *   Net katkı         = brüt kâr payı − tam maliyet − destek payı
 */
const { hesapla, ayEkle, gunEkle, yillikIzinHakki, hizmetYili, tamAy } = require('./personelMaliyet');

const BILINMIYOR = 'bilinmiyor';
const durum = (v) => (v === undefined || v === null || v === '' ? 'bos' : v === BILINMIYOR ? 'bilinmiyor' : 'var');
const sayiMi = (v) => typeof v === 'number' && Number.isFinite(v);
const sayiYa = (v) => (sayiMi(v) ? v : null);
const r2 = (v) => Math.round(v * 100) / 100;
const tarihTR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');

/** Kişi anahtarı: sicil numarası; sicilsiz elle girilmiş kartta p<id> */
const kisiAnahtari = (p) => p.sicil_no || `p${p.id}`;

const KISI_ALANLARI = [
  { anahtar: 'kullanilan_izin_gun', ad: 'Kullanılan yıllık izin', birim: 'gün', sablon: 'Kullanılan Yıllık İzin (gün)',
    soru: 'dönemde fiilen kullandığı yıllık izin kaç gün?',
    yedek: 'yıllık izin hakkı çalışılan süre oranında kullanılmış sayıldı (tahmin)',
    esanlam: ['kullanilanizin', 'kullanilanizingunu', 'kullanilanyillikizin', 'kullanilanyillikizingunu', 'izinkullanimi', 'kullanilanizingun'] },
  { anahtar: 'rapor_gun', ad: 'Rapor, mazeret ve ücretsiz izin', birim: 'gün', sablon: 'Rapor / Mazeret / Ücretsiz İzin (gün)',
    soru: 'dönemde raporlu, mazeret izinli ya da ücretsiz izinli olduğu toplam gün kaç?',
    yedek: '0 gün alındı',
    esanlam: ['rapor', 'raporgunu', 'raporlugun', 'raporlugunsayisi', 'rapormazeretucretsizizingun', 'devamsizlik', 'devamsizlikgunu', 'ucretsizizin'] },
  { anahtar: 'fiili_fm_saat', ad: 'Fiili fazla mesai', birim: 'saat', sablon: 'Fiili Fazla Mesai (saat)',
    soru: 'dönemde fiilen yaptığı fazla mesai toplam kaç saat?',
    yedek: 'personel kartındaki aylık fazla mesai saati dönem boyunca sürdü sayıldı',
    esanlam: ['fiilifazlamesai', 'fiilifazlamesaisaat', 'fazlamesaisaati', 'fazlamesai', 'fmsaat', 'fazlacalisma', 'fazlacalismasaati'] },
  { anahtar: 'prim', ad: 'Ödenen prim', birim: 'TL', sablon: 'Ödenen Prim (TL)',
    soru: 'dönemde ödenen prim (satış, performans vb.; SGK primine tabi, brüt) toplam kaç TL?',
    yedek: 'prim maliyete eklenmedi',
    esanlam: ['odenenprim', 'odenenprimtl', 'prim', 'primtutari', 'performansprimi', 'satisprimi'] },
  { anahtar: 'sgk_disi_odeme', ad: 'SGK dışı diğer ödemeler', birim: 'TL', sablon: 'SGK Dışı Diğer Ödeme (TL)',
    soru: 'dönemde yapılan, SGK primine tabi olmayan diğer ödemeler (harcırah, ayni yardım vb.) toplam kaç TL?',
    yedek: 'ek ödeme maliyete eklenmedi',
    esanlam: ['sgkdisidigerodeme', 'sgkdisidigerodemetl', 'sgkdisiodeme', 'digerodeme', 'digerodemeler', 'harcirah'] },
  { anahtar: 'kisisel_ciro', ad: 'Kişisel ciro', birim: 'TL', sablon: 'Kişisel Ciro (TL)', yalnizKar: true,
    soru: 'dönemde kişisel olarak yaptığı satış / ciro (KDV hariç) kaç TL? Doğrudan satışı yoksa 0 girin.',
    yedek: 'departman cirosu fiili çalışma saatine göre dağıtıldı',
    esanlam: ['kisiselciro', 'kisiselcirotl', 'kisiselsatis', 'ciro', 'satis', 'satistutari', 'satiscirosu'] },
  /* Bordro ve puantajdan gelen fiili tutarlar (Humanius aktarımı ya da elle giriş). Yoksa kart bilgisiyle hesaplanır:
     bu tahmin değil, kartta kayıtlı ücretle yapılan hesaptır; soru-cevap formunda sorulmaz. */
  { anahtar: 'bordro_brut', ad: 'Bordro brüt ücret', birim: 'TL', sablon: 'Bordro Brüt Ücret (TL)', kartYedekli: true,
    yedek: 'karttaki aylık brüt ücretle hesaplandı', esanlam: [] },
  { anahtar: 'bordro_fm_tutar', ad: 'Bordro fazla mesai ücreti', birim: 'TL', sablon: 'Bordro Fazla Mesai Ücreti (TL)', kartYedekli: true,
    yedek: 'fazla mesai saatinden yasal çarpanla hesaplandı', esanlam: [] },
  { anahtar: 'bordro_ikramiye', ad: 'Bordro ikramiye', birim: 'TL', sablon: 'Bordro İkramiye (TL)', kartYedekli: true,
    yedek: 'karttaki yıllık ikramiyenin dönem payı alındı', esanlam: [] },
  { anahtar: 'bordro_yan_hak', ad: 'Bordro yan haklar', birim: 'TL', sablon: 'Bordro Yan Haklar (TL)', kartYedekli: true,
    yedek: 'karttaki aylık yan haklarla hesaplandı', esanlam: [] },
  { anahtar: 'bordro_sgk_isveren', ad: 'Bordro SGK ve işsizlik işveren payı', birim: 'TL', sablon: 'Bordro SGK + İşsizlik İşveren Payı (TL)', kartYedekli: true,
    yedek: 'yasal oranlar ve teşvik puanıyla hesaplandı', esanlam: [] },
  { anahtar: 'fiili_calisma_saat', ad: 'Puantaj normal çalışma', birim: 'saat', sablon: 'Puantaj Normal Çalışma (saat)', kartYedekli: true,
    yedek: 'iş takvimi, tatil, izin ve rapor günlerinden hesaplandı', esanlam: [] },
];
/** Kart bilgisiyle hesaplanabilen bordro/puantaj alanları: maliyet bileşeni → alan */
const BORDRO_BILESEN = { ucret: 'bordro_brut', fazla_mesai: 'bordro_fm_tutar', ikramiye: 'bordro_ikramiye', yan_hak: 'bordro_yan_hak', sgk: 'bordro_sgk_isveren' };
const KISI_ALAN = Object.fromEntries(KISI_ALANLARI.map(a => [a.anahtar, a]));

const DAGITIM = {
  kisi: 'Kişi sayısı (çalışılan güne göre)',
  saat: 'Fiili çalışma saati',
  maliyet: 'Personel maliyeti',
  departman: 'Belirli bir departmana',
};
const DESTEK_DAGITIM = {
  saat: 'Kâr merkezlerinin fiili çalışma saati',
  kisi: 'Kâr merkezlerinin kişi sayısı',
  maliyet: 'Kâr merkezlerinin personel maliyeti',
  brut_kar: 'Kâr merkezlerinin brüt kârı',
};
const AYAR_TANIMLARI = {
  haftalik_saat: { tur: 'sayi', birim: 'saat', min: 1, max: 45 },
  haftalik_is_gunu: { tur: 'secim', secenekler: [[5, 'Haftada 5 gün'], [6, 'Haftada 6 gün']] },
  dini_bayram_gun: { tur: 'sayi', birim: 'gün', min: 0, max: 30 },
  destek_dagitim: { tur: 'secim', secenekler: Object.entries(DESTEK_DAGITIM) },
  ucret_artis_yuzde: { tur: 'sayi', birim: '%', min: -50, max: 500 },
  tavan_artis_yuzde: { tur: 'sayi', birim: '%', min: -50, max: 500 },
};
const DEPARTMAN_TUR = [['kar', 'Kâr merkezi (doğrudan gelir üretir)'], ['destek', 'Destek birimi (doğrudan gelir üretmez)']];

/* ── Kapsam ── */
const calisiyorMu = (p, bas, bit) => p.ise_giris <= bit && (!p.cikis || p.cikis >= bas);
const departmanlar = (personeller) => [...new Set(personeller.map(p => p.departman || '(belirtilmemiş)'))].sort((a, b) => a.localeCompare(b, 'tr'));

/* ═══════════════════════ SORULAR ═══════════════════════ */
/**
 * Henüz yanıtlanmamış ya da "bilinmiyor" denmiş bilgilerin soru listesi.
 * Her soru: { kod, grup, metin, aciklama, tur, yol, secenekler, birim, oneri, deger, durum, kisi? }
 */
function sorular(analiz, personeller) {
  const g = analiz.girdiler || {};
  const bas = analiz.baslangic, bit = analiz.bitis;
  const donemMetni = `${tarihTR(bas)}–${tarihTR(bit)}`;
  const kapsam = personeller.filter(p => calisiyorMu(p, bas, bit));
  const S = [];
  const al = (yol) => yol.reduce((o, k) => (o == null ? undefined : o[k]), g);
  const ekle = (q) => S.push({ ...q, kod: q.yol.join('|'), deger: al(q.yol), durum: durum(al(q.yol)) });

  /* Çalışma düzeni ve varsayımlar */
  ekle({ grup: 'Çalışma düzeni', yol: ['ayar', 'haftalik_saat'], ...AYAR_TANIMLARI.haftalik_saat, oneri: 45,
    metin: 'Şirkette haftalık normal çalışma süresi kaç saat?',
    aciklama: '4857 sayılı İş Kanunu m.63: haftalık en çok 45 saat. Fiili çalışma saati ve saatlik maliyet bu süreyle hesaplanır.' });
  ekle({ grup: 'Çalışma düzeni', yol: ['ayar', 'haftalik_is_gunu'], ...AYAR_TANIMLARI.haftalik_is_gunu,
    metin: 'Haftada kaç gün çalışılıyor?', aciklama: 'İş günü sayısı ve günlük çalışma süresi (haftalık saat ÷ gün) buna göre bulunur.' });
  ekle({ grup: 'Çalışma düzeni', yol: ['ayar', 'dini_bayram_gun'], ...AYAR_TANIMLARI.dini_bayram_gun,
    metin: `${donemMetni} döneminde Ramazan ve Kurban Bayramı tatilinin iş gününe denk gelen kısmı toplam kaç gün?`,
    aciklama: 'Arife yarım gün 0,5 sayılır. Sabit tarihli resmî tatiller (1 Ocak, 23 Nisan, 1 Mayıs, 19 Mayıs, 15 Temmuz, 30 Ağustos, 28 Ekim öğleden sonra, 29 Ekim — 2429 s.K.) otomatik hesaplanır; dini bayramların tarihi her yıl değiştiği için sorulur.' });
  if (bit.slice(0, 4) > bas.slice(0, 4)) {
    ekle({ grup: 'Çalışma düzeni', yol: ['ayar', 'ucret_artis_yuzde'], ...AYAR_TANIMLARI.ucret_artis_yuzde, oneri: 0,
      metin: `Dönem ${bit.slice(0, 4)} yılına uzanıyor. Yeni yıl başında ücret ve yan haklara yüzde kaç artış uygulandı / uygulanacak?`,
      aciklama: 'Artış yoksa 0 girin.' });
    ekle({ grup: 'Çalışma düzeni', yol: ['ayar', 'tavan_artis_yuzde'], ...AYAR_TANIMLARI.tavan_artis_yuzde, oneri: 0,
      metin: `${bit.slice(0, 4)} yılı için asgari ücret, SGK tavanı ve kıdem tavanı Yasal parametreler sekmesinde girilmemişse yüzde kaç artışla tahmin edilsin?`,
      aciklama: 'Parametreler girilmişse bu oran kullanılmaz.' });
  }

  /* Departmanlar */
  const depler = departmanlar(kapsam);
  for (const d of depler) {
    const kisi = kapsam.filter(p => (p.departman || '(belirtilmemiş)') === d).length;
    ekle({ grup: 'Departmanlar', yol: ['departmanlar', d, 'tur'], tur: 'secim', secenekler: DEPARTMAN_TUR,
      metin: `"${d}" departmanı (${kisi} kişi) doğrudan gelir üreten bir kâr merkezi mi, destek birimi mi?`,
      aciklama: 'Destek birimlerinin maliyeti kâr merkezlerine dağıtılır.' });
    if (al(['departmanlar', d, 'tur']) === 'kar') {
      ekle({ grup: 'Departmanlar', yol: ['departmanlar', d, 'ciro'], tur: 'sayi', birim: 'TL', min: 0,
        metin: `"${d}" departmanının ${donemMetni} dönemindeki cirosu (KDV hariç net satış) kaç TL?`,
        aciklama: 'Muhasebe kayıtlarından ya da gelir tablosundan alınmalıdır.' });
      ekle({ grup: 'Departmanlar', yol: ['departmanlar', d, 'dogrudan_gider'], tur: 'sayi', birim: 'TL', min: 0,
        metin: `"${d}" departmanının aynı dönemdeki doğrudan giderleri (satılan mal ve hizmet maliyeti, malzeme, dışarıdan alınan iş) kaç TL?`,
        aciklama: 'Personel giderleri ve genel giderler dahil edilmez; onlar ayrıca hesaplanır. Doğrudan gider yoksa 0 girin.' });
    }
  }
  if (Object.values(g.departmanlar || {}).some(d => d?.tur === 'kar') && Object.values(g.departmanlar || {}).some(d => d?.tur === 'destek')) {
    ekle({ grup: 'Departmanlar', yol: ['ayar', 'destek_dagitim'], ...AYAR_TANIMLARI.destek_dagitim,
      metin: 'Destek birimlerinin maliyeti kâr merkezlerine hangi ölçüye göre dağıtılsın?',
      aciklama: 'Kâr merkezi içinde her kişinin payı fiili çalışma saatine göre bulunur.' });
  }

  /* Genel giderler */
  ekle({ grup: 'Genel giderler', yol: ['genel_giderler'], tur: 'liste',
    metin: `${donemMetni} döneminin genel giderleri nelerdir?`,
    aciklama: 'Kira, enerji, iletişim, bilgi işlem, danışmanlık, sigorta, bina/araç amortismanı gibi personel dışı ortak giderleri dönem toplamı olarak girin ve personele nasıl dağıtılacağını seçin. Personel giderleri ve departmanların doğrudan giderleri buraya yazılmaz. Genel gider yoksa listeyi boş kaydedin.' });

  /* Kişi bazında dönem bilgileri */
  const karDep = new Set(Object.entries(g.departmanlar || {}).filter(([, v]) => v?.tur === 'kar').map(([k]) => k));
  for (const a of KISI_ALANLARI.filter(x => !x.kartYedekli)) {
    const hedef = a.yalnizKar ? kapsam.filter(p => karDep.has(p.departman || '(belirtilmemiş)')) : kapsam;
    if (!hedef.length) continue;
    ekle({ grup: 'Kişi bilgileri', yol: ['kisi_alanlari', a.anahtar], tur: 'kaynak',
      secenekler: [['veri', 'Kişi bazında bilgi var (Excel\'den yükleyeceğim ya da tek tek gireceğim)'], [BILINMIYOR, `Bilgi yok — ${a.yedek}`]],
      metin: `${donemMetni} dönemi için kişi bazında "${a.ad}" bilgisi var mı?${a.yalnizKar ? ' (yalnız kâr merkezi çalışanları)' : ''}`,
      aciklama: 'Puantaj / bordro dökümü Excel olarak "Kişi verisi" bölümünden yüklenebilir; dosyada eksik kalan kişiler burada tek tek sorulur.' });
    if (al(['kisi_alanlari', a.anahtar]) !== 'veri') continue;
    for (const p of hedef) {
      const k = kisiAnahtari(p);
      ekle({ grup: `Kişi bilgileri — ${a.ad}`, yol: ['kisiler', k, a.anahtar], tur: 'sayi', birim: a.birim, min: 0,
        kisi: { anahtar: k, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, departman: p.departman },
        metin: `${p.ad_soyad} (${p.sicil_no || '—'}, ${p.departman || '—'}) — ${a.soru}` });
    }
  }
  return S;
}

/** Yanıt yolunu ve değerini doğrular → { yol, deger } | { hata } */
function yanitDogrula(analiz, personeller, yol, deger) {
  if (!Array.isArray(yol) || !yol.length || yol.some(x => typeof x !== 'string')) return { hata: 'Soru yolu geçersiz' };
  const kapsam = personeller.filter(p => calisiyorMu(p, analiz.baslangic, analiz.bitis));
  const temizle = deger === null || deger === undefined || deger === '';
  if (temizle) return { yol, deger: null };
  if (deger === BILINMIYOR) return { yol, deger };
  const sayiKontrol = (min, max) => {
    const n = typeof deger === 'number' ? deger : Number(String(deger).replace(',', '.'));
    if (!Number.isFinite(n)) return { hata: 'Sayı girin' };
    if (min !== undefined && n < min) return { hata: `En az ${min} olabilir` };
    if (max !== undefined && n > max) return { hata: `En çok ${max} olabilir` };
    return { yol, deger: n };
  };
  const [bas, ...kalan] = yol;
  if (bas === 'ayar' && kalan.length === 1 && AYAR_TANIMLARI[kalan[0]]) {
    const t = AYAR_TANIMLARI[kalan[0]];
    if (t.tur === 'secim') return t.secenekler.some(([v]) => v === deger) ? { yol, deger } : { hata: 'Seçenek geçersiz' };
    return sayiKontrol(t.min, t.max);
  }
  if (bas === 'departmanlar' && kalan.length === 2 && departmanlar(kapsam).includes(kalan[0])) {
    if (kalan[1] === 'tur') return DEPARTMAN_TUR.some(([v]) => v === deger) ? { yol, deger } : { hata: 'Seçenek geçersiz' };
    if (['ciro', 'dogrudan_gider'].includes(kalan[1])) return sayiKontrol(0);
  }
  if (bas === 'genel_giderler' && !kalan.length) {
    if (!Array.isArray(deger)) return { hata: 'Gider listesi geçersiz' };
    const depler = departmanlar(kapsam);
    const liste = [];
    for (const [i, x] of deger.entries()) {
      const ad = String(x?.ad ?? '').trim();
      const tutar = Number(String(x?.tutar ?? '').replace(',', '.'));
      if (!ad) return { hata: `Gider ${i + 1}: ad zorunlu` };
      if (!Number.isFinite(tutar) || tutar < 0) return { hata: `Gider ${i + 1}: tutar geçersiz` };
      if (!DAGITIM[x?.dagitim]) return { hata: `Gider ${i + 1}: dağıtım ölçüsü geçersiz` };
      if (x.dagitim === 'departman' && !depler.includes(x.departman)) return { hata: `Gider ${i + 1}: departman seçin` };
      liste.push({ ad, tutar, dagitim: x.dagitim, ...(x.dagitim === 'departman' ? { departman: x.departman } : {}) });
    }
    return { yol, deger: liste };
  }
  if (bas === 'kisi_alanlari' && kalan.length === 1 && KISI_ALAN[kalan[0]]) {
    return deger === 'veri' ? { yol, deger } : { hata: 'Seçenek geçersiz' };
  }
  if (bas === 'kisiler' && kalan.length === 2 && KISI_ALAN[kalan[1]] && kapsam.some(p => kisiAnahtari(p) === kalan[0])) {
    return sayiKontrol(0);
  }
  return { hata: 'Bu bilgi analizde kullanılmıyor' };
}

/** Girdiler nesnesine yanıtı yazar (değişmez kopya döndürür); deger null ise siler */
function yanitYaz(girdiler, yol, deger) {
  const kok = structuredClone(girdiler || {});
  let o = kok;
  for (const k of yol.slice(0, -1)) { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; o = o[k]; }
  const son = yol[yol.length - 1];
  if (deger === null) delete o[son]; else o[son] = deger;
  return kok;
}

/* ═══════════════════════ TAKVİM ═══════════════════════ */
const MS = 86400000;
const ms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const gunFarki = (a, b) => Math.round((ms(b) - ms(a)) / MS);
const isGunuMu = (s, haftalikGun) => { const g = new Date(ms(s)).getUTCDay(); return g !== 0 && (haftalikGun === 6 || g !== 6); };

/** [a,b] aralığındaki iş günü ve sabit tarihli resmî tatil (2429 s.K.) iş günü sayısı */
function takvim(a, b, haftalikGun) {
  let isGunu = 0, tatil = 0;
  for (let t = ms(a); t <= ms(b); t += MS) {
    const s = new Date(t).toISOString().slice(0, 10);
    if (!isGunuMu(s, haftalikGun)) continue;
    isGunu++;
    const ag = s.slice(5);
    const y = +s.slice(0, 4);
    if (['01-01', '04-23', '05-01', '05-19', '08-30', '10-29'].includes(ag) || (ag === '07-15' && y >= 2017)) tatil += 1;
    else if (ag === '10-28') tatil += 0.5;
  }
  return { isGunu, tatil };
}

/** Motorla aynı kural: tam ay 1, kısmi ay gün/30 → aralıktaki ay sayısı */
function aySayisi(a, b) {
  let top = 0;
  let ay = a.slice(0, 8) + '01';
  while (ay <= b) {
    const gunSay = new Date(Date.UTC(+ay.slice(0, 4), +ay.slice(5, 7), 0)).getUTCDate();
    const ayBit = gunEkle(ay, gunSay - 1);
    const s = a > ay ? a : ay, e = b < ayBit ? b : ayBit;
    if (s <= e) { const g = gunFarki(s, e) + 1; top += g === gunSay ? 1 : Math.min(g / 30, 1); }
    ay = ayEkle(ay, 1);
  }
  return top;
}

/* ═══════════════════════ HESAP ═══════════════════════ */
function dagit(tutar, kisiler, agirlik) {
  const w = kisiler.map(agirlik);
  const top = w.reduce((x, y) => x + y, 0);
  if (!(top > 0)) return false;
  kisiler.forEach((k, i) => { k._pay = tutar * w[i] / top; });
  return true;
}

/**
 * @param analiz       { baslangic, bitis, sirket, girdiler }
 * @param personeller  pm_personel satırları (varliklar[] ile)
 * @param parametreler pm_parametreler satırları
 */
function katkiHesapla(analiz, personeller, parametreler) {
  const g = analiz.girdiler || {};
  const ayar = g.ayar || {};
  const bas = analiz.baslangic, bit = analiz.bitis;
  const uyarilar = [];
  const uyar = (u) => { if (!uyarilar.includes(u)) uyarilar.push(u); };
  const eksikler = [];   // "bilgi bulunamadı" kayıtları: { konu, sonuc }

  const kv0 = (p, alan) => (g.kisi_alanlari?.[alan] === 'veri' ? sayiYa(g.kisiler?.[kisiAnahtari(p)]?.[alan]) : null);
  const donemdekiler = personeller.filter(p => calisiyorMu(p, bas, bit));
  // Kartında ücreti olmayan (ör. Humanius personel listesinden gelen) ve bordrosu da aktarılmamış kişinin maliyeti hesaplanamaz
  const ucretsizler = donemdekiler.filter(p => !(Number(p.brut_ucret) > 0) && kv0(p, 'bordro_brut') === null);
  const kapsam = donemdekiler.filter(p => !ucretsizler.includes(p));
  if (ucretsizler.length) {
    const adlar = ucretsizler.slice(0, 8).map(p => `${p.ad_soyad}${p.sicil_no ? ` (${p.sicil_no})` : ''}`).join(', ');
    eksikler.push({ konu: 'Ücret bilgisi', sonuc: `${ucretsizler.length} kişinin kartında ücret yok ve bordrosu aktarılmadı; maliyeti hesaplanmadı: ${adlar}${ucretsizler.length > 8 ? ' ve diğerleri' : ''}` });
  }
  if (!kapsam.length) throw new Error(donemdekiler.length ? 'Dönemde çalışan kişilerin hiçbirinin ücret bilgisi yok (kart ya da bordro)' : 'Seçilen dönemde çalışan personel yok');

  const ucretArtis = sayiYa(ayar.ucret_artis_yuzde);
  const tavanArtis = sayiYa(ayar.tavan_artis_yuzde);
  const yilAsimi = bit.slice(0, 4) > bas.slice(0, 4);
  if (yilAsimi && ucretArtis === null) eksikler.push({ konu: 'Yeni yıl ücret artışı', sonuc: 'ücretler artışsız hesaplandı' });
  if (yilAsimi && tavanArtis === null) eksikler.push({ konu: 'Yasal tavan artışı tahmini', sonuc: 'girilmemiş yasal tutarlar artışsız kullanıldı' });
  const motorIstek = {
    donem: { tur: 'ozel', baslangic: bas, bitis: bit }, hesap_tarihi: bas,
    ucret_artis_yuzde: ucretArtis || 0, tavan_artis_yuzde: tavanArtis || 0,
  };

  const kv = (p, alan) => {
    if (g.kisi_alanlari?.[alan] !== 'veri') return null;
    return sayiYa(g.kisiler?.[kisiAnahtari(p)]?.[alan]);
  };

  /* Prim ve fiili fazla mesai kart üzerinden motora verilir (SGK matrahı, tavan ve kıdem esası doğru kalsın) */
  const kartlar = kapsam.map(p => {
    const cBas = bas > p.ise_giris ? bas : p.ise_giris;
    const cBit = p.cikis && p.cikis < bit ? p.cikis : bit;
    const ay = aySayisi(cBas, cBit);
    const prim = kv(p, 'prim');
    const fm = kv(p, 'fiili_fm_saat');
    const kart = { ...p };
    // Kartta ücret yoksa aylık ücret bordrodaki dönem brütünün aylık ortalamasıdır (kıdem, ihbar ve izin karşılıkları için)
    const bBrut = kv(p, 'bordro_brut');
    const ucretBordrodan = !(Number(p.brut_ucret) > 0) && bBrut !== null && ay > 0;
    if (ucretBordrodan) kart.brut_ucret = bBrut / ay;
    if (prim !== null && ay > 0) kart.yillik_ikramiye = Number(p.yillik_ikramiye || 0) + prim / ay * 12;
    if (fm !== null && ay > 0) kart.aylik_fazla_mesai_saat = fm / ay;
    return { p, kart, cBas, cBit, ay, prim, fm, ucretBordrodan };
  });
  const motor = hesapla(kartlar.map(x => x.kart), parametreler, motorIstek);
  motor.uyarilar.forEach(uyar);

  /* Çalışma düzeni */
  const hSaat = sayiYa(ayar.haftalik_saat);
  const hGun = sayiYa(ayar.haftalik_is_gunu);
  const saatVar = hSaat !== null && hGun !== null;
  if (!saatVar) eksikler.push({ konu: 'Haftalık çalışma süresi / iş günü', sonuc: 'fiili çalışma saati ve saatlik maliyet hesaplanamadı; saate dayalı dağıtımlarda çalışılan gün kullanıldı' });
  const gunlukSaat = saatVar ? hSaat / hGun : null;
  const dini = sayiYa(ayar.dini_bayram_gun);
  if (dini === null) eksikler.push({ konu: 'Dini bayram tatili', sonuc: 'yalnız sabit tarihli resmî tatiller düşüldü' });
  const donemTakvim = saatVar ? takvim(bas, bit, hGun) : null;

  const karDepler = new Set(), destekDepler = new Set();
  const depAyar = g.departmanlar || {};

  const kisiler = kartlar.map(({ p, kart, cBas, cBit, ay, prim, fm, ucretBordrodan }, i) => {
    const m = motor.kisiler[i];
    const b = m.bilesenler;
    const dep = p.departman || '(belirtilmemiş)';
    const tur = depAyar[dep]?.tur === 'kar' || depAyar[dep]?.tur === 'destek' ? depAyar[dep].tur : null;
    if (tur === 'kar') karDepler.add(dep);
    if (tur === 'destek') destekDepler.add(dep);
    const sgkDisi = kv(p, 'sgk_disi_odeme');
    const izinFiili = kv(p, 'kullanilan_izin_gun');
    const rapor = kv(p, 'rapor_gun');
    // Bilinmiyorsa: kişinin dönem sonundaki yıllık izin hakkı × çalışılan gün / 365 (4857 m.53; 1 yılı doldurmamışsa 0)
    const hizmet = hizmetYili(p.ise_giris, cBit);
    const yas = p.dogum_tarihi ? Math.floor(tamAy(p.dogum_tarihi, gunEkle(cBit, -1)) / 12) : null;
    const izinTahmin = hizmet >= 1 ? yillikIzinHakki(Math.floor(hizmet), yas) * m.calisilan_gun / 365 : 0;
    const izin = izinFiili ?? izinTahmin;
    const fmSaat = fm ?? Number(p.aylik_fazla_mesai_saat || 0) * ay;
    const k = {
      anahtar: kisiAnahtari(p), sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, departman: dep, departman_turu: tur,
      yaka: p.yaka, kademe: p.kademe, ise_giris: p.ise_giris, cikis: p.cikis,
      calisilan_gun: m.calisilan_gun, ay: r2(ay),
      bilesen: {
        ucret: b.brut_ucret, ikramiye: b.ikramiye - (prim ?? 0), prim: prim ?? 0, fazla_mesai: b.fazla_mesai,
        sgk: b.sgk_isveren + b.issizlik_isveren,
        yan_hak: b.yemek + b.yol + b.saglik_sigortasi + b.bes + b.diger_yan_hak + b.amortisman,
        karsilik: b.kidem_karsiligi + b.ihbar_karsiligi, sgk_disi: sgkDisi ?? 0,
      },
      kaynak: {}, amortisman: b.amortisman,
      ucret_bordrodan: ucretBordrodan,
      aylik_brut: kart.brut_ucret,
      izin_yukumlulugu: Number(p.kullanilmamis_izin_gun || 0) * Number(kart.brut_ucret || 0) / 30,
      kidem_karsiligi: b.kidem_karsiligi, ihbar_karsiligi: b.ihbar_karsiligi,
      izin_gun: izin, izin_tahmini: izinFiili === null, hak_edilen_izin_gun: m.izin.donemde_hak_edilen_gun,
      izin_bakiyesi_gun: Number(p.kullanilmamis_izin_gun || 0),
      rapor_gun: rapor, fm_saat: fmSaat, fm_fiili: fm !== null,
      prim_bilgisi: prim !== null, sgk_disi_bilgisi: sgkDisi !== null,
      uyarilar: m.uyarilar,
    };
    // Bordrodan gelen fiili tutar, kart bilgisiyle yapılan hesabın yerine geçer
    for (const [bilesen, alan] of Object.entries(BORDRO_BILESEN)) {
      const v = kv(p, alan);
      k.kaynak[bilesen] = v === null ? 'kart' : 'bordro';
      if (v !== null) k.bilesen[bilesen] = bilesen === 'yan_hak' ? v + b.amortisman : v;   // zimmet amortismanı bordroda yer almaz
    }
    k.kaynak.prim = prim !== null ? 'veri' : 'yok';
    k.kaynak.sgk_disi = sgkDisi !== null ? 'veri' : 'yok';
    k.personel_maliyeti = Object.values(k.bilesen).reduce((x, y) => x + y, 0);
    const puantajSaat = kv(p, 'fiili_calisma_saat');
    k.kaynak.saat = puantajSaat !== null ? 'puantaj' : saatVar ? 'takvim' : 'yok';
    if (saatVar) {
      const t = takvim(cBas, cBit, hGun);
      const diniPay = dini !== null && donemTakvim.isGunu > 0 ? dini * t.isGunu / donemTakvim.isGunu : 0;
      k.is_gunu = t.isGunu;
      k.tatil_gun = t.tatil + diniPay;
      k.standart_saat = t.isGunu * gunlukSaat;
      const calisma = Math.max(0, t.isGunu - k.tatil_gun - izin - (rapor ?? 0));
      if (t.isGunu - k.tatil_gun - izin - (rapor ?? 0) < 0) uyar(`${p.ad_soyad}: izin ve rapor günleri dönemdeki iş gününü aşıyor`);
      k.normal_saat = calisma * gunlukSaat;
      k.fiili_saat = k.normal_saat + fmSaat;
    } else {
      k.is_gunu = k.tatil_gun = k.standart_saat = k.normal_saat = k.fiili_saat = null;
    }
    if (puantajSaat !== null) { k.normal_saat = puantajSaat; k.fiili_saat = puantajSaat + fmSaat; }
    return k;
  });
  // Toplam saat ancak her kişinin saati biliniyorsa verilir (eksik kişiyi 0 saymamak için)
  const saatTam = kisiler.every(k => k.fiili_saat !== null);
  if (!saatTam && kisiler.some(k => k.fiili_saat !== null)) uyar('Bazı kişilerin çalışma saati puantajdan geldi, diğerlerininki hesaplanamadı; toplam saat ve saatlik maliyet verilmedi');

  /* Kişi bazında eksik bilgi özetleri */
  for (const a of KISI_ALANLARI.filter(x => !x.kartYedekli)) {
    const hedef = a.yalnizKar ? kisiler.filter(k => k.departman_turu === 'kar') : kisiler;
    if (!hedef.length) continue;
    const kaynak = g.kisi_alanlari?.[a.anahtar];
    const eksik = kaynak === 'veri' ? hedef.filter(k => sayiYa(g.kisiler?.[k.anahtar]?.[a.anahtar]) === null).length : hedef.length;
    if (eksik) eksikler.push({ konu: a.ad, sonuc: `${eksik === hedef.length ? 'hiçbir kişi' : `${eksik} kişi`} için bilgi bulunamadı; ${a.yedek}` });
  }

  const agirlik = (anahtar) => (k) => {
    if (anahtar === 'saat') return saatTam ? k.fiili_saat : k.calisilan_gun;
    if (anahtar === 'maliyet') return k.personel_maliyeti;
    return k.calisilan_gun;
  };

  /* Genel giderler */
  const giderler = [];
  kisiler.forEach(k => { k.genel_gider_payi = 0; });
  if (Array.isArray(g.genel_giderler)) {
    for (const x of g.genel_giderler) {
      let hedef = kisiler, olcu = x.dagitim;
      if (x.dagitim === 'departman') { hedef = kisiler.filter(k => k.departman === x.departman); olcu = 'saat'; }
      if (olcu === 'saat' && !saatVar) uyar(`"${x.ad}" saate göre dağıtılacaktı; çalışma saati bilinmediği için çalışılan güne göre dağıtıldı`);
      const ok = dagit(x.tutar, hedef, agirlik(olcu));
      if (ok) hedef.forEach(k => { k.genel_gider_payi += k._pay; });
      else uyar(`"${x.ad}" gideri dağıtılamadı (hedefte çalışan yok)`);
      giderler.push({ ...x, dagitildi: ok });
    }
  } else {
    eksikler.push({ konu: 'Genel giderler', sonuc: 'genel gider payı hesaplanamadı; tam maliyet yalnız personel maliyetidir' });
  }
  kisiler.forEach(k => { k.tam_maliyet = k.personel_maliyeti + k.genel_gider_payi; delete k._pay; });

  /* Departman özetleri */
  const depMap = new Map();
  for (const k of kisiler) {
    if (!depMap.has(k.departman)) {
      const a = depAyar[k.departman] || {};
      depMap.set(k.departman, {
        ad: k.departman, tur: k.departman_turu, kisi: 0, kisiler: [],
        ciro: k.departman_turu === 'kar' ? sayiYa(a.ciro) : null,
        dogrudan_gider: k.departman_turu === 'kar' ? sayiYa(a.dogrudan_gider) : null,
      });
    }
    const d = depMap.get(k.departman);
    if (k.calisilan_gun > 0) d.kisi++;
    d.kisiler.push(k);
  }
  const deps = [...depMap.values()];
  const topla = (liste, f) => liste.reduce((x, k) => x + (f(k) || 0), 0);
  for (const d of deps) {
    d.personel_maliyeti = topla(d.kisiler, k => k.personel_maliyeti);
    d.genel_gider_payi = topla(d.kisiler, k => k.genel_gider_payi);
    d.tam_maliyet = d.personel_maliyeti + d.genel_gider_payi;
    d.bilesen = Object.fromEntries(Object.keys(d.kisiler[0].bilesen).map(b => [b, topla(d.kisiler, k => k.bilesen[b])]));
    d.fiili_saat = saatTam ? topla(d.kisiler, k => k.fiili_saat) : null;
    d.standart_saat = saatVar ? topla(d.kisiler, k => k.standart_saat) : null;
    d.fm_saat = topla(d.kisiler, k => k.fm_saat);
    d.izin_gun = topla(d.kisiler, k => k.izin_gun);
    d.rapor_gun = topla(d.kisiler, k => k.rapor_gun);
    d.izin_bakiyesi_gun = topla(d.kisiler, k => k.izin_bakiyesi_gun);
    d.calisilan_gun = topla(d.kisiler, k => k.calisilan_gun);
    d.brut_kar = d.ciro !== null && d.dogrudan_gider !== null ? d.ciro - d.dogrudan_gider : null;
    d.destek_payi = 0;
    if (d.tur === null) eksikler.push({ konu: `"${d.ad}" departmanının türü`, sonuc: 'kâr merkezi mi destek birimi mi bilinmediğinden maliyeti dağıtılmadı ve katkısı hesaplanmadı' });
    if (d.tur === 'kar' && d.ciro === null) eksikler.push({ konu: `"${d.ad}" cirosu`, sonuc: 'departman ve kişi geliri ile katkısı hesaplanamadı' });
    if (d.tur === 'kar' && d.ciro !== null && d.dogrudan_gider === null) eksikler.push({ konu: `"${d.ad}" doğrudan giderleri`, sonuc: 'brüt kâr ve net katkı hesaplanamadı; yalnız ciro / maliyet oranı verildi' });
  }

  /* Destek birimlerinin maliyeti → kâr merkezleri */
  const kar = deps.filter(d => d.tur === 'kar');
  const destek = deps.filter(d => d.tur === 'destek');
  const destekToplam = topla(destek, d => d.tam_maliyet);
  let destekOlcu = DESTEK_DAGITIM[ayar.destek_dagitim] ? ayar.destek_dagitim : null;
  kisiler.forEach(k => { k.destek_payi = 0; });
  if (destek.length && kar.length) {
    if (!destekOlcu) {
      eksikler.push({ konu: 'Destek maliyeti dağıtım ölçüsü', sonuc: 'kâr merkezlerinin fiili çalışma saati kullanıldı' });
      destekOlcu = 'saat';
    }
    if (destekOlcu === 'brut_kar' && !kar.every(d => d.brut_kar !== null && d.brut_kar > 0)) {
      uyar('Destek maliyeti brüt kâra göre dağıtılacaktı; her kâr merkezinin brüt kârı bilinmediği (ya da sıfır/eksi olduğu) için personel maliyetine göre dağıtıldı');
      destekOlcu = 'maliyet';
    }
    if (destekOlcu === 'saat' && !saatVar) {
      uyar('Destek maliyeti saate göre dağıtılacaktı; çalışma saati bilinmediği için çalışılan güne göre dağıtıldı');
      destekOlcu = 'kisi';
    }
    const w = { saat: d => d.fiili_saat, kisi: d => d.calisilan_gun, maliyet: d => d.personel_maliyeti, brut_kar: d => d.brut_kar }[destekOlcu];
    if (dagit(destekToplam, kar, w)) {
      for (const d of kar) {
        d.destek_payi = d._pay; delete d._pay;
        if (dagit(d.destek_payi, d.kisiler, agirlik('saat'))) d.kisiler.forEach(k => { k.destek_payi = k._pay; delete k._pay; });
      }
    }
  } else if (destek.length && !kar.length) {
    uyar('Kâr merkezi olarak işaretlenmiş departman yok; destek birimlerinin maliyeti dağıtılamadı');
  }

  /* Gelir ve katkı */
  for (const d of deps) {
    d.net_katki = d.brut_kar !== null ? d.brut_kar - d.tam_maliyet - d.destek_payi : null;
    for (const k of d.kisiler) { k.gelir = null; k.gelir_kaynagi = null; k.brut_kar_payi = null; k.net_katki = null; }
    if (d.tur !== 'kar' || d.ciro === null) continue;
    const kisisel = (k) => (g.kisi_alanlari?.kisisel_ciro === 'veri' ? sayiYa(g.kisiler?.[k.anahtar]?.kisisel_ciro) : null);
    const bilinen = d.kisiler.filter(k => kisisel(k) !== null);
    const bilinenTop = topla(bilinen, kisisel);
    bilinen.forEach(k => { k.gelir = kisisel(k); k.gelir_kaynagi = 'kisisel'; });
    const kalan = d.kisiler.filter(k => kisisel(k) === null);
    if (bilinenTop > d.ciro + 0.005) uyar(`"${d.ad}": kişisel cirolar toplamı (${r2(bilinenTop)} TL) departman cirosunu (${r2(d.ciro)} TL) aşıyor`);
    const artan = Math.max(0, d.ciro - bilinenTop);
    if (kalan.length) {
      if (dagit(artan, kalan, agirlik('saat'))) kalan.forEach(k => { k.gelir = k._pay; k.gelir_kaynagi = 'dagitim'; delete k._pay; });
    } else if (artan > 0.005) {
      d.dagitilmayan_ciro = artan;
      uyar(`"${d.ad}": cironun ${r2(artan)} TL'si kişisel cirolarla eşleşmedi (kişilere dağıtılmadı)`);
    }
    if (d.brut_kar !== null && d.ciro > 0) {
      for (const k of d.kisiler) {
        if (k.gelir === null) continue;
        k.brut_kar_payi = d.brut_kar * k.gelir / d.ciro;
        k.net_katki = k.brut_kar_payi - k.tam_maliyet - k.destek_payi;
      }
    }
  }

  /* Şirket geneli */
  const tumKarBilinir = kar.length > 0 && kar.every(d => d.brut_kar !== null);
  const toplam = {
    kisi: kisiler.filter(k => k.calisilan_gun > 0).length,
    personel_maliyeti: topla(kisiler, k => k.personel_maliyeti),
    genel_gider: topla(giderler, x => x.tutar),
    genel_gider_dagitilan: topla(kisiler, k => k.genel_gider_payi),
    tam_maliyet: topla(kisiler, k => k.tam_maliyet),
    bilesen: Object.fromEntries(Object.keys(kisiler[0].bilesen).map(b => [b, topla(kisiler, k => k.bilesen[b])])),
    fiili_saat: saatTam ? topla(kisiler, k => k.fiili_saat) : null,
    standart_saat: saatVar ? topla(kisiler, k => k.standart_saat) : null,
    fm_saat: topla(kisiler, k => k.fm_saat),
    izin_gun: topla(kisiler, k => k.izin_gun),
    rapor_gun: topla(kisiler, k => k.rapor_gun),
    izin_bakiyesi_gun: topla(kisiler, k => k.izin_bakiyesi_gun),
    destek_maliyeti: destekToplam,
    izin_yukumlulugu: topla(kisiler, k => k.izin_yukumlulugu),
    kidem_karsiligi: topla(kisiler, k => k.kidem_karsiligi),
    ihbar_karsiligi: topla(kisiler, k => k.ihbar_karsiligi),
    amortisman: topla(kisiler, k => k.amortisman),
    hak_edilen_izin_gun: topla(kisiler, k => k.hak_edilen_izin_gun),
    tatil_gun: saatTam ? topla(kisiler, k => k.tatil_gun) : null,
    normal_saat: saatTam ? topla(kisiler, k => k.normal_saat) : null,
    // Her maliyet bileşeni için kaç kişide bordrodan, kaçında kart bilgisinden hesaplandı
    kaynak: Object.fromEntries([...Object.keys(BORDRO_BILESEN), 'prim', 'sgk_disi', 'saat'].map(b => [b,
      kisiler.reduce((o, k) => { o[k.kaynak[b]] = (o[k.kaynak[b]] || 0) + 1; return o; }, {})])),
    ucret_bordrodan: kisiler.filter(k => k.ucret_bordrodan).length,
    ucretsiz: ucretsizler.length,
    ciro: kar.some(d => d.ciro !== null) ? topla(kar, d => d.ciro) : null,
    ciro_tam: kar.length > 0 && kar.every(d => d.ciro !== null),
    brut_kar: tumKarBilinir ? topla(kar, d => d.brut_kar) : null,
  };
  // Şirket net katkısı: kâr merkezlerinin brüt kârı − bütün personelin tam maliyeti (sınıflandırılmamış birimler dahil)
  toplam.net_katki = toplam.brut_kar !== null ? toplam.brut_kar - toplam.tam_maliyet : null;
  if (!kar.length) eksikler.push({ konu: 'Kâr merkezleri', sonuc: 'hiçbir departman kâr merkezi olarak işaretlenmediğinden gelir ve katkı hesaplanmadı' });

  const yuv = (o) => Object.fromEntries(Object.entries(o).map(([a, v]) => [a, typeof v === 'number' ? r2(v) : v && typeof v === 'object' && !Array.isArray(v) ? yuv(v) : v]));
  return {
    donem: { baslangic: bas, bitis: bit },
    sirket: analiz.sirket || null,
    ayar: { haftalik_saat: hSaat, haftalik_is_gunu: hGun, gunluk_saat: gunlukSaat, dini_bayram_gun: dini,
      ucret_artis_yuzde: ucretArtis, tavan_artis_yuzde: tavanArtis, destek_dagitim: destek.length && kar.length ? destekOlcu : null,
      donem_is_gunu: donemTakvim?.isGunu ?? null, donem_resmi_tatil: donemTakvim?.tatil ?? null },
    toplam: yuv(toplam),
    departmanlar: deps.map(({ kisiler: _, ...d }) => yuv(d)).sort((a, b) => (a.tur === b.tur ? b.tam_maliyet - a.tam_maliyet : a.tur === 'kar' ? -1 : b.tur === 'kar' ? 1 : a.tur === 'destek' ? -1 : 1)),
    kisiler: kisiler.map(yuv).sort((a, b) => a.departman.localeCompare(b.departman, 'tr') || a.ad_soyad.localeCompare(b.ad_soyad, 'tr')),
    giderler: Array.isArray(g.genel_giderler) ? giderler : null,   // null: yanıtlanmadı ya da bilinmiyor
    eksikler,
    uyarilar,
    tanimlar: { DAGITIM, DESTEK_DAGITIM },
  };
}

module.exports = {
  BILINMIYOR, KISI_ALANLARI, BORDRO_BILESEN, DAGITIM, DESTEK_DAGITIM, DEPARTMAN_TUR,
  sorular, yanitDogrula, yanitYaz, katkiHesapla, kisiAnahtari, calisiyorMu, takvim, aySayisi,
};
