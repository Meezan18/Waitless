const router = require('express').Router();
const { z } = require('zod');
const { pool } = require('../config/db');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, notFound, forbidden } = require('../utils/httpError');
const { todayInClinic } = require('../utils/time');
const queue = require('../services/queueService');

const bookSchema = z.object({
  doctorId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date'),
  reason: z.string().trim().max(255).optional(),
});

router.use(requireAuth);

/** POST /api/appointments — book and receive a token. */
router.post(
  '/',
  requireRole('patient'),
  validate(bookSchema),
  asyncHandler(async (req, res) => {
    const appointment = await queue.bookAppointment({ patientId: req.user.id, ...req.body });
    res.status(201).json({ appointment });
  })
);

/** GET /api/appointments/mine — the patient's upcoming and past appointments. */
router.get(
  '/mine',
  requireRole('patient'),
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      `SELECT a.id, a.queue_date AS date, a.token_number AS token, a.status, a.reason, a.created_at AS createdAt,
              d.id AS doctorId, u.name AS doctorName, d.specialization, d.room
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users u ON u.id = d.user_id
        WHERE a.patient_id = ?
        ORDER BY a.queue_date DESC, a.token_number DESC
        LIMIT 100`,
      [req.user.id]
    );

    const today = todayInClinic();
    res.json({
      today,
      upcoming: rows.filter((r) => r.date >= today && ['waiting', 'in_consultation'].includes(r.status)).reverse(),
      past: rows.filter((r) => r.date < today || !['waiting', 'in_consultation'].includes(r.status)),
    });
  })
);

/** GET /api/appointments/:id/track — one appointment plus its live queue snapshot. */
router.get(
  '/:id/track',
  asyncHandler(async (req, res) => {
    const [[appt]] = await pool.query(
      `SELECT id, patient_id AS patientId, doctor_id AS doctorId, queue_date AS date,
              token_number AS token, status, reason
         FROM appointments WHERE id = ?`,
      [req.params.id]
    );
    if (!appt) throw notFound('Appointment not found');
    if (req.user.role === 'patient' && appt.patientId !== req.user.id) throw forbidden();

    const snapshot = await queue.getSnapshot(appt.doctorId, appt.date);
    res.json({ appointment: appt, snapshot });
  })
);

/** PATCH /api/appointments/:id/cancel — patient (own) or admin. */
router.patch(
  '/:id/cancel',
  requireRole('patient', 'admin'),
  asyncHandler(async (req, res) => {
    await queue.cancelAppointment({ appointmentId: Number(req.params.id), user: req.user });
    res.json({ ok: true });
  })
);

module.exports = router;
