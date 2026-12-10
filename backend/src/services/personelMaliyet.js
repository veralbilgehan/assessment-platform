/**
 * Personel maliyeti hesap motoru (saf fonksiyonlar — veritabanına dokunmaz)
 *
 * Dönem maliyeti (ay ay hesaplanır; kısmi ay = gün / 30, tam ay = 1):
 *   Brüt ücret + ikramiye/12 + fazla mesai + SGK işveren payı + işsizlik işveren payı + yan haklar + amortisman
 *   Fazla mesai     = saat × (brüt / aylık çalışma saati) × fazla mesai çarpanı           (4857 m.41)
 *   SGK matrahı     = brüt + ikramiye/12 + fazla mesai; alt sınır asgari ücret, üst sınır SGK tavanı
 *   SGK işveren     = matrah × (işveren oranı − teşvik puanı) %                           (5510)
 *   İşsizlik        = matrah × işsizlik işveren oranı %                                    (4447 m.49)
 *   Amortisman      = bedel / faydalı ömür (yıllık, doğrusal), aylara eşit dağıtılır       (VUK m.315)
 * Karşılıklar (dönem sonu yükümlülüğü − dönem başı yükümlülüğü):
 *   Kıdem  = min(giydirilmiş aylık brüt, kıdem tavanı) × hizmet yılı; 1 yıl dolmadan 0     (1475 m.14)
 *   İhbar  = giydirilmiş günlük brüt × 14/28/42/56 gün                                     (4857 m.17)
 * Çıkış halinde ayrıca kullanılmamış izin ücreti = çıplak günlük brüt × izin bakiyesi     (4857 m.59)
 * Giydirilmiş ücret = brüt + ikramiye/12 + düzenli yan haklar (fazla mesai hariç).
 * Gelir vergisi ve damga vergisi çalışanın brütünden kesilir; işverene ek maliyet değildir.
 */

const GUN = 86400000;

/* ── Tarih yardımcıları (UTC, 'YYYY-MM-DD') ── */
const ms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const str = (t) => new Date(t).toISOString().slice(0, 10);
const gunEkle = (s, n) => str(ms(s) + n * GUN);
const ayGunSayisi = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
function ayEkle(s, n) {
  const y = +s.slice(0, 4), m = +s.slice(5, 7) - 1 + n, g = +s.slice(8, 10);
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  return str(Date.UTC(yy, mm, Math.min(g, ayGunSayisi(yy, mm))));
}
const gunFarki = (a, b) => Math.round((ms(b) - ms(a)) / GUN);   // b − a
const tarihMetni = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v.slice(0, 10);
  return str(v.getTime() - v.getTimezoneOffset() * 60000);   // pg DATE → yerel gece yarısı
};

/** t günü sonunda tamamlanmış tam ay sayısı (işe giriş günü dahil sayılır) */
function tamAy(giris, t) {
  const e = gunEkle(t, 1);
  const [gy, gm, gg] = [+giris.slice(0, 4), +giris.slice(5, 7), +giris.slice(8, 10)];
  const [ey, em, eg] = [+e.slice(0, 4), +e.slice(5, 7), +e.slice(8, 10)];
  return Math.max(0, (ey - gy) * 12 + (em - gm) - (eg < gg ? 1 : 0));
}
/** Hizmet süresi (yıl, ondalıklı): giriş ve t günü dahil gün sayısı / 365 */
const hizmetYili = (giris, t) => Math.max(0, gunFarki(giris, t) + 1) / 365;
/** t günündeki yaş (tam yıl) */
const yasi = (dogum, t) => (dogum ? Math.floor(tamAy(dogum, gunEkle(t, -1)) / 12) : null);

/* ── Yasal kurallar ── */
/** 4857 m.17 — kıdem ayına göre bildirim süresi (gün) */
function ihbarGunu(ay) {
  if (ay < 6) return 14;
  if (ay < 18) return 28;
  if (ay < 36) return 42;
  return 56;
}
/** 4857 m.53 — k. hizmet yılı dolduğunda hak edilen izin; 18 ve altı / 50 ve üstü yaşta en az 20 gün */
function yillikIzinHakki(hizmetYil, yas) {
  if (hizmetYil < 1) return 0;
  let gun = hizmetYil <= 5 ? 14 : hizmetYil < 15 ? 20 : 26;
  if (yas !== null && yas !== undefined && (yas <= 18 || yas >= 50)) gun = Math.max(gun, 20);
  return gun;
}
const FAZLA_MESAI_YILLIK_SINIR = 270;   // 4857 m.41

/* ── Parametreler ── */
const TUTAR_PARAMETRELERI = new Set(['asgari_ucret_brut', 'sgk_tavan', 'kidem_tavani']);
const ZORUNLU = ['asgari_ucret_brut', 'sgk_tavan', 'sgk_isveren_orani', 'issizlik_isveren_orani',
  'sgk_tesvik_puani', 'kidem_tavani', 'fazla_mesai_carpani', 'aylik_calisma_saati'];

function parametreOkuyucu(satirlar, tavanArtis, uyarilar) {
  const p = {};
  for (const r of satirlar) (p[r.anahtar] ||= []).push({ baslangic: tarihMetni(r.baslangic), deger: Number(r.deger) });
  Object.values(p).forEach(l => l.sort((a, b) => a.baslangic.localeCompare(b.baslangic)));
  const eksik = ZORUNLU.filter(k => !p[k]?.length);
  const uyar = (u) => { if (!uyarilar.includes(u)) uyarilar.push(u); };
  const al = (anahtar, tarih) => {
    const liste = p[anahtar];
    let kayit = null;
    for (const x of liste) if (x.baslangic <= tarih) kayit = x;
    if (!kayit) {
      uyar(`${anahtar}: ${liste[0].baslangic} öncesi için değer girilmemiş; ${liste[0].baslangic} değeri kullanıldı`);
      return liste[0].deger;
    }
    // Son bilinen tutar önceki bir yıla aitse projeksiyon artışı uygulanır
    const yilFarki = +tarih.slice(0, 4) - +kayit.baslangic.slice(0, 4);
    if (TUTAR_PARAMETRELERI.has(anahtar) && yilFarki > 0) {
      if (!tavanArtis) uyar(`${anahtar}: ${tarih.slice(0, 4)} için değer girilmemiş; ${kayit.baslangic} değeri artışsız kullanıldı`);
      return kayit.deger * Math.pow(1 + tavanArtis, yilFarki);
    }
    return kayit.deger;
  };
  return { al, eksik };
}

/* ── Bileşen listesi (arayüz de bu sırayı kullanır) ── */
const BILESENLER = [
  { anahtar: 'brut_ucret',       ad: 'Brüt ücret',                 grup: 'nakit' },
  { anahtar: 'ikramiye',         ad: 'İkramiye',                   grup: 'nakit' },
  { anahtar: 'fazla_mesai',      ad: 'Fazla mesai',                grup: 'nakit' },
  { anahtar: 'sgk_isveren',      ad: 'SGK işveren payı',           grup: 'nakit' },
  { anahtar: 'issizlik_isveren', ad: 'İşsizlik sigortası işveren', grup: 'nakit' },
  { anahtar: 'yemek',            ad: 'Yemek',                      grup: 'nakit' },
  { anahtar: 'yol',              ad: 'Yol',                        grup: 'nakit' },
  { anahtar: 'saglik_sigortasi', ad: 'Özel sağlık sigortası',      grup: 'nakit' },
  { anahtar: 'bes',              ad: 'BES işveren katkısı',        grup: 'nakit' },
  { anahtar: 'diger_yan_hak',    ad: 'Diğer yan haklar',           grup: 'nakit' },
  { anahtar: 'amortisman',       ad: 'Zimmetli varlık amortismanı', grup: 'nakit' },
  { anahtar: 'kidem_karsiligi',  ad: 'Kıdem tazminatı karşılığı',  grup: 'karsilik' },
  { anahtar: 'ihbar_karsiligi',  ad: 'İhbar tazminatı karşılığı',  grup: 'karsilik' },
];
const YAN_HAKLAR = ['yemek', 'yol', 'saglik_sigortasi', 'bes', 'diger_yan_hak'];
const bosBilesen = () => Object.fromEntries(BILESENLER.map(b => [b.anahtar, 0]));

/* ── Dönem ── */
const DONEMLER = {
  gunluk: { ad: 'Günlük', bitis: (b) => b },
  aylik:  { ad: 'Aylık',  bitis: (b) => gunEkle(ayEkle(b, 1), -1) },
  yillik: { ad: 'Yıllık', bitis: (b) => gunEkle(ayEkle(b, 12), -1) },
  yil5:   { ad: '5 yıllık',  bitis: (b) => gunEkle(ayEkle(b, 60), -1) },
  yil10:  { ad: '10 yıllık', bitis: (b) => gunEkle(ayEkle(b, 120), -1) },
  yil20:  { ad: '20 yıllık', bitis: (b) => gunEkle(ayEkle(b, 240), -1) },
  yil25:  { ad: '25 yıllık', bitis: (b) => gunEkle(ayEkle(b, 300), -1) },
  tum:    { ad: 'Tüm çalışma süresi' },
  ozel:   { ad: 'Tarih aralığı' },
};

/**
 * Tek personel için hesap.
 * @param kisi      pm_personel satırı + varliklar[]
 * @param donem     { tur, baslangic, bitis }   (tum: kişinin giriş–çıkış/hesap tarihi)
 * @param ayar      { hesapTarihi, ucretArtis, al }  (artış oranları ondalık: 0.3 = %30)
 */
function kisiHesapla(kisi, donem, ayar, uyarilar) {
  const giris = tarihMetni(kisi.ise_giris);
  const cikis = tarihMetni(kisi.cikis);
  const dogum = tarihMetni(kisi.dogum_tarihi);
  const { hesapTarihi, ucretArtis, al } = ayar;
  const hesapYili = +hesapTarihi.slice(0, 4);
  const carpan = (t) => Math.pow(1 + ucretArtis, Math.max(0, +t.slice(0, 4) - hesapYili));

  let bas, bit;
  if (donem.tur === 'tum') { bas = giris; bit = cikis || hesapTarihi; }
  else { bas = donem.baslangic; bit = donem.bitis; }
  // Çalışılan kısım
  const cBas = bas > giris ? bas : giris;
  const cBit = cikis && cikis < bit ? cikis : bit;

  const n = (k) => Number(kisi[k]) || 0;
  const t = bosBilesen();
  const sonuc = {
    id: kisi.id, sicil_no: kisi.sicil_no, ad_soyad: kisi.ad_soyad, departman: kisi.departman,
    yaka: kisi.yaka, kademe: kisi.kademe, ise_giris: giris, cikis,
    donem_baslangic: bas, donem_bitis: bit, calisilan_gun: 0, bilesenler: t,
    izin: { donemde_hak_edilen_gun: 0, ucret_degeri: 0 }, cikis_halinde: null, uyarilar: [],
  };
  if (cBas > cBit) { sonuc.uyarilar.push('Seçilen dönemde çalışmıyor'); return sonuc; }
  sonuc.calisilan_gun = gunFarki(cBas, cBit) + 1;

  if (n('aylik_fazla_mesai_saat') * 12 > FAZLA_MESAI_YILLIK_SINIR) {
    sonuc.uyarilar.push(`Aylık ${n('aylik_fazla_mesai_saat')} saat fazla mesai yıllık ${FAZLA_MESAI_YILLIK_SINIR} saat yasal sınırı aşıyor (4857 m.41)`);
  }
  const varliklar = (kisi.varliklar || []).map(v => ({
    yillik: Number(v.bedel) / Number(v.faydali_omur_yil),
    bas: tarihMetni(v.alim_tarihi),
    bit: gunEkle(ayEkle(tarihMetni(v.alim_tarihi), Math.round(Number(v.faydali_omur_yil) * 12)), -1),
  }));

  /* Ay ay */
  let ay = cBas.slice(0, 8) + '01';
  while (ay <= cBit) {
    const y = +ay.slice(0, 4), m = +ay.slice(5, 7) - 1;
    const gunSay = ayGunSayisi(y, m);
    const ayBit = gunEkle(ay, gunSay - 1);
    const pay = (a, b) => {   // [a,b] ile bu ayın kesişimi → ay payı
      const s = a > ay ? a : ay, e = b < ayBit ? b : ayBit;
      if (s > e) return 0;
      const g = gunFarki(s, e) + 1;
      return g === gunSay ? 1 : Math.min(g / 30, 1);
    };
    const oran = pay(cBas, cBit);
    const ref = cBas > ay ? cBas : ay;
    const f = carpan(ref);

    const brut = n('brut_ucret') * f;
    const ikr = n('yillik_ikramiye') * f / 12;
    const fm = n('aylik_fazla_mesai_saat') * (brut / al('aylik_calisma_saati', ref)) * al('fazla_mesai_carpani', ref);
    const matrah = Math.min(Math.max(brut + ikr + fm, al('asgari_ucret_brut', ref)), al('sgk_tavan', ref));
    const sgkOran = Math.max(0, al('sgk_isveren_orani', ref) - al('sgk_tesvik_puani', ref)) / 100;

    t.brut_ucret += brut * oran;
    t.ikramiye += ikr * oran;
    t.fazla_mesai += fm * oran;
    t.sgk_isveren += matrah * sgkOran * oran;
    t.issizlik_isveren += matrah * al('issizlik_isveren_orani', ref) / 100 * oran;
    for (const k of YAN_HAKLAR) t[k] += n(k) * f * oran;
    for (const v of varliklar) t.amortisman += v.yillik / 12 * pay(cBas > v.bas ? cBas : v.bas, cBit < v.bit ? cBit : v.bit);

    ay = ayEkle(ay, 1);
  }

  /* Karşılıklar: yükümlülük(dönem sonu) − yükümlülük(dönem başından bir gün önce) */
  const giydirilmis = (tarih) => (n('brut_ucret') + n('yillik_ikramiye') / 12 + YAN_HAKLAR.reduce((a, k) => a + n(k), 0)) * carpan(tarih);
  const yukumluluk = (tarih) => {
    if (tarih < giris) return { kidem: 0, ihbar: 0, izin: 0, ay: 0, yil: 0, ihbar_gun: 0 };
    const ayS = tamAy(giris, tarih);
    const yil = hizmetYili(giris, tarih);
    const g = giydirilmis(tarih);
    const kidemEsas = Math.min(g, al('kidem_tavani', tarih));
    return {
      kidem: ayS >= 12 ? kidemEsas * yil : 0,
      kidem_esas: kidemEsas,
      ihbar: g / 30 * ihbarGunu(ayS),
      ihbar_gun: ihbarGunu(ayS),
      izin: n('brut_ucret') * carpan(tarih) / 30 * n('kullanilmamis_izin_gun'),
      ay: ayS, yil,
    };
  };
  const once = yukumluluk(gunEkle(cBas, -1));
  const sonra = yukumluluk(cBit);
  t.kidem_karsiligi = sonra.kidem - once.kidem;
  t.ihbar_karsiligi = sonra.ihbar - once.ihbar;
  sonuc.cikis_halinde = {
    tarih: cBit,
    hizmet_yili: sonra.yil,
    kidem_esas_ucret: sonra.kidem_esas,
    kidem_tazminati: sonra.kidem,
    ihbar_gun: sonra.ihbar_gun,
    ihbar_tazminati: sonra.ihbar,
    izin_ucreti: sonra.izin,
    toplam: sonra.kidem + sonra.ihbar + sonra.izin,
  };
  if (sonra.ay < 12) sonuc.uyarilar.push('Hizmet 1 yılı doldurmadığından kıdem tazminatı hakkı yok');

  /* Yıllık izin: dönem içindeki her hizmet yılı dönümünde hak edilen gün */
  for (let k = 1; ; k++) {
    const donum = gunEkle(ayEkle(giris, 12 * k), -1);   // k. yılın son günü
    if (donum > cBit) break;
    if (donum < cBas) continue;
    const gun = yillikIzinHakki(k, yasi(dogum, donum));
    sonuc.izin.donemde_hak_edilen_gun += gun;
    sonuc.izin.ucret_degeri += n('brut_ucret') * carpan(donum) / 30 * gun;
  }

  return sonuc;
}

const topla = (hedef, kaynak) => { for (const k of Object.keys(hedef)) hedef[k] += kaynak[k] || 0; };
const nakit = (b) => BILESENLER.filter(x => x.grup === 'nakit').reduce((a, x) => a + b[x.anahtar], 0);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * @param personeller  pm_personel satırları (varliklar[] ile)
 * @param parametreler pm_parametreler satırları
 * @param istek        { donem: {tur, baslangic?, bitis?}, hesap_tarihi, ucret_artis_yuzde, tavan_artis_yuzde, grupla }
 */
function hesapla(personeller, parametreler, istek) {
  const uyarilar = [];
  const hesapTarihi = istek.hesap_tarihi;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hesapTarihi || '')) throw new Error('Hesap tarihi geçersiz');
  const tur = istek.donem?.tur;
  if (!DONEMLER[tur]) throw new Error('Dönem türü geçersiz');

  const { al, eksik } = parametreOkuyucu(parametreler, (Number(istek.tavan_artis_yuzde) || 0) / 100, uyarilar);
  if (eksik.length) throw new Error(`Parametre girilmemiş: ${eksik.join(', ')}`);

  const donem = { tur };
  if (tur === 'ozel') {
    donem.baslangic = istek.donem.baslangic; donem.bitis = istek.donem.bitis;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(donem.baslangic || '') || !/^\d{4}-\d{2}-\d{2}$/.test(donem.bitis || '') || donem.bitis < donem.baslangic) {
      throw new Error('Tarih aralığı geçersiz');
    }
  } else if (tur !== 'tum') {
    donem.baslangic = hesapTarihi; donem.bitis = DONEMLER[tur].bitis(hesapTarihi);
  }

  const ayar = { hesapTarihi, ucretArtis: (Number(istek.ucret_artis_yuzde) || 0) / 100, al };
  // Ücreti kartta olmayan kişi (ör. Humanius personel listesinden gelip bordrosu girilmemiş) hesaba katılmaz: 0 ücretle
  // hesaplamak maliyeti eksik gösterirdi. Ücret bilgisi bulunamadı diye uyarı verilir.
  const ucretsiz = personeller.filter(p => !(Number(p.brut_ucret) > 0));
  if (ucretsiz.length) uyarilar.push(`${ucretsiz.length} kişinin kartında ücret yok (bilgi bulunamadı); hesaba katılmadı: ${ucretsiz.slice(0, 6).map(p => p.ad_soyad).join(', ')}${ucretsiz.length > 6 ? ' ve diğerleri' : ''}`);
  const kisiler = personeller.filter(p => Number(p.brut_ucret) > 0).map(p => kisiHesapla(p, donem, ayar, uyarilar));

  const genel = bosBilesen();
  const cikis = { kidem_tazminati: 0, ihbar_tazminati: 0, izin_ucreti: 0, toplam: 0 };
  const izin = { donemde_hak_edilen_gun: 0, ucret_degeri: 0 };
  const gruplar = new Map();
  const grupAnahtar = istek.grupla && istek.grupla !== 'kisi' ? istek.grupla : null;
  for (const k of kisiler) {
    topla(genel, k.bilesenler);
    if (k.cikis_halinde) topla(cikis, k.cikis_halinde);
    topla(izin, k.izin);
    if (grupAnahtar) {
      const ad = k[grupAnahtar] || '(belirtilmemiş)';
      if (!gruplar.has(ad)) gruplar.set(ad, { ad, kisi_sayisi: 0, bilesenler: bosBilesen() });
      const g = gruplar.get(ad);
      if (k.calisilan_gun > 0) g.kisi_sayisi++;
      topla(g.bilesenler, k.bilesenler);
    }
  }

  const yuvarla = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, r2(v)]));
  const toplamlar = (b) => ({ nakit: r2(nakit(b)), karsilik_dahil: r2(nakit(b) + b.kidem_karsiligi + b.ihbar_karsiligi) });

  return {
    donem: { ...donem, ad: DONEMLER[tur].ad },
    hesap_tarihi: hesapTarihi,
    kisi_sayisi: kisiler.filter(k => k.calisilan_gun > 0).length,
    bilesen_tanimlari: BILESENLER,
    bilesenler: yuvarla(genel),
    toplam: toplamlar(genel),
    cikis_halinde: yuvarla(cikis),
    izin: { donemde_hak_edilen_gun: izin.donemde_hak_edilen_gun, ucret_degeri: r2(izin.ucret_degeri) },
    gruplar: [...gruplar.values()].map(g => ({ ...g, bilesenler: yuvarla(g.bilesenler), toplam: toplamlar(g.bilesenler) }))
      .sort((a, b) => b.toplam.karsilik_dahil - a.toplam.karsilik_dahil),
    kisiler: kisiler.map(k => ({
      ...k, bilesenler: yuvarla(k.bilesenler), toplam: toplamlar(k.bilesenler),
      cikis_halinde: k.cikis_halinde && Object.fromEntries(Object.entries(k.cikis_halinde)
        .map(([a, v]) => [a, typeof v === 'number' && a !== 'ihbar_gun' ? r2(v) : v])),
      izin: { ...k.izin, ucret_degeri: r2(k.izin.ucret_degeri) },
    })),
    uyarilar,
  };
}

module.exports = {
  hesapla, BILESENLER, DONEMLER,
  // kural fonksiyonları (doğrulama için)
  ihbarGunu, yillikIzinHakki, tamAy, hizmetYili, ayEkle, gunEkle,
};
