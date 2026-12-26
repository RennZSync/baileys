/**
 * wa-features.js — builder fitur WhatsApp non-GenAI (rz09).
 *
 * Builder murni untuk content sendMessage yang sudah didukung
 * lib/Utils/messages.js (poll, event, pin, reaction, lokasi, kontak,
 * katalog, album) + helper JID/LID/username/invite/privacy.
 * Builder-only: payload mengikuti pola Baileys yang ada, tetapi render/
 * penerimaan server untuk varian baru belum terverifikasi di WA asli
 * 2.27.1.71. Fungsi send* memakai sock.sendMessage bila tersedia.
 */

import { makeNewsletterStatusAttribution } from './modern-messages.js';

export const WA_APK_REFERENCE_VERSION = '2.27.1.71';
export const WA_STABLE_REFERENCE_VERSION = '2.26.49.97';
export const WA_PROTO_REFERENCE = 'elaina-baileys v1.5.1 (Android 2.27.1.12) + audit APK 2.27.1.71';

const req = (v, name) => { if (v === undefined || v === null || v === '') throw new TypeError(`${name} wajib diisi`); return v; };
const arr = (v, name, min = 1) => { if (!Array.isArray(v) || v.length < min) throw new TypeError(`${name} harus array minimal ${min}`); return v; };

export const makePollContent = ({ name, values, selectableCount = 0, endDate, hideVoter, canAddOption } = {}) => ({
    poll: { name: req(name, 'name'), values: arr(values, 'values', 2), selectableCount, endDate, hideVoter, canAddOption }
});

export const makeQuizPollContent = ({ name, values, correctAnswer, endDate } = {}) => ({
    poll: { name: req(name, 'name'), values: arr(values, 'values', 2), selectableCount: 1, pollType: 1, correctAnswer: req(correctAnswer, 'correctAnswer'), endDate }
});

export const makeEventContent = ({ name, description, startDate, endDate, location, extraGuestsAllowed, isCancelled } = {}) => ({
    event: { name: req(name, 'name'), description, startDate: startDate instanceof Date ? startDate : new Date(req(startDate, 'startDate')), endDate: endDate ? new Date(endDate) : undefined, location, extraGuestsAllowed, isCancelled }
});

export const makeLocationContent = ({ latitude, longitude, name, address } = {}) => ({
    location: { degreesLatitude: Number(req(latitude, 'latitude')), degreesLongitude: Number(req(longitude, 'longitude')), name, address }
});

export const makeLiveLocationContent = ({ latitude, longitude, caption, accuracy, speed } = {}) => ({
    location: { degreesLatitude: Number(req(latitude, 'latitude')), degreesLongitude: Number(req(longitude, 'longitude')), caption, accuracyInMeters: accuracy, speedInMps: speed, isLive: true }
});

export const makeContactContent = ({ name, phone, org, email } = {}) => {
    req(name, 'name'); req(phone, 'phone');
    const digits = String(phone).replace(/[^\d]/g, '');
    const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`, org ? `ORG:${org};` : null,
        `TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`, email ? `EMAIL:${email}` : null, 'END:VCARD'].filter(Boolean).join('\n');
    return { contacts: { displayName: name, contacts: [{ vcard }] } };
};

export const makeReactionContent = ({ key, text } = {}) => ({ react: { key: req(key, 'key'), text: text ?? '' } });
export const makeRemoveReactionContent = ({ key } = {}) => makeReactionContent({ key, text: '' });

export const makePinContent = ({ key, pin = true } = {}) => ({ pin: req(key, 'key'), type: pin ? 1 : 2 });
export const makeUnpinContent = ({ key } = {}) => makePinContent({ key, pin: false });

export const makeEditContent = ({ key, text } = {}) => ({ edit: req(key, 'key'), text: req(text, 'text') });
export const makeDeleteContent = ({ key } = {}) => ({ delete: req(key, 'key') });

export const makeAlbumContent = ({ items, caption } = {}) => {
    const list = arr(items, 'items', 2).map(it => typeof it === 'string' ? { image: { url: it } } : it);
    return {
        album: {
            caption,
            expectedImageCount: list.filter(it => it.image).length,
            expectedVideoCount: list.filter(it => it.video).length
        }
    };
};

export const makeCatalogProductContent = ({ productId, catalogJid, title, description, price, currency = 'IDR', url, imageUrl } = {}) => ({
    product: {
        productId: req(productId, 'productId'), catalogJid: req(catalogJid, 'catalogJid'),
        title, description, priceAmount1000: price != null ? Math.round(Number(price) * 1000) : undefined,
        currencyCode: currency, url, productImage: imageUrl ? { url: imageUrl } : undefined
    }
});

export const makeStatusTextContent = ({ text, backgroundColor, font } = {}) => ({
    text: req(text, 'text'), backgroundColor, font
});

// --- JID / LID / username ---
export const isLidJid = jid => typeof jid === 'string' && jid.endsWith('@lid');
export const isPnJid = jid => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net');
export const isGroupJid = jid => typeof jid === 'string' && jid.endsWith('@g.us');
export const isNewsletterJid = jid => typeof jid === 'string' && jid.endsWith('@newsletter');
export const isStatusJid = jid => jid === 'status@broadcast';
export const jidUser = jid => String(jid || '').split('@')[0].split(':')[0];
export const toPnJid = phone => `${String(phone).replace(/[^\d]/g, '')}@s.whatsapp.net`;
export const toLidJid = id => `${String(id).replace(/[^\d]/g, '')}@lid`;

export const validateWaUsername = username => {
    const u = String(username || '').trim().replace(/^@/, '');
    const ok = /^[a-z0-9._]{3,30}$/i.test(u) && !u.startsWith('.') && !u.endsWith('.') && !u.includes('..');
    return { username: u, valid: ok, reason: ok ? null : '3-30 karakter huruf/angka/titik/underscore, tidak diawali/diakhiri titik' };
};

// --- Invite link ---
export const parseInviteLink = link => {
    const s = String(link || '');
    const group = s.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
    if (group) return { type: 'group', code: group[1] };
    const channel = s.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/);
    if (channel) return { type: 'newsletter', code: channel[1] };
    const community = s.match(/chat\.whatsapp\.com\/community\/([A-Za-z0-9_-]+)/);
    if (community) return { type: 'community', code: community[1] };
    return { type: null, code: null };
};
export const makeGroupInviteLink = code => `https://chat.whatsapp.com/${req(code, 'code')}`;
export const makeChannelLink = code => `https://whatsapp.com/channel/${req(code, 'code')}`;

// --- Privacy builder (payload pengaturan, kirim via sock.updatePrivacySettings bila ada) ---
export const PRIVACY_VALUES = Object.freeze(['all', 'contacts', 'contact_blacklist', 'none']);
export const makePrivacySettings = ({ lastSeen, online, profilePicture, status, readReceipts, groupsAdd, callAdd } = {}) => {
    const out = {};
    const put = (k, v) => { if (v !== undefined) { if (!PRIVACY_VALUES.includes(v) && typeof v !== 'boolean') throw new TypeError(`${k} harus salah satu ${PRIVACY_VALUES.join('/')}`); out[k] = v; } };
    put('lastSeen', lastSeen); put('online', online); put('profilePicture', profilePicture);
    put('status', status); put('groupsAdd', groupsAdd); put('callAdd', callAdd);
    if (readReceipts !== undefined) out.readReceipts = readReceipts ? 'all' : 'none';
    return out;
};

// --- rz15: type proto baru terkonfirmasi ada di WAProto rz14 (elaina 2.27.1.12) ---
// Builder murni objek proto; penerimaan/render server WA asli belum terverifikasi.
export const GROUP_HISTORY_TOGGLE_MODES = Object.freeze({ off: 0, on: 1 });
export const makeGroupHistoryToggleAction = ({ enabled = true, mode } = {}) => ({
    groupHistoryToggleAction: { groupHistoryToggleMode: mode ?? (enabled ? 1 : 0) }
});
export const makeGroupHistoryBundle = ({ messages, commentMessages, pinnedMessages, themeMessage } = {}) => ({
    messages: arr(messages, 'messages'),
    commentMessages: commentMessages || undefined,
    outOfWindowPinnedMessages: pinnedMessages || undefined,
    themeMessage: themeMessage || undefined
});
export const summarizeGroupHistory = (history = {}) => ({
    messageCount: history.messages?.length || 0,
    commentCount: history.commentMessages?.length || 0,
    pinnedCount: history.outOfWindowPinnedMessages?.length || 0,
    hasThemeMessage: !!history.themeMessage
});
export const makeUpiQrImageContent = ({ imageMessage, isPaymentRequest = true } = {}) => ({
    upiQrImageMessage: { imageMessage: req(imageMessage, 'imageMessage'), isPaymentRequest: !!isPaymentRequest }
});
export const makeEmbeddedMusic = ({ songId, title, author, artistAttribution, isExplicit, musicContentMediaId, artworkDirectPath, startTimeMs, lastLicenseCheckTimestampMs } = {}) => ({
    songId: req(songId, 'songId'), title, author, artistAttribution,
    isExplicit: isExplicit === undefined ? undefined : !!isExplicit,
    musicContentMediaId, artworkDirectPath,
    musicSongStartTimeInMs: startTimeMs ?? lastLicenseCheckTimestampMs ?? Date.now()
});
export const CALL_OUTCOMES = Object.freeze({ connected: 0, missed: 1, failed: 2, rejected: 3, acceptedElsewhere: 4, ongoing: 5 });
export const makeCallLogContent = ({ isVideo = false, outcome = 'connected', durationSecs = 0, participants = [] } = {}) => ({
    callLogMessage: {
        isVideo: !!isVideo,
        callOutcome: typeof outcome === 'number' ? outcome : req(CALL_OUTCOMES[outcome], 'outcome'),
        durationSecs: Number(durationSecs) || 0,
        participants: arr(participants, 'participants').map(p => typeof p === 'string' ? { jid: p } : p)
    }
});
// Pairing/companion: field ClientPairingProps + CompanionRecoverySession dari proto.
// Shortcake/crscv3/ML-KEM terkonfirmasi string APK beta, protokolnya TIDAK dipalsukan di sini.
export const makeClientPairingProps = ({ progressUi, registrationFgs, botJidDbMigrated, chatDbLidMigrated, syncdPureLidSession, syncdSnapshotRecovery, hsThumbnailSync } = {}) => ({
    isCompanionPairingProgressUiEnabled: progressUi,
    isCompanionRegistrationFgsEnabled: registrationFgs,
    isBotJidDbMigrated: botJidDbMigrated,
    isChatDbLidMigrated: chatDbLidMigrated,
    isSyncdPureLidSession: syncdPureLidSession,
    isSyncdSnapshotRecoveryEnabled: syncdSnapshotRecovery,
    isHsThumbnailSyncEnabled: hsThumbnailSync
});
export const describeCompanionRecoverySession = (session = {}) => {
    const len = v => (v ? (v.length ?? Buffer.from(v, 'base64').length) : 0);
    return {
        hasRecoverySessionPubKey: len(session.recoverySessionPubKey) > 0,
        hasPrimaryRecoveryPubKey: len(session.primaryRecoveryPubKey) > 0,
        hasPrimaryIdentityPubKey: len(session.primaryIdentityPubKey) > 0,
        hasOriginalCompanionIdentityPubKey: len(session.originalCompanionIdentityPubKey) > 0,
        timestamp: session.timestamp ? Number(session.timestamp) : null
    };
};
export const PAIRING_BETA_FEATURES = Object.freeze({
    shortcake: 'string terkonfirmasi APK beta 2.27.1.2, protokol belum diimplementasikan',
    crscv3: 'string terkonfirmasi APK beta 2.27.1.2, protokol belum diimplementasikan',
    mlKem: 'string terkonfirmasi APK beta 2.27.1.2, protokol belum diimplementasikan'
});

// --- rz16: helper dari bedah WA/Meta 21 Des 2026 ---
// Type terkonfirmasi ada di WAProto rz14/15; render/penerimaan server WA
// asli belum terverifikasi kecuali disebut lain. Wrapper FutureProof
// (groupStatus/spoiler/viewOnce/audioSticker) berisi { message: <inner> }.
const innerMessage = (input, contextInfo) => {
    let inner;
    if (typeof input === 'string') inner = { extendedTextMessage: { text: input } };
    else if (input && typeof input === 'object' && typeof input.text === 'string' && Object.keys(input).length <= 3 && !input.extendedTextMessage && !input.conversation)
        inner = { extendedTextMessage: { text: input.text } };
    else inner = req(input, 'content');
    if (contextInfo && Object.keys(contextInfo).length) {
        const type = Object.keys(inner)[0];
        if (inner[type] && typeof inner[type] === 'object')
            inner = { ...inner, [type]: { ...inner[type], contextInfo: { ...inner[type].contextInfo, ...contextInfo } } };
    }
    return inner;
};

// Group status: status khusus satu grup (proto groupStatusMessage/V2,
// groupStatusMentionMessage, ContextInfo.isGroupStatus).
export const makeGroupStatusContent = ({ text, content, message, version = 2, mentions, contextInfo } = {}) => {
    const inner = innerMessage(message ?? content ?? req(text, 'text'),
        { isGroupStatus: true, ...(mentions?.length ? { mentionedJid: mentions } : {}), ...contextInfo });
    return { [version === 1 ? 'groupStatusMessage' : 'groupStatusMessageV2']: { message: inner } };
};
export const makeGroupStatusMentionContent = ({ text, content, message, mentions, contextInfo } = {}) => ({
    groupStatusMentionMessage: { message: innerMessage(message ?? content ?? req(text, 'text'),
        { isGroupStatus: true, ...(mentions?.length ? { mentionedJid: mentions } : {}), ...contextInfo }) }
});

// View once text: teks dibungkus viewOnceMessageV2 (flag viewOnce di
// extendedTextMessage, pola yang sama dengan jalur viewOnceV2 di
// lib/Utils/messages.js). version: 'v1' | 'v2' | 'v2Extension'.
export const makeViewOnceTextContent = ({ text, content, version = 'v2', contextInfo } = {}) => {
    const inner = innerMessage(content ?? req(text, 'text'), contextInfo);
    const type = Object.keys(inner)[0];
    if (type === 'extendedTextMessage') inner.extendedTextMessage = { ...inner.extendedTextMessage, viewOnce: true };
    const key = version === 'v1' ? 'viewOnceMessage' : version === 'v2Extension' ? 'viewOnceMessageV2Extension' : 'viewOnceMessageV2';
    return { [key]: { message: inner } };
};
export const makeViewOnceContent = makeViewOnceTextContent;

// Spoiler: proto spoilerMessage (FutureProof) + ContextInfo.isSpoiler.
export const makeSpoilerContent = ({ text, content, message, contextInfo } = {}) => ({
    spoilerMessage: { message: innerMessage(message ?? content ?? req(text, 'text'), { isSpoiler: true, ...contextInfo }) }
});

// Keep in chat (disappearing messages): KeepType UNKNOWN=0,
// KEEP_FOR_ALL=1, UNDO_KEEP_FOR_ALL=2 (enum proto).
export const KEEP_TYPES = Object.freeze({ unknown: 0, keepForAll: 1, undoKeepForAll: 2 });
export const makeKeepInChatContent = ({ key, keep = true, keepType, timestampMs = Date.now() } = {}) => ({
    keepInChatMessage: {
        key: req(key, 'key'),
        keepType: keepType ?? (keep ? KEEP_TYPES.keepForAll : KEEP_TYPES.undoKeepForAll),
        timestampMs
    }
});

// Parser baca metadata bot/AI dari pesan masuk (messageContextInfo).
// Field proto: threadIds/threadId (IThreadID[]), BotMetadata.streamPhase,
// promptTemplateMetadata.promptKey, searchMetadata (IBotSessionMetadata),
// richResponseSourcesMetadata.sources.
export const parseBotMetadata = (message = {}) => {
    const ctx = message.messageContextInfo || message;
    const bot = ctx.botMetadata || {};
    const threads = ctx.threadIds || ctx.threadId || [];
    return {
        threadIds: threads.map(t => ({ threadType: t.threadType ?? null, threadKey: t.threadKey ?? null })),
        streamPhase: bot.streamPhase ?? null,
        promptKey: bot.promptTemplateMetadata?.promptKey ?? null,
        searchSessionId: bot.searchMetadata?.sessionId ?? null,
        searchSessionSource: bot.searchMetadata?.sessionSource ?? null,
        botResponseId: bot.botResponseId ?? null,
        personaId: bot.personaId ?? null,
        sources: (bot.richResponseSourcesMetadata?.sources || []).map(src => ({
            title: src.sourceTitle ?? null, url: src.sourceProviderUrl ?? null,
            citationNumber: src.citationNumber ?? null
        }))
    };
};

// Group membership form: parser baca + builder submission (proto
// GroupMembershipForm{questions,memberTagPrompt,schemaVersion},
// GroupMembershipFormSubmission{questionAnswers,memberTagAnswer}).
export const parseGroupMembershipForm = (form = {}) => ({
    questions: (form.questions || []).map(q => q.text ?? ''),
    memberTagPrompt: form.memberTagPrompt ?? null,
    schemaVersion: form.schemaVersion ?? null
});
export const makeGroupMembershipSubmission = ({ answers, memberTag, schemaVersion } = {}) => ({
    questionAnswers: arr(answers, 'answers').map(a =>
        typeof a === 'string' ? { answer: a } : { question: a.question ? { text: a.question } : undefined, answer: req(a.answer, 'answer') }),
    memberTagAnswer: memberTag ? { memberTag } : undefined,
    schemaVersion
});
export const parseGroupMembershipSubmission = (sub = {}) => ({
    answers: (sub.questionAnswers || []).map(a => ({ question: a.question?.text ?? null, answer: a.answer ?? null })),
    memberTag: sub.memberTagAnswer?.memberTag ?? null,
    schemaVersion: sub.schemaVersion ?? null
});

// Sync helper kecil: channels folder + label schedule (SyncActionValue).
export const makeChannelsFolderPreferenceAction = ({ preference } = {}) => ({
    channelsFolderChatPreferenceAction: { preference: req(preference, 'preference') }
});
export const makeLabelScheduleAction = ({ notificationScheduleEnabled = true, windows, muteOutside, hideOutside, unmutedUntilMs, unhiddenUntilMs } = {}) => ({
    labelScheduleAction: { notificationScheduleEnabled: !!notificationScheduleEnabled, windows, muteOutside, hideOutside, unmutedUntilMs, unhiddenUntilMs }
});

// BloksWidget EKSPERIMENTAL (InteractiveMessage.bloksWidget field 8 di
// proto kita, di luar oneof; fork chaeulso mengklaim field 17 — nomor
// asli WA belum terkonfirmasi APK, jangan ubah tanpa bukti).
// IBloksWidget{uuid,data,type,fallback}. Render belum terverifikasi di
// WA asli; jangan anggap pasti tampil.
export const makeBloksWidgetContent = ({ uuid, data, type = 'im_a2ui', fallback, body, footer, contextInfo } = {}) => ({
    interactiveMessage: {
        ...((body ?? fallback) ? { body: typeof (body ?? fallback) === 'string' ? { text: body ?? fallback } : body } : {}),
        ...(footer ? { footer: typeof footer === 'string' ? { text: footer } : footer } : {}),
        bloksWidget: {
            uuid: uuid || `bloks_${Date.now()}`,
            data: typeof data === 'string' ? data : JSON.stringify(req(data, 'data')),
            type, fallback
        },
        ...(contextInfo ? { contextInfo } : {})
    }
});
export const BLOKS_WIDGET_EXPERIMENTAL = 'bloksWidget: type proto terkonfirmasi, render WA asli belum terverifikasi';

// --- rz17: newsletter/channel, SW satu pintu, zap, parser bot ---
// Channel poll: pollCreationMessage yang sama dengan poll grup, dikirim
// ke JID @newsletter (plaintext, bukan E2EE). Render channel belum
// terverifikasi di WA asli.
export const makeChannelPollContent = poll => makePollContent(poll);
export const sendChannelPoll = (sock, jid, poll, options) => {
    if (!isNewsletterJid(jid)) throw new TypeError('sendChannelPoll: jid harus @newsletter');
    return sendWaFeature(sock, jid, makeChannelPollContent(poll), options);
};

// Newsletter scheduled: proto Message.newsletterScheduledMessage
// (FutureProofMessage{message}). Waktu jadwal dibawa metadata server;
// scheduledTime disimpan di contextInfo sebagai penanda lokal dan TIDAK
// diklaim sebagai field protokol. Belum terverifikasi render/server.
export const makeNewsletterScheduledContent = ({ text, content, message, scheduledTime, contextInfo } = {}) => ({
    newsletterScheduledMessage: {
        message: innerMessage(message ?? content ?? req(text, 'text'),
            { ...(scheduledTime ? { scheduledTime: Number(new Date(scheduledTime)) } : {}), ...contextInfo })
    }
});
export const NEWSLETTER_SCHEDULED_EXPERIMENTAL = 'newsletterScheduledMessage: type proto terkonfirmasi, jadwal server belum terverifikasi';

// Invite admin/follower channel (proto NewsletterAdminInviteMessage /
// NewsletterFollowerInviteMessage{newsletterJid,newsletterName,
// jpegThumbnail,caption,inviteExpiration}).
export const makeNewsletterAdminInviteContent = ({ newsletterJid, newsletterName, jpegThumbnail, caption, inviteExpiration, contextInfo } = {}) => ({
    newsletterAdminInviteMessage: {
        newsletterJid: req(newsletterJid, 'newsletterJid'), newsletterName, jpegThumbnail,
        caption, inviteExpiration: inviteExpiration ? Number(new Date(inviteExpiration)) : undefined, contextInfo
    }
});
export const makeNewsletterFollowerInviteContent = ({ newsletterJid, newsletterName, jpegThumbnail, caption, contextInfo } = {}) => ({
    newsletterFollowerInviteMessage: {
        newsletterJid: req(newsletterJid, 'newsletterJid'), newsletterName, jpegThumbnail, caption, contextInfo
    }
});

// SW satu pintu: sendStatus(sock, {text|image|video|voice|audio, caption,
// mentions, audience/statusJidList, backgroundColor, font}).
// audience = daftar JID penerima status (statusJidList relay).
export const makeStatusContent = ({ text, image, video, voice, audio, caption, mentions, backgroundColor, font, gifPlayback, mimetype, ptt } = {}) => {
    const mentionOpts = mentions?.length ? { mentions } : {};
    if (image) return { image: typeof image === 'string' ? { url: image } : image, caption: caption ?? text, ...mentionOpts };
    if (video) return { video: typeof video === 'string' ? { url: video } : video, caption: caption ?? text, gifPlayback, ...mentionOpts };
    const voiceNote = voice ?? audio;
    if (voiceNote) return { audio: typeof voiceNote === 'string' ? { url: voiceNote } : voiceNote, mimetype: mimetype ?? 'audio/ogg; codecs=opus', ptt: ptt ?? true, ...mentionOpts };
    if (text) return { text, backgroundColor, font, ...mentionOpts };
    throw new TypeError('sendStatus: isi salah satu text/image/video/voice');
};
const normalizeStatusJid = jid => {
    const raw = String(jid || '').trim();
    const match = raw.match(/^(\d+)(?::\d+)?@(s\.whatsapp\.net|lid)$/);
    return match ? `${match[1]}@${match[2]}` : null;
};
export const normalizeStatusAudience = async (sock, status, options = {}) => {
    const list = options.statusJidList ?? status.statusJidList ?? status.audience;
    if (list === undefined || list === null) return undefined;
    if (!Array.isArray(list)) throw new TypeError('sendStatus: audience/statusJidList harus array JID');
    const own = normalizeStatusJid(sock?.ownLid || sock?.user?.lid || sock?.ownJid || sock?.user?.id);
    const resolved = [];
    for (const entry of list) {
        let jid = normalizeStatusJid(entry);
        if (!jid) continue;
        if (jid.endsWith('@s.whatsapp.net') && typeof sock?.getLIDForPN === 'function') {
            const lid = normalizeStatusJid(await sock.getLIDForPN(jid).catch(() => null));
            if (lid) jid = lid;
        }
        resolved.push(jid);
    }
    if (own) resolved.push(own);
    const clean = [...new Set(resolved)];
    return clean.length ? clean : undefined;
};
const statusSendOptions = (options, backgroundColor, font, list) => ({
    ...options,
    broadcast: true,
    ...(backgroundColor !== undefined ? { backgroundColor } : {}),
    ...(font !== undefined ? { font } : {}),
    ...(list ? { statusJidList: list } : {})
});
export const sendStatus = async (sock, status = {}, options = {}) => {
    const { audience, statusJidList, backgroundColor, font, ...rest } = status;
    const list = await normalizeStatusAudience(sock, status, options);
    return sendWaFeature(sock, 'status@broadcast', makeStatusContent(rest), statusSendOptions(options, backgroundColor, font, list));
};

// Channel status reshared: status sendiri dengan attribution
// NEWSLETTER_STATUS + statusReshare CHANNEL_RESHARE (proto
// StatusAttribution, sama seperti whatsmeow waStatusAttributions).
// Isi status tetap dikirim ulang (teks/media dari pemanggil), label
// Reshared + tautan channel dari attribution-nya. Render WA asli
// belum terverifikasi dari companion.
export const CHANNEL_STATUS_RESHARE_EXPERIMENTAL = 'channel status reshared: attribution proto terkonfirmasi, render WA asli belum terverifikasi';
export const makeChannelStatusReshareContent = ({ newsletterJid, channelJid, serverMessageId, messageId, channelMessageId, duration, hasMultipleReshares, contextInfo, ...status } = {}) => {
    const jid = req(newsletterJid ?? channelJid, 'newsletterJid');
    if (!String(jid).endsWith('@newsletter')) throw new TypeError('newsletterJid harus @newsletter');
    const attribution = makeNewsletterStatusAttribution({
        newsletterJid: jid,
        messageId: req(serverMessageId ?? channelMessageId ?? messageId, 'serverMessageId'),
        duration, hasMultipleReshares
    });
    return {
        ...makeStatusContent(status),
        contextInfo: {
            ...(contextInfo || {}),
            statusAttributions: [...(contextInfo?.statusAttributions || []), attribution]
        }
    };
};
export const sendChannelStatusReshare = async (sock, input = {}, options = {}) => {
    const { audience, statusJidList, backgroundColor, font, ...rest } = input;
    const list = await normalizeStatusAudience(sock, input, options);
    return sendWaFeature(sock, 'status@broadcast', makeChannelStatusReshareContent(rest), statusSendOptions(options, backgroundColor, font, list));
};
export const GROUP_STATUS_PERMISSION_EXPERIMENTAL = 'group status permissions Android beta 2.27.1.9 under development: node setting belum ketemu di proto/upstream, belum diimplementasikan';

// Status mention/question/add-yours/reshare. Field proto:
// StatusMentionMessage{quotedStatus}, questionMessage/statusAddYours
// (FutureProof), StatusQuestionAnswerMessage{key,text},
// StatusQuotedMessage{type,text,thumbnail,originalStatusId}.
// Render belum terverifikasi di WA asli.
export const makeStatusMentionContent = ({ quotedStatus, key, contextInfo } = {}) => ({
    statusMentionMessage: { quotedStatus: quotedStatus ?? req(key, 'key'), ...(contextInfo ? { contextInfo } : {}) }
});
export const makeStatusQuestionContent = ({ text, content, message, contextInfo } = {}) => ({
    questionMessage: { message: innerMessage(message ?? content ?? req(text, 'text'), { isQuestion: true, ...contextInfo }) }
});
export const makeStatusQuestionAnswerContent = ({ key, text } = {}) => ({
    statusQuestionAnswerMessage: { key: req(key, 'key'), text: req(text, 'text') }
});
export const makeStatusAddYoursContent = ({ text, content, message, contextInfo } = {}) => ({
    statusAddYours: { message: innerMessage(message ?? content ?? req(text, 'text'), contextInfo) }
});
export const makeStatusReshareContent = ({ key, text, thumbnail, originalStatusId, type = 0 } = {}) => ({
    statusQuotedMessage: { type, text, thumbnail, originalStatusId: originalStatusId ?? req(key, 'key') }
});
export const STATUS_INTERACTION_EXPERIMENTAL = 'status mention/question/add-yours/reshare: type proto terkonfirmasi, render belum terverifikasi';

// Zap: proto Message.instantImageMessage (IImageMessage) /
// instantVideoMessage (IVideoMessage). Media harus sudah berupa
// imageMessage/videoMessage terupload atau content media sendMessage
// biasa yang dipetakan pemanggil. Render/screenshot-block belum
// terverifikasi di WA asli.
export const makeZapContent = ({ image, video, imageMessage, videoMessage, caption, contextInfo } = {}) => {
    if (videoMessage || video) {
        const vm = videoMessage ?? (typeof video === 'object' && video.url === undefined && video.directPath ? video : null);
        if (!vm) throw new TypeError('makeZapContent: video harus videoMessage terupload (directPath/mediaKey), upload dulu lewat media biasa');
        return { instantVideoMessage: { ...vm, caption: caption ?? vm.caption, ...(contextInfo ? { contextInfo } : {}) } };
    }
    const im = imageMessage ?? (typeof image === 'object' && image?.directPath ? image : null);
    if (!im) throw new TypeError('makeZapContent: image harus imageMessage terupload (directPath/mediaKey), upload dulu lewat media biasa');
    return { instantImageMessage: { ...im, caption: caption ?? im.caption, ...(contextInfo ? { contextInfo } : {}) } };
};
export const ZAP_EXPERIMENTAL = 'zap instantImage/instantVideo: type proto terkonfirmasi, render belum terverifikasi';

// Parser bot invoke/task/feedback/group-participant dari pesan masuk.
// botInvokeMessage/botTaskMessage/botGroupParticipantMessage adalah
// FutureProofMessage{message}; BotFeedbackMessage ada di
// messageContextInfo.botMetadata.botFeedbackMessage.
export const parseBotMessage = (message = {}) => {
    const m = message.message ?? message;
    const unwrap = v => v?.message ?? v ?? null;
    const feedback = message.messageContextInfo?.botMetadata?.botFeedbackMessage ?? m.botFeedbackMessage ?? null;
    return {
        invoke: m.botInvokeMessage ? unwrap(m.botInvokeMessage) : null,
        task: m.botTaskMessage ? unwrap(m.botTaskMessage) : null,
        groupParticipant: m.botGroupParticipantMessage ? unwrap(m.botGroupParticipantMessage) : null,
        feedback: feedback ? {
            messageKey: feedback.messageKey ?? null, kind: feedback.kind ?? null,
            text: feedback.text ?? null,
            kindNegative: feedback.kindNegative ?? null,
            kindPositive: feedback.kindPositive ?? null,
            kindReport: feedback.kindReport ?? null
        } : null,
        metadata: parseBotMetadata(message)
    };
};

// Location request: proto RequestLocationMessage hanya {contextInfo},
// jadi builder-nya memang sesederhana itu. Status lokasi tidak ada
// type khusus; pakai sendStatus dengan image/video + caption lokasi.
export const makeLocationRequestContent = ({ contextInfo } = {}) => ({
    requestLocationMessage: { ...(contextInfo ? { contextInfo } : {}) }
});

// --- Pengirim generik ---
export const sendWaFeature = async (sock, jid, content, options = {}) => {
    if (!sock?.sendMessage) throw new TypeError('sock.sendMessage tidak tersedia');
    return sock.sendMessage(jid, content, options);
};
export const sendPoll = (sock, jid, poll, options) => sendWaFeature(sock, jid, makePollContent(poll), options);
export const sendEvent = (sock, jid, event, options) => sendWaFeature(sock, jid, makeEventContent(event), options);
export const sendReaction = (sock, jid, reaction, options) => sendWaFeature(sock, jid, makeReactionContent(reaction), options);
export const sendPin = (sock, jid, pin, options) => sendWaFeature(sock, jid, makePinContent(pin), options);
export const sendViewOnceText = (sock, jid, content, options) => sendWaFeature(sock, jid, makeViewOnceTextContent(typeof content === 'string' ? { text: content } : content), options);
export const sendSpoiler = (sock, jid, content, options) => sendWaFeature(sock, jid, makeSpoilerContent(typeof content === 'string' ? { text: content } : content), options);
export const sendKeepInChat = (sock, jid, content, options) => sendWaFeature(sock, jid, makeKeepInChatContent(content), options);
export const sendStatusText = async (sock, status = {}, options = {}) => {
    const { backgroundColor, font, audience, statusJidList, ...rest } = status;
    const list = await normalizeStatusAudience(sock, status, options);
    return sendWaFeature(sock, 'status@broadcast', makeStatusTextContent(rest), statusSendOptions(options, backgroundColor, font, list));
};

// --- rz20 timbunan: sticker EXIF 0x5741 + rich group description ---
// Metadata pack stiker WA disimpan di chunk EXIF WebP: TIFF little
// endian, satu entry tag 0x5741 ("WA"), type UNDEFINED(7), isi JSON
// {sticker-pack-id, sticker-pack-name, sticker-pack-publisher, emojis}.
// Builder/parser payload EXIF saja; injeksi ke file WebP tidak
// dilakukan di sini (butuh VP8X flag EXIF yang benar per file).
export const WA_STICKER_EXIF_TAG = 0x5741;
export const buildStickerExif = ({ packId, packName, publisher, emojis } = {}) => {
    const json = Buffer.from(JSON.stringify({
        'sticker-pack-id': req(packId, 'packId'),
        'sticker-pack-name': packName ?? '',
        'sticker-pack-publisher': publisher ?? '',
        ...(emojis ? { emojis: Array.isArray(emojis) ? emojis : [emojis] } : {})
    }), 'utf-8');
    const header = Buffer.alloc(8 + 2 + 12 + 4);
    header.write('II', 0, 'ascii');
    header.writeUInt16LE(42, 2);
    header.writeUInt32LE(8, 4);
    header.writeUInt16LE(1, 8);
    header.writeUInt16LE(WA_STICKER_EXIF_TAG, 10);
    header.writeUInt16LE(7, 12);
    header.writeUInt32LE(json.length, 14);
    header.writeUInt32LE(header.length, 18);
    header.writeUInt32LE(0, 22);
    return Buffer.concat([header, json]);
};
export const parseStickerExif = (buffer) => {
    if (!buffer || buffer.length < 26) return null;
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const le = buf.toString('ascii', 0, 2) === 'II';
    const be = buf.toString('ascii', 0, 2) === 'MM';
    if (!le && !be) return null;
    const u16 = le ? o => buf.readUInt16LE(o) : o => buf.readUInt16BE(o);
    const u32 = le ? o => buf.readUInt32LE(o) : o => buf.readUInt32BE(o);
    if (u16(2) !== 42) return null;
    const ifd = u32(4);
    if (ifd + 2 > buf.length) return null;
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > buf.length) break;
        if (u16(entry) !== WA_STICKER_EXIF_TAG) continue;
        const len = u32(entry + 4);
        const offset = len <= 4 ? entry + 8 : u32(entry + 8);
        if (offset + len > buf.length) return null;
        try {
            const parsed = JSON.parse(buf.toString('utf-8', offset, offset + len));
            return {
                packId: parsed['sticker-pack-id'] ?? null,
                packName: parsed['sticker-pack-name'] ?? null,
                publisher: parsed['sticker-pack-publisher'] ?? null,
                emojis: parsed.emojis ?? null,
                raw: parsed
            };
        } catch { return null; }
    }
    return null;
};

// Rich group description: beta WABetaInfo 2026-12-11 (links/lists/rich
// text), field proto/stanza BELUM terkonfirmasi — jadi parser/validator
// saja, TIDAK ada builder karangan. groupUpdateDescription tetap jalur
// teks biasa yang sudah ada.
export const RICH_GROUP_DESCRIPTION_UNVERIFIED = 'rich group description: beta terkonfirmasi WABetaInfo, field proto/stanza belum terkonfirmasi; parser/validator saja';
export const GROUP_DESCRIPTION_MAX_LENGTH = 512;
export const parseRichGroupDescription = (input) => {
    const text = typeof input === 'string' ? input
        : input?.desc ?? input?.description ?? input?.text ?? '';
    const str = typeof text === 'string' ? text : '';
    const links = [...str.matchAll(/https?:\/\/[^\s<>"']+/g)].map(m => m[0].replace(/[).,]+$/, ''));
    const mentions = [...str.matchAll(/@(\d{5,20})/g)].map(m => m[1]);
    const lines = str.split('\n');
    const listItems = lines.filter(l => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l)).map(l => l.trim());
    return {
        text: str,
        length: str.length,
        links,
        mentions,
        listItems,
        hasFormatting: /\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|```[\s\S]+?```/.test(str),
        lineCount: lines.length
    };
};
export const validateRichGroupDescription = (input, { maxLength = GROUP_DESCRIPTION_MAX_LENGTH } = {}) => {
    const parsed = parseRichGroupDescription(input);
    const problems = [];
    if (!parsed.text.trim()) problems.push('deskripsi kosong');
    if (parsed.length > maxLength) problems.push(`deskripsi ${parsed.length} karakter melebihi maks ${maxLength}`);
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(parsed.text)) problems.push('deskripsi mengandung karakter kontrol');
    return { valid: problems.length === 0, problems, parsed, unverified: RICH_GROUP_DESCRIPTION_UNVERIFIED };
};

export default {
    WA_APK_REFERENCE_VERSION, makePollContent, makeQuizPollContent, makeEventContent,
    makeLocationContent, makeLiveLocationContent, makeContactContent, makeReactionContent,
    makePinContent, makeEditContent, makeDeleteContent, makeAlbumContent,
    makeCatalogProductContent, makeStatusTextContent, isLidJid, isPnJid, isGroupJid,
    isNewsletterJid, validateWaUsername, parseInviteLink, makePrivacySettings,
    sendWaFeature, sendPoll, sendEvent, sendReaction, sendPin, sendStatusText,
    makeGroupHistoryToggleAction, makeGroupHistoryBundle, summarizeGroupHistory,
    makeUpiQrImageContent, makeEmbeddedMusic, makeCallLogContent,
    makeClientPairingProps, describeCompanionRecoverySession, PAIRING_BETA_FEATURES,
    makeGroupStatusContent, makeGroupStatusMentionContent, makeViewOnceTextContent,
    makeViewOnceContent, makeSpoilerContent, KEEP_TYPES, makeKeepInChatContent,
    parseBotMetadata,
    parseGroupMembershipForm, makeGroupMembershipSubmission, parseGroupMembershipSubmission,
    makeChannelsFolderPreferenceAction, makeLabelScheduleAction,
    makeBloksWidgetContent, BLOKS_WIDGET_EXPERIMENTAL,
    sendViewOnceText, sendSpoiler, sendKeepInChat,
    makeChannelPollContent, sendChannelPoll, makeNewsletterScheduledContent,
    NEWSLETTER_SCHEDULED_EXPERIMENTAL, makeNewsletterAdminInviteContent,
    makeNewsletterFollowerInviteContent, makeStatusContent, sendStatus, normalizeStatusAudience,
    makeStatusMentionContent, makeStatusQuestionContent,
    makeStatusQuestionAnswerContent, makeStatusAddYoursContent,
    makeStatusReshareContent, STATUS_INTERACTION_EXPERIMENTAL,
    makeChannelStatusReshareContent, sendChannelStatusReshare,
    CHANNEL_STATUS_RESHARE_EXPERIMENTAL, GROUP_STATUS_PERMISSION_EXPERIMENTAL,
    makeZapContent, ZAP_EXPERIMENTAL, parseBotMessage, makeLocationRequestContent,
    WA_STICKER_EXIF_TAG, buildStickerExif, parseStickerExif,
    RICH_GROUP_DESCRIPTION_UNVERIFIED, GROUP_DESCRIPTION_MAX_LENGTH,
    parseRichGroupDescription, validateRichGroupDescription
};
