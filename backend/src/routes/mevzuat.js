/**
 * Mevzuat Takip — Mevzuat ve Düzenleyici Kurum Takip Rotaları
 * 
 * GET  /api/mevzuat          — Mevzuat kayıtlarını listele, ara, filtrele
 * POST /api/mevzuat/tetikle  — Belirli bir tarih için mevzuat topla/simüle et
 * POST /api/mevzuat/whatsapp — Günlük bülteni WhatsApp formatında al/gönder
 */
const { Router } = require('express');
const pool = require('../db/pool');
const { optionalAuth } = require('../middleware/auth');
const { collectForDate, formatWhatsAppSummary, searchMemoryDb } = require('../services/mevzuatService');

const router = Router();

/* ─── Mevzuat Listeleme / Arama / Filtreleme ─────────── */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { tarih, kaynak, q = '' } = req.query;

    let queryStr = `
      SELECT id, kaynak, kategori, baslik, ozet, detay_url, tarih::TEXT AS tarih
      FROM mevzuat_takip
      WHERE 1=1
    `;
    const params = [];

    // If there is a search term, search globally (across dates)
    if (q) {
      params.push(`%${q}%`);
      queryStr += ` AND (baslik ILIKE $${params.length} OR ozet ILIKE $${params.length} OR kaynak ILIKE $${params.length})`;
    }

    // Filter by date (if specified or if no search query)
    if (tarih) {
      params.push(tarih);
      queryStr += ` AND tarih = $${params.length}`;
    } else if (!q) {
      // Default to today if no parameters at all
      const localNow = new Date();
      const tzOffset = localNow.getTimezoneOffset() * 60000;
      const todayStr = new Date(localNow.getTime() - tzOffset).toISOString().split('T')[0];
      params.push(todayStr);
      queryStr += ` AND tarih = $${params.length}`;
    }

    // Filter by source (kaynak)
    if (kaynak) {
      params.push(kaynak);
      queryStr += ` AND kaynak = $${params.length}`;
    }

    queryStr += ' ORDER BY kaynak ASC, id ASC';

    try {
      const { rows } = await pool.query(queryStr, params);
      res.json(rows);
    } catch (dbErr) {
      console.warn('[routes/mevzuat] Veritabanı sorgusu başarısız, in-memory cache sorgulanıyor:', dbErr.message);
      const results = searchMemoryDb(q, tarih, kaynak);
      res.json(results);
    }
  } catch (err) {
    next(err);
  }
});

/* ─── Belirli Bir Gün İçin Mevzuat Topla / Tetikle ───────── */
router.post('/tetikle', optionalAuth, async (req, res, next) => {
  try {
    const { date } = req.body;
    if (!date) {
      return res.status(400).json({ hata: 'Tarih (date) parametresi zorunludur. Format: YYYY-MM-DD' });
    }

    const items = await collectForDate(date);
    res.json({
      durum: 'ok',
      mesaj: `${date} tarihi için mevzuat toplandı.`,
      adet: items.length,
      veriler: items
    });
  } catch (err) {
    next(err);
  }
});

/* ─── WhatsApp Bülten Gönder / Simüle Et ─────────────── */
router.post('/whatsapp', optionalAuth, async (req, res, next) => {
  try {
    const { date, telefon } = req.body;
    if (!date) {
      return res.status(400).json({ hata: 'Tarih (date) parametresi zorunludur.' });
    }

    // 1. Get or generate data for this date
    const items = await collectForDate(date);

    // 2. Format bülten text
    const summaryText = formatWhatsAppSummary(date, items);

    // 3. Twilio Integration (if configured)
    let twilioGonderildi = false;
    let twilioSid = null;

    if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM && telefon) {
      try {
        const twilio = require('twilio');
        const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
        
        const message = await client.messages.create({
          body: summaryText,
          from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
          to: `whatsapp:${telefon}`
        });
        
        twilioGonderildi = true;
        twilioSid = message.sid;
      } catch (tErr) {
        console.error('Twilio WhatsApp gönderim hatası:', tErr);
      }
    }

    res.json({
      durum: 'ok',
      tarih: date,
      telefon: telefon || 'Belirtilmedi',
      mesaj_metni: summaryText,
      twilio_gonderildi: twilioGonderildi,
      twilio_sid: twilioSid,
      simulasyon_modu: !twilioGonderildi
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
