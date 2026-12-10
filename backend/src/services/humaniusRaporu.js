/**
 * Humanius verisiyle personel maliyeti raporu (Word .docx) — kısa ve ayrıntılı sürüm
 * Her rakam katkiHesapla() sonucundan gelir; metin kurala dayalıdır, yapay zekâ kullanılmaz.
 * Bilinmeyen bilgi tahminle doldurulmaz: "bilgi bulunamadı" yazılır ve hesapta uygulanan yedek kural belirtilir.
 *
 * o = { tur: 'kisa'|'ayrintili', sonuc, analiz: { ad, sirket, girdiler }, gunluk: pm_aktarim_gunlugu satırları,
 *       kart_sayisi, hazirlayan? }
 */
const { WordBelgesi } = require('./wordBelgesi');

const F2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const F0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const BB = 'bilgi bulunamadı';
const yok = (v) => v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v));
const TL = (v) => (yok(v) ? BB : `${F2.format(v)} TL`);
const tl0 = (v) => (yok(v) ? '—' : F0.format(v));
const say = (v) => (yok(v) ? BB : F0.format(v));
const yuzde = (a, b) => (yok(a) || yok(b) || !b ? '—' : `%${F1.format(a / b * 100)}`);
const tarihTR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');
const DIP = '— : bilgi bulunamadı (tahminle doldurulmadı). Tutarlar TL, kuruşsuz.';
const TURLER = { personel: 'Personel listesi', bordro: 'Bordro / ücret dökümü', izin: 'İzin raporu', puantaj: 'Puantaj / PDKS', masraf: 'Masraf ve avans', zimmet: 'Zimmet listesi' };

/** Kişi listesinde bir bilginin kaç kişide bilindiği */
function bilinen(kisiler, f) {
  const v = kisiler.filter(k => !yok(f(k)));
  return { n: v.length, toplam: v.reduce((a, k) => a + f(k), 0), eksik: kisiler.length - v.length };
}
const bilinenMetni = (b, birim) => (b.n === 0 ? BB : `${F0.format(b.toplam)} ${birim}${b.eksik ? ` (${b.eksik} kişide ${BB})` : ''}`);

function kaynakMetni(x) {
  if (!x) return '—';
  const p = [];
  if (x.bordro) p.push(`${x.bordro} kişi bordrodan`);
  if (x.kart) p.push(`${x.kart} kişi kart bilgisiyle`);
  if (x.veri) p.push(`${x.veri} kişi dökümden / elle`);
  if (x.puantaj) p.push(`${x.puantaj} kişi puantajdan`);
  if (x.takvim) p.push(`${x.takvim} kişi iş takviminden`);
  if (x.yok) p.push(`${x.yok} kişide ${BB}`);
  return p.join(', ') || '—';
}

function humaniusBelgesi(o) {
  const ayrintili = o.tur === 'ayrintili';
  const S = o.sonuc, T = S.toplam, B = T.bilesen, K = T.kaynak || {};
  const kisiler = S.kisiler.filter(k => k.calisilan_gun > 0);
  const sirket = o.analiz.sirket || '(şirket adı girilmemiş)';
  const donem = `${tarihTR(S.donem.baslangic)}–${tarihTR(S.donem.bitis)}`;
  const ay = ((Date.parse(S.donem.bitis) - Date.parse(S.donem.baslangic)) / 86400000 + 1) / (365.25 / 12);
  const bugun = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
  const H = o.analiz.girdiler?._humanius || {};
  const sonAktarim = (tur) => (o.gunluk || []).find(g => g.tur === tur);
  const PM = T.personel_maliyeti;
  const nakit = B.ucret + B.ikramiye + B.prim + B.fazla_mesai;

  const baslik = ayrintili ? 'Personel Maliyeti Raporu — Ayrıntılı' : 'Personel Maliyeti Raporu — Özet';
  const b = new WordBelgesi({ baslik: `${sirket} — ${baslik}`, ustBilgi: `${sirket} · Personel maliyeti · ${donem}`, altBilgi: 'Gizli — kişisel veri içerir' });
  const tabloAsil = b.tablo.bind(b);
  b.tablo = (t) => tabloAsil(t.hizalar ? t : { ...t, hizalar: t.basliklar.map((_, i) => (i < (t.sol ?? 1) ? 'sol' : 'sag')) });
  let no = 0;
  const bolum = (ad, yeniSayfa = false) => b.baslik(`${++no}. ${ad}`, 1, { yeniSayfa });

  /* Kapak bilgisi (kısa raporda kapak sayfası yok) */
  b.paragraf([{ metin: baslik, boyut: 20, kalin: true, renk: '1F3864' }], { hizala: 'sol' });
  b.paragraf([{ metin: sirket, boyut: 13, renk: '595959' }], { hizala: 'sol' });
  b.tablo({
    basliklar: ['Rapor bilgisi', ''], genislikler: [1, 2.6], hizalar: ['sol', 'sol'],
    satirlar: [
      ['Dönem', `${donem} (${F1.format(ay)} ay)`],
      ['Rapor tarihi', bugun],
      ...(o.hazirlayan ? [['Hazırlayan', o.hazirlayan]] : []),
      ['Kapsam', `${T.kisi} çalışan, ${S.departmanlar.length} departman${T.ucretsiz ? `; ücreti bilinmeyen ${T.ucretsiz} kişi hesaba katılmadı` : ''}`],
      ['Veri', `Humanius dökümleri (${Object.keys(TURLER).filter(t => H[t] || sonAktarim(t)).map(t => TURLER[t]).join(', ') || 'aktarım yok'}), personel kartları (${o.kart_sayisi}) ve elle girilen dönem bilgileri`],
    ],
  });
  b.vurgu([[{ metin: 'Bu rapor ücret bilgisi içerir; 6698 sayılı KVKK kapsamında gizli tutulmalıdır. ', kalin: true },
    'Raporda örnek ya da tahmini veri kullanılmamıştır. Bulunamayan bilgiler "bilgi bulunamadı" olarak yazılmış, hesapta uygulanan kural ilgili yerde belirtilmiştir.']]);

  /* 1. Sonuç */
  bolum('Sonuç');
  const cumle = [`${donem} döneminde ${T.kisi} kişilik kadronun işverene toplam maliyeti ${TL(PM)}'dir; bu, kişi başına aylık ortalama ${TL(T.kisi ? PM / T.kisi / ay : null)} demektir.`];
  cumle.push(`Maliyetin ${yuzde(nakit, PM)} kadarı çalışana ödenen brüt ücret, fazla mesai, prim ve ikramiyeden; ${yuzde(B.sgk, PM)} kadarı SGK ve işsizlik sigortası işveren payından; ${yuzde(B.yan_hak, PM)} kadarı yan haklardan; ${yuzde(B.karsilik, PM)} kadarı dönemde biriken kıdem ve ihbar yükünden oluşur.`);
  if (nakit > 0) cumle.push(`Çalışana ödenen her 1 TL brüt kazanç işverene ${F2.format(PM / nakit)} TL'ye mal olmaktadır.`);
  if (B.fazla_mesai > 0) cumle.push(`Fazla mesai dönemde ${TL(B.fazla_mesai)} ek maliyet yaratmıştır (${yuzde(B.fazla_mesai, PM)}).`);
  b.paragraf(cumle.join(' '));
  const fmB = bilinen(kisiler, k => (k.fm_fiili ? k.fm_saat : null));
  const izinB = bilinen(kisiler, k => (k.izin_tahmini ? null : k.izin_gun));
  const raporB = bilinen(kisiler, k => k.rapor_gun);
  b.tablo({
    basliklar: ['Gösterge', 'Değer'], genislikler: [1.6, 1.4],
    satirlar: [
      ['Personel maliyeti', TL(PM)],
      ['Kişi başı aylık maliyet', TL(T.kisi ? PM / T.kisi / ay : null)],
      ['Fiili çalışma saati', yok(T.fiili_saat) ? BB : `${F0.format(T.fiili_saat)} saat`],
      ['Saatlik maliyet', yok(T.fiili_saat) || !T.fiili_saat ? BB : TL(PM / T.fiili_saat)],
      ['Fazla mesai (puantajdan)', bilinenMetni(fmB, 'saat')],
      ['Kullanılan yıllık izin', bilinenMetni(izinB, 'gün')],
      ['Rapor / mazeret / ücretsiz izin', bilinenMetni(raporB, 'gün')],
      ['Kullanılmamış izin yükümlülüğü (dönem sonu)', TL(T.izin_yukumlulugu)],
    ],
  });

  /* 2. Maliyet kalemleri */
  bolum('Maliyet Kalemleri ve Kaynakları');
  // Kalemin hiçbir kişide bilgisi yoksa tutar 0 değil "—" (bilgi bulunamadı) yazılır
  const hepsiYok = (x) => !!x && Object.keys(x).length === 1 && x.yok > 0;
  const satir = (ad, v, kaynak, x) => (hepsiYok(x) ? [ad, '—', '—', kaynak] : [ad, tl0(v), yuzde(v, PM), kaynak]);
  b.tablo({
    basliklar: ['Kalem', 'Tutar', 'Pay', 'Kaynak'], genislikler: [2.2, 1.1, 0.6, 2.4], hizalar: ['sol', 'sag', 'sag', 'sol'],
    satirlar: [
      satir('Brüt ücret', B.ucret, kaynakMetni(K.ucret)),
      satir('Fazla mesai ücreti', B.fazla_mesai, kaynakMetni(K.fazla_mesai)),
      satir('Prim', B.prim, kaynakMetni(K.prim), K.prim),
      satir('İkramiye', B.ikramiye, kaynakMetni(K.ikramiye)),
      satir('SGK ve işsizlik sigortası işveren payı', B.sgk, kaynakMetni(K.sgk)),
      satir('Yan haklar ve zimmet amortismanı', B.yan_hak, kaynakMetni(K.yan_hak)),
      satir('Kıdem ve ihbar karşılığı (dönemde biriken)', B.karsilik, 'yasal hesap (1475 m.14, 4857 m.17)'),
      satir('Masraf ve diğer SGK dışı ödemeler', B.sgk_disi, kaynakMetni(K.sgk_disi), K.sgk_disi),
      ['TOPLAM', tl0(PM), '%100,0', ''],
    ],
    toplamSatiri: true, dipnot: `"Kart bilgisiyle": bordro dökümü yoksa personel kartındaki aylık ücret ve yasal oranlarla hesaplanan tutar. ${DIP}`,
  });

  /* 3. Departmanlar */
  bolum('Departmanlara Göre Maliyet');
  const deps = [...S.departmanlar].sort((x, y) => y.personel_maliyeti - x.personel_maliyeti);
  b.tablo({
    basliklar: ['Departman', 'Kişi', 'Maliyet', 'Pay', 'Kişi başı aylık', 'Fazla mesai saati', 'İzin günü'],
    genislikler: [2.2, 0.6, 1.3, 0.7, 1.2, 1, 0.9],
    satirlar: [
      ...deps.map(d => {
        const dk = kisiler.filter(k => k.departman === d.ad);
        const fm = bilinen(dk, k => (k.fm_fiili ? k.fm_saat : null));
        const iz = bilinen(dk, k => (k.izin_tahmini ? null : k.izin_gun));
        return [d.ad, d.kisi, tl0(d.personel_maliyeti), yuzde(d.personel_maliyeti, PM), tl0(d.kisi ? d.personel_maliyeti / d.kisi / ay : null),
          fm.n ? tl0(fm.toplam) : '—', iz.n ? tl0(iz.toplam) : '—'];
      }),
      ['TOPLAM', T.kisi, tl0(PM), '%100,0', tl0(T.kisi ? PM / T.kisi / ay : null), fmB.n ? tl0(fmB.toplam) : '—', izinB.n ? tl0(izinB.toplam) : '—'],
    ],
    toplamSatiri: true, dipnot: DIP,
  });

  /* 4. Bulunamayan bilgiler */
  bolum('Bulunamayan Bilgiler');
  const eksik = [];
  if (!H.bordro) eksik.push(['Bordro dökümü', `aktarılmadı; ücret, fazla mesai, ikramiye, yan hak ve SGK tutarları ${K.ucret?.bordro ? 'bir kısım kişide ' : ''}personel kartındaki bilgilerle hesaplandı`]);
  if (!H.izin && izinB.n === 0) eksik.push(['Kullanılan yıllık izin', `${BB}; hesapta kişinin yıllık izin hakkı, çalıştığı gün oranında kullanılmış sayıldı (4857 m.53)`]);
  else if (izinB.eksik) eksik.push(['Kullanılan yıllık izin', `${izinB.eksik} kişide ${BB}; bu kişilerde izin hakkı çalışılan gün oranında sayıldı`]);
  if (raporB.n === 0) eksik.push(['Rapor, mazeret ve ücretsiz izin', `${BB}; çalışma saatinden düşülmedi`]);
  if (!H.puantaj) eksik.push(['Puantaj / PDKS', yok(T.fiili_saat) ? `${BB}; fiili çalışma saati ve saatlik maliyet verilemedi` : 'aktarılmadı; çalışma saati iş takviminden (haftalık çalışma süresi, resmî tatiller, izin ve rapor günleri) hesaplandı']);
  if (fmB.n === 0) eksik.push(['Fiili fazla mesai saati', `${BB}; kartlardaki aylık fazla mesai saatiyle hesaplandı`]);
  if (!H.masraf && !(K.sgk_disi?.veri)) eksik.push(['Masraf / harcırah', `${BB}; maliyete masraf eklenmedi`]);
  if (!sonAktarim('zimmet') && !(T.amortisman > 0)) eksik.push(['Zimmet', `${BB}; zimmetli demirbaş amortismanı eklenmedi`]);
  for (const e of S.eksikler || []) if (!eksik.some(x => x[0] === e.konu)) eksik.push([e.konu, e.sonuc]);
  if (eksik.length) b.tablo({ basliklar: ['Bilgi', 'Durum ve hesapta uygulanan kural'], genislikler: [1, 3], hizalar: ['sol', 'sol'], satirlar: eksik });
  else b.paragraf('Hesap için gereken bütün bilgiler aktarılmış ya da girilmiştir.');

  if (!ayrintili) {
    if (S.uyarilar?.length) { bolum('Uyarılar'); S.uyarilar.slice(0, 12).forEach(u => b.madde(u)); }
    return b.buffer();
  }

  /* 5. Maliyet artıran unsurlar */
  bolum('Maliyet Artıran Unsurlar', true);
  b.paragraf('Aşağıdaki kalemler çıplak brüt ücretin üzerine eklenen ya da çalışılmayan süre için ödenen maliyetlerdir.');
  const ucretliIzin = kisiler.reduce((a, k) => a + (k.izin_tahmini ? 0 : (k.izin_gun || 0) * (k.aylik_brut || 0) / 30), 0);
  const artan = [
    ['SGK ve işsizlik sigortası işveren payı', B.sgk, '5510 s.K. m.81 ve 4447 s.K. m.49 oranları; teşvik indirimi bordrodan gelmişse düşülmüş haliyle'],
    ['Fazla mesai', B.fazla_mesai, '4857 s.K. m.41: her saat %50 zamlı ödenir; yıllık 270 saati aşamaz'],
    ['Prim ve ikramiye', B.prim + B.ikramiye, 'performans primi ve sözleşmeden doğan ikramiyeler'],
    ['Yan haklar', B.yan_hak - (T.amortisman || 0), 'yemek, yol, özel sağlık sigortası, BES işveren katkısı ve diğer sosyal yardımlar'],
    ['Zimmetli demirbaş amortismanı', T.amortisman || 0, 'VUK m.315 doğrusal amortisman, dönem payı'],
    ['Kıdem tazminatı karşılığı', T.kidem_karsiligi, '1475 s.K. m.14: hizmet yılı başına 30 günlük giydirilmiş ücret, tavanla sınırlı'],
    ['İhbar tazminatı karşılığı', T.ihbar_karsiligi, '4857 s.K. m.17: hizmet süresine göre 2–8 hafta'],
    ['Masraf ve SGK dışı ödemeler', hepsiYok(K.sgk_disi) ? null : B.sgk_disi, 'onaylı masraf, harcırah ve benzeri ödemeler; avans maliyet sayılmaz'],
    ['Kullanılan yıllık iznin ücreti', izinB.n ? ucretliIzin : null, '4857 s.K. m.53–57: izinde geçen günler ücretlidir (maliyetin içinde, ayrıca eklenmez)'],
  ];
  b.tablo({
    basliklar: ['Unsur', 'Tutar', 'Pay', 'Açıklama ve dayanak'], genislikler: [1.8, 1, 0.6, 2.8], hizalar: ['sol', 'sag', 'sag', 'sol'],
    satirlar: artan.map(([ad, v, ac]) => [ad, tl0(v), yuzde(v, PM), ac]), dipnot: DIP,
  });
  b.paragraf(`Dönem sonunda kullanılmamış yıllık izinlerin ücret karşılığı ${TL(T.izin_yukumlulugu)}'dir. Bu tutar dönem maliyetine eklenmemiştir; iş sözleşmesi sona ererse ödenecek bir yükümlülüktür (4857 s.K. m.59).`);

  /* 6. Çalışma süresi ve izinler */
  bolum('Çalışma Süresi ve İzinler');
  b.tablo({
    basliklar: ['Bilgi', 'Değer', 'Kaynak'], genislikler: [1.6, 1.2, 2], hizalar: ['sol', 'sag', 'sol'],
    satirlar: [
      ['Dönemde iş günü', say(S.ayar?.donem_is_gunu), 'iş takvimi'],
      ['Resmî tatil (iş gününe denk gelen)', say(S.ayar?.donem_resmi_tatil), '2429 s.K.'],
      ['Normal çalışma saati', yok(T.normal_saat) ? BB : F0.format(T.normal_saat), kaynakMetni(K.saat)],
      ['Fazla mesai saati', bilinenMetni(fmB, 'saat'), fmB.n ? 'puantaj / elle giriş' : 'kart bilgisi kullanıldı'],
      ['Hak edilen yıllık izin (dönemde)', `${F0.format(T.hak_edilen_izin_gun || 0)} gün`, '4857 s.K. m.53'],
      ['Kullanılan yıllık izin', bilinenMetni(izinB, 'gün'), izinB.n ? 'izin raporu / elle giriş' : BB],
      ['Rapor, mazeret, ücretsiz izin', bilinenMetni(raporB, 'gün'), raporB.n ? 'izin raporu / puantaj' : BB],
      ['Kalan yıllık izin (dönem sonu)', `${F0.format(kisiler.reduce((a, k) => a + (k.izin_bakiyesi_gun || 0), 0))} gün`, 'personel kartı / izin raporu'],
    ],
  });

  /* 7. Kişi bazında maliyet */
  bolum('Kişi Bazında Maliyet', true);
  b.paragraf('Kaynak sütunu: B = brüt ücret bordrodan, K = kart bilgisiyle hesaplandı.');
  for (const d of deps) {
    const dk = kisiler.filter(k => k.departman === d.ad);
    if (!dk.length) continue;
    const top = (f) => dk.reduce((a, k) => a + (f(k) || 0), 0);
    b.tablo({
      baslikYazi: `${d.ad} (${dk.length} kişi)`,
      basliklar: ['Sicil', 'Ad soyad', 'Ücret', 'Fazla mesai', 'Prim + ikr.', 'SGK işv.', 'Yan hak', 'Karşılık', 'Masraf', 'Toplam', 'Kay.'],
      genislikler: [0.8, 1.9, 1.05, 0.9, 0.9, 0.95, 0.85, 0.85, 0.8, 1.1, 0.45], sol: 2,
      satirlar: [
        ...dk.map(k => [k.sicil_no || '', k.ad_soyad, tl0(k.bilesen.ucret), tl0(k.bilesen.fazla_mesai), tl0(k.bilesen.prim + k.bilesen.ikramiye),
          tl0(k.bilesen.sgk), tl0(k.bilesen.yan_hak), tl0(k.bilesen.karsilik), k.sgk_disi_bilgisi ? tl0(k.bilesen.sgk_disi) : '—',
          tl0(k.personel_maliyeti), k.kaynak?.ucret === 'bordro' ? 'B' : 'K']),
        ['', 'Toplam', tl0(top(k => k.bilesen.ucret)), tl0(top(k => k.bilesen.fazla_mesai)), tl0(top(k => k.bilesen.prim + k.bilesen.ikramiye)),
          tl0(top(k => k.bilesen.sgk)), tl0(top(k => k.bilesen.yan_hak)), tl0(top(k => k.bilesen.karsilik)), tl0(top(k => k.bilesen.sgk_disi)),
          tl0(top(k => k.personel_maliyeti)), ''],
      ],
      toplamSatiri: true,
    });
  }
  b.not(DIP);

  /* 8. Kişi bazında çalışma ve izin */
  bolum('Kişi Bazında Çalışma ve İzin', true);
  b.tablo({
    basliklar: ['Sicil', 'Ad soyad', 'Departman', 'Çalışılan gün', 'Normal saat', 'Fazla mesai saat', 'Yıllık izin', 'Rapor vb.', 'Kalan izin', 'İzin yükümlülüğü'],
    genislikler: [0.8, 1.8, 1.4, 0.8, 0.85, 0.85, 0.75, 0.75, 0.75, 1.1], sol: 3,
    satirlar: kisiler.map(k => [k.sicil_no || '', k.ad_soyad, k.departman, tl0(k.calisilan_gun), tl0(k.normal_saat),
      k.fm_fiili ? tl0(k.fm_saat) : '—', k.izin_tahmini ? '—' : tl0(k.izin_gun), tl0(k.rapor_gun), tl0(k.izin_bakiyesi_gun), tl0(k.izin_yukumlulugu)]),
    dipnot: DIP,
  });

  /* 9. Veri kaynakları */
  bolum('Veri Kaynakları ve Aktarımlar');
  const aktarimlar = Object.keys(TURLER).map(t => {
    const h = H[t];
    const g = sonAktarim(t);
    if (h) return [TURLER[t], h.dosya_adi || '—', tarihTR(h.tarih), `${h.kisi} kişi`];
    if (g && !['bordro', 'izin', 'puantaj', 'masraf'].includes(t)) {
      const oz = g.ozet || {};
      return [TURLER[t], g.dosya_adi || '—', tarihTR(new Date(g.tarih).toISOString()), t === 'zimmet' ? `${oz.varlik ?? 0} demirbaş` : `${oz.eklenen ?? 0} yeni, ${oz.guncellenen ?? 0} güncel kart`];
    }
    return [TURLER[t], 'aktarılmadı', '', ''];
  });
  b.tablo({ basliklar: ['Döküm', 'Dosya', 'Tarih', 'Kapsam'], genislikler: [1.4, 2.4, 0.9, 1.3], hizalar: ['sol', 'sol', 'sol', 'sol'], satirlar: aktarimlar });
  b.paragraf('Humanius dökümlerinden yalnız maliyet hesabında kullanılan sütunlar alınmıştır. TC kimlik numarası, iletişim ve adres bilgisi, medeni durum gibi kişisel veriler aktarılmamıştır (KVKK m.4: amaçla sınırlı ve ölçülü işleme).');

  /* 10. Yöntem ve sınırlamalar */
  bolum('Yöntem ve Sınırlamalar');
  [
    'Bordro dökümü aktarılan kişilerde ücret, fazla mesai, ikramiye, yan hak ve SGK işveren payı bordrodaki fiili tutardır. Bordrosu olmayan kalemler personel kartındaki aylık bilgilerle ve dönemin yasal parametreleriyle (asgari ücret, SGK tavanı, prim oranları) hesaplanmıştır.',
    'Bordro dökümünde aylık satırlar varsa yalnız seçilen döneme düşen aylar toplanmıştır. Döneme kısmen düşen izin kayıtları düşen takvim günü oranında sayılmıştır.',
    'Kıdem ve ihbar karşılığı, dönem başı ve dönem sonu yükümlülük farkı olarak hesaplanmıştır; ödenmiş tazminat değildir.',
    'Avanslar ücretten düşüldüğü için maliyete eklenmemiştir. Onaylanmamış (red, iptal, beklemede) masraflar alınmamıştır.',
    'Bilinmeyen bilgi tahminle doldurulmamıştır; uygulanan yedek kurallar Bölüm 4\'te yazılıdır.',
  ].forEach(x => b.madde(x));
  if (S.uyarilar?.length) {
    b.baslik('Uyarılar', 2);
    S.uyarilar.forEach(u => b.madde(u));
  }
  return b.buffer();
}

module.exports = { humaniusBelgesi };
