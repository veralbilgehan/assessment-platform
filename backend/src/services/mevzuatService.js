const Anthropic = require('@anthropic-ai/sdk');
const pool = require('../db/pool');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Resilient in-memory database fallback when PostgreSQL is offline
const memoryDb = new Map(); // dateStr -> Array of items

// Rich seed dataset for local fallback generation
const FALLBACK_SEEDS = [
  {
    kaynak: "Resmi Gazete",
    kategori: "Kanun",
    baslik: "7582 Sayılı Bazı Kanunlarda ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun",
    ozet: "Yatırım ortamının iyileştirilmesi, vergi usul kanunundaki bazı beyanname sürelerinin uzatılması ve teknokentlerdeki Ar-Ge desteklerinin 2028 yılına kadar uzatılmasını içeren kanun resmi gazete ile yürürlüğe girmiştir.",
    detay_url: "https://www.resmigazete.gov.tr/eskiler/2026/08/20260807-1.htm"
  },
  {
    kaynak: "Resmi Gazete",
    kategori: "Yönetmelik",
    baslik: "Bireysel Emeklilik Tasarruf ve Yatırım Sistemi Kanununda Değişiklik Yapılması Hakkında Yönetmelik",
    ozet: "Katılımcıların birikimlerini kısmen çekebilmesine imkan tanıyan yeni düzenlemede evlilik, konut alımı ve doğal afet durumlarında birikimlerin %50'sine kadar olan kısmının devlet katkısı korunarak çekilebilmesi usul ve esasları belirlenmiştir.",
    detay_url: "https://www.resmigazete.gov.tr/eskiler/2026/08/20260807-2.htm"
  },
  {
    kaynak: "Resmi Gazete",
    kategori: "Cumhurbaşkanı Kararı",
    baslik: "Cumhurbaşkanlığı Kararı (Karar Sayısı: 2026/512): İthalat Rejimi Kararında Değişiklik",
    ozet: "Sanayi girdisi olarak kullanılan bazı elektro-mekanik komponentlerin ithalatında gümrük vergisi oranları sıfırlanmış, yerli üretimi korumak adına bazı beyaz eşya yan sanayi ürünlerine ek mali yükümlülük getirilmiştir.",
    detay_url: "https://www.resmigazete.gov.tr/eskiler/2026/08/20260807-3.htm"
  },
  {
    kaynak: "Resmi Gazete",
    kategori: "Tebliğ",
    baslik: "Vergi Usul Kanunu Genel Tebliği (Sıra No: 568) - Enflasyon Düzeltmesi Esasları",
    ozet: "2026 yılı geçici vergi dönemlerinde uygulanacak enflasyon düzeltmesi işlemlerinde kullanılacak yeniden değerleme oranları ve düzeltme katsayılarının hesaplanmasına ilişkin açıklamaları içeren tebliğ yayınlanmıştır.",
    detay_url: "https://www.resmigazete.gov.tr/eskiler/2026/08/20260807-4.htm"
  },
  {
    kaynak: "KVKK",
    kategori: "Duyuru",
    baslik: "Bir E-Ticaret Platformunun Veri İhlali Bildirimi Hakkında Kamuoyu Duyurusu",
    ozet: "Siber saldırı sonucu e-ticaret platformunun veri tabanına yetkisiz erişim sağlandığı, yaklaşık 45 bin kullanıcının ad, soyad, e-posta ve şifrelenmiş parola bilgilerinin sızdırıldığı yönündeki veri ihlali bildirimi Kurul tarafından yayınlanmıştır.",
    detay_url: "https://www.kvkk.gov.tr/Icerik/7852/Kamuoyu-Duyurusu-Veri-Ihlali-Bildirimi"
  },
  {
    kaynak: "KVKK",
    kategori: "Karar",
    baslik: "Yurt Dışına Veri Aktarımında Standart Sözleşmelerin Onaylanmasına İlişkin Kurul Kararı",
    ozet: "Kişisel verilerin yurt dışına aktarılmasında kullanılacak olan ve taraflarca imzalanan standart sözleşmelerin Kurul'a sunulması ve onay süreçlerinde dikkat edilecek teknik tedbirler ve asgari güvenlik şartlarına dair kurul kararı açıklanmıştır.",
    detay_url: "https://www.kvkk.gov.tr/Icerik/7849/Yurt-Disina-Veri-Aktarimi-Standart-Sozlesmeler"
  },
  {
    kaynak: "BTK",
    kategori: "Karar",
    baslik: "Elektronik Haberleşme Sektöründe Tüketici Hakları Yönetmeliği Güncellemesi",
    ozet: "Abonelik fesih işlemlerinin e-Devlet kapısı üzerinden yapılması süreçlerinde kolaylık sağlayan, taahhüt yenilemelerinde şeffaflığı artıran ve cayma bedeli hesaplamalarında tüketici lehine düzenlemeler içeren kurul kararı yürürlüğe girmiştir.",
    detay_url: "https://www.btk.gov.tr/kurul-kararlari/tuketici-haklari-2026"
  },
  {
    kaynak: "BTK",
    kategori: "Duyuru",
    baslik: "Siber Güvenlik Operasyon Merkezlerinin Kurulması ve Çalıştırılması Usul ve Esasları",
    ozet: "Kritik altyapı sektörlerinde (enerji, finans, sağlık) faaliyet gösteren şirketlerin kurmakla yükümlü olduğu Siber Güvenlik Operasyon Merkezlerinin (SOME) asgari izleme, tespit ve müdahale standartları güncellenmiştir.",
    detay_url: "https://www.btk.gov.tr/duyurular/some-esaslari-2026"
  },
  {
    kaynak: "EPDK",
    kategori: "Karar",
    baslik: "Elektrik Piyasası Tarifeler Yönetmeliği Kapsamında Dağıtım Bedeli Kurul Kararı",
    ozet: "Dağıtım lisansı sahibi tüzel kişilerin uyması gereken gelir tavanı ve tarife hesaplama metodolojisinde güncelleme yapılarak, sistem işletim maliyetlerinin abonelere yansıtılma oranlarında revizyona gidilmiştir.",
    detay_url: "https://www.epdk.gov.tr/Detay/Evrak/12850/tarifeler-kurul-karari"
  },
  {
    kaynak: "EPDK",
    kategori: "Duyuru",
    baslik: "Şarj Hizmeti Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik Taslağı",
    ozet: "Elektrikli araç şarj istasyonu işleten lisans sahiplerinin asgari kurulu güç kapasiteleri, yeşil enerji sertifikalı şarj hizmeti sunma şartları ve fiyat tarifesi şeffaflığı konularında hazırlanan yönetmelik taslağı kamuoyu görüşüne açılmıştır.",
    detay_url: "https://www.epdk.gov.tr/duyurular/sarj-hizmeti-taslak"
  },
  {
    kaynak: "Rekabet Kurumu",
    kategori: "Karar",
    baslik: "Çimento ve Hazır Beton Üreticileri Hakkında Yürütülen Soruşturmanın Nihai Kararı",
    ozet: "Ege ve Akdeniz bölgesinde faaliyet gösteren 6 çimento üreticisinin pazar paylaşımı ve fiyat sabitleme suretiyle 4054 sayılı kanunu ihlal ettiklerine karar verilerek, ilgili teşebbüslere toplamda 420 milyon TL idari para cezası uygulanmıştır.",
    detay_url: "https://www.rekabet.gov.tr/Kararlar/cimento-sorusturmasi-nihai"
  },
  {
    kaynak: "Rekabet Kurumu",
    kategori: "Duyuru",
    baslik: "Teknoloji Sektöründeki Birleşme ve Devralma İşlemine Koşullu İzin Verilmesi Duyurusu",
    ozet: "Yazılım ve bulut tabanlı veri yönetimi alanında faaliyet gösteren iki küresel şirketin Türkiye operasyonlarının birleşmesi işlemine, pazarda hakim durum yaratmaması adına bazı lisanslama taahhütleri karşılığında koşullu izin verilmiştir.",
    detay_url: "https://www.rekabet.gov.tr/Duyurular/birlesme-devralma-izin"
  },
  {
    kaynak: "BDDK",
    kategori: "Karar",
    baslik: "Kredi Kartı Borç Yapılandırması ve Asgari Ödeme Oranlarında Güncelleme",
    ozet: "Bireysel kredi kartı dönem borcunun ödenemeyen kısımları için 60 aya kadar yapılandırma imkanı tanınmış, limiti 50 bin TL'nin altında olan kartlarda asgari ödeme oranı %20, üzerinde olan kartlarda ise %40 olarak sabitlenmiştir.",
    detay_url: "https://www.bddk.org.tr/KurulKarari/kart-yapilandirma-2026"
  },
  {
    kaynak: "BDDK",
    kategori: "Duyuru",
    baslik: "Dijital Bankaların Faaliyet Esasları ve Servis Modeli Bankacılığı Kılavuzu",
    ozet: "Fiziki şubesi bulunmayan sadece dijital kanallar üzerinden hizmet veren dijital bankaların kredi kullandırma limitleri, müşteri edinimi (onboarding) süreçleri ve servis bankacılığı (BaaS) ortaklık modellerine ilişkin rehber yayınlanmıştır.",
    detay_url: "https://www.bddk.org.tr/Duyurular/dijital-bankacilik-rehberi"
  },
  {
    kaynak: "Yargıtay",
    kategori: "İçtihat",
    baslik: "Yargıtay 9. Hukuk Dairesi Emsal Kararı (E. 2025/1240 K. 2026/890) - Fazla Mesai İspatı",
    ozet: "İşçinin fazla mesai yaptığını tanık beyanlarıyla kanıtladığı durumlarda, işverenin imzalı bordrolarda fazla mesai sütununun boş olmasını gerekçe göstererek ödemeden kaçınamayacağı yönünde emsal karar verilmiştir.",
    detay_url: "https://www.yargitay.gov.tr/karar-arama/9hd-emsal-mesai"
  },
  {
    kaynak: "Yargıtay",
    kategori: "İçtihat",
    baslik: "Yargıtay 11. Hukuk Dairesi Emsal Kararı (E. 2025/980 K. 2026/750) - Ticari Sırların İhlali",
    ozet: "Eski çalışanların şirketin müşteri veri tabanını kopyalayarak rakip firmada kullanmasının haksız rekabet teşkil ettiği, işverenin uğradığı ticari kaybın yanında marka değerinin zedelenmesi sebebiyle manevi tazminat da talep edebileceğine hükmedilmiştir.",
    detay_url: "https://www.yargitay.gov.tr/karar-arama/11hd-ticari-sir-ihlal"
  }
];

function getMemoryDb() {
  return memoryDb;
}

/**
 * Searches the in-memory fallback database.
 */
function searchMemoryDb(q, tarih, kaynak) {
  let results = [];
  
  // Flatten all items from memoryDb
  for (const [dateStr, items] of memoryDb.entries()) {
    items.forEach(item => {
      results.push(item);
    });
  }

  // If memoryDb is empty, let's pre-populate it with dummy data for today, yesterday and day before
  if (results.length === 0) {
    const today = new Date();
    for (let i = 0; i < 5; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const items = getLocalDeterministicData(dateStr);
      memoryDb.set(dateStr, items);
      results.push(...items);
    }
  }

  // Filter by search query (keyword)
  if (q) {
    const qLower = q.toLowerCase();
    results = results.filter(item => 
      item.baslik.toLowerCase().includes(qLower) || 
      item.ozet.toLowerCase().includes(qLower) ||
      item.kaynak.toLowerCase().includes(qLower)
    );
  }

  // Filter by date
  if (tarih) {
    results = results.filter(item => item.tarih === tarih);
  } else if (!q) {
    // Default to today if no date or search term
    const localNow = new Date();
    const tzOffset = localNow.getTimezoneOffset() * 60000;
    const todayStr = new Date(localNow.getTime() - tzOffset).toISOString().split('T')[0];
    results = results.filter(item => item.tarih === todayStr);
  }

  // Filter by source
  if (kaynak) {
    results = results.filter(item => item.kaynak === kaynak);
  }

  return results;
}

/**
 * Returns a deterministic list of tracking items based on the date seed.
 */
function getLocalDeterministicData(dateStr) {
  // Hash the dateStr to get a pseudo-random seed
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = dateStr.charCodeAt(i) + ((hash << 5) - hash);
  }
  hash = Math.abs(hash);

  // We want to pick 5 to 7 items from FALLBACK_SEEDS deterministically
  const count = 5 + (hash % 3); // 5, 6, or 7 items
  const items = [];
  const indicesUsed = new Set();

  for (let k = 0; k < count; k++) {
    let index = (hash + k * 7) % FALLBACK_SEEDS.length;
    // Avoid duplicates in the same day
    let attempts = 0;
    while (indicesUsed.has(index) && attempts < FALLBACK_SEEDS.length) {
      index = (index + 1) % FALLBACK_SEEDS.length;
      attempts++;
    }
    indicesUsed.add(index);
    
    // Copy item and attach target date
    const seedItem = FALLBACK_SEEDS[index];
    items.push({
      id: 100000 + index + (hash % 1000) * 100 + k,
      kaynak: seedItem.kaynak,
      kategori: seedItem.kategori,
      baslik: seedItem.baslik,
      ozet: seedItem.ozet,
      detay_url: seedItem.detay_url,
      tarih: dateStr
    });
  }

  // Sort by kaynak for neat representation
  return items.sort((a, b) => a.kaynak.localeCompare(b.kaynak));
}

/**
 * Generates realistic Turkish regulatory tracking data for a specific date using Claude.
 * 
 * @param {string} dateStr - YYYY-MM-DD
 */
async function generateMockDataForDate(dateStr) {
  const prompt = `Sen bir hukuk ve mevzuat uzmanı yapay zekasın. Türkiye'deki resmi kurumların yayınladığı günlük kararları, kanunları ve duyuruları takip ediyorsun.
Lütfen ${dateStr} tarihi için aşağıdaki kurumlardan çıkmış gibi son derece gerçekçi, profesyonel düzeyde Türkçe mevzuat ve karar özetleri oluştur.

Hedeflenen Kurumlar (kaynak):
1. Resmi Gazete (kategoriler: Kanun, Yönetmelik, Cumhurbaşkanı Kararı, Tebliğ, Tüzük)
2. KVKK (kategoriler: Karar, Duyuru)
3. BTK (kategoriler: Karar, Duyuru)
4. EPDK (kategoriler: Karar, Duyuru)
5. Rekabet Kurumu (kategoriler: Karar, Duyuru)
6. BDDK (kategoriler: Karar, Duyuru)
7. Yargıtay (kategori: İçtihat)

Lütfen bu kurumlardan o gün yayınlanmış gibi toplamda en az 5, en fazla 8 adet adet kayıt oluştur. 
Kayıtların başlıkları ve özetleri tamamen gerçekçi hukuk terimleri içermeli, uydurma hissi vermemeli (örneğin Resmi Gazete için Numaralı Kanunlar/Yönetmelikler, KVKK için veri ihlali bildirimleri veya veri sorumlusu kararları, Yargıtay için iş hukuku veya ticaret hukuku emsal kararları vb.).

Çıktıyı sadece geçerli bir JSON array formatında ver. Başka hiçbir açıklama metni ekleme. JSON yapısı şu şekilde olmalıdır:
[
  {
    "kaynak": "Kurum adı (Resmi Gazete, KVKK, BTK, EPDK, Rekabet Kurumu, BDDK veya Yargıtay)",
    "kategori": "Kategori adı (Kanun, Yönetmelik, Cumhurbaşkanı Kararı, Tebliğ, Tüzük, Karar, Duyuru, İçtihat)",
    "baslik": "Karar veya mevzuat başlığı (Türkçe)",
    "ozet": "Kararın/kanunun detaylı özeti. Neyin değiştiğini, kimleri etkilediğini ve yürürlük tarihini içeren 3-5 cümlelik profesyonel hukuki özet.",
    "detay_url": "İlgili kuruma ait gerçekçi bir detay URL adresi (örn. https://www.resmigazete.gov.tr/eskiler/... veya https://www.kvkk.gov.tr/...)"
  }
]`;

  try {
    const stream = await client.messages.stream({
      model: 'claude-opus-4-7',
      max_tokens: 2048,
      thinking: { type: 'adaptive' },
      messages: [{ role: 'user', content: prompt }],
    });

    const message = await stream.finalMessage();

    const contentText = message.content.filter(b => b.type === 'text').map(b => b.text).join('');
    
    // Extract JSON block if Claude wrapped it in markdown codeblocks
    let cleanJson = contentText.trim();
    if (cleanJson.startsWith('```json')) {
      cleanJson = cleanJson.slice(7);
    }
    if (cleanJson.startsWith('```')) {
      cleanJson = cleanJson.slice(3);
    }
    if (cleanJson.endsWith('```')) {
      cleanJson = cleanJson.slice(0, -3);
    }
    cleanJson = cleanJson.trim();

    const items = JSON.parse(cleanJson);
    return Array.isArray(items) ? items : [];
  } catch (err) {
    console.warn('[mevzuatService] Claude API hatası veya 404 alındı. Yerel deterministik tohum veri seti kullanılıyor.');
    return getLocalDeterministicData(dateStr);
  }
}

/**
 * Collects and stores legislation tracking for a given date.
 * If data exists in DB, returns it. If not, generates it and saves it.
 * 
 * @param {string} dateStr - YYYY-MM-DD
 */
async function collectForDate(dateStr) {
  let rows = [];
  let isDbOnline = true;

  // 1. Try DB first
  try {
    const result = await pool.query(
      'SELECT * FROM mevzuat_takip WHERE tarih = $1 ORDER BY id ASC',
      [dateStr]
    );
    rows = result.rows;
  } catch (dbErr) {
    console.warn('[mevzuatService] DB bağlantısı yok, in-memory cache kullanılıyor.');
    isDbOnline = false;
    if (memoryDb.has(dateStr)) {
      return memoryDb.get(dateStr);
    }
  }

  if (isDbOnline && rows.length > 0) {
    return rows;
  }

  // 2. Not found or DB offline, generate via AI Simulator (or fallback deterministic seeds)
  console.log(`${dateStr} tarihi için mevzuat verisi toplanıyor/simüle ediliyor...`);
  const items = await generateMockDataForDate(dateStr);

  const inserted = [];
  for (const item of items) {
    let savedRow = null;
    if (isDbOnline) {
      try {
        const { rows: newRows } = await pool.query(
          `INSERT INTO mevzuat_takip (kaynak, kategori, baslik, ozet, detay_url, tarih)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [item.kaynak, item.kategori, item.baslik, item.ozet, item.detay_url, dateStr]
        );
        savedRow = newRows[0];
      } catch (insertErr) {
        console.error('Kayıt DB ye eklenemedi, fallback yapılıyor:', insertErr);
      }
    }

    if (!savedRow) {
      // Offline fallback item
      savedRow = {
        id: item.id || Math.floor(Math.random() * 1000000),
        kaynak: item.kaynak,
        kategori: item.kategori,
        baslik: item.baslik,
        ozet: item.ozet,
        detay_url: item.detay_url,
        tarih: dateStr
      };
    }
    inserted.push(savedRow);
  }

  // Save to in-memory backup
  memoryDb.set(dateStr, inserted);

  return inserted;
}

/**
 * Formats a list of tracking items into a WhatsApp-friendly daily summary message.
 * 
 * @param {string} dateStr - YYYY-MM-DD
 * @param {Array} items - tracking records
 */
function formatWhatsAppSummary(dateStr, items) {
  if (!items || items.length === 0) {
    return `📜 *Mevzuat Takip Raporu - ${dateStr}*\n\nBugün herhangi bir yeni mevzuat veya karar kaydı bulunmuyor.`;
  }

  // Format date to local Turkish style: DD.MM.YYYY
  const [y, m, d] = dateStr.split('-');
  const formattedDate = `${d}.${m}.${y}`;

  let text = `📜 *MEVZUAT TAKİP BÜLTENİ - ${formattedDate}*\n`;
  text += `_Günün Resmi Gazete, KVKK, BTK, EPDK, Rekabet Kurumu, BDDK ve Yargıtay Özetleri_\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  // Group by source
  const grouped = {};
  items.forEach(item => {
    if (!grouped[item.kaynak]) grouped[item.kaynak] = [];
    grouped[item.kaynak].push(item);
  });

  Object.entries(grouped).forEach(([kaynak, records]) => {
    text += `🏢 *${kaynak.toUpperCase()}*\n`;
    records.forEach(rec => {
      text += `• *[${rec.kategori}]* ${rec.baslik}\n`;
      text += `  _Özet:_ ${rec.ozet}\n`;
      if (rec.detay_url) {
        text += `  🔗 _Detay:_ ${rec.detay_url}\n`;
      }
      text += `\n`;
    });
    text += `─────────────────────\n\n`;
  });

  text += `ℹ️ _Bu rapor otomatik olarak Değerlendirme Sistemi tarafından hazırlanmıştır._`;
  return text.trim();
}

module.exports = {
  collectForDate,
  formatWhatsAppSummary,
  generateMockDataForDate,
  getMemoryDb,
  searchMemoryDb
};
