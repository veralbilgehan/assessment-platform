/**
 * Migration 015: Humanius aktarımı (pm_aktarim_eslesmeleri, pm_aktarim_gunlugu)
 *   node src/db/migrate15.js
 * Tekrar çalıştırılabilir; var olan kayıtlara dokunmaz.
 */
require('dotenv').config({ override: true });
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     process.env.DB_PORT,
  database: process.env.DB_NAME,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function run() {
  const client = await pool.connect();
  try {
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations', '015_pm_humanius.sql'), 'utf8'));
    console.log('✓ Migration 015 uygulandı (Humanius aktarımı)');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => {
  console.error('Migration 015 hatası:', e);
  process.exit(1);
});
