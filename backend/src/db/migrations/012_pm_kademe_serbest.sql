-- 012: Kademe serbest metin — İK programlarının kendi kademeleri (ör. "Şef / Takım Lideri", "Teknisyen")
-- olduğu gibi saklanır. Tanınan kademeler (Personel … Genel Müdür) yine kısa anahtarla tutulur.
ALTER TABLE pm_personel DROP CONSTRAINT IF EXISTS pm_personel_kademe_check;
