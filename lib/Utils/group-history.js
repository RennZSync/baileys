/**
 * group-history.js — kirim history grup ke member baru join (rz20).
 *
 * Terkonfirmasi proto (WAProto gabungan):
 * - Message.messageHistoryBundle (70): { mimetype, fileSha256, mediaKey,
 *   fileEncSha256, directPath, mediaKeyTimestamp, contextInfo,
 *   messageHistoryMetadata } — bundle terenkripsi mirip media message,
 *   stanza mediatype 'group_history' dikenal relay.
 * - Message.messageHistoryNotice (102): { contextInfo,
 *   messageHistoryMetadata, botHistoryShareSyncMetadata }.
 * - MessageHistoryMetadata: { historyReceivers[], nonHistoryReceivers[],
 *   oldestMessageTimestampInWindow, oldestMessageTimestampInBundle,
 *   messageCount, includesChatTheme }.
 * - GroupHistory: { messages[], commentMessages[],
 *   outOfWindowPinnedMessages[], themeMessage } (WebMessageInfo).
 *
 * Belum terkonfirmasi WA asli: mimetype bundle, media path/HKDF upload
 * khusus group_history, dan apakah notice saja memicu klien member
 * baru mengunduh history. Mode 'notice' (default) hanya mengirim
 * messageHistoryNotice + tag member; mode 'bundle' mengenkripsi
 * GroupHistory proto dan mengupload lewat jalur media document
 * (best-effort, label eksperimental) lalu mengirim
 * messageHistoryBundle. Jangan anggap pasti tampil di member baru
 * sebelum tes WA asli.
 */
import { proto } from '../../WAProto/index.js';

export const GROUP_HISTORY_SHARE_EXPERIMENTAL = 'shareHistoryMessage: field proto bundle/notice/metadata terkonfirmasi, mimetype+jalur upload bundle dan render klien member baru belum terverifikasi WA asli';
export const GROUP_HISTORY_BUNDLE_MIMETYPE = 'application/octet-stream';

const req = (v, name) => { if (v === undefined || v === null || v === '') throw new TypeError(`${name} wajib diisi`); return v; };

// Terima jid, nomor, '@628...', atau array campuran -> jid penerima.
export const normalizeHistoryReceiver = (member) => {
    const one = (m) => {
        const s = String(req(m, 'memberJid')).trim().replace(/^@/, '');
        if (s.endsWith('@s.whatsapp.net') || s.endsWith('@lid')) return s;
        const digits = s.replace(/[^\d]/g, '');
        if (!digits) throw new TypeError(`memberJid tidak valid: ${m}`);
        return `${digits}@s.whatsapp.net`;
    };
    return (Array.isArray(member) ? member : [member]).map(one);
};

const messageTimestampOf = (m) => {
    const ts = m?.messageTimestamp ?? m?.timestamp;
    const n = typeof ts === 'object' && ts !== null ? Number(ts.low ?? ts) : Number(ts);
    return Number.isFinite(n) && n > 0 ? n : null;
};

export const makeMessageHistoryMetadata = ({ receivers, memberJid, nonReceivers, messages = [], includesChatTheme } = {}) => {
    const historyReceivers = normalizeHistoryReceiver(receivers ?? memberJid);
    const stamps = messages.map(messageTimestampOf).filter(Boolean);
    const oldest = stamps.length ? Math.min(...stamps) : undefined;
    return {
        historyReceivers,
        ...(nonReceivers?.length ? { nonHistoryReceivers: normalizeHistoryReceiver(nonReceivers) } : {}),
        ...(oldest ? { oldestMessageTimestampInWindow: oldest, oldestMessageTimestampInBundle: oldest } : {}),
        messageCount: messages.length,
        ...(includesChatTheme !== undefined ? { includesChatTheme: !!includesChatTheme } : {})
    };
};

export const makeMessageHistoryNoticeContent = ({ memberJid, receivers, nonReceivers, messages = [], metadata, contextInfo, tag = true } = {}) => {
    const meta = metadata ?? makeMessageHistoryMetadata({ receivers, memberJid, nonReceivers, messages });
    return {
        messageHistoryNotice: {
            contextInfo: {
                ...(tag ? { mentionedJid: meta.historyReceivers } : {}),
                ...contextInfo
            },
            messageHistoryMetadata: meta
        }
    };
};

export const makeMessageHistoryBundleContent = ({ mimetype = GROUP_HISTORY_BUNDLE_MIMETYPE, fileSha256, mediaKey, fileEncSha256, directPath, mediaKeyTimestamp, memberJid, receivers, nonReceivers, messages = [], metadata, contextInfo, tag = true } = {}) => {
    const meta = metadata ?? makeMessageHistoryMetadata({ receivers, memberJid, nonReceivers, messages });
    return {
        messageHistoryBundle: {
            mimetype,
            fileSha256: req(fileSha256, 'fileSha256'),
            mediaKey: req(mediaKey, 'mediaKey'),
            fileEncSha256: req(fileEncSha256, 'fileEncSha256'),
            directPath: req(directPath, 'directPath'),
            mediaKeyTimestamp: mediaKeyTimestamp ?? Math.floor(Date.now() / 1000),
            contextInfo: {
                ...(tag ? { mentionedJid: meta.historyReceivers } : {}),
                ...contextInfo
            },
            messageHistoryMetadata: meta
        }
    };
};

// Normalisasi pesan masuk jadi WebMessageInfo ramping untuk bundle.
export const toHistoryWebMessageInfo = (m) => {
    if (!m || typeof m !== 'object') throw new TypeError('messages harus array objek pesan');
    return {
        key: req(m.key, 'message.key'),
        message: req(m.message, 'message.message'),
        ...(messageTimestampOf(m) ? { messageTimestamp: messageTimestampOf(m) } : {}),
        ...(m.participant || m.key.participant ? { participant: m.participant ?? m.key.participant } : {}),
        ...(m.pushName ? { pushName: m.pushName } : {}),
        ...(m.status !== undefined ? { status: m.status } : {})
    };
};

export const encodeGroupHistory = ({ messages = [], commentMessages, pinnedMessages, themeMessage } = {}) => {
    if (!Array.isArray(messages) || !messages.length) throw new TypeError('messages wajib array minimal 1 untuk bundle history');
    return Buffer.from(proto.GroupHistory.encode(proto.GroupHistory.create({
        messages: messages.map(toHistoryWebMessageInfo),
        ...(commentMessages?.length ? { commentMessages: commentMessages.map(toHistoryWebMessageInfo) } : {}),
        ...(pinnedMessages?.length ? { outOfWindowPinnedMessages: pinnedMessages.map(toHistoryWebMessageInfo) } : {}),
        ...(themeMessage ? { themeMessage: toHistoryWebMessageInfo(themeMessage) } : {})
    })).finish());
};

/**
 * conn.shareHistoryMessage(groupJid, memberJid, messages, options?)
 * memberJid: jid / nomor / '@628...' / array. messages: array pesan
 * grup (WAMessage) atau options { messages, mode, ... }.
 * options.mode: 'notice' (default) | 'bundle' (eksperimental, butuh
 * client.upload/waUploadToServer atau options.uploaded).
 */
export async function shareHistoryMessage(client, groupJid, memberJid, messagesOrOptions = [], maybeOptions = {}) {
    if (!client || typeof client.sendMessage !== 'function') throw new Error('Socket is required (client.sendMessage)');
    if (typeof groupJid !== 'string' || !groupJid.endsWith('@g.us')) throw new TypeError('groupJid harus JID grup @g.us');
    const options = Array.isArray(messagesOrOptions) ? { ...maybeOptions, messages: messagesOrOptions } : { ...messagesOrOptions, ...maybeOptions };
    const { messages = [], mode = 'notice', quoted, ...rest } = options;
    const receivers = normalizeHistoryReceiver(memberJid);
    if (mode === 'notice') {
        const content = makeMessageHistoryNoticeContent({ receivers, messages, ...rest });
        const msg = await client.sendMessage(groupJid, content, quoted ? { quoted } : {});
        return { mode, receivers, message: msg, experimental: GROUP_HISTORY_SHARE_EXPERIMENTAL };
    }
    if (mode !== 'bundle') throw new TypeError("mode must be 'notice' or 'bundle'");
    let uploaded = rest.uploaded;
    if (!uploaded) {
        const upload = rest.upload ?? client.upload ?? client.waUploadToServer;
        if (typeof upload !== 'function') {
            throw new Error("mode 'bundle' butuh client.upload/waUploadToServer atau options.uploaded {fileSha256,mediaKey,fileEncSha256,directPath}");
        }
        const { encryptedStream } = await import('./messages-media.js');
        const bundleBytes = encodeGroupHistory({ messages, commentMessages: rest.commentMessages, pinnedMessages: rest.pinnedMessages, themeMessage: rest.themeMessage });
        const mediaType = rest.mediaType ?? 'document';
        const enc = await encryptedStream(bundleBytes, mediaType, {});
        const { directPath } = await upload(enc.encFilePath, {
            fileEncSha256B64: enc.fileEncSha256.toString('base64'),
            mediaType,
            timeoutMs: rest.mediaUploadTimeoutMs
        });
        uploaded = {
            fileSha256: enc.fileSha256,
            mediaKey: enc.mediaKey,
            fileEncSha256: enc.fileEncSha256,
            directPath,
            mediaKeyTimestamp: Math.floor(Date.now() / 1000)
        };
    }
    const content = makeMessageHistoryBundleContent({ ...uploaded, receivers, messages, mimetype: rest.mimetype, contextInfo: rest.contextInfo, tag: rest.tag });
    const msg = await client.sendMessage(groupJid, content, quoted ? { quoted } : {});
    return { mode, receivers, message: msg, experimental: GROUP_HISTORY_SHARE_EXPERIMENTAL };
}

export default {
    GROUP_HISTORY_SHARE_EXPERIMENTAL, GROUP_HISTORY_BUNDLE_MIMETYPE,
    normalizeHistoryReceiver, makeMessageHistoryMetadata,
    makeMessageHistoryNoticeContent, makeMessageHistoryBundleContent,
    toHistoryWebMessageInfo, encodeGroupHistory, shareHistoryMessage
};
