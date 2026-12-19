import { once } from 'node:events';
export async function entersState(target, status, timeoutOrSignal) {
    if (target.state.status === status)
        return target;
    if (typeof timeoutOrSignal !== 'number') {
        await once(target, status, { signal: timeoutOrSignal });
        return target;
    }
    // A referenced timer, unlike AbortSignal.timeout(), keeps Node alive until the wait settles.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), timeoutOrSignal);
    try {
        await once(target, status, { signal: controller.signal });
    }
    finally {
        clearTimeout(timer);
    }
    return target;
}

/**
 * Rejects with a clear TimeoutError when `promise` does not settle within `timeoutMs`.
 * The underlying operation is not cancelled (most engine/host calls cannot be), so callers
 * that create state must clean up a late success themselves. A non-positive timeout disables it.
 */
export function withTimeout(promise, timeoutMs, label) {
    if (!timeoutMs || timeoutMs <= 0)
        return Promise.resolve(promise);
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms: ${label}`)), timeoutMs);
        timer.unref?.();
    });
    return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

/** Retries `fn` on failure with exponential backoff; `shouldRetry(error)` can veto a retry. */
export async function withRetry(fn, { attempts = 2, delayMs = 500, shouldRetry } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await fn(attempt);
        }
        catch (error) {
            lastError = error;
            if (attempt >= attempts || (shouldRetry && !shouldRetry(error)))
                throw error;
            await new Promise(resolve => setTimeout(resolve, delayMs * 2 ** (attempt - 1)).unref?.());
        }
    }
    throw lastError;
}
