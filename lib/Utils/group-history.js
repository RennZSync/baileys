import { promises as fs } from 'fs';
import { proto } from '../../WAProto/index.js';
import { areJidsSameUser, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode } from '../WABinary/index.js';

export const GROUP_HISTORY_SHARE_EXPERIMENTAL = 'shareHistoryMessage: bundle group-history + notice sesudahnya, impor di klien member baru belum terverifikasi WA asli';
export const GROUP_HISTORY_BUNDLE_MIMETYPE = 'application/protobuf';
export const GROUP_HISTORY_MEDIA_TYPE = 'group-history';
export const GROUP_HISTORY_MAX_MESSAGES = 100;
export const GROUP_HISTORY_MAX_BUNDLE_BYTES = 2 * 1024 * 1024;

const req = (v, name) => { if (v === undefined || v === null || v === '') throw new TypeError(`${name} wajib diisi`); return v; };
const clampInt = (v, def, min, max) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Math.floor(Number(v)) : def));

export const normalizeHistoryReceiver = (member) => {
    const one = (m) => {
        const s = String(req(m, 'memberJid')).trim().replace(/^@/, '');
        if (s.endsWith('@s.whatsapp.net') || s.endsWith('@lid')) return s;
        const digits = s.replace(/[^\d]/g, '');
        if (!digits) throw new TypeError(`memberJid tidak valid: ${m}`);
        return `${digits}@s.whatsapp.net`;
    };
    return [...new Set((Array.isArray(member) ? member : [member]).map(one))];
};

const messageTimestampOf = (m) => {
    const ts = m?.messageTimestamp ?? m?.timestamp;
    const n = typeof ts === 'object' && ts !== null ? Number(ts.low ?? ts) : Number(ts);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
};

export const makeMessageHistoryMetadata = ({ receivers, memberJid, nonReceivers, messages = [], pinnedMessages = [], includesChatTheme } = {}) => {
    const historyReceivers = normalizeHistoryReceiver(receivers ?? memberJid);
    const stamps = messages.map(messageTimestampOf).filter(Boolean);
    const allStamps = [...stamps, ...pinnedMessages.map(messageTimestampOf).filter(Boolean)];
    const oldest = stamps.length ? Math.min(...stamps) : undefined;
    const oldestBundle = allStamps.length ? Math.min(...allStamps) : undefined;
    return {
        historyReceivers,
        ...(oldest ? { oldestMessageTimestampInWindow: oldest } : {}),
        messageCount: messages.length,
        ...(nonReceivers?.length ? { nonHistoryReceivers: normalizeHistoryReceiver(nonReceivers) } : {}),
        ...(oldestBundle ? { oldestMessageTimestampInBundle: oldestBundle } : {}),
        ...(includesChatTheme !== undefined ? { includesChatTheme: !!includesChatTheme } : {})
    };
};

export const makeMessageHistoryNoticeContent = ({ memberJid, receivers, nonReceivers, messages = [], pinnedMessages, metadata, contextInfo, tag = true } = {}) => {
    const meta = metadata ?? makeMessageHistoryMetadata({ receivers, memberJid, nonReceivers, messages, pinnedMessages });
    return {
        messageHistoryNotice: {
            contextInfo: { ...(tag ? { mentionedJid: meta.historyReceivers } : {}), ...contextInfo },
            messageHistoryMetadata: meta
        }
    };
};

export const makeMessageHistoryBundleContent = ({ mimetype = GROUP_HISTORY_BUNDLE_MIMETYPE, fileSha256, mediaKey, fileEncSha256, directPath, mediaKeyTimestamp, memberJid, receivers, nonReceivers, messages = [], pinnedMessages, metadata, contextInfo, tag = true } = {}) => {
    const meta = metadata ?? makeMessageHistoryMetadata({ receivers, memberJid, nonReceivers, messages, pinnedMessages });
    return {
        messageHistoryBundle: {
            mimetype,
            fileSha256: req(fileSha256, 'fileSha256'),
            mediaKey: req(mediaKey, 'mediaKey'),
            fileEncSha256: req(fileEncSha256, 'fileEncSha256'),
            directPath: req(directPath, 'directPath'),
            mediaKeyTimestamp: mediaKeyTimestamp ?? Math.floor(Date.now() / 1000),
            contextInfo: { ...(tag ? { mentionedJid: meta.historyReceivers } : {}), ...contextInfo },
            messageHistoryMetadata: meta
        }
    };
};

export const toHistoryWebMessageInfo = (m) => {
    if (!m || typeof m !== 'object') throw new TypeError('messages harus array objek pesan');
    const key = req(m.key, 'message.key');
    return {
        key: {
            remoteJid: req(key.remoteJid, 'message.key.remoteJid'),
            id: req(key.id, 'message.key.id'),
            fromMe: !!key.fromMe,
            ...(key.participant || m.participant ? { participant: key.participant ?? m.participant } : {})
        },
        message: req(m.message, 'message.message'),
        ...(messageTimestampOf(m) ? { messageTimestamp: messageTimestampOf(m) } : {}),
        ...(m.participant || key.participant ? { participant: m.participant ?? key.participant } : {}),
        ...(m.pushName ? { pushName: String(m.pushName).slice(0, 100) } : {}),
        ...(m.status !== undefined ? { status: m.status } : {})
    };
};

export const selectGroupHistoryMessages = (messages, { groupJid, maxMessages = GROUP_HISTORY_MAX_MESSAGES } = {}) => {
    if (!Array.isArray(messages) || !messages.length) throw new TypeError('messages wajib array minimal 1 pesan grup lama');
    const limit = clampInt(maxMessages, GROUP_HISTORY_MAX_MESSAGES, 1, GROUP_HISTORY_MAX_MESSAGES);
    const skipped = { wrongChat: 0, badId: 0, noTimestamp: 0, empty: 0, duplicate: 0, historyItself: 0 };
    const seen = new Set();
    const picked = [];
    for (const m of messages.slice(-limit * 2)) {
        const id = m?.key?.id;
        if (!m?.message || !Object.keys(m.message).length) { skipped.empty++; continue; }
        if (m.message.messageHistoryBundle || m.message.messageHistoryNotice) { skipped.historyItself++; continue; }
        if (groupJid && m.key?.remoteJid !== groupJid) { skipped.wrongChat++; continue; }
        if (!id || !/^[0-9A-Fa-f]+$/.test(String(id))) { skipped.badId++; continue; }
        if (!messageTimestampOf(m)) { skipped.noTimestamp++; continue; }
        if (seen.has(id)) { skipped.duplicate++; continue; }
        seen.add(id);
        picked.push(m);
    }
    picked.sort((a, b) => messageTimestampOf(a) - messageTimestampOf(b));
    const selected = picked.slice(-limit);
    if (!selected.length) throw new TypeError(`tidak ada pesan history valid: ${JSON.stringify(skipped)}`);
    return { messages: selected, skipped };
};

export const encodeGroupHistory = ({ messages = [], commentMessages, pinnedMessages, themeMessage, maxBundleBytes = GROUP_HISTORY_MAX_BUNDLE_BYTES } = {}) => {
    if (!Array.isArray(messages) || !messages.length) throw new TypeError('messages wajib array minimal 1 untuk bundle history');
    const bytes = Buffer.from(proto.GroupHistory.encode(proto.GroupHistory.create({
        messages: messages.map(toHistoryWebMessageInfo),
        ...(commentMessages?.length ? { commentMessages: commentMessages.slice(-100).map(toHistoryWebMessageInfo) } : {}),
        ...(pinnedMessages?.length ? { outOfWindowPinnedMessages: pinnedMessages.slice(-100).map(toHistoryWebMessageInfo) } : {}),
        ...(themeMessage ? { themeMessage: toHistoryWebMessageInfo(themeMessage) } : {})
    })).finish());
    const limit = clampInt(maxBundleBytes, GROUP_HISTORY_MAX_BUNDLE_BYTES, 1024, 8 * 1024 * 1024);
    if (bytes.length > limit) throw new TypeError(`bundle history ${bytes.length} byte melebihi batas ${limit}, kurangi messages/maxMessages`);
    return bytes;
};

const resolveReceivers = async (client, groupJid, receivers, options) => {
    if (options.resolveParticipant === false || typeof client.groupMetadata !== 'function') return { receivers, addressingMode: undefined };
    const meta = await client.groupMetadata(groupJid);
    const participants = Array.isArray(meta?.participants) ? meta.participants : [];
    if (!participants.length) return { receivers, addressingMode: meta?.addressingMode };
    const byAny = new Map();
    for (const p of participants) for (const jid of [p.id, p.phoneNumber, p.lid]) if (jid) byAny.set(jid, p.id);
    const resolved = [];
    const missing = [];
    for (const r of receivers) {
        const hit = byAny.get(r);
        if (hit) resolved.push(hit); else missing.push(r);
    }
    if (missing.length && !options.allowNonParticipant) {
        throw new TypeError(`receiver belum jadi participant grup ini: ${missing.join(', ')}`);
    }
    return { receivers: [...new Set([...resolved, ...(options.allowNonParticipant ? missing : [])])], addressingMode: meta?.addressingMode };
};

export async function shareHistoryMessage(client, groupJid, memberJid, messagesOrOptions = [], maybeOptions = {}) {
    if (!client || typeof client.sendMessage !== 'function') throw new Error('Socket is required (client.sendMessage)');
    if (typeof groupJid !== 'string' || !groupJid.endsWith('@g.us')) throw new TypeError('groupJid harus JID grup @g.us');
    const options = Array.isArray(messagesOrOptions) ? { ...maybeOptions, messages: messagesOrOptions } : { ...messagesOrOptions, ...maybeOptions };
    const { messages: rawMessages = [], mode = 'bundle', quoted, notice = true, ...rest } = options;
    if (!['bundle', 'bundle-only', 'notice'].includes(mode)) throw new TypeError("mode must be 'bundle', 'bundle-only' or 'notice'");
    const { messages, skipped } = selectGroupHistoryMessages(rawMessages, { groupJid, maxMessages: rest.maxMessages });
    const pinnedMessages = Array.isArray(rest.pinnedMessages) ? rest.pinnedMessages.slice(-100) : [];
    const { receivers, addressingMode } = await resolveReceivers(client, groupJid, normalizeHistoryReceiver(memberJid), rest);
    const metadata = makeMessageHistoryMetadata({ receivers, nonReceivers: rest.nonReceivers, messages, pinnedMessages, includesChatTheme: rest.includesChatTheme });
    const sendOpts = quoted ? { quoted } : {};
    if (mode === 'notice') {
        const msg = await client.sendMessage(groupJid, makeMessageHistoryNoticeContent({ metadata, contextInfo: rest.contextInfo, tag: rest.tag }), sendOpts);
        return { mode, receivers, messageCount: messages.length, skipped, addressingMode, message: msg, noticeMessage: msg, experimental: GROUP_HISTORY_SHARE_EXPERIMENTAL };
    }
    let uploaded = rest.uploaded;
    let bundleBytesLength = rest.bundleBytesLength;
    if (!uploaded) {
        const upload = rest.upload ?? client.upload ?? client.waUploadToServer;
        if (typeof upload !== 'function') throw new Error('share history butuh client.upload/waUploadToServer atau options.uploaded {fileSha256,mediaKey,fileEncSha256,directPath}');
        const { encryptedStream } = await import('./messages-media.js');
        const bundleBytes = encodeGroupHistory({ messages, commentMessages: rest.commentMessages, pinnedMessages, themeMessage: rest.themeMessage, maxBundleBytes: rest.maxBundleBytes });
        bundleBytesLength = bundleBytes.length;
        const enc = await encryptedStream(bundleBytes, GROUP_HISTORY_MEDIA_TYPE, {});
        try {
            const { directPath } = await upload(enc.encFilePath, {
                fileEncSha256B64: enc.fileEncSha256.toString('base64'),
                mediaType: GROUP_HISTORY_MEDIA_TYPE,
                timeoutMs: rest.mediaUploadTimeoutMs
            });
            if (!directPath) throw new Error('upload bundle history tidak mengembalikan directPath');
            uploaded = { fileSha256: enc.fileSha256, mediaKey: enc.mediaKey, fileEncSha256: enc.fileEncSha256, directPath, mediaKeyTimestamp: Math.floor(Date.now() / 1000) };
        } finally {
            await fs.unlink(enc.encFilePath).catch(() => {});
        }
    }
    const bundleContent = makeMessageHistoryBundleContent({ ...uploaded, metadata, mimetype: GROUP_HISTORY_BUNDLE_MIMETYPE, contextInfo: rest.contextInfo, tag: rest.tag });
    const bundleMessage = await client.sendMessage(groupJid, bundleContent, sendOpts);
    let noticeMessage;
    if (mode === 'bundle' && notice !== false) {
        noticeMessage = await client.sendMessage(groupJid, makeMessageHistoryNoticeContent({ metadata, contextInfo: rest.contextInfo, tag: rest.tag }), sendOpts);
    }
    return {
        mode, receivers, messageCount: messages.length, skipped, addressingMode, bundleBytesLength,
        directPath: uploaded.directPath, message: bundleMessage, bundleMessage, noticeMessage,
        experimental: GROUP_HISTORY_SHARE_EXPERIMENTAL
    };
}

export default {
    GROUP_HISTORY_SHARE_EXPERIMENTAL, GROUP_HISTORY_BUNDLE_MIMETYPE, GROUP_HISTORY_MEDIA_TYPE,
    GROUP_HISTORY_MAX_MESSAGES, GROUP_HISTORY_MAX_BUNDLE_BYTES,
    normalizeHistoryReceiver, makeMessageHistoryMetadata,
    makeMessageHistoryNoticeContent, makeMessageHistoryBundleContent,
    toHistoryWebMessageInfo, selectGroupHistoryMessages, encodeGroupHistory, shareHistoryMessage
};

export const addressKind = (jid) => {
    const s = String(jid || '');
    if (isPnUser(s) || isHostedPnUser(s) || s.endsWith('@c.us')) return 'pn';
    if (isLidUser(s) || isHostedLidUser(s)) return 'lid';
    return jidDecode(s)?.server || s.split('@')[1] || '';
};
export const isSameAccount = (a, b) => !!a && !!b && areJidsSameUser(a, b) && addressKind(a) === addressKind(b);
export const isGroupHistoryReceiver = (metadata, meJids) => {
    const receivers = metadata?.historyReceivers || metadata?.receivers || [];
    const mine = Array.isArray(meJids) ? meJids : [meJids];
    return receivers.some(r => mine.some(me => isSameAccount(r, me)));
};
