// Fills the database with demo data: an admin, four doctors, patients,
// and a realistic queue for today (some seen, one inside, several waiting).
// Usage: npm run db:seed   (safe to re-run: it clears the demo tables first)

const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { todayInClinic } = require('../utils/time');

const PASSWORD = 'password123';

const doctors = [
  { name: 'Dr. Ananya Rao', email: 'ananya@waitless.app', spec: 'General Physician', room: 'Room 101', mins: 8 },
  { name: 'Dr. Vikram Mehta', email: 'vikram@waitless.app', spec: 'Cardiologist', room: 'Room 204', mins: 15 },
  { name: 'Dr. Sara Thomas', email: 'sara@waitless.app', spec: 'Dermatologist', room: 'Room 112', mins: 10 },
  { name: 'Dr. Arjun Iyer', email: 'arjun@waitless.app', spec: 'Paediatrician', room: 'Room 008', mins: 12 },
];

const patients = [
  ['Rahul Sharma', 'patient@waitless.app', '+919800000001'],
  ['Priya Nair', 'priya@example.com', '+919800000002'],
  ['Amit Verma', 'amit@example.com', '+919800000003'],
  ['Sneha Kulkarni', 'sneha@example.com', '+919800000004'],
  ['Karthik Reddy', 'karthik@example.com', '+919800000005'],
  ['Fatima Sheikh', 'fatima@example.com', '+919800000006'],
  ['Rohan Das', 'rohan@example.com', '+919800000007'],
  ['Meera Pillai', 'meera@example.com', '+919800000008'],
  ['Aditya Singh', 'aditya@example.com', '+919800000009'],
  ['Neha Gupta', 'neha@example.com', '+919800000010'],
  ['Vivek Joshi', 'vivek@example.com', '+919800000011'],
  ['Divya Menon', 'divya@example.com', '+919800000012'],
];

const reasons = ['Fever and cold', 'Follow-up visit', 'Blood pressure check', 'Skin rash', 'Routine check-up', 'Chest discomfort', 'Vaccination', 'Persistent cough'];

const sqlTime = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const minutesAgo = (m) => new Date(Date.now() - m * 60000);

/** Minutes since 9:00 today in the clinic's timezone (0 before opening). */
function minutesSinceOpening() {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: process.env.TZ || 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date())
    .split(':')
    .map(Number);
  return Math.max(0, h * 60 + m - 9 * 60);
}

async function main() {
  // `--if-empty` (used by Docker) seeds only on first start, so restarts keep your data.
  if (process.argv.includes('--if-empty')) {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM users');
    if (n > 0) {
      console.log('✓ Database already has data, skipping seed');
      return pool.end();
    }
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  const today = todayInClinic();

  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['notifications', 'appointments', 'token_counters', 'doctors', 'users']) {
    await pool.query(`TRUNCATE TABLE ${t}`);
  }
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');

  await pool.query(
    `INSERT INTO users (name, email, phone, password_hash, role) VALUES ('Clinic Admin', 'admin@waitless.app', NULL, ?, 'admin')`,
    [hash]
  );

  const doctorIds = [];
  for (const d of doctors) {
    const [u] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'doctor')`,
      [d.name, d.email, hash]
    );
    const [doc] = await pool.query(
      `INSERT INTO doctors (user_id, specialization, room, start_time, end_time, default_consult_mins, max_patients_per_day)
       VALUES (?, ?, ?, '09:00', '18:00', ?, 40)`,
      [u.insertId, d.spec, d.room, d.mins]
    );
    doctorIds.push({ id: doc.insertId, mins: d.mins });
  }

  const patientIds = [];
  for (const [name, email, phone] of patients) {
    const [u] = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'patient')`,
      [name, email, phone, hash]
    );
    patientIds.push(u.insertId);
  }

  // Today's queues. Doctor 1 is busy so the demo patient has a few people ahead.
  const plans = [
    { doctor: doctorIds[0], completed: 9, current: true, waiting: 5, demoAt: 3 },
    { doctor: doctorIds[1], completed: 6, current: true, waiting: 3 },
    { doctor: doctorIds[2], completed: 7, current: false, waiting: 2 },
    { doctor: doctorIds[3], completed: 5, current: true, waiting: 1 },
  ];

  // Index 0 is the demo patient; everyone else is drawn from the rest.
  const otherPatient = (i) => patientIds[1 + (i % (patientIds.length - 1))];
  let p = 0;
  for (const plan of plans) {
    let token = 0;
    // Spread the morning's visits between opening (9:00) and now, so charts look like a real day.
    const sinceOpen = Math.max(minutesSinceOpening(), plan.completed * (plan.doctor.mins + 2) + 10);
    const gap = (sinceOpen - 10) / Math.max(plan.completed, 1);
    let clock = sinceOpen - 5;

    const insert = (patientId, status, startedAgo, durationMins) => {
      token += 1;
      const startedAt = startedAgo != null ? sqlTime(minutesAgo(startedAgo)) : null;
      const completedAt =
        durationMins != null ? sqlTime(minutesAgo(startedAgo - durationMins)) : null;
      return pool.query(
        `INSERT INTO appointments (patient_id, doctor_id, queue_date, token_number, reason, status, started_at, completed_at, notified_near, notified_turn)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          patientId, plan.doctor.id, today, token, reasons[token % reasons.length], status,
          startedAt, completedAt, status !== 'waiting', status !== 'waiting',
        ]
      );
    };

    for (let i = 0; i < plan.completed; i++) {
      const duration = Math.max(3, plan.doctor.mins + Math.round((Math.random() - 0.5) * 6));
      await insert(otherPatient(p++), 'completed', Math.round(clock), duration);
      clock -= gap;
    }
    if (plan.current) await insert(otherPatient(p++), 'in_consultation', 4, null);
    for (let i = 0; i < plan.waiting; i++) {
      const isDemo = plan.demoAt === i;
      await insert(isDemo ? patientIds[0] : otherPatient(p++), 'waiting', null, null);
    }

    await pool.query('INSERT INTO token_counters (doctor_id, queue_date, last_token) VALUES (?, ?, ?)', [
      plan.doctor.id, today, token,
    ]);
  }

  console.log(`✓ Seeded demo data for ${today}`);
  console.log(`  All accounts use the password: ${PASSWORD}`);
  console.log('  Patient : patient@waitless.app');
  console.log('  Doctor  : ananya@waitless.app');
  console.log('  Admin   : admin@waitless.app');
  await pool.end();
}

main().catch(async (err) => {
  console.error('✗ Seeding failed:', err.message);
  await pool.end();
  process.exit(1);
});
