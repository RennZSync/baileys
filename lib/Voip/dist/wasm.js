import { withTimeout } from './util.js';
/** Sends the engine's Rust log records to `logger` at its level, tagged `module: baileys-voip`. */
export function forwardEngineLogs(wasm, logger) {
    if (!logger)
        return wasm.setVoipLogger(undefined, 'silent');
    const target = logger.child?.({ module: 'baileys-voip' }) ?? logger;
    wasm.setVoipLogger((level, origin, message) => {
        target[level]?.({ target: origin }, message);
    }, logger.level ?? 'info');
}
let ready;
/**
 * Loads the calling engine once. Node reads the file; browsers and bundlers fetch it. The glue is
 * imported here rather than at module load, so code that injects a fake engine (the tests) never
 * needs the generated `pkg/`. A failed load is forgotten, so the next call retries it.
 */
export function loadEngine(timeoutMs = 30_000) {
    if (ready)
        return ready;
    // A load that hangs (stalled fetch/read) must not wedge every later call: time it out and
    // forget it, so the next call retries from scratch.
    const loading = withTimeout((async () => {
        const wasm = await import('../pkg/baileys_voip.js');
        const url = new URL('../pkg/baileys_voip_bg.wasm', import.meta.url);
        if (url.protocol === 'file:') {
            const { readFile } = await import('node:fs/promises');
            wasm.initSync({ module: await readFile(url) });
        }
        else {
            await wasm.default({ module_or_path: url });
        }
        return wasm;
    })(), timeoutMs, 'loading the VoIP WASM engine');
    ready = loading;
    loading.catch(() => {
        if (ready === loading)
            ready = undefined;
    });
    return loading;
}
