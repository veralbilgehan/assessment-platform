-- 014: Personel maliyeti ve gelir katkısı analizi
--   Personel kartları (pm_personel) maliyetin kaynağıdır. Kartlarda olmayan bilgiler — dönemin puantajı
--   (kullanılan izin, rapor, fiili fazla mesai), ödenen primler, departman cirosu, genel giderler — analiz
--   başına "girdiler" içinde tutulur: Excel'den aktarılır ya da soru-cevap formuyla girilir.
--   Bir alanın değeri yoksa soru sorulur; "bilinmiyor" yanıtı raporda "bilgi bulunamadı" olarak yazılır.
CREATE TABLE IF NOT EXISTS pm_katki_analizleri (
  id          SERIAL PRIMARY KEY,
  ad          TEXT NOT NULL,
  sirket      TEXT,
  baslangic   DATE NOT NULL,
  bitis       DATE NOT NULL,
  girdiler    JSONB NOT NULL DEFAULT '{}'::jsonb,
  olusturma   TIMESTAMPTZ NOT NULL DEFAULT now(),
  guncelleme  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (bitis >= baslangic)
);
