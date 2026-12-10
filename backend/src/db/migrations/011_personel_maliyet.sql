-- 011: Personel maliyeti hesaplama
--   pm_personel     → İK programından aktarılan ya da elle girilen personel kartları
--   pm_varliklar    → personele zimmetli demirbaşlar (amortisman için)
--   pm_parametreler → yasal oran ve tutarlar; geçerlilik başlangıcına göre (ör. kıdem tavanı yılda iki kez değişir)

CREATE TABLE IF NOT EXISTS pm_personel (
  id                      SERIAL PRIMARY KEY,
  sicil_no                TEXT UNIQUE,
  ad_soyad                TEXT NOT NULL,
  departman               TEXT,
  yaka                    TEXT CHECK (yaka IN ('mavi','beyaz')),
  kademe                  TEXT CHECK (kademe IN ('personel','uzman','yonetici','mudur_yardimcisi','mudur',
                                                 'direktor','genel_mudur_yardimcisi','genel_mudur')),
  ise_giris               DATE NOT NULL,
  cikis                   DATE,
  dogum_tarihi            DATE,                          -- 18 yaş altı / 50 yaş üstü izin kuralı için
  brut_ucret              NUMERIC(14,2) NOT NULL,        -- aylık brüt (çıplak) ücret
  yillik_ikramiye         NUMERIC(14,2) NOT NULL DEFAULT 0,
  yemek                   NUMERIC(14,2) NOT NULL DEFAULT 0,   -- aylık işveren maliyeti
  yol                     NUMERIC(14,2) NOT NULL DEFAULT 0,
  saglik_sigortasi        NUMERIC(14,2) NOT NULL DEFAULT 0,
  bes                     NUMERIC(14,2) NOT NULL DEFAULT 0,
  diger_yan_hak           NUMERIC(14,2) NOT NULL DEFAULT 0,
  aylik_fazla_mesai_saat  NUMERIC(8,2)  NOT NULL DEFAULT 0,
  kullanilmamis_izin_gun  NUMERIC(8,2)  NOT NULL DEFAULT 0,   -- hesap tarihindeki izin bakiyesi
  kaynak                  TEXT NOT NULL DEFAULT 'elle' CHECK (kaynak IN ('elle','ik')),
  aktarim_tarihi          TIMESTAMPTZ,
  olusturma               TIMESTAMPTZ NOT NULL DEFAULT now(),
  guncelleme              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (cikis IS NULL OR cikis >= ise_giris)
);
CREATE INDEX IF NOT EXISTS ix_pm_personel_departman ON pm_personel (departman);

CREATE TABLE IF NOT EXISTS pm_varliklar (
  id                SERIAL PRIMARY KEY,
  personel_id       INT NOT NULL REFERENCES pm_personel(id) ON DELETE CASCADE,
  ad                TEXT NOT NULL,
  bedel             NUMERIC(14,2) NOT NULL,
  faydali_omur_yil  NUMERIC(6,2)  NOT NULL CHECK (faydali_omur_yil > 0),
  alim_tarihi       DATE NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pm_varliklar_personel ON pm_varliklar (personel_id);

CREATE TABLE IF NOT EXISTS pm_parametreler (
  baslangic  DATE NOT NULL,
  anahtar    TEXT NOT NULL,
  deger      NUMERIC(14,4) NOT NULL,
  kaynak     TEXT,
  PRIMARY KEY (baslangic, anahtar)
);

-- 2026 değerleri (kaynakları "kaynak" sütununda). Var olan satırlara dokunulmaz.
INSERT INTO pm_parametreler (baslangic, anahtar, deger, kaynak) VALUES
  ('2026-01-01','asgari_ucret_brut',      33030,    'Asgari Ücret Tespit Komisyonu kararı; SGK 2026/2 Genelgesi (prime esas kazanç alt sınırı)'),
  ('2026-01-01','sgk_tavan',              297270,   'SGK 2026/2 Genelgesi — asgari ücretin 9 katı (7566 sayılı Kanun, RG 19.12.2025/33112)'),
  ('2026-01-01','sgk_isveren_orani',      21.75,    '5510 s.K.: KVSK %2,25 + MYÖ %12 (7566 s.K. ile +1 puan, 01.01.2026) + GSS %7,5'),
  ('2026-01-01','issizlik_isveren_orani', 2,        '4447 s.K. m.49'),
  ('2026-01-01','sgk_tesvik_puani',       2,        'SGK 2026/1 Genelgesi — imalat dışı özel sektör 2 puan (imalat 5 puan), 2026/Aralık sonuna kadar; firma imalat dışı'),
  ('2027-01-01','sgk_tesvik_puani',       0,        'SGK 2026/1 Genelgesi — teşvik 2026/Aralık sonuna kadar; 2027 için uzatma kararı yok, 0 kabul edildi'),
  ('2026-01-01','kidem_tavani',           64948.77, 'Hazine ve Maliye Bakanlığı Mali ve Sosyal Haklar Genelgesi — 01.01–30.06.2026'),
  ('2026-07-01','kidem_tavani',           73729.87, 'Hazine ve Maliye Bakanlığı Mali ve Sosyal Haklar Genelgesi — 01.07–31.12.2026'),
  ('2026-01-01','fazla_mesai_carpani',    1.5,      '4857 s.K. m.41 — saat ücretinin %50 fazlası'),
  ('2026-01-01','aylik_calisma_saati',    225,      '4857 s.K. m.63 haftalık 45 saat; Yargıtay uygulaması 30 gün × 7,5 saat')
ON CONFLICT (baslangic, anahtar) DO NOTHING;
