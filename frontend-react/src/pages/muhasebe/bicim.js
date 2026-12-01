/* Biçimlendirme yardımcıları ve sabitler */
const TL = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 2 });
const SAYI = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

export const tl = (n) => TL.format(Number(n) || 0);
export const sayi = (n) => SAYI.format(Number(n) || 0);
export const tarihTR = (s) => (s ? s.split('-').reverse().join('.') : '—');
export const bugun = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const gunEkle = (s, gun) => {
  const d = new Date(s + 'T00:00:00');
  d.setDate(d.getDate() + gun);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const TURLER = [
  { kod: 'ALACAK', ad: 'Giden fatura',  aciklama: 'Müşteriye kesilen fatura (alacağım)' },
  { kod: 'GELİR',  ad: 'Tahsilat',      aciklama: 'Bankaya gelen ödeme (gelirim)' },
  { kod: 'BORÇ',   ad: 'Gelen fatura',  aciklama: 'Bana kesilen fatura (borcum)' },
  { kod: 'GİDER',  ad: 'Ödeme',         aciklama: 'Bankadan giden ödeme (giderim)' },
];

export const MUKERRER = [
  { seviye: 1, renk: '#f9a8d4', ad: 'Pembe — birebir aynı satırlar' },
  { seviye: 2, renk: '#fde047', ad: 'Sarı — tutarı aynı olanlar' },
  { seviye: 3, renk: '#86efac', ad: 'Yeşil — açıklaması aynı olanlar' },
  { seviye: 4, renk: '#93c5fd', ad: 'Mavi — cari ünvanı aynı olanlar' },
];
