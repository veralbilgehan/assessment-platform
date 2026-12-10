-- Migration 015: Humanius aktarımı — kaydedilen sütun eşleştirmeleri ve aktarım günlüğü
-- Tekrar çalıştırılabilir.

-- Döküm türü başına kullanıcının seçtiği sütun eşleştirmesi: { "sadelestirilmisbaslik": "alan" | "_yok" }
CREATE TABLE IF NOT EXISTS pm_aktarim_eslesmeleri (
  tur         TEXT PRIMARY KEY,
  eslesme     JSONB NOT NULL DEFAULT '{}'::jsonb,
  guncelleme  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Her aktarımın özeti (kişisel veri içermez: yalnız sayılar ve alan adları)
CREATE TABLE IF NOT EXISTS pm_aktarim_gunlugu (
  id          SERIAL PRIMARY KEY,
  tur         TEXT NOT NULL,
  dosya_adi   TEXT,
  analiz_id   INTEGER REFERENCES pm_katki_analizleri(id) ON DELETE CASCADE,
  ozet        JSONB NOT NULL DEFAULT '{}'::jsonb,
  kullanici_id INTEGER,
  tarih       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pm_aktarim_gunlugu_analiz ON pm_aktarim_gunlugu (analiz_id, tarih DESC);

-- Humanius personel listesindeki görev / pozisyon (raporda kişi tablosunda gösterilir)
ALTER TABLE pm_personel ADD COLUMN IF NOT EXISTS pozisyon TEXT;
