import test from 'node:test';
import assert from 'node:assert/strict';
import { canProcessPairingAttempt, classifyPairingNotification, createPairingAttempt, pairingUpdate } from '../lib/Utils/pairing-stage.js';

test('primary_hello payload lengkap diproses', () => {
    assert.deepEqual(classifyPairingNotification('primary_hello', true), { stage: 'primary_hello', state: 'primaryHello', action: 'process', known: true });
});
test('tanpa stage tapi payload lengkap tetap diproses', () => {
    assert.equal(classifyPairingNotification(undefined, true).action, 'process');
});
test('refresh_code diabaikan aman', () => {
    assert.deepEqual(classifyPairingNotification('refresh_code', false), { stage: 'refresh_code', state: 'refreshing', action: 'ignore', known: true });
});
test('force_manual_refresh diabaikan aman', () => {
    assert.equal(classifyPairingNotification('force_manual_refresh', false).action, 'ignore');
});
test('stage tidak dikenal diabaikan aman', () => {
    assert.deepEqual(classifyPairingNotification('crscv3_bootstrap', true), { stage: 'crscv3_bootstrap', state: 'unknownStage', action: 'ignore', known: false });
});
test('primary_hello payload tidak lengkap tidak diproses', () => {
    assert.equal(classifyPairingNotification('primary_hello', false).action, 'ignore');
});
test('pairingUpdate tidak membawa payload sensitif', () => {
    const update = pairingUpdate('refresh_code', 'refreshing', 'ignore');
    assert.deepEqual(Object.keys(update).sort(), ['action', 'at', 'attemptId', 'stage', 'state']);
});

test('attempt aktif boleh diproses, yang cancelled/registered/failed tidak', () => {
    const attempt = createPairingAttempt('abc123', 1000);
    assert.deepEqual(attempt, { id: 'abc123', state: 'requesting', startedAt: 1000, updatedAt: 1000 });
    assert.equal(canProcessPairingAttempt(attempt), true);
    assert.equal(canProcessPairingAttempt({ ...attempt, state: 'waitingPrimary' }), true);
    assert.equal(canProcessPairingAttempt({ ...attempt, state: 'cancelled' }), false);
    assert.equal(canProcessPairingAttempt({ ...attempt, state: 'registered' }), false);
    assert.equal(canProcessPairingAttempt({ ...attempt, state: 'failed' }), false);
    assert.equal(canProcessPairingAttempt(null), true);
});
test('pairingUpdate membawa attemptId lokal, bukan kode pairing', () => {
    const update = pairingUpdate('primary_hello', 'primaryHello', 'process', 'abc123');
    assert.equal(update.attemptId, 'abc123');
});
