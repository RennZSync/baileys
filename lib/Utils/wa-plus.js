import { createCipheriv, createHash, createHmac, hkdfSync, randomBytes, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new TypeError(n + ' wajib'); return v; };
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const delay = ms => ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
export const WA_PLUS_EXPERIMENTAL = 'fitur WA tambahan: bentuk proto/stanza terkonfirmasi sebagian, render WA asli belum terverifikasi';

export const STICKER_PACK_MAX = 30;
export const STICKER_PACK_MAX_BYTES = 10 * 1024 * 1024;
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export const makeZipStore = entries => {
    const chunks = [], central = [];
    let offset = 0;
    for (const e of entries) {
        const name = Buffer.from(String(e.name), 'utf8'), data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data), crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
        local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x800, 8);
        cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
        chunks.push(local, name, data); central.push(cen, name);
        offset += 30 + name.length + data.length;
    }
    const cenSize = central.reduce((a, b) => a + b.length, 0), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...chunks, ...central, end]);
};
const isWebp = b => b?.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
const fetchBounded = async (url, max) => {
    const res = await fetch(url);
    if (!res.ok) throw new TypeError('download sticker gagal ' + res.status);
    const len = Number(res.headers.get('content-length') || 0);
    if (len > max) throw new TypeError('sticker terlalu besar');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > max) throw new TypeError('sticker terlalu besar');
    return buf;
};
const unwrapMsg = m => m?.vM || m;
const stickerMsgOf = m => {
    const w = unwrapMsg(m);
    return w?.message?.stickerMessage || w?.stickerMessage || (w?.mediaKey && w?.directPath ? w : null);
};
export const resolveStickerData = async (sock, sticker, options = {}) => {
    const s = typeof sticker === 'object' && sticker !== null ? sticker : {};
    const raw = Buffer.isBuffer(sticker) || sticker instanceof Uint8Array ? sticker : s.buffer || s.data;
    if (raw) return Buffer.from(raw);
    if (s.url) return fetchBounded(s.url, options.maxStickerBytes || 2 * 1024 * 1024);
    const msg = s.message || s.quoted || (stickerMsgOf(s) ? s : null);
    if (msg) {
        const sm = stickerMsgOf(msg);
        if (!sm) throw new TypeError('pesan quoted bukan sticker');
        const dl = options.downloadMediaMessage || sock?.downloadMediaMessage;
        if (!dl) throw new TypeError('downloadMediaMessage tidak tersedia buat ambil sticker quoted');
        const w = unwrapMsg(msg);
        const full = w?.message ? w : { key: w?.key || {}, message: { stickerMessage: sm } };
        const buf = await dl(full, 'buffer', options.downloadOptions || {}, options.downloadContext);
        return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    }
    return null;
};
export const normalizeStickerPackStickers = stickers => {
    if (!Array.isArray(stickers) || !stickers.length) throw new TypeError('stickers wajib array minimal 1');
    if (stickers.length > STICKER_PACK_MAX) throw new TypeError('stickers maksimal ' + STICKER_PACK_MAX);
    return stickers.map((s, i) => {
        const it = typeof s === 'string' ? { fileName: s } : { ...s };
        if (!it.fileName) it.fileName = 'sticker-' + (i + 1) + '.webp';
        return drop({
            fileName: String(it.fileName).replace(/[^\w.-]/g, '_'),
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
export const resizeTray252 = async data => {
    try {
        const sharp = (await import('sharp')).default;
        return await sharp(data).resize(252, 252, { fit: 'cover' }).webp().toBuffer();
    } catch { return data; }
};
export const buildStickerPackZip = async (sock, input = {}, options = {}) => {
    const meta = normalizeStickerPackStickers(input.stickers);
    const entries = [];
    let total = 0;
    for (let i = 0; i < meta.length; i++) {
        const data = await resolveStickerData(sock, input.stickers[i], options);
        if (!data) throw new TypeError('sticker ' + (i + 1) + ' wajib buffer/url/message quoted, metadata doang bikin pack corrupt');
        if (!isWebp(data)) throw new TypeError('sticker ' + (i + 1) + ' bukan webp valid');
        total += data.length;
        if (total > (options.maxPackBytes || STICKER_PACK_MAX_BYTES)) throw new TypeError('sticker pack terlalu besar');
        if (meta[i].isAnimated === undefined && data.includes(Buffer.from('ANIM'))) meta[i].isAnimated = true;
        meta[i].fileName = createHash('sha256').update(data).digest('base64url') + '.webp';
        entries.push({ name: meta[i].fileName, data });
    }
    let trayIconFileName = 'tray_icon.webp';
    let trayData = null;
    trayData = input.trayIcon ? await resolveStickerData(sock, input.trayIcon, options) : entries[0].data;
    if (!trayData?.length) throw new TypeError('trayIcon wajib buffer/url/message');
    trayData = await resizeTray252(trayData);
    entries.push({ name: trayIconFileName, data: trayData });
    return { zip: makeZipStore(entries), stickers: meta, trayIconFileName, trayData };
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
            thumbnailSha256: input.thumbnailSha256,
            thumbnailEncSha256: input.thumbnailEncSha256,
            thumbnailHeight: input.thumbnailHeight,
            thumbnailWidth: input.thumbnailWidth,
            imageDataHash: input.imageDataHash,
            stickerPackSize: input.stickerPackSize || up.fileLength,
            stickerPackOrigin: input.stickerPackOrigin
        })
    };
};
export const encryptWaMedia = (data, info, mediaKey = randomBytes(32)) => {
    const expanded = Buffer.from(hkdfSync('sha256', mediaKey, Buffer.alloc(32), info, 112));
    const iv = expanded.subarray(0, 16), cipherKey = expanded.subarray(16, 48), macKey = expanded.subarray(48, 80);
    const aes = createCipheriv('aes-256-cbc', cipherKey, iv);
    const enc = Buffer.concat([aes.update(data), aes.final()]);
    const mac = createHmac('sha256', macKey).update(iv).update(enc).digest().subarray(0, 10);
    const body = Buffer.concat([enc, mac]);
    return { mediaKey, body, fileSha256: createHash('sha256').update(data).digest(), fileEncSha256: createHash('sha256').update(body).digest(), fileLength: data.length };
};
const uploadEncrypted = async (sock, data, mediaType, info, mediaKey, options) => {
    const enc = encryptWaMedia(data, info, mediaKey);
    const filePath = join(tmpdir(), mediaType + '-' + randomUUID() + '-enc');
    await fs.writeFile(filePath, enc.body);
    try {
        const up = await sock.waUploadToServer(filePath, { mediaType, fileEncSha256B64: enc.fileEncSha256.toString('base64'), timeoutMs: options.timeoutMs });
        return { ...enc, directPath: up.directPath };
    } finally { await fs.unlink(filePath).catch(() => {}); }
};
export const uploadStickerPackMedia = async (sock, zip, trayData, options = {}) => {
    if (!sock?.waUploadToServer) throw new TypeError('waUploadToServer tidak tersedia buat upload sticker pack');
    const pack = await uploadEncrypted(sock, zip, 'sticker-pack', 'WhatsApp Sticker Pack Keys', undefined, options);
    const thumb = await uploadEncrypted(sock, trayData, 'thumbnail-sticker-pack', 'WhatsApp Sticker Pack Thumbnail Keys', pack.mediaKey, options);
    return {
        uploaded: { directPath: pack.directPath, mediaKey: pack.mediaKey, fileSha256: pack.fileSha256, fileEncSha256: pack.fileEncSha256, fileLength: pack.fileLength, mediaKeyTimestamp: Math.floor(Date.now() / 1000) },
        thumbnailDirectPath: thumb.directPath,
        thumbnailSha256: thumb.fileSha256,
        thumbnailEncSha256: thumb.fileEncSha256,
        thumbnailHeight: 252,
        thumbnailWidth: 252,
        imageDataHash: createHash('sha256').update(trayData).digest('base64')
    };
};
export const sendStickerPack = async (sock, jid, input = {}, options = {}) => {
    if (!sock?.sendMessage && !sock?.relayMessage) throw new TypeError('sock.sendMessage tidak tersedia');
    let uploaded = input.uploaded, stickers = input.stickers, trayIconFileName = input.trayIconFileName, packSize = input.stickerPackSize, extra = {};
    const hasData = Array.isArray(stickers) && stickers.some(s => Buffer.isBuffer(s) || s instanceof Uint8Array || s?.buffer || s?.data || s?.url || s?.message || s?.quoted || stickerMsgOf(s));
    if (hasData || input.packFile) {
        let zip, trayData;
        if (hasData) {
            const built = await buildStickerPackZip(sock, input, options);
            zip = built.zip; stickers = built.stickers; trayIconFileName = built.trayIconFileName; trayData = built.trayData;
        } else {
            zip = Buffer.isBuffer(input.packFile) || input.packFile instanceof Uint8Array ? Buffer.from(input.packFile) : input.packFile.url ? await fetchBounded(input.packFile.url, options.maxPackBytes || STICKER_PACK_MAX_BYTES) : null;
            if (!zip || zip.toString('ascii', 0, 2) !== 'PK') throw new TypeError('packFile wajib zip pack asli');
            trayData = input.trayIcon ? await resizeTray252(await resolveStickerData(sock, input.trayIcon, options)) : zip;
            trayIconFileName = trayIconFileName || 'tray_icon.webp';
        }
        packSize = zip.length;
        const res = await uploadStickerPackMedia(sock, zip, trayData, options);
        uploaded = res.uploaded; extra = res;
    }
    if (!uploaded?.directPath || !uploaded?.mediaKey) throw new TypeError('sticker pack wajib stickers berisi buffer/url/message quoted atau packFile zip, uploaded sticker tunggal bikin corrupt');
    if (input.uploaded && !input.uploadedIsPack && !hasData && !input.packFile) throw new TypeError('uploaded sticker tunggal bukan zip pack, isi stickers pakai message quoted/buffer/url atau uploadedIsPack:true kalau memang zip pack terupload');
    const content = makeStickerPackContent({ ...input, ...extra, stickers, uploaded, trayIconFileName, stickerPackSize: packSize, stickerPackOrigin: input.stickerPackOrigin ?? 2 });
    if (sock.relayMessage && options.relay !== false) {
        const id = options.messageId;
        await sock.relayMessage(jid, content, id ? { messageId: id } : {});
        return { key: { remoteJid: jid, fromMe: true, id }, message: content };
    }
    return sock.sendMessage(jid, content, options);
};

export const classifyMediaRetryError = err => {
    const status = Number(err?.output?.statusCode || err?.statusCode || err?.data?.status || err?.status || 0) || null;
    return { status, gone: status === 404 || status === 410, retryable: status === 404 || status === 410 || status === 408 || status >= 500 };
};
export const MEDIA_REUPLOAD_TYPES = Object.freeze(['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage', 'ptvMessage', 'instantImageMessage', 'instantVideoMessage']);
export const getMediaReuploadTarget = message => {
    if (!message?.key?.id || !message?.key?.remoteJid || !message?.message) throw new TypeError('message wajib {key:{id,remoteJid}, message} pesan media yang gagal download');
    let content = message.message;
    for (let i = 0; i < 5; i++) {
        const inner = content?.ephemeralMessage || content?.viewOnceMessage || content?.viewOnceMessageV2 || content?.viewOnceMessageV2Extension || content?.documentWithCaptionMessage || content?.editedMessage || content?.associatedChildMessage || content?.groupStatusMessage || content?.groupStatusMessageV2 || content?.audioStickerMessage || content?.spoilerMessage || content?.groupStatusMentionMessage;
        if (!inner?.message) break;
        content = inner.message;
    }
    const mediaType = MEDIA_REUPLOAD_TYPES.find(t => content?.[t]);
    const media = mediaType ? content[mediaType] : null;
    if (!media) throw new TypeError('pesan bukan media yang bisa diminta reupload');
    if (!media.mediaKey?.length) throw new TypeError('mediaKey kosong, stanza reupload tidak bisa dibuat');
    const participant = message.key.participant || message.participant || undefined;
    return { mediaType, media, participant, key: drop({ ...message.key, participant }) };
};
export const requestMediaReupload = async (sock, message, options = {}) => {
    const target = getMediaReuploadTarget(message);
    const update = options.updateMediaMessage || sock?.updateMediaMessage;
    if (!update) throw new TypeError('sock.updateMediaMessage tidak tersedia');
    const msg = { ...message, key: target.key };
    const attempts = Math.max(1, Math.min(3, options.attempts || 1));
    const timeoutMs = options.timeoutMs === undefined ? 30000 : Math.max(0, Number(options.timeoutMs) || 0);
    const beforePath = target.media.directPath;
    let lastErr;
    for (let i = 0; i < attempts; i++) {
        try {
            const run = Promise.resolve().then(() => update(msg, { timeoutMs }));
            if (timeoutMs) {
                let timer;
                try {
                    await Promise.race([run, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('media reupload timeout, pengirim belum membalas'), { statusCode: 408 })), timeoutMs); })]);
                }
                finally { clearTimeout(timer); }
            }
            else await run;
            if (options.full) return msg;
            return drop({
                status: 'updated',
                ok: true,
                id: target.key.id,
                remoteJid: target.key.remoteJid,
                participant: target.participant,
                mediaType: target.mediaType,
                attempts: i + 1,
                changed: target.media.directPath !== beforePath,
                directPath: target.media.directPath,
                url: target.media.url
            });
        }
        catch (err) {
            lastErr = err;
            if (!classifyMediaRetryError(err).retryable || i === attempts - 1) {
                if (options.soft) return drop({ status: 'failed', ok: false, id: target.key.id, remoteJid: target.key.remoteJid, participant: target.participant, mediaType: target.mediaType, attempts: i + 1, error: String(err?.message || err), errorCode: classifyMediaRetryError(err).status });
                throw err;
            }
            await delay(options.delayMs ?? 1000);
        }
    }
    throw lastErr;
};

export const parseGroupInviteCode = input => {
    const raw = String(req(input, 'link/code grup')).trim();
    const m = raw.match(/(?:chat\.whatsapp\.com\/|invite\/)([A-Za-z0-9_-]{10,})/) || raw.match(/^([A-Za-z0-9_-]{10,})$/);
    if (!m) throw new TypeError('link/code grup tidak dikenali');
    return m[1];
};
export const classifyGroupJoinError = err => {
    const status = Number(err?.output?.statusCode || err?.statusCode || err?.data?.status || 0) || null;
    const text = String(err?.message || err || '').toLowerCase();
    if (status === 401 || status === 403 || /approval|pending|request/.test(text)) return { status: 'pending', code: status };
    if (status === 404 || status === 410 || /not.?found|invalid|revoked/.test(text)) return { status: 'invalid', code: status };
    if (status === 409 || /already/.test(text)) return { status: 'already', code: status };
    return { status: 'error', code: status };
};
export const joinGroupViaLink = async (sock, link, options = {}) => {
    if (!sock?.groupAcceptInvite) throw new TypeError('sock.groupAcceptInvite tidak tersedia');
    const code = parseGroupInviteCode(link);
    let info;
    if (options.info && sock.groupGetInviteInfo) {
        try { info = await sock.groupGetInviteInfo(code); } catch { info = undefined; }
    }
    try {
        const jid = await sock.groupAcceptInvite(code);
        return drop({ status: jid ? 'joined' : 'pending', jid, code, info });
    }
    catch (err) {
        const c = classifyGroupJoinError(err);
        if (c.status === 'error' && !options.soft) throw err;
        return drop({ status: c.status, code, info, error: String(err?.message || err), errorCode: c.code });
    }
};

export const normalizeBroadcastRecipients = recipients => {
    const list = [...new Set([].concat(recipients || []).map(r => {
        const raw = String(r).trim();
        if (!raw) return null;
        if (raw.includes('@')) return raw;
        const digits = raw.replace(/\D/g, '');
        return digits ? digits + '@s.whatsapp.net' : null;
    }).filter(Boolean))];
    if (!list.length) throw new TypeError('recipients wajib minimal 1');
    if (list.length > 256) throw new TypeError('recipients maksimal 256 per broadcast');
    return list;
};
export const createBroadcastListStore = () => {
    const lists = new Map();
    return {
        set: (name, recipients) => { const list = normalizeBroadcastRecipients(recipients); lists.set(String(req(name, 'name')), list); return list; },
        get: name => lists.get(String(name)) ? [...lists.get(String(name))] : undefined,
        remove: name => lists.delete(String(name)),
        list: () => [...lists.entries()].map(([name, recipients]) => ({ name, recipients: [...recipients], count: recipients.length })),
        add: (name, recipients) => { const cur = lists.get(String(name)) || []; return lists.set(String(name), normalizeBroadcastRecipients([...cur, ...[].concat(recipients)])), lists.get(String(name)); }
    };
};
export const sendBroadcastList = async (sock, recipients, content, options = {}) => {
    if (!sock?.sendMessage) throw new TypeError('sock.sendMessage tidak tersedia');
    const list = normalizeBroadcastRecipients(recipients);
    const results = options.collectResults ? [] : undefined;
    const failures = [];
    let sent = 0;
    for (const jid of list) {
        try { const message = await sock.sendMessage(jid, content, options); sent++; results?.push({ jid, ok: true, message }); }
        catch (err) { failures.push({ jid, error: String(err?.message || err) }); results?.push({ jid, ok: false, error: String(err?.message || err) }); if (options.stopOnError) break; }
        await delay(options.delayMs ?? 250);
    }
    return drop({ total: list.length, sent, failed: failures.length, failures, results });
};

export const NEWSLETTER_MEDIA_TYPES = Object.freeze(['image', 'video', 'audio', 'document', 'sticker']);
export const uploadNewsletterMedia = async (sock, jid, content = {}, options = {}) => {
    if (!String(jid || '').endsWith('@newsletter')) throw new TypeError('jid wajib @newsletter');
    const mediaType = NEWSLETTER_MEDIA_TYPES.find(t => content[t] !== undefined);
    if (!mediaType) throw new TypeError('content wajib salah satu image/video/audio/document/sticker');
    const prepare = options.prepare || sock?.prepareWAMessageMedia;
    if (!prepare) throw new TypeError('prepareWAMessageMedia tidak tersedia');
    const prepared = await prepare(content, { upload: sock.waUploadToServer, jid, logger: options.logger, mediaCache: options.mediaCache });
    const message = prepared[mediaType + 'Message'] || {};
    return drop({
        mediaType,
        plaintext: true,
        reusable: true,
        url: message.url,
        directPath: message.directPath,
        fileSha256: message.fileSha256,
        fileLength: message.fileLength,
        mimetype: message.mimetype,
        handle: message.handle || message.mediaId || message.fbid,
        message,
        content: prepared
    });
};
export const newsletterMediaUrl = (media = {}, host = 'mmg.whatsapp.net') => {
    if (media.url) return media.url;
    if (media.directPath) return 'https://' + host + (media.directPath.startsWith('/') ? media.directPath : '/' + media.directPath);
    throw new TypeError('media wajib url atau directPath');
};
export const downloadNewsletterMedia = async (media = {}, options = {}) => {
    const url = newsletterMediaUrl(media, options.host);
    const host = new URL(url).hostname;
    if (!host.endsWith('.whatsapp.net') && host !== 'whatsapp.net' && !options.allowAnyHost) throw new TypeError('url media bukan host WhatsApp');
    const fetchFn = options.fetch || globalThis.fetch;
    if (!fetchFn) throw new TypeError('fetch tidak tersedia');
    const res = await fetchFn(url, { headers: options.headers });
    if (!res.ok) throw new Error('download newsletter media gagal ' + res.status);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (media.fileSha256) {
        const expected = Buffer.isBuffer(media.fileSha256) || media.fileSha256 instanceof Uint8Array ? Buffer.from(media.fileSha256).toString('hex') : Buffer.from(String(media.fileSha256), 'base64').toString('hex');
        const actual = createHash('sha256').update(buffer).digest('hex');
        if (expected && expected !== actual && !options.skipHashCheck) throw new Error('sha256 newsletter media tidak cocok');
    }
    return buffer;
};

export const downloadNewsletterMediaStream = async (media = {}, options = {}) => {
    const url = newsletterMediaUrl(media, options.host);
    const host = new URL(url).hostname;
    if (!host.endsWith('.whatsapp.net') && host !== 'whatsapp.net' && !options.allowAnyHost) throw new TypeError('url media bukan host WhatsApp');
    const fetchFn = options.fetch || globalThis.fetch;
    if (!fetchFn) throw new TypeError('fetch tidak tersedia');
    const res = await fetchFn(url, { headers: options.headers });
    if (!res.ok) throw new Error('download newsletter media gagal ' + res.status);
    return res.body;
};

export const streamHistoryItems = async function* (item = {}) {
    for (const chat of item.chats || item.conversations || []) {
        yield { kind: 'chat', chat };
        for (const message of chat.messages || []) yield { kind: 'message', chatId: chat.id, message: message.message || message };
    }
    for (const contact of item.contacts || []) yield { kind: 'contact', contact };
    for (const message of item.messages || []) yield { kind: 'message', chatId: message.key?.remoteJid, message };
    for (const mapping of item.lidPnMappings || item.phoneNumberToLidMappings || []) yield { kind: 'lidPnMapping', mapping };
};
export const createHistorySyncSink = (handler, options = {}) => {
    if (typeof handler !== 'function') throw new TypeError('handler wajib function');
    const stats = { chats: 0, contacts: 0, messages: 0, lidPnMappings: 0, chunks: 0 };
    const push = async item => {
        stats.chunks++;
        for await (const entry of streamHistoryItems(item)) {
            if (options.kinds && !options.kinds.includes(entry.kind)) continue;
            if (entry.kind === 'chat') stats.chats++;
            else if (entry.kind === 'contact') stats.contacts++;
            else if (entry.kind === 'message') stats.messages++;
            else if (entry.kind === 'lidPnMapping') stats.lidPnMappings++;
            await handler(entry);
        }
        return { ...stats };
    };
    return { push, stats: () => ({ ...stats }) };
};
export const onHistorySync = (sock, handler, options = {}) => {
    if (!sock?.ev?.on) throw new TypeError('sock.ev tidak tersedia');
    const sink = createHistorySyncSink(handler, options);
    const fn = data => { sink.push(data).catch(err => options.onError?.(err)); };
    sock.ev.on('messaging-history.set', fn);
    return { sink, off: () => (sock.ev.off ? sock.ev.off('messaging-history.set', fn) : sock.ev.removeListener?.('messaging-history.set', fn)) };
};
export const matchIncomingNode = (node = {}, rule = {}) => {
    if (typeof rule === 'function') return !!rule(node);
    const attrs = node.attrs || {};
    const tags = [].concat(rule.tag || rule.ignoreTag || []);
    if (tags.length && !tags.includes(node.tag)) return false;
    const froms = [].concat(rule.from || rule.ignoreFrom || []);
    if (froms.length && !froms.includes(attrs.from)) return false;
    if (rule.id && ![].concat(rule.id).includes(attrs.id)) return false;
    if (rule.ignoreKey && ![].concat(rule.ignoreKey).some(k => attrs[k] !== undefined)) return false;
    if (rule.attrs && !Object.entries(rule.attrs).every(([k, v]) => String(attrs[k]) === String(v))) return false;
    if (rule.childTag) {
        const kids = Array.isArray(node.content) ? node.content : [];
        if (!kids.some(k => [].concat(rule.childTag).includes(k?.tag))) return false;
    }
    return !!(tags.length || froms.length || rule.id || rule.ignoreKey || rule.attrs || rule.childTag);
};
export const createIncomingNodeFilter = (rule = {}) => node => !matchIncomingNode(node, rule);
export const shouldIgnoreIncomingNode = (node, filters = []) => [...filters].some(fn => {
    try { return fn(node) === false; } catch { return false; }
});

export const extractBinaryStrings = (buffer, minLength = 4) => {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const out = [];
    let cur = '';
    for (const byte of buf) {
        if (byte >= 0x20 && byte < 0x7f) cur += String.fromCharCode(byte);
        else { if (cur.length >= minLength) out.push(cur); cur = ''; }
    }
    if (cur.length >= minLength) out.push(cur);
    return out;
};
export const decodeMexArgo = (content, options = {}) => {
    if (content === undefined || content === null) return { format: 'empty', data: null };
    const buf = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : Buffer.from(String(content), 'utf-8');
    const text = buf.toString('utf-8').trim();
    if (text.startsWith('{') || text.startsWith('[')) {
        try { return { format: 'json', data: JSON.parse(text) }; } catch { }
    }
    return {
        format: 'argo-binary',
        decoded: null,
        length: buf.length,
        strings: extractBinaryStrings(buf, options.minStringLength || 4).slice(0, options.maxStrings || 100),
        previewHex: buf.subarray(0, 64).toString('hex')
    };
};
export const parseMexResult = (node, dataPath) => {
    const kids = Array.isArray(node?.content) ? node.content : [];
    const result = kids.find(k => k?.tag === 'result') || node;
    const decoded = decodeMexArgo(result?.content);
    if (decoded.format !== 'json') return decoded;
    const data = decoded.data;
    if (data?.errors?.length) throw new Error(data.errors.map(e => e.message || 'MEX error').join(', '));
    return { format: 'json', data: dataPath ? data?.data?.[dataPath] : data?.data ?? data };
};

export const parseAbPropValue = value => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value !== '' && value !== undefined && !Number.isNaN(Number(value))) return Number(value);
    return value;
};
export const parseAbPropsNode = (node = {}) => {
    const out = {};
    const walk = n => {
        if (!n || typeof n !== 'object') return;
        const attrs = n.attrs || {};
        const name = attrs.name || attrs.key || attrs.prop;
        if (name && (attrs.value !== undefined || typeof n.content === 'string')) out[name] = parseAbPropValue(attrs.value ?? n.content);
        for (const kid of Array.isArray(n.content) ? n.content : []) walk(kid);
    };
    walk(node);
    return out;
};
export const createAbPropsCatalogue = (entries = {}) => {
    const props = new Map();
    const setAll = input => {
        const obj = Array.isArray(input) ? Object.fromEntries(input.map(e => Array.isArray(e) ? e : [e.name || e.key, e.value])) : input?.tag ? parseAbPropsNode(input) : input || {};
        for (const [k, v] of Object.entries(obj)) { if (!k) continue; if (props.size >= 5000 && !props.has(String(k))) break; props.set(String(k), typeof v === 'string' ? parseAbPropValue(v) : v); }
        return props.size;
    };
    setAll(entries);
    return {
        set: setAll,
        get: (name, fallback) => props.has(String(name)) ? props.get(String(name)) : fallback,
        has: name => props.has(String(name)),
        list: () => [...props.entries()].map(([name, value]) => ({ name, value })),
        size: () => props.size,
        toObject: () => Object.fromEntries(props)
    };
};
export const buildAbPropsIq = (tag) => ({
    tag: 'iq',
    attrs: drop({ id: tag, type: 'get', to: 's.whatsapp.net', xmlns: 'w:abprops' }),
    content: [{ tag: 'props', attrs: {} }]
});
