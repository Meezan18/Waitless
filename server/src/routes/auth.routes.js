const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { pool } = require('../config/db');
const validate = require('../middleware/validate');
const { signToken, requireAuth } = require('../middleware/auth');
const { asyncHandler, unauthorized, conflict, notFound } = require('../utils/httpError');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 20,
  skipSuccessfulRequests: true, // only failed attempts count towards the limit
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name').max(100),
  email: z.string().trim().toLowerCase().email('Please enter a valid email'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,15}$/, 'Enter a phone number with 10–15 digits, e.g. +919876543210')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email'),
  password: z.string().min(1, 'Please enter your password'),
});

async function loadUser(where, value) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.password_hash AS passwordHash, d.id AS doctorId
       FROM users u LEFT JOIN doctors d ON d.user_id = u.id
      WHERE u.${where} = ?`,
    [value]
  );
  return rows[0] || null;
}

const publicUser = ({ passwordHash, ...user }) => user;

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, phone, password } = req.body;
    if (await loadUser('email', email)) throw conflict('An account with this email already exists');

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'patient')`,
      [name, email, phone || null, hash]
    );

    const user = publicUser(await loadUser('id', result.insertId));
    res.status(201).json({ user, token: signToken(user) });
  })
);

router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const found = await loadUser('email', req.body.email);
    const ok = found && (await bcrypt.compare(req.body.password, found.passwordHash));
    if (!ok) throw unauthorized('Incorrect email or password');

    const user = publicUser(found);
    res.json({ user, token: signToken(user) });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const found = await loadUser('id', req.user.id);
    if (!found) throw notFound('Account not found');
    res.json({ user: publicUser(found) });
  })
);

module.exports = router;
