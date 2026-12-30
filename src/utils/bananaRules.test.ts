import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COOLDOWN_MS,
  computeNextCount,
  formatCountdown,
  formatCurrency,
  getCooldownStatus,
  isValidUserId,
  stepSpring,
} from './bananaRules';

test('COOLDOWN_MS equals exactly 24 hours', () => {
  assert.equal(COOLDOWN_MS, 24 * 60 * 60 * 1000);
});

test('getCooldownStatus allows clicking when user has never clicked', () => {
  const status = getCooldownStatus(null, 1_700_000_000_000);
  assert.equal(status.canClick, true);
  assert.equal(status.remainingMs, 0);
  assert.equal(status.progress, 1);
  assert.equal(status.nextClickAtMs, null);
});

test('getCooldownStatus blocks immediately after clicking and reports 24h remaining', () => {
  const now = 1_700_000_000_000;
  const status = getCooldownStatus(now, now);
  assert.equal(status.canClick, false);
  assert.equal(status.remainingMs, COOLDOWN_MS);
  assert.equal(status.progress, 0);
  assert.equal(status.nextClickAtMs, now + COOLDOWN_MS);
});

test('getCooldownStatus tracks halfway progress accurately', () => {
  const last = 1_700_000_000_000;
  const half = last + COOLDOWN_MS / 2;
  const status = getCooldownStatus(last, half);
  assert.equal(status.canClick, false);
  assert.equal(status.remainingMs, COOLDOWN_MS / 2);
  assert.equal(status.progress, 0.5);
});

test('getCooldownStatus unlocks at exactly 24 hours and blocks 1ms before', () => {
  const last = 1_700_000_000_000;
  const before = getCooldownStatus(last, last + COOLDOWN_MS - 1);
  assert.equal(before.canClick, false);
  assert.equal(before.remainingMs, 1);

  const exact = getCooldownStatus(last, last + COOLDOWN_MS);
  assert.equal(exact.canClick, true);
  assert.equal(exact.remainingMs, 0);
  assert.equal(exact.progress, 1);
});

test('getCooldownStatus clamps remaining time when local clock trails server time', () => {
  const serverClickTime = 1_700_000_010_000;
  const slightlyBehindClient = 1_700_000_005_000;
  const status = getCooldownStatus(serverClickTime, slightlyBehindClient);
  assert.equal(status.canClick, false);
  assert.equal(status.remainingMs, COOLDOWN_MS);
  assert.equal(status.progress, 0);
});

test('formatCountdown formats HH:MM:SS and rounds up partial seconds', () => {
  assert.equal(formatCountdown(0), '00:00:00');
  assert.equal(formatCountdown(-500), '00:00:00');
  assert.equal(formatCountdown(1), '00:00:01');
  assert.equal(formatCountdown(COOLDOWN_MS - 1000), '23:59:59');
  assert.equal(formatCountdown(COOLDOWN_MS), '24:00:00');
  assert.equal(formatCountdown((12 * 3600 + 34 * 60 + 5) * 1000), '12:34:05');
});

test('formatCurrency formats integer dollars safely', () => {
  assert.equal(formatCurrency(0), '$0');
  assert.equal(formatCurrency(1), '$1');
  assert.equal(formatCurrency(1248), '$1,248');
  assert.equal(formatCurrency(-20), '$0');
  assert.equal(formatCurrency(42.9), '$42');
});

test('isValidUserId matches Firestore blueprint constraint', () => {
  assert.equal(isValidUserId('abc_123-XYZ'), true);
  assert.equal(isValidUserId(''), false);
  assert.equal(isValidUserId('bad id with spaces'), false);
  assert.equal(isValidUserId('a'.repeat(129)), false);
  assert.equal(isValidUserId('a'.repeat(128)), true);
});

test('computeNextCount increments safely by exactly 1', () => {
  assert.equal(computeNextCount(null), 1);
  assert.equal(computeNextCount(0), 1);
  assert.equal(computeNextCount(41), 42);
  assert.equal(computeNextCount(-5), 1);
});

test('stepSpring converges smoothly toward target', () => {
  let state = { value: 1, velocity: -3.5 };
  for (let i = 0; i < 200; i++) {
    state = stepSpring(state, 1, 180, 14, 1 / 60);
  }
  assert.equal(state.value, 1);
  assert.equal(state.velocity, 0);
});
