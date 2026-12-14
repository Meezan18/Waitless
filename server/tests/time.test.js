const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidDateString, minutesBetween } = require('../src/utils/time');

test('accepts YYYY-MM-DD dates only', () => {
  assert.equal(isValidDateString('2026-03-14'), true);
  assert.equal(isValidDateString('14-03-2026'), false);
  assert.equal(isValidDateString('2026-3-4'), false);
  assert.equal(isValidDateString('not-a-date'), false);
});

test('measures minutes between MySQL datetimes', () => {
  assert.equal(minutesBetween('2026-03-14 10:00:00', '2026-03-14 10:12:30'), 12.5);
});
