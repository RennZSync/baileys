const req = (v, m) => { if (v === undefined || v === null || v === '') throw new TypeError(m); return v };
export const WA_EMAIL_XMLNS = 'urn:xmpp:whatsapp:account';
export const WA_EMAIL_CONTEXTS = Object.freeze({ ONBOARDING: 'onboarding', SETTINGS: 'settings' });
export const WA_EMAIL_LIMITS = Object.freeze({ EMAIL_MAX_LENGTH: 320, CODE_LENGTH: 6, LOCALE_MIN_LENGTH: 2, LOCALE_MAX_LENGTH: 3 });
export const WA_EMAIL_ERROR_CODES = Object.freeze({ FORBIDDEN: 403, LOCKOUT: 534, CODE_EXPIRED: 535, CODE_INCORRECT: 536, TOO_MANY_RETRIES: 537 });
const iq = (type, content) => ({ tag: 'iq', attrs: { to: 's.whatsapp.net', type, xmlns: WA_EMAIL_XMLNS }, content });
const ctxNode = context => context === undefined ? [] : [{ tag: 'context', attrs: {}, content: req(context, 'context wajib') }];
export const buildGetEmailIq = () => iq('get', [{ tag: 'email', attrs: {} }]);
export const buildSetEmailIq = (email, context) => {
    req(email, 'email wajib');
    if (String(email).length > WA_EMAIL_LIMITS.EMAIL_MAX_LENGTH) throw new TypeError('email kepanjangan');
    return iq('set', [{ tag: 'email', attrs: {}, content: [...ctxNode(context), { tag: 'email_address', attrs: {}, content: String(email) }] }]);
};
const locale = (field, value) => {
    req(value, field + ' wajib');
    if (String(value).length < 2 || String(value).length > 3) throw new TypeError(field + ' harus 2-3 karakter');
    return String(value);
};
export const buildRequestEmailVerificationCodeIq = ({ languageCode, localeCode } = {}) => iq('set', [{ tag: 'verify_email', attrs: {}, content: [
    { tag: 'lg', attrs: {}, content: locale('languageCode', languageCode) },
    { tag: 'lc', attrs: {}, content: locale('localeCode', localeCode) }
] }]);
export const buildVerifyEmailCodeIq = code => {
    if (String(req(code, 'code wajib')).length !== WA_EMAIL_LIMITS.CODE_LENGTH) throw new TypeError('code harus 6 karakter');
    return iq('set', [{ tag: 'verify_email', attrs: {}, content: [{ tag: 'code', attrs: {}, content: String(code) }] }]);
};
export const buildConfirmEmailIq = context => iq('set', [{ tag: 'confirm_email', attrs: {}, ...(context !== undefined ? { content: ctxNode(context) } : {}) }]);
const child = (node, tag) => (Array.isArray(node?.content) ? node.content : []).find(n => n?.tag === tag);
const text = node => typeof node?.content === 'string' ? node.content : null;
export const parseEmailStatus = result => {
    const emailNode = child(result, 'email');
    if (!emailNode) return { email: null, verified: false, confirmed: false };
    return { email: text(child(emailNode, 'email_address')), verified: emailNode.attrs?.verified === 'true', confirmed: text(child(emailNode, 'confirmed')) === 'true' };
};
export const parseEmailVerifyCodeResult = result => {
    const emailNode = child(result, 'email');
    if (!emailNode) return { verified: false, autoVerifyFailed: false, email: null };
    return { verified: emailNode.attrs?.do_verify === 'true', autoVerifyFailed: text(child(emailNode, 'auto_verify')) === 'fail', email: text(child(emailNode, 'email_address')) };
};
export const classifyUnavailablePlaceholder = (node = {}) => {
    const type = node.attrs?.type || node.type;
    if (type === 'sender_drop') return { kind: 'sender_drop', resend: false };
    if (type === 'view_once') return { kind: 'view_once', resend: false };
    const kids = Array.isArray(node.content) ? node.content : [];
    if (kids.some(n => n?.tag === 'bot')) return { kind: 'bot', resend: false };
    if (node.attrs?.hosted === 'true') return { kind: 'hosted', resend: false };
    return { kind: type || 'other', resend: true };
};
export const WA_GAP_FEATURES = Object.freeze([
    ['coex-cloud-api', 'Coexistence WA Business mobile ke Cloud API (hosted :99)', 'belum'],
    ['mobile-primary-companion', 'Mobile-primary link/host/revoke companion sendiri', 'belum'],
    ['pqxdh', 'PQXDH ML-KEM-1024 sesi Signal 1:1', 'belum'],
    ['noise-pq', 'Noise PQ ML-KEM-512 opt-in', 'belum'],
    ['abprops-catalogue', 'Katalog AB props WA Web 2151+14', 'sebagian'],
    ['email-account', 'Email akun get/set/verify/confirm (mobile-only)', 'helper-iq'],
    ['broadcast-list', 'Broadcast list Business set/remove/send', 'sebagian'],
    ['bot-coordinator', 'Bot list/profile/sendPrompt/chunk decrypt terpadu', 'sebagian'],
    ['newsletter-plaintext-media', 'Newsletter upload/download media plaintext reusable', 'ada'],
    ['scheduled-send-api', 'scheduledTimestamp ter-wire sendMessage: <10 menit timer lokal, 10 menit-14 hari server conditionalReveal/meta (server belum terkonfirmasi WA asli)', 'sebagian'],
    ['history-sink', 'History sync streaming sink per item', 'ada'],
    ['placeholder-resend', 'Placeholder unavailable resend + sender_drop', 'sebagian'],
    ['media-reupload', 'requestMediaReupload media 404/410', 'ada'],
    ['mex-argo', 'Decoder MEX argo wire type', 'sebagian'],
    ['join-group-link-pending', 'joinGroupViaLink status joined/pending', 'ada'],
    ['sticker-pack-send', 'Kirim sticker pack builder lengkap', 'ada'],
    ['trusted-contact-token', 'Trusted contact token coordinator', 'belum'],
    ['store-packages', 'Store Redis/Mongo/MySQL/Postgres paket terpisah', 'sebagian'],
    ['native-crypto', 'Akselerator crypto Rust/WASM X25519+XEdDSA', 'belum'],
    ['media-utils', 'Media processor thumbnail/waveform/voice-note', 'sebagian'],
    ['voip-packages', 'VoIP MLow/SRTP/STUN/WebRTC paket terpisah', 'sebagian'],
    ['wam-plugin', 'Plugin WAM telemetry anti-fingerprint', 'sebagian'],
    ['fake-server', 'Fake WA server in-process buat e2e', 'belum'],
    ['mcp-server', 'MCP server multi-session dev-only', 'belum'],
    ['multi-session-write-behind', 'Multi-session scale + write-behind store', 'belum'],
    ['incoming-node-filter', 'Incoming node handler/filter ignoreKey', 'ada'],
    ['proxy-mobile', 'Proxy HTTP transport mobile', 'belum'],
    ['offline-resume-loop', 'Offline resume pull loop sampai drain', 'sebagian'],
    ['sticker-manager-bulk', 'Sticker manager bulk favorit sync stickerAction', 'sebagian'],
    ['gif-to-sticker', 'GIF ke animated webp sticker via ffmpeg', 'ada'],
    ['call-screening', 'Call screening ring/screening/silence voice', 'belum'],
    ['calendar-call-plugin', 'Calendar plug-in panggilan Google/Outlook', 'belum'],
    ['channel-insights', 'Channel update insights per postingan', 'belum'],
    ['ai-theme-background', 'Meta AI chat theme + video-call background prompt', 'belum'],
    ['travel-esim', 'Travel eSIM dalam WA', 'belum'],
    ['third-party-groups', 'Third-party group chats Eropa', 'belum'],
    ['voice-chat', 'Voice chat grup lightweight start + join invite joinable (wave jangan accept)', 'sebagian'],
    ['original-quality-plus', 'Kirim media original quality WA Plus', 'belum'],
    ['loop-short-videos', 'Loop video pendek otomatis Android beta 2.27.1.5 (pengaturan klien, default aktif)', 'belum'],
    ['email-reminders', 'Email reminders pesan/panggilan tak terkirim opt-in default mati (perlu email tertaut)', 'belum'],
    ['zaps-instant', 'Zaps foto/video instan 24 jam Android beta (makeZapContent ada, render klien belum)', 'sebagian'],
    ['emoji-keyboard-redesign', 'Keyboard emoji/GIF/sticker redesain Android beta 2.27.1.3 (UI klien)', 'belum'],
    ['chat-bar-redesign-ios', 'Chat bar redesain iOS beta (UI klien)', 'belum'],
    ['collaboration-themes', 'Tema kolaborasi Harry Potter + Tahun Baru 2027 (preset nama ada, aset server belum)', 'sebagian'],
    ['scheduled-messages-shortcut', 'Shortcut scheduled messages chat bar redesain Android beta 2.27.1.6 (UI klien, selalu kelihatan)', 'belum'],
    ['scheduled-messages-server', 'Scheduled messages server 10 menit-14 hari, edit teks/waktu sebelum kirim, grup member saat jadwal', 'sebagian'],
    ['chat-bar-redesign-android', 'Chat bar redesain Android beta 2.26.49.5 (UI klien)', 'belum'],
    ['zaps-camera-filters', 'Filter kamera Zaps 12 filter + blokir screenshot (UI klien)', 'belum'],
    ['proto-1060380832', 'Proto WA Web 1060380832: 5 tipe baru helper wire, generated WAProto belum regen', 'sebagian'],
    ['wasa-pairing-confirm', 'ProtocolMessage.wasaPairingConfirm field 45 (helper wire ada, pairing belum)', 'sebagian'],
    ['chat-mode-future-proof', 'HistorySync.chatModeFutureProofStates field 33 (helper wire ada, sink belum)', 'sebagian'],
    ['service-call-context', 'Message.Call.serviceCallContext field 14 konteks panggilan bisnis (helper wire ada)', 'sebagian'],
    ['fork-audit-2026-12-23', 'Audit WhiskeySockets/elaina/itsliaaa/Fhkry/tera: ping server, media cache, quiz channel, flow mapping, ack status, receipt LID', 'ada'],
    ['groups-truncated', 'groupFetchAllParticipating grup besar truncated diquery ulang batch 50rb peserta get_participating_groups_paginated', 'ada'],
    ['classic-sendmessage-keys', 'Kompatibilitas sendMessage buttons/sections/templateButtons (cards pakai interactive.carousel, album fan-out belum)', 'sebagian'],
    ['newsletter-upload-path', 'Upload newsletter path khusus + server thumb/transcode + quoted channel', 'sebagian'],
    ['waiters-flush-close', 'Waiter query abort saat socket tutup + flush event sebelum close', 'sebagian'],
    ['cta-copy-aiflow', 'cta_copy private: format auto per device (HP offer card, linked device interactive), copyButtonFormat offer/wrapped/interactive + limitedTimeOffer; aiFlow alias nativeFlow, bukan AiRich COPY_LINK lagi (iOS/WA asli belum terkonfirmasi)', 'sebagian'],
    ['scheduled-status', 'Scheduled status updates Android beta (UI/jadwal klien, builder belum)', 'belum'],
    ['scam-alert', 'Scam Alert peringatan pola penipuan pengirim tak dikenal (klien)', 'belum'],
    ['delete-screenshots-storage', 'Storage tool cari/hapus screenshot chat Android beta (klien)', 'belum'],
    ['in-app-browser', 'In-app browser buka link di dalam WA iOS beta (klien)', 'belum'],
    ['message-text-actions', 'Message text actions nomor/tanggal/alamat/email bisa ditap (klien)', 'belum'],
    ['dual-camera', 'Dual camera foto/video depan+belakang Android beta (klien)', 'belum'],
    ['photo-expansion', 'Photo expansion Meta AI 9:16 (klien)', 'belum'],
    ['rich-group-description', 'Deskripsi grup rich bold/italic/list/link Android beta (teks biasa tetap jalan)', 'sebagian'],
    ['contacts-tab-backup-storage', 'Contacts tab + backup storage WA sendiri (klien)', 'belum'],
    ['proto-1060734867', 'Proto bundle 1060734867: forwardedInteractiveA2UiMessage=144 unwrap, BusinessMessageForwardInfo.originalMessageId=2, TEE senderPrimaryIk helper wire, WAProto belum regen', 'sebagian'],
    ['proto-1060740457', 'WA Web fallback 1060740457 + association STREAMED_HEVC=25 AVIF_IMAGE_DUAL_UPLOAD=26 helper mandiri message-association', 'ada'],
    ['proto-1060877666', 'WA Web fallback 1060877666 (elaina 68bac75) + helper 23 tombol native flow Android (elaina 8c8aad5)', 'ada'],
    ['newsletter-admin-info', 'newsletterAdminInfo/newsletterAdminCapabilities/newsletterAdminCount MEX admin (WA asli belum terverifikasi)', 'sebagian'],
    ['group-status-permissions', 'Group status permissions Android beta 2.27.1.9 under development (admin atur everyone/only admins share status grup): node setting belum ketemu, belum diimplementasikan', 'belum'],
    ['channel-status-reshare', 'Channel status reshared ke status sendiri: attribution NEWSLETTER_STATUS/CHANNEL_RESHARE + conn.sendChannelStatusReshare (render WA asli belum terverifikasi)', 'sebagian'],
    ['tee-attestation', 'TEE/attestation + WasaPairingOffer/SuiteOffer 21 tipe bundle belum terdeklarasi WAProto, hanya registry', 'belum']
].map(([id, name, status]) => Object.freeze({ id, name, status })));
export const getWaGapFeatures = status => status ? WA_GAP_FEATURES.filter(f => f.status === status) : [...WA_GAP_FEATURES];
export const WA_PROTO_AUDIT = Object.freeze({
    whatsmeowRevision: 1060380832,
    bundleRevision: 1060734867,
    fallbackRevision: 1060877666,
    elainaRevision: 1060877666,
    localInterfaces: 1040,
    elainaInterfaces: 844,
    missingTypes: Object.freeze(['ChatModeFutureProofRecord', 'ChatModeFutureProofState', 'Message.Call.ServiceCallContext', 'UserDataDeletionResponse', 'UserDataDeletionResponse.Step', 'WasaPairingConfirm']),
    newFields: Object.freeze([
        'ProtocolMessage.wasaPairingConfirm=45',
        'HistorySync.chatModeFutureProofStates=33',
        'Message.Call.serviceCallContext=14',
        'MessageContextInfo.threadIds (alias threadId)',
        'BotMetadata.searchMetadata (alias sessionMetadata field 6)',
        'Message.forwardedInteractiveA2UiMessage=144',
        'ContextInfo.BusinessMessageForwardInfo.originalMessageId=2',
        'TEEMessage.senderPrimaryIk=23',
        'TEEServerInitiatedSendRequest.senderPrimaryIk=6',
        'MessageAssociation.AssociationType.STREAMED_HEVC_VIDEO_DUAL_UPLOAD=25',
        'MessageAssociation.AssociationType.AVIF_IMAGE_DUAL_UPLOAD=26',
        'NoiseCertificate.altSignature + Details.altKey/certificateProfile (sudah ada)'
    ]),
    bundleUndeclaredTypes: Object.freeze(['AmdSevSnpPolicy','AppraisalPolicy','ArtifactPolicy','AttestPolicy.NodeIdentity','AttestPolicy.NodeToken','AttestPolicy.TrustedNode','GuestPolicy','LocalServiceStream','MinimumTcbPolicy','NodeIdentity','NodeToken','PlatformPolicy','Policy','RevocationPolicy','TeePlatformTcb','TransparencyPolicy','TransparencyReport','TrustedNode','TrustedNodePolicy','WasaPairingOffer','WasaPairingSuiteOffer'])
});
const wireVarint = (out, value) => {
    let v = BigInt(value) & ((1n << 64n) - 1n);
    do { const b = Number(v & 127n); v >>= 7n; out.push(v ? b | 128 : b); } while (v);
};
const wireTag = (out, field, type) => wireVarint(out, field * 8 + type);
const wireBytes = (out, field, value) => {
    if (value === undefined || value === null) return;
    const b = typeof value === 'string' ? Buffer.from(value) : Buffer.from(value);
    if (b.length > 65536) throw new TypeError('proto field kepanjangan');
    wireTag(out, field, 2); wireVarint(out, b.length); for (const x of b) out.push(x);
};
const wireInt = (out, field, value) => { if (value !== undefined && value !== null) { wireTag(out, field, 0); wireVarint(out, value); } };
const wireRead = input => {
    const buf = Buffer.from(input || []);
    if (buf.length > 65536) throw new TypeError('proto kepanjangan');
    const fields = [];
    let pos = 0;
    const readVarint = () => {
        let result = 0n, shift = 0n;
        while (pos < buf.length && shift < 70n) {
            const b = buf[pos++];
            result |= BigInt(b & 127) << shift;
            if (!(b & 128)) return result;
            shift += 7n;
        }
        throw new TypeError('proto varint rusak');
    };
    while (pos < buf.length) {
        const tag = Number(readVarint()), field = tag >> 3, type = tag & 7;
        if (!field) throw new TypeError('proto field rusak');
        if (type === 0) fields.push([field, readVarint()]);
        else if (type === 2) {
            const len = Number(readVarint());
            if (len > buf.length - pos) throw new TypeError('proto length rusak');
            fields.push([field, buf.subarray(pos, pos + len)]); pos += len;
        } else if (type === 1) { fields.push([field, buf.subarray(pos, pos + 8)]); pos += 8; }
        else if (type === 5) { fields.push([field, buf.subarray(pos, pos + 4)]); pos += 4; }
        else throw new TypeError('proto wire type tidak didukung');
        if (pos > buf.length) throw new TypeError('proto kepotong');
    }
    return fields;
};
const asInt = v => Number(BigInt.asIntN(32, v));
const asUint = v => Number(BigInt.asUintN(32, v));
export const encodeWasaPairingConfirm = ({ pairingSuite, pairingRoutingToken, offerDigest, confirmTag } = {}) => {
    const out = [];
    wireInt(out, 1, pairingSuite); wireBytes(out, 2, pairingRoutingToken);
    wireBytes(out, 3, offerDigest); wireBytes(out, 4, confirmTag);
    return Buffer.from(out);
};
export const decodeWasaPairingConfirm = input => {
    const m = {};
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.pairingSuite = asInt(v);
        else if (f === 2) m.pairingRoutingToken = v.toString();
        else if (f === 3) m.offerDigest = Buffer.from(v);
        else if (f === 4) m.confirmTag = Buffer.from(v);
    }
    return m;
};
export const encodeChatModeFutureProofRecord = ({ fpVersion, fpType, fpBlob } = {}) => {
    const out = [];
    wireInt(out, 1, fpVersion); wireInt(out, 2, fpType); wireBytes(out, 3, fpBlob);
    return Buffer.from(out);
};
export const decodeChatModeFutureProofRecord = input => {
    const m = {};
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.fpVersion = asUint(v);
        else if (f === 2) m.fpType = asUint(v);
        else if (f === 3) m.fpBlob = Buffer.from(v);
    }
    return m;
};
export const encodeChatModeFutureProofState = ({ chatId, records } = {}) => {
    const out = [];
    wireBytes(out, 1, chatId);
    for (const r of records || []) wireBytes(out, 2, encodeChatModeFutureProofRecord(r));
    return Buffer.from(out);
};
export const decodeChatModeFutureProofState = input => {
    const m = { records: [] };
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.chatId = v.toString();
        else if (f === 2) m.records.push(decodeChatModeFutureProofRecord(v));
    }
    return m;
};
export const encodeServiceCallContext = ({ version, businessLid, callerDeviceJid, nativeCallId } = {}) => {
    const out = [];
    wireInt(out, 1, version); wireBytes(out, 2, businessLid);
    wireBytes(out, 3, callerDeviceJid); wireBytes(out, 4, nativeCallId);
    return Buffer.from(out);
};
export const decodeServiceCallContext = input => {
    const m = {};
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.version = asUint(v);
        else if (f === 2) m.businessLid = v.toString();
        else if (f === 3) m.callerDeviceJid = v.toString();
        else if (f === 4) m.nativeCallId = v.toString();
    }
    return m;
};
export const encodeUserDataDeletionResponse = ({ status, steps } = {}) => {
    const out = [];
    wireInt(out, 1, status);
    for (const s of steps || []) {
        const step = [];
        wireInt(step, 1, s.kind); wireInt(step, 2, s.outcome);
        wireBytes(out, 2, Buffer.from(step));
    }
    return Buffer.from(out);
};
export const decodeUserDataDeletionResponse = input => {
    const m = { steps: [] };
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.status = asInt(v);
        else if (f === 2) {
            const step = {};
            for (const [sf, sv] of wireRead(v)) {
                if (sf === 1) step.kind = asInt(sv);
                else if (sf === 2) step.outcome = asInt(sv);
            }
            m.steps.push(step);
        }
    }
    return m;
};
export const encodeBusinessMessageForwardInfo = ({ businessOwnerJid, originalMessageId } = {}) => {
    const out = [];
    wireBytes(out, 1, businessOwnerJid); wireBytes(out, 2, originalMessageId);
    return Buffer.from(out);
};
export const decodeBusinessMessageForwardInfo = input => {
    const m = {};
    for (const [f, v] of wireRead(input)) {
        if (f === 1) m.businessOwnerJid = v.toString();
        else if (f === 2) m.originalMessageId = v.toString();
    }
    return m;
};
export const encodeForwardedInteractiveA2UiMessage = innerMessageBytes => {
    const inner = [];
    wireBytes(inner, 1, req(innerMessageBytes, 'innerMessageBytes wajib'));
    const out = [];
    wireBytes(out, 144, Buffer.from(inner));
    return Buffer.from(out);
};
export const decodeForwardedInteractiveA2UiMessage = input => {
    for (const [f, v] of wireRead(input)) {
        if (f !== 144) continue;
        for (const [sf, sv] of wireRead(v)) if (sf === 1) return Buffer.from(sv);
    }
    return null;
};
export const encodeTeeSenderPrimaryIk = (senderPrimaryIk, serverInitiated = false) => {
    const out = [];
    wireBytes(out, serverInitiated ? 6 : 23, req(senderPrimaryIk, 'senderPrimaryIk wajib'));
    return Buffer.from(out);
};
export const decodeTeeSenderPrimaryIk = (input, serverInitiated = false) => {
    const want = serverInitiated ? 6 : 23;
    for (const [f, v] of wireRead(input)) if (f === want) return Buffer.from(v);
    return null;
};
