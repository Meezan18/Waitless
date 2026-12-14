const router = require('express').Router();
const { pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler, badRequest } = require('../utils/httpError');
const { todayInClinic, isValidDateString } = require('../utils/time');
const { getSnapshot } = require('../services/queueService');

/**
 * GET /api/doctors?date=YYYY-MM-DD
 * Active doctors with their live load for the date (default: today), for the booking screen.
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const date = req.query.date || todayInClinic();
    if (!isValidDateString(date)) throw badRequest('Invalid date');

    const [doctors] = await pool.query(
      `SELECT d.id, u.name, d.specialization, d.room,
              TIME_FORMAT(d.start_time, '%H:%i') AS startTime, TIME_FORMAT(d.end_time, '%H:%i') AS endTime,
              d.max_patients_per_day AS maxPerDay,
              CAST(COALESCE(tc.last_token, 0) AS UNSIGNED) AS booked
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN token_counters tc ON tc.doctor_id = d.id AND tc.queue_date = ?
        WHERE d.is_active = TRUE
        ORDER BY u.name`,
      [date]
    );

    const withLoad = await Promise.all(
      doctors.map(async (d) => {
        const snap = await getSnapshot(d.id, date);
        const booked = Number(d.booked);
        return {
          ...d,
          booked,
          spotsLeft: Math.max(d.maxPerDay - booked, 0),
          waiting: snap.counts.waiting,
          nowServing: snap.nowServing?.token ?? null,
          avgMinutes: snap.avgMinutes,
          // What a new booking would wait right now
          estimatedWait: snap.waiting.length
            ? snap.waiting[snap.waiting.length - 1].etaMinutes + Math.round(snap.avgMinutes)
            : snap.nowServing
              ? Math.round(snap.avgMinutes)
              : 0,
        };
      })
    );

    res.json({ date, doctors: withLoad });
  })
);

module.exports = router;
