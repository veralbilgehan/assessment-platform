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
  ikSablonIndir: async () => {
    const r = await client.get(B + '/ik-sablon', { responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.data);
    a.download = 'personel-maliyet-sablon.xlsx';
    a.click();
    URL.revokeObjectURL(a.href);
  },
};
