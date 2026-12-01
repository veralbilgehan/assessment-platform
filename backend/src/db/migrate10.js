/**
 * Migration 010 + aktarım: BigSafer Muhasebe (Google E-Tablo "bigsafer-sheets" → PostgreSQL)
 *
 *   node src/db/migrate10.js <xlsx>              tabloyu ilk kez aktarır
 *   node src/db/migrate10.js <xlsx> --dry        veritabanına yazmaz; sayıları ve tablo ile mutabakatı gösterir
 *   node src/db/migrate10.js <xlsx> --yeniden    muh_* tablolarını boşaltıp yeniden aktarır (programda yapılan
 *                                               değişiklikler SİLİNİR)
 *
 * xlsx: Google E-Tablolar → Dosya → İndir → Microsoft Excel (.xlsx)
 * Hücre değerleri olduğu gibi alınır; uydurma/varsayılan veri eklenmez. Aktarılamayan satırlar raporlanır.
 */
require('dotenv').config({ override: true });
const fs   = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { Pool } = require('pg');

const TURLER = ['ALACAK', 'GELİR', 'BORÇ', 'GİDER'];

const t = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};
const tarihStr = (seri) => {
  if (typeof seri !== 'number') return null;
  const d = XLSX.SSF.parse_date_code(seri);
  if (!d) return null;
  return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
};
/** Tutar: sayı ya da "55799.1" gibi metin olarak girilmiş sayı. Diğer her şey → null */
const sayi = (v) => {
  if (typeof v === 'number') return v;
  const s = t(v);
  if (s && /^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return null;
};
const sayfa = (wb, ad, raw = true) => {
  const ws = wb.Sheets[ad];
  if (!ws) throw new Error(`Excel'de "${ad}" sayfası bulunamadı`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw });
};

function ayristir(xlsxYolu) {
  const wb = XLSX.readFile(xlsxYolu);
  const v = { uyarilar: [] };

  /* ── Pano: firma bilgileri (A15:B20) ve tablonun kendi hesapladığı toplamlar (B3:B10) ── */
  const pano = sayfa(wb, 'Pano');
  const FIRMA_ANAHTAR = {
    'Firma / Ünvan:': 'unvan', 'Vergi Dairesi / No:': 'vergi', 'Adres:': 'adres',
    'İlgili Kişi:': 'yetkili', 'Telefon / E-posta:': 'iletisim', 'BankaIBAN': 'iban',
  };
  v.firma = [];
  pano.forEach((r, i) => {
    const anahtar = FIRMA_ANAHTAR[t(r[0])];
    if (anahtar) v.firma.push({ anahtar, etiket: t(r[0]).replace(/:$/, ''), deger: t(r[1]), sira: i + 1 });
  });
  v.panoTablo = {};
  pano.forEach(r => { if (typeof r[1] === 'number' && t(r[0])) v.panoTablo[t(r[0])] = r[1]; });

  /* ── Müşteriler (A:F, 1. satır başlık) — vergi no baştaki sıfırlar korunsun diye metin okunur ── */
  const gorulen = new Set();
  v.musteriler = [];
  sayfa(wb, 'Müşteriler', false).slice(1).forEach((r, i) => {
    const unvan = t(r[0]);
    if (!unvan) return;
    if (gorulen.has(unvan)) { v.uyarilar.push(`Müşteriler satır ${i + 2}: "${unvan}" tekrar ediyor, ilk kayıt alındı`); return; }
    gorulen.add(unvan);
    const kisi = t(r[3]);
    v.musteriler.push({
      unvan, vergi_no: t(r[1]), adres: t(r[2]),
      ilgili_kisi: kisi === 'ŞABLON' ? null : kisi,   // "ŞABLON" yer tutucudur, kişi adı değildir
      iletisim: t(r[4]), proje_referans: t(r[5]), kaynak_satir: i + 2,
    });
  });
  v.sablonKisiSayisi = sayfa(wb, 'Müşteriler', false).slice(1).filter(r => t(r[3]) === 'ŞABLON').length;

  /* ── Hareketler (A:H) — 1. satır başlık, 2–6. satırlar renk kuralı açıklaması ── */
  const har = sayfa(wb, 'Hareketler');
  v.hareketler = [];
  v.atlanan = [];
  v.metinTutar = { adet: 0, toplam: 0 };
  har.forEach((r, i) => {
    const satir = i + 1;
    if (satir === 1) return;
    const tur = t(r[2]);
    if (!TURLER.includes(tur)) {
      // Satır 2–6'da A:D renk açıklaması yazılmış; E:H'de türü/tarihi olmayan eski kayıt kalıntıları var
      if (satir <= 6 && (t(r[4]) || typeof r[5] === 'number')) {
        v.atlanan.push({ satir, neden: 'İşlem türü ve tarihi yok (renk açıklaması satırına yazılmış)', aciklama: t(r[4]), tutar: r[5] });
      }
      return;
    }
    const tutar = sayi(r[5]);
    const cari = t(r[1]);
    if (tutar === null || !cari) {
      v.atlanan.push({ satir, neden: !cari ? 'Cari boş' : 'Tutar boş', aciklama: t(r[4]), tutar: r[5] });
      return;
    }
    if (typeof r[5] !== 'number') { v.metinTutar.adet++; v.metinTutar.toplam += tutar; }
    v.hareketler.push({
      tarih: tarihStr(r[0]), cari, islem_turu: tur, belge_no: t(r[3]), aciklama: t(r[4]),
      tutar, kaynak_satir: satir, _sayisal: typeof r[5] === 'number',
    });
  });
  v.tarihsiz = v.hareketler.filter(h => !h.tarih).map(h => h.kaynak_satir);

  /* ── Uygulama Fiyat Tablosu sol blok (A:E): hizmet kataloğu ── */
  const fiyat = sayfa(wb, 'Uygulama Fiyat Tablosu');
  v.katalog = [];
  fiyat.forEach((r, i) => {
    if (i === 0) return;
    const ad = t(r[1]);
    if (!ad) return;
    v.katalog.push({
      sira: i + 1, ad, fiyat: sayi(r[2]), periyot: t(r[4]),
      secilebilir: typeof r[0] === 'boolean', secili: r[0] === true,
    });
  });

  /* ── Uygulama Fiyat Tablosu sağ blok (J:R): 2027 firmalar hizmet tablosu ── */
  const yilBaslik = t(fiyat[0][9]) || '';
  const yilEsles = yilBaslik.match(/(20\d\d)/);
  if (!yilEsles) throw new Error('Fiyat tablosu başlığında yıl bulunamadı: ' + yilBaslik);
  const yil = +yilEsles[1];
  v.firmaHizmetleri = [];
  v.tabloAylik = {};       // firma → tablodaki "Aylık Fatura Bedeli"
  let firma = null, baslangic = null;
  fiyat.forEach((r, i) => {
    if (i === 0) return;
    const hizmet = t(r[11]);
    if (!hizmet) return;
    if (typeof r[10] === 'number') {           // grup başı: tarih sütunu dolu
      firma = t(r[9]);
      baslangic = tarihStr(r[10]);
      if (typeof r[16] === 'number') v.tabloAylik[firma] = r[16];
    }
    if (!firma) { v.uyarilar.push(`Fiyat tablosu satır ${i + 1}: firma başlığı olmadan hizmet satırı, atlandı`); return; }
    const miktar = sayi(r[13]), bf = sayi(r[14]), toplam = sayi(r[15]);
    v.firmaHizmetleri.push({
      yil, firma, birim: typeof r[10] === 'number' ? null : t(r[9]), baslangic, hizmet, periyot: t(r[12]),
      miktar: miktar ?? 1, birim_fiyat: bf ?? 0, toplam: toplam ?? (miktar ?? 1) * (bf ?? 0),
      sira: i + 1, kaynak_satir: i + 1,
    });
  });
  v.yil = yil;

  /* ── Teklif Mektubu ── */
  const tm = sayfa(wb, 'Teklif Mektubu');
  const tmHucre = (etiket, sutun) => {        // etiketin bulunduğu satırdaki değer
    for (const r of tm) {
      const idx = r.findIndex(c => t(c) === etiket);
      if (idx >= 0) return r[sutun ?? idx + 1];
    }
    return null;
  };
  const musteriUnvan = (() => {
    const r = tm.find(x => t(x[3]) === 'Firma / Ünvan:');
    return r ? t(r[4]) : null;
  })();
  const yuzde = (etiketBas) => {
    const r = tm.find(x => (t(x[3]) || '').startsWith(etiketBas));
    return r && typeof r[4] === 'number' ? r[4] : null;
  };
  const kalemBas = tm.findIndex(r => t(r[0]) === 'No' && t(r[1]) && t(r[1]).startsWith('Hizmet'));
  const kalemler = [];
  if (kalemBas >= 0) {
    for (let i = kalemBas + 1; i < tm.length; i++) {
      const r = tm[i];
      if (typeof r[0] !== 'number') break;
      if (!t(r[1])) continue;                 // boş kalem satırı
      kalemler.push({ sira: r[0], aciklama: t(r[1]), miktar: sayi(r[2]) ?? 1, birim_fiyat: sayi(r[3]) ?? 0 });
    }
  }
  v.teklif = {
    teklif_no: t(tmHucre('Teklif No:')),
    duzenleme_tarihi: tarihStr(tmHucre('Düzenleme Tarihi:')),
    gecerlilik_tarihi: tarihStr(tmHucre('Geçerlilik Tarihi:')),
    durum: t(tmHucre('Teklif Durumu:')),
    musteri_unvan: musteriUnvan,
    iskonto_orani: yuzde('İskonto') ?? 0,
    kdv_orani: yuzde('Hesaplanan KDV') ?? 0.20,
    para_birimi: t(tmHucre('Para Birimi:')),
    odeme_sekli: t(tmHucre('Fatura / Ödeme Şekli:')),
    gecerlilik_notu: t(tmHucre('Fiyat Geçerlilik Notu:')),
    not_metni: t(tmHucre('Not:')),
    kalemler,
  };
  v.sartlar = [];
  tm.forEach(r => {
    const m = (t(r[0]) || '').match(/^(\d+)\.\s*(.+?):?$/);
    if (m && t(r[1])) v.sartlar.push({ sira: +m[1], baslik: m[2].replace(/:$/, ''), metin: t(r[1]) });
  });

  return v;
}

/** Tablonun Pano formülleriyle (yalnızca 2–800. satırlar, metin tutarlar hariç) aynı hesabı yapar */
function tabloMantigiylaPano(hareketler) {
  const s = { ALACAK: 0, 'GELİR': 0, 'BORÇ': 0, 'GİDER': 0 };
  hareketler.filter(h => h.kaynak_satir <= 800 && h._sayisal).forEach(h => { s[h.islem_turu] += h.tutar; });
  return s;
}
function tumVeriPano(hareketler) {
  const s = { ALACAK: 0, 'GELİR': 0, 'BORÇ': 0, 'GİDER': 0 };
  hareketler.forEach(h => { s[h.islem_turu] += h.tutar; });
  return s;
}

function ozet(v) {
  const r2 = (n) => Math.round(n * 100) / 100;
  console.table({
    'Firma bilgisi':          v.firma.length,
    'Müşteri':                v.musteriler.length,
    'Cari hareket':           v.hareketler.length,
    '  └ tarihsiz':           v.tarihsiz.length,
    '  └ tutarı metin olarak girilmiş': v.metinTutar.adet,
    'Atlanan hareket satırı': v.atlanan.length,
    'Hizmet kataloğu satırı': v.katalog.length,
    [`${v.yil} firma hizmet satırı`]: v.firmaHizmetleri.length,
    'Teklif kalemi':          v.teklif.kalemler.length,
    'Teklif şartı':           v.sartlar.length,
  });

  const tablo = tabloMantigiylaPano(v.hareketler);
  const tum = tumVeriPano(v.hareketler);
  const p = v.panoTablo;
  console.log('\nPano mutabakatı (tablodaki değer | tablo formülüyle yeniden hesap | tüm veriyle):');
  [['Giden faturalar (Alacaklarım)', 'ALACAK'], ['Bankaya gelen (Gelirlerim)', 'GELİR'],
   ['Gelen faturalar (Borçlarım)', 'BORÇ'], ['Bankadan giden (Giderlerim)', 'GİDER']].forEach(([etiket, tur]) => {
    const tv = p[etiket];
    const ok = tv !== undefined && Math.abs(tv - tablo[tur]) < 0.005 ? '✓' : '✗';
    console.log(`  ${ok} ${etiket.padEnd(32)} ${String(tv).padStart(14)} | ${String(r2(tablo[tur])).padStart(14)} | ${String(r2(tum[tur])).padStart(14)}`);
  });

  const aylikFark = [];
  const gruplar = {};
  v.firmaHizmetleri.forEach(h => {
    gruplar[h.firma] = gruplar[h.firma] || 0;
    if (h.periyot === 'Aylık') gruplar[h.firma] += h.toplam;
  });
  for (const [f, tv] of Object.entries(v.tabloAylik)) {
    if (Math.abs((gruplar[f] || 0) - tv) > 0.005) aylikFark.push(`${f}: tablo ${tv} / hesap ${gruplar[f] || 0}`);
  }
  if (aylikFark.length) console.log('\nAylık fatura bedeli tabloyla farklı olan firmalar:\n  ' + aylikFark.join('\n  '));

  if (v.atlanan.length) {
    console.log('\nAktarılmayan hareket satırları:');
    v.atlanan.forEach(a => console.log(`  satır ${a.satir}: ${a.neden} | ${a.aciklama ?? ''} | ${a.tutar}`));
  }
  if (v.tarihsiz.length) console.log('\nTarihsiz aktarılan hareket satırları:', v.tarihsiz.join(', '));
  if (v.uyarilar.length) console.log('\nUyarılar:\n  ' + v.uyarilar.join('\n  '));
  console.log(`\nMüşteriler "İlgili Kişi" sütununda ${v.sablonKisiSayisi} satır "ŞABLON" yer tutucusu → boş bırakıldı`);
}

async function yaz(v, yeniden) {
  const pool = new Pool({
    host: process.env.DB_HOST, port: process.env.DB_PORT, database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  });
  const c = await pool.connect();
  try {
    await c.query(fs.readFileSync(path.join(__dirname, 'migrations', '010_muhasebe.sql'), 'utf8'));
    console.log('\n✓ Migration 010 uygulandı');

    const { rows: [{ n }] } = await c.query('SELECT count(*)::int AS n FROM muh_hareketler');
    if (n > 0 && !yeniden) {
      console.log(`muh_hareketler zaten ${n} kayıt içeriyor; aktarım yapılmadı. Yeniden aktarmak için --yeniden ekleyin (programdaki değişiklikler silinir).`);
      return;
    }

    await c.query('BEGIN');
    await c.query(`TRUNCATE muh_teklif_kalemleri, muh_teklifler, muh_teklif_sartlari, muh_firma_hizmetleri,
                   muh_hizmet_katalogu, muh_hareketler, muh_musteriler, muh_firma_bilgisi RESTART IDENTITY CASCADE`);

    for (const f of v.firma) {
      await c.query('INSERT INTO muh_firma_bilgisi (anahtar, etiket, deger, sira) VALUES ($1,$2,$3,$4)',
        [f.anahtar, f.etiket, f.deger, f.sira]);
    }
    for (const m of v.musteriler) {
      await c.query(`INSERT INTO muh_musteriler (unvan, vergi_no, adres, ilgili_kisi, iletisim, proje_referans, kaynak_satir)
                     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [m.unvan, m.vergi_no, m.adres, m.ilgili_kisi, m.iletisim, m.proje_referans, m.kaynak_satir]);
    }
    for (const h of v.hareketler) {
      await c.query(`INSERT INTO muh_hareketler (tarih, cari, islem_turu, belge_no, aciklama, tutar, kaynak_satir)
                     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [h.tarih, h.cari, h.islem_turu, h.belge_no, h.aciklama, h.tutar, h.kaynak_satir]);
    }
    for (const k of v.katalog) {
      await c.query(`INSERT INTO muh_hizmet_katalogu (sira, ad, fiyat, periyot, secilebilir, secili) VALUES ($1,$2,$3,$4,$5,$6)`,
        [k.sira, k.ad, k.fiyat, k.periyot, k.secilebilir, k.secili]);
    }
    for (const h of v.firmaHizmetleri) {
      await c.query(`INSERT INTO muh_firma_hizmetleri (yil, firma, birim, baslangic, hizmet, periyot, miktar, birim_fiyat, toplam, sira, kaynak_satir)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [h.yil, h.firma, h.birim, h.baslangic, h.hizmet, h.periyot, h.miktar, h.birim_fiyat, h.toplam, h.sira, h.kaynak_satir]);
    }
    for (const s of v.sartlar) {
      await c.query('INSERT INTO muh_teklif_sartlari (sira, baslik, metin) VALUES ($1,$2,$3)', [s.sira, s.baslik, s.metin]);
    }
    if (v.teklif.teklif_no) {
      const tk = v.teklif;
      const { rows: [m] } = await c.query('SELECT id FROM muh_musteriler WHERE unvan = $1', [tk.musteri_unvan]);
      const { rows: [yeni] } = await c.query(
        `INSERT INTO muh_teklifler (teklif_no, duzenleme_tarihi, gecerlilik_tarihi, durum, musteri_id, iskonto_orani, kdv_orani,
                                    para_birimi, odeme_sekli, gecerlilik_notu, not_metni)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [tk.teklif_no, tk.duzenleme_tarihi, tk.gecerlilik_tarihi, tk.durum || 'Onay Bekliyor', m ? m.id : null,
         tk.iskonto_orani, tk.kdv_orani, tk.para_birimi, tk.odeme_sekli, tk.gecerlilik_notu, tk.not_metni]);
      for (const k of tk.kalemler) {
        await c.query('INSERT INTO muh_teklif_kalemleri (teklif_id, sira, aciklama, miktar, birim_fiyat) VALUES ($1,$2,$3,$4,$5)',
          [yeni.id, k.sira, k.aciklama, k.miktar, k.birim_fiyat]);
      }
      if (!m) console.warn(`⚠ Teklifteki müşteri "${tk.musteri_unvan}" Müşteriler listesinde yok; teklif müşterisiz kaydedildi`);
    }
    await c.query('COMMIT');
    console.log('✓ E-tablo verisi aktarıldı');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

async function run() {
  const xlsxYolu = process.argv[2];
  if (!xlsxYolu || !fs.existsSync(xlsxYolu)) {
    console.error('Kullanım: node src/db/migrate10.js <xlsx-yolu> [--dry | --yeniden]');
    process.exit(1);
  }
  const v = ayristir(xlsxYolu);
  ozet(v);
  if (process.argv.includes('--dry')) return console.log('\n(--dry: veritabanına yazılmadı)');
  await yaz(v, process.argv.includes('--yeniden'));
}

if (require.main === module) {
  run().catch(e => { console.error('Migration 010 hatası:', e.message || e); process.exit(1); });
}

module.exports = { ayristir };
