const jwt = require('jsonwebtoken');
const { jwtSecret, jwtExpiresIn } = require('../config/env');
const { unauthorized, forbidden } = require('../utils/httpError');

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, name: user.name, doctorId: user.doctorId ?? null },
    jwtSecret,
    { expiresIn: jwtExpiresIn }
  );
}

function verifyToken(token) {
  return jwt.verify(token, jwtSecret);
}

/** Requires a valid Bearer token. Sets req.user = { id, role, name, doctorId }. */
function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(unauthorized());

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, role: payload.role, name: payload.name, doctorId: payload.doctorId };
    next();
  } catch {
    next(unauthorized('Your session has expired, please log in again'));
  }
}

/** Usage: requireRole('doctor', 'admin') */
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

module.exports = { signToken, verifyToken, requireAuth, requireRole };
