/**
 * wa-helpers-rz19.js — helper umum tambahan (rz19).
 *
 * Semua builder/parse/validasi di sini MURNI (tanpa network, tanpa import)
 * dan bentuk objeknya mengikuti field proto yang terkonfirmasi ada di
 * WAProto/index.d.ts (basis elaina-baileys, lihat WA_PROTO_REFERENCE di
 * wa-features.js). Helper ini sengaja TIDAK menduplikat export existing:
 * poll/event/location/contact/reaction/pin/album/katalog/status/newsletter
 * invite ada di wa-features.js; interactive/buttons/list/template/nativeFlow
 * dasar di lib/Features/interactive.js + native-flow.js; split payment &
 * payment reminder di lib/Features/payments.js; question/comment/scheduled
 * call di modern-messages.js; flow reply/poll result/payment invite di
 * extra-messages.js; rich/A2UI di MessageBuilder + a2ui.js.
 *
 * EKSPERIMENTAL: type/field proto terkonfirmasi, tetapi render di WhatsApp
 * asli dan penerimaan server untuk content baru di file ini BELUM
 * terverifikasi. Builder mengembalikan objek proto Message mentah
 * (mis. { orderMessage: {...} }), bukan content sendMessage tingkat tinggi;
 * jalur kirim/relay yang cocok adalah keputusan pemanggil. Untuk SyncAction,
 * yang dibuat hanya nilai SyncActionValue-nya — index/type/apiVersion
 * app-state TIDAK dikarang di sini dan harus diisi pemanggil dari mekanisme
 * app-state yang sudah dikenalnya. Satu-satunya pengecualian kemurnian
 * adalah sendRz19Content, wrapper tipis di atas sock.sendMessage.
 */

export const RZ19_HELPERS_EXPERIMENTAL =
    'wa-helpers-rz19: field proto terkonfirmasi di WAProto/index.d.ts, render WA asli + penerimaan server belum terverifikasi';

// Kunci content proto.Message (IMessage di WAProto/index.d.ts).
export const RZ19_MESSAGE_CONTENT_KEYS = Object.freeze([
    'conversation', 'extendedTextMessage', 'imageMessage', 'videoMessage',
    'audioMessage', 'documentMessage', 'stickerMessage', 'contactMessage',
    'contactsArrayMessage', 'locationMessage', 'liveLocationMessage',
    'reactionMessage', 'protocolMessage', 'templateMessage', 'listMessage',
    'listResponseMessage', 'buttonsMessage', 'buttonsResponseMessage',
    'interactiveMessage', 'interactiveResponseMessage', 'pollCreationMessage',
    'pollCreationMessageV2', 'pollCreationMessageV3', 'pollCreationMessageV4',
    'pollCreationMessageV5', 'pollCreationMessageV6', 'pollUpdateMessage',
    'pollAddOptionMessage', 'pollResultSnapshotMessage',
    'pollResultSnapshotMessageV3', 'pollCreationOptionImageMessage',
    'eventMessage', 'eventInviteMessage', 'eventCoverImage',
    'encEventResponseMessage', 'commentMessage', 'encCommentMessage',
    'groupInviteMessage', 'groupMentionedMessage', 'productMessage',
    'orderMessage', 'invoiceMessage', 'paymentInviteMessage',
    'sendPaymentMessage', 'requestPaymentMessage',
    'declinePaymentRequestMessage', 'cancelPaymentRequestMessage',
    'paymentDetailsMessage', 'paymentReminderMessage', 'splitPaymentMessage',
    'splitPaymentUpdateMessage', 'upiQrImageMessage', 'highlyStructuredMessage',
    'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension',
    'ephemeralMessage', 'editedMessage', 'documentWithCaptionMessage',
    'associatedChildMessage', 'deviceSentMessage', 'placeholderMessage',
    'secretEncryptedMessage', 'keepInChatMessage', 'pinInChatMessage',
    'requestPhoneNumberMessage', 'requestLocationMessage',
    'requestLocationUpdateMessage', 'albumMessage', 'stickerPackMessage',
    'lottieStickerMessage', 'audioStickerMessage', 'audioStickerPackMessage',
    'stickerSyncRmrMessage', 'instantImageMessage', 'instantVideoMessage',
    'ptvMessage', 'scheduledCallCreationMessage', 'scheduledCallEditMessage',
    'callLogMesssage', 'bcallMessage', 'vpcRequestMessage',
    'acp2SettingMessage', 'limitSharingMessage', 'spoilerMessage',
    'statusMentionMessage', 'groupStatusMentionMessage', 'groupStatusMessage',
    'groupStatusMessageV2', 'statusAddYours', 'statusNotificationMessage',
    'statusQuestionAnswerMessage', 'questionMessage', 'questionReplyMessage',
    'questionResponseMessage', 'statusQuotedMessage',
    'statusStickerInteractionMessage', 'statusLinkPreviewMetadata',
    'newsletterAdminInviteMessage', 'newsletterFollowerInviteMessage',
    'newsletterFollowerInviteMessageV2', 'newsletterAdminProfileMessage',
    'newsletterAdminProfileMessageV2', 'newsletterAdminProfileStatusMessage',
    'newsletterScheduledMessage', 'richResponseMessage', 'botInvokeMessage',
    'botTaskMessage', 'botForwardedMessage', 'botGroupParticipantMessage',
    'botPlatformRegistrationSuccessMessage', 'messageHistoryBundle',
    'messageHistoryNotice', 'conditionalRevealMessage', 'musicMessage',
    'groupRootKeyShare', 'rootSecretDistributeMessage',
    'senderKeyDistributionMessage', 'fastRatchetKeySenderKeyDistributionMessage',
    'encReactionMessage', 'templateButtonReplyMessage', 'messageContextInfo',
    'call', 'chat'
]);

// Field Message bertipe IFutureProofMessage { message } di proto.
export const RZ19_FUTURE_PROOF_KEYS = Object.freeze([
    'ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
    'viewOnceMessageV2Extension', 'editedMessage', 'documentWithCaptionMessage',
    'associatedChildMessage', 'groupStatusMessage', 'groupStatusMessageV2',
    'groupStatusMentionMessage', 'audioStickerMessage', 'audioStickerPackMessage',
    'spoilerMessage', 'lottieStickerMessage', 'limitSharingMessage',
    'acp2SettingMessage', 'newsletterAdminProfileMessage',
    'newsletterAdminProfileMessageV2', 'botPlatformRegistrationSuccessMessage',
    'eventCoverImage', 'pollCreationOptionImageMessage', 'groupMentionedMessage',
    'pollCreationMessageV4', 'forwardedInteractiveA2UiMessage'
]);

// proto.Message.OrderMessage.OrderStatus / OrderSurface
export const WA_ORDER_STATUS = Object.freeze({ INQUIRY: 1, ACCEPTED: 2, DECLINED: 3 });
export const WA_ORDER_SURFACE = Object.freeze({ CATALOG: 1 });
// proto.SyncActionValue.StatusPrivacyAction.StatusDistributionMode
export const STATUS_DISTRIBUTION_MODES = Object.freeze({
    ALLOW_LIST: 0, DENY_LIST: 1, CONTACTS: 2, CLOSE_FRIENDS: 3, CUSTOM_LIST: 4
});
// proto.Message.EventResponseMessage.EventResponseType
export const EVENT_RESPONSE_TYPES = Object.freeze({ UNKNOWN: 0, GOING: 1, NOT_GOING: 2, MAYBE: 3 });

const req = (v, name) => {
    if (v === undefined || v === null || v === '') throw new TypeError(`${name} wajib diisi`);
    return v;
};
const drop = (obj) => {
    for (const k of Object.keys(obj)) if (obj[k] === undefined || obj[k] === null) delete obj[k];
    return obj;
};
const arr = (v, name, min = 1) => {
    if (!Array.isArray(v) || v.length < min) throw new TypeError(`${name} harus array minimal ${min}`);
    return v;
};
const num = (v, name) => {
    const n = Number(req(v, name));
    if (!Number.isFinite(n)) throw new TypeError(`${name} harus angka`);
    return n;
};
const tsMs = (v) => (v === undefined || v === null ? undefined : v instanceof Date ? v.getTime() : num(v, 'timestamp'));
const tsSec = (v) => (v === undefined || v === null ? undefined : v instanceof Date ? Math.floor(v.getTime() / 1000) : num(v, 'timestamp'));
const bytes = (v, name) => {
    if (v === undefined || v === null) return undefined;
    if (v instanceof Uint8Array) return v;
    if (Array.isArray(v)) return Uint8Array.from(v);
    throw new TypeError(`${name} harus Uint8Array/Buffer atau array byte`);
};
const currency = (v = 'IDR') => {
    const c = String(v).toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw new TypeError('currency harus kode ISO 4217 tiga huruf, mis. IDR');
    return c;
};
// IMoney { value, offset, currencyCode }; amount adalah nilai manusiawi.
const moneyValue = (amount, code, offset = 1000) => {
    const a = num(amount, 'amount');
    if (a < 0) throw new TypeError('amount tidak boleh negatif');
    if (!Number.isInteger(offset) || offset <= 0) throw new TypeError('offset harus bilangan bulat positif');
    return { value: Math.round(a * offset), offset, currencyCode: currency(code) };
};
const readMoneyValue = (m) => (!m || !Number(m.offset)
    ? undefined
    : { amount: Number(m.value || 0) / Number(m.offset), currencyCode: m.currencyCode });
// Terima string / { text } / objek proto Message; kembalikan objek proto Message.
const innerMessage = (input, name = 'message') => {
    req(input, name);
    if (typeof input === 'string') return { extendedTextMessage: { text: input } };
    if (typeof input !== 'object') throw new TypeError(`${name} harus string atau objek proto Message`);
    if (typeof input.text === 'string' && !getRz19MessageType(input)) {
        return { extendedTextMessage: { text: input.text } };
    }
    return input;
};

// ---------------------------------------------------------------------------
// Message type / contextInfo / key
// ---------------------------------------------------------------------------

/** Kunci content proto pertama yang dikenal; menerima Message atau WebMessageInfo. */
export const getRz19MessageType = (content) => {
    const msg = content?.message && typeof content.message === 'object' && content.key
        ? content.message
        : content;
    if (!msg || typeof msg !== 'object') return undefined;
    return RZ19_MESSAGE_CONTENT_KEYS.find((k) => msg[k] !== undefined && msg[k] !== null);
};

/** Buka bungkus FutureProofMessage (ephemeral/viewOnce/spoiler/dll) sampai content inti. */
export const unwrapRz19Message = (content, maxDepth = 5) => {
    let msg = content?.message && content?.key ? content.message : content;
    for (let i = 0; i < maxDepth && msg && typeof msg === 'object'; i++) {
        const key = RZ19_FUTURE_PROOF_KEYS.find((k) => msg[k]?.message);
        if (!key) break;
        msg = msg[key].message;
    }
    return msg;
};

/** Ambil contextInfo dari content inti (setelah unwrap), bila ada. */
export const extractRz19ContextInfo = (content) => {
    const msg = unwrapRz19Message(content);
    const type = getRz19MessageType(msg);
    if (!type) return undefined;
    if (type === 'messageContextInfo') return msg.messageContextInfo;
    const inner = msg[type];
    return inner && typeof inner === 'object' ? inner.contextInfo : undefined;
};

/** Validasi + normalisasi IMessageKey { remoteJid, fromMe, id, participant }. */
export const normalizeRz19MessageKey = (key, name = 'key') => {
    req(key, name);
    if (typeof key !== 'object') throw new TypeError(`${name} harus objek MessageKey`);
    return drop({
        remoteJid: key.remoteJid ? String(key.remoteJid) : undefined,
        fromMe: key.fromMe === undefined ? undefined : !!key.fromMe,
        id: String(req(key.id, `${name}.id`)),
        participant: key.participant ? String(key.participant) : undefined
    });
};

/** IContextInfo dasar: mention, quote, forward, expiration. */
export const makeRz19ContextInfo = ({
    mentionedJid, stanzaId, participant, quotedMessage, remoteJid,
    forwardingScore, isForwarded, expiration, ephemeralSettingTimestamp,
    groupMentions, forwardedNewsletterMessageInfo, externalAdReply, memberLabel
} = {}) => drop({
    mentionedJid: mentionedJid === undefined ? undefined : arr(mentionedJid, 'mentionedJid', 0).map(String),
    stanzaId, participant, remoteJid,
    quotedMessage: quotedMessage === undefined ? undefined : innerMessage(quotedMessage, 'quotedMessage'),
    forwardingScore: forwardingScore === undefined ? undefined : num(forwardingScore, 'forwardingScore'),
    isForwarded: isForwarded === undefined ? (forwardingScore ? true : undefined) : !!isForwarded,
    expiration: expiration === undefined ? undefined : num(expiration, 'expiration'),
    ephemeralSettingTimestamp: tsSec(ephemeralSettingTimestamp),
    groupMentions, forwardedNewsletterMessageInfo, externalAdReply, memberLabel
});

/** ContextInfo atribusi forward dari channel: IForwardedNewsletterMessageInfo. */
export const makeForwardedNewsletterContextInfo = ({
    newsletterJid, serverMessageId, newsletterName, contentType, accessibilityText, profileName
} = {}) => ({
    forwardedNewsletterMessageInfo: drop({
        newsletterJid: String(req(newsletterJid, 'newsletterJid')),
        serverMessageId: serverMessageId === undefined ? undefined : num(serverMessageId, 'serverMessageId'),
        newsletterName, contentType, accessibilityText, profileName
    })
});

/** ContextInfo mention grup: groupMentions[] = IGroupMention { groupJid, groupSubject }. */
export const makeGroupMentionsContextInfo = (groups) => ({
    groupMentions: arr(groups, 'groups').map((g, i) => drop({
        groupJid: String(req(g?.groupJid ?? g?.jid, `groups[${i}].groupJid`)),
        groupSubject: g?.groupSubject ?? g?.subject
    }))
});

/** ContextInfo iklan/CTWA: IExternalAdReplyInfo (subset field proto). */
export const makeExternalAdReplyContextInfo = ({
    title, body, mediaType, thumbnailUrl, mediaUrl, sourceType, sourceId,
    sourceUrl, containsAutoReply, renderLargerThumbnail, showAdAttribution, thumbnail
} = {}) => ({
    externalAdReply: drop({
        title: req(title, 'title'), body, mediaType, thumbnailUrl, mediaUrl,
        sourceType, sourceId, sourceUrl,
        containsAutoReply: containsAutoReply === undefined ? undefined : !!containsAutoReply,
        renderLargerThumbnail: renderLargerThumbnail === undefined ? undefined : !!renderLargerThumbnail,
        showAdAttribution: showAdAttribution === undefined ? undefined : !!showAdAttribution,
        thumbnail: bytes(thumbnail, 'thumbnail')
    })
});

/** IMemberLabel { label, labelTimestamp, showAdminBadge } untuk contextInfo/protocol. */
export const makeMemberLabel = ({ label, labelTimestamp, showAdminBadge } = {}) => drop({
    label: String(req(label, 'label')),
    labelTimestamp: tsSec(labelTimestamp),
    showAdminBadge: showAdminBadge === undefined ? undefined : !!showAdminBadge
});

/** placeholderMessage { type } — PlaceholderType.MASK_LINKED_DEVICES = 0. Eksperimental. */
export const makePlaceholderContent = ({ type = 0 } = {}) => ({
    placeholderMessage: { type: num(type, 'type') }
});

/** Bungkus content dalam field FutureProofMessage mana pun yang dikenal proto. */
export const makeFutureProofContent = (kind, message) => {
    if (!RZ19_FUTURE_PROOF_KEYS.includes(kind)) {
        throw new TypeError(`kind harus salah satu: ${RZ19_FUTURE_PROOF_KEYS.join(', ')}`);
    }
    return { [kind]: { message: innerMessage(message) } };
};

/** requestPhoneNumberMessage { contextInfo }. Eksperimental. */
export const makeRequestPhoneNumberContent = ({ contextInfo } = {}) => ({
    requestPhoneNumberMessage: drop({ contextInfo })
});

/** stickerSyncRmrMessage { filehash[], rmrSource, requestTimestamp }. Eksperimental. */
export const makeStickerSyncRmrContent = ({ filehash, fileHash, rmrSource, requestTimestamp } = {}) => ({
    stickerSyncRmrMessage: drop({
        filehash: arr(filehash ?? fileHash, 'filehash').map(String),
        rmrSource,
        requestTimestamp: tsMs(requestTimestamp)
    })
});

/**
 * highlyStructuredMessage (template HSM): { namespace, elementName, params,
 * fallbackLg, fallbackLc, deterministicLg, deterministicLc, localizableParams }.
 * Eksperimental — pengiriman template bisnis biasanya lewat jalur khusus.
 */
export const makeHighlyStructuredContent = ({
    namespace, elementName, params = [], fallbackLg, fallbackLc,
    deterministicLg, deterministicLc, localizableParams, hydratedHsm
} = {}) => ({
    highlyStructuredMessage: drop({
        namespace: String(req(namespace, 'namespace')),
        elementName: String(req(elementName, 'elementName')),
        params: arr(params, 'params', 0).map(String),
        fallbackLg, fallbackLc, deterministicLg, deterministicLc,
        localizableParams, hydratedHsm
    })
});

/** deviceSentMessage { destinationJid, message, phash } — internal multi-device. Eksperimental. */
export const makeDeviceSentContent = ({ destinationJid, message, phash } = {}) => ({
    deviceSentMessage: drop({
        destinationJid: String(req(destinationJid, 'destinationJid')),
        message: innerMessage(message),
        phash
    })
});

/** Parse secretEncryptedMessage tanpa dekripsi: metadata saja. */
export const parseSecretEncryptedMessage = (content) => {
    const m = unwrapRz19Message(content)?.secretEncryptedMessage;
    if (!m) return undefined;
    return drop({
        targetMessageKey: m.targetMessageKey,
        secretEncType: m.secretEncType,
        remoteKeyId: m.remoteKeyId,
        hasEncPayload: !!m.encPayload?.length,
        hasEncIv: !!m.encIv?.length
    });
};

/** Parse encCommentMessage tanpa dekripsi: metadata saja. */
export const parseEncCommentMessage = (content) => {
    const m = unwrapRz19Message(content)?.encCommentMessage;
    if (!m) return undefined;
    return {
        targetMessageKey: m.targetMessageKey,
        hasEncPayload: !!m.encPayload?.length,
        hasEncIv: !!m.encIv?.length
    };
};

/** IDisappearingMode { initiator, trigger, initiatorDeviceJid, initiatedByMe }. */
export const makeDisappearingModeSetting = ({ initiator, trigger, initiatorDeviceJid, initiatedByMe } = {}) => drop({
    initiator: initiator === undefined ? undefined : num(initiator, 'initiator'),
    trigger: trigger === undefined ? undefined : num(trigger, 'trigger'),
    initiatorDeviceJid,
    initiatedByMe: initiatedByMe === undefined ? undefined : !!initiatedByMe
});

/**
 * protocolMessage.limitSharing (ILimitSharing) — beda dari
 * limitSharingMessage (FutureProofMessage). Eksperimental.
 */
export const makeProtocolLimitSharingContent = ({
    sharingLimited = true, trigger, limitSharingSettingTimestamp, initiatedByMe, key
} = {}) => ({
    protocolMessage: drop({
        key: key === undefined ? undefined : normalizeRz19MessageKey(key),
        limitSharing: drop({
            sharingLimited: !!sharingLimited,
            trigger: trigger === undefined ? undefined : num(trigger, 'trigger'),
            limitSharingSettingTimestamp: tsSec(limitSharingSettingTimestamp),
            initiatedByMe: initiatedByMe === undefined ? undefined : !!initiatedByMe
        })
    })
});

// --- Wrapper FutureProofMessage spesifik (semua eksperimental) ---
export const makeLottieStickerContent = (message) => makeFutureProofContent('lottieStickerMessage', message);
export const makeLimitSharingContent = (message) => makeFutureProofContent('limitSharingMessage', message);
export const makeAcp2SettingContent = (message) => makeFutureProofContent('acp2SettingMessage', message);
export const makeBotPlatformRegistrationSuccessContent = (message) =>
    makeFutureProofContent('botPlatformRegistrationSuccessMessage', message);
export const makeGroupMentionedContent = (message) => makeFutureProofContent('groupMentionedMessage', message);
export const makeEventCoverImageContent = (message) => makeFutureProofContent('eventCoverImage', message);
/** newsletterAdminProfileMessage (v1) atau ...V2, keduanya FutureProofMessage. */
export const makeNewsletterAdminProfileContent = (message, { version = 1 } = {}) =>
    makeFutureProofContent(version === 2 ? 'newsletterAdminProfileMessageV2' : 'newsletterAdminProfileMessage', message);

// ---------------------------------------------------------------------------
// Interactive / nativeFlow (dasar buttons/list/template ada di Features)
// ---------------------------------------------------------------------------

const interactiveShell = ({ header, body, footer, contextInfo }) => drop({
    header: header === undefined ? undefined
        : typeof header === 'string' ? { title: header } : header,
    body: body === undefined ? undefined
        : typeof body === 'string' ? { text: body } : body,
    footer: footer === undefined ? undefined
        : typeof footer === 'string' ? { text: footer } : footer,
    contextInfo
});

/** interactiveMessage.carouselMessage { cards: InteractiveMessage[], messageVersion, carouselCardType }. */
export const makeInteractiveCarouselContent = ({
    cards, header, body, footer, contextInfo, messageVersion = 1, carouselCardType
} = {}) => ({
    interactiveMessage: drop({
        ...interactiveShell({ header, body, footer, contextInfo }),
        carouselMessage: drop({
            cards: arr(cards, 'cards').map((c, i) => {
                const card = c?.interactiveMessage ?? c;
                if (!card || typeof card !== 'object') throw new TypeError(`cards[${i}] harus objek InteractiveMessage`);
                return card;
            }),
            messageVersion: num(messageVersion, 'messageVersion'),
            carouselCardType
        })
    })
});

/** interactiveMessage.shopStorefrontMessage { id, surface, messageVersion }. Eksperimental. */
export const makeShopStorefrontContent = ({
    id, surface, header, body, footer, contextInfo, messageVersion = 1
} = {}) => ({
    interactiveMessage: drop({
        ...interactiveShell({ header, body, footer, contextInfo }),
        shopStorefrontMessage: drop({
            id: String(req(id, 'id')),
            surface: surface === undefined ? undefined : num(surface, 'surface'),
            messageVersion: num(messageVersion, 'messageVersion')
        })
    })
});

/** interactiveMessage.collectionMessage { bizJid, id, messageVersion }. Eksperimental. */
export const makeCollectionInteractiveContent = ({
    bizJid, id, header, body, footer, contextInfo, messageVersion = 1
} = {}) => ({
    interactiveMessage: drop({
        ...interactiveShell({ header, body, footer, contextInfo }),
        collectionMessage: drop({
            bizJid: String(req(bizJid, 'bizJid')),
            id: String(req(id, 'id')),
            messageVersion: num(messageVersion, 'messageVersion')
        })
    })
});

/** NativeFlowButton { name, buttonParamsJson } dari objek params. */
export const makeNativeFlowButtonParams = (name, params = {}) => ({
    name: String(req(name, 'name')),
    buttonParamsJson: typeof params === 'string' ? params : JSON.stringify(params ?? {})
});

/** Kebalikan makeNativeFlowButtonParams; params hasil JSON.parse atau null bila rusak. */
export const parseNativeFlowButtonParams = (button) => {
    if (!button || typeof button !== 'object') return undefined;
    let params = null;
    try { params = button.buttonParamsJson ? JSON.parse(button.buttonParamsJson) : {}; } catch { params = null; }
    return { name: button.name, params, valid: params !== null && !!button.name };
};

/**
 * Validasi struktural daftar NativeFlowButton. allowedNames opsional
 * (mis. NATIVE_FLOW_NAMES dari Features/native-flow.js) — tanpa itu,
 * nama apa pun diterima selama params JSON-nya valid.
 */
export const validateNativeFlowButtons = (buttons, { allowedNames, max } = {}) => {
    const errors = [];
    if (!Array.isArray(buttons) || !buttons.length) errors.push('buttons harus array tidak kosong');
    else {
        if (max !== undefined && buttons.length > max) errors.push(`buttons maksimal ${max}`);
        buttons.forEach((b, i) => {
            const parsed = parseNativeFlowButtonParams(b);
            if (!parsed?.name) errors.push(`buttons[${i}].name wajib diisi`);
            else if (allowedNames && !allowedNames.includes(parsed.name)) {
                errors.push(`buttons[${i}].name "${parsed.name}" tidak dikenal`);
            }
            if (parsed && parsed.params === null) errors.push(`buttons[${i}].buttonParamsJson bukan JSON valid`);
        });
    }
    return { valid: errors.length === 0, errors };
};

// ---------------------------------------------------------------------------
// Payments / commerce (split payment & reminder ada di Features/payments.js)
// ---------------------------------------------------------------------------

/** Nilai manusiawi -> amount1000 (skala proto order/request payment). */
export const toAmount1000 = (amount) => Math.round(num(amount, 'amount') * 1000);
/** amount1000 -> nilai manusiawi. */
export const fromAmount1000 = (amount1000) => num(amount1000, 'amount1000') / 1000;

/** paymentDetailsMessage { serviceType, amount: IMoney, payeeName, payerName, transactionId, status }. */
export const makePaymentDetailsContent = ({
    serviceType, amount, currency: code, offset, payeeName, payerName,
    transactionId, status, transactionTimestampMs, contextInfo
} = {}) => ({
    paymentDetailsMessage: drop({
        serviceType: serviceType === undefined ? undefined : num(serviceType, 'serviceType'),
        amount: amount === undefined ? undefined : moneyValue(amount, code, offset),
        payeeName, payerName,
        transactionTimestampMs: tsMs(transactionTimestampMs),
        transactionId: transactionId === undefined ? undefined : String(transactionId),
        status: status === undefined ? undefined : num(status, 'status'),
        contextInfo
    })
});

/** Parse paymentDetailsMessage -> amount manusiawi + metadata. */
export const parsePaymentDetailsContent = (content) => {
    const m = unwrapRz19Message(content)?.paymentDetailsMessage;
    if (!m) return undefined;
    return drop({
        serviceType: m.serviceType,
        ...readMoneyValue(m.amount),
        payeeName: m.payeeName, payerName: m.payerName,
        transactionId: m.transactionId, status: m.status,
        transactionTimestampMs: m.transactionTimestampMs === undefined
            ? undefined : Number(m.transactionTimestampMs)
    });
};

/**
 * requestPaymentMessage { noteMessage, currencyCodeIso4217, amount1000,
 * amount: IMoney, requestFrom, expiryTimestamp (detik), background }.
 * Eksperimental.
 */
export const makeRequestPaymentContent = ({
    amount, currency: code = 'IDR', note, noteMessage, requestFrom,
    expiryTimestamp, background
} = {}) => ({
    requestPaymentMessage: drop({
        noteMessage: noteMessage !== undefined ? innerMessage(noteMessage, 'noteMessage')
            : note !== undefined ? { extendedTextMessage: { text: String(note) } } : undefined,
        currencyCodeIso4217: currency(code),
        amount1000: toAmount1000(req(amount, 'amount')),
        amount: moneyValue(amount, code),
        requestFrom,
        expiryTimestamp: tsSec(expiryTimestamp),
        background
    })
});

/** declinePaymentRequestMessage { key }. Eksperimental. */
export const makeDeclinePaymentRequestContent = ({ key } = {}) => ({
    declinePaymentRequestMessage: { key: normalizeRz19MessageKey(req(key, 'key')) }
});

/** cancelPaymentRequestMessage { key }. Eksperimental. */
export const makeCancelPaymentRequestContent = ({ key } = {}) => ({
    cancelPaymentRequestMessage: { key: normalizeRz19MessageKey(req(key, 'key')) }
});

/**
 * sendPaymentMessage { gift, noteMessage, requestMessageKey, background,
 * transactionData }. Eksperimental — tidak membuat transaksi pembayaran.
 */
export const makeSendPaymentContent = ({
    note, noteMessage, requestMessageKey, gift, background, transactionData
} = {}) => ({
    sendPaymentMessage: drop({
        gift: gift === undefined ? undefined : drop({
            version: gift.version === undefined ? undefined : num(gift.version, 'gift.version'),
            look: gift.look,
            design: gift.design === undefined ? undefined : num(gift.design, 'gift.design'),
            seed: gift.seed === undefined ? undefined : num(gift.seed, 'gift.seed'),
            occasion: gift.occasion === undefined ? undefined : num(gift.occasion, 'gift.occasion')
        }),
        noteMessage: noteMessage !== undefined ? innerMessage(noteMessage, 'noteMessage')
            : note !== undefined ? { extendedTextMessage: { text: String(note) } } : undefined,
        requestMessageKey: requestMessageKey === undefined
            ? undefined : normalizeRz19MessageKey(requestMessageKey, 'requestMessageKey'),
        background, transactionData
    })
});

/**
 * invoiceMessage { note, token, attachmentType (0=image,1=pdf),
 * attachmentMimetype, attachmentDirectPath, ... }. Media lampiran harus
 * sudah terupload; helper ini tidak mengupload. Eksperimental.
 */
export const makeInvoiceContent = ({
    note, token, attachmentType, attachmentMimetype, attachmentMediaKey,
    attachmentMediaKeyTimestamp, attachmentFileSha256, attachmentFileEncSha256,
    attachmentDirectPath, attachmentJpegThumbnail
} = {}) => ({
    invoiceMessage: drop({
        note, token: String(req(token, 'token')),
        attachmentType: attachmentType === undefined ? undefined : num(attachmentType, 'attachmentType'),
        attachmentMimetype,
        attachmentMediaKey: bytes(attachmentMediaKey, 'attachmentMediaKey'),
        attachmentMediaKeyTimestamp: tsSec(attachmentMediaKeyTimestamp),
        attachmentFileSha256: bytes(attachmentFileSha256, 'attachmentFileSha256'),
        attachmentFileEncSha256: bytes(attachmentFileEncSha256, 'attachmentFileEncSha256'),
        attachmentDirectPath,
        attachmentJpegThumbnail: bytes(attachmentJpegThumbnail, 'attachmentJpegThumbnail')
    })
});

/**
 * orderMessage { orderId, itemCount, status, surface, message, orderTitle,
 * sellerJid, token, totalAmount1000, totalCurrencyCode, messageVersion }.
 * totalAmount adalah nilai manusiawi. Eksperimental.
 */
export const makeOrderContent = ({
    orderId, thumbnail, itemCount, status = WA_ORDER_STATUS.INQUIRY,
    surface = WA_ORDER_SURFACE.CATALOG, message, orderTitle, sellerJid, token,
    totalAmount, totalAmount1000, currency: code = 'IDR', contextInfo,
    messageVersion, orderRequestMessageId, catalogType
} = {}) => ({
    orderMessage: drop({
        orderId: String(req(orderId, 'orderId')),
        thumbnail: bytes(thumbnail, 'thumbnail'),
        itemCount: itemCount === undefined ? undefined : num(itemCount, 'itemCount'),
        status: num(status, 'status'),
        surface: num(surface, 'surface'),
        message, orderTitle,
        sellerJid: sellerJid === undefined ? undefined : String(sellerJid),
        token,
        totalAmount1000: totalAmount1000 !== undefined ? num(totalAmount1000, 'totalAmount1000')
            : totalAmount !== undefined ? toAmount1000(totalAmount) : undefined,
        totalCurrencyCode: currency(code),
        contextInfo,
        messageVersion: messageVersion === undefined ? undefined : num(messageVersion, 'messageVersion'),
        orderRequestMessageId: orderRequestMessageId === undefined
            ? undefined : normalizeRz19MessageKey(orderRequestMessageId, 'orderRequestMessageId'),
        catalogType
    })
});

/** Parse orderMessage -> total manusiawi + status/surface bernama. */
export const parseOrderContent = (content) => {
    const m = unwrapRz19Message(content)?.orderMessage;
    if (!m) return undefined;
    const nameOf = (table, v) => Object.keys(table).find((k) => table[k] === Number(v));
    return drop({
        orderId: m.orderId, itemCount: m.itemCount,
        status: m.status, statusName: nameOf(WA_ORDER_STATUS, m.status),
        surface: m.surface, surfaceName: nameOf(WA_ORDER_SURFACE, m.surface),
        message: m.message, orderTitle: m.orderTitle, sellerJid: m.sellerJid,
        token: m.token,
        totalAmount: m.totalAmount1000 === undefined ? undefined : fromAmount1000(m.totalAmount1000),
        totalCurrencyCode: m.totalCurrencyCode, catalogType: m.catalogType
    });
};

// ---------------------------------------------------------------------------
// Group / community / newsletter / status
// ---------------------------------------------------------------------------

/**
 * groupInviteMessage { groupJid, inviteCode, inviteExpiration (detik),
 * groupName, caption, groupType (0=default,1=parent/komunitas) }.
 * Eksperimental sebagai content mentah.
 */
export const makeGroupInviteContent = ({
    groupJid, inviteCode, inviteExpiration, groupName, caption,
    jpegThumbnail, contextInfo, groupType = 0
} = {}) => ({
    groupInviteMessage: drop({
        groupJid: String(req(groupJid, 'groupJid')),
        inviteCode: String(req(inviteCode, 'inviteCode')),
        inviteExpiration: tsSec(inviteExpiration),
        groupName, caption,
        jpegThumbnail: bytes(jpegThumbnail, 'jpegThumbnail'),
        contextInfo,
        groupType: num(groupType, 'groupType')
    })
});

/** newsletterFollowerInviteMessageV2 (field V2; V1 ada di wa-features.js). */
export const makeNewsletterFollowerInviteV2Content = ({
    newsletterJid, newsletterName, jpegThumbnail, caption, contextInfo
} = {}) => ({
    newsletterFollowerInviteMessageV2: drop({
        newsletterJid: String(req(newsletterJid, 'newsletterJid')),
        newsletterName, caption, contextInfo,
        jpegThumbnail: bytes(jpegThumbnail, 'jpegThumbnail')
    })
});

/** statusLinkPreviewMetadata { style }. Eksperimental. */
export const makeStatusLinkPreviewMetadataContent = ({ style = 0 } = {}) => ({
    statusLinkPreviewMetadata: { style: num(style, 'style') }
});

/** Ringkas GroupParticipant[] proto (rank 0=regular,1=admin,2=superadmin). */
export const summarizeGroupParticipants = (participants = []) => {
    const list = arr(participants, 'participants', 0);
    const by = (rank) => list.filter((p) => Number(p?.rank ?? 0) === rank)
        .map((p) => p.userJid ?? p.jid ?? p.id).filter(Boolean);
    return {
        total: list.length,
        regular: by(0), admins: by(1), superAdmins: by(2),
        adminCount: by(1).length + by(2).length
    };
};

/** Klasifikasi JID kasar (pn/lid/group/newsletter/broadcast/bot/hosted/lainnya). */
export const classifyWaJid = (jid) => {
    if (typeof jid !== 'string' || !jid.includes('@')) return { jid, kind: 'invalid', user: null, server: null };
    const [userPart, server] = jid.split('@');
    const user = userPart.split(':')[0];
    const kind = jid === 'status@broadcast' ? 'status'
        : server === 's.whatsapp.net' ? 'pn'
            : server === 'lid' ? 'lid'
                : server === 'g.us' ? 'group'
                    : server === 'newsletter' ? 'newsletter'
                        : server === 'broadcast' ? 'broadcast'
                            : server === 'bot' ? 'bot'
                                : server === 'hosted' || server === 'hosted.lid' ? 'hosted'
                                    : 'other';
    return { jid, kind, user, server, device: userPart.includes(':') ? userPart.split(':')[1] : null };
};

// ---------------------------------------------------------------------------
// Media / location / contact / poll / event
// ---------------------------------------------------------------------------

/** Validasi koordinat WGS84. */
export const validateCoordinates = (latitude, longitude) => {
    const lat = Number(latitude);
    const lon = Number(longitude);
    const valid = Number.isFinite(lat) && Number.isFinite(lon)
        && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    return {
        valid, latitude: lat, longitude: lon,
        reason: valid ? null : 'latitude harus -90..90 dan longitude -180..180'
    };
};

/** Jarak haversine meter antara {latitude,longitude} atau [lat,lon]. */
export const haversineMeters = (a, b) => {
    const p = (v) => (Array.isArray(v) ? { latitude: v[0], longitude: v[1] } : v);
    const A = p(a); const B = p(b);
    for (const [v, n] of [[A, 'a'], [B, 'b']]) {
        const check = validateCoordinates(v?.latitude, v?.longitude);
        if (!check.valid) throw new TypeError(`${n}: ${check.reason}`);
    }
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(B.latitude - A.latitude);
    const dLon = rad(B.longitude - A.longitude);
    const h = Math.sin(dLat / 2) ** 2
        + Math.cos(rad(A.latitude)) * Math.cos(rad(B.latitude)) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * liveLocationMessage mentah (beda dari makeLiveLocationContent sendMessage
 * di wa-features.js): termasuk sequenceNumber/timeOffset update live.
 */
export const makeRawLiveLocationContent = ({
    latitude, longitude, accuracyInMeters, speedInMps,
    degreesClockwiseFromMagneticNorth, caption, sequenceNumber, timeOffset,
    jpegThumbnail, contextInfo
} = {}) => {
    const check = validateCoordinates(latitude, longitude);
    if (!check.valid) throw new TypeError(check.reason);
    return {
        liveLocationMessage: drop({
            degreesLatitude: check.latitude, degreesLongitude: check.longitude,
            accuracyInMeters, speedInMps, degreesClockwiseFromMagneticNorth,
            caption,
            sequenceNumber: sequenceNumber === undefined ? undefined : num(sequenceNumber, 'sequenceNumber'),
            timeOffset: timeOffset === undefined ? undefined : num(timeOffset, 'timeOffset'),
            jpegThumbnail: bytes(jpegThumbnail, 'jpegThumbnail'),
            contextInfo
        })
    };
};

/** requestLocationUpdateMessage { key, updateType, senderTimestampMs }. Eksperimental. */
export const makeRequestLocationUpdateContent = ({ key, updateType = 0, senderTimestampMs } = {}) => ({
    requestLocationUpdateMessage: drop({
        key: normalizeRz19MessageKey(req(key, 'key')),
        updateType: num(updateType, 'updateType'),
        senderTimestampMs: tsMs(senderTimestampMs) ?? Date.now()
    })
});

/** Parse vCard sederhana (FN/ORG/EMAIL/TEL+waid) dari contactMessage. */
export const parseVCard = (vcard) => {
    const text = String(req(vcard, 'vcard'));
    const out = { displayName: null, org: null, email: null, phones: [] };
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const [head, ...rest] = line.split(':');
        const value = rest.join(':');
        const field = head.split(';')[0].toUpperCase();
        if (field === 'FN') out.displayName = value;
        else if (field === 'ORG') out.org = value.replace(/;+$/, '');
        else if (field === 'EMAIL') out.email = value;
        else if (field === 'TEL') {
            const waid = head.match(/waid=([\d]+)/i)?.[1] ?? null;
            out.phones.push({ number: value, waid, jid: waid ? `${waid}@s.whatsapp.net` : null });
        }
    }
    return out;
};

const rawContact = (c, i) => {
    if (c?.vcard) {
        return drop({
            displayName: c.displayName ?? parseVCard(c.vcard).displayName ?? undefined,
            vcard: String(c.vcard),
            contextInfo: c.contextInfo,
            isSelfContact: c.isSelfContact === undefined ? undefined : !!c.isSelfContact
        });
    }
    const name = req(c?.displayName ?? c?.name, `contacts[${i}].name`);
    const digits = String(req(c?.phone, `contacts[${i}].phone`)).replace(/[^\d]/g, '');
    if (!digits) throw new TypeError(`contacts[${i}].phone tidak mengandung angka`);
    const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`,
        c.org ? `ORG:${c.org};` : null,
        `TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`,
        c.email ? `EMAIL:${c.email}` : null, 'END:VCARD'].filter(Boolean).join('\n');
    return drop({ displayName: name, vcard, isSelfContact: c.isSelfContact });
};

/** contactMessage mentah { displayName, vcard, isSelfContact }. */
export const makeRawContactContent = (contact = {}) => ({ contactMessage: rawContact(contact, 0) });

/** contactsArrayMessage mentah { displayName, contacts: ContactMessage[] }. */
export const makeContactsArrayContent = ({ displayName, contacts, contextInfo } = {}) => {
    const list = arr(contacts, 'contacts').map(rawContact);
    return {
        contactsArrayMessage: drop({
            displayName: displayName ?? list[0]?.displayName,
            contacts: list,
            contextInfo
        })
    };
};

/**
 * Cek kelengkapan objek media terupload (image/video/audio/document/sticker
 * Message proto): directPath, mediaKey, fileSha256, mimetype.
 */
export const validateUploadedMediaMessage = (media, kind = 'media') => {
    const m = media?.[`${kind}Message`] ?? media;
    const required = ['directPath', 'mediaKey', 'fileSha256', 'mimetype'];
    const missing = !m || typeof m !== 'object'
        ? required
        : required.filter((f) => m[f] === undefined || m[f] === null || m[f] === '');
    return { valid: missing.length === 0, missing, kind };
};

/**
 * IInteractiveAnnotation untuk annotations image/video/status:
 * { polygonVertices: IPoint[], tapAction, location, newsletter, pixKey,
 *   statusLinkType, shouldSkipConfirmation, embeddedAction }.
 */
export const makeInteractiveAnnotation = ({
    polygonVertices, tapAction, location, newsletter, pixKey,
    statusLinkType, shouldSkipConfirmation, embeddedAction, sticker
} = {}) => drop({
    sticker,
    pixKey: pixKey === undefined ? undefined : drop({
        key: String(req(pixKey.key, 'pixKey.key')),
        keyType: pixKey.keyType === undefined ? undefined : num(pixKey.keyType, 'pixKey.keyType'),
        displayName: pixKey.displayName
    }),
    polygonVertices: polygonVertices === undefined ? undefined
        : arr(polygonVertices, 'polygonVertices').map((pt, i) => ({
            x: num(pt?.x, `polygonVertices[${i}].x`),
            y: num(pt?.y, `polygonVertices[${i}].y`)
        })),
    shouldSkipConfirmation: shouldSkipConfirmation === undefined ? undefined : !!shouldSkipConfirmation,
    statusLinkType: statusLinkType === undefined ? undefined : num(statusLinkType, 'statusLinkType'),
    location: location === undefined ? undefined : drop({
        degreesLatitude: num(location.degreesLatitude ?? location.latitude, 'location.latitude'),
        degreesLongitude: num(location.degreesLongitude ?? location.longitude, 'location.longitude'),
        name: location.name
    }),
    newsletter,
    embeddedAction: embeddedAction === undefined ? undefined : !!embeddedAction,
    tapAction: tapAction === undefined ? undefined : drop({
        title: tapAction.title,
        tapUrl: String(req(tapAction.tapUrl ?? tapAction.url, 'tapAction.tapUrl'))
    })
});

/**
 * pollResultSnapshotMessage / ...V3 { name, pollVotes: [{optionName,
 * optionVoteCount}], pollType }. Eksperimental.
 */
export const makePollResultSnapshotContent = ({ name, votes, pollVotes, pollType = 0, contextInfo, version } = {}) => {
    const list = arr(pollVotes ?? votes, 'votes').map((v, i) => ({
        optionName: String(req(v?.optionName ?? v?.name, `votes[${i}].optionName`)),
        optionVoteCount: num(v?.optionVoteCount ?? v?.count ?? 0, `votes[${i}].count`)
    }));
    const field = version === 3 ? 'pollResultSnapshotMessageV3' : 'pollResultSnapshotMessage';
    return { [field]: drop({ name: String(req(name, 'name')), pollVotes: list, pollType: num(pollType, 'pollType'), contextInfo }) };
};

/** Ringkas snapshot hasil poll: total, pemenang, persentase per opsi. */
export const summarizePollResultSnapshot = (content) => {
    const msg = unwrapRz19Message(content);
    const snap = msg?.pollResultSnapshotMessageV3 ?? msg?.pollResultSnapshotMessage ?? msg;
    const votes = (snap?.pollVotes ?? []).map((v) => ({
        optionName: v.optionName, count: Number(v.optionVoteCount || 0)
    }));
    const total = votes.reduce((s, v) => s + v.count, 0);
    const max = votes.reduce((s, v) => Math.max(s, v.count), 0);
    return {
        name: snap?.name, total,
        options: votes.map((v) => ({ ...v, percent: total ? Math.round((v.count / total) * 1000) / 10 : 0 })),
        winners: total ? votes.filter((v) => v.count === max).map((v) => v.optionName) : []
    };
};

/** Validasi rentang waktu event (start < end bila end ada). */
export const validateEventTimes = ({ startTime, endTime, startDate, endDate } = {}) => {
    const toMs = (v) => (v === undefined || v === null ? undefined
        : v instanceof Date ? v.getTime()
            : typeof v === 'number' && v < 1e12 ? v * 1000 : Number(new Date(v)));
    const start = toMs(startTime ?? startDate);
    const end = toMs(endTime ?? endDate);
    if (!Number.isFinite(start)) return { valid: false, reason: 'startTime wajib diisi', startMs: start, endMs: end };
    if (end !== undefined && (!Number.isFinite(end) || end <= start)) {
        return { valid: false, reason: 'endTime harus setelah startTime', startMs: start, endMs: end };
    }
    return { valid: true, reason: null, startMs: start, endMs: end, durationMs: end === undefined ? undefined : end - start };
};

// ---------------------------------------------------------------------------
// SyncActionValue: privacy / profile / chat sync (nilai saja, tanpa index)
// ---------------------------------------------------------------------------

/** statusPrivacy { mode, userJid[], shareToFb, shareToIg, customLists }. */
export const makeStatusPrivacyAction = ({
    mode = STATUS_DISTRIBUTION_MODES.CONTACTS, userJid = [], shareToFb, shareToIg, customLists
} = {}) => {
    const modeNum = typeof mode === 'string' ? STATUS_DISTRIBUTION_MODES[mode] : num(mode, 'mode');
    if (modeNum === undefined || !Object.values(STATUS_DISTRIBUTION_MODES).includes(modeNum)) {
        throw new TypeError(`mode harus salah satu: ${Object.keys(STATUS_DISTRIBUTION_MODES).join(', ')}`);
    }
    return {
        statusPrivacy: drop({
            mode: modeNum,
            userJid: arr(userJid, 'userJid', 0).map(String),
            shareToFb: shareToFb === undefined ? undefined : !!shareToFb,
            shareToIg: shareToIg === undefined ? undefined : !!shareToIg,
            customLists: customLists === undefined ? undefined : arr(customLists, 'customLists', 0).map((l, i) => drop({
                listId: String(req(l?.listId ?? l?.id, `customLists[${i}].listId`)),
                name: l?.name, emoji: l?.emoji,
                isSelected: l?.isSelected === undefined ? undefined : !!l.isSelected,
                userJid: l?.userJid?.map(String)
            }))
        })
    };
};

/** userStatusMuteAction { muted } — bisukan status user tertentu. */
export const makeUserStatusMuteAction = ({ muted = true } = {}) => ({
    userStatusMuteAction: { muted: !!muted }
});

/** privacySettingRelayAllCalls { isEnabled } — relay panggilan lewat server. */
export const makeRelayAllCallsAction = ({ isEnabled = true } = {}) => ({
    privacySettingRelayAllCalls: { isEnabled: !!isEnabled }
});

/** lockChatAction { locked }. */
export const makeLockChatAction = ({ locked = true } = {}) => ({
    lockChatAction: { locked: !!locked }
});

/** favoritesAction { favorites: [{ id }] }. */
export const makeFavoritesAction = ({ favorites, ids } = {}) => ({
    favoritesAction: {
        favorites: arr(favorites ?? ids, 'favorites', 0).map((f) => ({
            id: String(req(typeof f === 'string' ? f : f?.id, 'favorites[].id'))
        }))
    }
});

/** noteEditAction { type (1=unstructured,2=structured), chatJid, createdAt, deleted, unstructuredContent }. */
export const makeNoteEditAction = ({
    type = 1, chatJid, createdAt, deleted, unstructuredContent, content
} = {}) => ({
    noteEditAction: drop({
        type: num(type, 'type'),
        chatJid: chatJid === undefined ? undefined : String(chatJid),
        createdAt: tsMs(createdAt),
        deleted: deleted === undefined ? undefined : !!deleted,
        unstructuredContent: unstructuredContent ?? content
    })
});

/** threadPinAction { pinned }. */
export const makeThreadPinAction = ({ pinned = true } = {}) => ({
    threadPinAction: { pinned: !!pinned }
});

/** bubbleLockMessageAction { locked }. */
export const makeBubbleLockMessageAction = ({ locked = true } = {}) => ({
    bubbleLockMessageAction: { locked: !!locked }
});

/** unarchiveChatsSetting { unarchiveChats, unarchiveChannels }. */
export const makeUnarchiveChatsSettingAction = ({ unarchiveChats, unarchiveChannels } = {}) => ({
    unarchiveChatsSetting: drop({
        unarchiveChannels: unarchiveChannels === undefined ? undefined : !!unarchiveChannels,
        unarchiveChats: unarchiveChats === undefined ? undefined : !!unarchiveChats
    })
});

/** recentEmojiWeightsAction { weights: [{ emoji, weight }] }. */
export const makeRecentEmojiWeightsAction = ({ weights } = {}) => ({
    recentEmojiWeightsAction: {
        weights: arr(weights, 'weights', 0).map((w, i) => ({
            emoji: String(req(w?.emoji, `weights[${i}].emoji`)),
            weight: num(w?.weight, `weights[${i}].weight`)
        }))
    }
});

/** removeRecentStickerAction { lastStickerSentTs }. */
export const makeRemoveRecentStickerAction = ({ lastStickerSentTs } = {}) => ({
    removeRecentStickerAction: drop({ lastStickerSentTs: tsMs(lastStickerSentTs) })
});

/** lidContactAction { fullName, firstName, username, birthday, nonE2EeType }. */
export const makeLidContactAction = ({ fullName, firstName, username, birthday, nonE2EeType } = {}) => ({
    lidContactAction: drop({
        fullName: fullName === undefined ? undefined : String(fullName),
        firstName, username, birthday,
        nonE2EeType: nonE2EeType === undefined ? undefined : num(nonE2EeType, 'nonE2EeType')
    })
});

/** outContactAction { fullName, firstName }. */
export const makeOutContactAction = ({ fullName, firstName } = {}) => ({
    outContactAction: drop({
        fullName: String(req(fullName, 'fullName')),
        firstName
    })
});

/** newsletterSavedInterestsAction { newsletterSavedInterests } (string proto). */
export const makeNewsletterSavedInterestsAction = ({ interests, newsletterSavedInterests } = {}) => ({
    newsletterSavedInterestsAction: {
        newsletterSavedInterests: String(req(
            newsletterSavedInterests ?? (Array.isArray(interests) ? interests.join(',') : interests),
            'interests'
        ))
    }
});

/** aiThreadRenameAction { newTitle }. */
export const makeAiThreadRenameAction = ({ newTitle, title } = {}) => ({
    aiThreadRenameAction: { newTitle: String(req(newTitle ?? title, 'newTitle')) }
});

/** localeSetting { locale } mis. "id_ID". */
export const makeLocaleSettingAction = ({ locale } = {}) => {
    const value = String(req(locale, 'locale'));
    if (!/^[a-z]{2,3}([_-][A-Za-z]{2,4})?$/.test(value)) throw new TypeError('locale mis. "id" atau "id_ID"');
    return { localeSetting: { locale: value } };
};

/** timeFormatAction { isTwentyFourHourFormatEnabled }. */
export const makeTimeFormatAction = ({ isTwentyFourHourFormatEnabled = true, twentyFourHour } = {}) => ({
    timeFormatAction: { isTwentyFourHourFormatEnabled: !!(twentyFourHour ?? isTwentyFourHourFormatEnabled) }
});

/**
 * settingsSyncAction — hanya field proto yang dikenal yang diteruskan
 * (whitelist), field asing dibuang agar tidak mengarang protokol.
 */
export const makeSettingsSyncAction = (settings = {}) => {
    const allowed = [
        'mediaAutoDownloadQuality', 'stockWallpaperImageId', 'startAtLogin',
        'minimizeToTray', 'language', 'replaceTextWithEmoji',
        'bannerNotificationDisplayMode', 'unreadCounterBadgeDisplayMode',
        'isMessagesNotificationEnabled', 'isCallsNotificationEnabled',
        'isReactionsNotificationEnabled', 'isStatusReactionsNotificationEnabled',
        'isTextPreviewForNotificationEnabled', 'defaultNotificationToneId',
        'groupDefaultNotificationToneId', 'appTheme', 'wallpaperId',
        'isDoodleWallpaperEnabled', 'fontSize', 'isPhotosAutodownloadEnabled',
        'isAudiosAutodownloadEnabled', 'isVideosAutodownloadEnabled',
        'isDocumentsAutodownloadEnabled', 'disableLinkPreviews',
        'notificationToneId', 'mediaUploadQuality', 'isSpellCheckEnabled',
        'isEnterToSendEnabled', 'isGroupMessageNotificationEnabled',
        'isGroupReactionsNotificationEnabled', 'isStatusNotificationEnabled',
        'statusNotificationToneId', 'shouldPlaySoundForCallNotification',
        'chatThemeId', 'colorSchemeId'
    ];
    const out = {};
    for (const k of allowed) if (settings[k] !== undefined) out[k] = settings[k];
    if (!Object.keys(out).length) throw new TypeError('settingsSyncAction butuh minimal satu field yang dikenal');
    return { settingsSyncAction: out };
};

/** customerDataAction (bisnis) { chatJid, email, address, leadStage, ... }. */
export const makeCustomerDataAction = ({
    chatJid, contactType, email, altPhoneNumbers, birthday, address,
    acquisitionSource, leadStage, lastOrder, createdAt, modifiedAt
} = {}) => ({
    customerDataAction: drop({
        chatJid: String(req(chatJid, 'chatJid')),
        contactType: contactType === undefined ? undefined : num(contactType, 'contactType'),
        email, altPhoneNumbers,
        birthday: tsMs(birthday), address,
        acquisitionSource: acquisitionSource === undefined ? undefined : num(acquisitionSource, 'acquisitionSource'),
        leadStage: leadStage === undefined ? undefined : num(leadStage, 'leadStage'),
        lastOrder: tsMs(lastOrder), createdAt: tsMs(createdAt), modifiedAt: tsMs(modifiedAt)
    })
});

/** communityNestingStateAction { nestingState }. */
export const makeCommunityNestingStateAction = ({ nestingState = 0 } = {}) => ({
    communityNestingStateAction: { nestingState: num(nestingState, 'nestingState') }
});

/** IWallpaperSettings { filename, opacity, isGenAi } (objek, bukan SyncAction). */
export const makeWallpaperSettings = ({ filename, opacity, isGenAi } = {}) => drop({
    filename: filename === undefined ? undefined : String(filename),
    opacity: opacity === undefined ? undefined : num(opacity, 'opacity'),
    isGenAi: isGenAi === undefined ? undefined : !!isGenAi
});

// ---------------------------------------------------------------------------
// Send wrapper tipis (satu-satunya yang menyentuh sock)
// ---------------------------------------------------------------------------

/**
 * Kirim content hasil builder di atas lewat sock.sendMessage apa adanya.
 * Eksperimental: content proto mentah belum tentu diterima jalur
 * sendMessage untuk semua type; verifikasi di WA asli sebelum produksi.
 */
export const sendRz19Content = async (sock, jid, content, options) => {
    if (!sock || typeof sock.sendMessage !== 'function') {
        throw new TypeError('sendRz19Content butuh sock dengan sendMessage');
    }
    req(jid, 'jid');
    req(content, 'content');
    return sock.sendMessage(jid, content, options);
};

export default {
    RZ19_HELPERS_EXPERIMENTAL, RZ19_MESSAGE_CONTENT_KEYS, RZ19_FUTURE_PROOF_KEYS,
    WA_ORDER_STATUS, WA_ORDER_SURFACE, STATUS_DISTRIBUTION_MODES, EVENT_RESPONSE_TYPES,
    getRz19MessageType, unwrapRz19Message, extractRz19ContextInfo,
    normalizeRz19MessageKey, makeRz19ContextInfo, makeForwardedNewsletterContextInfo,
    makeGroupMentionsContextInfo, makeExternalAdReplyContextInfo, makeMemberLabel,
    makePlaceholderContent, makeFutureProofContent, makeRequestPhoneNumberContent,
    makeStickerSyncRmrContent, makeHighlyStructuredContent, makeDeviceSentContent,
    parseSecretEncryptedMessage, parseEncCommentMessage, makeDisappearingModeSetting,
    makeProtocolLimitSharingContent, makeLottieStickerContent, makeLimitSharingContent,
    makeAcp2SettingContent, makeBotPlatformRegistrationSuccessContent,
    makeGroupMentionedContent, makeEventCoverImageContent, makeNewsletterAdminProfileContent,
    makeInteractiveCarouselContent, makeShopStorefrontContent,
    makeCollectionInteractiveContent, makeNativeFlowButtonParams,
    parseNativeFlowButtonParams, validateNativeFlowButtons,
    toAmount1000, fromAmount1000, makePaymentDetailsContent, parsePaymentDetailsContent,
    makeRequestPaymentContent, makeDeclinePaymentRequestContent,
    makeCancelPaymentRequestContent, makeSendPaymentContent, makeInvoiceContent,
    makeOrderContent, parseOrderContent, makeGroupInviteContent,
    makeNewsletterFollowerInviteV2Content, makeStatusLinkPreviewMetadataContent,
    summarizeGroupParticipants, classifyWaJid, validateCoordinates, haversineMeters,
    makeRawLiveLocationContent, makeRequestLocationUpdateContent, parseVCard,
    makeRawContactContent, makeContactsArrayContent, validateUploadedMediaMessage,
    makeInteractiveAnnotation, makePollResultSnapshotContent, summarizePollResultSnapshot,
    validateEventTimes, makeStatusPrivacyAction, makeUserStatusMuteAction,
    makeRelayAllCallsAction, makeLockChatAction, makeFavoritesAction, makeNoteEditAction,
    makeThreadPinAction, makeBubbleLockMessageAction, makeUnarchiveChatsSettingAction,
    makeRecentEmojiWeightsAction, makeRemoveRecentStickerAction, makeLidContactAction,
    makeOutContactAction, makeNewsletterSavedInterestsAction, makeAiThreadRenameAction,
    makeLocaleSettingAction, makeTimeFormatAction, makeSettingsSyncAction,
    makeCustomerDataAction, makeCommunityNestingStateAction, makeWallpaperSettings,
    sendRz19Content
};
