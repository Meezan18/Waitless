-- Waitless database schema (MySQL 8+)

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(160)  NOT NULL UNIQUE,
  phone         VARCHAR(20)   NULL,
  password_hash VARCHAR(100)  NOT NULL,
  role          ENUM('patient', 'doctor', 'admin') NOT NULL DEFAULT 'patient',
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS doctors (
  id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id               INT UNSIGNED NOT NULL UNIQUE,
  specialization        VARCHAR(100) NOT NULL,
  room                  VARCHAR(30)  NOT NULL,
  start_time            TIME         NOT NULL DEFAULT '09:00:00',
  end_time              TIME         NOT NULL DEFAULT '17:00:00',
  default_consult_mins  SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  max_patients_per_day  SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  is_active             BOOLEAN      NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_doctor_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- One row per doctor per day. Locked with SELECT ... FOR UPDATE while issuing a token,
-- so two patients booking at the same instant can never get the same number.
CREATE TABLE IF NOT EXISTS token_counters (
  doctor_id   INT UNSIGNED NOT NULL,
  queue_date  DATE         NOT NULL,
  last_token  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (doctor_id, queue_date),
  CONSTRAINT fk_counter_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id      INT UNSIGNED NOT NULL,
  doctor_id       INT UNSIGNED NOT NULL,
  queue_date      DATE         NOT NULL,
  token_number    SMALLINT UNSIGNED NOT NULL,
  reason          VARCHAR(255) NULL,
  status          ENUM('waiting', 'in_consultation', 'completed', 'cancelled', 'no_show')
                  NOT NULL DEFAULT 'waiting',
  notified_near   BOOLEAN      NOT NULL DEFAULT FALSE,
  notified_turn   BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at      DATETIME     NULL,
  completed_at    DATETIME     NULL,
  cancelled_at    DATETIME     NULL,
  UNIQUE KEY uq_token (doctor_id, queue_date, token_number),
  KEY idx_queue (doctor_id, queue_date, status),
  KEY idx_patient (patient_id, queue_date),
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_appt_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  channel     ENUM('email', 'sms') NOT NULL,
  subject     VARCHAR(160) NOT NULL,
  body        TEXT         NOT NULL,
  status      ENUM('sent', 'logged', 'failed') NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
