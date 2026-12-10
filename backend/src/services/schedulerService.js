const { collectForDate } = require('./mevzuatService');

/**
 * Calculates the milliseconds until the next 08:00 AM.
 */
function getMsUntil8AM() {
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    8, 0, 0, 0 // 08:00:00.000
  );

  // If it's already past 08:00 today, set target to 08:00 tomorrow
  if (now.getTime() >= target.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
}

let dailyTimer = null;

/**
 * Starts the daily scheduler to run every morning at 08:00.
 */
function startScheduler() {
  if (dailyTimer) {
    clearTimeout(dailyTimer);
  }

  const runDailyJob = async () => {
    try {
      // Get current date string in TR local timezone format: YYYY-MM-DD
      // Note: Date.toISOString() returns UTC, we need local date
      const localNow = new Date();
      const tzOffset = localNow.getTimezoneOffset() * 60000; // offset in ms
      const localISODate = new Date(localNow.getTime() - tzOffset).toISOString().split('T')[0];

      console.log(`[Scheduler] Sabah 08:00 Mevzuat Takip işi başlatıldı. Tarih: ${localISODate}`);
      await collectForDate(localISODate);
      console.log(`[Scheduler] Sabah 08:00 Mevzuat Takip işi tamamlandı.`);
    } catch (err) {
      console.error('[Scheduler] Hata oluştu:', err);
    } finally {
      // Schedule the next run
      scheduleNextRun();
    }
  };

  const scheduleNextRun = () => {
    const msUntilNextRun = getMsUntil8AM();
    const hours = (msUntilNextRun / 3600000).toFixed(2);
    console.log(`[Scheduler] Mevzuat Takip bir sonraki çalıştırma planlandı: ${hours} saat sonra (Sabah 08:00).`);
    dailyTimer = setTimeout(runDailyJob, msUntilNextRun);
  };

  scheduleNextRun();
}

module.exports = {
  startScheduler
};
