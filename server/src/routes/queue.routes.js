// Doctor-facing queue controls.
const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest } = require('../utils/httpError');
const { todayInClinic, isValidDateString } = require('../utils/time');
const queue = require('../services/queueService');

router.use(requireAuth, requireRole('doctor'));

const dateFrom = (req) => {
  const date = req.query.date || req.body?.date || todayInClinic();
  if (!isValidDateString(date)) throw badRequest('Invalid date');
  return date;
};

/** GET /api/queue/me?date= — detailed queue (with patient names) for the logged-in doctor. */
router.get(
  '/me',
  asyncHandler(async (req, res) => {
    res.json(await queue.getSnapshot(req.user.doctorId, dateFrom(req), { includePatients: true }));
  })
);

/** POST /api/queue/me/next — finish current patient and call the next token. */
router.post(
  '/me/next',
  asyncHandler(async (req, res) => {
    const date = dateFrom(req);
    const called = await queue.callNext(req.user.doctorId, date);
    res.json({ called, snapshot: await queue.getSnapshot(req.user.doctorId, date, { includePatients: true }) });
  })
);

/** POST /api/queue/me/complete — finish the current consultation without calling anyone. */
router.post(
  '/me/complete',
  asyncHandler(async (req, res) => {
    const date = dateFrom(req);
    await queue.finishConsultation(req.user.doctorId, date);
    res.json({ snapshot: await queue.getSnapshot(req.user.doctorId, date, { includePatients: true }) });
  })
);

/** POST /api/queue/appointments/:id/no-show */
router.post(
  '/appointments/:id/no-show',
  asyncHandler(async (req, res) => {
    await queue.markNoShow(req.user.doctorId, Number(req.params.id));
    res.json({ ok: true });
  })
);

module.exports = router;
