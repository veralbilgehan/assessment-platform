/**
 * Tek kodla giriş — kodun kendisi hiçbir yerde saklanmaz, yalnızca scrypt özeti tutulur.
 *
 * Özet biçimi (.env → GIRIS_KODU_OZETI):  scrypt:<N>:<r>:<p>:<tuz_hex>:<ozet_hex>
 * İki nokta üst üste kullanılır; "$" içermediği için docker compose env_file ile güvenle taşınır.
 */
const crypto = require('crypto');

const N = 32768, R = 8, P = 1, UZUNLUK = 32;
const BELLEK = 64 * 1024 * 1024;

function ozetle(kod) {
  const tuz = crypto.randomBytes(16);
  const ozet = crypto.scryptSync(String(kod), tuz, UZUNLUK, { N, r: R, p: P, maxmem: BELLEK });
  return ['scrypt', N, R, P, tuz.toString('hex'), ozet.toString('hex')].join(':');
}

function dogrula(kod, kayitliOzet) {
  const parca = String(kayitliOzet || '').trim().split(':');
  if (parca.length !== 6 || parca[0] !== 'scrypt') return false;
  const [, n, r, p, tuzHex, ozetHex] = parca;
  const beklenen = Buffer.from(ozetHex, 'hex');
  const gelen = crypto.scryptSync(String(kod), Buffer.from(tuzHex, 'hex'), beklenen.length,
    { N: +n, r: +r, p: +p, maxmem: BELLEK });
  return beklenen.length === gelen.length && crypto.timingSafeEqual(beklenen, gelen);
}

/* Kaba kuvvet koruması: IP başına 15 dakikada en fazla 10 hatalı deneme */
const PENCERE_MS = 15 * 60 * 1000, AZAMI_HATA = 10;
const denemeler = new Map();

function engelliMi(ip) {
  const d = denemeler.get(ip);
  if (!d) return 0;
  if (Date.now() - d.ilk > PENCERE_MS) { denemeler.delete(ip); return 0; }
  return d.sayi >= AZAMI_HATA ? Math.ceil((d.ilk + PENCERE_MS - Date.now()) / 60000) : 0;
}
function hataKaydet(ip) {
  const d = denemeler.get(ip);
  if (!d || Date.now() - d.ilk > PENCERE_MS) denemeler.set(ip, { ilk: Date.now(), sayi: 1 });
  else d.sayi++;
}
function basariKaydet(ip) { denemeler.delete(ip); }

module.exports = { ozetle, dogrula, engelliMi, hataKaydet, basariKaydet };

/* Komut satırı: kodu standart girdiden okuyup özetini yazar (kod argüman olarak verilmez)
 *   echo <kod> | node src/services/girisKodu.js                                          */
if (require.main === module) {
  let girdi = '';
  process.stdin.on('data', d => { girdi += d; });
  process.stdin.on('end', () => {
    const kod = girdi.replace(/\r?\n$/, '');
    if (kod.length < 12) { console.error('Giriş kodu en az 12 karakter olmalıdır.'); process.exit(1); }
    process.stdout.write(ozetle(kod) + '\n');
  });
}
