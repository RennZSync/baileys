import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new TypeError(n + ' wajib'); return v; };
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
export const isGif = buf => Buffer.isBuffer(buf) && buf.length >= 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8');
export const isWebp = buf => Buffer.isBuffer(buf) && buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
export const parseWebpInfo = b => {
    if (!isWebp(b) || b.length < 30) throw new TypeError('sticker bukan WebP valid');
    const c = b.toString('ascii', 12, 16);
    if (c === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, isAnimated: false };
    if (c === 'VP8L') return { width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)), isAnimated: false };
    if (c === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), isAnimated: (b[20] & 2) !== 0 };
    throw new TypeError('chunk WebP tidak didukung');
};
export const STICKER_SHAPES = ['crop', 'fit', 'rounded', 'circle', 'squircle'];
export const normalizeStickerShape = (shape, fallback = 'fit') => {
    const v = String(shape || '').trim().toLowerCase().replace(/^-+/, '');
    if (!v) return fallback;
    if (v === 'auto') return 'auto';
    if (v === 'round') return 'rounded';
    if (v === 'square') return 'crop';
    if (!STICKER_SHAPES.includes(v)) throw new TypeError('shape sticker tidak dikenal: ' + shape + ' (crop/fit/rounded/circle/squircle)');
    return v;
};
const shapeAlpha = (shape, size, radius) => {
    const c = (size - 1) / 2;
    const half = size / 2;
    if (shape === 'circle') return `clip((${half}-hypot(X-${c},Y-${c})+0.5)*255,0,255)`;
    if (shape === 'rounded') {
        const r = Math.min(half, Math.max(1, radius ?? Math.round(size * 0.1875)));
        const dx = `max(abs(X-${c})-(${half}-${r}),0)`;
        const dy = `max(abs(Y-${c})-(${half}-${r}),0)`;
        return `clip((${r}-hypot(${dx},${dy})+0.5)*255,0,255)`;
    }
    if (shape === 'squircle') return `clip((1-pow(abs((X-${c})/${half}),4)-pow(abs((Y-${c})/${half}),4))*${size * 2},0,255)`;
    return null;
};
export const stickerShapeFilter = (shape, { size = 512, radius } = {}) => {
    const mode = normalizeStickerShape(shape);
    const base = mode === 'fit'
        ? `scale=${size}:${size}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`
        : `scale=${size}:${size}:force_original_aspect_ratio=increase:flags=lanczos,crop=${size}:${size}`;
    const alpha = shapeAlpha(mode, size, radius);
    if (!alpha) return base + ',format=rgba';
    return base + `,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${alpha}'`;
};
const isVideoBuffer = buf => Buffer.isBuffer(buf) && buf.length > 12 && (buf.subarray(4, 8).toString('ascii') === 'ftyp' || buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])));
const animatedStickerFilter = (shape, mode, width, fps, radius) => {
    const name = normalizeStickerShape(shape ?? mode, 'auto');
    if (name === 'crop') return `fps=${fps},crop=min(iw\\,ih):min(iw\\,ih),scale=${width}:${width}:flags=lanczos`;
    if (name === 'fit' || name === 'auto') return `fps=${fps},scale=${width}:${width}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${width}:(ow-iw)/2:(oh-ih)/2:color=black@0.0`;
    return `fps=${fps},` + stickerShapeFilter(name, { size: width, radius });
};
export const mediaToWebpSticker = async (media, { shape, mode, size = 512, fps = 15, quality = 80, radius, duration, timeoutMs = 60000 } = {}) => {
    const buf = Buffer.isBuffer(media) ? media : await toMediaBuffer(media);
    const animated = isGif(buf) || isVideoBuffer(buf) || (isWebp(buf) && parseWebpInfo(buf).isAnimated);
    const ext = isGif(buf) ? '.gif' : isVideoBuffer(buf) ? '.mp4' : isWebp(buf) ? '.webp' : '.bin';
    const tmp = path.join(os.tmpdir(), 'sticker-in-' + crypto.randomBytes(8).toString('hex') + ext);
    await fs.promises.writeFile(tmp, buf);
    try {
        if (!animated) {
            const args = ['-nostdin', '-v', 'error', '-i', tmp, '-an', '-vf', stickerShapeFilter(shape ?? mode, { size, radius }), '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality), '-f', 'webp', 'pipe:1'];
            const out = await runFfmpegTimeout(args, timeoutMs);
            if (!isWebp(out)) throw new Error('konversi sticker gagal, hasil bukan WebP');
            return out;
        }
        let width = size;
        let secs = duration ?? 10;
        let result;
        for (let i = 0; i < 30; i++) {
            const name = normalizeStickerShape(shape ?? mode, 'auto');
            const args = ['-nostdin', '-v', 'error', '-t', String(secs), '-i', tmp, '-an', '-vf', animatedStickerFilter(shape, mode, width, fps, radius), '-loop', '0', '-preset', 'default', '-fps_mode', 'passthrough', '-vcodec', 'libwebp', ...(name === 'crop' ? [] : ['-pix_fmt', 'yuva420p']), '-f', 'webp', 'pipe:1'];
            try { result = await runFfmpegTimeout(args, timeoutMs); } catch (e) {
                if (!/fps_mode/.test(e?.stderr || e?.message || '')) throw e;
                result = await runFfmpegTimeout(args.map(a => a === '-fps_mode' ? '-vsync' : a === 'passthrough' ? '0' : a), timeoutMs);
            }
            if (!isWebp(result)) throw new Error('konversi sticker gagal, hasil bukan WebP');
            if (result.length <= 1024 * 1024) break;
            if (width <= 240 && secs <= 1) break;
            if (width > 240) width = Math.max(240, width - 64);
            else { width = size; secs = Math.max(1, secs - 1); }
        }
        return result;
    } finally { fs.promises.unlink(tmp).catch(() => {}); }
};
export const videoToWebpSticker = mediaToWebpSticker;
const sha256 = b => crypto.createHash('sha256').update(b).digest();
const mediaDomainInfo = mediaKey => ({ mediaKeyDomain: 1, e2EeMediaKey: mediaKey });
export const makeSoundStickerContent = (s, a, info = {}) => {
    req(s?.directPath || s?.url, 'sticker terupload');
    req(a?.directPath || a?.url, 'audio terupload');
    return {
        messageContextInfo: { messageSecret: info.messageSecret || crypto.randomBytes(32) },
        audioStickerMessage: { message: { stickerMessage: {
            url: s.url, fileSha256: s.fileSha256, fileEncSha256: s.fileEncSha256, mediaKey: s.mediaKey,
            mimetype: 'image/webp', height: info.height || s.height || 512, width: info.width || s.width || 512,
            directPath: s.directPath, fileLength: s.fileLength, mediaKeyTimestamp: s.mediaKeyTimestamp,
            isAnimated: !!info.isAnimated, stickerSentTs: info.stickerSentTs || Date.now(),
            contextInfo: { mediaDomainInfo: mediaDomainInfo(s.mediaKey), experienceIds: [13001] },
            audioMessage: {
                url: a.url, mimetype: 'audio/ogg; codecs=opus', fileSha256: a.fileSha256, fileEncSha256: a.fileEncSha256,
                fileLength: a.fileLength, seconds: info.seconds || a.seconds || 1, ptt: true, mediaKey: a.mediaKey,
                directPath: a.directPath, mediaKeyTimestamp: a.mediaKeyTimestamp, waveform: info.waveform || a.waveform,
                contextInfo: { mediaDomainInfo: mediaDomainInfo(a.mediaKey) }
            }
        } } }
    };
};
export const parseSoundSticker = message => {
    const s = message?.message?.audioStickerMessage?.message?.stickerMessage || message?.audioStickerMessage?.message?.stickerMessage || message?.message?.stickerMessage || message?.stickerMessage || null;
    if (!s) return null;
    return { sticker: s, audio: s.audioMessage || null, isSoundSticker: !!s.audioMessage, isAnimated: !!s.isAnimated, emojis: s.emojis || null };
};
const toMediaBuffer = async media => {
    if (Buffer.isBuffer(media)) return media;
    if (media?.buffer && Buffer.isBuffer(media.buffer)) return media.buffer;
    const url = typeof media === 'string' ? media : media?.url;
    req(url, 'media url/buffer');
    const res = await fetch(url);
    if (!res.ok) throw new Error('gagal fetch media ' + res.status);
    return Buffer.from(await res.arrayBuffer());
};
const runFfmpeg = (args, input) => new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = [];
    child.stdout.on('data', c => out.push(c));
    child.stderr.on('data', c => err.push(c));
    child.on('error', e => reject(new Error('ffmpeg tidak tersedia: ' + e.message)));
    child.on('close', code => {
        if (code === 0) return resolve(Buffer.concat(out));
        const e = new Error('ffmpeg gagal: ' + Buffer.concat(err).toString().slice(-500));
        e.stderr = Buffer.concat(err).toString();
        reject(e);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
});
const runFfmpegTimeout = (args, timeoutMs) => Promise.race([runFfmpeg(args), new Promise((_, reject) => setTimeout(() => reject(new Error('ffmpeg timeout')), timeoutMs).unref?.())]);
const audioToOpus = async (input, maxSeconds = 25) => {
    const tmp = path.join(os.tmpdir(), 'as-in-' + crypto.randomBytes(8).toString('hex') + '.bin');
    await fs.promises.writeFile(tmp, input);
    const encode = af => runFfmpeg(['-nostdin', '-v', 'error', '-i', tmp, '-vn', '-map', '0:a:0', ...(af ? ['-af', af] : []), '-map_metadata', '-1', '-t', String(maxSeconds), '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', ...(af ? [] : ['-ac', '1']), '-f', 'ogg', 'pipe:1']);
    try {
        try { return await encode(); } catch (e) {
            const log = e?.stderr || e?.message || '';
            if (!/channel layout/i.test(log)) throw e;
            const n = Math.min(32, Math.max(1, Number(log.match(/(\d+) channels/)?.[1]) || 2));
            const mix = Array.from({ length: n }, (_, i) => (1 / n).toFixed(4) + '*c' + i).join('+');
            return await encode('pan=mono|c0=' + mix);
        }
    } finally { fs.promises.unlink(tmp).catch(() => {}); }
};
const oggOpusSeconds = buf => {
    const i = buf.lastIndexOf('OggS');
    if (i < 0 || i + 14 > buf.length) return 0;
    const granule = buf.readBigUInt64LE(i + 6);
    return granule === 0xffffffffffffffffn ? 0 : Number(granule) / 48000;
};
const makeWaveform = (buf, length = 64) => {
    const wf = Buffer.alloc(length);
    for (let i = 0; i < length; i++) wf[i] = 18 + ((buf.length ? buf[(i * 19 + 7) % buf.length] : i * 11) % 76);
    return wf;
};
const HKDF = { audio: 'WhatsApp Audio Keys', sticker: 'WhatsApp Image Keys' };
const uploadMedia = async (conn, plain, kind) => {
    const mediaKey = crypto.randomBytes(32);
    const k = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), HKDF[kind], 112));
    const iv = k.subarray(0, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', k.subarray(16, 48), iv);
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = crypto.createHmac('sha256', k.subarray(48, 80)).update(iv).update(enc).digest().subarray(0, 10);
    const file = Buffer.concat([enc, mac]);
    const fileEncSha256 = sha256(file);
    const tmp = path.join(os.tmpdir(), 'as-' + kind + '-' + crypto.randomBytes(8).toString('hex') + '.enc');
    await fs.promises.writeFile(tmp, file);
    try {
        const res = await conn.waUploadToServer(tmp, { fileEncSha256B64: fileEncSha256.toString('base64'), mediaType: kind });
        if (!res?.directPath) throw new Error('upload ' + kind + ' tidak mengembalikan directPath');
        return { url: res.mediaUrl || 'https://mmg.whatsapp.net' + res.directPath, directPath: res.directPath, mediaKey, fileEncSha256, fileSha256: sha256(plain), fileLength: plain.length, mediaKeyTimestamp: Math.floor(Date.now() / 1000) };
    } finally { fs.promises.unlink(tmp).catch(() => {}); }
};
export const sendSoundSticker = async (conn, jid, { sticker, audio, shape, mode, options = {} } = {}) => {
    if (!conn?.relayMessage || !conn?.waUploadToServer) throw new TypeError('conn.relayMessage/waUploadToServer wajib');
    req(jid, 'jid'); req(sticker, 'sticker');
    const rawSticker = await toMediaBuffer(sticker);
    const stickerShape = shape ?? mode ?? options.shape ?? options.mode ?? sticker?.shape ?? sticker?.mode;
    if (!audio && !isVideoBuffer(rawSticker)) req(audio, 'audio');
    const animated = isGif(rawSticker) || isVideoBuffer(rawSticker) || (isWebp(rawSticker) && parseWebpInfo(rawSticker).isAnimated);
    const maxSeconds = options.maxSeconds ?? 25;
    const stickerSeconds = animated ? Math.min(options.stickerSeconds ?? options.duration ?? 10, 10) : (options.stickerSeconds ?? options.duration);
    const stickerBuf = isWebp(rawSticker) && !animated && !stickerShape ? rawSticker : await mediaToWebpSticker(rawSticker, { shape: stickerShape, size: options.size, fps: options.fps, quality: options.quality, radius: options.radius, duration: stickerSeconds });
    const webp = parseWebpInfo(stickerBuf);
    const opus = await audioToOpus(audio ? await toMediaBuffer(audio) : rawSticker, maxSeconds);
    const seconds = Math.max(1, Math.round(oggOpusSeconds(opus) || 1));
    const [a, s] = await Promise.all([uploadMedia(conn, opus, 'audio'), uploadMedia(conn, stickerBuf, 'sticker')]);
    const content = makeSoundStickerContent(s, a, { ...webp, seconds, waveform: makeWaveform(opus) });
    const id = await conn.relayMessage(jid, content, { messageId: options.messageId, additionalAttributes: options.additionalAttributes, additionalNodes: options.additionalNodes });
    return { key: { id, remoteJid: jid, fromMe: true }, message: content };
};
export const makeStickerAction = (sticker = {}, { isFavorite } = {}) => {
    const s = sticker?.message?.stickerMessage || sticker?.stickerMessage || sticker;
    req(s?.directPath || s?.url, 'sticker terupload');
    return drop({
        url: s.url, mediaKey: s.mediaKey, mimetype: s.mimetype || 'image/webp',
        height: s.height, width: s.width, directPath: s.directPath,
        fileLength: s.fileLength, isFavorite: isFavorite ?? s.isFavorite ?? true,
        isLottie: s.isLottie, imageHash: s.imageHash || (s.fileSha256 ? Buffer.from(s.fileSha256).toString('base64') : undefined),
        audio: s.audioMessage ? drop({ url: s.audioMessage.url, mimetype: s.audioMessage.mimetype, fileLength: s.audioMessage.fileLength, seconds: s.audioMessage.seconds, mediaKey: s.audioMessage.mediaKey, directPath: s.audioMessage.directPath, mediaKeyTimestamp: s.audioMessage.mediaKeyTimestamp, waveform: s.audioMessage.waveform }) : undefined
    });
};
export const makeStickerSyncMutations = (stickers, { isFavorite = true, max = 100 } = {}) => {
    if (!Array.isArray(stickers) || !stickers.length) throw new TypeError('stickers wajib array minimal 1');
    if (stickers.length > max) throw new RangeError('stickers maksimal ' + max);
    return stickers.map(sticker => {
        const action = makeStickerAction(sticker, { isFavorite });
        return { syncAction: { stickerAction: action }, index: ['sticker', action.imageHash || action.directPath], type: 'regular_low', apiVersion: 2, operation: 0 };
    });
};
export const bulkFavoriteStickers = async (conn, stickers, { isFavorite = true } = {}) => {
    if (!conn?.chatModify) throw new TypeError('conn.chatModify wajib');
    const mutations = makeStickerSyncMutations(stickers, { isFavorite });
    const results = [];
    for (const mutation of mutations) {
        try { await conn.chatModify({ stickerAction: mutation.syncAction.stickerAction }, ''); results.push({ ok: true, index: mutation.index }); }
        catch (error) { results.push({ ok: false, index: mutation.index, error: error.message }); }
    }
    return { total: results.length, ok: results.filter(r => r.ok).length, results };
};
export const gifToWebpSticker = async (gif, { shape, mode, ...options } = {}) => {
    if (!isGif(gif)) throw new TypeError('input bukan GIF valid');
    return mediaToWebpSticker(gif, { shape: shape ?? mode, ...options });
};
export const sendGifAsSticker = async (conn, jid, gif, { options, shape, mode, ...convertOptions } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    const webp = await gifToWebpSticker(gif, { shape: shape ?? mode ?? options?.shape ?? options?.mode, ...convertOptions });
    return conn.sendMessage(jid, { sticker: webp }, options);
};
