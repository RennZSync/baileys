export const PAIRING_STAGES = ['companion_hello', 'primary_hello', 'companion_finish', 'refresh_code', 'force_manual_refresh'];
const STATE_BY_STAGE = {
    companion_hello: 'waitingPrimary',
    primary_hello: 'primaryHello',
    companion_finish: 'finishing',
    refresh_code: 'refreshing',
    force_manual_refresh: 'refreshing'
};
export function classifyPairingNotification(stage, hasPrimaryHelloPayload) {
    const name = typeof stage === 'string' && stage ? stage : null;
    if (name && name !== 'primary_hello') {
        return { stage: name, state: STATE_BY_STAGE[name] || 'unknownStage', action: 'ignore', known: PAIRING_STAGES.includes(name) };
    }
    if (!hasPrimaryHelloPayload) {
        return { stage: name, state: 'unknownStage', action: 'ignore', known: !!name };
    }
    return { stage: name || 'primary_hello', state: 'primaryHello', action: 'process', known: true };
}
export function pairingUpdate(stage, state, action, attemptId) {
    return { stage: stage || null, state, action, attemptId: attemptId || null, at: Date.now() };
}
export function createPairingAttempt(id, at = Date.now()) {
    return { id, state: 'requesting', startedAt: at, updatedAt: at };
}
export function canProcessPairingAttempt(attempt) {
    return !attempt || (attempt.state !== 'cancelled' && attempt.state !== 'registered' && attempt.state !== 'failed');
}
