/**
 * Personel maliyeti ve gelir katkısı raporu (Word .docx)
 * Metin kurala dayalıdır: her rakam katkiHesapla() sonucundan gelir, yapay zekâ kullanılmaz.
 * Bilinmeyen bilgi tahminle doldurulmaz; ilgili yerde "bilgi bulunamadı" yazılır.
 *
 * o = { sonuc: katkiHesapla() çıktısı, analiz: { ad, sirket }, kaynak: { kart_sayisi, son_aktarim, aktarimlar[] },
 *       hazirlayan?, kademeler }
 */
const { WordBelgesi } = require('./wordBelgesi');

const F2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const F0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const BB = 'bilgi bulunamadı';
const yok = (v) => v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v));
const tl = (v) => (yok(v) ? BB : F2.format(v));
const tl0 = (v) => (yok(v) ? BB : F0.format(v));
const TL = (v) => (yok(v) ? BB : `${F2.format(v)} TL`);
const say = (v) => (yok(v) ? BB : F0.format(v));
const say1 = (v) => (yok(v) ? BB : F1.format(v));
const oran = (a, b) => (yok(a) || yok(b) || !b ? '—' : `%${F1.format(a / b * 100)}`);
const kat = (a, b) => (yok(a) || yok(b) || !b ? '—' : `${F2.format(a / b)} kat`);
const tarihTR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');
/* Tablo hücreleri: dar sütunda uzun ifade satırı şişirir; bilinmeyen hücre "—", tablonun dipnotu "— : bilgi bulunamadı" */
const tlH = (v) => (yok(v) ? '—' : F0.format(v));
const sayH = (v) => (yok(v) ? '—' : F0.format(v));
const DIP_BB = '— : bilgi bulunamadı (tahminle doldurulmadı).';
const milyon = (v) => (yok(v) ? BB : Math.abs(v) >= 1e6 ? `${F1.format(v / 1e6)} milyon TL` : `${F0.format(v)} TL`);
const TUR_AD = { kar: 'Kâr merkezi', destek: 'Destek birimi' };

function katkiBelgesi(o) {
  const { sonuc: S, analiz } = o;
  const T = S.toplam;
  const sirket = analiz.sirket || '(şirket adı girilmemiş)';
  const donem = `${tarihTR(S.donem.baslangic)}–${tarihTR(S.donem.bitis)}`;
  const bugun = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
  const kar = S.departmanlar.filter(d => d.tur === 'kar');
  const destek = S.departmanlar.filter(d => d.tur === 'destek');
  const belirsiz = S.departmanlar.filter(d => !d.tur);
  const saatVar = !yok(T.fiili_saat);
  const kisiSayisi = T.kisi;

  const b = new WordBelgesi({ baslik: `${sirket} — Personel Maliyeti ve Gelir Katkısı Raporu`, ustBilgi: `${sirket} · Personel maliyeti ve gelir katkısı · ${donem}`, altBilgi: 'Gizli — kişisel veri içerir' });
  // Sayılar metin olarak biçimlendiği için hizalama açıkça verilir: ilk "sol" sütun sola, kalanlar sağa
  const tabloAsil = b.tablo.bind(b);
  b.tablo = (t) => tabloAsil(t.hizalar ? t : { ...t, hizalar: t.basliklar.map((_, i) => (i < (t.sol ?? 1) ? 'sol' : 'sag')) });

  /* Kapak */
  b.bosluk(1800);
  b.paragraf([{ metin: 'Personel Maliyeti ve Gelir Katkısı Raporu', boyut: 26, kalin: true, renk: '1F3864' }], { hizala: 'sol' });
  b.paragraf([{ metin: sirket, boyut: 14, renk: '595959' }], { hizala: 'sol' });
  b.bosluk(240);
  b.tablo({
    basliklar: ['Rapor bilgisi', ''], genislikler: [1, 2], hizalar: ['sol', 'sol'],
    satirlar: [
      ['Analiz', analiz.ad || '—'],
      ['Dönem', donem],
      ['Rapor tarihi', bugun],
      ...(o.hazirlayan ? [['Hazırlayan', o.hazirlayan]] : []),
      ['Kapsam', `${kisiSayisi} çalışan, ${S.departmanlar.length} departman`],
      ['Veri kaynağı', `Uygulamadaki personel kartları (${o.kaynak.kart_sayisi} kart${o.kaynak.son_aktarim ? `, son İK aktarımı ${o.kaynak.son_aktarim}` : ''}) ve analiz formunda girilen dönem bilgileri`],
    ],
  });
  b.vurgu([[{ metin: 'Bu rapor çalışan adları ve ücret bilgileri içerir; 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında gizli tutulmalıdır. ', kalin: true },
    'Raporda tahmin ya da örnek veri kullanılmamıştır. Girilmeyen bilgiler için "bilgi bulunamadı" yazılmış, hesapta uygulanan yedek kural Bölüm 2.2\'de gösterilmiştir.']]);
  b.sayfaSonu();

  /* İçindekiler */
  b.baslik('İçindekiler');
  ['1. Sonuç', '2. Kapsam, Veri Kaynakları ve Bulunamayan Bilgiler', '3. Yöntem ve Yasal Dayanak', '4. Personel Giderleri',
    '5. Çalışma Saatleri, İzinler ve Fazla Mesai', '6. Genel Giderler ve Dağıtımı', '7. Departman Bazında Gelir ve Katkı',
    '8. Kişi Bazında Sonuçlar', '9. Uyarılar', '10. Sınırlamalar'].forEach(x => b.paragraf(x, { hizala: 'sol', sonrasi: 40 }));

  /* 1. Sonuç */
  b.baslik('1. Sonuç', 1, { yeniSayfa: true });
  const cumle = [];
  cumle.push(`${sirket} için ${donem} döneminde ${kisiSayisi} kişilik kadronun işverene personel maliyeti ${TL(T.personel_maliyeti)}'dir.`);
  if (Array.isArray(S.giderler) && S.giderler.length) cumle.push(`Bu tutara personele dağıtılan ${TL(T.genel_gider_dagitilan)} genel gider eklendiğinde tam maliyet ${TL(T.tam_maliyet)} olur.`);
  else if (Array.isArray(S.giderler)) cumle.push('Dönem için genel gider girilmemiştir (genel gider yok olarak yanıtlanmıştır); tam maliyet personel maliyetine eşittir.');
  else cumle.push('Genel giderler için bilgi bulunamadı; tam maliyet yalnız personel maliyetini gösterir.');
  if (saatVar) cumle.push(`Kadro dönemde toplam ${say(T.fiili_saat)} saat fiilen çalışmıştır; bir çalışma saatinin şirkete tam maliyeti ortalama ${TL(T.tam_maliyet / T.fiili_saat)}'dir.`);
  else cumle.push('Haftalık çalışma süresi için bilgi bulunamadığından fiili çalışma saati ve saatlik maliyet hesaplanamamıştır.');
  if (!yok(T.brut_kar)) {
    cumle.push(`Kâr merkezlerinin ${TL(T.ciro)} cirosundan doğrudan giderler düşüldüğünde kalan ${TL(T.brut_kar)} brüt kâr, bütün personelin tam maliyetini ${kat(T.brut_kar, T.tam_maliyet)} karşılar; personel ve genel giderlerden sonra kalan katkı ${TL(T.net_katki)}'dir.`);
  } else if (!yok(T.ciro)) {
    cumle.push(`Girilen ciro ${TL(T.ciro)}'dir${T.ciro_tam ? '' : ' (bazı kâr merkezlerinin cirosu için bilgi bulunamadı)'}; doğrudan giderlerin tamamı bilinmediğinden şirket geneli brüt kâr ve net katkı için bilgi bulunamadı.`);
  } else {
    cumle.push('Departman cirosu için bilgi bulunamadığından personelin şirkete kazandırdığı gelir ve katkı hesaplanamamıştır.');
  }
  b.paragraf(cumle.join(' '));

  const kpi = [
    ['Dönemde çalışan', `${kisiSayisi} kişi`],
    ['Personel maliyeti (karşılıklar dahil)', TL(T.personel_maliyeti)],
    ['Genel gider payı', Array.isArray(S.giderler) ? TL(T.genel_gider_dagitilan) : BB],
    ['Tam maliyet', TL(T.tam_maliyet)],
    ['Kişi başı tam maliyet', TL(T.tam_maliyet / Math.max(1, kisiSayisi))],
    ['Fiili çalışma saati', saatVar ? `${say(T.fiili_saat)} saat` : BB],
    ['Saatlik tam maliyet', saatVar ? TL(T.tam_maliyet / T.fiili_saat) : BB],
    ['Fazla mesai', `${say(T.fm_saat)} saat · ${TL(T.bilesen.fazla_mesai)}`],
    ['Kullanılan / tahmini yıllık izin', `${say(T.izin_gun)} gün`],
    ['Ciro (kâr merkezleri)', TL(T.ciro)],
    ['Brüt kâr (kâr merkezleri)', TL(T.brut_kar)],
    ['Tam maliyet / brüt kâr', oran(T.tam_maliyet, T.brut_kar)],
    ['Net katkı (brüt kâr − tam maliyet)', TL(T.net_katki)],
  ];
  b.tablo({ baslikYazi: 'Tablo 1 — Temel göstergeler', basliklar: ['Gösterge', 'Değer'], genislikler: [3, 2], hizalar: ['sol', 'sag'], satirlar: kpi });

  const bulgular = [];
  const enYuksek = [...S.departmanlar].sort((x, y) => y.tam_maliyet - x.tam_maliyet)[0];
  if (enYuksek) bulgular.push(`En yüksek maliyetli departman ${enYuksek.ad}: ${enYuksek.kisi} kişi, tam maliyetin ${oran(enYuksek.tam_maliyet, T.tam_maliyet)} kadarı.`);
  const katkili = kar.filter(d => !yok(d.net_katki));
  if (katkili.length) {
    const s = [...katkili].sort((x, y) => y.net_katki - x.net_katki);
    bulgular.push(`Net katkısı en yüksek kâr merkezi ${s[0].ad} (${TL(s[0].net_katki)})${s.length > 1 ? `, en düşük ${s[s.length - 1].ad} (${TL(s[s.length - 1].net_katki)})` : ''}.`);
    const eksi = s.filter(d => d.net_katki < 0);
    if (eksi.length) bulgular.push(`${eksi.length} kâr merkezi kendi brüt kârıyla personel, genel gider ve destek payını karşılayamıyor: ${eksi.map(d => d.ad).join(', ')}.`);
  }
  if (destek.length && T.destek_maliyeti) bulgular.push(`Doğrudan gelir üretmeyen ${destek.length} destek biriminin tam maliyeti ${TL(T.destek_maliyeti)} (toplamın ${oran(T.destek_maliyeti, T.tam_maliyet)} kadarı).`);
  const fmAsan = S.kisiler.filter(k => k.ay > 0 && k.fm_saat * 12 / k.ay > 270);
  if (fmAsan.length) bulgular.push(`${fmAsan.length} çalışanın fazla mesaisi yıllık 270 saat yasal sınırını aşan bir hızda (4857 s.K. m.41).`);
  if (S.eksikler.length) bulgular.push(`${S.eksikler.length} konuda bilgi bulunamadı (Bölüm 2.2); bu konulardaki sonuçlar eksik ya da yedek kurala dayalıdır.`);
  if (bulgular.length) { b.baslik('Öne çıkanlar', 3); bulgular.forEach(x => b.madde(x)); }

  /* 2. Kapsam ve veri */
  b.baslik('2. Kapsam, Veri Kaynakları ve Bulunamayan Bilgiler', 1, { yeniSayfa: true });
  b.baslik('2.1 Veri kaynakları', 2);
  b.madde(`Personel kartları: ${o.kaynak.kart_sayisi} kart${o.kaynak.son_aktarim ? ` (son İK aktarımı ${o.kaynak.son_aktarim})` : ''}. Ücret, ikramiye, yan haklar, giriş-çıkış ve doğum tarihi, aylık fazla mesai saati ve izin bakiyesi buradan alınmıştır. Dönemde çalışan ${kisiSayisi} kişi analize girmiştir.`);
  b.madde('Yasal parametreler: uygulamanın "Yasal parametreler" tablosu (asgari ücret, SGK oranları ve tavanı, teşvik, kıdem tavanı, fazla mesai çarpanı).');
  b.madde('Dönem bilgileri (çalışma düzeni, departman türü, ciro ve doğrudan giderler, genel giderler, kişi bazında puantaj ve ödemeler): analiz formu — Excel\'den aktarılan ya da soru-cevapla girilen yanıtlar.');
  if (o.kaynak.aktarimlar?.length) o.kaynak.aktarimlar.forEach(a => b.madde(`Excel aktarımı: "${a.dosya_adi}" (${tarihTR(a.tarih)}) — ${a.eslesen} kişi, sütunlar: ${a.alanlar.join(', ')}.`, 1));
  b.baslik('2.2 Bilgi bulunamayan konular', 2);
  if (S.eksikler.length) {
    b.paragraf('Aşağıdaki bilgiler formda girilmemiş ya da "bilinmiyor" olarak yanıtlanmıştır. Bu bilgiler tahminle doldurulmamıştır; hesapta uygulanan kural sağ sütundadır.');
    b.tablo({ basliklar: ['Konu', 'Hesapta uygulanan'], genislikler: [2, 4], hizalar: ['sol', 'sol'], satirlar: S.eksikler.map(e => [e.konu, `Bilgi bulunamadı — ${e.sonuc}`]) });
  } else b.paragraf('Analizde kullanılan bütün bilgiler girilmiştir.');

  /* 3. Yöntem */
  b.baslik('3. Yöntem ve Yasal Dayanak', 1, { yeniSayfa: true });
  b.madde('Personel maliyeti her çalışan için ay ay hesaplanır: brüt ücret + ikramiye + prim + fazla mesai + SGK işveren payı (5510 s.K.; teşvik indirimi düşülerek) + işsizlik sigortası işveren payı (4447 s.K. m.49) + yan haklar (yemek, yol, özel sağlık, BES, diğer, zimmetli varlık amortismanı) + dönemde biriken kıdem (1475 s.K. m.14) ve ihbar (4857 s.K. m.17) karşılığı + SGK primine tabi olmayan diğer ödemeler.');
  b.madde('Ödenen prim, aylık ortalaması ikramiyeye eklenerek SGK prime esas kazancına girer (alt ve üst sınır uygulanır). Fiili fazla mesai saati, saat ücreti (brüt ÷ aylık çalışma saati) × fazla mesai çarpanı ile ücretlendirilir (4857 s.K. m.41).');
  b.madde('Fiili çalışma saati = (iş günü − resmî tatil − dini bayram payı − kullanılan yıllık izin − rapor/mazeret/ücretsiz izin) × günlük çalışma süresi + fazla mesai saati. Günlük süre = haftalık çalışma süresi ÷ haftalık iş günü. Sabit tarihli resmî tatiller 2429 sayılı Kanun\'a göre otomatik sayılır (28 Ekim yarım gün); dini bayram günleri formda girilen toplamın kişinin iş gününe oranıyla düşülür.');
  b.madde('Genel giderler her kalem için seçilen ölçüye göre (kişi: çalışılan gün; saat: fiili çalışma saati; maliyet: personel maliyeti; departman: yalnız o departmanın çalışanları, saate göre) kişilere dağıtılır. Tam maliyet = personel maliyeti + genel gider payı.');
  b.madde('Destek birimlerinin tam maliyeti kâr merkezlerine seçilen ölçüyle, kâr merkezi içinde de kişilere fiili çalışma saatine göre dağıtılır (destek payı).');
  b.madde('Brüt kâr = departman cirosu − doğrudan giderler (satılan mal ve hizmet maliyeti; personel ve genel giderler hariç). Kişinin geliri, kişisel cirosu girilmişse odur; girilmemişse departman cirosunun kişisel cirolardan kalan kısmı fiili çalışma saatine göre dağıtılır. Kişinin brüt kâr payı = departman brüt kârı × kişinin geliri ÷ departman cirosu. Net katkı = brüt kâr payı − tam maliyet − destek payı.');
  b.madde('Gelir vergisi ve damga vergisi çalışanın brütünden kesildiği için işveren maliyetine eklenmez. Tutarlar Türk lirası, nominal ve iskontosuzdur.');
  const A = S.ayar;
  b.tablo({
    baslikYazi: 'Tablo 2 — Çalışma düzeni ve varsayımlar', basliklar: ['Kalem', 'Değer'], genislikler: [3, 2], hizalar: ['sol', 'sag'],
    satirlar: [
      ['Haftalık çalışma süresi', yok(A.haftalik_saat) ? BB : `${say1(A.haftalik_saat)} saat`],
      ['Haftalık iş günü', yok(A.haftalik_is_gunu) ? BB : `${A.haftalik_is_gunu} gün`],
      ['Günlük çalışma süresi', yok(A.gunluk_saat) ? BB : `${F2.format(A.gunluk_saat)} saat`],
      ['Dönemdeki iş günü', yok(A.donem_is_gunu) ? BB : `${say(A.donem_is_gunu)} gün`],
      ['Sabit tarihli resmî tatil (iş gününe denk gelen)', yok(A.donem_resmi_tatil) ? BB : `${say1(A.donem_resmi_tatil)} gün`],
      ['Dini bayram tatili (iş gününe denk gelen)', yok(A.dini_bayram_gun) ? BB : `${say1(A.dini_bayram_gun)} gün`],
      ...(S.donem.bitis.slice(0, 4) > S.donem.baslangic.slice(0, 4) ? [
        ['Yeni yıl ücret artışı', yok(A.ucret_artis_yuzde) ? BB : `%${say1(A.ucret_artis_yuzde)}`],
        ['Yasal tavan artışı tahmini', yok(A.tavan_artis_yuzde) ? BB : `%${say1(A.tavan_artis_yuzde)}`]] : []),
      ['Destek maliyeti dağıtım ölçüsü', A.destek_dagitim ? S.tanimlar.DESTEK_DAGITIM[A.destek_dagitim] : (destek.length && kar.length ? BB : 'uygulanmadı')],
    ],
  });

  /* 4. Personel giderleri */
  b.baslik('4. Personel Giderleri', 1, { yeniSayfa: true });
  const B = T.bilesen;
  const bil = [
    ['Brüt ücret', B.ucret], ['İkramiye', B.ikramiye], ['Prim', B.prim], ['Fazla mesai', B.fazla_mesai],
    ['SGK ve işsizlik sigortası işveren payı', B.sgk], ['Yan haklar ve zimmetli varlık amortismanı', B.yan_hak],
    ['Kıdem ve ihbar karşılığı (dönemde biriken)', B.karsilik], ['SGK dışı diğer ödemeler', B.sgk_disi],
  ];
  b.paragraf(`Personel maliyetinin ${oran(B.ucret + B.ikramiye + B.prim, T.personel_maliyeti)} kadarı ücret, ikramiye ve primden, ${oran(B.sgk, T.personel_maliyeti)} kadarı SGK ve işsizlik sigortası işveren payından, ${oran(B.yan_hak, T.personel_maliyeti)} kadarı yan haklardan oluşur. Fazla mesainin payı ${oran(B.fazla_mesai, T.personel_maliyeti)}, dönemde biriken kıdem ve ihbar karşılığının payı ${oran(B.karsilik, T.personel_maliyeti)} düzeyindedir. İşverenin bir çalışana ödediği her 1 TL brüt ücret + ikramiye + prim için toplam maliyeti ${F2.format(T.personel_maliyeti / Math.max(1, B.ucret + B.ikramiye + B.prim))} TL'dir.`);
  b.tablo({
    baslikYazi: 'Tablo 3 — Personel maliyetinin bileşenleri', basliklar: ['Bileşen', 'Tutar (TL)', 'Pay'], genislikler: [4, 2, 1], hizalar: ['sol', 'sag', 'sag'],
    satirlar: [...bil.map(([a, v]) => [a, tl(v), oran(v, T.personel_maliyeti)]), ['Toplam personel maliyeti', tl(T.personel_maliyeti), '%100,0']], toplamSatiri: true,
  });
  b.tablo({
    baslikYazi: 'Tablo 4 — Departman bazında personel maliyeti (TL)',
    basliklar: ['Departman', 'Kişi', 'Ücret + ikramiye + prim', 'Fazla mesai', 'SGK + işsizlik', 'Yan haklar', 'Kıdem + ihbar', 'Diğer', 'Personel maliyeti', 'Kişi başı'],
    genislikler: [3, 0.8, 1.8, 1.4, 1.6, 1.5, 1.5, 1.2, 1.9, 1.6],
    satirlar: [
      ...S.departmanlar.map(d => [d.ad, d.kisi, tl0(d.bilesen.ucret + d.bilesen.ikramiye + d.bilesen.prim), tl0(d.bilesen.fazla_mesai), tl0(d.bilesen.sgk), tl0(d.bilesen.yan_hak), tl0(d.bilesen.karsilik), tl0(d.bilesen.sgk_disi), tl0(d.personel_maliyeti), tl0(d.personel_maliyeti / Math.max(1, d.kisi))]),
      ['TOPLAM', kisiSayisi, tl0(B.ucret + B.ikramiye + B.prim), tl0(B.fazla_mesai), tl0(B.sgk), tl0(B.yan_hak), tl0(B.karsilik), tl0(B.sgk_disi), tl0(T.personel_maliyeti), tl0(T.personel_maliyeti / Math.max(1, kisiSayisi))],
    ], toplamSatiri: true,
  });

  /* 5. Saat ve izin */
  b.baslik('5. Çalışma Saatleri, İzinler ve Fazla Mesai', 1, { yeniSayfa: true });
  const izinTahmini = S.kisiler.filter(k => k.izin_tahmini).length;
  const p5 = [];
  if (saatVar) p5.push(`${kisiSayisi} çalışanın dönemdeki standart çalışma süresi ${say(T.standart_saat)} saattir. Resmî tatil, yıllık izin ve rapor düşülüp fazla mesai eklendiğinde fiili çalışma ${say(T.fiili_saat)} saat (kişi başı ortalama ${say(T.fiili_saat / Math.max(1, kisiSayisi))} saat) olur.`);
  else p5.push('Haftalık çalışma süresi ve iş günü için bilgi bulunamadığından standart ve fiili çalışma saati hesaplanamamıştır.');
  p5.push(`Dönemde ${say(T.fm_saat)} saat fazla mesai yapılmış ve karşılığında ${TL(B.fazla_mesai)} ödenmiştir.`);
  p5.push(izinTahmini === S.kisiler.length
    ? `Kullanılan yıllık izin için bilgi bulunamadı; tabloda ${say(T.izin_gun)} gün, yıllık izin hakkının çalışılan süreye oranlanmasıyla bulunan tahmindir.`
    : `Kullanılan yıllık izin toplamı ${say(T.izin_gun)} gündür${izinTahmini ? ` (${izinTahmini} kişide bilgi bulunamadı; bu kişilerde izin hakkı oranlanarak tahmin edildi)` : ''}.`);
  p5.push(yok(T.rapor_gun) || T.rapor_gun === 0 ? 'Rapor, mazeret ve ücretsiz izin günleri için ' + (S.eksikler.some(e => e.konu.startsWith('Rapor')) ? 'bilgi bulunamadı.' : 'girilen toplam 0 gündür.') : `Rapor, mazeret ve ücretsiz izin toplamı ${say1(T.rapor_gun)} gündür.`);
  p5.push(`Personel kartlarına göre kullanılmamış izin bakiyesi toplam ${say(T.izin_bakiyesi_gun)} gündür.`);
  b.paragraf(p5.join(' '));
  {
    const kol = [
      ['Departman', 3, d => d.ad, 'TOPLAM'], ['Kişi', 0.8, d => d.kisi, kisiSayisi],
      ...(saatVar ? [['Standart saat', 1.4, d => sayH(d.standart_saat), sayH(T.standart_saat)], ['Fiili saat', 1.4, d => sayH(d.fiili_saat), sayH(T.fiili_saat)]] : []),
      ['Fazla mesai (saat)', 1.3, d => sayH(d.fm_saat), sayH(T.fm_saat)], ['Kişi başı FM (saat)', 1.2, d => sayH(d.fm_saat / Math.max(1, d.kisi)), sayH(T.fm_saat / Math.max(1, kisiSayisi))],
      ['Yıllık izin (gün)', 1.2, d => say1(d.izin_gun), say1(T.izin_gun)], ['Rapor vb. (gün)', 1.2, d => say1(d.rapor_gun), say1(T.rapor_gun)],
      ['İzin bakiyesi (gün)', 1.2, d => say(d.izin_bakiyesi_gun), say(T.izin_bakiyesi_gun)],
      ...(saatVar ? [['Saatlik tam maliyet (TL)', 1.5, d => (d.fiili_saat ? tl(d.tam_maliyet / d.fiili_saat) : '—'), tl(T.tam_maliyet / T.fiili_saat)]] : []),
    ];
    b.tablo({
      baslikYazi: 'Tablo 5 — Departman bazında çalışma saati ve izin',
      basliklar: kol.map(k => k[0]), genislikler: kol.map(k => k[1]),
      satirlar: [...S.departmanlar.map(d => kol.map(k => k[2](d))), kol.map(k => k[3])], toplamSatiri: true,
      dipnot: `${saatVar ? '' : 'Standart saat, fiili saat ve saatlik maliyet: bilgi bulunamadı (haftalık çalışma süresi / iş günü girilmedi). '}Yıllık izin sütunu, bilgisi girilmeyen kişilerde izin hakkının çalışılan süreye oranlanmasıyla bulunan tahmindir (Bölüm 2.2). Rapor sütunu bilgisi girilmeyen kişilerde 0 alınmıştır.`,
    });
  }
  if (fmAsan.length) {
    b.tablo({
      sol: 3, baslikYazi: 'Tablo 6 — Fazla mesaisi yıllık 270 saat sınırını aşan hızda olan çalışanlar (4857 s.K. m.41)',
      basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Dönem FM (saat)', 'Yıllık hız (saat)'], genislikler: [1.2, 2.5, 2.5, 1.3, 1.3],
      satirlar: fmAsan.sort((x, y) => y.fm_saat / y.ay - x.fm_saat / x.ay).map(k => [k.sicil_no || '—', k.ad_soyad, k.departman, say1(k.fm_saat), say(k.fm_saat * 12 / k.ay)]),
    });
  }

  /* 6. Genel giderler */
  b.baslik('6. Genel Giderler ve Dağıtımı', 1, { yeniSayfa: true });
  if (!Array.isArray(S.giderler)) {
    b.paragraf('Dönemin genel giderleri için bilgi bulunamadı. Bu nedenle kişi ve departman bazında genel gider payı hesaplanmamış, tam maliyet personel maliyetine eşit alınmıştır. Genel giderler girildiğinde rapor yeniden üretilmelidir.');
  } else if (!S.giderler.length) {
    b.paragraf('Formda dönem için genel gider olmadığı yanıtı verilmiştir.');
  } else {
    b.paragraf(`Dönem için ${S.giderler.length} kalem, toplam ${TL(T.genel_gider)} genel gider girilmiştir. Bunun ${TL(T.genel_gider_dagitilan)} kadarı personele dağıtılmıştır.`);
    b.tablo({
      baslikYazi: 'Tablo 7 — Genel gider kalemleri', basliklar: ['Kalem', 'Tutar (TL)', 'Dağıtım ölçüsü'], genislikler: [3, 1.5, 3], hizalar: ['sol', 'sag', 'sol'],
      satirlar: [...S.giderler.map(x => [x.ad, tl(x.tutar), `${S.tanimlar.DAGITIM[x.dagitim]}${x.departman ? `: ${x.departman}` : ''}${x.dagitildi ? '' : ' — dağıtılamadı'}`]), ['Toplam', tl(T.genel_gider), '']], toplamSatiri: true,
    });
    b.tablo({
      baslikYazi: 'Tablo 8 — Departmanlara düşen genel gider', basliklar: ['Departman', 'Personel maliyeti', 'Genel gider payı', 'Tam maliyet', 'Genel gider / personel'],
      genislikler: [3, 1.8, 1.8, 1.8, 1.4],
      satirlar: [...S.departmanlar.map(d => [d.ad, tl0(d.personel_maliyeti), tl0(d.genel_gider_payi), tl0(d.tam_maliyet), oran(d.genel_gider_payi, d.personel_maliyeti)]),
        ['TOPLAM', tl0(T.personel_maliyeti), tl0(T.genel_gider_dagitilan), tl0(T.tam_maliyet), oran(T.genel_gider_dagitilan, T.personel_maliyeti)]], toplamSatiri: true,
    });
  }

  /* 7. Departman katkısı */
  b.baslik('7. Departman Bazında Gelir ve Katkı', 1, { yeniSayfa: true });
  if (!kar.length) {
    b.paragraf('Hiçbir departman kâr merkezi olarak işaretlenmediği için departman ve kişi bazında gelir ile katkı hesaplanamamıştır (bilgi bulunamadı).');
  } else {
    b.paragraf(`${kar.length} departman kâr merkezi, ${destek.length} departman destek birimi olarak sınıflandırılmıştır${belirsiz.length ? `; ${belirsiz.length} departmanın türü için bilgi bulunamadı (${belirsiz.map(d => d.ad).join(', ')})` : ''}. Kâr merkezlerinin net katkısı, kendi brüt kârından kendi tam maliyeti ve üstlendiği destek payı düşülerek bulunur.`);
    b.tablo({
      baslikYazi: 'Tablo 9 — Kâr merkezlerinin gelir ve katkısı (TL)',
      basliklar: ['Departman', 'Ciro', 'Doğrudan gider', 'Brüt kâr', 'Tam maliyet', 'Destek payı', 'Net katkı', 'Maliyet / brüt kâr', 'Ciro / tam maliyet'],
      genislikler: [2.6, 1.7, 1.6, 1.6, 1.6, 1.4, 1.6, 1.2, 1.2],
      satirlar: [...kar.map(d => [d.ad, tlH(d.ciro), tlH(d.dogrudan_gider), tlH(d.brut_kar), tlH(d.tam_maliyet), tlH(d.destek_payi), tlH(d.net_katki), oran(d.tam_maliyet + d.destek_payi, d.brut_kar), kat(d.ciro, d.tam_maliyet)]),
        ['TOPLAM', tlH(kar.every(d => !yok(d.ciro)) ? kar.reduce((x, d) => x + d.ciro, 0) : null), tlH(kar.every(d => !yok(d.dogrudan_gider)) ? kar.reduce((x, d) => x + d.dogrudan_gider, 0) : null),
          tlH(T.brut_kar), tlH(kar.reduce((x, d) => x + d.tam_maliyet, 0)), tlH(kar.reduce((x, d) => x + d.destek_payi, 0)),
          tlH(kar.every(d => !yok(d.net_katki)) ? kar.reduce((x, d) => x + d.net_katki, 0) : null), '', '']],
      toplamSatiri: true,
      dipnot: `${DIP_BB} İlgili ciro ya da doğrudan gider girilmemiştir.`,
    });
    if (destek.length) {
      b.tablo({
        baslikYazi: 'Tablo 10 — Destek birimleri', basliklar: ['Departman', 'Kişi', 'Tam maliyet (TL)', 'Destek maliyetindeki pay'], genislikler: [3, 1, 2, 1.5],
        satirlar: [...destek.map(d => [d.ad, d.kisi, tl(d.tam_maliyet), oran(d.tam_maliyet, T.destek_maliyeti)]), ['TOPLAM', destek.reduce((x, d) => x + d.kisi, 0), tl(T.destek_maliyeti), '%100,0']], toplamSatiri: true,
      });
    }
    if (belirsiz.length) b.not(`Türü için bilgi bulunamayan departmanlar (${belirsiz.map(d => d.ad).join(', ')}) ne kâr merkezlerine dağıtılmış ne de katkı hesabına alınmıştır; tam maliyetleri (${TL(belirsiz.reduce((x, d) => x + d.tam_maliyet, 0))}) şirket geneli net katkıdan düşülmüştür.`);
  }

  /* 8. Kişi bazında */
  b.baslik('8. Kişi Bazında Sonuçlar', 1, { yeniSayfa: true });
  b.paragraf('Tablo 11 her çalışanın dönem maliyetini ve çalışma saatini, Tablo 12 kâr merkezi çalışanlarının gelir ve katkısını gösterir. Gelir sütununda "dağıtım" ibaresi, kişisel ciro girilmediği için departman cirosunun fiili saate göre payını belirtir.');
  {
    const kol = [
      ['Sicil', 1.3, k => k.sicil_no || '—', 'TOPLAM'], ['Ad soyad', 2.2, k => k.ad_soyad, ''], ['Departman', 2, k => k.departman, ''], ['Gün', 0.7, k => k.calisilan_gun, ''],
      ...(saatVar ? [['Fiili saat', 1, k => sayH(k.fiili_saat), sayH(T.fiili_saat)]] : []),
      ['FM saat', 0.8, k => sayH(k.fm_saat), sayH(T.fm_saat)], ['İzin gün', 0.9, k => `${say1(k.izin_gun)}${k.izin_tahmini ? '*' : ''}`, say1(T.izin_gun)],
      ['Personel maliyeti', 1.5, k => tlH(k.personel_maliyeti), tlH(T.personel_maliyeti)],
      ...(Array.isArray(S.giderler) ? [['Genel gider payı', 1.2, k => tlH(k.genel_gider_payi), tlH(T.genel_gider_dagitilan)], ['Tam maliyet', 1.5, k => tlH(k.tam_maliyet), tlH(T.tam_maliyet)]] : []),
      ...(saatVar ? [['Saatlik', 1, k => (k.fiili_saat ? tlH(k.tam_maliyet / k.fiili_saat) : '—'), tlH(T.tam_maliyet / T.fiili_saat)]] : []),
    ];
    const bulunamayan = [...(saatVar ? [] : ['fiili saat', 'saatlik maliyet']), ...(Array.isArray(S.giderler) ? [] : ['genel gider payı'])];
    b.tablo({
      sol: 3, baslikYazi: 'Tablo 11 — Kişi bazında maliyet ve çalışma saati (TL)',
      basliklar: kol.map(k => k[0]), genislikler: kol.map(k => k[1]),
      satirlar: [...S.kisiler.map(k => kol.map(c => c[2](k))), kol.map(c => c[3])], toplamSatiri: true,
      dipnot: `* Kullanılan izin bilgisi bulunamadı; izin hakkının çalışılan süreye oranlanmasıyla tahmin edildi.${bulunamayan.length ? ` Tabloda yer almayan sütunlar (${bulunamayan.join(', ')}): bilgi bulunamadı.` : ''} ${DIP_BB}`,
    });
  }
  const karKisi = S.kisiler.filter(k => k.departman_turu === 'kar');
  if (karKisi.length) {
    b.tablo({
      sol: 3, baslikYazi: 'Tablo 12 — Kâr merkezi çalışanlarının gelir ve katkısı (TL)',
      basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Gelir', 'Kaynak', 'Brüt kâr payı', 'Tam maliyet', 'Destek payı', 'Net katkı', 'Gelir / maliyet'],
      genislikler: [1.3, 2.2, 2, 1.5, 0.9, 1.5, 1.5, 1.2, 1.5, 1],
      dipnot: DIP_BB,
      satirlar: karKisi.map(k => [k.sicil_no || '—', k.ad_soyad, k.departman, tlH(k.gelir), k.gelir_kaynagi === 'kisisel' ? 'kişisel' : k.gelir_kaynagi === 'dagitim' ? 'dağıtım' : '—', tlH(k.brut_kar_payi), tlH(k.tam_maliyet), tlH(k.destek_payi), tlH(k.net_katki), kat(k.gelir, k.tam_maliyet + k.destek_payi)]),
    });
  }

  /* 9. Uyarılar */
  b.baslik('9. Uyarılar', 1, { yeniSayfa: true });
  const kisiUyari = S.kisiler.flatMap(k => (k.uyarilar || []).map(u => `${k.ad_soyad}${k.sicil_no ? ` (${k.sicil_no})` : ''}: ${u}`));
  if (!S.uyarilar.length && !kisiUyari.length) b.paragraf('Hesapta uyarı oluşmamıştır.');
  S.uyarilar.forEach(u => b.madde(u));
  kisiUyari.slice(0, 60).forEach(u => b.madde(u));
  if (kisiUyari.length > 60) b.not(`(+${kisiUyari.length - 60} kişi uyarısı daha)`);

  /* 10. Sınırlamalar */
  b.baslik('10. Sınırlamalar', 1);
  [
    'Rapor, uygulamadaki personel kartları ile analiz formunda girilen bilgilere dayanır; kaynak belgeler (bordro, puantaj, muhasebe kayıtları) bu raporun hazırlanmasında ayrıca denetlenmemiştir.',
    'Bilgi bulunamayan konularda tahmin üretilmemiş, Bölüm 2.2\'de belirtilen yedek kural uygulanmıştır; bu konulardaki sonuçlar bilgi girildiğinde değişir.',
    'Kişi bazında gelir ve katkı, kişisel ciro girilmeyen çalışanlarda departman sonucunun fiili çalışma saatine göre dağıtımıdır; kişinin bireysel performansını tek başına göstermez.',
    'Genel gider ve destek maliyeti dağıtımı seçilen ölçüye bağlıdır; farklı bir ölçü departman ve kişi katkısını değiştirebilir.',
    'Kıdem ve ihbar karşılıkları dönemde biriken yükümlülük artışıdır; nakit çıkışı yalnız iş sözleşmesi sona erdiğinde doğar.',
  ].forEach(x => b.madde(x));

  return b.buffer();
}

module.exports = { katkiBelgesi };
