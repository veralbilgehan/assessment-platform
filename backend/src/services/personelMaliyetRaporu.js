/**
 * Personel maliyeti Excel raporu — hesap motorunun sonuçlarından çok sayfalı .xlsx üretir.
 *
 * Sayfalar: Özet (tüm dönemler), Kırılımlar (departman / yaka / kademe — SUMIFS ile personel sayfasından),
 * Personel (kişi bazında; aylık, yıllık, tüm süre), Uyarılar, Parametreler (kaynaklarıyla) ve hesap kuralları.
 * Toplamlar formüldür; her formülün hesaplanmış değeri de dosyaya yazılır, böylece formülü yeniden
 * hesaplamayan görüntüleyiciler de doğru rakamı gösterir.
 */
const XLSX = require('xlsx');

const PARA = '#,##0.00;-#,##0.00;"-"';
const TAM = '#,##0;-#,##0;"-"';
const YUZDE = '0.0%;-0.0%;"-"';
const TARIH = 'DD.MM.YYYY';
const KISI = '0" kişi"';

const harf = (c) => XLSX.utils.encode_col(c - 1);
const r2 = (v) => Math.round(v * 100) / 100;
const excelTarihi = (s) => {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
};
const tarihTR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');
/** SUMIFS ölçütü: tırnak iki kez, joker karakterler (* ? ~) kaçışlı */
const olcut = (s) => `"${String(s).replace(/~/g, '~~').replace(/\*/g, '~*').replace(/\?/g, '~?').replace(/"/g, '""')}"`;

/** Hücre yazıcı: değerleri bellekte de tutar ki formüllerin sonucu hesaplanabilsin */
class Sayfa {
  constructor(ad) {
    this.ad = ad;
    this.ws = {};
    this.deger = new Map();
    this.sonSatir = 1;
    this.sonSutun = 1;
    this.genislik = [];
  }
  yaz(r, c, v, z) {
    if (v === null || v === undefined || v === '') return;
    const h = typeof v === 'number' ? { t: 'n', v } : { t: 's', v: String(v) };
    if (z) h.z = z;
    this.ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })] = h;
    this.deger.set(`${r}:${c}`, v);
    this.isaretle(r, c);
  }
  tarih(r, c, s) { this.yaz(r, c, excelTarihi(s), TARIH); }
  formul(r, c, f, v, z = PARA) {
    const h = { t: 'n', v, f };
    if (z) h.z = z;
    this.ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })] = h;
    this.deger.set(`${r}:${c}`, v);
    this.isaretle(r, c);
  }
  oku(r, c) { return this.deger.get(`${r}:${c}`); }
  sayi(r, c) { const v = this.oku(r, c); return typeof v === 'number' ? v : 0; }
  isaretle(r, c) { this.sonSatir = Math.max(this.sonSatir, r); this.sonSutun = Math.max(this.sonSutun, c); }
  basliklar(r, metinler, genislikler) {
    metinler.forEach((m, i) => this.yaz(r, i + 1, m));
    genislikler.forEach((g, i) => { this.genislik[i] = Math.max(this.genislik[i] || 0, g); });
  }
  bitir() {
    this.ws['!ref'] = `A1:${harf(this.sonSutun)}${this.sonSatir}`;
    this.ws['!cols'] = this.genislik.map(w => ({ wch: w || 10 }));
    return this.ws;
  }
}

/* ───────────── Personel sayfası ───────────── */
const P_BAS = ['Sicil No', 'Ad Soyad', 'Departman', 'Yaka', 'Kademe', 'İşe Giriş', 'Çıkış', 'Çalışılan Gün',
  'Brüt Ücret (TL)', 'İkramiye (TL)', 'Fazla Mesai (TL)', 'SGK İşveren (TL)', 'İşsizlik İşveren (TL)',
  'Yemek (TL)', 'Yol (TL)', 'Özel Sağlık Sig. (TL)', 'BES (TL)', 'Diğer Yan Hak (TL)', 'Amortisman (TL)',
  'Dönem Maliyeti (TL)', 'Kıdem Karşılığı (TL)', 'İhbar Karşılığı (TL)', 'Karşılıklar Dahil (TL)',
  'Çıkış Halinde Kıdem (TL)', 'Çıkış Halinde İhbar (TL)', 'Çıkış Halinde İzin Ücreti (TL)',
  'Çıkış Halinde Toplam (TL)', 'Hak Edilen İzin (gün)', 'Uyarılar'];
const P_GEN = [11, 22, 26, 11, 20, 11, 11, 9, ...Array(11).fill(14), 16, 15, 15, 16, 15, 15, 15, 16, 10, 50];
const BILESEN = ['brut_ucret', 'ikramiye', 'fazla_mesai', 'sgk_isveren', 'issizlik_isveren', 'yemek', 'yol',
  'saglik_sigortasi', 'bes', 'diger_yan_hak', 'amortisman'];
const YAN_HAKLAR = ['yemek', 'yol', 'saglik_sigortasi', 'bes', 'diger_yan_hak'];
const ILK = 5;

function personelSayfasi(ad, s, adlar) {
  const p = new Sayfa(ad);
  p.yaz(1, 1, `Personel bazında maliyet — ${s.donem.ad}`);
  p.yaz(2, 1, donemMetni(s));
  p.yaz(3, 1, 'Tutarlar TL. I–S, U–V ve X–Z sütunları hesap motorundan gelir; T, W ve AA sütunları ile TOPLAM satırı formüldür.');
  p.basliklar(4, P_BAS, P_GEN);
  s.kisiler.forEach((k, i) => {
    const r = ILK + i;
    const b = k.bilesenler, ch = k.cikis_halinde || {};
    p.yaz(r, 1, k.sicil_no); p.yaz(r, 2, k.ad_soyad); p.yaz(r, 3, k.departman);
    p.yaz(r, 4, adlar.yaka(k.yaka)); p.yaz(r, 5, adlar.kademe(k.kademe));
    p.tarih(r, 6, k.ise_giris); p.tarih(r, 7, k.cikis);
    p.yaz(r, 8, k.calisilan_gun, TAM);
    BILESEN.forEach((a, j) => p.yaz(r, 9 + j, b[a], PARA));
    p.formul(r, 20, `SUM(I${r}:S${r})`, r2(BILESEN.reduce((t, a) => t + b[a], 0)));
    p.yaz(r, 21, b.kidem_karsiligi, PARA);
    p.yaz(r, 22, b.ihbar_karsiligi, PARA);
    p.formul(r, 23, `T${r}+U${r}+V${r}`, r2(p.sayi(r, 20) + b.kidem_karsiligi + b.ihbar_karsiligi));
    p.yaz(r, 24, ch.kidem_tazminati || 0, PARA);
    p.yaz(r, 25, ch.ihbar_tazminati || 0, PARA);
    p.yaz(r, 26, ch.izin_ucreti || 0, PARA);
    p.formul(r, 27, `SUM(X${r}:Z${r})`, r2(p.sayi(r, 24) + p.sayi(r, 25) + p.sayi(r, 26)));
    p.yaz(r, 28, k.izin.donemde_hak_edilen_gun, TAM);
    p.yaz(r, 29, k.uyarilar.join('; '));
  });
  const son = ILK + s.kisiler.length - 1;
  const t = son + 1;
  p.yaz(t, 1, 'TOPLAM');
  const satirlar = s.kisiler.map((_, i) => ILK + i);
  p.formul(t, 8, `COUNTIF(H${ILK}:H${son},">0")`, satirlar.filter(r => p.sayi(r, 8) > 0).length, KISI);
  for (let c = 9; c <= 28; c++) {
    const L = harf(c);
    p.formul(t, c, `SUM(${L}${ILK}:${L}${son})`, r2(satirlar.reduce((a, r) => a + p.sayi(r, c), 0)), c === 28 ? TAM : PARA);
  }
  p.ws['!autofilter'] = { ref: `A4:AC${son}` };
  return { sayfa: p, ilk: ILK, son };
}

/* ───────────── Kırılım tabloları ───────────── */
const G_BAS = ['{grup}', 'Kişi', 'Brüt + İkramiye (TL)', 'Fazla Mesai (TL)', 'SGK + İşsizlik (TL)', 'Yan Haklar (TL)',
  'Amortisman (TL)', 'Dönem Maliyeti (TL)', 'Kıdem Karşılığı (TL)', 'İhbar Karşılığı (TL)',
  'Karşılıklar Dahil (TL)', 'Pay', 'Çıkış Halinde Toplam (TL)'];
const G_GEN = [30, 8, 17, 15, 17, 15, 14, 17, 16, 16, 18, 8, 18];
// Kırılım sütunu → personel sayfasında toplanan sütunlar
const TOPLANAN = [['I', 'J'], ['K'], ['L', 'M'], ['N', 'O', 'P', 'Q', 'R'], ['S'], ['T'], ['U'], ['V'], ['W']];
const sutunNo = (L) => XLSX.utils.decode_col(L) + 1;

function grupTablosu(g, satir, kaynak, grupAd, grupSutun, degerler, donemAdi) {
  const { sayfa: p, ilk, son } = kaynak;
  const ref = (L) => `'${p.ad}'!$${L}$${ilk}:$${L}$${son}`;
  g.yaz(satir, 1, `${grupAd} bazında — ${donemAdi}`);
  satir += 1;
  g.basliklar(satir, G_BAS.map(h => h.replace('{grup}', grupAd)), G_GEN);
  const ilkR = satir + 1;
  const toplamR = ilkR + degerler.length;
  const gc = sutunNo(grupSutun);
  degerler.forEach(({ deger, gorunen }, i) => {
    const r = ilkR + i;
    const kosul = `${ref(grupSutun)},${olcut(deger)}`;
    const uyan = [];
    for (let pr = ilk; pr <= son; pr++) if ((p.oku(pr, gc) ?? '') === deger) uyan.push(pr);
    const topla = (L) => uyan.reduce((a, pr) => a + p.sayi(pr, sutunNo(L)), 0);
    g.yaz(r, 1, gorunen);
    g.formul(r, 2, `COUNTIFS(${kosul},${ref('H')},">0")`, uyan.filter(pr => p.sayi(pr, 8) > 0).length, TAM);
    TOPLANAN.forEach((harfler, j) => {
      g.formul(r, 3 + j, harfler.map(L => `SUMIFS(${ref(L)},${kosul})`).join('+'), r2(harfler.reduce((a, L) => a + topla(L), 0)));
    });
    g.formul(r, 13, `SUMIFS(${ref('AA')},${kosul})`, r2(topla('AA')));
  });
  for (let c = 2; c <= 13; c++) {
    if (c === 12) continue;
    const L = harf(c);
    let v = 0;
    for (let r = ilkR; r < toplamR; r++) v += g.sayi(r, c);
    g.formul(toplamR, c, `SUM(${L}${ilkR}:${L}${toplamR - 1})`, c === 2 ? v : r2(v), c === 2 ? TAM : PARA);
  }
  const kToplam = g.sayi(toplamR, 11);
  for (let r = ilkR; r < toplamR; r++) {
    g.formul(r, 12, `IFERROR(K${r}/K$${toplamR},0)`, kToplam ? g.sayi(r, 11) / kToplam : 0, YUZDE);
  }
  g.yaz(toplamR, 1, 'TOPLAM');
  let payT = 0;
  for (let r = ilkR; r < toplamR; r++) payT += g.sayi(r, 12);
  g.formul(toplamR, 12, `SUM(L${ilkR}:L${toplamR - 1})`, payT, YUZDE);
  return toplamR + 3;
}

function grupDegerleri(kisiler, alan, adlar) {
  const liste = [];
  if (alan === 'departman') {
    [...new Set(kisiler.map(k => k.departman).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'))
      .forEach(d => liste.push({ deger: d, gorunen: d }));
    if (kisiler.some(k => !k.departman)) liste.push({ deger: '', gorunen: '(belirtilmemiş)' });
  } else if (alan === 'yaka') {
    ['beyaz', 'mavi'].filter(y => kisiler.some(k => k.yaka === y)).forEach(y => liste.push({ deger: adlar.yaka(y), gorunen: adlar.yaka(y) }));
    if (kisiler.some(k => !adlar.yaka(k.yaka))) liste.push({ deger: '', gorunen: '(belirtilmemiş)' });
  } else {
    const sira = Object.keys(adlar.kademeler);
    const var_ = new Set(kisiler.map(k => k.kademe).filter(Boolean));
    [...sira.filter(k => var_.has(k)), ...[...var_].filter(k => !sira.includes(k)).sort((a, b) => a.localeCompare(b, 'tr'))]
      .forEach(k => liste.push({ deger: adlar.kademe(k), gorunen: adlar.kademe(k) }));
    if (kisiler.some(k => !k.kademe)) liste.push({ deger: '', gorunen: '(belirtilmemiş)' });
  }
  return liste;
}

function donemMetni(s) {
  return s.donem.tur === 'tum'
    ? `Dönem: her kişinin işe girişinden çıkışına ya da ${tarihTR(s.hesap_tarihi)} tarihine kadar`
    : `Dönem: ${tarihTR(s.donem.baslangic)} – ${tarihTR(s.donem.bitis)}`;
}

/**
 * @param {object} o
 * @param o.senaryolar   [{ kod, ...hesapla() sonucu }] — Özet satırları bu sırayla
 * @param o.ayrinti      Kişi ve kırılım sayfası açılacak dönem kodları (ör. ['aylik','yillik','tum'])
 * @param o.parametreler pm_parametreler satırları (kaynak dahil)
 * @param o.tanimlar     parametre tanımları { anahtar: { ad, birim } }
 * @param o.kademeler, o.yakalar  görünen adlar
 * @param o.bilgi        { hesap_tarihi, kisi_sayisi, secim_metni, ucret_artis_yuzde, tavan_artis_yuzde }
 * @param o.baslik, o.varsayimNotu, o.veriNotu  isteğe bağlı: Özet başlığı ve okuma notlarındaki varsayım / veri kaynağı satırları
 * @param o.ekSayfalar   isteğe bağlı Sayfa[] — Özet'ten hemen sonra eklenir
 * @returns Buffer (.xlsx)
 */
function raporUret(o) {
  const adlar = {
    kademeler: o.kademeler,
    kademe: (k) => (k ? o.kademeler[k] || k : ''),
    yaka: (y) => (y ? o.yakalar[y] || '' : ''),
  };
  const S = Object.fromEntries(o.senaryolar.map(s => [s.kod, s]));
  const DONEM_SAYFA = { gunluk: 'Günlük', aylik: 'Aylık', yillik: 'Yıllık', yil5: '5 Yıl', yil10: '10 Yıl', yil20: '20 Yıl', yil25: '25 Yıl', tum: 'Tüm Süre', ozel: 'Aralık' };
  const sayfalar = [];

  /* Özet */
  const oz = new Sayfa('Özet');
  const b_ = o.bilgi;
  oz.yaz(1, 1, o.baslik || 'Personel Maliyeti Raporu');
  oz.yaz(2, 1, [
    `${b_.kisi_sayisi} personel (${b_.secim_metni})`,
    `hesap tarihi ${tarihTR(b_.hesap_tarihi)}`,
    `yıllık ücret artışı %${b_.ucret_artis_yuzde || 0}`,
    `yıllık tavan artışı %${b_.tavan_artis_yuzde || 0}`,
    `oluşturma ${new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' })}`,
  ].join(' · '));
  oz.basliklar(4, ['Dönem', 'Başlangıç', 'Bitiş', 'Kişi', 'Brüt + İkramiye (TL)', 'Fazla Mesai (TL)', 'SGK + İşsizlik (TL)',
    'Yan Haklar (TL)', 'Amortisman (TL)', 'Dönem Maliyeti (TL)', 'Kıdem Karşılığı (TL)', 'İhbar Karşılığı (TL)',
    'Karşılıklar Dahil (TL)', 'Dönem Sonu Çıkış Halinde Yükümlülük (TL)', 'Hak Edilen İzin (gün)'],
  [24, 12, 12, 7, 19, 16, 18, 16, 14, 19, 18, 17, 19, 20, 12]);
  o.senaryolar.forEach((s, i) => {
    const r = 5 + i, b = s.bilesenler;
    oz.yaz(r, 1, s.donem.ad);
    if (s.donem.tur === 'tum') { oz.yaz(r, 2, 'kişiye göre'); oz.tarih(r, 3, s.hesap_tarihi); } else { oz.tarih(r, 2, s.donem.baslangic); oz.tarih(r, 3, s.donem.bitis); }
    oz.yaz(r, 4, s.kisi_sayisi, TAM);
    oz.yaz(r, 5, r2(b.brut_ucret + b.ikramiye), PARA);
    oz.yaz(r, 6, b.fazla_mesai, PARA);
    oz.yaz(r, 7, r2(b.sgk_isveren + b.issizlik_isveren), PARA);
    oz.yaz(r, 8, r2(YAN_HAKLAR.reduce((a, k) => a + b[k], 0)), PARA);
    oz.yaz(r, 9, b.amortisman, PARA);
    oz.formul(r, 10, `SUM(E${r}:I${r})`, r2([5, 6, 7, 8, 9].reduce((a, c) => a + oz.sayi(r, c), 0)));
    oz.yaz(r, 11, b.kidem_karsiligi, PARA);
    oz.yaz(r, 12, b.ihbar_karsiligi, PARA);
    oz.formul(r, 13, `J${r}+K${r}+L${r}`, r2(oz.sayi(r, 10) + b.kidem_karsiligi + b.ihbar_karsiligi));
    oz.yaz(r, 14, s.cikis_halinde.toplam, PARA);
    oz.yaz(r, 15, s.izin.donemde_hak_edilen_gun, TAM);
  });
  const n = 5 + o.senaryolar.length + 1;
  [
    'Okuma notları',
    '• Dönem maliyeti: brüt ücret, ikramiye/12, fazla mesai, SGK ve işsizlik işveren payı, yan haklar ve zimmetli varlık amortismanı. Gelir ve damga vergisi çalışanın brütünden kesildiği için eklenmez.',
    '• Kıdem / ihbar karşılığı: dönem sonu yükümlülüğü − dönem başı yükümlülüğü (dönem içinde biriken tutar).',
    '• Çıkış halinde yükümlülük: dönemin son gününde (ya da çıkış tarihinde) iş akdi sona erse ödenecek kıdem + ihbar + kullanılmamış izin ücreti.',
    o.varsayimNotu || '• Dönemler hesap tarihinden başlar. Gelecek yıllar kartlardaki bugünkü ücret ve yan haklarla, girilen yıllık artış oranlarıyla hesaplanır; personel çıkışı ve yeni giriş varsayılmaz.',
    '• Tüm çalışma süresi: her kişinin işe girişinden çıkışına (çıkmamışsa hesap tarihine) kadar, kartlardaki bugünkü ücretle (geçmiş ücret verisi tutulmaz). Asgari ücret, SGK tavanı, kıdem tavanı, SGK oranları ve teşvik puanı her ay için o tarihte geçerli kayıttan alınır.',
    '• Departman, yaka ve kademe kırılımları ilgili personel sayfasından SUMIFS formülüyle toplanır; personel sayfalarında süzgeç kullanılabilir.',
    '• Uyarılar \'Uyarılar\' sayfasında, kullanılan yasal değerler ve kaynakları \'Parametreler\' sayfasındadır.',
  ].forEach((m, i) => oz.yaz(n + i, 1, m));
  sayfalar.push(oz, ...(o.ekSayfalar || []));

  /* Kişi ve kırılım sayfaları */
  const kisiSayfalari = [], kirilimSayfalari = [];
  for (const kod of o.ayrinti) {
    const s = S[kod];
    if (!s) continue;
    const kaynak = personelSayfasi(`Personel ${DONEM_SAYFA[kod]}`, s, adlar);
    kisiSayfalari.push(kaynak.sayfa);
    const g = new Sayfa(`Kırılımlar ${DONEM_SAYFA[kod]}`);
    g.yaz(1, 1, `Departman, yaka ve kademe kırılımı — ${s.donem.ad}`);
    g.yaz(2, 1, `${donemMetni(s)} · formüller '${kaynak.sayfa.ad}' sayfasından toplar · tutarlar TL`);
    let r = 4;
    r = grupTablosu(g, r, kaynak, 'Departman', 'C', grupDegerleri(s.kisiler, 'departman', adlar), s.donem.ad);
    r = grupTablosu(g, r, kaynak, 'Yaka', 'D', grupDegerleri(s.kisiler, 'yaka', adlar), s.donem.ad);
    grupTablosu(g, r, kaynak, 'Kademe', 'E', grupDegerleri(s.kisiler, 'kademe', adlar), s.donem.ad);
    kirilimSayfalari.push(g);
  }
  sayfalar.push(...kirilimSayfalari, ...kisiSayfalari);

  /* Uyarılar */
  const u = new Sayfa('Uyarılar');
  u.yaz(1, 1, 'Uyarılar');
  u.yaz(2, 1, 'Hesap motorunun dönem ve kişi bazında verdiği uyarılar');
  u.basliklar(4, ['Dönem', 'Sicil No', 'Ad Soyad', 'Uyarı'], [24, 11, 22, 110]);
  let r = 5;
  for (const s of o.senaryolar) for (const m of s.uyarilar) { u.yaz(r, 1, s.donem.ad); u.yaz(r, 3, 'Tüm personel'); u.yaz(r, 4, m); r++; }
  for (const kod of o.ayrinti) {
    for (const k of S[kod]?.kisiler || []) for (const m of k.uyarilar) { u.yaz(r, 1, S[kod].donem.ad); u.yaz(r, 2, k.sicil_no); u.yaz(r, 3, k.ad_soyad); u.yaz(r, 4, m); r++; }
  }
  if (r === 5) u.yaz(5, 4, 'Uyarı yok');
  else u.ws['!autofilter'] = { ref: `A4:D${r - 1}` };
  sayfalar.push(u);

  /* Parametreler */
  const pa = new Sayfa('Parametreler');
  pa.yaz(1, 1, 'Kullanılan yasal parametreler ve yöntem');
  pa.basliklar(4, ['Parametre', 'Geçerlilik Başlangıcı', 'Değer', 'Birim', 'Kaynak'], [42, 14, 14, 8, 110]);
  r = 5;
  const sirali = [...o.parametreler].sort((a, b) => a.anahtar.localeCompare(b.anahtar) || a.baslangic.localeCompare(b.baslangic));
  for (const p of sirali) {
    const t = o.tanimlar[p.anahtar] || { ad: p.anahtar, birim: '' };
    pa.yaz(r, 1, t.ad); pa.tarih(r, 2, p.baslangic); pa.yaz(r, 3, Number(p.deger), t.birim === 'TL' ? PARA : '0.00');
    pa.yaz(r, 4, t.birim); pa.yaz(r, 5, p.kaynak || ''); r++;
  }
  r++;
  [
    'Hesap kuralları',
    'Fazla mesai = saat × (brüt ÷ aylık çalışma saati) × fazla mesai çarpanı (4857 s.K. m.41). Yıllık 270 saati aşan kayıtlar uyarılır.',
    'SGK matrahı = brüt + ikramiye/12 + fazla mesai; alt sınır brüt asgari ücret, üst sınır SGK tavanı. İkramiye aylara eşit dağıtılmış kabul edilir.',
    'SGK işveren = matrah × (işveren oranı − teşvik puanı) %; işsizlik işveren = matrah × işsizlik işveren oranı (4447 s.K. m.49).',
    'Kıdem = min(giydirilmiş aylık brüt, kıdem tavanı) × hizmet yılı; 1 yıl dolmadan 0 (1475 s.K. m.14). Giydirilmiş brüt = brüt + ikramiye/12 + yan haklar (fazla mesai hariç).',
    'İhbar = giydirilmiş günlük brüt × 14 / 28 / 42 / 56 gün (6 ay, 1,5 yıl, 3 yıl eşikleri — 4857 s.K. m.17).',
    'Yıllık izin hakkı: 1–5 yıl 14, 5–15 yıl 20, 15 yıl ve üstü 26 gün; 18 ve altı / 50 ve üstü yaşta en az 20 gün (4857 s.K. m.53). İzin ücreti brütün içindedir, ayrıca eklenmez.',
    'Kullanılmamış izin ücreti (çıkış halinde) = çıplak günlük brüt × personel kartındaki izin bakiyesi (4857 s.K. m.59).',
    'Kısmi ay = çalışılan gün ÷ 30; tam ay = 1. Amortisman = bedel ÷ faydalı ömür (doğrusal, VUK m.315), aylara eşit dağıtılır.',
    'Bir parametrenin hesaplanan yıl için kaydı yoksa son kayıt kullanılır (TL tutarlarına yıllık tavan artışı uygulanır) ve Uyarılar sayfasında belirtilir.',
    o.veriNotu || `Personel verisi: uygulamadaki personel kartları — ${b_.kisi_sayisi} kişi (${b_.secim_metni}).`,
  ].forEach((m, i) => pa.yaz(r + i, 1, m));
  sayfalar.push(pa);

  const wb = XLSX.utils.book_new();
  for (const s of sayfalar) XLSX.utils.book_append_sheet(wb, s.bitir(), s.ad);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
}

module.exports = { raporUret, Sayfa, PARA, TAM, YUZDE, TARIH, r2, tarihTR };
