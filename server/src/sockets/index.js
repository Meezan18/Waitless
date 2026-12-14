const { Server } = require('socket.io');
const { verifyToken } = require('../middleware/auth');
const { clientUrl } = require('../config/env');
const realtime = require('./realtime');
const { isValidDateString } = require('../utils/time');

function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: clientUrl, credentials: true },
  });

  // Every socket must present a valid JWT in the handshake.
  io.use((socket, next) => {
    try {
      const payload = verifyToken(socket.handshake.auth?.token || '');
      socket.user = { id: payload.sub, role: payload.role, doctorId: payload.doctorId };
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket;
    if (user.role === 'admin') socket.join('admins');

    // Patients (and anyone) watch a doctor's public queue for a date.
    socket.on('queue:join', ({ doctorId, date } = {}) => {
      if (!Number.isInteger(doctorId) || !isValidDateString(date)) return;
      socket.join(realtime.queueRoom(doctorId, date));
    });

    socket.on('queue:leave', ({ doctorId, date } = {}) => {
      socket.leave(realtime.queueRoom(doctorId, date));
    });

    // Doctors only get the detailed staff room for their own queue.
    socket.on('staff:join', ({ date } = {}) => {
      if (user.role !== 'doctor' || !user.doctorId || !isValidDateString(date)) return;
      socket.join(realtime.staffRoom(user.doctorId, date));
    });
  });

  realtime.attach(io);
  return io;
}

module.exports = { initSockets };
