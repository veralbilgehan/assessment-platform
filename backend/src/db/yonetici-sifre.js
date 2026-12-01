/**
 * Yönetici hesabını hazırlar (uygulama her açılışta çalıştırır).
 *
 *   node src/db/yonetici-sifre.js
 *
 * Giriş yalnızca giriş koduyla yapıldığından (POST /api/auth/kod-giris) yönetici hesabının bilinen bir
 * şifresi olması gerekmez:
 * - ADMIN_EMAIL (varsayılan admin@sirket.com) hesabı yoksa oluşturulur; rolü admin, durumu aktif yapılır.
 * - Şifre her açılışta rastgele, kimsenin bilmediği bir değere ayarlanır. Böylece veritabanında eskiden
 *   kalmış (ör. varsayılan) bir şifre varsa geçersiz olur.
 * - ADMIN_PASS (en az 12 karakter) tanımlıysa rastgele yerine o kullanılır.
 */
require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

async function run() {
  const eposta = (process.env.ADMIN_EMAIL || 'admin@sirket.com').toLowerCase().trim();
  const verilen = process.env.ADMIN_PASS;
  if (verilen && verilen.length < 12) {
    console.error('ADMIN_PASS en az 12 karakter olmalıdır (.env). Boş bırakırsanız rastgele şifre kullanılır.');
    process.exit(1);
  }
  const sifre = verilen || crypto.randomBytes(32).toString('base64url');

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
    console.log(k.yeni ? `✓ Yönetici hesabı oluşturuldu: ${eposta}` : `✓ Yönetici hesabı hazır: ${eposta}`);
  } finally {
    await pool.end();
  }
}

run().catch(e => { console.error('Yönetici hesabı hazırlanamadı:', e.message); process.exit(1); });
