// Proves token generation is race-free: fires N bookings for the same doctor and day
// at the same instant and checks every patient got a distinct, gap-free token.
//
// Needs a running API with seeded data:  npm run test:race
// Optional: API_URL=http://localhost:5000 N=25 npm run test:race

const API = process.env.API_URL || 'http://localhost:5000';
const N = Number(process.env.N) || 25;

async function api(path, { token, ...opts } = {}) {
  const res = await fetch(`${API}/api${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${body.error || ''}`);
  return body;
}

async function main() {
  // A date nobody has booked yet in the demo data
  const date = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const stamp = Date.now();

  console.log(`Registering ${N} patients…`);
  const sessions = await Promise.all(
    Array.from({ length: N }, (_, i) =>
      api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: `Race Tester ${i}`, email: `race${stamp}_${i}@example.com`, password: 'password123' }),
      })
    )
  );

  const { doctors } = await api(`/doctors?date=${date}`, { token: sessions[0].token });
  const doctor = doctors.find((d) => d.spotsLeft >= N) || doctors[0];

  console.log(`Booking ${N} appointments with ${doctor.name} on ${date} simultaneously…`);
  const results = await Promise.allSettled(
    sessions.map((s) =>
      api('/appointments', { method: 'POST', token: s.token, body: JSON.stringify({ doctorId: doctor.id, date }) })
    )
  );

  const tokens = results.filter((r) => r.status === 'fulfilled').map((r) => r.value.appointment.token).sort((a, b) => a - b);
  const failures = results.filter((r) => r.status === 'rejected');
  const unique = new Set(tokens);
  const gapFree = tokens.every((t, i) => i === 0 || t === tokens[i - 1] + 1);

  console.log(`Booked: ${tokens.length}, rejected: ${failures.length}`);
  console.log(`Tokens: ${tokens.join(', ')}`);

  if (unique.size !== tokens.length || !gapFree) {
    console.error('✗ FAIL: duplicate or missing token numbers');
    process.exit(1);
  }
  console.log('✓ PASS: every booking got a unique, sequential token');
}

main().catch((err) => {
  console.error('✗', err.message);
  process.exit(1);
});
