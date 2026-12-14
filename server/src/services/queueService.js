// The queue engine: booking with atomic token generation, live snapshots,
// doctor actions (call next / complete / no-show) and cancellation.

const { pool, withTransaction } = require('../config/db');
const { notifyWhenAhead } = require('../config/env');
const { averageConsultMinutes, estimateWaitMinutes, HISTORY_SIZE } = require('./etaService');
const { notify, templates } = require('./notificationService');
const { todayInClinic, nowSql, minutesBetween } = require('../utils/time');
const { badRequest, conflict, notFound, forbidden } = require('../utils/httpError');
const realtime = require('../sockets/realtime');

const MAX_DAYS_AHEAD = 14;

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

async function getDoctor(doctorId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT d.id, u.name, d.specialization, d.room, d.start_time AS startTime, d.end_time AS endTime,
            d.default_consult_mins AS defaultMinutes, d.max_patients_per_day AS maxPerDay, d.is_active AS isActive
       FROM doctors d JOIN users u ON u.id = d.user_id
      WHERE d.id = ?`,
    [doctorId]
  );
  return rows[0] || null;
}

async function getAverageMinutes(doctor, conn = pool) {
  const [rows] = await conn.query(
    `SELECT TIMESTAMPDIFF(SECOND, started_at, completed_at) / 60 AS minutes
       FROM appointments
      WHERE doctor_id = ? AND status = 'completed' AND started_at IS NOT NULL AND completed_at IS NOT NULL
      ORDER BY completed_at DESC
      LIMIT ?`,
    [doctor.id, HISTORY_SIZE]
  );
  return averageConsultMinutes(rows.map((r) => Number(r.minutes)), doctor.defaultMinutes);
}

/**
 * Live state of one doctor's queue for one day.
 * The public version (sent over sockets to every patient in the room) contains only token
 * numbers, never names. Doctors and admins get patient details via includePatients.
 */
async function getSnapshot(doctorId, date, { includePatients = false } = {}) {
  const doctor = await getDoctor(doctorId);
  if (!doctor) throw notFound('Doctor not found');

  const [rows] = await pool.query(
    `SELECT a.id, a.token_number AS token, a.status, a.reason, a.started_at AS startedAt,
            a.completed_at AS completedAt, a.patient_id AS patientId, u.name AS patientName, u.phone AS patientPhone
       FROM appointments a JOIN users u ON u.id = a.patient_id
      WHERE a.doctor_id = ? AND a.queue_date = ?
      ORDER BY a.token_number`,
    [doctorId, date]
  );

  const avgMinutes = await getAverageMinutes(doctor);
  const current = rows.find((r) => r.status === 'in_consultation') || null;
  const currentElapsed = current?.startedAt ? minutesBetween(current.startedAt) : null;

  const waiting = rows
    .filter((r) => r.status === 'waiting')
    .map((r, i) => ({
      ...(includePatients
        ? { id: r.id, patientId: r.patientId, patientName: r.patientName, patientPhone: r.patientPhone, reason: r.reason }
        : {}),
      token: r.token,
      ahead: i,
      etaMinutes: estimateWaitMinutes({ ahead: i, avgMinutes, currentElapsed }),
    }));

  const count = (status) => rows.filter((r) => r.status === status).length;

  return {
    doctor: { id: doctor.id, name: doctor.name, specialization: doctor.specialization, room: doctor.room },
    date,
    nowServing: current
      ? {
          token: current.token,
          startedAt: current.startedAt,
          ...(includePatients ? { id: current.id, patientName: current.patientName, reason: current.reason } : {}),
        }
      : null,
    avgMinutes,
    waiting,
    ...(includePatients
      ? {
          history: rows
            .filter((r) => ['completed', 'no_show', 'cancelled'].includes(r.status))
            .map((r) => ({ id: r.id, token: r.token, status: r.status, patientName: r.patientName })),
        }
      : {}),
    counts: {
      waiting: waiting.length,
      completed: count('completed'),
      noShow: count('no_show'),
      cancelled: count('cancelled'),
      total: rows.length,
    },
    updatedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Booking                                                             */
/* ------------------------------------------------------------------ */

function validateBookingDate(date) {
  const today = todayInClinic();
  if (date < today) throw badRequest('You cannot book a date in the past');

  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + MAX_DAYS_AHEAD);
  if (date > limit.toISOString().slice(0, 10)) {
    throw badRequest(`Bookings open ${MAX_DAYS_AHEAD} days in advance`);
  }
}

/**
 * Books an appointment and issues the next token number.
 *
 * Concurrency: the per-doctor-per-day row in token_counters is locked with
 * SELECT ... FOR UPDATE, so simultaneous bookings for the same doctor and day are
 * serialised. Each one reads the latest counter, increments it and commits before the
 * next can proceed, so no two patients can ever receive the same token. The unique key
 * (doctor_id, queue_date, token_number) is a second safety net, and withTransaction()
 * retries the rare deadlock the database may report under heavy load.
 */
async function bookAppointment({ patientId, doctorId, date, reason }) {
  validateBookingDate(date);

  const appointment = await withTransaction(async (conn) => {
    const doctor = await getDoctor(doctorId, conn);
    if (!doctor || !doctor.isActive) throw notFound('This doctor is not taking appointments');

    // Create-or-touch the counter row. Unlike INSERT IGNORE, ON DUPLICATE KEY UPDATE takes an
    // exclusive lock straight away, which avoids a shared→exclusive lock upgrade deadlock
    // when many bookings for a brand-new day arrive together.
    await conn.query(
      `INSERT INTO token_counters (doctor_id, queue_date, last_token) VALUES (?, ?, 0)
       ON DUPLICATE KEY UPDATE last_token = last_token`,
      [doctorId, date]
    );
    const [[counter]] = await conn.query(
      'SELECT last_token AS lastToken FROM token_counters WHERE doctor_id = ? AND queue_date = ? FOR UPDATE',
      [doctorId, date]
    );

    // Checked after taking the lock, so a double-click can't slip two bookings through.
    const [[existing]] = await conn.query(
      `SELECT token_number AS token FROM appointments
        WHERE patient_id = ? AND doctor_id = ? AND queue_date = ? AND status IN ('waiting', 'in_consultation')`,
      [patientId, doctorId, date]
    );
    if (existing) throw conflict(`You already hold token #${existing.token} with this doctor on that day`);

    if (counter.lastToken >= doctor.maxPerDay) {
      throw conflict('This doctor is fully booked for that day. Please pick another date.');
    }

    const token = counter.lastToken + 1;
    await conn.query(
      'UPDATE token_counters SET last_token = ? WHERE doctor_id = ? AND queue_date = ?',
      [token, doctorId, date]
    );
    const [result] = await conn.query(
      'INSERT INTO appointments (patient_id, doctor_id, queue_date, token_number, reason) VALUES (?, ?, ?, ?, ?)',
      [patientId, doctorId, date, token, reason || null]
    );

    return { id: result.insertId, token, doctor };
  });

  const [[patient]] = await pool.query('SELECT id, name, email, phone FROM users WHERE id = ?', [patientId]);
  const msg = templates.booked({
    patientName: patient.name,
    token: appointment.token,
    doctorName: appointment.doctor.name,
    room: appointment.doctor.room,
    date,
  });
  notify(patient, msg.subject, msg.body);

  await afterQueueChange(doctorId, date);
  return { id: appointment.id, token: appointment.token, doctorId, date };
}

/* ------------------------------------------------------------------ */
/* Doctor actions                                                      */
/* ------------------------------------------------------------------ */

/** Locks the doctor's queue for the day so two "call next" clicks can't race. */
async function lockQueue(conn, doctorId, date) {
  await conn.query(
    `INSERT INTO token_counters (doctor_id, queue_date, last_token) VALUES (?, ?, 0)
     ON DUPLICATE KEY UPDATE last_token = last_token`,
    [doctorId, date]
  );
  await conn.query('SELECT 1 FROM token_counters WHERE doctor_id = ? AND queue_date = ? FOR UPDATE', [
    doctorId,
    date,
  ]);
}

async function completeCurrent(conn, doctorId, date) {
  const [result] = await conn.query(
    `UPDATE appointments SET status = 'completed', completed_at = ?
      WHERE doctor_id = ? AND queue_date = ? AND status = 'in_consultation'`,
    [nowSql(), doctorId, date]
  );
  return result.affectedRows > 0;
}

/** Finishes the current consultation (if any) and calls the next token. */
async function callNext(doctorId, date) {
  const called = await withTransaction(async (conn) => {
    await lockQueue(conn, doctorId, date);
    await completeCurrent(conn, doctorId, date);

    const [[next]] = await conn.query(
      `SELECT id, token_number AS token FROM appointments
        WHERE doctor_id = ? AND queue_date = ? AND status = 'waiting'
        ORDER BY token_number LIMIT 1`,
      [doctorId, date]
    );
    if (!next) return null;

    await conn.query(`UPDATE appointments SET status = 'in_consultation', started_at = ? WHERE id = ?`, [
      nowSql(),
      next.id,
    ]);
    return next;
  });

  await afterQueueChange(doctorId, date);
  return called;
}

async function finishConsultation(doctorId, date) {
  const done = await withTransaction(async (conn) => {
    await lockQueue(conn, doctorId, date);
    return completeCurrent(conn, doctorId, date);
  });
  if (!done) throw badRequest('Nobody is in consultation right now');
  await afterQueueChange(doctorId, date);
}

async function markNoShow(doctorId, appointmentId) {
  const [[appt]] = await pool.query('SELECT doctor_id, queue_date, status FROM appointments WHERE id = ?', [
    appointmentId,
  ]);
  if (!appt) throw notFound('Appointment not found');
  if (appt.doctor_id !== doctorId) throw forbidden('This patient is not in your queue');
  if (!['waiting', 'in_consultation'].includes(appt.status)) {
    throw badRequest('Only waiting or current patients can be marked as no-show');
  }

  await pool.query(`UPDATE appointments SET status = 'no_show', completed_at = ? WHERE id = ?`, [
    nowSql(),
    appointmentId,
  ]);
  await afterQueueChange(appt.doctor_id, appt.queue_date);
}

/* ------------------------------------------------------------------ */
/* Cancellation                                                        */
/* ------------------------------------------------------------------ */

async function cancelAppointment({ appointmentId, user }) {
  const [[appt]] = await pool.query(
    `SELECT a.id, a.patient_id AS patientId, a.doctor_id AS doctorId, a.queue_date AS date, a.status,
            a.token_number AS token, u.name AS doctorName
       FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
      WHERE a.id = ?`,
    [appointmentId]
  );
  if (!appt) throw notFound('Appointment not found');
  if (user.role === 'patient' && appt.patientId !== user.id) throw forbidden();
  if (appt.status !== 'waiting') throw badRequest('Only appointments that are still waiting can be cancelled');

  await pool.query(`UPDATE appointments SET status = 'cancelled', cancelled_at = ? WHERE id = ?`, [
    nowSql(),
    appt.id,
  ]);

  const [[patient]] = await pool.query('SELECT id, name, email, phone FROM users WHERE id = ?', [appt.patientId]);
  const msg = templates.cancelled({ patientName: patient.name, token: appt.token, doctorName: appt.doctorName, date: appt.date });
  notify(patient, msg.subject, msg.body);

  await afterQueueChange(appt.doctorId, appt.date);
}

/* ------------------------------------------------------------------ */
/* After every change: push the new state and send due notifications   */
/* ------------------------------------------------------------------ */

async function afterQueueChange(doctorId, date) {
  try {
    const snapshot = await getSnapshot(doctorId, date);
    realtime.broadcastQueue(doctorId, date, snapshot);
    realtime.broadcastStaff(doctorId, date);

    if (date === todayInClinic()) await sendDueNotifications(doctorId, date, snapshot);
  } catch (err) {
    console.error('[queue] post-change update failed:', err.message);
  }
}

async function sendDueNotifications(doctorId, date, snapshot) {
  const [rows] = await pool.query(
    `SELECT a.id, a.token_number AS token, a.status, a.notified_near, a.notified_turn,
            u.id AS userId, u.name, u.email, u.phone
       FROM appointments a JOIN users u ON u.id = a.patient_id
      WHERE a.doctor_id = ? AND a.queue_date = ? AND a.status IN ('waiting', 'in_consultation')`,
    [doctorId, date]
  );

  const { doctor } = snapshot;
  for (const r of rows) {
    const user = { id: r.userId, name: r.name, email: r.email, phone: r.phone };

    if (r.status === 'in_consultation' && !r.notified_turn) {
      const msg = templates.turn({ patientName: r.name, token: r.token, doctorName: doctor.name, room: doctor.room });
      notify(user, msg.subject, msg.body);
      await pool.query('UPDATE appointments SET notified_turn = TRUE WHERE id = ?', [r.id]);
      continue;
    }

    const entry = snapshot.waiting.find((w) => w.token === r.token);
    if (entry && entry.ahead <= notifyWhenAhead && !r.notified_near) {
      const msg = templates.near({
        patientName: r.name,
        token: r.token,
        ahead: entry.ahead,
        doctorName: doctor.name,
        room: doctor.room,
        eta: entry.etaMinutes,
      });
      notify(user, msg.subject, msg.body);
      await pool.query('UPDATE appointments SET notified_near = TRUE WHERE id = ?', [r.id]);
    }
  }
}

module.exports = {
  getDoctor,
  getSnapshot,
  bookAppointment,
  callNext,
  finishConsultation,
  markNoShow,
  cancelAppointment,
  validateBookingDate,
};
