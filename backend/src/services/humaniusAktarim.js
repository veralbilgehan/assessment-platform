/**
 * Humanius İK programından alınan Excel dökümlerinin aktarımı (saf fonksiyonlar, veritabanına dokunmaz)
 *
 * Döküm türleri ve hedefleri
 *   personel → personel kartları (pm_personel); sicil numarasıyla eklenir / güncellenir
 *   bordro   → dönem verisi: fiili brüt ücret, fazla mesai ücreti, prim, ikramiye, yan haklar, SGK ve işsizlik işveren payı
 *   izin     → dönem verisi: kullanılan yıllık izin, rapor / mazeret / ücretsiz izin; kart: kalan izin
 *   puantaj  → dönem verisi: normal çalışma saati, fazla mesai saati (tatil çalışması dahil)
 *   masraf   → dönem verisi: SGK dışı ödemeler (masraf, harcırah); avans maliyet sayılmaz
 *   zimmet   → personele zimmetli varlıklar (pm_varliklar, amortisman için)
 *
 * Humanius dökümlerinin sütun adları sabit değildir: başlıklar eş anlamlı adlarla otomatik eşleştirilir, tanınmayan
 * sütunu kullanıcı bir kez seçer, seçim saklanır. Boş hücre "bilgi yok" sayılır; değer uydurulmaz.
 * Maliyet hesabında kullanılmayan kişisel veriler (TC kimlik no, telefon, adres, e-posta, medeni durum) aktarılmaz
 * (6698 s. KVKK m.4: amaçla bağlantılı, sınırlı ve ölçülü işleme).
 */

const sade = (s) => String(s ?? '').toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');
const metin = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());

function sayiCoz(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/\s|₺|TL/gi, '');
  if (s === '' || s === '-') return null;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (/,\d{1,2}$/.test(s) || (s.includes(',') && !s.includes('.'))) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
const AYLAR = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
const iki = (n) => String(n).padStart(2, '0');
const gecerliTarih = (s) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
/** Tarih ya da ay → { bas, bit } (gün için bas = bit); okunamazsa null */
function tarihAraligi(v, XLSX) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    const s = `${d.y}-${iki(d.m)}-${iki(d.d)}`;
    return { bas: s, bit: s };
  }
  if (v instanceof Date) { const s = v.toISOString().slice(0, 10); return { bas: s, bit: s }; }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) { const s = `${m[1]}-${m[2]}-${m[3]}`; return gecerliTarih(s) ? { bas: s, bit: s } : null; }
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) { const s = `${m[3]}-${iki(m[2])}-${iki(m[1])}`; return gecerliTarih(s) ? { bas: s, bit: s } : null; }
  const ay = (y, a) => ({ bas: `${y}-${iki(a)}-01`, bit: `${y}-${iki(a)}-${iki(new Date(Date.UTC(y, a, 0)).getUTCDate())}` });
  m = t.match(/^(\d{4})[./-](\d{1,2})$/);                     // 2026-03, 2026/3
  if (m && +m[2] >= 1 && +m[2] <= 12) return ay(+m[1], +m[2]);
  m = t.match(/^(\d{1,2})[./-](\d{4})$/);                     // 03.2026
  if (m && +m[1] >= 1 && +m[1] <= 12) return ay(+m[2], +m[1]);
  m = sade(t).match(/^([a-z]+)(\d{4})$/) || sade(t).match(/^(\d{4})([a-z]+)$/);   // Ocak 2026, 2026 Ocak
  if (m) {
    const [ad, yil] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    const i = AYLAR.indexOf(ad);
    if (i >= 0) return ay(+yil, i + 1);
  }
  return null;
}
const tarihCoz = (v, XLSX) => {
  const r = tarihAraligi(v, XLSX);
  return r && r.bas === r.bit ? r.bas : null;
};
const gunSay = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

/* ═══════════════════════ DÖKÜM TÜRLERİ ═══════════════════════ */
const KISI = [
  { anahtar: 'sicil_no', ad: 'Sicil no', baslik: 'Sicil No', tur: 'metin', esanlam: ['sicilno', 'sicil', 'personelno', 'personelkodu', 'sicilnumarasi', 'calisanno', 'calisankodu', 'personelsicilno'] },
  { anahtar: 'ad_soyad', ad: 'Adı soyadı', baslik: 'Adı Soyadı', tur: 'metin', esanlam: ['adisoyadi', 'adsoyad', 'adsoyadi', 'adisoyad', 'personel', 'personeladi', 'personeladisoyadi', 'calisan', 'calisanadi', 'calisanadisoyadi'] },
  { anahtar: 'ad', ad: 'Adı (ayrı sütun)', baslik: 'Adı', tur: 'metin', esanlam: ['adi', 'ad', 'isim'] },
  { anahtar: 'soyad', ad: 'Soyadı (ayrı sütun)', baslik: 'Soyadı', tur: 'metin', esanlam: ['soyadi', 'soyad', 'soyisim'] },
];
const DONEM_SUTUNU = { anahtar: 'donem', ad: 'Dönem / ay / tarih', baslik: 'Dönem', tur: 'donem', esanlam: ['donem', 'bordrodonemi', 'bordroayi', 'ay', 'yilay', 'aydonem', 'puantajdonemi', 'puantajayi', 'tarih', 'gun', 'islemtarihi', 'masraftarihi', 'belgetarihi', 'odemetarihi'] };
/** Hesapta kullanılmayan kişisel veri: aktarılmaz */
const KVKK = { tur: 'kvkk', neden: 'Kişisel veri; maliyet hesabında kullanılmadığı için aktarılmaz (KVKK m.4)',
  esanlam: ['tckimlikno', 'tckimliknumarasi', 'tckn', 'tcno', 'kimlikno', 'tckimlik', 'telefon', 'telefonno', 'ceptelefonu', 'gsm', 'cep', 'adres', 'evadresi', 'ikametadresi',
    'eposta', 'email', 'mail', 'kurumsaleposta', 'kisiseleposta', 'medenidurumu', 'medenihal', 'cinsiyet', 'kangrubu', 'iban', 'banka', 'hesapno', 'isyerisgksicilno', 'sgksicilno', 'sgkno', 'uyruk', 'egitimdurumu', 'engellilikdurumu'] };
const KESINTI = { tur: 'yok', neden: 'Çalışanın brütünden kesilir ya da ona ödenen net tutardır; işverene ek maliyet değildir',
  esanlam: ['netucret', 'netmaas', 'odenecektutar', 'netodenecek', 'gelirvergisi', 'damgavergisi', 'sgkiscipayi', 'iscisgkpayi', 'sgkiscipayi', 'issizlikiscipayi', 'iscissizlikpayi', 'kumulatifmatrah', 'gelirvergisimatrahi', 'agi', 'asgarigecimindirimi', 'icra', 'nafaka', 'sendikaaidati', 'kesintiler', 'toplamkesinti'] };
const AVANS = { tur: 'yok', neden: 'Avans sonradan ücretten düşülür; maliyet değildir',
  esanlam: ['avans', 'avanstutari', 'maasavansi', 'ucretavansi', 'isavansi'] };

const TURLER = {
  personel: {
    ad: 'Personel listesi', hedef: 'kart', donemli: false,
    aciklama: 'Humanius → Personel listesi dökümü. Yeni kişiler eklenir, var olanların kartı sicil numarasıyla güncellenir. Ücret sütunu yoksa ücret bordrodan alınır.',
    alanlar: [...KISI,
      { anahtar: 'departman', ad: 'Departman', baslik: 'Departman', tur: 'metin', esanlam: ['departman', 'departmani', 'departmanadi', 'bolum', 'birim', 'birimadi'] },
      { anahtar: 'pozisyon', ad: 'Pozisyon / görev', baslik: 'Pozisyon', tur: 'metin', esanlam: ['pozisyon', 'pozisyonadi', 'gorev', 'gorevi', 'unvan', 'unvani', 'kadro'] },
      { anahtar: 'yaka', ad: 'Yaka', baslik: 'Yaka', tur: 'metin', esanlam: ['yaka', 'yakatipi', 'yakaturu'] },
      { anahtar: 'kademe', ad: 'Kademe', baslik: 'Kademe', tur: 'metin', esanlam: ['kademe', 'seviye', 'unvankademesi', 'pozisyonseviyesi', 'gorevseviyesi'] },
      { anahtar: 'ise_giris', ad: 'İşe giriş tarihi', baslik: 'İşe Giriş Tarihi', tur: 'tarih', esanlam: ['isegiristarihi', 'isegiris', 'giristarihi', 'isebaslamatarihi', 'isebaslama', 'iseiletarihi'] },
      { anahtar: 'cikis', ad: 'İşten çıkış tarihi', baslik: 'İşten Çıkış Tarihi', tur: 'tarih', esanlam: ['istencikistarihi', 'istencikis', 'cikistarihi', 'cikis', 'ayrilistarihi', 'ayrilis'] },
      { anahtar: 'dogum_tarihi', ad: 'Doğum tarihi', baslik: 'Doğum Tarihi', tur: 'tarih', esanlam: ['dogumtarihi'] },
      { anahtar: 'brut_ucret', ad: 'Aylık brüt ücret', baslik: 'Aylık Brüt Ücret', tur: 'tutar', esanlam: ['aylikbrutucret', 'brutucret', 'brutmaas', 'aylikbrut', 'maas', 'ucret'] },
      { anahtar: 'kullanilmamis_izin_gun', ad: 'Kalan yıllık izin (gün)', baslik: 'Kalan Yıllık İzin', tur: 'gun', esanlam: ['kalanizin', 'kalanyillikizin', 'izinbakiyesi', 'kalanizingunu', 'devredenizin'] },
    ],
    gerekli: ['sicil_no', 'ad_soyad', 'ise_giris'],
    yoksay: [KVKK],
  },
  bordro: {
    ad: 'Bordro / ücret dökümü', hedef: 'donem', donemli: true,
    aciklama: 'Humanius → Bordro dökümü (aylık satırlar olabilir). Seçilen döneme düşen aylar toplanır; bu tutarlar kart bilgisiyle yapılan hesabın yerine geçer.',
    alanlar: [...KISI, DONEM_SUTUNU,
      { anahtar: 'brut', ad: 'Brüt ücret (normal kazanç)', baslik: 'Brüt Ücret', tur: 'tutar', hedef: 'bordro_brut', esanlam: ['brutucret', 'brutmaas', 'normalkazanc', 'aylikbrutucret', 'temelucret', 'brut', 'maas', 'ucret', 'brutkazanc'] },
      { anahtar: 'fm_tutar', ad: 'Fazla mesai ücreti', baslik: 'Fazla Mesai Ücreti', tur: 'tutar', hedef: 'bordro_fm_tutar', esanlam: ['fazlamesaiucreti', 'fazlamesaitutari', 'fazlamesai', 'fmucreti', 'fmtutari', 'fazlacalismaucreti', 'fazlacalisma', 'mesaiucreti'] },
      { anahtar: 'prim', ad: 'Prim', baslik: 'Prim', tur: 'tutar', hedef: 'prim', esanlam: ['prim', 'primtutari', 'performansprimi', 'satisprimi', 'primler'] },
      { anahtar: 'ikramiye', ad: 'İkramiye', baslik: 'İkramiye', tur: 'tutar', hedef: 'bordro_ikramiye', esanlam: ['ikramiye', 'ikramiyetutari', 'ikramiyeler'] },
      { anahtar: 'yemek', ad: 'Yemek yardımı', baslik: 'Yemek', tur: 'tutar', hedef: 'bordro_yan_hak', esanlam: ['yemek', 'yemekyardimi', 'yemekucreti', 'yemekkarti', 'yemekbedeli'] },
      { anahtar: 'yol', ad: 'Yol yardımı', baslik: 'Yol', tur: 'tutar', hedef: 'bordro_yan_hak', esanlam: ['yol', 'yolyardimi', 'yolucreti', 'ulasim', 'ulasimyardimi', 'yolbedeli'] },
      { anahtar: 'saglik', ad: 'Özel sağlık sigortası', baslik: 'Özel Sağlık Sigortası', tur: 'tutar', hedef: 'bordro_yan_hak', esanlam: ['ozelsagliksigortasi', 'sagliksigortasi', 'oss', 'tamamlayicisaglik'] },
      { anahtar: 'bes', ad: 'BES işveren katkısı', baslik: 'BES İşveren Katkısı', tur: 'tutar', hedef: 'bordro_yan_hak', esanlam: ['besisverenkatkisi', 'besisveren', 'bes', 'bireyselemeklilik'] },
      { anahtar: 'diger_yan_hak', ad: 'Diğer yan haklar / sosyal yardımlar', baslik: 'Diğer Yan Haklar', tur: 'tutar', hedef: 'bordro_yan_hak', esanlam: ['digeryanhak', 'digeryanhaklar', 'sosyalyardim', 'sosyalyardimlar', 'cocukyardimi', 'aileyardimi', 'kirayardimi', 'yakityardimi', 'egitimyardimi', 'digerodemeler', 'ekodeme'] },
      { anahtar: 'sgk_isveren', ad: 'SGK işveren payı', baslik: 'SGK İşveren Payı', tur: 'tutar', hedef: 'bordro_sgk_isveren', esanlam: ['sgkisverenpayi', 'sgkisveren', 'isverensgkpayi', 'sgkisverenprimi', 'isverenpayi', 'isverensgk'] },
      { anahtar: 'issizlik_isveren', ad: 'İşsizlik sigortası işveren payı', baslik: 'İşsizlik İşveren Payı', tur: 'tutar', hedef: 'bordro_sgk_isveren', esanlam: ['issizlikisverenpayi', 'issizlikisveren', 'isverenissizlikpayi', 'isverenissizlik'] },
      { anahtar: 'tesvik', ad: 'SGK teşvik indirimi (düşülür)', baslik: 'SGK Teşvik İndirimi', tur: 'tutar', hedef: 'bordro_sgk_isveren', eksi: true, esanlam: ['tesvik', 'sgktesvik', 'tesvikindirimi', 'sgktesviktutari', 'tesviktutari', 'sgkindirimi'] },
      { anahtar: 'toplam_isveren', ad: 'Toplam işveren maliyeti (yalnız kontrol)', baslik: 'Toplam İşveren Maliyeti', tur: 'tutar', kontrol: true, esanlam: ['toplamisverenmaliyeti', 'isverenmaliyeti', 'toplammaliyet', 'isverentoplammaliyet', 'isverenetoplammaliyet'] },
    ],
    gerekli: [],
    yoksay: [KVKK, KESINTI, AVANS],
  },
  izin: {
    ad: 'İzin raporu', hedef: 'donem', donemli: true,
    aciklama: 'Humanius → İzin raporu. İzin kayıtları satır satır (tür, başlangıç, bitiş, gün) ya da kişi başına toplam sütunlar olabilir. Döneme kısmen düşen izin, düşen takvim günü oranında sayılır.',
    alanlar: [...KISI,
      { anahtar: 'izin_turu', ad: 'İzin türü', baslik: 'İzin Türü', tur: 'metin', esanlam: ['izinturu', 'izintipi', 'izinadi', 'tur', 'turu', 'izin'] },
      { anahtar: 'baslangic', ad: 'İzin başlangıcı', baslik: 'Başlangıç Tarihi', tur: 'tarih', esanlam: ['baslangictarihi', 'izinbaslangic', 'izinbaslangictarihi', 'baslangic', 'izinbaslangici'] },
      { anahtar: 'bitis', ad: 'İzin bitişi', baslik: 'Bitiş Tarihi', tur: 'tarih', esanlam: ['bitistarihi', 'izinbitis', 'izinbitistarihi', 'bitis', 'izinbitisi'] },
      { anahtar: 'gun', ad: 'İzin günü (satırdaki)', baslik: 'Gün', tur: 'gun', esanlam: ['gun', 'gunsayisi', 'izingunu', 'izingunsayisi', 'sure', 'izinsuresi', 'kullanilangun', 'toplamgun', 'isgunu'] },
      { anahtar: 'yillik', ad: 'Kullanılan yıllık izin (toplam sütun)', baslik: 'Kullanılan Yıllık İzin', tur: 'gun', hedef: 'kullanilan_izin_gun', esanlam: ['kullanilanyillikizin', 'yillikizin', 'yillikizingunu', 'kullanilanizin', 'kullanilanizingunu'] },
      { anahtar: 'rapor', ad: 'Rapor / hastalık (toplam sütun)', baslik: 'Rapor', tur: 'gun', hedef: 'rapor_gun', esanlam: ['rapor', 'raporgunu', 'raporlugun', 'hastalikizni', 'istirahat', 'saglikraporu'] },
      { anahtar: 'mazeret', ad: 'Mazeret izni (toplam sütun)', baslik: 'Mazeret İzni', tur: 'gun', hedef: 'rapor_gun', esanlam: ['mazeretizni', 'mazeret', 'idariizin', 'mazeretizingunu'] },
      { anahtar: 'ucretsiz', ad: 'Ücretsiz izin (toplam sütun)', baslik: 'Ücretsiz İzin', tur: 'gun', hedef: 'rapor_gun', esanlam: ['ucretsizizin', 'ucretsiz', 'ucretsizizingunu'] },
      { anahtar: 'kalan', ad: 'Kalan yıllık izin (karta yazılır)', baslik: 'Kalan İzin', tur: 'gun', kart: 'kullanilmamis_izin_gun', esanlam: ['kalanizin', 'kalanyillikizin', 'izinbakiyesi', 'kalanizingunu', 'devredenizin'] },
    ],
    gerekli: [],
    yoksay: [KVKK],
  },
  puantaj: {
    ad: 'Puantaj / PDKS', hedef: 'donem', donemli: true,
    aciklama: 'Humanius → Puantaj ya da PDKS dökümü (günlük ya da aylık satırlar olabilir). Seçilen döneme düşen satırlar toplanır. Hafta tatili ve resmî tatil çalışması fazla mesaiye eklenir.',
    alanlar: [...KISI, DONEM_SUTUNU,
      { anahtar: 'normal_saat', ad: 'Normal çalışma saati', baslik: 'Normal Çalışma Saati', tur: 'saat', hedef: 'fiili_calisma_saat', esanlam: ['normalcalismasaati', 'normalsaat', 'normalcalisma', 'calismasaati', 'calisilansaat', 'toplamcalismasaati', 'normalmesai', 'normalmesaisaati', 'netcalismasaati'] },
      { anahtar: 'fm_saat', ad: 'Fazla mesai saati', baslik: 'Fazla Mesai Saati', tur: 'saat', hedef: 'fiili_fm_saat', esanlam: ['fazlamesaisaati', 'fazlamesai', 'fmsaati', 'fmsaat', 'fazlacalismasaati', 'fazlacalisma', 'mesaisaati'] },
      { anahtar: 'tatil_saat', ad: 'Hafta tatili / resmî tatil çalışması (saat)', baslik: 'Tatil Çalışması Saati', tur: 'saat', hedef: 'fiili_fm_saat', esanlam: ['haftatatilicalismasi', 'resmitatilcalismasi', 'tatilcalismasaati', 'tatilcalismasi', 'bayramcalismasi', 'haftatatilimesaisi', 'resmitatilmesaisi'] },
      { anahtar: 'devamsizlik', ad: 'Devamsızlık (gün)', baslik: 'Devamsızlık Günü', tur: 'gun', hedef: 'rapor_gun', esanlam: ['devamsizlik', 'devamsizlikgunu', 'gelmedigigun', 'eksikgun', 'eksikgunsayisi'] },
      { anahtar: 'calisilan_gun', ad: 'Çalışılan gün (yalnız bilgi)', baslik: 'Çalışılan Gün', tur: 'gun', kontrol: true, esanlam: ['calisilangun', 'calismagunu', 'fiiligun', 'gunsayisi'] },
    ],
    gerekli: [],
    yoksay: [KVKK],
  },
  masraf: {
    ad: 'Masraf ve avans', hedef: 'donem', donemli: true,
    aciklama: 'Humanius → Masraf raporu. Onaylanan masraflar (harcırah, yol, konaklama vb.) personele bağlı SGK dışı ödeme olarak maliyete eklenir. Avanslar ücretten düşüldüğü için maliyet sayılmaz.',
    alanlar: [...KISI, DONEM_SUTUNU,
      { anahtar: 'masraf_turu', ad: 'Masraf türü / kategori', baslik: 'Masraf Türü', tur: 'metin', esanlam: ['masrafturu', 'masrafkategorisi', 'kategori', 'tur', 'turu', 'masraftipi', 'islemturu'] },
      { anahtar: 'tutar', ad: 'Tutar', baslik: 'Tutar', tur: 'tutar', hedef: 'sgk_disi_odeme', esanlam: ['tutar', 'tutartl', 'masraftutari', 'toplamtutar', 'odenentutar', 'onaylanantutar', 'kdvdahiltutar', 'toplam'] },
      { anahtar: 'durum', ad: 'Onay durumu', baslik: 'Durum', tur: 'metin', esanlam: ['durum', 'onaydurumu', 'durumu', 'onay', 'statu'] },
    ],
    gerekli: [],
    yoksay: [KVKK, AVANS],
  },
  zimmet: {
    ad: 'Zimmet listesi', hedef: 'varlik', donemli: false,
    aciklama: 'Humanius → Zimmet raporu. Bedeli ve faydalı ömrü bilinen demirbaşlar karta yazılır ve doğrusal amortismanla (VUK m.315) maliyete eklenir. Bedel ya da ömür yoksa amortisman hesaplanmaz.',
    alanlar: [...KISI,
      { anahtar: 'varlik', ad: 'Demirbaş / ürün', baslik: 'Demirbaş', tur: 'metin', esanlam: ['demirbas', 'demirbasadi', 'varlik', 'varlikadi', 'urun', 'urunadi', 'zimmet', 'zimmetadi', 'esya', 'malzeme', 'cihaz', 'envanter', 'aciklama', 'marka', 'model'] },
      { anahtar: 'bedel', ad: 'Bedel (TL)', baslik: 'Bedel', tur: 'tutar', esanlam: ['bedel', 'tutar', 'deger', 'maliyet', 'alisbedeli', 'alisfiyati', 'fiyat', 'satinalmabedeli'] },
      { anahtar: 'tarih', ad: 'Alım / zimmet tarihi', baslik: 'Zimmet Tarihi', tur: 'tarih', esanlam: ['zimmettarihi', 'teslimtarihi', 'alimtarihi', 'alistarihi', 'verilistarihi', 'tarih', 'satinalmatarihi'] },
      { anahtar: 'omur', ad: 'Faydalı ömür (yıl)', baslik: 'Faydalı Ömür (yıl)', tur: 'sayi', esanlam: ['faydaliomur', 'faydaliomuryil', 'ekonomikomur', 'amortismansuresi', 'omur', 'amortismanyili'] },
      { anahtar: 'iade', ad: 'İade tarihi', baslik: 'İade Tarihi', tur: 'tarih', esanlam: ['iadetarihi', 'teslimalmatarihi', 'geriatarihi', 'iade'] },
    ],
    gerekli: ['varlik'],
    yoksay: [KVKK],
  },
};

// Şablon başlığı her zaman tanınır
for (const t of Object.values(TURLER)) for (const a of t.alanlar) if (!a.esanlam.includes(sade(a.baslik))) a.esanlam.push(sade(a.baslik));

/** İzin türü → hedef alan; tanınmazsa null */
function izinSinifi(tur) {
  const s = sade(tur);
  if (!s) return null;
  if (s.includes('yillik')) return 'kullanilan_izin_gun';
  if (['rapor', 'hastalik', 'istirahat', 'saglik', 'mazeret', 'ucretsiz', 'dogum', 'evlilik', 'olum', 'babalik', 'idari', 'sut', 'refakat', 'askerlik', 'aile']
    .some(k => s.includes(k))) return 'rapor_gun';
  return null;
}
const AVANS_SATIRI = (s) => /avans/.test(sade(s));
const ONAYSIZ = (s) => /(red|ret|iptal|bekle|taslak|onaylanmadi|onaybekliyor)/.test(sade(s));

/* ═══════════════════════ OKUMA VE EŞLEŞTİRME ═══════════════════════ */
/** Başlık satırı: en az iki dolu hücresi olan ilk satır */
function baslikSatiri(satirlar) {
  return satirlar.findIndex(r => r.filter(c => metin(c)).length >= 2);
}

/**
 * Sütun → alan önerisi. kayitli: { [sade(başlık)]: alan | '_yok' } (kullanıcının daha önce seçtiği)
 * @returns [{ i, baslik, anahtar, alan|null, kaynak: 'kayitli'|'otomatik'|'yoksay'|null, neden? }]
 */
function eslesmeOner(tur, basliklar, kayitli = {}) {
  const T = TURLER[tur];
  const kullanilan = new Set();
  return basliklar.map((b, i) => {
    const anahtar = sade(b);
    const s = { i, baslik: metin(b) || `(${i + 1}. sütun, başlıksız)`, anahtar, alan: null, kaynak: null };
    if (!anahtar) return s;
    const k = kayitli[anahtar];
    if (k === '_yok') return { ...s, kaynak: 'kayitli' };
    if (k && T.alanlar.some(a => a.anahtar === k) && !kullanilan.has(k)) { kullanilan.add(k); return { ...s, alan: k, kaynak: 'kayitli' }; }
    const a = T.alanlar.find(x => !kullanilan.has(x.anahtar) && x.esanlam.includes(anahtar));
    if (a) { kullanilan.add(a.anahtar); return { ...s, alan: a.anahtar, kaynak: 'otomatik' }; }
    const y = T.yoksay.find(x => x.esanlam.includes(anahtar));
    if (y) return { ...s, kaynak: 'yoksay', neden: y.neden };
    return s;
  });
}

/** Satırın kişisini bulur: sicil → ad soyad (tek eşleşme) */
function kisiBulucu(personeller) {
  const sicil = new Map(personeller.filter(p => p.sicil_no).map(p => [String(p.sicil_no).trim(), p]));
  const adlar = new Map();
  for (const p of personeller) { const k = sade(p.ad_soyad); adlar.set(k, adlar.has(k) ? 'cok' : p); }
  return (s, ad) => {
    if (s && sicil.has(s)) return { p: sicil.get(s) };
    if (s) return { yok: `sicil ${s} kayıtlı değil` };
    const x = ad && adlar.get(sade(ad));
    if (x === 'cok') return { yok: `"${ad}" adında birden çok kişi var; sicil no gerekli` };
    if (x) return { p: x };
    return { yok: ad ? `"${ad}" kayıtlı değil` : 'sicil no ve ad boş' };
  };
}

/**
 * Dökümü eşleştirmeye göre çözer.
 * @param tur        TURLER anahtarı
 * @param satirlar   sheet_to_json(header:1) satırları
 * @param eslesme    { [sütunIndeksi]: alan }
 * @param ortam      { personeller, analiz?: { baslangic, bitis }, XLSX, kisiAnahtari }
 * @returns { hata } | { kisiler: { anahtar: { alan: değer } }, kartlar[], varliklar[], kartGuncelle[], ozet, eslesmeyen[], hatali[], atlanan[], uyarilar[], ornek[] }
 */
function coz(tur, satirlar, basSatir, eslesme, ortam) {
  const T = TURLER[tur];
  const { personeller, analiz, XLSX, kisiAnahtari } = ortam;
  const sut = {};
  for (const [i, alan] of Object.entries(eslesme)) if (alan && alan !== '_yok') sut[alan] = +i;
  const tanim = (a) => T.alanlar.find(x => x.anahtar === a);

  // Eşleştirme denetimi
  const kimlikVar = sut.sicil_no !== undefined || sut.ad_soyad !== undefined || (sut.ad !== undefined && sut.soyad !== undefined);
  if (!kimlikVar) return { hata: 'Kişiyi tanımak için "Sicil no" ya da "Adı soyadı" sütununu seçin.' };
  const eksikGerekli = T.gerekli.filter(a => sut[a] === undefined && !(a === 'ad_soyad' && sut.ad !== undefined && sut.soyad !== undefined));
  if (eksikGerekli.length) return { hata: `Şu alanların sütununu seçin: ${eksikGerekli.map(a => tanim(a).ad).join(', ')}.` };
  const degerAlanlari = T.alanlar.filter(a => !['sicil_no', 'ad_soyad', 'ad', 'soyad', 'donem'].includes(a.anahtar) && sut[a.anahtar] !== undefined);
  if (T.hedef === 'donem' && !degerAlanlari.some(a => a.hedef || a.kart || a.anahtar === 'gun')) {
    return { hata: 'Aktarılacak bir değer sütunu seçilmedi (ör. brüt ücret, izin günü, fazla mesai saati, tutar).' };
  }
  if (T.donemli && !analiz) return { hata: 'Önce bir dönem seçin.' };
  if (tur === 'izin' && sut.gun !== undefined && sut.izin_turu === undefined) return { hata: 'Satır bazlı izin günü için "İzin türü" sütununu da seçin (yıllık izin ile rapor ayrı hesaplanır).' };

  const bul = kisiBulucu(personeller);
  const deger = (r, a) => (sut[a] === undefined ? undefined : r[sut[a]]);
  const adSoyad = (r) => metin(deger(r, 'ad_soyad')) || [metin(deger(r, 'ad')), metin(deger(r, 'soyad'))].filter(Boolean).join(' ') || null;
  const sonuc = { kisiler: {}, kartlar: [], varliklar: [], kartGuncelle: [], eslesmeyen: [], hatali: [], atlanan: [], uyarilar: [], ornek: [] };
  const toplamKontrol = {};   // bordro: anahtar → { hesap, dosya }
  const kisiAd = {};
  const ekle = (anahtar, alan, v) => { const o = (sonuc.kisiler[anahtar] ||= {}); o[alan] = (o[alan] || 0) + v; };
  const tanimsizIzin = new Map();
  let donemDisi = 0, kismiIzin = 0, onaysiz = 0, avans = 0, donemsiz = T.donemli && sut.donem === undefined && !(tur === 'izin' && sut.baslangic !== undefined);
  const gorulenSicil = new Set();

  satirlar.slice(basSatir + 1).forEach((r, j) => {
    const satir = basSatir + j + 2;
    if (!r.some(c => metin(c))) return;
    const ilk = metin(r.find(c => metin(c)));
    if (ilk && /^(genel\s*)?(toplam|ortalama|ort\.)/i.test(ilk.toLocaleLowerCase('tr'))) { sonuc.atlanan.push({ satir, neden: `özet satırı (${ilk})` }); return; }
    const sicil = metin(deger(r, 'sicil_no'));
    const ad = adSoyad(r);
    const h = [];

    /* Personel listesi → kart */
    if (T.hedef === 'kart') {
      const k = { sicil_no: sicil, ad_soyad: ad };
      if (!sicil) h.push('sicil no boş');
      else if (gorulenSicil.has(sicil)) h.push(`sicil no ${sicil} dosyada tekrar ediyor`);
      if (!ad) h.push('ad soyad boş');
      for (const a of degerAlanlari) {
        const ham = deger(r, a.anahtar);
        if (a.tur === 'metin') k[a.anahtar] = metin(ham);
        else if (a.tur === 'tarih') {
          const t = tarihCoz(ham, XLSX);
          if (metin(ham) && !t) h.push(`${a.ad}: "${ham}" tarih olarak okunamadı`);
          k[a.anahtar] = t;
        } else {
          const v = sayiCoz(ham);
          if (Number.isNaN(v) || (v !== null && v < 0)) h.push(`${a.ad}: "${ham}" geçersiz`);
          else k[a.anahtar] = v;
        }
      }
      if (sut.ise_giris !== undefined && !k.ise_giris) h.push('işe giriş tarihi boş');
      if (k.ise_giris && k.cikis && k.cikis < k.ise_giris) h.push('çıkış tarihi işe girişten önce');
      if (sicil) gorulenSicil.add(sicil);
      if (h.length) { sonuc.hatali.push({ satir, sicil_no: sicil, ad_soyad: ad, hatalar: h }); return; }
      const mevcut = personeller.find(p => p.sicil_no && String(p.sicil_no).trim() === sicil);
      sonuc.kartlar.push({ satir, ...k, yeni: !mevcut });
      return;
    }

    const kisi = bul(sicil, ad);
    if (!kisi.p) { sonuc.eslesmeyen.push({ satir, sicil_no: sicil, ad_soyad: ad, neden: kisi.yok }); return; }
    const p = kisi.p;
    const anahtar = kisiAnahtari(p);
    kisiAd[anahtar] = { sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, departman: p.departman };

    /* Zimmet → varlık */
    if (T.hedef === 'varlik') {
      const v = { personel_id: p.id, anahtar, ad: metin(deger(r, 'varlik')) };
      const bedel = sayiCoz(deger(r, 'bedel'));
      const omur = sayiCoz(deger(r, 'omur'));
      const tarih = tarihCoz(deger(r, 'tarih'), XLSX);
      const iade = tarihCoz(deger(r, 'iade'), XLSX);
      if (!v.ad) { sonuc.atlanan.push({ satir, neden: `${p.ad_soyad}: demirbaş adı boş` }); return; }
      const eksik = [];
      if (bedel === null) eksik.push('bedel'); else if (Number.isNaN(bedel) || bedel < 0) { sonuc.hatali.push({ satir, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, hatalar: [`bedel "${deger(r, 'bedel')}" geçersiz`] }); return; }
      if (omur === null) eksik.push('faydalı ömür'); else if (Number.isNaN(omur) || omur <= 0) { sonuc.hatali.push({ satir, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, hatalar: [`faydalı ömür "${deger(r, 'omur')}" geçersiz`] }); return; }
      if (!tarih) eksik.push('alım/zimmet tarihi');
      if (eksik.length) { sonuc.atlanan.push({ satir, neden: `${p.ad_soyad}, ${v.ad}: ${eksik.join(', ')} bilinmediği için amortisman hesaplanmadı` }); return; }
      if (iade && analiz && iade < analiz.baslangic) { sonuc.atlanan.push({ satir, neden: `${p.ad_soyad}, ${v.ad}: dönemden önce iade edilmiş` }); return; }
      sonuc.varliklar.push({ ...v, bedel, faydali_omur_yil: omur, alim_tarihi: tarih, satir });
      return;
    }

    /* Dönem verisi */
    let oranDonem = 1;
    if (T.donemli && sut.donem !== undefined) {
      const d = tarihAraligi(deger(r, 'donem'), XLSX);
      if (!d) { sonuc.hatali.push({ satir, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, hatalar: [`dönem "${deger(r, 'donem')}" okunamadı (ay ya da tarih yazın)`] }); return; }
      if (d.bit < analiz.baslangic || d.bas > analiz.bitis) { donemDisi++; return; }
      if (d.bas < analiz.baslangic || d.bit > analiz.bitis) {
        sonuc.uyarilar.push(`Satır ${satir}: ${d.bas}–${d.bit} dönemi seçilen döneme kısmen düşüyor; satır bütünüyle alındı`);
      }
    }
    if (tur === 'izin' && sut.baslangic !== undefined) {
      const b = tarihCoz(deger(r, 'baslangic'), XLSX);
      const e = tarihCoz(deger(r, 'bitis'), XLSX) || b;
      if (!b) { sonuc.hatali.push({ satir, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, hatalar: [`izin başlangıcı "${deger(r, 'baslangic')}" okunamadı`] }); return; }
      if (e < analiz.baslangic || b > analiz.bitis) { donemDisi++; return; }
      const kb = b > analiz.baslangic ? b : analiz.baslangic, ke = e < analiz.bitis ? e : analiz.bitis;
      if (kb !== b || ke !== e) { oranDonem = gunSay(kb, ke) / gunSay(b, e); kismiIzin++; }
    }
    if (tur === 'masraf') {
      const mt = metin(deger(r, 'masraf_turu'));
      if (mt && AVANS_SATIRI(mt)) { avans++; return; }
      const du = metin(deger(r, 'durum'));
      if (du && ONAYSIZ(du)) { onaysiz++; return; }
    }

    const hd = [];
    const bordroSatir = {};
    for (const a of degerAlanlari) {
      if (['izin_turu', 'baslangic', 'bitis', 'masraf_turu', 'durum'].includes(a.anahtar)) continue;
      const ham = deger(r, a.anahtar);
      const v = sayiCoz(ham);
      if (v === null) continue;
      if (Number.isNaN(v) || (v < 0 && a.tur !== 'tutar')) { hd.push(`${a.ad}: "${ham}" geçersiz`); continue; }
      if (a.kontrol) { if (a.anahtar === 'toplam_isveren') bordroSatir.dosya = (bordroSatir.dosya || 0) + v; continue; }
      if (a.kart) { sonuc.kartGuncelle.push({ personel_id: p.id, anahtar, alan: a.kart, deger: v, satir }); continue; }
      if (a.anahtar === 'gun') {
        const hedef = izinSinifi(deger(r, 'izin_turu'));
        if (!hedef) { const t = metin(deger(r, 'izin_turu')) || '(boş)'; tanimsizIzin.set(t, (tanimsizIzin.get(t) || 0) + 1); continue; }
        ekle(anahtar, hedef, v * oranDonem);
        continue;
      }
      const katsayi = a.eksi ? -Math.abs(v) : v;
      ekle(anahtar, a.hedef, katsayi);
      if (tur === 'bordro') bordroSatir.hesap = (bordroSatir.hesap || 0) + katsayi;
    }
    if (hd.length) { sonuc.hatali.push({ satir, sicil_no: p.sicil_no, ad_soyad: p.ad_soyad, hatalar: hd }); return; }
    if (tur === 'bordro' && bordroSatir.dosya !== undefined) {
      const t = (toplamKontrol[anahtar] ||= { hesap: 0, dosya: 0 });
      t.hesap += bordroSatir.hesap || 0; t.dosya += bordroSatir.dosya;
    }
  });

  if (donemsiz) sonuc.uyarilar.unshift('Dosyada dönem ya da tarih sütunu seçilmedi: bütün satırlar seçilen döneme ait sayıldı. Dosyanın yalnız bu dönemi kapsadığından emin olun.');
  if (donemDisi) sonuc.atlanan.push({ satir: null, neden: `${donemDisi} satır seçilen dönemin dışında kaldığı için alınmadı` });
  if (kismiIzin) sonuc.uyarilar.push(`${kismiIzin} izin kaydı döneme kısmen düşüyor; döneme düşen takvim günü oranında sayıldı`);
  if (onaysiz) sonuc.atlanan.push({ satir: null, neden: `${onaysiz} masraf onaylanmadığı (red, iptal, beklemede) için alınmadı` });
  if (avans) sonuc.atlanan.push({ satir: null, neden: `${avans} avans satırı alınmadı: avans ücretten düşülür, maliyet değildir` });
  for (const [t, n] of tanimsizIzin) sonuc.uyarilar.push(`"${t}" izin türü tanınmadı (${n} satır); hesaba alınmadı. Yıllık izin ya da rapor/mazeret/ücretsiz izin olarak adlandırılmalı`);
  const farkli = Object.entries(toplamKontrol).filter(([, t]) => Math.abs(t.hesap - t.dosya) > Math.max(1, Math.abs(t.dosya) * 0.01));
  if (farkli.length) {
    sonuc.uyarilar.push(`Bordro kontrolü: ${farkli.length} kişide aktarılan kalemlerin toplamı dosyadaki "toplam işveren maliyeti"nden %1'den fazla farklı (ör. ${farkli.slice(0, 3).map(([a, t]) => `${kisiAd[a]?.ad_soyad}: ${Math.round(t.hesap)} / ${Math.round(t.dosya)} TL`).join('; ')}). Eşleştirilmemiş bir maliyet sütunu olabilir`);
  }
  sonuc.kontrol = { kisi: Object.keys(toplamKontrol).length, farkli: farkli.length };

  // Kişi başı yuvarlama ve önizleme
  for (const o of Object.values(sonuc.kisiler)) for (const a of Object.keys(o)) o[a] = Math.round(o[a] * 100) / 100;
  sonuc.ornek = Object.entries(sonuc.kisiler).slice(0, 25).map(([a, d]) => ({ ...kisiAd[a], degerler: d }));
  sonuc.ozet = {
    satir: satirlar.length - basSatir - 1,
    kisi: T.hedef === 'kart' ? sonuc.kartlar.length : T.hedef === 'varlik' ? new Set(sonuc.varliklar.map(v => v.anahtar)).size : Object.keys(sonuc.kisiler).length,
    yeni: sonuc.kartlar.filter(k => k.yeni).length,
    guncel: sonuc.kartlar.filter(k => !k.yeni).length,
    varlik: sonuc.varliklar.length,
    kart_guncelle: sonuc.kartGuncelle.length,
    alanlar: [...new Set(Object.values(sonuc.kisiler).flatMap(o => Object.keys(o)))],
  };
  return sonuc;
}

/**
 * Bir dönem dökümünün kişi değerlerini girdilere yazar.
 * Her döküm türü kendi payını girdiler._humanius[tur] altında tutar; aynı alana birden çok döküm katkı verebilir
 * (ör. rapor günü: izin raporu + puantajdaki devamsızlık). Etkin değer, türlerin toplamıdır. Son aktarımda artık
 * gelmeyen değerler silinir; aktarımın dokunmadığı alanlardaki elle girilmiş değerler korunur.
 */
function donemVerisiYaz(girdiler, tur, kisiler, bilgi) {
  const g = structuredClone(girdiler || {});
  g._humanius ||= {};
  const onceki = new Set(Object.values(g._humanius).flatMap(t => Object.entries(t.kisiler || {}).flatMap(([a, o]) => Object.keys(o).map(f => `${a}|${f}`))));
  g._humanius[tur] = { ...bilgi, kisiler };
  const etkin = {};
  for (const t of Object.values(g._humanius)) {
    for (const [a, o] of Object.entries(t.kisiler || {})) for (const [f, v] of Object.entries(o)) {
      (etkin[a] ||= {})[f] = Math.round(((etkin[a][f] || 0) + v) * 100) / 100;
    }
  }
  g.kisiler ||= {};
  g.kisi_alanlari ||= {};
  for (const ak of onceki) {
    const [a, f] = ak.split('|');
    if (etkin[a]?.[f] === undefined && g.kisiler[a]) { delete g.kisiler[a][f]; if (!Object.keys(g.kisiler[a]).length) delete g.kisiler[a]; }
  }
  for (const [a, o] of Object.entries(etkin)) for (const [f, v] of Object.entries(o)) {
    (g.kisiler[a] ||= {})[f] = v;
    g.kisi_alanlari[f] = 'veri';
  }
  return g;
}

/** Boş şablon başlıkları (dosyayı elle doldurmak isteyenler için) */
const sablonBasliklari = (tur) => TURLER[tur].alanlar.filter(a => !['ad', 'soyad'].includes(a.anahtar)).map(a => a.baslik);

/** Arayüz için tanımlar */
const tanimlar = () => Object.fromEntries(Object.entries(TURLER).map(([k, t]) => [k, {
  ad: t.ad, aciklama: t.aciklama, hedef: t.hedef, donemli: t.donemli, gerekli: t.gerekli,
  alanlar: t.alanlar.map(a => ({ anahtar: a.anahtar, ad: a.ad, kontrol: !!a.kontrol })),
}]));

module.exports = { TURLER, tanimlar, sade, metin, baslikSatiri, eslesmeOner, coz, donemVerisiYaz, sablonBasliklari, izinSinifi, tarihAraligi };
