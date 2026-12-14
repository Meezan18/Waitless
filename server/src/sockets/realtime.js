// Thin wrapper around the Socket.IO server so services can broadcast
// without importing the HTTP layer.

let io = null;

const queueRoom = (doctorId, date) => `queue:${doctorId}:${date}`;
const staffRoom = (doctorId, date) => `staff:${doctorId}:${date}`;

function attach(server) {
  io = server;
}

/** Public snapshot (tokens only, no names) to everyone watching this queue. */
function broadcastQueue(doctorId, date, snapshot) {
  io?.to(queueRoom(doctorId, date)).emit('queue:update', snapshot);
}

/** Tells the doctor's and admins' dashboards to refetch the detailed view. */
function broadcastStaff(doctorId, date) {
  io?.to(staffRoom(doctorId, date)).emit('queue:changed', { doctorId, date });
  io?.to('admins').emit('queue:changed', { doctorId, date });
}

module.exports = { attach, broadcastQueue, broadcastStaff, queueRoom, staffRoom };
