/**
 * Migration 014: Personel maliyeti ve gelir katkısı analizi (pm_katki_analizleri)
 *   node src/db/migrate14.js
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
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations', '014_pm_katki.sql'), 'utf8'));
    console.log('✓ Migration 014 uygulandı (gelir katkısı analizi)');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => {
  console.error('Migration 014 hatası:', e);
  process.exit(1);
});
