-- 013: Personel maliyeti — 2016–2025 yasal parametreleri
-- Tüm çalışma süresi ve dönem başı karşılık hesapları, 2026 öncesine düşen aylarda o tarihte geçerli değeri kullanır.
-- Kaynaklar:
--   Asgari ücret : ÇSGB Çalışma Genel Müdürlüğü, "Yıllar İtibarıyla Net ve Brüt Asgari Ücretler" (16 yaşını dolduranlar, brüt)
--   Kıdem tavanı : ÇSGB, "Kıdem Tazminatı Tavan Miktarları" (1980–2026)
--   SGK tavanı   : 5510 s.K. m.82 — günlük üst sınır = günlük asgari ücret (aylık/30) × kat, kuruşa yuvarlanır, × 30.
--                  2016: 6,5 kat; 6761 s.K. m.8 ile 01.01.2017'den itibaren 7,5 kat. Tutarlar SGK genelgeleriyle aynıdır
--                  (ör. 2023/I 75.060,00; 2025 SGK 2025/2 Genelgesi 195.041,40).
--   SGK işveren  : 5510 s.K. m.81 — KVSK %2 (01.09.2013'ten itibaren tek oran) + MYÖ %11 + GSS %7,5 = %20,5;
--                  7524 s.K. m.28 (RG 32620) ile KVSK %2,25 — SGK genel yazısı: 2024/Eylül döneminden itibaren.
--                  ÇSGB tablosundaki "işverene maliyet" sütunu bu oranlarla tutarlıdır (5 puan teşvik ve %2 işsizlik dahil).
INSERT INTO pm_parametreler (baslangic, anahtar, deger, kaynak) VALUES
  -- Brüt asgari ücret (aylık)
  ('2016-01-01','asgari_ucret_brut',  1647.00, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 31.12.2015/29579'),
  ('2017-01-01','asgari_ucret_brut',  1777.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 30.12.2016/29934'),
  ('2018-01-01','asgari_ucret_brut',  2029.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 30.12.2017/30286'),
  ('2019-01-01','asgari_ucret_brut',  2558.40, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 27.12.2018/30638'),
  ('2020-01-01','asgari_ucret_brut',  2943.00, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 27.12.2019/30991'),
  ('2021-01-01','asgari_ucret_brut',  3577.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 30.12.2020/31350'),
  ('2022-01-01','asgari_ucret_brut',  5004.00, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 17.12.2021/31692'),
  ('2022-07-01','asgari_ucret_brut',  6471.00, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 01.07.2022/31883'),
  ('2023-01-01','asgari_ucret_brut', 10008.00, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 29.12.2022/32058'),
  ('2023-07-01','asgari_ucret_brut', 13414.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 24.06.2023/32231'),
  ('2024-01-01','asgari_ucret_brut', 20002.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 30.12.2023/32415'),
  ('2025-01-01','asgari_ucret_brut', 26005.50, 'ÇSGB Yıllar İtibarıyla Brüt Asgari Ücretler — RG 27.12.2024/32765'),
  -- SGK prime esas kazanç üst sınırı (aylık)
  ('2016-01-01','sgk_tavan',  10705.50, '5510 s.K. m.82 — asgari ücretin 6,5 katı'),
  ('2017-01-01','sgk_tavan',  13331.40, '5510 s.K. m.82 — 7,5 kat (6761 s.K. m.8, 01.01.2017); günlük 444,38 × 30'),
  ('2018-01-01','sgk_tavan',  15221.40, '5510 s.K. m.82 — 7,5 kat; günlük 507,38 × 30'),
  ('2019-01-01','sgk_tavan',  19188.00, '5510 s.K. m.82 — 7,5 kat; günlük 639,60 × 30'),
  ('2020-01-01','sgk_tavan',  22072.50, '5510 s.K. m.82 — 7,5 kat; günlük 735,75 × 30'),
  ('2021-01-01','sgk_tavan',  26831.40, '5510 s.K. m.82 — 7,5 kat; günlük 894,38 × 30'),
  ('2022-01-01','sgk_tavan',  37530.00, '5510 s.K. m.82 — 7,5 kat; günlük 1.251,00 × 30'),
  ('2022-07-01','sgk_tavan',  48532.50, '5510 s.K. m.82 — 7,5 kat; günlük 1.617,75 × 30'),
  ('2023-01-01','sgk_tavan',  75060.00, '5510 s.K. m.82 — 7,5 kat; günlük 2.502,00 × 30'),
  ('2023-07-01','sgk_tavan', 100608.90, '5510 s.K. m.82 — 7,5 kat; günlük 3.353,63 × 30'),
  ('2024-01-01','sgk_tavan', 150018.90, '5510 s.K. m.82 — 7,5 kat; günlük 5.000,63 × 30'),
  ('2025-01-01','sgk_tavan', 195041.40, 'SGK 2025/2 Genelgesi — 7,5 kat; günlük 6.501,38 × 30'),
  -- Kıdem tazminatı tavanı (yıllık hizmet başına)
  ('2016-01-01','kidem_tavani',  4092.53, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2016'),
  ('2016-07-01','kidem_tavani',  4297.21, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2016'),
  ('2017-01-01','kidem_tavani',  4426.16, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2017'),
  ('2017-07-01','kidem_tavani',  4732.48, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2017'),
  ('2018-01-01','kidem_tavani',  5001.76, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2018'),
  ('2018-07-01','kidem_tavani',  5434.42, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2018'),
  ('2019-01-01','kidem_tavani',  6017.60, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2019'),
  ('2019-07-01','kidem_tavani',  6379.86, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2019'),
  ('2020-01-01','kidem_tavani',  6730.15, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2020'),
  ('2020-07-01','kidem_tavani',  7117.17, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2020'),
  ('2021-01-01','kidem_tavani',  7638.96, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2021'),
  ('2021-07-01','kidem_tavani',  8284.51, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2021'),
  ('2022-01-01','kidem_tavani', 10848.59, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2022'),
  ('2022-07-01','kidem_tavani', 15371.40, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2022'),
  ('2023-01-01','kidem_tavani', 19982.83, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2023'),
  ('2023-07-01','kidem_tavani', 23489.83, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2023'),
  ('2024-01-01','kidem_tavani', 35058.58, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2024'),
  ('2024-07-01','kidem_tavani', 41828.42, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2024'),
  ('2025-01-01','kidem_tavani', 46655.43, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.01–30.06.2025'),
  ('2025-07-01','kidem_tavani', 53919.68, 'ÇSGB Kıdem Tazminatı Tavan Miktarları — 01.07–31.12.2025'),
  -- Oranlar
  ('2016-01-01','sgk_isveren_orani',      20.5,  '5510 s.K. m.81: KVSK %2 (01.09.2013''ten itibaren) + MYÖ %11 + GSS %7,5'),
  ('2024-09-01','sgk_isveren_orani',      20.75, '5510 s.K. m.81: KVSK %2,25 (7524 s.K. m.28; SGK genel yazısı — 2024/Eylül döneminden itibaren) + MYÖ %11 + GSS %7,5'),
  ('2016-01-01','issizlik_isveren_orani', 2,     '4447 s.K. m.49'),
  ('2016-01-01','sgk_tesvik_puani',       0,     'Firmaya göre girilir — 5510 s.K. m.81/ı: 2025 sonuna kadar özel sektörde 5 puan; firma teşvik kullandıysa bu değeri 5 yapın'),
  ('2003-06-10','fazla_mesai_carpani',    1.5,   '4857 s.K. m.41 (RG 10.06.2003/25134) — saat ücretinin %50 fazlası'),
  ('2003-06-10','aylik_calisma_saati',    225,   '4857 s.K. m.63 haftalık 45 saat; Yargıtay uygulaması 30 gün × 7,5 saat')
ON CONFLICT (baslangic, anahtar) DO NOTHING;
