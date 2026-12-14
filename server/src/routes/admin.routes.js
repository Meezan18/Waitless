const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { pool, withTransaction } = require('../config/db');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, conflict, notFound } = require('../utils/httpError');
const { todayInClinic, isValidDateString, CLINIC_TZ } = require('../utils/time');
const { getSnapshot } = require('../services/queueService');

router.use(requireAuth, requireRole('admin'));

const time = z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM');

const doctorSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  specialization: z.string().trim().min(2).max(100),
  room: z.string().trim().min(1).max(30),
  startTime: time.default('09:00'),
  endTime: time.default('17:00'),
  defaultMinutes: z.coerce.number().int().min(3).max(120).default(10),
  maxPerDay: z.coerce.number().int().min(1).max(500).default(40),
});

const doctorUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  room: z.string().trim().min(1).max(30).optional(),
  defaultMinutes: z.coerce.number().int().min(3).max(120).optional(),
  maxPerDay: z.coerce.number().int().min(1).max(500).optional(),
});

const dateFrom = (req) => {
  const date = req.query.date || todayInClinic();
  if (!isValidDateString(date)) throw badRequest('Invalid date');
  return date;
};

/** GET /api/admin/overview?date= — headline stats, per-doctor status, hourly throughput. */
router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const date = dateFrom(req);

    const [doctors] = await pool.query(
      `SELECT d.id, u.name, d.specialization, d.room, d.is_active AS isActive,
              d.default_consult_mins AS defaultMinutes, d.max_patients_per_day AS maxPerDay
         FROM doctors d JOIN users u ON u.id = d.user_id ORDER BY u.name`
    );

    const perDoctor = await Promise.all(
      doctors.map(async (d) => {
        const snap = await getSnapshot(d.id, date);
        return {
          ...d,
          isActive: Boolean(d.isActive),
          nowServing: snap.nowServing?.token ?? null,
          avgMinutes: snap.avgMinutes,
          longestWait: snap.waiting.at(-1)?.etaMinutes ?? 0,
          ...snap.counts,
        };
      })
    );

    // completed_at is stored in UTC; bucket by the clinic's local hour.
    const [done] = await pool.query(
      `SELECT completed_at AS completedAt FROM appointments
        WHERE queue_date = ? AND status = 'completed' AND completed_at IS NOT NULL`,
      [date]
    );
    const hourOf = new Intl.DateTimeFormat('en-GB', { timeZone: CLINIC_TZ, hour: '2-digit', hourCycle: 'h23' });
    const buckets = new Map();
    for (const { completedAt } of done) {
      const hour = Number(hourOf.format(new Date(`${completedAt.replace(' ', 'T')}Z`)));
      buckets.set(hour, (buckets.get(hour) || 0) + 1);
    }
    const hourly = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([hour, served]) => ({ hour, served }));

    const sum = (key) => perDoctor.reduce((s, d) => s + d[key], 0);
    const active = perDoctor.filter((d) => d.isActive);

    res.json({
      date,
      totals: {
        booked: sum('total'),
        waiting: sum('waiting'),
        completed: sum('completed'),
        noShow: sum('noShow'),
        cancelled: sum('cancelled'),
        activeDoctors: active.length,
        avgConsultMinutes: active.length
          ? Math.round((active.reduce((s, d) => s + d.avgMinutes, 0) / active.length) * 10) / 10
          : 0,
      },
      doctors: perDoctor,
      hourly,
    });
  })
);

/** GET /api/admin/appointments?date= */
router.get(
  '/appointments',
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      `SELECT a.id, a.token_number AS token, a.status, a.reason, a.created_at AS createdAt,
              p.name AS patientName, p.phone AS patientPhone, du.name AS doctorName, d.id AS doctorId
         FROM appointments a
         JOIN users p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
        WHERE a.queue_date = ?
        ORDER BY du.name, a.token_number`,
      [dateFrom(req)]
    );
    res.json({ appointments: rows });
  })
);

/** POST /api/admin/doctors — creates the doctor's login and profile together. */
router.post(
  '/doctors',
  validate(doctorSchema),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (b.startTime >= b.endTime) throw badRequest('Start time must be before end time');

    const [[exists]] = await pool.query('SELECT id FROM users WHERE email = ?', [b.email]);
    if (exists) throw conflict('An account with this email already exists');

    const hash = await bcrypt.hash(b.password, 10);
    const doctorId = await withTransaction(async (conn) => {
      const [user] = await conn.query(
        `INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'doctor')`,
        [b.name, b.email, b.phone || null, hash]
      );
      const [doc] = await conn.query(
        `INSERT INTO doctors (user_id, specialization, room, start_time, end_time, default_consult_mins, max_patients_per_day)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [user.insertId, b.specialization, b.room, b.startTime, b.endTime, b.defaultMinutes, b.maxPerDay]
      );
      return doc.insertId;
    });

    res.status(201).json({ id: doctorId });
  })
);

/** PATCH /api/admin/doctors/:id */
router.patch(
  '/doctors/:id',
  validate(doctorUpdateSchema),
  asyncHandler(async (req, res) => {
    const map = { isActive: 'is_active', room: 'room', defaultMinutes: 'default_consult_mins', maxPerDay: 'max_patients_per_day' };
    const entries = Object.entries(req.body).filter(([k]) => map[k]);
    if (!entries.length) throw badRequest('Nothing to update');

    const [result] = await pool.query(
      `UPDATE doctors SET ${entries.map(([k]) => `${map[k]} = ?`).join(', ')} WHERE id = ?`,
      [...entries.map(([, v]) => v), req.params.id]
    );
    if (!result.affectedRows) throw notFound('Doctor not found');
    res.json({ ok: true });
  })
);

module.exports = router;
