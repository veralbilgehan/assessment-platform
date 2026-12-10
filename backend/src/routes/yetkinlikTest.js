/**
 * Beceri & Yetkinlik Ölçüm Testi (bym_* tabloları — Excel matrisi)
 *
 * GET  /api/yetkinlik-test/secenekler          — seçim tablosu verisi (sektör, alt sektör/fonksiyon, yetkinlikler, seviyeler)
 * POST /api/yetkinlik-test/uret                — test üret (SSE): kitapçık + cevap anahtarı/rubrik, test_projeleri'ne kaydeder
 * GET  /api/yetkinlik-test/konfig/:projeId     — üretilmiş testin konfigürasyonu, kitapçık ve rubrik metni
 * GET  /api/yetkinlik-test/oturum/:id/harita   — adayın cevaplarından A–E yetkinlik haritası
 */
const { Router } = require('express');
const Anthropic  = require('@anthropic-ai/sdk');
const pool       = require('../db/pool');
const { optionalAuth } = require('../middleware/auth');

const router = Router();
const MODEL  = process.env.YETKINLIK_TEST_MODEL || 'claude-opus-5-5';
const getClient = () => new Anthropic({ apiKey: (process.env.ANTHROPIC_API_KEY || '').replace(/^﻿/, '').trim() });

const ANA_SEKTORLER = [
  'Denizcilik', 'Havacılık', 'İnşaat', 'Enerji', 'Otomotiv', 'Sağlık', 'Gıda',
  'Tekstil & Deri', 'Metal & Makine', 'Bilişim & Medya', 'Tarım & Hayvancılık', 'Finans & Hizmetler',
];
const KATEGORI_SIRASI = ['Bilişsel Yetkinlikler', 'Teknik Yetkinlikler', 'Temel Yetkinlikler', 'Yönetsel Yetkinlikler'];
const SEVIYE_HEDEF = {
  'A-B': 'A–B (Giriş / Yetiştirilmek Üzere)',
  C:     'C (Yetkin / Uzman — Beklenen Standart)',
  D:     'D (İleri Düzey / Kıdemli)',
  E:     'E (Usta / Stratejik Lider)',
};
const FORMATLAR = {
  cok_secmeli: { ad: 'Çoktan Seçmeli (Senaryo Bazlı)', tip: 'cok_secmeli' },
  sjt:         { ad: 'Durumsal Yargı Testi (SJT)',      tip: 'cok_secmeli' },
  vaka:        { ad: 'Açık Uçlu Vaka Analizi',          tip: 'acik_uclu' },
  mulakat:     { ad: 'Davranışsal Mülakat Soruları',    tip: 'acik_uclu' },
};
const HARFLER = ['A', 'B', 'C', 'D', 'E'];
const trKucuk = (s) => (s || '').toLocaleLowerCase('tr-TR');

/* ─── Yardımcılar ───────────────────────────────────────── */
function karistir(dizi) {
  const a = [...dizi];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatDagilimi(formatlar, toplam) {
  const f = formatlar.length ? formatlar : ['cok_secmeli'];
  const taban = Math.floor(toplam / f.length);
  let artan = toplam - taban * f.length;
  return f.map(k => ({ format: k, adet: taban + (artan-- > 0 ? 1 : 0) })).filter(x => x.adet > 0);
}

/** Testin ne ürettiğini anlatan ad (kime yönelik olduğunu değil). */
function otomatikAd(k) {
  const tum = [...Object.values(k.yetkinlikler || {}).flat()];
  if (k.mesleki) tum.push('Mesleki Beceriler');
  if (k.operasyonel) tum.push('Operasyonel Beceriler');
  const olcum = tum.length <= 3 ? tum.join(', ') : `${tum.slice(0, 3).join(', ')} +${tum.length - 3}`;
  const formatAd = (k.formatlar || []).map(f => ({ cok_secmeli: 'Senaryo ÇS', sjt: 'SJT', vaka: 'Vaka', mulakat: 'Mülakat' }[f])).join('/');
  const alan = [k.sektor, k.fonksiyon || k.alt_sektor].filter(Boolean).join(' · ');
  return `${olcum || 'Yetkinlik'} Ölçümü — ${alan} — Seviye ${k.hedef_seviye} — ${k.soru_sayisi} ${formatAd} Soru`;
}

function sseYaz(res, veri) { res.write(`data: ${JSON.stringify(veri)}\n\n`); }

function jsonAyikla(metin) {
  const temiz = metin.replace(/```json\s*|```/g, '');
  const bas = temiz.indexOf('{'), son = temiz.lastIndexOf('}');
  if (bas < 0 || son < 0) throw new Error('Model çıktısında JSON bulunamadı');
  return JSON.parse(temiz.slice(bas, son + 1));
}

const gostergeMetni = (r) =>
  HARFLER.map(h => `    ${h}: ${r['seviye_' + h.toLowerCase()] || 'bilgi bulunamadı'}`).join('\n');

/* ─── GET /secenekler ───────────────────────────────────── */
router.get('/secenekler', optionalAuth, async (req, res, next) => {
  try {
    const [{ rows: yet }, { rows: prof }, { rows: matris }, { rows: sev }] = await Promise.all([
      pool.query('SELECT kategori, yetkinlik, tanim FROM bym_genel_yetkinlikler ORDER BY id'),
      pool.query(`SELECT ana_sektor, alt_sektor, fonksiyon,
                         COUNT(*) FILTER (WHERE kategori='Mesleki Yetkinlikler')     AS mesleki,
                         COUNT(*) FILTER (WHERE kategori='Operasyonel Yetkinlikler') AS operasyonel
                  FROM bym_sektor_profilleri GROUP BY 1,2,3 ORDER BY 1,2,3`),
      pool.query(`SELECT DISTINCT sektor, alt_sektor, fonksiyon FROM bym_beceri_matrisi
                  WHERE beceri_adi IS NOT NULL ORDER BY 1,2,3`),
      pool.query('SELECT * FROM bym_seviye_olcegi ORDER BY seviye_no'),
    ]);

    const kategoriler = KATEGORI_SIRASI.map(k => ({
      kategori: k, yetkinlikler: yet.filter(y => y.kategori === k).map(y => ({ ad: y.yetkinlik, tanim: y.tanim })),
    }));

    const sektorler = ANA_SEKTORLER.map(ad => {
      const kelimeler = ad.split('&').map(s => trKucuk(s.trim()));
      return {
        ad,
        profiller: prof.filter(p => p.ana_sektor === ad).map(p => ({
          alt_sektor: p.alt_sektor, fonksiyon: p.fonksiyon, kaynak: 'sektor_sayfasi',
          mesleki: +p.mesleki, operasyonel: +p.operasyonel,
        })),
        // BECERI MATRISI'ndeki ilişkili alt sektör/fonksiyonlar (sektör adında anahtar kelime geçenler)
        matris: matris.filter(m => kelimeler.some(k => trKucuk(m.sektor).includes(k)))
          .map(m => ({ sektor: m.sektor, alt_sektor: m.alt_sektor, fonksiyon: m.fonksiyon, kaynak: 'beceri_matrisi' })),
      };
    });

    res.json({ sektorler, kategoriler, seviyeler: sev, formatlar: FORMATLAR, hedef_seviyeler: SEVIYE_HEDEF });
  } catch (err) { next(err); }
});

/* ─── Kaynak verisini topla (A–E göstergeleri) ─────────── */
async function kaynakTopla(k) {
  const secilen = Object.entries(k.yetkinlikler || {}).flatMap(([kat, list]) => list.map(y => ({ kat, y })));
  const genel = [];
  const eksik = [];
  if (secilen.length) {
    const { rows } = await pool.query(
      `SELECT * FROM bym_genel_yetkinlikler WHERE (kategori, yetkinlik) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
      [secilen.map(s => s.kat), secilen.map(s => s.y)]
    );
    for (const s of secilen) {
      const r = rows.find(x => x.kategori === s.kat && x.yetkinlik === s.y);
      if (r) genel.push(r); else eksik.push(`${s.kat} / ${s.y}`);
    }
  }

  const mesleki = [];
  const katlar = [k.mesleki && 'Mesleki Yetkinlikler', k.operasyonel && 'Operasyonel Yetkinlikler'].filter(Boolean);
  if (katlar.length) {
    const { rows: sp } = await pool.query(
      `SELECT kategori, yetkinlik, tanim, seviye_a, seviye_b, seviye_c, seviye_d, seviye_e, alt_sektor, fonksiyon
       FROM bym_sektor_profilleri
       WHERE ana_sektor=$1 AND kategori = ANY($2)
         AND ($3::text IS NULL OR alt_sektor=$3) AND ($4::text IS NULL OR fonksiyon=$4)`,
      [k.sektor, katlar, k.alt_sektor || null, k.fonksiyon || null]
    );
    mesleki.push(...sp);
    if (k.mesleki) {
      const { rows: bm } = await pool.query(
        `SELECT 'Mesleki Yetkinlikler' AS kategori, beceri_adi AS yetkinlik, tanim,
                seviye_a, seviye_b, seviye_c, seviye_d, seviye_e, alt_sektor, fonksiyon
         FROM bym_beceri_matrisi
         WHERE beceri_adi IS NOT NULL
           AND ($1::text IS NULL OR alt_sektor=$1) AND ($2::text IS NULL OR fonksiyon=$2)
           AND ($1::text IS NOT NULL OR $2::text IS NOT NULL)`,
        [k.alt_sektor || null, k.fonksiyon || null]
      );
      for (const r of bm) if (!mesleki.some(m => m.yetkinlik === r.yetkinlik)) mesleki.push(r);
    }
    if (!mesleki.length) eksik.push(`${k.sektor}${k.alt_sektor ? ' / ' + k.alt_sektor : ''}${k.fonksiyon ? ' / ' + k.fonksiyon : ''} için mesleki/operasyonel beceri`);
  }
  return { genel, mesleki, eksik };
}

/* ─── Prompt (kullanıcı şablonu + matristen A–E göstergeleri) ─ */
function promptOlustur(k, kaynak, dagilim) {
  const kat = (ad) => (k.yetkinlikler?.[ad] || []).join(', ') || '—';
  const meslekiAdlar = kaynak.mesleki.map(m => m.yetkinlik);
  const ozel = (k.ozel_beceri || '').trim();

  const veriBlok = [...kaynak.genel, ...kaynak.mesleki].map((r, i) =>
    `[${i + 1}] Kategori: ${r.kategori} | Yetkinlik: ${r.yetkinlik}\n    Tanım: ${r.tanim || 'bilgi bulunamadı'}\n${gostergeMetni(r)}`
  ).join('\n\n');

  const formatSatir = dagilim.map(d => `${d.adet} adet ${FORMATLAR[d.format].ad} (format kodu: "${d.format}")`).join(' + ');

  return `Sen kıdemli bir İnsan Kaynakları Değerlendirme Uzmanı ve Ölçme-Değerlendirme Tasarımcısısın.
Aşağıda seçilen sektör, rol, hedef seviye ve yetkinliklere göre, kişinin süreç içindeki gerçek davranışlarını ve teknik yeterliliğini ölçecek profesyonel bir değerlendirme testi hazırla.

### 1. DEĞERLENDİRME KAPSAMI
- **Ana Sektör / Alt Sektör:** ${k.sektor} / ${k.alt_sektor || '—'}
- **Fonksiyon / Pozisyon:** ${k.fonksiyon || '—'}${k.pozisyon ? ' / ' + k.pozisyon : ''}
- **Hedef Yetkinlik Düzeyi:** ${SEVIYE_HEDEF[k.hedef_seviye] || k.hedef_seviye}
- **Soru Formatı ve Sayısı:** ${formatSatir} (toplam ${k.soru_sayisi})

### 2. SEÇİLEN YETKİNLİK VE BECERİLER
- **Bilişsel Yetkinlikler:** ${kat('Bilişsel Yetkinlikler')}
- **Teknik Yetkinlikler:** ${kat('Teknik Yetkinlikler')}
- **Temel Yetkinlikler:** ${kat('Temel Yetkinlikler')}
- **Yönetsel Yetkinlikler:** ${kat('Yönetsel Yetkinlikler')}
- **Mesleki / Operasyonel Beceriler:** ${[...meslekiAdlar, ozel && `Özel: ${ozel}`].filter(Boolean).join(', ') || '—'}

### 3. TEST TASARIM KURALLARI
1. **Gerçekçi İş Senaryoları:** Ezber bilgi yerine, kişinin ilgili alt sektörde sahada veya süreç yönetiminde karşılaşacağı gerçekçi kriz, karar alma ve uygulama durumlarını kurgula.
2. **A–E Davranış Göstergeleriyle Uyum:** Çoktan seçmeli/SJT sorularda tam 5 seçenek yaz; her seçenek matristeki bir davranış düzeyine (A: Çok Yetersiz, B: Yetersiz, C: Beklenen, D: Yeterli/İleri, E: Usta/Lider) karşılık gelsin ve her düzey bir kez kullanılsın. Seçenekler net çeldiricilerle kurgulansın; seviye adı seçenek metninde geçmesin.
3. **Etiketleme:** Her soruda hangi Kategori ve Yetkinliği ölçtüğünü "kategori" ve "yetkinlik" alanlarına yaz. Yetkinlik adlarını aşağıdaki kaynak listesinden birebir kullan.
4. **Kaynağa bağlılık:** Seviye ayrımlarını yalnızca aşağıdaki KAYNAK MATRİS göstergelerine dayandır. Göstergesi "bilgi bulunamadı" olan bir düzey için gösterge uydurma; o yetkinlikte soru yazma.
5. Seçilen her yetkinlik en az bir soruyla ölçülsün; soru sayısı yetkinliklere dengeli dağıtılsın. Hedef seviye ${k.hedef_seviye} için senaryoların karmaşıklığını buna göre ayarla.
6. Türkçe yaz.

### KAYNAK MATRİS (Excel veri tabanından, A–E davranış göstergeleri)
${veriBlok || '— (seçili yetkinlik yok)'}

### ÇIKTI FORMATI — yalnızca geçerli JSON döndür, başka metin yazma:
{
  "sorular": [
    {
      "format": "cok_secmeli | sjt | vaka | mulakat",
      "kategori": "…", "yetkinlik": "…",
      "soru_metni": "Senaryo + soru kökü",
      "secenekler": [ {"seviye":"A","metin":"…"}, {"seviye":"B","metin":"…"}, {"seviye":"C","metin":"…"}, {"seviye":"D","metin":"…"}, {"seviye":"E","metin":"…"} ],
      "gerekce": "İdeal cevabın (E) neden ideal olduğu ve diğer seçeneklerin neden daha düşük düzeyde kaldığı",
      "ideal_cevap": "Açık uçlu/mülakat için ideal cevabın ana unsurları (çoktan seçmelide boş bırak)",
      "rubrik": {"A":"…","B":"…","C":"…","D":"…","E":"…"}
    }
  ]
}
- "secenekler" yalnızca cok_secmeli ve sjt formatında doldurulur; vaka ve mulakat için [] olur ve "rubrik" A–E puanlama kriterleriyle doldurulur.
- Toplam tam olarak ${k.soru_sayisi} soru üret.`;
}

/* ─── Markdown çıktıları (kitapçık + cevap anahtarı/rubrik) ─ */
function kitapcikMd(ad, k, sorular) {
  const satirlar = [`# Sınav Kitapçığı`, `**${ad}**`, '',
    `Sektör: ${k.sektor}${k.alt_sektor ? ' / ' + k.alt_sektor : ''}${k.fonksiyon ? ' — ' + k.fonksiyon : ''}  `,
    `Soru sayısı: ${sorular.length}`, '',
    'Her çoktan seçmeli soruda size en uygun **tek** seçeneği işaretleyin. Açık uçlu sorularda yaklaşımınızı adım adım yazın.', ''];
  sorular.forEach((s, i) => {
    satirlar.push(`### Soru ${i + 1}`, `*${s.kategori} — ${s.yetkinlik}*`, '', s.soru_metni, '');
    if (s.secenekler?.length) s.secenekler.forEach(o => satirlar.push(`- **${o.harf})** ${o.metin}`));
    else satirlar.push('_Cevap alanı:_', '', '………………………………………………………………………………', '');
    satirlar.push('');
  });
  return satirlar.join('\n');
}

function rubrikMd(ad, sorular, seviyeler) {
  const s = [`# Değerlendirici İçin Cevap Anahtarı ve Puanlama Rubriği`, `**${ad}**`, ''];
  sorular.forEach((q, i) => {
    s.push(`### Soru ${i + 1} — ${q.kategori} / ${q.yetkinlik}`);
    if (q.secenekler?.length) {
      const ideal = q.secenekler.find(o => o.seviye === 'E');
      s.push(`**İdeal cevap:** ${ideal?.harf || '—'}  `,
        `**Seçenek → seviye:** ${q.secenekler.map(o => `${o.harf}→${o.seviye}`).join(', ')}  `);
    } else if (q.ideal_cevap) {
      s.push(`**İdeal cevabın unsurları:** ${q.ideal_cevap}  `);
    }
    if (q.gerekce) s.push(`**Gerekçe:** ${q.gerekce}  `);
    if (q.rubrik && Object.keys(q.rubrik).length && !q.secenekler?.length) {
      s.push('', '| Seviye | Puanlama kriteri |', '|---|---|');
      HARFLER.forEach(h => s.push(`| ${h} | ${(q.rubrik[h] || 'bilgi bulunamadı').replace(/\|/g, '/')} |`));
    }
    s.push('');
  });
  s.push('## Toplam Puana Göre A–E Yetkinlik Haritası',
    'Her cevap, karşılık geldiği seviyenin puanını alır; yetkinlik/kategori puanı ilgili soruların ortalamasıdır (Excel "Seviye ve Puan" sayfası).', '',
    '| Seviye | Ad | Soru puanı | Ortalama puan bandı |', '|---|---|---|---|');
  seviyeler.forEach((v, i) => {
    const ust = seviyeler[i + 1] ? seviyeler[i + 1].bant_alt - 1 : 100;
    s.push(`| ${v.seviye} | ${v.ad_beceri} | ${v.puan ?? 'bilgi bulunamadı'} | ${v.bant_alt ?? '?'}–${ust} |`);
  });
  return s.join('\n');
}

/* ─── POST /uret (SSE) ──────────────────────────────────── */
router.post('/uret', optionalAuth, async (req, res, next) => {
  const k = req.body || {};
  if (!ANA_SEKTORLER.includes(k.sektor)) return res.status(400).json({ hata: 'Ana sektör seçin' });
  if (!SEVIYE_HEDEF[k.hedef_seviye])   return res.status(400).json({ hata: 'Hedef seviye seçin' });
  const formatlar = (k.formatlar || []).filter(f => FORMATLAR[f]);
  if (!formatlar.length) return res.status(400).json({ hata: 'En az bir soru formatı seçin' });
  const soruSayisi = Math.min(60, Math.max(5, parseInt(k.soru_sayisi) || 20));
  const toplamYet = Object.values(k.yetkinlikler || {}).flat().length;
  if (!toplamYet && !k.mesleki && !k.operasyonel && !(k.ozel_beceri || '').trim())
    return res.status(400).json({ hata: 'En az bir yetkinlik veya beceri seçin' });
  const konfig = { ...k, formatlar, soru_sayisi: soruSayisi };

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (_) {} }, 20000);

  try {
    sseYaz(res, { tip: 'durum', mesaj: 'Matristen A–E davranış göstergeleri alınıyor…' });
    const kaynak = await kaynakTopla(konfig);
    if (kaynak.eksik.length) sseYaz(res, { tip: 'uyari', mesaj: `bilgi bulunamadı: ${kaynak.eksik.join('; ')}` });
    if (!kaynak.genel.length && !kaynak.mesleki.length && !(k.ozel_beceri || '').trim()) {
      sseYaz(res, { tip: 'hata', mesaj: 'Seçimlere karşılık gelen gösterge bulunamadı; test üretilmedi.' });
      return;   // finally bloğu akışı kapatır
    }

    const dagilim = formatDagilimi(formatlar, soruSayisi);
    const prompt  = promptOlustur(konfig, kaynak, dagilim);
    sseYaz(res, { tip: 'durum', mesaj: `${soruSayisi} soru üretiliyor (${dagilim.map(d => `${d.adet} ${FORMATLAR[d.format].ad}`).join(', ')})…` });

    const stream = getClient().messages.stream({
      model: MODEL, max_tokens: 32000, messages: [{ role: 'user', content: prompt }],
    });
    let metin = '', son = 0;
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        metin += ev.delta.text;
        if (metin.length - son >= 400) { son = metin.length; sseYaz(res, { tip: 'ilerleme', karakter: metin.length }); }
      }
    }

    const cikti = jsonAyikla(metin);
    const seviyeler = (await pool.query('SELECT * FROM bym_seviye_olcegi ORDER BY seviye_no')).rows;

    // Seçenekleri karıştır: harf (A–E) ≠ seviye (A–E); eşleme yalnızca anahtarda
    const sorular = (cikti.sorular || []).slice(0, soruSayisi).map(q => {
      const fmt = FORMATLAR[q.format] ? q.format : formatlar[0];
      const cs  = FORMATLAR[fmt].tip === 'cok_secmeli';
      const secenekler = cs
        ? karistir((q.secenekler || []).filter(o => HARFLER.includes(o.seviye))).map((o, i) => ({ harf: HARFLER[i], metin: o.metin, seviye: o.seviye }))
        : [];
      return { ...q, format: fmt, secenekler };
    });
    if (!sorular.length) throw new Error('Model soru döndürmedi');

    const ad = (k.ad || '').trim() || otomatikAd(konfig);
    const tipler = [...new Set(sorular.map(s => FORMATLAR[s.format].tip))];

    const db = await pool.connect();
    let projeId;
    try {
      await db.query('BEGIN');
      const { rows: [p] } = await db.query(
        `INSERT INTO test_projeleri (ad, soru_sayisi, zorluk, sure_dakika, kaynak_modu, dokuman_oran, havuz_oran, ai_oran, durum, soru_tipi, olusturan_id)
         VALUES ($1,$2,'karisik',$3,'ai',0,0,100,'hazir',$4,$5) RETURNING id`,
        [ad, sorular.length, parseInt(k.sure_dakika) || Math.max(20, sorular.length * 2), tipler.length === 1 ? tipler[0] : 'karma', req.user?.id || null]
      );
      projeId = p.id;
      for (let i = 0; i < sorular.length; i++) {
        const q = sorular[i];
        const cs = q.secenekler.length > 0;
        await db.query(
          `INSERT INTO test_sorulari (proje_id, sira_no, soru_metni, soru_tipi, secenekler, dogru_cevap, aciklama, kaynak, zorluk, puan_degeri,
                                      secenek_seviyeleri, kategori, yetkinlik)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'ai','orta',1,$8,$9,$10)`,
          [projeId, i + 1, q.soru_metni, FORMATLAR[q.format].tip,
           JSON.stringify(q.secenekler.map(o => ({ harf: o.harf, metin: o.metin }))),
           cs ? q.secenekler.find(o => o.seviye === 'E')?.harf || null : (q.ideal_cevap || null),
           q.gerekce || null,
           cs ? JSON.stringify(Object.fromEntries(q.secenekler.map(o => [o.harf, o.seviye]))) : (q.rubrik ? JSON.stringify({ rubrik: q.rubrik }) : null),
           q.kategori || null, q.yetkinlik || null]
        );
      }
      const kitapcik = kitapcikMd(ad, konfig, sorular);
      const rubrik   = rubrikMd(ad, sorular, seviyeler);
      await db.query(
        `INSERT INTO bym_test_konfig (proje_id, konfig, kitapcik_md, rubrik_md, ham_cikti) VALUES ($1,$2,$3,$4,$5)`,
        [projeId, JSON.stringify({ ...konfig, ad, dagilim, eksik: kaynak.eksik, model: MODEL }), kitapcik, rubrik, JSON.stringify(sorular)]
      );
      await db.query('COMMIT');
      sseYaz(res, { tip: 'bitti', projeId, ad, soru_sayisi: sorular.length, kitapcik, rubrik });
    } catch (e) {
      await db.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { db.release(); }
  } catch (err) {
    if (!res.writableEnded) sseYaz(res, { tip: 'hata', mesaj: err.message });
  } finally {
    clearInterval(ping);
    if (!res.writableEnded) { res.write('data: [DONE]\n\n'); res.end(); }
  }
});

/* ─── GET /konfig/:projeId ──────────────────────────────── */
router.get('/konfig/:projeId', optionalAuth, async (req, res, next) => {
  try {
    const { rows: [r] } = await pool.query(
      'SELECT konfig, kitapcik_md, rubrik_md, olusturma FROM bym_test_konfig WHERE proje_id=$1 ORDER BY id DESC LIMIT 1',
      [req.params.projeId]
    );
    if (!r) return res.status(404).json({ hata: 'Bu proje için yetkinlik testi konfigürasyonu yok' });
    res.json(r);
  } catch (err) { next(err); }
});

/* ─── GET /oturum/:id/harita — A–E yetkinlik haritası ──── */
router.get('/oturum/:id/harita', optionalAuth, async (req, res, next) => {
  try {
    const { rows: sev } = await pool.query('SELECT * FROM bym_seviye_olcegi ORDER BY seviye_no');
    const { rows } = await pool.query(
      `SELECT ts.kategori, ts.yetkinlik, ts.secenek_seviyeleri, tc.verilen_cevap
       FROM test_cevaplari tc JOIN test_sorulari ts ON ts.id = tc.soru_id
       WHERE tc.oturum_id=$1 AND ts.secenek_seviyeleri IS NOT NULL AND ts.secenek_seviyeleri ? 'A'`,
      [req.params.id]
    );
    const puanOf = Object.fromEntries(sev.map(s => [s.seviye, s.puan]));
    const bant = (p) => [...sev].reverse().find(s => p >= s.bant_alt) || sev[0];
    const grup = {};
    for (const r of rows) {
      const seviye = r.secenek_seviyeleri[(r.verilen_cevap || '').trim().toUpperCase()];
      if (!seviye) continue;
      const key = `${r.kategori}||${r.yetkinlik}`;
      (grup[key] ||= { kategori: r.kategori, yetkinlik: r.yetkinlik, puanlar: [] }).puanlar.push(puanOf[seviye]);
    }
    const yetkinlikler = Object.values(grup).map(g => {
      const ort = g.puanlar.reduce((a, b) => a + b, 0) / g.puanlar.length;
      const b = bant(ort);
      return { kategori: g.kategori, yetkinlik: g.yetkinlik, soru: g.puanlar.length, ortalama: +ort.toFixed(1), seviye: b.seviye, seviye_adi: b.ad_beceri };
    });
    const genelOrt = yetkinlikler.length ? yetkinlikler.reduce((a, y) => a + y.ortalama, 0) / yetkinlikler.length : null;
    res.json({
      yetkinlikler,
      genel: genelOrt === null ? null : { ortalama: +genelOrt.toFixed(1), seviye: bant(genelOrt).seviye, seviye_adi: bant(genelOrt).ad_beceri },
      not: 'Açık uçlu/mülakat soruları rubrikle değerlendirici tarafından puanlanır; haritaya yalnızca seçenekli sorular dahildir.',
    });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports._test = { otomatikAd, formatDagilimi, promptOlustur, kitapcikMd, rubrikMd };
