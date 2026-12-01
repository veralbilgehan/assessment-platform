/**
 * Yönetici hesabının şifresini ADMIN_PASS ortam değişkeninden ayarlar.
 *
 *   node src/db/yonetici-sifre.js
 *
 * - ADMIN_EMAIL (varsayılan admin@sirket.com) hesabı yoksa oluşturur, varsa şifresini günceller,
 *   rolünü admin ve hesabı aktif yapar.
 * - ADMIN_PASS en az 12 karakter olmalıdır; koda gömülü varsayılan şifre yoktur.
 * Paketlenmiş kurulumda uygulama her açılışta bunu çalıştırır; yönetici şifresinin tek kaynağı .env'dir.
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

async function run() {
  const eposta = (process.env.ADMIN_EMAIL || 'admin@sirket.com').toLowerCase().trim();
  const sifre = process.env.ADMIN_PASS;
  if (!sifre || sifre.length < 12) {
    console.error('Yönetici şifresi ayarlanamadı: ADMIN_PASS en az 12 karakter olmalıdır (.env).');
    process.exit(1);
  }

  const pool = new Pool({
    host: process.env.DB_HOST, port: process.env.DB_PORT, database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  });
  try {
    const hash = await bcrypt.hash(sifre, 12);
    const { rows: [k] } = await pool.query(
      `INSERT INTO kullanicilar (eposta, sifre_hash, ad, rol, aktif)
       VALUES ($1, $2, 'Sistem Yöneticisi', 'admin', TRUE)
       ON CONFLICT (eposta) DO UPDATE SET sifre_hash = EXCLUDED.sifre_hash, rol = 'admin', aktif = TRUE
       RETURNING (xmax = 0) AS yeni`,
      [eposta, hash]);
    console.log(k.yeni ? `✓ Yönetici oluşturuldu: ${eposta}` : `✓ Yönetici şifresi .env'den ayarlandı: ${eposta}`);
  } finally {
    await pool.end();
  }
}

run().catch(e => { console.error('Yönetici şifresi ayarlanamadı:', e.message); process.exit(1); });
