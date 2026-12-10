-- ================================================================
-- 009  Mesleki Beceri & Yetkinlik Matrisi (Excel: Mesleki_beceri_yetkinlik_e-tablo.xlsx)
--      Tüm tablolar "bym_" önekiyle; mevcut yetkinlikler / soru_havuzu tablolarına dokunulmaz.
-- ================================================================

-- "Seviye ve Puan" sayfası
CREATE TABLE IF NOT EXISTS bym_seviye_olcegi (
  seviye         CHAR(1) PRIMARY KEY,           -- A..E
  seviye_no      SMALLINT NOT NULL,
  ad_beceri      TEXT,                          -- BECERI MATRISI adı
  ad_yetkinlik   TEXT,                          -- yetkinlik sayfaları adı
  puan           SMALLINT,
  bant_alt       SMALLINT
);

-- "BECERI MATRISI" sayfası (sektör / alt sektör taksonomisi + mesleki beceriler)
CREATE TABLE IF NOT EXISTS bym_beceri_matrisi (
  id          SERIAL PRIMARY KEY,
  satir_no    INTEGER,                          -- Excel satır numarası
  sektor      TEXT NOT NULL,
  alt_sektor  TEXT,
  fonksiyon   TEXT,
  beceri_adi  TEXT,
  tanim       TEXT,
  seviye_a    TEXT, seviye_b TEXT, seviye_c TEXT, seviye_d TEXT, seviye_e TEXT
);
CREATE INDEX IF NOT EXISTS idx_bym_bm_sektor ON bym_beceri_matrisi(sektor, alt_sektor, fonksiyon);

-- "Sayfa2" sağ blok: 4 kategori × 10 genel yetkinlik
CREATE TABLE IF NOT EXISTS bym_genel_yetkinlikler (
  id          SERIAL PRIMARY KEY,
  kategori    TEXT NOT NULL,
  yetkinlik   TEXT NOT NULL,
  tanim       TEXT,
  seviye_a    TEXT, seviye_b TEXT, seviye_c TEXT, seviye_d TEXT, seviye_e TEXT,
  UNIQUE (kategori, yetkinlik)
);

-- "Sayfa2" sol blok: sektör / alt sektör / fonksiyon listesi
CREATE TABLE IF NOT EXISTS bym_sayfa2_fonksiyonlar (
  id          SERIAL PRIMARY KEY,
  satir_no    INTEGER,
  sektor      TEXT, alt_sektor TEXT, fonksiyon TEXT
);

-- 12 sektör sayfası: alt sektör/fonksiyona atanmış yetkinlikler
CREATE TABLE IF NOT EXISTS bym_sektor_profilleri (
  id          SERIAL PRIMARY KEY,
  ana_sektor  TEXT NOT NULL,                    -- sayfa adı (Denizcilik, Havacılık ...)
  satir_no    INTEGER,
  alt_sektor  TEXT,
  fonksiyon   TEXT,
  kategori    TEXT,
  yetkinlik   TEXT,
  tanim       TEXT,
  seviye_a    TEXT, seviye_b TEXT, seviye_c TEXT, seviye_d TEXT, seviye_e TEXT
);
CREATE INDEX IF NOT EXISTS idx_bym_sp_sektor ON bym_sektor_profilleri(ana_sektor, alt_sektor, fonksiyon);

-- "Soru Formu" + "Cevap Anahtarı"
CREATE TABLE IF NOT EXISTS bym_soru_havuzu (
  soru_id       TEXT PRIMARY KEY,               -- MB-001, SO-001, GY-01-1 ...
  sira          INTEGER,
  bolum         TEXT,
  kategori      TEXT,
  sektor        TEXT, alt_sektor TEXT, fonksiyon TEXT,
  beceri        TEXT,
  alt_gosterge  TEXT,
  tanim         TEXT,
  soru          TEXT,
  secenekler    JSONB,                          -- {"a":"...", ..., "e":"..."}
  cevap_anahtari JSONB                          -- {"a":1, ..., "e":5}  (1=A … 5=E)
);

-- "Profil Eşleştirme"
CREATE TABLE IF NOT EXISTS bym_profil_eslestirme (
  id            SERIAL PRIMARY KEY,
  sektor_sayfasi TEXT, alt_sektor TEXT, fonksiyon TEXT,
  kategori      TEXT, beceri TEXT,
  soru_idleri   TEXT[],
  notlar        TEXT
);

-- "Kılavuz"
CREATE TABLE IF NOT EXISTS bym_kilavuz (
  sira   INTEGER PRIMARY KEY,
  metin  TEXT
);

-- Üretilen yetkinlik testlerinin konfigürasyonu, kitapçık ve rubrik çıktıları
CREATE TABLE IF NOT EXISTS bym_test_konfig (
  id           SERIAL PRIMARY KEY,
  proje_id     INTEGER REFERENCES test_projeleri(id) ON DELETE CASCADE,
  konfig       JSONB NOT NULL,
  kitapcik_md  TEXT,
  rubrik_md    TEXT,
  ham_cikti    JSONB,
  olusturma    TIMESTAMP DEFAULT NOW()
);

-- Seçenek → seviye eşlemesi adaya gösterilmez; ayrı kolonda tutulur
ALTER TABLE test_sorulari ADD COLUMN IF NOT EXISTS secenek_seviyeleri JSONB;  -- {"A":"C","B":"E",...}
ALTER TABLE test_sorulari ADD COLUMN IF NOT EXISTS kategori  TEXT;
ALTER TABLE test_sorulari ADD COLUMN IF NOT EXISTS yetkinlik TEXT;
