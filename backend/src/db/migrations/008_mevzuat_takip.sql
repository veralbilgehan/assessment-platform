CREATE TABLE IF NOT EXISTS mevzuat_takip (
    id SERIAL PRIMARY KEY,
    kaynak VARCHAR(100) NOT NULL, -- 'Resmi Gazete', 'KVKK', 'BTK', 'EPDK', 'Rekabet Kurumu', 'BDDK', 'Yargıtay'
    kategori VARCHAR(100),       -- 'Kanun', 'Yönetmelik', 'Cumhurbaşkanı Kararı', 'Tebliğ', 'Tüzük', 'Karar', 'Duyuru', 'İçtihat'
    baslik TEXT NOT NULL,
    ozet TEXT NOT NULL,          -- AI generated summary
    detay_url TEXT,              -- Original source URL
    tarih DATE DEFAULT CURRENT_DATE,
    ekstra_veri JSONB,
    olusturulma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mevzuat_tarih ON mevzuat_takip(tarih);
CREATE INDEX IF NOT EXISTS idx_mevzuat_kaynak ON mevzuat_takip(kaynak);
