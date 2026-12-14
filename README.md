<p align="center">
  <img src="docs/logo.svg" alt="Waitless" width="360" />
</p>

<p align="center">
  <strong>Book a doctor, get a token, and watch your place in line move in real time.</strong><br />
  A full-stack queue and appointment platform for clinics, hospitals and service centres.
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-18-0F1B2D?logo=react&logoColor=61DAFB" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-Express-0F1B2D?logo=node.js&logoColor=5FA04E" />
  <img alt="MySQL" src="https://img.shields.io/badge/MySQL-8-0F1B2D?logo=mysql&logoColor=white" />
  <img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-realtime-0F1B2D?logo=socket.io&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-0B7F7B" />
</p>

![Live tracker](docs/screenshots/live-tracker.png)

## The problem

Patients routinely spend hours in crowded waiting rooms because they have no idea when they'll actually be seen. Clinics manage queues on paper slips and shouted token numbers.

**Waitless** lets patients book online, receive a token instantly, and track their live position and estimated wait from their phone. They get a text and an email when they're nearly up, so they can arrive just in time. Doctors call the next patient with one tap, and admins see every queue in the clinic as it happens.

## Features

| | |
|---|---|
| **Patient accounts** | Registration and login with JWT auth and bcrypt-hashed passwords |
| **Online booking** | Choose a day and a doctor, with each doctor's current load and expected wait shown before you book |
| **Automatic tokens** | Sequential token numbers per doctor per day, issued atomically, so they're safe under concurrent bookings |
| **Live queue tracking** | Position, now-serving token and a visual "queue lane" update instantly over Socket.IO |
| **Smart wait estimates** | Learns each doctor's real pace from their recent consultations instead of a fixed guess |
| **Doctor dashboard** | Call next (button or the <kbd>N</kbd> key), finish, mark no-shows, and see the waiting list with ETAs |
| **Admin dashboard** | Clinic-wide KPIs, per-doctor status, patients seen per hour, add or pause doctors, cancel appointments |
| **SMS + email alerts** | On booking, when you're nearly up, and when it's your turn (Twilio + SMTP, with a console fallback for development) |
| **Device alerts** | Optional browser notification and vibration when your turn is close |
| **Cancellation** | Patients cancel their own waiting bookings, and the queue closes up for everyone instantly |
| **Accessible UI** | WCAG AA contrast, keyboard navigation, screen-reader labels, reduced-motion support, light and dark themes |

## Screenshots

| Doctor dashboard | Admin dashboard |
|---|---|
| ![Doctor dashboard](docs/screenshots/doctor-dashboard.png) | ![Admin dashboard](docs/screenshots/admin-dashboard.png) |

| Booking | It's your turn | Mobile |
|---|---|---|
| ![Booking](docs/screenshots/booking.png) | ![Your turn](docs/screenshots/your-turn.png) | ![Mobile tracker](docs/screenshots/mobile-tracker.png) |

<details>
<summary>More screens</summary>

![Landing page](docs/screenshots/landing.png)
![Dark mode](docs/screenshots/live-tracker-dark.png)
![Login](docs/screenshots/login.png)

</details>

## Architecture

```mermaid
flowchart LR
    subgraph Client [React client]
      P[Patient app]
      D[Doctor dashboard]
      A[Admin dashboard]
    end

    subgraph Server [Node.js + Express]
      R[REST API<br/>auth, booking, queue, admin]
      Q[Queue service<br/>tokens, snapshots, ETA]
      S[Socket.IO<br/>rooms per doctor per day]
      N[Notification service<br/>SMTP + Twilio]
    end

    DB[(MySQL)]

    P & D & A -- HTTPS / JSON --> R
    P & D & A <-- WebSocket --> S
    R --> Q --> DB
    Q -- broadcast snapshot --> S
    Q -- fire and forget --> N
```

**How a change reaches every screen:** a doctor taps *Call next* → the API updates MySQL in a transaction → the queue service builds a fresh snapshot → Socket.IO pushes it to the room `queue:<doctorId>:<date>` → every patient watching that doctor sees their position move, and anyone who just became "nearly up" gets an SMS and an email.

## Engineering decisions worth talking about

### 1. Race-free token generation
Two patients booking the same doctor at the same instant must never get the same token. Each doctor-day has a row in `token_counters`, which is locked with `SELECT … FOR UPDATE` inside a transaction. Concurrent bookings are serialised: each reads the latest counter, increments it and commits before the next one proceeds. A unique key on `(doctor_id, queue_date, token_number)` is a second safety net.

The first version used `INSERT IGNORE` to create the counter row. Under load, that caused **deadlocks** (a shared-to-exclusive lock upgrade), and 25 of 30 simultaneous bookings failed. Switching to `INSERT … ON DUPLICATE KEY UPDATE`, which takes an exclusive lock straight away, and adding automatic retries for deadlocks fixed it. You can reproduce the test yourself:

```bash
npm run test:race   # fires 25+ bookings at the same instant
# Booked: 40, rejected: 0
# ✓ PASS: every booking got a unique, sequential token
```

### 2. Wait estimates that learn
`etaService.js` averages each doctor's last 20 real consultation lengths, ignores outliers (mis-clicks under 1 minute, anything over 3× the norm), and blends with the doctor's configured default until there are enough samples. The current patient's elapsed time is subtracted, so the estimate tightens as the consultation runs. Fully unit tested.

### 3. Real-time that survives bad networks
- Clients join a Socket.IO room per doctor per day, so updates only go to people who care.
- Sockets authenticate with the same JWT as the REST API.
- **Public snapshots contain token numbers only, never patient names.** Doctors get names through an authorised REST call.
- On every reconnect, the client re-joins its room *and* refetches, so nothing missed while offline is lost. A once-a-minute poll is a final fallback.

### 4. Notifications never block the queue
SMS and email are sent fire-and-forget after the transaction commits, and each one is logged to a `notifications` table. Flags on each appointment (`notified_near`, `notified_turn`) guarantee each alert is sent once. Without SMTP or Twilio credentials, messages print to the console, so the app runs fully offline in development.

### 5. Timezone-correct "today"
Timestamps are stored in UTC, but "today's queue" is computed in the clinic's timezone (`TZ`, default `Asia/Kolkata`), so a server hosted in another region still opens the right day.

## Tech stack

- **Frontend:** React 18, React Router, Vite, Socket.IO client, hand-written CSS with design tokens (no UI framework)
- **Backend:** Node.js, Express, Socket.IO, mysql2, zod validation, JWT, bcrypt, helmet, rate limiting
- **Database:** MySQL 8
- **Notifications:** Nodemailer (SMTP), Twilio REST API
- **Testing:** Node's built-in test runner, plus a concurrency stress test

## Getting started

### Option A: Docker (one command)

```bash
docker compose up --build
```

Open **http://localhost:5173**. The database is created and seeded with demo data on first start.

### Option B: Run locally

**Requirements:** Node.js 18+ and MySQL 8.

```bash
# 1. Backend
cd server
cp .env.example .env        # set DB_PASSWORD and JWT_SECRET
npm install
npm run db:init             # creates the database and tables
npm run db:seed             # demo doctors, patients and today's queue
npm run dev                 # API on http://localhost:5000

# 2. Frontend (new terminal)
cd client
npm install
npm run dev                 # app on http://localhost:5173
```

### Demo accounts

All use the password `password123`. The login page also has one-tap demo buttons.

| Role | Email |
|---|---|
| Patient | `patient@waitless.app` |
| Doctor | `ananya@waitless.app` |
| Admin | `admin@waitless.app` |

**Try the real-time flow:** log in as the patient in one browser window and as the doctor in a private window. Press <kbd>N</kbd> on the doctor dashboard and watch the patient's tracker move.

## API reference

All endpoints are prefixed with `/api`. Authenticated routes need `Authorization: Bearer <token>`.

| Method | Endpoint | Role | Description |
|---|---|---|---|
| POST | `/auth/register` | public | Create a patient account |
| POST | `/auth/login` | public | Log in, returns a JWT |
| GET | `/auth/me` | any | Current user |
| GET | `/doctors?date=` | any | Active doctors with live load and expected wait |
| POST | `/appointments` | patient | Book, returns the issued token |
| GET | `/appointments/mine` | patient | Upcoming and past visits |
| GET | `/appointments/:id/track` | patient, admin | Appointment plus live queue snapshot |
| PATCH | `/appointments/:id/cancel` | patient, admin | Cancel a waiting booking |
| GET | `/queue/me` | doctor | Today's queue with patient details |
| POST | `/queue/me/next` | doctor | Finish the current patient and call the next |
| POST | `/queue/me/complete` | doctor | Finish without calling anyone |
| POST | `/queue/appointments/:id/no-show` | doctor | Mark a patient as missed |
| GET | `/admin/overview?date=` | admin | KPIs, per-doctor status, hourly throughput |
| GET | `/admin/appointments?date=` | admin | All appointments for a day |
| POST | `/admin/doctors` | admin | Add a doctor (creates their login) |
| PATCH | `/admin/doctors/:id` | admin | Pause/resume bookings, update settings |

**Socket events**

| Direction | Event | Payload |
|---|---|---|
| client → server | `queue:join` / `queue:leave` | `{ doctorId, date }` |
| client → server | `staff:join` | `{ date }` (doctors only) |
| server → client | `queue:update` | public queue snapshot (tokens only) |
| server → client | `queue:changed` | `{ doctorId, date }` for staff dashboards to refetch |

## Project structure

```
waitless/
├── client/                    React app (Vite)
│   └── src/
│       ├── api/               fetch wrapper with auth
│       ├── components/        Logo, QueueLane, AppShell, UI primitives
│       ├── context/           auth and toast providers
│       ├── hooks/             socket connection, theme
│       ├── pages/             Landing, Auth, Book, Track, Doctor, Admin
│       └── styles/            design tokens, base, components, pages
├── server/                    Express + Socket.IO API
│   ├── src/
│   │   ├── config/            env and MySQL pool (with deadlock retries)
│   │   ├── db/                schema.sql, init and seed scripts
│   │   ├── middleware/        auth, validation, errors
│   │   ├── routes/            auth, doctors, appointments, queue, admin
│   │   ├── services/          queue engine, ETA model, notifications
│   │   └── sockets/           Socket.IO setup and broadcasting
│   ├── tests/                 unit tests (node --test)
│   └── scripts/race-test.js   concurrency stress test
├── docs/                      logo and screenshots
└── docker-compose.yml
```

## Testing

```bash
cd server
npm test            # unit tests: ETA model, date handling
npm run test:race   # concurrency test against a running API
```

## Roadmap

- Walk-in tokens issued by the front desk
- Multiple counters per department (e.g. pharmacy, lab)
- Redis adapter for Socket.IO to run several API instances
- Patient feedback after each visit

## License

MIT
