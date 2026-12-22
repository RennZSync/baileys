import { randomBytes } from 'crypto';
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new TypeError(n + ' wajib'); return v; };
export const GROUP_STATUS_EXPERIMENTAL = 'group status audience: pola plugin swgc RennZSync, render WA asli belum terverifikasi ulang dari lib';
export const GROUP_STATUS_COLORS = Object.freeze({
    biru: 0x1e88e5, hijau: 0x25d366, kuning: 0xffd600, jingga: 0xff9800,
    merah: 0xe53935, ungu: 0x8e24aa, abu: 0x9e9e9e, hitam: 0x000000,
    putih: 0xffffff, cyan: 0x00bcd4
});
export const toArgbColor = (color, fallback) => {
    if (color === undefined || color === null || color === '') return fallback;
    if (typeof color === 'number' && Number.isFinite(color)) return (color > 0xffffff ? color : 0xff000000 | color) >>> 0;
    const name = String(color).trim().toLowerCase();
    if (GROUP_STATUS_COLORS[name] !== undefined) return (0xff000000 | GROUP_STATUS_COLORS[name]) >>> 0;
    const hex = name.replace(/^#/, '');
    if (/^[0-9a-f]{6}$/.test(hex)) return (0xff000000 | parseInt(hex, 16)) >>> 0;
    if (/^[0-9a-f]{8}$/.test(hex)) return parseInt(hex, 16) >>> 0;
    throw new TypeError('backgroundColor tidak dikenal: ' + color);
};
export const makeGroupStatusContext = ({ listName = 'RennZSync', listEmoji = '✨', audienceType = 2, expiration = 86400, mentions } = {}) => ({
    expiration,
    disappearingMode: { initiator: 0 },
    featureEligibilities: { cannotBeRanked: false, canBeReshared: true, canReceiveMultiReact: true },
    statusSourceType: 4,
    statusAttributions: [{ type: 10 }],
    isGroupStatus: true,
    statusAudienceMetadata: { audienceType, listName: String(listName), listEmoji: String(listEmoji) },
    ...(mentions?.length ? { mentionedJid: mentions } : {})
});
const freshSource = v => Buffer.isBuffer(v) ? Buffer.from(v) : v && typeof v === 'object' ? { ...v, ...(Buffer.isBuffer(v.buffer) ? { buffer: Buffer.from(v.buffer) } : {}) } : v;
const sdSource = async (kind, source) => {
    if (!Buffer.isBuffer(source)) return freshSource(source);
    const sharp = await import('sharp').then(m => m.default).catch(() => null);
    if (!sharp) return Buffer.from(source);
    try {
        return kind === 'image'
            ? await sharp(source).rotate().resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer()
            : Buffer.from(source);
    } catch { return Buffer.from(source); }
};
const checkMedia = (msg, key) => {
    for (const f of ['directPath', 'mediaKey', 'fileSha256', 'fileEncSha256']) if (!msg?.[f]?.length) throw new TypeError('upload ' + key + ' rusak: ' + f + ' kosong');
    if (!Number(msg.fileLength)) throw new TypeError('upload ' + key + ' rusak: fileLength kosong');
    return msg;
};
const MEDIA_KEYS = [['image', 'imageMessage'], ['video', 'videoMessage'], ['audio', 'audioMessage'], ['sticker', 'stickerMessage']];
export const GROUP_STATUS_HD = Object.freeze({
    image: Object.freeze({ parentPairedMediaType: 3, childPairedMediaType: 4, associationType: 10 }),
    video: Object.freeze({ parentPairedMediaType: 1, childPairedMediaType: 2, associationType: 5 })
});
export const GROUP_STATUS_HD_MODES = Object.freeze(['fallback', 'parent-only', 'child-first', 'no-meta', 'dual']);
export const sendGroupStatus = async (sock, jid, input = {}, options = {}) => {
    if (!sock?.relayMessage) throw new TypeError('sock.relayMessage tidak tersedia');
    if (!String(req(jid, 'jid')).endsWith('@g.us')) throw new TypeError('jid harus grup @g.us');
    const contextInfo = { ...makeGroupStatusContext(input), ...(input.contextInfo || {}) };
    const messageId = options.messageId || randomBytes(16).toString('hex').toUpperCase();
    const relayOpts = {
        ...options,
        messageId,
        additionalNodes: [{ tag: 'meta', attrs: { is_group_status: 'true' } }, ...(options.additionalNodes || [])]
    };
    delete relayOpts.generateWAMessageContent;
    const messageContextInfo = { messageSecret: randomBytes(32) };
    const media = MEDIA_KEYS.find(([k]) => input[k] !== undefined && input[k] !== null);
    const hdModeInput = input.hdMode ?? options.hdMode;
    const hd = input.hd ?? options.hd ?? (hdModeInput ? true : undefined);
    const hdMode = hd ? String(hdModeInput || 'fallback') : undefined;
    if (hdMode && !GROUP_STATUS_HD_MODES.includes(hdMode)) throw new TypeError('hdMode tidak dikenal: ' + hdMode + ' (fallback|parent-only|child-first|no-meta|dual)');
    if (hd && (!media || !GROUP_STATUS_HD[media[0]])) throw new TypeError('hd cuma buat image/video group status');
    const dual = hd && ['child-first', 'no-meta', 'dual'].includes(hdMode);
    let content;
    if (media) {
        const [kind, key] = media;
        const generate = options.generateWAMessageContent || sock.generateWAMessageContent;
        if (!generate) throw new TypeError('generateWAMessageContent tidak tersedia buat upload media group status');
        const caption = input.caption ?? input.text;
        const parentSource = dual || hdMode === 'fallback' ? await sdSource(kind, input[kind]) : freshSource(hdMode === 'parent-only' && hd !== true ? hd : input[kind]);
        const payload = kind === 'audio'
            ? { audio: input.audio, ptt: input.ptt ?? true, mimetype: input.mimetype || 'audio/ogg; codecs=opus' }
            : kind === 'sticker' ? { sticker: input.sticker } : { [kind]: parentSource, ...(caption ? { caption } : {}) };
        const built = await generate(payload, { upload: sock.waUploadToServer, jid });
        const msg = checkMedia(built?.[key], key);
        if (!msg) throw new TypeError('upload media group status gagal: ' + key + ' kosong');
        msg.contextInfo = { ...(msg.contextInfo || {}), ...contextInfo, ...(dual ? { pairedMediaType: GROUP_STATUS_HD[kind].parentPairedMediaType } : {}) };
        content = { [key]: msg, messageContextInfo };
        if (dual) {
            const childId = randomBytes(16).toString('hex').toUpperCase();
            const childBuilt = await generate({ [kind]: freshSource(hd === true ? input[kind] : hd) }, { upload: sock.waUploadToServer, jid });
            const childMsg = checkMedia(childBuilt?.[key], key);
            if (!childMsg) throw new TypeError('upload media HD group status gagal: ' + key + ' kosong');
            childMsg.contextInfo = {
                ...(childMsg.contextInfo || {}),
                expiration: contextInfo.expiration,
                pairedMediaType: GROUP_STATUS_HD[kind].childPairedMediaType
            };
            delete childMsg.caption;
            const childContent = {
                [key]: childMsg,
                messageContextInfo: {
                    messageSecret: randomBytes(32),
                    messageAssociation: {
                        parentMessageKey: { remoteJid: jid, fromMe: true, id: messageId },
                        associationType: GROUP_STATUS_HD[kind].associationType
                    }
                }
            };
            const noMeta = hdMode === 'no-meta';
            const parentOpts = noMeta ? { ...relayOpts, additionalNodes: (options.additionalNodes || []) } : relayOpts;
            const childOpts = { ...relayOpts, messageId: childId, additionalNodes: (options.additionalNodes || []) };
            if (hdMode === 'child-first') {
                await sock.relayMessage(jid, childContent, childOpts);
                await sock.relayMessage(jid, content, parentOpts);
            } else {
                await sock.relayMessage(jid, content, parentOpts);
                await sock.relayMessage(jid, childContent, childOpts);
            }
            return { key: { remoteJid: jid, fromMe: true, id: messageId }, message: content, hdMode, hdApplied: true, hd: { key: { remoteJid: jid, fromMe: true, id: childId }, message: childContent } };
        }
        if (hd) {
            await sock.relayMessage(jid, content, relayOpts);
            return { key: { remoteJid: jid, fromMe: true, id: messageId }, message: content, hdMode, hdApplied: hdMode === 'parent-only' };
        }
    } else {
        const text = req(input.text ?? input.caption, 'text');
        const backgroundArgb = toArgbColor(input.backgroundColor ?? input.backgroundArgb, 0xff25d366);
        const textArgb = toArgbColor(input.textColor ?? input.textArgb, backgroundArgb === 0xffffffff ? 0xff000000 : 0xffffffff);
        content = {
            extendedTextMessage: { text: String(text), textArgb, backgroundArgb, font: input.font ?? 7, contextInfo },
            messageContextInfo
        };
    }
    await sock.relayMessage(jid, content, relayOpts);
    return { key: { remoteJid: jid, fromMe: true, id: messageId }, message: content };
};
