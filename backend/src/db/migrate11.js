/**
 * Migration 011–013: Personel maliyeti (pm_personel, pm_varliklar, pm_parametreler; 012 kademeyi serbest metin yapar; 013 2016–2025 yasal parametreleri)
 *   node src/db/migrate11.js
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
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations', '011_personel_maliyet.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations', '012_pm_kademe_serbest.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(__dirname, 'migrations', '013_pm_gecmis_parametreler.sql'), 'utf8'));
    console.log('✓ Migration 011–013 uygulandı (personel maliyeti tabloları)');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => {
  console.error('Migration 011 hatası:', e);
  process.exit(1);
});
