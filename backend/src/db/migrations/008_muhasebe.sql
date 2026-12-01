-- 008: BigSafer Muhasebe (bigsafer-sheets Google E-Tablosundan)
-- Sayfa karşılıkları:
--   Pano                    → muh_firma_bilgisi (+ /api/muhasebe/pano hesapları)
--   Müşteriler              → muh_musteriler
--   Hareketler              → muh_hareketler (Borç/Alacak sütunları muh_hareketler_v görünümünde hesaplanır)
--   Özet / Ekstre           → API'de hesaplanır (kayıt tutulmaz)
--   Uygulama Fiyat Tablosu  → muh_hizmet_katalogu (sol blok) + muh_firma_hizmetleri (2027 firmalar bloğu)
--   Teklif Mektubu          → muh_teklifler + muh_teklif_kalemleri + muh_teklif_sartlari
--   Sayfa4 (renk kuralları) → API'de mükerrer kontrolü olarak hesaplanır

CREATE TABLE IF NOT EXISTS muh_firma_bilgisi (
  anahtar  TEXT PRIMARY KEY,
  etiket   TEXT NOT NULL,
  deger    TEXT,
  sira     INT  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS muh_musteriler (
  id              SERIAL PRIMARY KEY,
  unvan           TEXT NOT NULL UNIQUE,
  vergi_no        TEXT,
  adres           TEXT,
  ilgili_kisi     TEXT,
  iletisim        TEXT,
  proje_referans  TEXT,
  kaynak_satir    INT,
  olusturma       TIMESTAMPTZ NOT NULL DEFAULT now(),
  guncelleme      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS muh_hareketler (
  id            SERIAL PRIMARY KEY,
  tarih         DATE,                         -- tabloda tarihsiz satır bulunduğu için boş olabilir
  cari          TEXT NOT NULL,
  islem_turu    TEXT NOT NULL CHECK (islem_turu IN ('ALACAK','GELİR','BORÇ','GİDER')),
  belge_no      TEXT,
  aciklama      TEXT,
  tutar         NUMERIC(14,2) NOT NULL,       -- tabloda iade/düzeltme için eksi tutarlar var
  kaynak_satir  INT,
  olusturma     TIMESTAMPTZ NOT NULL DEFAULT now(),
  guncelleme    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_muh_hareketler_cari  ON muh_hareketler (cari);
CREATE INDEX IF NOT EXISTS ix_muh_hareketler_tarih ON muh_hareketler (tarih);

-- Tablodaki formüller:  Borç  = IF(OR(C="ALACAK",C="GİDER"),F,0)
--                       Alacak= IF(OR(C="GELİR",C="BORÇ"),F,0)
CREATE OR REPLACE VIEW muh_hareketler_v AS
SELECT h.*,
       CASE WHEN h.islem_turu IN ('ALACAK','GİDER') THEN h.tutar ELSE 0 END AS borc,
       CASE WHEN h.islem_turu IN ('GELİR','BORÇ')   THEN h.tutar ELSE 0 END AS alacak
FROM muh_hareketler h;

CREATE TABLE IF NOT EXISTS muh_hizmet_katalogu (
  id         SERIAL PRIMARY KEY,
  sira       INT NOT NULL,
  ad         TEXT NOT NULL,
  fiyat      NUMERIC(14,2),
  periyot    TEXT,               -- Adet / Aylık / Yıllık
  secilebilir BOOLEAN NOT NULL DEFAULT TRUE,   -- tabloda onay kutusu olan satırlar
  secili     BOOLEAN NOT NULL DEFAULT FALSE    -- "Onay" sütunu
);

CREATE TABLE IF NOT EXISTS muh_firma_hizmetleri (
  id           SERIAL PRIMARY KEY,
  yil          INT  NOT NULL,
  firma        TEXT NOT NULL,     -- grup başlığı (ör. HIZEL OTOMOTİV)
  birim        TEXT,              -- alt birim (ör. HIZEL SİGORTA, Balıkesir)
  baslangic    DATE,
  hizmet       TEXT NOT NULL,
  periyot      TEXT,              -- Aylık / Yıllık
  miktar       NUMERIC(12,2) NOT NULL DEFAULT 1,
  birim_fiyat  NUMERIC(14,2) NOT NULL DEFAULT 0,
  toplam       NUMERIC(14,2) NOT NULL DEFAULT 0,
  sira         INT NOT NULL DEFAULT 0,
  kaynak_satir INT
);
CREATE INDEX IF NOT EXISTS ix_muh_firma_hizmetleri_firma ON muh_firma_hizmetleri (yil, firma);

CREATE TABLE IF NOT EXISTS muh_teklifler (
  id                 SERIAL PRIMARY KEY,
  teklif_no          TEXT NOT NULL UNIQUE,
  duzenleme_tarihi   DATE NOT NULL DEFAULT CURRENT_DATE,
  gecerlilik_tarihi  DATE,
  durum              TEXT NOT NULL DEFAULT 'Onay Bekliyor',
  musteri_id         INT REFERENCES muh_musteriler(id) ON DELETE SET NULL,
  iskonto_orani      NUMERIC(6,4) NOT NULL DEFAULT 0,
  kdv_orani          NUMERIC(6,4) NOT NULL DEFAULT 0.20,
  para_birimi        TEXT,
  odeme_sekli        TEXT,
  gecerlilik_notu    TEXT,
  not_metni          TEXT,
  olusturma          TIMESTAMPTZ NOT NULL DEFAULT now(),
  guncelleme         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS muh_teklif_kalemleri (
  id           SERIAL PRIMARY KEY,
  teklif_id    INT NOT NULL REFERENCES muh_teklifler(id) ON DELETE CASCADE,
  sira         INT NOT NULL DEFAULT 0,
  aciklama     TEXT NOT NULL,
  periyot      TEXT,
  miktar       NUMERIC(12,2) NOT NULL DEFAULT 1,
  birim_fiyat  NUMERIC(14,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS muh_teklif_sartlari (
  sira    INT PRIMARY KEY,
  baslik  TEXT NOT NULL,
  metin   TEXT NOT NULL
);
