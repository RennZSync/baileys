import { spawn } from 'child_process';
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new TypeError(n + ' wajib'); return v; };
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
export const isGif = buf => Buffer.isBuffer(buf) && buf.length >= 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8');
export const isWebp = buf => Buffer.isBuffer(buf) && buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
export const makeSoundStickerContent = (stickerMessage, audioMessage) => {
    req(stickerMessage?.directPath || stickerMessage?.url, 'stickerMessage terupload');
    req(audioMessage?.directPath || audioMessage?.url, 'audioMessage terupload');
    return { stickerMessage: { ...stickerMessage, audioMessage } };
};
export const parseSoundSticker = message => {
    const s = message?.message?.stickerMessage || message?.stickerMessage || null;
    if (!s) return null;
    return { sticker: s, audio: s.audioMessage || null, isSoundSticker: !!s.audioMessage, isAnimated: !!s.isAnimated, emojis: s.emojis || null };
};
const audioMime = audio => {
    const url = typeof audio?.url === 'string' ? audio.url.split('?')[0].toLowerCase() : '';
    if (url.endsWith('.mp3')) return 'audio/mpeg';
    if (url.endsWith('.m4a') || url.endsWith('.mp4')) return 'audio/mp4';
    if (url.endsWith('.wav')) return 'audio/wav';
    return 'audio/ogg; codecs=opus';
};
export const sendSoundSticker = async (conn, jid, { sticker, audio, stickerOptions = {}, audioOptions = {}, options = {} } = {}) => {
    if (!conn?.relayMessage || !conn?.waUploadToServer) throw new TypeError('conn.relayMessage/waUploadToServer wajib');
    req(jid, 'jid'); req(sticker, 'sticker'); req(audio, 'audio');
    const { prepareWAMessageMedia, generateWAMessageFromContent } = await import('./messages.js');
    const s = await prepareWAMessageMedia({ sticker, ...stickerOptions }, { upload: conn.waUploadToServer, jid });
    const a = await prepareWAMessageMedia({ audio, mimetype: audioMime(audio), ptt: false, ...audioOptions }, { upload: conn.waUploadToServer, jid });
    const content = makeSoundStickerContent(s.stickerMessage, a.audioMessage);
    const msg = generateWAMessageFromContent(jid, content, { userJid: conn.user?.id, quoted: options.quoted, ephemeralExpiration: options.ephemeralExpiration, messageId: options.messageId });
    await conn.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalAttributes: options.additionalAttributes, additionalNodes: options.additionalNodes });
    return msg;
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
export const gifToWebpSticker = (gif, { size = 512, fps = 15, quality = 80, timeoutMs = 60000 } = {}) => new Promise((resolve, reject) => {
    if (!isGif(gif)) return reject(new TypeError('input bukan GIF valid'));
    const args = ['-v', 'error', '-i', 'pipe:0', '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`, '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(quality), '-loop', '0', '-f', 'webp', 'pipe:1'];
    const child = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = [];
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('ffmpeg timeout')); }, timeoutMs);
    child.stdout.on('data', c => out.push(c));
    child.stderr.on('data', c => err.push(c));
    child.on('error', e => { clearTimeout(timer); reject(new Error('ffmpeg tidak tersedia: ' + e.message)); });
    child.on('close', code => {
        clearTimeout(timer);
        const buf = Buffer.concat(out);
        if (code !== 0 || !isWebp(buf)) return reject(new Error('konversi GIF gagal: ' + Buffer.concat(err).toString().slice(-300)));
        resolve(buf);
    });
    child.stdin.end(gif);
});
export const sendGifAsSticker = async (conn, jid, gif, { options, ...convertOptions } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    const webp = await gifToWebpSticker(gif, convertOptions);
    return conn.sendMessage(jid, { sticker: webp }, options);
};
