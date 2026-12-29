/* View-once reader adapted from elaina-baileys by RexxHayanasi (MIT), https://github.com/rexxzyid/elaina-baileys, @rexxhayanasidev/elaina-baileys. */
import { downloadMediaMessage, extractMessageContent, getContentType, normalizeMessageContent } from './messages.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const VIEW_ONCE_MAX_BYTES = 64 * 1024 * 1024;

export const viewOnceInfo = raw => {
    if (!raw) return null;
    const content = normalizeMessageContent(raw) || extractMessageContent(raw) || raw;
    const type = getContentType(content);
    if (!type) return null;
    const body = content[type];
    return {
        type,
        body,
        hasMedia: !!(body && typeof body === 'object' && body.mediaKey && (body.directPath || body.url))
    };
};

export const readViewOnce = async (conn, quoted, options = {}) => {
    const store = options.store;
    const key = quoted?.key || options.key;
    const rawOf = msg => msg?.message || msg;
    const maxBytes = Math.min(VIEW_ONCE_MAX_BYTES, Math.max(1, Number(options.maxBytes) || VIEW_ONCE_MAX_BYTES));
    let info = viewOnceInfo(rawOf(quoted));
    const fromStore = async () => {
        if (!store || !key?.id) return null;
        const found = store.loadMessage ? await store.loadMessage(key.remoteJid, key.id) : undefined;
        const byId = found || (store.loadMessageById ? await store.loadMessageById(key.id) : undefined);
        return byId ? viewOnceInfo(rawOf(byId)) : null;
    };
    if (!info?.hasMedia) {
        const stored = await fromStore();
        if (stored?.hasMedia) info = stored;
    }
    if (!info?.hasMedia && key?.id && options.requestResend !== false && typeof conn?.requestPlaceholderResend === 'function') {
        const requestId = await conn.requestPlaceholderResend({
            remoteJid: key.remoteJid,
            id: key.id,
            fromMe: !!key.fromMe,
            participant: key.participant
        }).catch(() => null);
        const tries = Math.min(25, Math.max(0, Number(options.tries ?? 25) || 0));
        const intervalMs = Math.min(5000, Math.max(0, Number(options.intervalMs ?? 1200) || 0));
        for (let i = 0; i < tries && !info?.hasMedia; i++) {
            await sleep(intervalMs);
            const stored = await fromStore();
            if (stored?.hasMedia) info = stored;
            else if (requestId && store?.loadMessageById) {
                const byRequest = await store.loadMessageById(requestId);
                const candidate = byRequest ? viewOnceInfo(rawOf(byRequest)) : null;
                if (candidate?.hasMedia) info = candidate;
            }
        }
    }
    if (!info) return null;
    if (!info.hasMedia) return { ...info, buffer: null };
    const declared = Number(info.body.fileLength?.toString?.() || info.body.fileLength || 0);
    if (declared > maxBytes) throw new Error(`view-once media exceeds the ${maxBytes} byte limit`);
    const buffer = await downloadMediaMessage({ key, message: { [info.type]: info.body } }, 'buffer', {}, {
        logger: options.logger,
        reuploadRequest: conn?.updateMediaMessage
    });
    if (buffer?.length > maxBytes) throw new Error(`view-once media exceeds the ${maxBytes} byte limit`);
    return { ...info, buffer };
};
