const test = require('node:test');
const assert = require('node:assert/strict');
const { averageConsultMinutes, estimateWaitMinutes } = require('../src/services/etaService');

test('falls back to the default when there is no history', () => {
  assert.equal(averageConsultMinutes([], 10), 10);
});

test('blends history with the default while samples are few', () => {
  // 2 samples of 20 min, trust = 2/8 → 0.25 * 20 + 0.75 * 10 = 12.5
  assert.equal(averageConsultMinutes([20, 20], 10), 12.5);
});

test('trusts history fully once there are enough samples', () => {
  const history = Array(10).fill(6);
  assert.equal(averageConsultMinutes(history, 10), 6);
});

test('ignores mis-clicks and extreme outliers', () => {
  const history = [0.2, 95, ...Array(8).fill(9)];
  assert.equal(averageConsultMinutes(history, 10), 9);
});

test('first in line waits only for the current consultation to finish', () => {
  assert.equal(estimateWaitMinutes({ ahead: 0, avgMinutes: 10, currentElapsed: 4 }), 6);
});

test('wait grows with people ahead', () => {
  assert.equal(estimateWaitMinutes({ ahead: 3, avgMinutes: 10, currentElapsed: 4 }), 36);
});

test('an over-running consultation still leaves a small buffer, never a negative wait', () => {
  assert.equal(estimateWaitMinutes({ ahead: 0, avgMinutes: 10, currentElapsed: 25 }), 2);
});

test('no wait when the doctor is free and nobody is ahead', () => {
  assert.equal(estimateWaitMinutes({ ahead: 0, avgMinutes: 10, currentElapsed: null }), 0);
});
