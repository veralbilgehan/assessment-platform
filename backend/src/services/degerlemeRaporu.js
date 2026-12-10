/**
 * Personel maliyeti değerleme ve denetim raporu
 *   degerlemeBelgesi(o)    → Word (.docx): önde uzun yazılı rapor (kurala dayalı; her cümle hesaplardan üretilir)
 *   degerlemeEkSayfalari(o) → Excel ekine eklenen sayfalar: veri kaynağı ve denetim izi, kaynak / rapor karşılaştırması
 *
 * Metinde yapay zekâ kullanılmaz; rakamlar hesap motorunun (personelMaliyet.js) sonuçlarından gelir.
 *
 * o = {
 *   bilgi:   { sirket, hazirlayan, hesap_tarihi, ucret_artis_yuzde, tavan_artis_yuzde },
 *   kaynak:  { tur: 'kayitli' | 'dosya', … },
 *   kisiler, kaynakKisiler, degisiklikler, cikarilanlar, planli,
 *   S, K:    { donemKodu: hesapla() sonucu } — S: düzeltilmiş veri, K: kaynak veri (düzeltmesiz)
 *   parametreler, tanimlar, kademeler, yakalar, excelAdi
 * }
 */
const { WordBelgesi } = require('./wordBelgesi');
const { yillikIzinHakki, hizmetYili, tamAy } = require('./personelMaliyet');
const { Sayfa, PARA, TAM, YUZDE, r2, tarihTR } = require('./personelMaliyetRaporu');

const F2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const F0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tl = (v) => F2.format(Number(v) || 0);
const TL = (v) => `${tl(v)} TL`;
const say = (v) => F0.format(Number(v) || 0);
const oran = (a, b) => (b ? `%${F1.format(a / b * 100)}` : '—');
const isaretli = (v) => `${v > 0 ? '+' : ''}${tl(v)}`;

const DONEM_SIRA = ['gunluk', 'aylik', 'yillik', 'yil5', 'yil10', 'yil20', 'yil25', 'tum'];
const YAN_HAKLAR = ['yemek', 'yol', 'saglik_sigortasi', 'bes', 'diger_yan_hak'];

const ALAN_ADLARI = {
  brut_ucret: 'Aylık brüt ücret (TL)', yillik_ikramiye: 'Yıllık ikramiye (TL)', yemek: 'Aylık yemek (TL)',
  yol: 'Aylık yol (TL)', saglik_sigortasi: 'Aylık özel sağlık sigortası (TL)', bes: 'Aylık BES işveren katkısı (TL)',
  diger_yan_hak: 'Aylık diğer yan haklar (TL)', aylik_fazla_mesai_saat: 'Aylık fazla mesai (saat)',
  kullanilmamis_izin_gun: 'Kullanılmamış izin bakiyesi (gün)', cikis: 'Çıkış tarihi',
};
const PARA_ALANI = (a) => !['aylik_fazla_mesai_saat', 'kullanilmamis_izin_gun', 'cikis'].includes(a);
const alanDegeri = (alan, v) => (alan === 'cikis' ? (v ? tarihTR(v) : '—') : PARA_ALANI(alan) ? tl(v) : F1.format(Number(v) || 0));

/** Kişi anahtarı: kayıtlı kart → p<id>, dosya satırı / planlı → s<sicil> (route ile aynı kural) */
const anahtar = (k) => (k.id !== undefined && k.id !== null ? `p${k.id}` : `s${k.sicil_no}`);
const planliMi = (k) => String(k.sicil_no || '').startsWith('PLAN-');

/** Değerleme tarihinde geçerli parametre kaydı (projeksiyonsuz) */
function parametre(liste, anahtarAdi, tarih) {
  let d = null;
  for (const p of liste.filter(x => x.anahtar === anahtarAdi).sort((a, b) => a.baslangic.localeCompare(b.baslangic))) {
    if (p.baslangic <= tarih) d = p;
  }
  return d;
}

/** Hesap sonucu kişilerini bir alana göre toplar */
function grupla(kisiler, ad) {
  const m = new Map();
  for (const k of kisiler) {
    const a = ad(k) || '(belirtilmemiş)';
    if (!m.has(a)) m.set(a, { ad: a, kisi: 0, nakit: 0, dahil: 0 });
    const g = m.get(a);
    if (k.calisilan_gun > 0) g.kisi++;
    g.nakit += k.toplam.nakit;
    g.dahil += k.toplam.karsilik_dahil;
  }
  return [...m.values()].sort((a, b) => b.dahil - a.dahil);
}

function donemAraligi(s) {
  return s.donem.tur === 'tum' ? `işe girişten ${tarihTR(s.hesap_tarihi)} / çıkışa kadar` : `${tarihTR(s.donem.baslangic)} – ${tarihTR(s.donem.bitis)}`;
}

/** Ortak analiz: Word ve Excel aynı rakamları kullanır */
function analiz(o) {
  const { S, K, bilgi } = o;
  const H = bilgi.hesap_tarihi;
  const Y = S.yillik, G = S.gunluk;
  const mevcut = o.kisiler.filter(k => !planliMi(k));
  const planliKisi = o.kisiler.filter(planliMi);
  const aktifMi = (k) => k.ise_giris <= H && (!k.cikis || k.cikis >= H);

  const asgari = parametre(o.parametreler, 'asgari_ucret_brut', H);
  const tavan = parametre(o.parametreler, 'kidem_tavani', H);
  const yas = (dogum) => (dogum ? Math.floor(tamAy(dogum, H) / 12) : null);

  const kalite = [];
  // bilgi: true → veri hatası değil, bilgilendirme (özetteki 'bulgu' sayısına girmez)
  const kontrol = (ad, liste, aciklama, bilgiMi = false) => kalite.push({ ad, sayi: liste.length, aciklama, bilgi: bilgiMi, ornek: liste.slice(0, 5).map(k => k.sicil_no || k.ad_soyad) });
  kontrol('Brüt ücreti değerleme tarihindeki brüt asgari ücretin altında olan çalışan',
    mevcut.filter(k => aktifMi(k) && asgari && k.brut_ucret < asgari.deger),
    asgari ? `Brüt asgari ücret ${TL(asgari.deger)}. SGK primi asgari ücret üzerinden hesaplanır; ücretin kısmi süreli çalışmayı ya da veri hatasını gösterip göstermediği doğrulanmalıdır.` : 'Asgari ücret parametresi bulunamadı.');
  kontrol('Departmanı boş olan çalışan', mevcut.filter(k => !k.departman), 'Departman kırılımında "(belirtilmemiş)" grubunda gösterilir.');
  kontrol('Yaka bilgisi boş olan çalışan', mevcut.filter(k => !k.yaka), 'Yaka kırılımında "(belirtilmemiş)" grubunda gösterilir.');
  kontrol('Kademe bilgisi boş olan çalışan', mevcut.filter(k => !k.kademe), 'Kademe kırılımında "(belirtilmemiş)" grubunda gösterilir.');
  kontrol('Doğum tarihi boş olan çalışan', mevcut.filter(k => !k.dogum_tarihi), '18 yaş altı ve 50 yaş üstü için en az 20 günlük izin kuralı (4857 s.K. m.53) bu kişilere uygulanamadı.');
  kontrol('Aylık fazla mesaisi 22,5 saati (yıllık 270 saat sınırı) aşan çalışan', mevcut.filter(k => k.aylik_fazla_mesai_saat * 12 > 270), '4857 s.K. m.41 yıllık 270 saat sınırı; maliyet girilen saatle hesaplanmıştır.');
  kontrol('İzin bakiyesi, değerleme tarihindeki bir yıllık yasal izin hakkını aşan çalışan',
    mevcut.filter(k => aktifMi(k) && k.kullanilmamis_izin_gun > yillikIzinHakki(Math.floor(hizmetYili(k.ise_giris, H)), yas(k.dogum_tarihi))),
    'Birikmiş izin, çıkışta ödenecek izin ücreti yükümlülüğünü artırır (4857 s.K. m.59).');
  const tavanAsan = (G.kisiler || []).filter(k => k.cikis_halinde && tavan && k.cikis_halinde.kidem_esas_ucret >= tavan.deger - 0.005);
  kontrol('Giydirilmiş ücreti kıdem tazminatı tavanına ulaşan çalışan', tavanAsan,
    tavan ? `Kıdem tavanı ${TL(tavan.deger)}; kıdem tazminatı tavanla sınırlandırılmıştır (1475 s.K. m.14).` : 'Kıdem tavanı parametresi bulunamadı.', true);
  kontrol('İşe giriş tarihi değerleme tarihinden sonra olan çalışan (planlı işe alımlar hariç)', mevcut.filter(k => k.ise_giris > H), 'Bu kişiler giriş tarihlerinden itibaren maliyete girer.', true);
  kontrol('Çıkış tarihi değerleme tarihinden önce olan kayıt', mevcut.filter(k => k.cikis && k.cikis < H), 'İleriye dönük dönemlerde maliyet oluşturmaz; yalnızca "tüm çalışma süresi" hesabına girer.', true);

  // Yükümlülükler (değerleme günü, günlük senaryo)
  const aktifG = G.kisiler.filter(k => k.cikis_halinde && k.calisilan_gun > 0);
  const kidemHakli = aktifG.filter(k => k.cikis_halinde.kidem_tazminati > 0);
  const ortHizmet = aktifG.length ? aktifG.reduce((a, k) => a + k.cikis_halinde.hizmet_yili, 0) / aktifG.length : 0;

  // Planlı çıkışlar: çıkış tarihi değerleme tarihinde ya da sonrasında verilen / değiştirilen kişiler
  const tumKisi = new Map(S.tum.kisiler.map(k => [anahtar(k), k]));
  const planliCikis = o.degisiklikler.filter(d => d.alan === 'cikis' && d.yeni && d.yeni >= H)
    .map(d => ({ ...d, sonuc: tumKisi.get(d.anahtar) }));

  // Planlı işe alım satırlarının yıllık etkisi
  const planEtki = o.planli.map((p, i) => {
    const on = `PLAN-${i + 1}-`;
    const kisiler = Y.kisiler.filter(k => String(k.sicil_no).startsWith(on));
    return { ...p, yillik: kisiler.reduce((a, k) => a + k.toplam.karsilik_dahil, 0) };
  });

  // Alan bazında düzeltme özeti
  const alanOzet = [];
  for (const alan of Object.keys(ALAN_ADLARI)) {
    const l = o.degisiklikler.filter(d => d.alan === alan);
    if (!l.length) continue;
    alanOzet.push(alan === 'cikis'
      ? { alan, kisi: l.length }
      : { alan, kisi: l.length, kaynak: l.reduce((a, d) => a + d.kaynak, 0), yeni: l.reduce((a, d) => a + d.yeni, 0) });
  }

  const departman = grupla(Y.kisiler, k => k.departman);
  const yaka = grupla(Y.kisiler, k => o.yakalar[k.yaka]);
  const kademe = grupla(Y.kisiler, k => (k.kademe ? o.kademeler[k.kademe] || k.kademe : null));
  const yillikSirali = [...Y.kisiler].filter(k => k.calisilan_gun > 0).sort((a, b) => b.toplam.karsilik_dahil - a.toplam.karsilik_dahil);
  const ustDilim = Math.max(1, Math.ceil(yillikSirali.length * 0.1));
  const ustDilimPay = yillikSirali.slice(0, ustDilim).reduce((a, k) => a + k.toplam.karsilik_dahil, 0);

  const brutIkr = Y.bilesenler.brut_ucret + Y.bilesenler.ikramiye;
  const yanHak = YAN_HAKLAR.reduce((a, k) => a + Y.bilesenler[k], 0);
  const prim = Y.bilesenler.sgk_isveren + Y.bilesenler.issizlik_isveren;

  // Uyarılar: kişi uyarıları metne göre gruplanır; dönem uyarıları tekilleştirilir
  const uyariSay = new Map();
  for (const k of Y.kisiler) for (const u of k.uyarilar) if (u !== 'Seçilen dönemde çalışmıyor') uyariSay.set(u, (uyariSay.get(u) || 0) + 1);
  const donemUyarilari = [...new Set(DONEM_SIRA.flatMap(kod => S[kod]?.uyarilar || []))];

  return {
    H, Y, G, mevcut, planliKisi, aktifMi, asgari, tavan, kalite, aktifG, kidemHakli, ortHizmet, planliCikis, planEtki,
    alanOzet, departman, yaka, kademe, yillikSirali, ustDilim, ustDilimPay, brutIkr, yanHak, prim,
    kisiUyarilari: [...uyariSay.entries()].sort((a, b) => b[1] - a[1]), donemUyarilari,
    duzeltmeVar: o.degisiklikler.length > 0 || o.cikarilanlar.length > 0 || o.planli.length > 0,
  };
}

function kaynakMetni(o) {
  const k = o.kaynak;
  if (k.tur === 'dosya') return `İK programından alınan "${k.dosya_adi}" dosyasından`;
  return 'uygulamadaki personel kartlarından';
}

/* ═══════════════════════ WORD RAPORU ═══════════════════════ */
function degerlemeBelgesi(o) {
  const a = analiz(o);
  const { S, K, bilgi } = o;
  const { H, Y, G } = a;
  const A = S.aylik, Y5 = S.yil5;
  const sirket = bilgi.sirket;
  const raporTarihi = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
  const b = new WordBelgesi({
    baslik: `${sirket} — Personel Maliyeti Değerleme ve Denetim Raporu`,
    ustBilgi: `${sirket} · Personel Maliyeti Değerleme ve Denetim Raporu · ${tarihTR(H)}`,
    altBilgi: 'Gizli — kişisel veri içerir',
  });
  const plSay = o.planli.reduce((t, p) => t + p.kisi_sayisi, 0);

  /* ── Kapak ── */
  b.bosluk(1800);
  b.paragraf('Personel Maliyeti Değerleme ve Denetim Raporu', { stil: 'Title', hizala: 'sol' });
  b.paragraf(sirket, { stil: 'Subtitle', hizala: 'sol' });
  b.bosluk(600);
  const kapak = [
    ['Değerleme tarihi', tarihTR(H)],
    ['Rapor tarihi', raporTarihi],
    ...(bilgi.hazirlayan ? [['Hazırlayan', bilgi.hazirlayan]] : []),
    ['Kapsam', `${say(a.mevcut.length)} çalışan kaydı${plSay ? ` ve ${say(plSay)} planlı işe alım` : ''}`],
    ['Veri kaynağı', o.kaynak.tur === 'dosya' ? `İK programı dosyası: ${o.kaynak.dosya_adi}` : 'Uygulamadaki personel kartları'],
    ['Ek', `${o.excelAdi} (formüllü Excel tabloları)`],
  ];
  b.tablo({ basliklar: ['Rapor bilgisi', ''], satirlar: kapak.map(([x, y]) => [{ metin: x, kalin: true }, y]), genislikler: [1, 3], hizalar: ['sol', 'sol'] });
  b.bosluk(1200);
  b.not('Bu rapor, şirket değerlemesinde kullanılmak üzere personel giderleri ve çalışanlara ilişkin yükümlülükler hakkında bilgi vermek amacıyla, girilen veriler ve yürürlükteki yasal parametrelerle kurala dayalı olarak üretilmiştir. Çalışan adları ve ücret bilgileri içerir; 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında gizli tutulmalıdır.');
  b.sayfaSonu();

  /* ── İçindekiler ── */
  const bolumler = ['Yönetici Özeti', 'Amaç, Kapsam ve Değerleme Tarihi', 'Veri Kaynakları ve Veri Kalitesi', 'Yöntem ve Yasal Dayanak',
    'Yapılan Düzeltmeler ve Varsayımlar (Denetim İzi)', 'Bulgular', 'Uyarılar', 'Sınırlamalar ve Açıklamalar', 'Sonuç', 'Ek: Excel Tabloları'];
  b.baslik('İçindekiler');
  bolumler.forEach((x, i) => b.paragraf(`${i + 1}. ${x}`, { hizala: 'sol', sonrasi: 60 }));
  b.sayfaSonu();

  /* ── 1. Yönetici özeti ── */
  b.baslik('1. Yönetici Özeti');
  b.paragraf(`${sirket} için ${tarihTR(H)} değerleme tarihi itibarıyla hazırlanan bu raporda, ${kaynakMetni(o)} alınan ${say(a.mevcut.length)} çalışan kaydının${plSay ? ` ve ${say(plSay)} planlı işe alımın` : ''} işverene maliyeti ile çalışanlara ilişkin yükümlülükler hesaplanmıştır. Değerleme tarihinde ${say(G.kisi_sayisi)} kişi çalışmaktadır.`);
  b.paragraf(`Değerleme tarihinden başlayan ilk 12 ayda personelin işverene maliyeti ${TL(Y.toplam.nakit)}, aynı dönemde biriken kıdem ve ihbar tazminatı karşılıkları dahil ${TL(Y.toplam.karsilik_dahil)}'dir. İlk ayın maliyeti ${TL(A.toplam.nakit)}'dir. Değerleme tarihinde tüm çalışanların iş sözleşmesi sona erse ödenecek kıdem tazminatı, ihbar tazminatı ve kullanılmamış izin ücreti toplamı ${TL(G.cikis_halinde.toplam)}'dir.`);
  b.tablo({
    baslikYazi: 'Tablo 1 — Temel göstergeler',
    basliklar: ['Gösterge', 'Değer'],
    hizalar: ['sol', 'sag'], genislikler: [3, 1.3],
    satirlar: [
      ['Değerleme tarihinde çalışan sayısı', `${say(G.kisi_sayisi)} kişi`],
      ['İlk ay personel maliyeti (TL)', tl(A.toplam.nakit)],
      ['İlk 12 ay personel maliyeti (TL)', tl(Y.toplam.nakit)],
      ['İlk 12 ay, kıdem ve ihbar karşılıkları dahil (TL)', tl(Y.toplam.karsilik_dahil)],
      ['Kişi başı yıllık maliyet, karşılıklar hariç (TL)', Y.kisi_sayisi ? tl(Y.toplam.nakit / Y.kisi_sayisi) : '—'],
      ['İşveren maliyetinin brüt ücret + ikramiyeye oranı', a.brutIkr ? `${F2.format(Y.toplam.nakit / a.brutIkr)} kat` : '—'],
      ['Değerleme tarihinde kıdem tazminatı yükümlülüğü (TL)', tl(G.cikis_halinde.kidem_tazminati)],
      ['Değerleme tarihinde ihbar tazminatı yükümlülüğü (TL)', tl(G.cikis_halinde.ihbar_tazminati)],
      ['Değerleme tarihinde kullanılmamış izin ücreti (TL)', tl(G.cikis_halinde.izin_ucreti)],
      [{ metin: 'Çalışanlara ilişkin toplam yükümlülük (TL)', kalin: true }, { metin: tl(G.cikis_halinde.toplam), kalin: true }],
      ['5 yıllık toplam maliyet, karşılıklar dahil (TL)', tl(Y5.toplam.karsilik_dahil)],
    ],
  });
  const one = [];
  if (a.departman.length) {
    const d0 = a.departman[0];
    one.push(`En yüksek maliyetli departman ${d0.ad}: ${say(d0.kisi)} kişi, yıllık maliyetteki payı ${oran(d0.dahil, Y.toplam.karsilik_dahil)}.`);
  }
  one.push(`Çalışanlara ilişkin toplam yükümlülüğün ilk 12 aylık personel maliyetine oranı ${oran(G.cikis_halinde.toplam, Y.toplam.nakit)} düzeyindedir.`);
  one.push(`Maliyetin en yüksek %10'luk dilimindeki ${say(a.ustDilim)} çalışan, yıllık maliyetin ${oran(a.ustDilimPay, Y.toplam.karsilik_dahil)} kadarını oluşturuyor.`);
  if (a.duzeltmeVar) {
    const fark = Y.toplam.karsilik_dahil - K.yillik.toplam.karsilik_dahil;
    one.push(`Rapor formunda yapılan düzeltmeler ilk 12 aylık maliyeti kaynak veriye göre ${TL(Math.abs(fark))} (${oran(Math.abs(fark), K.yillik.toplam.karsilik_dahil)}) ${fark >= 0 ? 'artırmıştır' : 'azaltmıştır'}.`);
  } else {
    one.push('Kaynak veride düzeltme yapılmamıştır; rakamlar verinin kendisini yansıtır.');
  }
  const kaliteSorun = a.kalite.filter(k => k.sayi > 0 && !k.bilgi);
  if (kaliteSorun.length) one.push(`Veri kalitesi kontrollerinin ${say(kaliteSorun.length)} tanesinde bulgu var (Bölüm 3.2).`);
  b.vurgu([[{ metin: 'Değerleme açısından öne çıkanlar', kalin: true }], ...one.map(x => `• ${x}`)]);

  /* ── 2. Amaç ve kapsam ── */
  b.baslik('2. Amaç, Kapsam ve Değerleme Tarihi');
  b.paragraf(`Raporun amacı, ${sirket} için yapılacak değerlemede kullanılmak üzere personel giderlerinin bugünkü ve ileriye dönük tutarını, maliyetin bileşenlerini ve departman, yaka ve kademe dağılımını göstermek; ayrıca değerleme tarihi itibarıyla çalışanlara ilişkin kıdem tazminatı, ihbar tazminatı ve kullanılmamış izin ücreti yükümlülüklerini ortaya koymaktır.`);
  const depSay = new Set(a.mevcut.map(k => k.departman).filter(Boolean)).size;
  b.paragraf(`Kapsam, ${kaynakMetni(o)} alınan ${say(o.kaynakKisiler.length)} kayıttır.${o.cikarilanlar.length ? ` Bunlardan ${say(o.cikarilanlar.length)} kayıt rapor kapsamı dışında bırakılmıştır (Bölüm 5.3).` : ''} Raporda ${say(a.mevcut.length)} çalışan kaydı ${depSay ? `${say(depSay)} departmanda ` : ''}yer almaktadır.${plSay ? ` Ayrıca ${say(o.planli.length)} satırda toplam ${say(plSay)} planlı işe alım varsayım olarak eklenmiştir (Bölüm 5.5).` : ''}`);
  b.paragraf(`Değerleme tarihi olarak ${tarihTR(H)} esas alınmıştır. Günlük, aylık, yıllık, 5, 10, 20 ve 25 yıllık dönemler bu tarihten başlar; "tüm çalışma süresi" ise her çalışanın işe giriş tarihinden çıkış tarihine, çıkmamışsa değerleme tarihine kadar olan süreyi kapsar. Tutarlar Türk lirası, nominal ve iskontosuzdur.`);

  /* ── 3. Veri ── */
  b.baslik('3. Veri Kaynakları ve Veri Kalitesi');
  b.baslik('3.1 Veri kaynağı', 2);
  const k = o.kaynak;
  if (k.tur === 'dosya') {
    b.paragraf(`Veriler, İK programından Excel/CSV olarak alınan "${k.dosya_adi}" dosyasından okunmuştur. Dosyanın boyutu ${say(k.boyut)} bayt, SHA-256 özeti aşağıdadır; aynı dosyanın yeniden kullanıldığı bu özetle doğrulanabilir.`);
    b.paragraf([{ metin: k.sha256, boyut: 8 }], { hizala: 'sol' });
    b.paragraf(`Dosyada ${say(k.veri_satiri)} veri satırı bulunmaktadır: ${say(k.gecerli)} satır geçerli olarak okunmuş, ${say(k.hatali.length)} satır hatalı olduğu için rapora alınmamış${k.atlanan.length ? `, ${say(k.atlanan.length)} toplam/ortalama satırı atlanmış` : ''}tır. Okunan sütunlar: ${k.sutunlar.join(', ')}.${k.taninmayan.length ? ` Tanınmayan ve kullanılmayan sütunlar: ${k.taninmayan.join(', ')}.` : ''}`);
    if (k.hatali.length) {
      b.tablo({
        baslikYazi: 'Tablo 2 — Rapora alınmayan hatalı satırlar',
        basliklar: ['Satır', 'Sicil', 'Ad soyad', 'Sorun'], genislikler: [0.6, 1, 2, 5], hizalar: ['sag', 'sol', 'sol', 'sol'],
        satirlar: k.hatali.slice(0, 60).map(h => [String(h.satir), h.sicil_no || '—', h.ad_soyad || '—', h.hatalar.join('; ')]),
        dipnot: k.hatali.length > 60 ? `İlk 60 satır gösterilmiştir; tamamı Excel ekindeki "Veri ve Düzeltmeler" sayfasındadır.` : undefined,
      });
    }
  } else {
    b.paragraf(`Veriler, uygulamadaki ${say(k.kart_sayisi)} personel kartından alınmıştır. Kartların ${say(k.ik_sayisi)} tanesi İK programından aktarılmış${k.son_aktarim ? ` (son aktarım ${k.son_aktarim})` : ''}, ${say(k.elle_sayisi)} tanesi elle girilmiştir.`);
  }
  b.baslik('3.2 Veri kalitesi kontrolleri', 2);
  b.paragraf('Rapora alınan çalışan kayıtları aşağıdaki kontrollerden geçirilmiştir. Kontroller hesaplamayı durdurmaz; "Kontrol" türündeki bulgular değerleme öncesinde kaynak sistemle doğrulanmalıdır. "Bilgi" türündeki satırlar veri hatası değildir, hesabın nasıl etkilendiğini gösterir.');
  b.tablo({
    basliklar: ['Kontrol', 'Tür', 'Kayıt', 'Açıklama'], genislikler: [3, 0.7, 0.6, 4], hizalar: ['sol', 'sol', 'sag', 'sol'],
    satirlar: a.kalite.map(x => [x.ad, x.bilgi ? 'Bilgi' : 'Kontrol', say(x.sayi), x.sayi ? `${x.aciklama}${x.ornek.length ? ` Örnek: ${x.ornek.join(', ')}${x.sayi > x.ornek.length ? '…' : ''}` : ''}` : 'Bulgu yok.']),
  });

  /* ── 4. Yöntem ── */
  b.baslik('4. Yöntem ve Yasal Dayanak');
  b.paragraf('Hesap her çalışan için ay ay yapılır; kısmi aylar çalışılan gün ÷ 30 oranıyla, tam aylar 1 olarak alınır. Her ay için o tarihte yürürlükte olan yasal parametre kullanılır. Kullanılan kurallar şunlardır:');
  [
    'Dönem maliyeti = brüt ücret + ikramiye/12 + fazla mesai + SGK işveren payı + işsizlik sigortası işveren payı + yan haklar (yemek, yol, özel sağlık sigortası, BES işveren katkısı, diğer) + zimmetli varlık amortismanı.',
    'Fazla mesai = aylık saat × (brüt ücret ÷ aylık çalışma saati) × fazla mesai çarpanı (4857 s. İş Kanunu m.41).',
    'SGK prime esas kazanç = brüt + ikramiye/12 + fazla mesai; alt sınır brüt asgari ücret, üst sınır SGK tavanı (5510 s.K. m.82).',
    'SGK işveren payı = matrah × (işveren oranı − teşvik puanı) %; işsizlik sigortası işveren payı = matrah × işveren oranı (4447 s.K. m.49). Teşvik puanı dönemlere göre parametrelerde tanımlıdır (5510 s.K. m.81/ı).',
    'Kıdem tazminatı = min(giydirilmiş aylık brüt, kıdem tazminatı tavanı) × hizmet yılı; hizmet 1 yılı doldurmadıysa 0 (1475 s.K. m.14). Giydirilmiş brüt = brüt + ikramiye/12 + düzenli yan haklar; fazla mesai dahil edilmez.',
    'İhbar tazminatı = giydirilmiş günlük brüt × bildirim süresi; 6 aydan az 14, 6 ay–1,5 yıl 28, 1,5–3 yıl 42, 3 yıldan fazla 56 gün (4857 s.K. m.17).',
    'Kullanılmamış izin ücreti = çıplak günlük brüt × izin bakiyesi (4857 s.K. m.59). Yıllık izin hakkı 1–5 yıl 14, 5–15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş ve altı ile 50 yaş ve üstü için en az 20 gün (m.53).',
    'Kıdem ve ihbar karşılığı = dönem sonundaki yükümlülük − dönem başındaki yükümlülük (dönem içinde biriken tutar).',
    'Amortisman = varlık bedeli ÷ faydalı ömür, doğrusal (213 s. VUK m.315).',
    'Gelir vergisi ve damga vergisi çalışanın brüt ücretinden kesildiği için işveren maliyetine ayrıca eklenmez.',
  ].forEach(x => b.madde(x));
  const yururluk = Object.keys(o.tanimlar).map(an => ({ an, p: parametre(o.parametreler, an, H) })).filter(x => x.p);
  b.tablo({
    baslikYazi: `Tablo — Değerleme tarihinde (${tarihTR(H)}) yürürlükte olan yasal parametreler`,
    basliklar: ['Parametre', 'Değer', 'Geçerlilik', 'Kaynak'], genislikler: [2.4, 1.1, 0.9, 4], hizalar: ['sol', 'sag', 'sol', 'sol'],
    satirlar: yururluk.map(({ an, p }) => {
      const t = o.tanimlar[an];
      return [t.ad, t.birim === 'TL' ? tl(p.deger) : `${F2.format(p.deger)} ${t.birim}`, tarihTR(p.baslangic), p.kaynak || 'bilgi bulunamadı'];
    }),
    dipnot: 'Geçmiş ve gelecek dönemlerin parametre değerleri Excel ekindeki "Parametreler" sayfasındadır. Gelecek yıllar için kaydı olmayan TL tutarlı parametrelerde son bilinen değer, girilen yıllık tavan artış oranıyla büyütülür.',
  });

  /* ── 5. Düzeltmeler ── */
  b.baslik('5. Yapılan Düzeltmeler ve Varsayımlar (Denetim İzi)');
  b.paragraf('Bu bölüm, kaynak veriye rapor formunda yapılan tüm değişiklikleri gösterir. Değişiklikler yalnızca bu rapora uygulanmıştır; kaynak veri (İK dosyası ya da personel kartları) değiştirilmemiştir. Kaynak ve düzeltilmiş değerlerin kişi bazında tam listesi Excel ekindeki "Veri ve Düzeltmeler" sayfasındadır.');
  b.baslik('5.1 Genel varsayımlar', 2);
  b.madde(`Yıllık ücret artışı: %${F1.format(bilgi.ucret_artis_yuzde)}. Ücret ve yan haklar değerleme tarihinden sonraki her takvim yılı başında bu oranla artırılmıştır.${bilgi.ucret_artis_yuzde ? '' : ' Artış girilmediği için gelecek yıllar bugünkü ücretle hesaplanmıştır.'}`);
  b.madde(`Yıllık tavan artışı: %${F1.format(bilgi.tavan_artis_yuzde)}. Gelecek yıllar için yasal değeri henüz belli olmayan asgari ücret, SGK tavanı ve kıdem tavanı bu oranla tahmin edilmiştir.`);
  b.madde('Personel devir hızı (istifa, emeklilik, işten çıkarma) varsayılmamıştır; yalnızca formda girilen çıkış tarihleri ve planlı işe alımlar dikkate alınmıştır.');
  b.baslik('5.2 Kişi bazında düzeltmeler', 2);
  if (!o.degisiklikler.length) b.paragraf('Kişi bazında düzeltme yapılmamıştır.');
  else {
    b.paragraf(`${say(new Set(o.degisiklikler.map(d => d.anahtar)).size)} kişide toplam ${say(o.degisiklikler.length)} alan değiştirilmiştir. Alanlara göre özet:`);
    b.tablo({
      basliklar: ['Alan', 'Kişi', 'Kaynak toplamı', 'Rapordaki toplam', 'Fark'], genislikler: [2.6, 0.6, 1.4, 1.4, 1.4], hizalar: ['sol', 'sag', 'sag', 'sag', 'sag'],
      satirlar: a.alanOzet.map(x => (x.alan === 'cikis'
        ? [ALAN_ADLARI[x.alan], say(x.kisi), '—', '—', '—']
        : [ALAN_ADLARI[x.alan], say(x.kisi), alanDegeri(x.alan, x.kaynak), alanDegeri(x.alan, x.yeni), PARA_ALANI(x.alan) ? isaretli(x.yeni - x.kaynak) : F1.format(x.yeni - x.kaynak)])),
    });
    const ilk = o.degisiklikler.slice(0, 50);
    b.tablo({
      baslikYazi: 'Değişiklik listesi',
      basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Alan', 'Kaynak', 'Rapordaki'], genislikler: [0.9, 1.8, 1.5, 2.1, 1.1, 1.1], hizalar: ['sol', 'sol', 'sol', 'sol', 'sag', 'sag'],
      satirlar: ilk.map(d => [d.sicil_no || '—', d.ad_soyad, d.departman || '—', ALAN_ADLARI[d.alan], alanDegeri(d.alan, d.kaynak), alanDegeri(d.alan, d.yeni)]),
      dipnot: o.degisiklikler.length > 50 ? `İlk 50 değişiklik gösterilmiştir; ${say(o.degisiklikler.length)} değişikliğin tamamı Excel ekindedir.` : undefined,
    });
  }
  b.baslik('5.3 Rapor kapsamı dışında bırakılan kayıtlar', 2);
  if (!o.cikarilanlar.length) b.paragraf('Kapsam dışında bırakılan kayıt yoktur.');
  else {
    b.paragraf(`${say(o.cikarilanlar.length)} kayıt rapor kapsamı dışında bırakılmıştır. Bu kişilerin maliyeti ve yükümlülükleri rapordaki hiçbir tutara dahil değildir.`);
    b.tablo({
      basliklar: ['Sicil', 'Ad soyad', 'Departman', 'İşe giriş', 'Aylık brüt (TL)'], genislikler: [1, 2.2, 2, 1.1, 1.3], hizalar: ['sol', 'sol', 'sol', 'sol', 'sag'],
      satirlar: o.cikarilanlar.slice(0, 60).map(x => [x.sicil_no || '—', x.ad_soyad, x.departman || '—', tarihTR(x.ise_giris), tl(x.brut_ucret)]),
      dipnot: o.cikarilanlar.length > 60 ? 'İlk 60 kayıt gösterilmiştir; tamamı Excel ekindedir.' : undefined,
    });
  }
  b.baslik('5.4 Planlı çıkışlar', 2);
  if (!a.planliCikis.length) b.paragraf('Değerleme tarihinden sonrası için çıkış tarihi girilmemiştir.');
  else {
    const odeme = a.planliCikis.reduce((t, x) => t + (x.sonuc?.cikis_halinde?.toplam || 0), 0);
    b.paragraf(`${say(a.planliCikis.length)} çalışana değerleme tarihinden sonra bir çıkış tarihi verilmiştir. Bu kişilerin maliyeti çıkış tarihinde sona erer; çıkışta ödenecek kıdem, ihbar ve izin ücreti toplamı ${TL(odeme)}'dir. İhbar tazminatı, bildirim süresi kullandırılmadan yapılan fesih varsayımıyla hesaplanmıştır.`);
    b.tablo({
      basliklar: ['Sicil', 'Ad soyad', 'Çıkış tarihi', 'Hizmet (yıl)', 'Kıdem (TL)', 'İhbar (TL)', 'İzin (TL)', 'Toplam (TL)'],
      genislikler: [0.9, 1.8, 1, 0.8, 1.1, 1.1, 1, 1.2], hizalar: ['sol', 'sol', 'sol', 'sag', 'sag', 'sag', 'sag', 'sag'],
      satirlar: a.planliCikis.map(x => {
        const c = x.sonuc?.cikis_halinde || {};
        return [x.sicil_no || '—', x.ad_soyad, tarihTR(x.yeni), F1.format(c.hizmet_yili || 0), tl(c.kidem_tazminati), tl(c.ihbar_tazminati), tl(c.izin_ucreti), tl(c.toplam)];
      }),
    });
  }
  b.baslik('5.5 Planlı işe alımlar', 2);
  if (!o.planli.length) b.paragraf('Planlı işe alım varsayımı girilmemiştir.');
  else {
    b.paragraf(`Kadro planı olarak ${say(plSay)} kişilik işe alım varsayımı eklenmiştir. Bu kişiler gerçek çalışan değildir; raporda "PLAN-" ile başlayan sicil numaralarıyla, girilen ücret ve işe giriş tarihiyle hesaplanmıştır.`);
    b.tablo({
      basliklar: ['Departman', 'Yaka', 'Kademe', 'Kişi', 'Aylık brüt (TL)', 'İşe giriş', 'İlk 12 ay etkisi (TL)'],
      genislikler: [1.8, 0.9, 1.3, 0.6, 1.2, 1, 1.4], hizalar: ['sol', 'sol', 'sol', 'sag', 'sag', 'sol', 'sag'],
      satirlar: a.planEtki.map(p => [p.departman, o.yakalar[p.yaka] || '—', p.kademe ? o.kademeler[p.kademe] || p.kademe : '—', say(p.kisi_sayisi), tl(p.brut_ucret), tarihTR(p.ise_giris), tl(p.yillik)]),
    });
  }
  b.baslik('5.6 Düzeltmelerin etkisi', 2);
  const etki = [['aylik', 'İlk ay'], ['yillik', 'İlk 12 ay'], ['yil5', '5 yıl'], ['yil10', '10 yıl']];
  b.paragraf(a.duzeltmeVar
    ? 'Aşağıdaki tablo, kaynak verinin düzeltmesiz hali ile bu rapordaki düzeltilmiş veriyi aynı parametre ve varsayımlarla karşılaştırır.'
    : 'Düzeltme yapılmadığı için kaynak veri ile rapor rakamları aynıdır.');
  b.tablo({
    basliklar: ['Dönem', 'Kaynak veri (TL)', 'Rapor (TL)', 'Fark (TL)', 'Fark %'], genislikler: [2.2, 1.6, 1.6, 1.5, 0.9], hizalar: ['sol', 'sag', 'sag', 'sag', 'sag'],
    satirlar: [
      ...etki.map(([kod, ad]) => [`${ad} — karşılıklar dahil`, tl(K[kod].toplam.karsilik_dahil), tl(S[kod].toplam.karsilik_dahil),
        isaretli(S[kod].toplam.karsilik_dahil - K[kod].toplam.karsilik_dahil), oran(S[kod].toplam.karsilik_dahil - K[kod].toplam.karsilik_dahil, K[kod].toplam.karsilik_dahil)]),
      ['Değerleme tarihinde toplam yükümlülük', tl(K.gunluk.cikis_halinde.toplam), tl(G.cikis_halinde.toplam),
        isaretli(G.cikis_halinde.toplam - K.gunluk.cikis_halinde.toplam), oran(G.cikis_halinde.toplam - K.gunluk.cikis_halinde.toplam, K.gunluk.cikis_halinde.toplam)],
    ],
  });

  /* ── 6. Bulgular ── */
  b.baslik('6. Bulgular');
  b.baslik('6.1 Dönemlere göre maliyet', 2);
  b.paragraf(`İlk 12 aylık maliyet ${TL(Y.toplam.karsilik_dahil)}, 5 yıllık toplam ${TL(Y5.toplam.karsilik_dahil)}'dir (karşılıklar dahil). Uzun dönemler, girilen yıllık ücret artışı (%${F1.format(bilgi.ucret_artis_yuzde)}) ve mevcut kadronun değişmeden sürdüğü varsayımıyla hesaplanmıştır; emeklilik ve ayrılmalar varsayılmadığından 20 ve 25 yıllık tutarlar üst sınır niteliğindedir.`);
  b.tablo({
    basliklar: ['Dönem', 'Aralık', 'Kişi', 'Dönem maliyeti (TL)', 'Karşılıklar dahil (TL)', 'Dönem sonu yükümlülük (TL)'],
    genislikler: [1.4, 2.2, 0.6, 1.6, 1.6, 1.6], hizalar: ['sol', 'sol', 'sag', 'sag', 'sag', 'sag'],
    satirlar: DONEM_SIRA.map(kod => S[kod]).map(s => [s.donem.ad, donemAraligi(s), say(s.kisi_sayisi), tl(s.toplam.nakit), tl(s.toplam.karsilik_dahil), tl(s.cikis_halinde.toplam)]),
    dipnot: '"Tüm çalışma süresi" geçmiş dönemleri de bugünkü ücretle hesaplar (ücret geçmişi tutulmaz); fiilen ödenmiş tutarla aynı değildir.',
  });
  b.baslik('6.2 Maliyetin bileşenleri (ilk 12 ay)', 2);
  const bilesenSatir = Y.bilesen_tanimlari.filter(x => x.grup === 'nakit' && Y.bilesenler[x.anahtar] !== 0)
    .map(x => [x.ad, tl(Y.bilesenler[x.anahtar]), oran(Y.bilesenler[x.anahtar], Y.toplam.nakit)]);
  b.paragraf(`İlk 12 aylık maliyetin ${oran(a.brutIkr, Y.toplam.nakit)} kadarı brüt ücret ve ikramiyeden, ${oran(a.prim, Y.toplam.nakit)} kadarı SGK ve işsizlik sigortası işveren priminden, ${oran(a.yanHak, Y.toplam.nakit)} kadarı yan haklardan oluşmaktadır.${Y.bilesenler.fazla_mesai ? ` Fazla mesainin payı ${oran(Y.bilesenler.fazla_mesai, Y.toplam.nakit)} düzeyindedir.` : ''} Aynı dönemde ${TL(Y.bilesenler.kidem_karsiligi)} kıdem ve ${TL(Y.bilesenler.ihbar_karsiligi)} ihbar karşılığı birikmektedir.`);
  b.tablo({
    basliklar: ['Bileşen', 'Tutar (TL)', 'Pay'], genislikler: [3, 1.5, 0.8], hizalar: ['sol', 'sag', 'sag'], toplamSatiri: true,
    satirlar: [...bilesenSatir, ['Dönem maliyeti', tl(Y.toplam.nakit), '%100,0']],
  });
  const grupTablo = (baslik, liste, metinAd) => {
    b.baslik(baslik, 2);
    if (liste.length) {
      const l0 = liste[0];
      const kb = (g) => (g.kisi ? g.nakit / g.kisi : 0);
      const enYuksekKb = [...liste].filter(g => g.kisi).sort((x, y) => kb(y) - kb(x))[0];
      b.paragraf(`İlk 12 ayda ${metinAd} kırılımında en yüksek maliyet "${l0.ad}" grubundadır (${say(l0.kisi)} kişi, ${TL(l0.dahil)}, ${oran(l0.dahil, Y.toplam.karsilik_dahil)}).${enYuksekKb && enYuksekKb !== l0 ? ` Kişi başı maliyetin en yüksek olduğu grup: "${enYuksekKb.ad}" (${TL(kb(enYuksekKb))}).` : ''}`);
    }
    b.tablo({
      basliklar: [metinAd[0].toLocaleUpperCase('tr') + metinAd.slice(1), 'Kişi', 'Dönem maliyeti (TL)', 'Karşılıklar dahil (TL)', 'Pay', 'Kişi başı (TL)'],
      genislikler: [2.4, 0.6, 1.6, 1.6, 0.8, 1.4], hizalar: ['sol', 'sag', 'sag', 'sag', 'sag', 'sag'], toplamSatiri: true,
      satirlar: [...liste.map(g => [g.ad, say(g.kisi), tl(g.nakit), tl(g.dahil), oran(g.dahil, Y.toplam.karsilik_dahil), g.kisi ? tl(g.nakit / g.kisi) : '—']),
        ['TOPLAM', say(Y.kisi_sayisi), tl(Y.toplam.nakit), tl(Y.toplam.karsilik_dahil), '%100,0', Y.kisi_sayisi ? tl(Y.toplam.nakit / Y.kisi_sayisi) : '—']],
    });
  };
  grupTablo('6.3 Departman dağılımı (ilk 12 ay)', a.departman, 'departman');
  grupTablo('6.4 Yaka dağılımı (ilk 12 ay)', a.yaka, 'yaka');
  grupTablo('6.5 Kademe dağılımı (ilk 12 ay)', a.kademe, 'kademe');

  b.baslik('6.6 Çalışanlara ilişkin yükümlülükler (değerleme tarihi)', 2);
  b.paragraf(`Değerleme tarihinde çalışan ${say(a.aktifG.length)} kişinin ortalama hizmet süresi ${F1.format(a.ortHizmet)} yıldır. Bunlardan ${say(a.kidemHakli.length)} kişi bir yıllık hizmeti doldurduğu için kıdem tazminatı hakkı kazanmıştır. Tüm iş sözleşmeleri değerleme tarihinde sona erse ödenecek tutar ${TL(G.cikis_halinde.toplam)}'dir: kıdem tazminatı ${TL(G.cikis_halinde.kidem_tazminati)}, ihbar tazminatı ${TL(G.cikis_halinde.ihbar_tazminati)}, kullanılmamış izin ücreti ${TL(G.cikis_halinde.izin_ucreti)}.`);
  b.paragraf('Değerlemede bu yükümlülükler, işletmenin devri halinde alıcıya geçen ve nakit çıkışına yol açabilecek kalemler olarak borç benzeri kalem şeklinde ele alınabilir. Kıdem tazminatı yalnızca kanunda sayılan fesih hallerinde, ihbar tazminatı ise bildirim süresi kullandırılmadan yapılan fesihte doğar; rapordaki tutarlar en yüksek yükümlülüğü gösterir.');
  const ustYuk = [...a.aktifG].sort((x, y) => y.cikis_halinde.toplam - x.cikis_halinde.toplam).slice(0, 10);
  b.tablo({
    baslikYazi: 'Yükümlülüğü en yüksek 10 çalışan',
    basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Hizmet (yıl)', 'Kıdem (TL)', 'İhbar (TL)', 'İzin (TL)', 'Toplam (TL)'],
    genislikler: [0.9, 1.8, 1.4, 0.8, 1.1, 1, 1, 1.2], hizalar: ['sol', 'sol', 'sol', 'sag', 'sag', 'sag', 'sag', 'sag'],
    satirlar: ustYuk.map(x => [x.sicil_no || '—', x.ad_soyad, x.departman || '—', F1.format(x.cikis_halinde.hizmet_yili),
      tl(x.cikis_halinde.kidem_tazminati), tl(x.cikis_halinde.ihbar_tazminati), tl(x.cikis_halinde.izin_ucreti), tl(x.cikis_halinde.toplam)]),
  });

  b.baslik('6.7 Maliyet yoğunlaşması', 2);
  b.paragraf(`Maliyeti en yüksek ${say(a.ustDilim)} çalışan (kadronun %10'u), ilk 12 aylık maliyetin ${oran(a.ustDilimPay, Y.toplam.karsilik_dahil)} kadarını oluşturmaktadır. Bu kişilerin ayrılması ya da ücret değişikliği, toplam maliyeti oransal olarak daha fazla etkiler.`);
  b.tablo({
    baslikYazi: 'İlk 12 ayda maliyeti en yüksek 10 çalışan',
    basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Kademe', 'Karşılıklar dahil (TL)', 'Pay'],
    genislikler: [0.9, 2, 1.6, 1.4, 1.5, 0.7], hizalar: ['sol', 'sol', 'sol', 'sol', 'sag', 'sag'],
    satirlar: a.yillikSirali.slice(0, 10).map(x => [x.sicil_no || '—', x.ad_soyad, x.departman || '—', x.kademe ? o.kademeler[x.kademe] || x.kademe : '—',
      tl(x.toplam.karsilik_dahil), oran(x.toplam.karsilik_dahil, Y.toplam.karsilik_dahil)]),
  });

  b.baslik('6.8 Uzun dönem görünümü', 2);
  b.tablo({
    basliklar: ['Dönem', 'Toplam, karşılıklar dahil (TL)', 'Yıllık ortalama (TL)', 'Dönem sonu yükümlülük (TL)'],
    genislikler: [1.2, 2, 1.8, 2], hizalar: ['sol', 'sag', 'sag', 'sag'],
    satirlar: [['yillik', 1], ['yil5', 5], ['yil10', 10], ['yil20', 20], ['yil25', 25]].map(([kod, yil]) =>
      [S[kod].donem.ad, tl(S[kod].toplam.karsilik_dahil), tl(S[kod].toplam.karsilik_dahil / yil), tl(S[kod].cikis_halinde.toplam)]),
    dipnot: 'Dönem sonu yükümlülük, o dönemin son gününde tüm çalışanların ayrılması halinde ödenecek kıdem + ihbar + izin ücretidir.',
  });

  /* ── 7. Uyarılar ── */
  b.baslik('7. Uyarılar');
  if (!a.kisiUyarilari.length && !a.donemUyarilari.length) b.paragraf('Hesap motoru uyarı vermemiştir.');
  else {
    if (a.donemUyarilari.length) {
      b.paragraf('Parametrelerle ilgili uyarılar:');
      a.donemUyarilari.forEach(u => b.madde(u));
    }
    if (a.kisiUyarilari.length) {
      b.paragraf('İlk 12 aylık hesapta kişi bazında verilen uyarılar (kişi sayısıyla):');
      b.tablo({
        basliklar: ['Uyarı', 'Kişi'], genislikler: [6, 0.8], hizalar: ['sol', 'sag'],
        satirlar: a.kisiUyarilari.slice(0, 30).map(([u, n]) => [u, say(n)]),
        dipnot: 'Tüm dönemlerin kişi bazında uyarıları Excel ekindeki "Uyarılar" sayfasındadır.',
      });
    }
  }

  /* ── 8. Sınırlamalar ── */
  b.baslik('8. Sınırlamalar ve Açıklamalar');
  [
    `Rapor, ${kaynakMetni(o)} alınan verilere ve formda yapılan düzeltmelere dayanır. Veriler bu raporun hazırlanması sırasında bordro kayıtları, SGK aylık prim ve hizmet belgeleri ya da muhtasar ve prim hizmet beyannameleriyle mutabakata tabi tutulmamıştır.`,
    'Ücretler brüt olarak alınmıştır. Net ücret üzerinden anlaşılan çalışanlarda brüt tutarın kaynak sistemden doğru aktarıldığı varsayılmıştır.',
    'Ücret geçmişi tutulmadığından "tüm çalışma süresi" hesabı geçmiş dönemleri de bugünkü ücretle yapar; geçmişte fiilen ödenen tutardan farklıdır.',
    'Kıdem tazminatı yükümlülüğü, değerleme tarihinde tüm iş sözleşmelerinin sona erdiği varsayımıyla nominal (iskontosuz) hesaplanmıştır. TMS 19 Çalışanlara Sağlanan Faydalar standardındaki aktüeryal yöntem (iskonto oranı, gelecekteki ücret artışı, tazminat almadan ayrılma olasılığı) uygulanmamıştır; finansal tablolardaki kıdem karşılığı bu rapordaki tutardan farklı olabilir.',
    'İhbar tazminatı yalnızca bildirim süresi kullandırılmadan yapılan fesihte doğar; rapordaki tutar en yüksek yükümlülüğü gösterir.',
    'Gelecek dönemlerde personel devir hızı, terfi ve kadro değişikliği (formdaki planlı işe alım ve çıkışlar dışında) varsayılmamıştır.',
    'Gelecek yılların yasal parametreleri, belli olmayanlar için son bilinen değer ve girilen tavan artış oranıyla tahmin edilmiştir. SGK işveren teşvikinin dönemlerine göre parametrelerdeki puanla uygulandığı ve teşvik koşullarının (prim borcu bulunmaması vb.) sağlandığı varsayılmıştır.',
    'Rapor, girilen verilerle kurala dayalı olarak otomatik üretilmiştir; metindeki her tutar Excel ekindeki tablolardan izlenebilir. Hukuki veya mali müşavirlik görüşü yerine geçmez.',
  ].forEach(x => b.madde(x));

  /* ── 9. Sonuç ── */
  b.baslik('9. Sonuç');
  b.paragraf(`${tarihTR(H)} itibarıyla ${sirket} bünyesinde ${say(G.kisi_sayisi)} kişi çalışmaktadır. Personelin işverene maliyeti ilk ay ${TL(A.toplam.nakit)}, ilk 12 ayda karşılıklar dahil ${TL(Y.toplam.karsilik_dahil)}, beş yılda ${TL(Y5.toplam.karsilik_dahil)}'dir. Değerleme tarihindeki çalışanlara ilişkin yükümlülük ${TL(G.cikis_halinde.toplam)} olup değerlemede borç benzeri kalem olarak dikkate alınması önerilir.${a.duzeltmeVar ? ` Bu tutarlar, Bölüm 5'te listelenen düzeltme ve varsayımları içerir.` : ''}${kaliteSorun.length ? ' Bölüm 3.2\'deki veri kalitesi bulgularının değerleme öncesinde kaynak sistemle doğrulanması gerekir.' : ''}`);

  /* ── Ek ── */
  b.baslik('10. Ek: Excel Tabloları');
  b.paragraf(`Rapora eşlik eden "${o.excelAdi}" dosyası, bu metindeki tüm rakamların kaynağıdır. Toplamlar ve kırılımlar formüldür; süzgeç ve pivot ile ek analiz yapılabilir. Sayfalar:`);
  [
    'Özet — tüm dönemlerin maliyet ve yükümlülük özeti.',
    'Veri ve Düzeltmeler — veri kaynağı, kişi bazında kaynak / rapordaki değerler, kapsam dışı kayıtlar, planlı işe alımlar ve hatalı satırlar (denetim izi).',
    'Karşılaştırma — kaynak veri ile düzeltilmiş verinin dönem bazında farkı.',
    'Kırılımlar Aylık / Yıllık / Tüm Süre — departman, yaka ve kademe tabloları (personel sayfalarından SUMIFS ile).',
    'Personel Aylık / Yıllık / Tüm Süre — kişi bazında bileşenler, karşılıklar ve çıkış halinde yükümlülük.',
    'Uyarılar ve Parametreler — hesap motorunun uyarıları, kullanılan yasal değerler ve kaynakları.',
  ].forEach(x => b.madde(x));

  return b.buffer();
}

/* ═══════════════════════ EXCEL EK SAYFALARI ═══════════════════════ */
function degerlemeEkSayfalari(o) {
  const a = analiz(o);
  const { S, K, bilgi } = o;

  /* Veri ve düzeltmeler */
  const v = new Sayfa('Veri ve Düzeltmeler');
  v.yaz(1, 1, 'Veri kaynağı ve denetim izi');
  v.yaz(2, 1, `${bilgi.sirket} · değerleme tarihi ${tarihTR(bilgi.hesap_tarihi)} · düzeltmeler yalnızca rapora uygulanmıştır, kaynak veri değiştirilmemiştir`);
  let r = 4;
  const k = o.kaynak;
  const bilgiSatiri = (ad, deger, z) => { v.yaz(r, 1, ad); v.yaz(r, 2, deger, z); r++; };
  v.basliklar(r, ['Veri kaynağı', ''], [44, 30]); r++;
  if (k.tur === 'dosya') {
    bilgiSatiri('Tür', 'İK programı dosyası (Excel / CSV)');
    bilgiSatiri('Dosya adı', k.dosya_adi);
    bilgiSatiri('Boyut (bayt)', k.boyut, TAM);
    bilgiSatiri('SHA-256', k.sha256);
    bilgiSatiri('Veri satırı', k.veri_satiri, TAM);
    bilgiSatiri('Geçerli satır', k.gecerli, TAM);
    bilgiSatiri('Hatalı satır (rapora alınmadı)', k.hatali.length, TAM);
    bilgiSatiri('Atlanan özet satırı', k.atlanan.length, TAM);
    bilgiSatiri('Tanınmayan sütunlar', k.taninmayan.join(', ') || '—');
  } else {
    bilgiSatiri('Tür', 'Uygulamadaki personel kartları');
    bilgiSatiri('Kart sayısı', k.kart_sayisi, TAM);
    bilgiSatiri('İK aktarımıyla gelen', k.ik_sayisi, TAM);
    bilgiSatiri('Elle girilen', k.elle_sayisi, TAM);
    if (k.son_aktarim) bilgiSatiri('Son İK aktarımı', k.son_aktarim);
  }
  bilgiSatiri('Rapordaki çalışan kaydı', a.mevcut.length, TAM);
  bilgiSatiri('Kapsam dışı bırakılan', o.cikarilanlar.length, TAM);
  bilgiSatiri('Planlı işe alım (kişi)', a.planliKisi.length, TAM);
  bilgiSatiri('Yıllık ücret artışı (%)', bilgi.ucret_artis_yuzde, '0.0');
  bilgiSatiri('Yıllık tavan artışı (%)', bilgi.tavan_artis_yuzde, '0.0');

  r += 1;
  v.yaz(r, 1, `Kişi bazında düzeltmeler (${o.degisiklikler.length})`); r++;
  v.basliklar(r, ['Sicil No', 'Ad Soyad', 'Departman', 'Alan', 'Kaynak Değer', 'Rapordaki Değer', 'Fark'], [14, 24, 22, 34, 16, 16, 14]);
  const dIlk = r + 1;
  r++;
  if (!o.degisiklikler.length) { v.yaz(r, 1, 'Düzeltme yapılmadı'); r++; }
  for (const d of o.degisiklikler) {
    v.yaz(r, 1, d.sicil_no); v.yaz(r, 2, d.ad_soyad); v.yaz(r, 3, d.departman); v.yaz(r, 4, ALAN_ADLARI[d.alan]);
    if (d.alan === 'cikis') { v.tarih(r, 5, d.kaynak); v.tarih(r, 6, d.yeni); }
    else {
      const z = PARA_ALANI(d.alan) ? PARA : '0.0';
      v.yaz(r, 5, d.kaynak, z); v.yaz(r, 6, d.yeni, z);
      v.formul(r, 7, `F${r}-E${r}`, r2(d.yeni - d.kaynak), z);
    }
    r++;
  }
  if (o.degisiklikler.length) v.ws['!autofilter'] = { ref: `A${dIlk - 1}:G${r - 1}` };

  r += 1;
  v.yaz(r, 1, `Kapsam dışı bırakılan kayıtlar (${o.cikarilanlar.length})`); r++;
  v.basliklar(r, ['Sicil No', 'Ad Soyad', 'Departman', 'İşe Giriş', 'Aylık Brüt Ücret (TL)'], []); r++;
  if (!o.cikarilanlar.length) { v.yaz(r, 1, 'Yok'); r++; }
  for (const x of o.cikarilanlar) { v.yaz(r, 1, x.sicil_no); v.yaz(r, 2, x.ad_soyad); v.yaz(r, 3, x.departman); v.tarih(r, 4, x.ise_giris); v.yaz(r, 5, x.brut_ucret, PARA); r++; }

  r += 1;
  v.yaz(r, 1, `Planlı işe alımlar (${o.planli.length} satır)`); r++;
  v.basliklar(r, ['Departman', 'Yaka', 'Kademe', 'Kişi', 'Aylık Brüt (TL)', 'Yıllık İkramiye (TL)', 'Aylık Yan Hak (TL)', 'İşe Giriş', 'İlk 12 Ay Etkisi (TL)'], [0, 0, 0, 0, 0, 0, 0, 12, 18]); r++;
  if (!o.planli.length) { v.yaz(r, 1, 'Yok'); r++; }
  a.planEtki.forEach(p => {
    v.yaz(r, 1, p.departman); v.yaz(r, 2, o.yakalar[p.yaka] || ''); v.yaz(r, 3, p.kademe ? o.kademeler[p.kademe] || p.kademe : '');
    v.yaz(r, 4, p.kisi_sayisi, TAM); v.yaz(r, 5, p.brut_ucret, PARA); v.yaz(r, 6, p.yillik_ikramiye, PARA); v.yaz(r, 7, p.aylik_yan_hak, PARA);
    v.tarih(r, 8, p.ise_giris); v.yaz(r, 9, r2(p.yillik), PARA); r++;
  });

  if (k.tur === 'dosya') {
    r += 1;
    v.yaz(r, 1, `Rapora alınmayan hatalı satırlar (${k.hatali.length})`); r++;
    v.basliklar(r, ['Satır', 'Sicil No', 'Ad Soyad', 'Sorun'], []); r++;
    if (!k.hatali.length) { v.yaz(r, 1, 'Yok'); r++; }
    for (const h of k.hatali) { v.yaz(r, 1, h.satir, TAM); v.yaz(r, 2, h.sicil_no); v.yaz(r, 3, h.ad_soyad); v.yaz(r, 4, h.hatalar.join('; ')); r++; }
    if (k.atlanan.length) {
      r += 1;
      v.yaz(r, 1, 'Atlanan özet satırları'); r++;
      for (const x of k.atlanan) { v.yaz(r, 1, x.satir, TAM); v.yaz(r, 2, x.metin); r++; }
    }
  }

  r += 1;
  v.yaz(r, 1, 'Veri kalitesi kontrolleri'); r++;
  v.basliklar(r, ['Kontrol', 'Kayıt', 'Açıklama', 'Tür'], []); r++;
  for (const x of a.kalite) { v.yaz(r, 1, x.ad); v.yaz(r, 2, x.sayi, TAM); v.yaz(r, 3, x.sayi ? x.aciklama : 'Bulgu yok'); v.yaz(r, 4, x.bilgi ? 'Bilgi' : 'Kontrol'); r++; }

  /* Karşılaştırma */
  const c = new Sayfa('Karşılaştırma');
  c.yaz(1, 1, 'Kaynak veri ile düzeltilmiş verinin karşılaştırması');
  c.yaz(2, 1, 'Aynı parametre ve artış varsayımlarıyla; "Kaynak veri" düzeltmesiz, kapsam dışı bırakma ve planlı işe alım uygulanmamış haldir. Fark ve oran sütunları formüldür.');
  c.basliklar(4, ['Dönem', 'Kaynak — Dönem Maliyeti (TL)', 'Rapor — Dönem Maliyeti (TL)', 'Fark (TL)', 'Fark %',
    'Kaynak — Karşılıklar Dahil (TL)', 'Rapor — Karşılıklar Dahil (TL)', 'Fark (TL)', 'Fark %',
    'Kaynak — Dönem Sonu Yükümlülük (TL)', 'Rapor — Dönem Sonu Yükümlülük (TL)', 'Fark (TL)'],
  [24, 20, 20, 16, 9, 20, 20, 16, 9, 22, 22, 16]);
  DONEM_SIRA.forEach((kod, i) => {
    const rr = 5 + i, ks = K[kod], ss = S[kod];
    c.yaz(rr, 1, ss.donem.ad);
    c.yaz(rr, 2, ks.toplam.nakit, PARA); c.yaz(rr, 3, ss.toplam.nakit, PARA);
    c.formul(rr, 4, `C${rr}-B${rr}`, r2(ss.toplam.nakit - ks.toplam.nakit));
    c.formul(rr, 5, `IFERROR(D${rr}/B${rr},0)`, ks.toplam.nakit ? (ss.toplam.nakit - ks.toplam.nakit) / ks.toplam.nakit : 0, YUZDE);
    c.yaz(rr, 6, ks.toplam.karsilik_dahil, PARA); c.yaz(rr, 7, ss.toplam.karsilik_dahil, PARA);
    c.formul(rr, 8, `G${rr}-F${rr}`, r2(ss.toplam.karsilik_dahil - ks.toplam.karsilik_dahil));
    c.formul(rr, 9, `IFERROR(H${rr}/F${rr},0)`, ks.toplam.karsilik_dahil ? (ss.toplam.karsilik_dahil - ks.toplam.karsilik_dahil) / ks.toplam.karsilik_dahil : 0, YUZDE);
    c.yaz(rr, 10, ks.cikis_halinde.toplam, PARA); c.yaz(rr, 11, ss.cikis_halinde.toplam, PARA);
    c.formul(rr, 12, `K${rr}-J${rr}`, r2(ss.cikis_halinde.toplam - ks.cikis_halinde.toplam));
  });

  return [v, c];
}

module.exports = { degerlemeBelgesi, degerlemeEkSayfalari, ALAN_ADLARI, analiz };
