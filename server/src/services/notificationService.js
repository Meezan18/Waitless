// Email + SMS notifications.
// Both channels are optional: without credentials, messages are logged to the console
// and recorded in the notifications table, so the app works fully in development.
//
// Sending is fire-and-forget: a slow SMTP server or SMS provider never blocks a booking
// or a "call next" action.

const nodemailer = require('nodemailer');
const { pool } = require('../config/db');
const { smtp, twilio } = require('../config/env');

let transporter = null;
if (smtp.host) {
  transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
}

async function record(userId, channel, subject, body, status) {
  try {
    await pool.query(
      'INSERT INTO notifications (user_id, channel, subject, body, status) VALUES (?, ?, ?, ?, ?)',
      [userId, channel, subject, body, status]
    );
  } catch (err) {
    console.error('[notify] could not record notification:', err.message);
  }
}

async function sendEmail(user, subject, body) {
  if (!user.email) return;
  if (!transporter) {
    console.log(`[email → ${user.email}] ${subject}\n  ${body}`);
    return record(user.id, 'email', subject, body, 'logged');
  }
  try {
    await transporter.sendMail({ from: smtp.from, to: user.email, subject, text: body });
    await record(user.id, 'email', subject, body, 'sent');
  } catch (err) {
    console.error('[email] failed:', err.message);
    await record(user.id, 'email', subject, body, 'failed');
  }
}

async function sendSms(user, subject, body) {
  if (!user.phone) return;
  if (!twilio.sid || !twilio.token || !twilio.from) {
    console.log(`[sms → ${user.phone}] ${body}`);
    return record(user.id, 'sms', subject, body, 'logged');
  }
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilio.sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: user.phone, From: twilio.from, Body: body }),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
    await record(user.id, 'sms', subject, body, 'sent');
  } catch (err) {
    console.error('[sms] failed:', err.message);
    await record(user.id, 'sms', subject, body, 'failed');
  }
}

/** Sends on every channel the user has, without blocking the caller. */
function notify(user, subject, body) {
  Promise.allSettled([sendEmail(user, subject, body), sendSms(user, subject, body)]);
}

const templates = {
  booked: (a) => ({
    subject: `Token #${a.token} confirmed with ${a.doctorName}`,
    body: `Hi ${a.patientName}, your token is #${a.token} for ${a.doctorName} (${a.room}) on ${a.date}. Track your live position in the Waitless app.`,
  }),
  near: (a) => ({
    subject: `Almost your turn — token #${a.token}`,
    body:
      a.ahead === 0
        ? `Hi ${a.patientName}, you're next for ${a.doctorName}. Please make your way to ${a.room}. Estimated wait: ~${a.eta} min.`
        : `Hi ${a.patientName}, only ${a.ahead} ${a.ahead === 1 ? 'person is' : 'people are'} ahead of you for ${a.doctorName}. Please make your way to ${a.room}. Estimated wait: ~${a.eta} min.`,
  }),
  turn: (a) => ({
    subject: `It's your turn — token #${a.token}`,
    body: `Hi ${a.patientName}, ${a.doctorName} is ready for you now in ${a.room}.`,
  }),
  cancelled: (a) => ({
    subject: `Token #${a.token} cancelled`,
    body: `Hi ${a.patientName}, your appointment with ${a.doctorName} on ${a.date} has been cancelled.`,
  }),
};

module.exports = { notify, templates };
