import client from './client.js';

const B = '/api/muhasebe';
const al  = (url, params) => client.get(B + url, { params }).then(r => r.data);
const gon = (url, body)   => client.post(B + url, body).then(r => r.data);
const kyt = (url, body)   => client.put(B + url, body).then(r => r.data);
const sil = (url)         => client.delete(B + url).then(r => r.data);

export const muh = {
  pano:            (yil)       => al('/pano', { yil }),
  firma:           ()          => al('/firma'),
  firmaKaydet:     (d)         => kyt('/firma', d),

  musteriler:      ()          => al('/musteriler'),
  musteriEkle:     (d)         => gon('/musteriler', d),
  musteriKaydet:   (id, d)     => kyt(`/musteriler/${id}`, d),
  musteriSil:      (id)        => sil(`/musteriler/${id}`),
  cariler:         ()          => al('/cariler'),

  hareketler:      (p)         => al('/hareketler', p),
  hareketEkle:     (d)         => gon('/hareketler', d),
  hareketKaydet:   (id, d)     => kyt(`/hareketler/${id}`, d),
  hareketSil:      (id)        => sil(`/hareketler/${id}`),

  ozet:            ()          => al('/ozet'),
  ekstre:          (cari, yil) => al('/ekstre', { cari, yil }),

  katalog:         ()          => al('/katalog'),
  katalogEkle:     (d)         => gon('/katalog', d),
  katalogKaydet:   (id, d)     => kyt(`/katalog/${id}`, d),
  katalogSil:      (id)        => sil(`/katalog/${id}`),

  firmaHizmetleri: (yil)       => al('/firma-hizmetleri', { yil }),
  firmaHizmetEkle: (d)         => gon('/firma-hizmetleri', d),
  firmaHizmetKaydet:(id, d)    => kyt(`/firma-hizmetleri/${id}`, d),
  firmaHizmetSil:  (id)        => sil(`/firma-hizmetleri/${id}`),

  teklifler:       ()          => al('/teklifler'),
  teklif:          (id)        => al(`/teklifler/${id}`),
  teklifYeniNo:    ()          => al('/teklifler/yeni-no'),
  teklifEkle:      (d)         => gon('/teklifler', d),
  teklifKaydet:    (id, d)     => kyt(`/teklifler/${id}`, d),
  teklifSil:       (id)        => sil(`/teklifler/${id}`),
  teklifSartlari:  ()          => al('/teklif-sartlari'),
};

export const hataMesaji = (e) => e?.response?.data?.hata || e?.message || 'İşlem tamamlanamadı';
