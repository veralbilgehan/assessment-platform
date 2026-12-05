import client from './client.js';

const B = '/api/personel-maliyet';

export const pm = {
  personel:       ()        => client.get(B + '/personel').then(r => r.data),
  personelEkle:   (d)       => client.post(B + '/personel', d).then(r => r.data),
  personelKaydet: (id, d)   => client.put(`${B}/personel/${id}`, d).then(r => r.data),
  personelSil:    (id)      => client.delete(`${B}/personel/${id}`).then(r => r.data),

  parametreler:    ()       => client.get(B + '/parametreler').then(r => r.data),
  parametreKaydet: (d)      => client.put(B + '/parametreler', d).then(r => r.data),
  parametreSil:    (p)      => client.delete(B + '/parametreler', { params: p }).then(r => r.data),

  hesapla:        (d)       => client.post(B + '/hesapla', d).then(r => r.data),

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
