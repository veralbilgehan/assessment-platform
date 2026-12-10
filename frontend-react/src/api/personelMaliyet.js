import client from './client.js';

const B = '/api/personel-maliyet';

/** Blob yanıtlı istek: hata gövdesi de blob gelir, { hata } metnini çıkarır ki hataMesaji çalışsın */
async function blobIstek(fn) {
  try {
    return await fn();
  } catch (e) {
    const govde = e?.response?.data;
    if (govde instanceof Blob) {
      try { e.response.data = JSON.parse(await govde.text()); } catch { /* metin değil */ }
    }
    throw e;
  }
}
function indir(blob, ad) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ad;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const pm = {
  personel:       ()        => client.get(B + '/personel').then(r => r.data),
  personelEkle:   (d)       => client.post(B + '/personel', d).then(r => r.data),
  personelKaydet: (id, d)   => client.put(`${B}/personel/${id}`, d).then(r => r.data),
  personelSil:    (id)      => client.delete(`${B}/personel/${id}`).then(r => r.data),

  parametreler:    ()       => client.get(B + '/parametreler').then(r => r.data),
  parametreKaydet: (d)      => client.put(B + '/parametreler', d).then(r => r.data),
  parametreSil:    (p)      => client.delete(B + '/parametreler', { params: p }).then(r => r.data),

  hesapla:        (d)       => client.post(B + '/hesapla', d).then(r => r.data),

  /** Kayıtlı verilerle tüm dönemlerin Excel raporu: { secim, hesap_tarihi, ucret_artis_yuzde, tavan_artis_yuzde } */
  raporIndir: async (d) => {
    const r = await blobIstek(() => client.post(B + '/rapor', d, { responseType: 'blob' }));
    indir(r.data, `personel-maliyet-raporu-${d.hesap_tarihi}.xlsx`);
  },

  /**
   * Değerleme ve denetim raporu (.zip: Word raporu + Excel eki).
   * istek: { kaynak: 'kayitli'|'dosya', sirket, hazirlayan, hesap_tarihi, ucret_artis_yuzde, tavan_artis_yuzde, duzenlemeler, cikarilanlar, planli }
   * dosya: kaynak 'dosya' ise İK programı Excel/CSV dosyası
   */
  degerlemeRaporu: async ({ istek, dosya }) => {
    const f = new FormData();
    f.append('istek', JSON.stringify(istek));
    if (dosya) f.append('dosya', dosya);
    const r = await blobIstek(() => client.post(B + '/degerleme-raporu', f, { responseType: 'blob', headers: { 'Content-Type': 'multipart/form-data' } }));
    indir(r.data, `personel-maliyeti-degerleme-${istek.hesap_tarihi}.zip`);
  },

  /** İK dosyası: kaydet=false → önizleme, true → aktar */
  ikAktar: (dosya, kaydet) => {
    const f = new FormData();
    f.append('dosya', dosya);
    f.append('kaydet', kaydet ? '1' : '0');
    return client.post(B + '/ik-aktar', f, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data);
  },
  /* ── Gelir katkısı analizi ── */
  katkiListe:     ()        => client.get(B + '/katki').then(r => r.data),
  katkiGetir:     (id)      => client.get(`${B}/katki/${id}`).then(r => r.data),
  katkiOlustur:   (d)       => client.post(B + '/katki', d).then(r => r.data),
  katkiKaydet:    (id, d)   => client.put(`${B}/katki/${id}`, d).then(r => r.data),
  katkiSil:       (id)      => client.delete(`${B}/katki/${id}`).then(r => r.data),
  /** yanitlar: [{ yol: [...], deger }] — deger 'bilinmiyor' ya da null (yanıtı sil) olabilir */
  katkiYanitla:   (id, yanitlar) => client.put(`${B}/katki/${id}/yanitlar`, { yanitlar }).then(r => r.data),
  katkiHesapla:   (id)      => client.post(`${B}/katki/${id}/hesapla`).then(r => r.data),
  /** Puantaj / bordro dökümü: kaydet=false → önizleme, true → analize yaz */
  katkiPuantaj: (id, dosya, kaydet) => {
    const f = new FormData();
    f.append('dosya', dosya);
    f.append('kaydet', kaydet ? '1' : '0');
    return client.post(`${B}/katki/${id}/puantaj`, f, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data);
  },
  katkiSablonIndir: async (a) => {
    const r = await blobIstek(() => client.get(`${B}/katki/${a.id}/puantaj-sablon`, { responseType: 'blob' }));
    indir(r.data, `katki-kisi-verisi-${a.baslangic}-${a.bitis}.xlsx`);
  },
  katkiRaporIndir: async (a, hazirlayan) => {
    const r = await blobIstek(() => client.post(`${B}/katki/${a.id}/rapor`, { hazirlayan }, { responseType: 'blob' }));
    indir(r.data, `personel-maliyet-katki-raporu-${a.baslangic}-${a.bitis}.docx`);
  },

  /* ── Humanius aktarımı ── */
  humaniusTanimlar: ()      => client.get(B + '/humanius/tanimlar').then(r => r.data),
  humaniusGunluk:   (analizId) => client.get(B + '/humanius/gunluk', { params: { analiz_id: analizId || undefined } }).then(r => r.data),
  /** d: { dosya, analiz_id?, sayfa?, eslesme? } — kaydet=false → önizleme */
  humaniusAktar: (tur, d, kaydet) => {
    const f = new FormData();
    f.append('dosya', d.dosya);
    if (d.analiz_id) f.append('analiz_id', String(d.analiz_id));
    if (d.sayfa) f.append('sayfa', d.sayfa);
    if (d.eslesme) f.append('eslesme', JSON.stringify(d.eslesme));
    return client.post(`${B}/humanius/${tur}/${kaydet ? 'kaydet' : 'onizle'}`, f, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data);
  },
  humaniusGeriAl: (tur, analizId) => client.delete(`${B}/humanius/${tur}/donem/${analizId}`).then(r => r.data),
  humaniusSablonIndir: async (tur) => {
    const r = await blobIstek(() => client.get(`${B}/humanius/${tur}/sablon`, { responseType: 'blob' }));
    indir(r.data, `humanius-${tur}-sablon.xlsx`);
  },
  /** tur: 'kisa' | 'ayrintili' → Word raporu */
  humaniusRaporIndir: async (a, tur, hazirlayan) => {
    const r = await blobIstek(() => client.post(`${B}/humanius/rapor/${a.id}`, { tur, hazirlayan }, { responseType: 'blob' }));
    indir(r.data, `personel-maliyeti-${tur === 'kisa' ? 'ozet' : 'ayrintili'}-${a.baslangic}-${a.bitis}.docx`);
  },

  ikSablonIndir: async () => {
    const r = await client.get(B + '/ik-sablon', { responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.data);
    a.download = 'personel-maliyet-sablon.xlsx';
    a.click();
    URL.revokeObjectURL(a.href);
  },
};
