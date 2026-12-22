import { createHash, randomUUID } from 'crypto';
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new TypeError(n + ' wajib'); return v; };
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const delay = ms => ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
export const WA_PLUS_EXPERIMENTAL = 'fitur WA tambahan: bentuk proto/stanza terkonfirmasi sebagian, render WA asli belum terverifikasi';

export const STICKER_PACK_MAX = 30;
export const normalizeStickerPackStickers = stickers => {
    if (!Array.isArray(stickers) || !stickers.length) throw new TypeError('stickers wajib array minimal 1');
    if (stickers.length > STICKER_PACK_MAX) throw new TypeError('stickers maksimal ' + STICKER_PACK_MAX);
    return stickers.map((s, i) => {
        const it = typeof s === 'string' ? { fileName: s } : { ...s };
        if (!it.fileName) it.fileName = 'sticker-' + (i + 1) + '.webp';
        return drop({
            fileName: String(it.fileName),
            isAnimated: it.isAnimated,
            emojis: it.emojis ? [].concat(it.emojis).map(String) : undefined,
            accessibilityLabel: it.accessibilityLabel,
            isLottie: it.isLottie,
            mimetype: it.mimetype || 'image/webp',
            premium: it.premium,
            audio: it.audio
        });
    });
};
export const makeStickerPackContent = (input = {}) => {
    const up = input.uploaded || input;
    return {
        stickerPackMessage: drop({
            stickerPackId: input.stickerPackId || input.id || randomUUID(),
            name: String(req(input.name, 'name')),
            publisher: String(input.publisher || 'RennZSync'),
            stickers: normalizeStickerPackStickers(input.stickers),
            fileLength: up.fileLength,
            fileSha256: up.fileSha256,
            fileEncSha256: up.fileEncSha256,
            mediaKey: up.mediaKey,
            directPath: up.directPath,
            caption: input.caption,
            contextInfo: input.contextInfo,
            packDescription: input.packDescription || input.description,
            mediaKeyTimestamp: up.mediaKeyTimestamp,
            trayIconFileName: input.trayIconFileName,
            thumbnailDirectPath: input.thumbnailDirectPath,
            thumbnailHeight: input.thumbnailHeight,
            thumbnailWidth: input.thumbnailWidth,
            imageDataHash: input.imageDataHash,
            stickerPackSize: input.stickerPackSize || up.fileLength,
            stickerPackOrigin: input.stickerPackOrigin
        })
    };
};
export const sendStickerPack = async (sock, jid, input = {}, options = {}) => {
    if (!sock?.sendMessage) throw new TypeError('sock.sendMessage tidak tersedia');
    let uploaded = input.uploaded;
    if (!uploaded && input.packFile) {
        const prepare = options.prepare || sock.prepareWAMessageMedia;
        if (!prepare) throw new TypeError('packFile butuh prepareWAMessageMedia, atau isi uploaded {directPath,mediaKey,fileSha256,fileEncSha256,fileLength}');
        const media = await prepare({ document: input.packFile, mimetype: 'application/zip', fileName: (input.name || 'sticker-pack') + '.zip' }, { upload: sock.waUploadToServer, logger: options.logger });
        const doc = media.documentMessage || {};
        uploaded = drop({ directPath: doc.directPath, mediaKey: doc.mediaKey, fileSha256: doc.fileSha256, fileEncSha256: doc.fileEncSha256, fileLength: doc.fileLength, mediaKeyTimestamp: doc.mediaKeyTimestamp });
    }
    return sock.sendMessage(jid, makeStickerPackContent({ ...input, uploaded }), options);
};

export const classifyMediaRetryError = err => {
    const status = Number(err?.output?.statusCode || err?.statusCode || err?.data?.status || err?.status || 0) || null;
    return { status, gone: status === 404 || status === 410, retryable: status === 404 || status === 410 || status === 408 || status >= 500 };
};
export const requestMediaReupload = async (sock, message, options = {}) => {
    const msg = message?.message ? message : message?.key && message?.message ? message : null;
    if (!msg?.key?.id) throw new TypeError('message wajib {key, message} pesan media yang gagal download');
    const update = options.updateMediaMessage || sock?.updateMediaMessage;
    if (!update) throw new TypeError('sock.updateMediaMessage tidak tersedia');
    const attempts = Math.max(1, Math.min(3, options.attempts || 1));
    let lastErr;
    for (let i = 0; i < attempts; i++) {
        try { return await update(msg); }
        catch (err) { lastErr = err; if (!classifyMediaRetryError(err).retryable || i === attempts - 1) throw err; await delay(options.delayMs ?? 1000); }
    }
    throw lastErr;
};
