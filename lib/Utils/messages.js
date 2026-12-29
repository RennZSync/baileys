import { Boom } from '@hapi/boom';
import { createHash, randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import {} from 'stream';
import { proto } from '../../WAProto/index.js';
import { CALL_AUDIO_PREFIX, CALL_VIDEO_PREFIX, MEDIA_KEYS, URL_REGEX, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { WAMessageStatus, WAProto } from '../Types/index.js';
import { isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary/index.js';
import { sha256 } from './crypto.js';
import { generateMessageIDV2, getKeyAuthor, unixTimestampSeconds } from './generics.js';
import { downloadContentFromMessage, encryptedStream, extractImageThumb, generateThumbnail, getAudioDuration, getAudioWaveform, getRawMediaUploadData, getStream, getVideoMetadata, isAnimatedWebpFile, toBuffer } from './messages-media.js';
import { shouldIncludeReportingToken } from './reporting-utils.js';
import { buildGalaxyFlowButton } from '../Features/galaxy-form.js';
import { buildFormNativeFlow } from '../Features/form-message.js';
import { makePollAddOptionMessage } from './modern-messages.js';
import { makeEventResponseContent, makePollVoteContent } from './addon-crypto.js';
import { buildInteractiveMessage, buildNativeFlowButton, makeCatalogMessageContent } from '../Features/interactive.js';
const MIMETYPE_MAP = {
    image: 'image/jpeg',
    video: 'video/mp4',
    document: 'application/pdf',
    audio: 'audio/ogg; codecs=opus',
    sticker: 'image/webp',
    'product-catalog-image': 'image/jpeg'
};
const MessageTypeProto = {
    image: WAProto.Message.ImageMessage,
    video: WAProto.Message.VideoMessage,
    audio: WAProto.Message.AudioMessage,
    sticker: WAProto.Message.StickerMessage,
    document: WAProto.Message.DocumentMessage
};
/**
 * Uses a regex to test whether the string contains a URL, and returns the URL if it does.
 * @param text eg. hello https://google.com
 * @returns the URL, eg. https://google.com
 */
export const extractUrlFromText = (text) => text.match(URL_REGEX)?.[0];
export const generateLinkPreviewIfRequired = async (text, getUrlInfo, logger) => {
    const url = extractUrlFromText(text);
    if (!!getUrlInfo && url) {
        try {
            const urlInfo = await getUrlInfo(url);
            return urlInfo;
        }
        catch (error) {
            // ignore if fails
            logger?.warn({ trace: error.stack }, 'url generation failed');
        }
    }
};
export const prepareLinkThumbnail = async (image, options = {}, { thumbnailWidth = 640, upload = true } = {}) => {
    if (upload && typeof options?.upload !== 'function') throw new Boom('a large link thumbnail has to be uploaded, so this needs an upload function', { statusCode: 400 });
    const widthTarget = Math.min(1280, Math.max(32, Number(thumbnailWidth) || 640));
    const source = Buffer.isBuffer(image) ? image : await toBuffer((await getStream(image, options.options)).stream, { maxBytes: 8 * 1024 * 1024 });
    let full;
    let width;
    let height;
    try {
        const probe = await extractImageThumb(source, widthTarget);
        width = Math.min(widthTarget, probe.original.width);
        height = Math.round(probe.original.height * width / probe.original.width);
        full = width === widthTarget ? probe.buffer : (await extractImageThumb(source, width)).buffer;
    } catch (error) {
        options.logger?.warn?.({ trace: error?.message }, 'no image library could measure the link thumbnail, so the card stays small');
        return { jpegThumbnail: source };
    }
    let jpegThumbnail;
    try { jpegThumbnail = (await extractImageThumb(source, Math.min(192, width))).buffer; }
    catch { jpegThumbnail = full; }
    if (!upload) return { jpegThumbnail };
    const blob = await encryptedStream(full, 'thumbnail-link', { logger: options.logger, opts: options.options });
    let result;
    try {
        result = await options.upload(blob.encFilePath, {
            fileEncSha256B64: blob.fileEncSha256.toString('base64'),
            mediaType: 'thumbnail-link',
            timeoutMs: options.mediaUploadTimeoutMs
        });
    } finally {
        await fs.unlink(blob.encFilePath).catch(() => {});
    }
    return {
        jpegThumbnail,
        highQualityThumbnail: {
            directPath: result.directPath,
            mediaKey: blob.mediaKey,
            mediaKeyTimestamp: unixTimestampSeconds(),
            fileSha256: blob.fileSha256,
            fileEncSha256: blob.fileEncSha256,
            width,
            height
        }
    };
};
export const getPollOptionHash = (optionName, fileSha256) => {
    const nameHash = createHash('sha256').update(String(optionName), 'utf-8').digest('hex');
    const fileHash = fileSha256 ? Buffer.from(fileSha256).toString('base64') : '';
    return createHash('sha256').update(nameHash + fileHash, 'utf-8').digest('hex');
};
export const hasValidAlbumMedia = message => !!(message?.imageMessage || message?.videoMessage);
export const hasValidInteractiveHeader = message => !!(message?.imageMessage || message?.videoMessage || message?.documentMessage || message?.productMessage || message?.locationMessage);
export const hasValidCarouselHeader = message => !!(message?.imageMessage || message?.videoMessage || message?.productMessage);
const assertColor = async (color) => {
    let assertedColor;
    if (typeof color === 'number') {
        assertedColor = color > 0 ? color : 0xffffffff + Number(color) + 1;
    }
    else {
        let hex = color.trim().replace('#', '');
        if (hex.length <= 6) {
            hex = 'FF' + hex.padStart(6, '0');
        }
        assertedColor = parseInt(hex, 16);
        return assertedColor;
    }
};

// song: audioMessage (ptt opsional) + artwork/judul/author lewat
// contextInfo.externalAdReply, pola yang sama dengan elaina-baileys
// (RexxHayanasi, MIT) supaya { song: {...} } tidak lagi Invalid media type.
const songThumbnail = async (artwork, width, logger) => {
    const source = Buffer.isBuffer(artwork) ? artwork : await toBuffer((await getStream(artwork)).stream);
    try {
        const { buffer } = await extractImageThumb(source, width);
        return buffer;
    }
    catch (error) {
        logger?.warn?.({ trace: error?.message }, 'could not downscale the song artwork, sending it whole');
        return source;
    }
};
const trimEmptyValues = (object) => {
    for (const key of Object.keys(object)) {
        if (object[key] === undefined) {
            delete object[key];
        }
    }
    return object;
};
export const prepareWAMessageMedia = async (message, options) => {
    const logger = options.logger;
    let mediaType;
    for (const key of MEDIA_KEYS) {
        if (key in message) {
            mediaType = key;
        }
    }
    if (!mediaType) {
        throw new Boom('Invalid media type', { statusCode: 400 });
    }
    const uploadData = {
        ...message,
        media: message[mediaType]
    };
    delete uploadData[mediaType];
    // check if cacheable + generate cache key
    const cacheableKey = typeof uploadData.media === 'object' &&
        'url' in uploadData.media &&
        !!uploadData.media.url &&
        !!options.mediaCache &&
        mediaType + ':' + uploadData.media.url.toString();
    if (mediaType === 'document' && !uploadData.fileName) {
        uploadData.fileName = 'file';
    }
    if (!uploadData.mimetype) {
        uploadData.mimetype = MIMETYPE_MAP[mediaType];
    }
    if (cacheableKey) {
        const mediaBuff = await options.mediaCache.get(cacheableKey);
        if (mediaBuff) {
            logger?.debug({ cacheableKey }, 'got media cache hit');
            const obj = proto.Message.decode(mediaBuff);
            let key = `${mediaType}Message`;
            if (mediaType === 'video' && !obj[key] && obj.ptvMessage) key = 'ptvMessage';
            if (!obj[key]) obj[key] = {};
            for (const field of ['caption', 'contextInfo', 'annotations', 'interactiveAnnotations', 'viewOnce', 'ptt', 'gifPlayback', 'backgroundArgb']) delete obj[key][field];
            Object.assign(obj[key], { ...uploadData, media: undefined });
            if (mediaType === 'video') {
                if (uploadData.ptv && obj.videoMessage) { obj.ptvMessage = obj.videoMessage; delete obj.videoMessage; }
                if (!uploadData.ptv && obj.ptvMessage) { obj.videoMessage = obj.ptvMessage; delete obj.ptvMessage; }
            }
            return obj;
        }
    }
    const isNewsletter = !!options.jid && isJidNewsletter(options.jid);
    if (isNewsletter) {
        logger?.info({ key: cacheableKey }, 'Preparing raw media for newsletter');
        const { filePath, fileSha256, fileLength } = await getRawMediaUploadData(uploadData.media, options.mediaTypeOverride || mediaType, logger);
        let uploaded;
        try {
            uploaded = await options.upload(filePath, {
                fileEncSha256B64: fileSha256.toString('base64'),
                mediaType: mediaType,
                timeoutMs: options.mediaUploadTimeoutMs,
                newsletter: true
            });
        } finally {
            await fs.unlink(filePath).catch(() => {});
        }
        const obj = WAProto.Message.fromObject({
            [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
                url: uploaded.mediaUrl,
                directPath: uploaded.directPath,
                fileSha256,
                fileLength,
                thumbnailDirectPath: uploaded.thumbnailDirectPath,
                thumbnailSha256: typeof uploaded.thumbnailSha256 === 'string' ? Buffer.from(uploaded.thumbnailSha256, 'base64') : uploaded.thumbnailSha256,
                ...uploadData,
                media: undefined
            })
        });
        if (uploaded.handle && obj[`${mediaType}Message`]) obj[`${mediaType}Message`].handle = uploaded.handle;
        if (uploadData.ptv) {
            obj.ptvMessage = obj.videoMessage;
            delete obj.videoMessage;
        }
        if (obj.stickerMessage) {
            obj.stickerMessage.stickerSentTs = Date.now();
        }
        if (cacheableKey) {
            logger?.debug({ cacheableKey }, 'set cache');
            await options.mediaCache.set(cacheableKey, WAProto.Message.encode(obj).finish());
        }
        return obj;
    }
    const requiresDurationComputation = mediaType === 'audio' && typeof uploadData.seconds === 'undefined';
    const requiresThumbnailComputation = (mediaType === 'image' || mediaType === 'video') && typeof uploadData['jpegThumbnail'] === 'undefined';
    const requiresWaveformProcessing = mediaType === 'audio' && uploadData.ptt === true && typeof uploadData.waveform === 'undefined';
    const requiresAudioBackground = options.backgroundColor && mediaType === 'audio' && uploadData.ptt === true;
    const requiresVideoMetadata = mediaType === 'video' && [uploadData.seconds, uploadData.width, uploadData.height].some(v => typeof v === 'undefined');
    const requiresAnimationDetection = mediaType === 'sticker' && typeof uploadData.isAnimated === 'undefined';
    const requiresOriginalForSomeProcessing = requiresDurationComputation || requiresThumbnailComputation || requiresVideoMetadata || requiresAnimationDetection;
    const { mediaKey, encFilePath, originalFilePath, fileEncSha256, fileSha256, fileLength } = await encryptedStream(uploadData.media, options.mediaTypeOverride || mediaType, {
        logger,
        saveOriginalFileIfRequired: requiresOriginalForSomeProcessing,
        opts: options.options
    });
    const fileEncSha256B64 = fileEncSha256.toString('base64');
    const [{ mediaUrl, directPath }] = await Promise.all([
        (async () => {
            const result = await options.upload(encFilePath, {
                fileEncSha256B64,
                mediaType,
                timeoutMs: options.mediaUploadTimeoutMs
            });
            logger?.debug({ mediaType, cacheableKey }, 'uploaded media');
            return result;
        })(),
        (async () => {
            try {
                if (requiresThumbnailComputation) {
                    const { thumbnail, originalImageDimensions } = await generateThumbnail(originalFilePath, mediaType, options);
                    uploadData.jpegThumbnail = thumbnail;
                    if (!uploadData.width && originalImageDimensions) {
                        uploadData.width = originalImageDimensions.width;
                        uploadData.height = originalImageDimensions.height;
                        logger?.debug('set dimensions');
                    }
                    logger?.debug('generated thumbnail');
                }
                if (requiresVideoMetadata) {
                    const metadata = await getVideoMetadata(originalFilePath);
                    if (metadata) {
                        uploadData.seconds ?? (uploadData.seconds = metadata.seconds);
                        if (typeof uploadData.width === 'undefined' && typeof uploadData.height === 'undefined') {
                            uploadData.width = metadata.width;
                            uploadData.height = metadata.height;
                        }
                    }
                }
                if (requiresAnimationDetection) {
                    uploadData.isAnimated = await isAnimatedWebpFile(originalFilePath);
                }
                if (requiresDurationComputation) {
                    uploadData.seconds = await getAudioDuration(originalFilePath);
                    logger?.debug('computed audio duration');
                }
                if (requiresWaveformProcessing) {
                    uploadData.waveform = await getAudioWaveform(originalFilePath, logger);
                    logger?.debug('processed waveform');
                }
                if (requiresAudioBackground) {
                    uploadData.backgroundArgb = await assertColor(options.backgroundColor);
                    logger?.debug('computed backgroundColor audio status');
                }
            }
            catch (error) {
                logger?.warn({ trace: error.stack }, 'failed to obtain extra info');
            }
        })()
    ]).finally(async () => {
        try {
            await fs.unlink(encFilePath);
            if (originalFilePath) {
                await fs.unlink(originalFilePath);
            }
            logger?.debug('removed tmp files');
        }
        catch (error) {
            logger?.warn('failed to remove tmp file');
        }
    });
    const obj = WAProto.Message.fromObject({
        [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
            url: mediaUrl,
            directPath,
            mediaKey,
            fileEncSha256,
            fileSha256,
            fileLength,
            mediaKeyTimestamp: unixTimestampSeconds(),
            ...uploadData,
            media: undefined
        })
    });
    if (uploadData.ptv) {
        obj.ptvMessage = obj.videoMessage;
        delete obj.videoMessage;
    }
    if (cacheableKey) {
        logger?.debug({ cacheableKey }, 'set cache');
        await options.mediaCache.set(cacheableKey, WAProto.Message.encode(obj).finish());
    }
    return obj;
};
export const prepareDisappearingMessageSettingContent = (ephemeralExpiration) => {
    ephemeralExpiration = ephemeralExpiration || 0;
    const content = {
        ephemeralMessage: {
            message: {
                protocolMessage: {
                    type: WAProto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING,
                    ephemeralExpiration
                }
            }
        }
    };
    return WAProto.Message.fromObject(content);
};
/**
 * Generate forwarded message content like WA does
 * @param message the message to forward
 * @param options.forceForward will show the message as forwarded even if it is from you
 */
export const generateForwardMessageContent = (message, forceForward) => {
    let content = message.message;
    if (!content) {
        throw new Boom('no content in message', { statusCode: 400 });
    }
    // hacky copy
    content = normalizeMessageContent(content);
    content = proto.Message.decode(proto.Message.encode(content).finish());
    let key = Object.keys(content)[0];
    let score = content?.[key]?.contextInfo?.forwardingScore || 0;
    score += message.key.fromMe && !forceForward ? 0 : 1;
    if (key === 'conversation') {
        content.extendedTextMessage = { text: content[key] };
        delete content.conversation;
        key = 'extendedTextMessage';
    }
    const key_ = content?.[key];
    if (score > 0) {
        key_.contextInfo = { forwardingScore: score, isForwarded: true };
    }
    else {
        key_.contextInfo = {};
    }
    return content;
};
export const hasNonNullishProperty = (message, key) => {
    return (typeof message === 'object' &&
        message !== null &&
        key in message &&
        message[key] !== null &&
        message[key] !== undefined);
};
function hasOptionalProperty(obj, key) {
    return typeof obj === 'object' && obj !== null && key in obj && obj[key] !== null;
}
export const generateWAMessageContent = async (message, options) => {
    var _a, _b;
    let m = {};
    if (message?.raw === true) {
        const { raw, ...rest } = message;
        return proto.Message.create(rest);
    }
    const protoKeys = ['orderMessage','invoiceMessage','paymentInviteMessage','sendPaymentMessage','requestPaymentMessage','declinePaymentRequestMessage','cancelPaymentRequestMessage','paymentDetailsMessage','splitPaymentMessage','splitPaymentUpdateMessage','paymentReminderMessage','upiQrImageMessage','callLogMesssage','scheduledCallCreationMessage','scheduledCallEditMessage','bcallMessage','botForwardedMessage','richResponseMessage','albumMessage','stickerPackMessage','stickerMessage','placeholderMessage','secretEncryptedMessage','statusNotificationMessage','messageHistoryBundle','messageHistoryNotice','newsletterAdminInviteMessage','newsletterFollowerInviteMessageV2'];
    const hit = protoKeys.find(k => hasNonNullishProperty(message, k));
    if (hit) return proto.Message.create({ [hit]: message[hit], ...(message.messageContextInfo ? { messageContextInfo: message.messageContextInfo } : {}) });
    const classicButtons = Array.isArray(message.buttons) && message.buttons.length ? message.buttons : null;
    const classicSections = Array.isArray(message.sections) && message.sections.length ? message.sections : null;
    const classicTemplate = Array.isArray(message.templateButtons) && message.templateButtons.length ? message.templateButtons : null;
    if (classicButtons || classicSections || classicTemplate) {
        const bodyText = message.text ?? message.body ?? message.caption ?? '';
        const footerText = message.footer ?? message.footerText;
        if (classicSections) {
            m.listMessage = {
                title: message.title ?? '',
                description: message.description ?? bodyText,
                buttonText: message.buttonText ?? 'Pilih',
                footerText,
                listType: proto.Message.ListMessage?.ListType?.SINGLE_SELECT ?? 2,
                sections: classicSections.map(section => ({
                    title: section.title ?? '',
                    rows: (section.rows || []).map(row => ({
                        header: row.header ?? '',
                        title: row.title ?? '',
                        description: row.description ?? '',
                        rowId: String(row.rowId ?? row.id ?? row.title ?? '')
                    }))
                })),
                ...(message.contextInfo ? { contextInfo: message.contextInfo } : {})
            };
        }
        else if (classicTemplate) {
            const hydratedButtons = classicTemplate.map((b, index) => {
                if (b.quickReplyButton || b.urlButton || b.callButton) return { index: b.index ?? index, ...b };
                if (b.type === 'url') return { index, urlButton: { displayText: b.text ?? b.displayText ?? '', url: b.url ?? '' } };
                if (b.type === 'call') return { index, callButton: { displayText: b.text ?? b.displayText ?? '', phoneNumber: b.phoneNumber ?? b.phone_number ?? '' } };
                return { index, quickReplyButton: { displayText: b.text ?? b.displayText ?? '', id: String(b.id ?? b.buttonId ?? index) } };
            });
            const template = {
                hydratedContentText: bodyText,
                hydratedFooterText: footerText,
                hydratedButtons,
                ...(message.title ? { hydratedTitleText: message.title } : {}),
                ...(message.templateId ? { templateId: message.templateId } : {})
            };
            m.templateMessage = { hydratedTemplate: template, hydratedFourRowTemplate: template, ...(message.templateId ? { templateId: message.templateId } : {}), ...(message.contextInfo ? { contextInfo: message.contextInfo } : {}) };
        }
        else {
            const buttons = classicButtons.map(b => ({
                buttonId: String(b.buttonId ?? b.id ?? b.text ?? ''),
                buttonText: { displayText: b.buttonText?.displayText ?? (typeof b.buttonText === 'string' ? b.buttonText : b.text ?? b.displayText ?? '') },
                type: b.type ?? proto.Message.ButtonsMessage?.Button?.Type?.RESPONSE ?? 1,
                ...(b.nativeFlowInfo ? { nativeFlowInfo: b.nativeFlowInfo } : {})
            }));
            m.buttonsMessage = {
                contentText: bodyText,
                footerText,
                buttons,
                headerType: message.location ? 6 : message.title ? (proto.Message.ButtonsMessage?.HeaderType?.TEXT ?? 1) : (proto.Message.ButtonsMessage?.HeaderType?.EMPTY ?? 1),
                ...(message.title && !message.location ? { text: message.title } : {}),
                ...(message.location ? { locationMessage: message.location } : {}),
                ...(message.contextInfo ? { contextInfo: message.contextInfo } : {})
            };
            const mediaKind = message.image ? 'image' : message.video ? 'video' : message.document ? 'document' : null;
            if (mediaKind) {
                const prepared = await prepareWAMessageMedia(mediaKind === 'document' ? { document: message.document, mimetype: message.mimetype, fileName: message.fileName } : { [mediaKind]: message[mediaKind] }, options);
                m.buttonsMessage[`${mediaKind}Message`] = prepared[`${mediaKind}Message`];
                m.buttonsMessage.headerType = proto.Message.ButtonsMessage?.HeaderType?.[mediaKind.toUpperCase()] ?? (mediaKind === 'image' ? 4 : mediaKind === 'video' ? 5 : 3);
                delete m.buttonsMessage.text;
            }
        }
    }
    else if (hasNonNullishProperty(message, 'richLink')) {
        const { text, url, title, description, image, large = true, previewType, thumbnailWidth, ...rest } = message.richLink;
        if (!url || typeof url !== 'string') throw new Boom('richLink needs a url', { statusCode: 400 });
        let body = text ?? url;
        if (!body.includes(url)) body = `${body}\n\n${url}`;
        const extContent = { ...rest, text: body, matchedText: url, title, description, previewType: previewType ?? 0 };
        if (image) {
            const thumbnails = await prepareLinkThumbnail(image, options, { thumbnailWidth, upload: large });
            extContent.jpegThumbnail = thumbnails.jpegThumbnail;
            const hq = thumbnails.highQualityThumbnail;
            if (hq) {
                extContent.thumbnailDirectPath = hq.directPath;
                extContent.mediaKey = hq.mediaKey;
                extContent.mediaKeyTimestamp = hq.mediaKeyTimestamp;
                extContent.thumbnailSha256 = hq.fileSha256;
                extContent.thumbnailEncSha256 = hq.fileEncSha256;
                extContent.thumbnailWidth = hq.width;
                extContent.thumbnailHeight = hq.height;
            }
        }
        m.extendedTextMessage = trimEmptyValues(extContent);
    }
    else if (hasNonNullishProperty(message, 'text')) {
        const extContent = { text: message.text };
        let urlInfo = message.linkPreview;
        if (typeof urlInfo === 'undefined') {
            urlInfo = await generateLinkPreviewIfRequired(message.text, options.getUrlInfo, options.logger);
        }
        if (urlInfo?.image && !urlInfo.highQualityThumbnail && typeof options.upload === 'function') {
            urlInfo = { ...urlInfo, ...(await prepareLinkThumbnail(urlInfo.image, options, { thumbnailWidth: urlInfo.thumbnailWidth, upload: urlInfo.large !== false })) };
        }
        if (urlInfo) {
            extContent.matchedText = urlInfo['matched-text'];
            extContent.jpegThumbnail = urlInfo.jpegThumbnail;
            extContent.description = urlInfo.description;
            extContent.title = urlInfo.title;
            extContent.previewType = urlInfo.previewType ?? 0;
            if (urlInfo.linkPreviewMetadata) extContent.linkPreviewMetadata = urlInfo.linkPreviewMetadata;
            const img = urlInfo.highQualityThumbnail;
            if (img) {
                extContent.thumbnailDirectPath = img.directPath;
                extContent.mediaKey = img.mediaKey;
                extContent.mediaKeyTimestamp = img.mediaKeyTimestamp;
                extContent.thumbnailWidth = img.width;
                extContent.thumbnailHeight = img.height;
                extContent.thumbnailSha256 = img.fileSha256;
                extContent.thumbnailEncSha256 = img.fileEncSha256;
            }
        }
        if (options.backgroundColor) {
            extContent.backgroundArgb = await assertColor(options.backgroundColor);
        }
        if (options.font) {
            extContent.font = options.font;
        }
        m.extendedTextMessage = extContent;
    }
    else if (hasNonNullishProperty(message, 'contacts')) {
        const contactLen = message.contacts.contacts.length;
        if (!contactLen) {
            throw new Boom('require atleast 1 contact', { statusCode: 400 });
        }
        if (contactLen === 1) {
            m.contactMessage = WAProto.Message.ContactMessage.create(message.contacts.contacts[0]);
        }
        else {
            m.contactsArrayMessage = WAProto.Message.ContactsArrayMessage.create(message.contacts);
        }
    }
    else if (hasNonNullishProperty(message, 'location')) {
        m.locationMessage = WAProto.Message.LocationMessage.create(message.location);
    }
    else if (hasNonNullishProperty(message, 'react')) {
        if (!message.react.senderTimestampMs) {
            message.react.senderTimestampMs = Date.now();
        }
        m.reactionMessage = WAProto.Message.ReactionMessage.create(message.react);
    }
    else if (hasNonNullishProperty(message, 'delete')) {
        m.protocolMessage = {
            key: message.delete,
            type: WAProto.Message.ProtocolMessage.Type.REVOKE
        };
    }
    else if (hasNonNullishProperty(message, 'forward')) {
        m = generateForwardMessageContent(message.forward, message.force);
    }
    else if (hasNonNullishProperty(message, 'disappearingMessagesInChat')) {
        const exp = typeof message.disappearingMessagesInChat === 'boolean'
            ? message.disappearingMessagesInChat
                ? WA_DEFAULT_EPHEMERAL
                : 0
            : message.disappearingMessagesInChat;
        m = prepareDisappearingMessageSettingContent(exp);
    }
    else if (hasNonNullishProperty(message, 'groupInvite')) {
        m.groupInviteMessage = {};
        m.groupInviteMessage.inviteCode = message.groupInvite.inviteCode;
        m.groupInviteMessage.inviteExpiration = message.groupInvite.inviteExpiration;
        m.groupInviteMessage.caption = message.groupInvite.text;
        m.groupInviteMessage.groupJid = message.groupInvite.jid;
        m.groupInviteMessage.groupName = message.groupInvite.subject;
        //TODO: use built-in interface and get disappearing mode info etc.
        //TODO: cache / use store!?
        if (options.getProfilePicUrl) {
            const pfpUrl = await options.getProfilePicUrl(message.groupInvite.jid, 'preview');
            if (pfpUrl) {
                const resp = await fetch(pfpUrl, { method: 'GET', dispatcher: options?.options?.dispatcher });
                if (resp.ok) {
                    const buf = Buffer.from(await resp.arrayBuffer());
                    m.groupInviteMessage.jpegThumbnail = buf;
                }
            }
        }
    }
    else if (hasNonNullishProperty(message, 'pin')) {
        m.pinInChatMessage = {};
        m.messageContextInfo = {};
        m.pinInChatMessage.key = message.pin;
        m.pinInChatMessage.type = message.type;
        m.pinInChatMessage.senderTimestampMs = Date.now();
        m.messageContextInfo.messageAddOnDurationInSecs = message.type === 1 ? message.time || 86400 : 0;
    }
    else if (hasNonNullishProperty(message, 'buttonReply')) {
        switch (message.type) {
            case 'template':
                m.templateButtonReplyMessage = {
                    selectedDisplayText: message.buttonReply.displayText,
                    selectedId: message.buttonReply.id,
                    selectedIndex: message.buttonReply.index
                };
                break;
            case 'plain':
                m.buttonsResponseMessage = {
                    selectedButtonId: message.buttonReply.id,
                    selectedDisplayText: message.buttonReply.displayText,
                    type: proto.Message.ButtonsResponseMessage.Type.DISPLAY_TEXT
                };
                break;
        }
    }
    else if (hasOptionalProperty(message, 'ptv') && message.ptv) {
        const { videoMessage } = await prepareWAMessageMedia({ video: message.video }, options);
        m.ptvMessage = videoMessage;
    }
    else if (hasNonNullishProperty(message, 'product')) {
        const { imageMessage } = await prepareWAMessageMedia({ image: message.product.productImage }, options);
        m.productMessage = WAProto.Message.ProductMessage.create({
            ...message,
            product: {
                ...message.product,
                productImage: imageMessage
            }
        });
    }
    else if (hasNonNullishProperty(message, 'listReply')) {
        m.listResponseMessage = { ...message.listReply };
    }
    else if (hasNonNullishProperty(message, 'event')) {
        m.eventMessage = {};
        const startTime = Math.floor(message.event.startDate.getTime() / 1000);
        if (message.event.call && options.getCallLink) {
            const token = await options.getCallLink(message.event.call, { startTime });
            m.eventMessage.joinLink = (message.event.call === 'audio' ? CALL_AUDIO_PREFIX : CALL_VIDEO_PREFIX) + token;
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.event.messageSecret || randomBytes(32)
        };
        m.eventMessage.name = message.event.name;
        m.eventMessage.description = message.event.description;
        m.eventMessage.startTime = startTime;
        m.eventMessage.endTime = message.event.endDate ? message.event.endDate.getTime() / 1000 : undefined;
        m.eventMessage.isCanceled = message.event.isCancelled ?? false;
        m.eventMessage.extraGuestsAllowed = message.event.extraGuestsAllowed;
        m.eventMessage.isScheduleCall = message.event.isScheduleCall ?? false;
        m.eventMessage.location = message.event.location;
    }
    else if (hasNonNullishProperty(message, 'poll')) {
        (_a = message.poll).selectableCount || (_a.selectableCount = 0);
        (_b = message.poll).toAnnouncementGroup || (_b.toAnnouncementGroup = false);
        if (!Array.isArray(message.poll.values)) {
            throw new Boom('Invalid poll values', { statusCode: 400 });
        }
        if (message.poll.selectableCount < 0 || message.poll.selectableCount > message.poll.values.length) {
            throw new Boom(`poll.selectableCount in poll should be >= 0 and <= ${message.poll.values.length}`, {
                statusCode: 400
            });
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.poll.messageSecret || randomBytes(32)
        };
        const allowAddOption = !!(message.poll.canAddOption ?? message.poll.allowAddOption);
        const hideParticipantName = !!(message.poll.hideVoter ?? message.poll.hideParticipantName);
        let hasPollOptionImage = false;
        const pollOptions = [];
        for (const value of message.poll.values) {
            if (typeof value === 'string') { pollOptions.push({ optionName: value }); continue; }
            const name = value?.name ?? value?.optionName;
            if (!name) throw new Boom('Each photo poll option needs a name', { statusCode: 400 });
            if (value.optionHash) { hasPollOptionImage = true; pollOptions.push({ optionName: name, optionHash: value.optionHash }); continue; }
            if (!value.image) { pollOptions.push({ optionName: name }); continue; }
            const prepared = await prepareWAMessageMedia({ image: value.image }, options);
            hasPollOptionImage = true;
            pollOptions.push({ optionName: name, optionHash: getPollOptionHash(name, prepared.imageMessage?.fileSha256) });
        }
        const pollCreationMessage = {
            name: message.poll.name,
            selectableOptionsCount: message.poll.selectableCount,
            options: pollOptions,
            ...(hasPollOptionImage ? { pollContentType: WAProto.Message.PollContentType.IMAGE } : {}),

            ...(message.poll.endDate ? { endTime: message.poll.endDate.getTime() } : {}),
            ...(hideParticipantName ? { hideParticipantName: true } : {}),
            ...(allowAddOption ? { allowAddOption: true } : {})
        };
        if ((message.poll.pollType === 1 || message.poll.correctAnswer) && !message.poll.toAnnouncementGroup) {
            // kuis: hanya satu jawaban benar
            if (!message.poll.correctAnswer) {
                throw new Boom('No "correctAnswer" provided for quiz', { statusCode: 400 });
            }
            if (!pollOptions.map(option => String(option.optionName)).includes(String(message.poll.correctAnswer))) {
                throw new Boom('quiz correctAnswer must be one of poll values', { statusCode: 400 });
            }
            if (allowAddOption) {
                throw new Boom('quiz cannot allow adding options', { statusCode: 400 });
            }
            m.pollCreationMessageV5 = {
                ...pollCreationMessage,
                correctAnswer: { optionName: message.poll.correctAnswer.toString() },
                pollType: 1,
                selectableOptionsCount: 1
            };
        }
        else if (message.poll.toAnnouncementGroup) {
            // poll v2 is for community announcement groups (single select and multiple)
            m.pollCreationMessageV2 = pollCreationMessage;
        }
        else if (allowAddOption || hideParticipantName) {
            m.pollCreationMessageV6 = pollCreationMessage;
        }
        else {
            if (message.poll.selectableCount === 1) {
                //poll v3 is for single select polls
                m.pollCreationMessageV3 = pollCreationMessage;
            }
            else {
                // poll for multiple choice polls
                m.pollCreationMessage = pollCreationMessage;
            }
        }
    }
    else if (hasNonNullishProperty(message, 'imagePoll')) {
        if (!Array.isArray(message.imagePoll.options) || !message.imagePoll.options.length) {
            throw new Boom('Invalid imagePoll options', { statusCode: 400 });
        }
        const selectableOptionsCount = message.imagePoll.selectableCount || 0;
        if (selectableOptionsCount < 0 || selectableOptionsCount > message.imagePoll.options.length) {
            throw new Boom(`imagePoll.selectableCount should be >= 0 and <= ${message.imagePoll.options.length}`, {
                statusCode: 400
            });
        }
        m.messageContextInfo = {
            messageSecret: message.imagePoll.messageSecret || randomBytes(32)
        };
        m.pollCreationMessageV3 = {
            name: message.imagePoll.name,
            selectableOptionsCount,
            options: message.imagePoll.options.map(opt => ({
                optionName: opt.optionName,
                optionHash: opt.optionHash
            })),
            pollContentType: WAProto.Message.PollContentType.IMAGE
        };
    }
    else if (hasNonNullishProperty(message, 'album')) {
        const album = Array.isArray(message.album) ? { items: message.album } : message.album;
        const items = Array.isArray(album.items) ? album.items : null;
        m.albumMessage = {
            caption: album.caption ?? message.caption,
            expectedImageCount: album.expectedImageCount ?? items?.filter(it => it?.image || typeof it === 'string').length,
            expectedVideoCount: album.expectedVideoCount ?? items?.filter(it => it?.video).length,
            ...(album.contextInfo ? { contextInfo: album.contextInfo } : {})
        };
    }
    else if (hasNonNullishProperty(message, 'sharePhoneNumber')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.SHARE_PHONE_NUMBER
        };
    }
    else if (hasNonNullishProperty(message, 'requestPhoneNumber')) {
        m.requestPhoneNumberMessage = {};
    }
    else if (hasNonNullishProperty(message, 'limitSharing')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.LIMIT_SHARING,
            limitSharing: {
                sharingLimited: message.limitSharing === true,
                trigger: 1,
                limitSharingSettingTimestamp: Date.now(),
                initiatedByMe: true
            }
        };
    }
    else if (['groupStatusMessage', 'groupStatusMessageV2', 'groupStatusMentionMessage', 'spoilerMessage', 'keepInChatMessage', 'pollAddOptionMessage', 'audioStickerMessage', 'audioStickerPackMessage', 'interactiveMessage', 'instantImageMessage', 'instantVideoMessage', 'newsletterScheduledMessage', 'newsletterAdminInviteMessage', 'newsletterFollowerInviteMessage', 'statusMentionMessage', 'questionMessage', 'statusQuestionAnswerMessage', 'statusAddYours', 'statusQuotedMessage', 'requestLocationMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'].some(k => hasNonNullishProperty(message, k))) {
        for (const k of ['groupStatusMessage', 'groupStatusMessageV2', 'groupStatusMentionMessage', 'spoilerMessage', 'keepInChatMessage', 'pollAddOptionMessage', 'audioStickerMessage', 'audioStickerPackMessage', 'interactiveMessage', 'instantImageMessage', 'instantVideoMessage', 'newsletterScheduledMessage', 'newsletterAdminInviteMessage', 'newsletterFollowerInviteMessage', 'statusMentionMessage', 'questionMessage', 'statusQuestionAnswerMessage', 'statusAddYours', 'statusQuotedMessage', 'requestLocationMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
            if (hasNonNullishProperty(message, k)) m[k] = message[k];
        }
        for (const k of ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
            const inner = m[k]?.message;
            if (inner?.extendedTextMessage && inner.extendedTextMessage.viewOnce === undefined) {
                m[k] = { ...m[k], message: { ...inner, extendedTextMessage: { ...inner.extendedTextMessage, viewOnce: true } } };
            }
        }
    }
    else if (hasNonNullishProperty(message, 'pollAddOption')) {
        m.pollAddOptionMessage = makePollAddOptionMessage(message.pollAddOption).pollAddOptionMessage;
    }
    else if (hasNonNullishProperty(message, 'pollVote')) {
        m = makePollVoteContent(message.pollVote, { remoteJid: options?.jid, voterJid: options?.userJid });
    }
    else if (hasNonNullishProperty(message, 'eventResponse')) {
        m = makeEventResponseContent(message.eventResponse, { remoteJid: options?.jid, responderJid: options?.userJid });
    }
    else if (hasNonNullishProperty(message, 'catalog')) {
        m = makeCatalogMessageContent(message.catalog);
    }
    else if (hasNonNullishProperty(message, 'botForwardedMessage')) {
        m.botForwardedMessage = message.botForwardedMessage;
    }
    else if (hasNonNullishProperty(message, 'richResponseMessage')) {
        m.botForwardedMessage = { message: { richResponseMessage: message.richResponseMessage } };
    }
    else if (hasNonNullishProperty(message, 'aiRich') || hasNonNullishProperty(message, 'genAI')) {
        const rich = message.aiRich ?? message.genAI;
        m.botForwardedMessage = rich?.botForwardedMessage ?? { message: { richResponseMessage: rich?.richResponseMessage ?? rich } };
    }
    else if (hasNonNullishProperty(message, 'interactive')) {
        const it = message.interactive || {};
        if (it.aiFlow) {
            if (options?.scheduledTimestamp !== undefined || options?.scheduledTimestampMs !== undefined) {
                throw new Boom('interactive.aiFlow does not support scheduledTimestamp yet', { statusCode: 400 });
            }
            if (String(options?.jid || '').endsWith('@newsletter') || options?.jid === 'status@broadcast') {
                throw new Boom('interactive.aiFlow is not supported for newsletter or status', { statusCode: 400, data: { jid: options.jid } });
            }
            const { extractCtaCopyAiFlow } = await import('../Features/interactive.js');
            const aiFlowCopy = extractCtaCopyAiFlow(message);
            const { AIRich } = await import('../MessageBuilder/index.js');
            const rich = new AIRich({}, { unsupportedTypeAlert: false });
            const contextInfo = { ...(it.contextInfo || {}), ...(message.contextInfo || {}) };
            if (message.mentions?.length) contextInfo.mentionedJid = message.mentions;
            if (Object.keys(contextInfo).length) rich.setContextInfo(contextInfo);
            rich.addText(aiFlowCopy.body);
            if (aiFlowCopy.footer) {
                rich.addMetadata(aiFlowCopy.footer);
            }
            rich.addFooterAction({ type: 'COPY_LINK', text: aiFlowCopy.displayText, url: aiFlowCopy.copyCode });
            const built = await rich.build(options?.jid || '0@s.whatsapp.net', {
                forwarded: true,
                bypassDownload: false,
                quoted: options?.quoted,
                messageId: options?.messageId
            });
            return built.message;
        }
        const asText = v => v === undefined || v === null ? undefined : typeof v === 'string' ? { text: v } : v;
        const headerIn = it.header || {};
        const header = { ...headerIn };
        delete header.media;
        const media = headerIn.media || it.media;
        if (media) {
            if (media.locationMessage || media.location) header.locationMessage = media.locationMessage || media.location;
            else if (media.imageMessage) header.imageMessage = media.imageMessage;
            else if (media.videoMessage) header.videoMessage = media.videoMessage;
            else if (media.documentMessage) header.documentMessage = media.documentMessage;
            else if (media.image || media.video || media.document) {
                const kind = media.image ? 'image' : media.video ? 'video' : 'document';
                const prepared = await prepareWAMessageMedia(kind === 'document' ? { document: media.document, mimetype: media.mimetype, fileName: media.fileName } : { [kind]: media[kind] }, options);
                header[`${kind}Message`] = prepared[`${kind}Message`];
            }
        }
        if (header.image || header.video || header.document) {
            const kind = header.image ? 'image' : header.video ? 'video' : 'document';
            const prepared = await prepareWAMessageMedia(kind === 'document' ? { document: header.document, mimetype: header.mimetype, fileName: header.fileName } : { [kind]: header[kind] }, options);
            header[`${kind}Message`] = prepared[`${kind}Message`];
            delete header.image; delete header.video; delete header.document; delete header.mimetype; delete header.fileName;
        }
        header.hasMediaAttachment = !!(header.locationMessage || header.imageMessage || header.videoMessage || header.documentMessage);
        if (it.form && (it.nativeFlow || it.nativeFlowMessage || it.buttons || it.carousel)) {
            throw new Boom('Set exactly one of interactive.nativeFlow, interactive.form or interactive.carousel', { statusCode: 400 });
        }
        const flow = it.nativeFlow || it.nativeFlowMessage || {};
        const mapButton = b => {
            if (b.name && b.buttonParamsJson !== undefined) return { name: String(b.name), buttonParamsJson: typeof b.buttonParamsJson === 'string' ? b.buttonParamsJson : JSON.stringify(b.buttonParamsJson) };
            if (b.type === 'galaxy_message' || b.name === 'galaxy_message') return buildGalaxyFlowButton(b);
            if (['quick_reply', 'cta_url', 'cta_call', 'cta_copy', 'cta_catalog', 'catalog_message', 'single_select', 'send_location'].includes(b.type)) {
                return buildNativeFlowButton(b);
            }
            const { type, name, text, code, id, url, merchantUrl, phoneNumber, businessPhoneNumber, catalogProductId, thumbnailProductRetailerId, webviewInteraction, webviewPresentation, params, ...rest } = b;
            const p = { ...(params || {}), ...rest };
            if (text !== undefined && p.display_text === undefined) p.display_text = text;
            if (code !== undefined && p.copy_code === undefined) p.copy_code = code;
            if (id !== undefined && p.id === undefined) p.id = id;
            if (url !== undefined && p.url === undefined) p.url = url;
            if (merchantUrl !== undefined && p.merchant_url === undefined) p.merchant_url = merchantUrl;
            if (phoneNumber !== undefined && p.phone_number === undefined) p.phone_number = phoneNumber;
            if (businessPhoneNumber !== undefined && p.business_phone_number === undefined) p.business_phone_number = String(businessPhoneNumber).replace(/\D/g, '');
            if (catalogProductId !== undefined && p.catalog_product_id === undefined) p.catalog_product_id = String(catalogProductId);
            if (thumbnailProductRetailerId !== undefined && p.thumbnail_product_retailer_id === undefined) p.thumbnail_product_retailer_id = String(thumbnailProductRetailerId);
            if (webviewInteraction && p.webview_interaction === undefined) {
                p.webview_interaction = true;
                p.webview_presentation = webviewPresentation || p.webview_presentation || 'full';
                if (p.merchant_url === undefined && p.url) p.merchant_url = p.url;
            }
            return { name: String(name || type), buttonParamsJson: JSON.stringify(p) };
        };
        if (it.carousel) {
            const cards = (it.carousel.cards || []).map(card => ({
                header: card.header || {},
                body: typeof card.body === 'string' ? card.body : card.body?.text,
                footer: typeof card.footer === 'string' ? card.footer : card.footer?.text,
                buttons: (card.buttons || card.nativeFlowMessage?.buttons || []).map(mapButton)
            }));
            m.interactiveMessage = await buildInteractiveMessage({
                header: Object.keys(header).length > 1 || header.title || header.subtitle ? header : undefined,
                body: typeof it.body === 'string' ? it.body : it.body?.text,
                footer: typeof it.footer === 'string' ? it.footer : it.footer?.text,
                carousel: { cards, cardType: it.carousel.cardType ?? it.carousel.carouselCardType, messageVersion: it.carousel.messageVersion }
            }, media => prepareWAMessageMedia(media, options), options.logger);
            if (it.contextInfo) m.interactiveMessage.contextInfo = it.contextInfo;
        }
        else {
            const buttons = (flow.buttons || it.buttons || []).map(mapButton);
            m.interactiveMessage = {
                ...(Object.keys(header).length > 1 || header.title || header.subtitle ? { header } : {}),
                ...(asText(it.body) ? { body: asText(it.body) } : {}),
                ...(asText(it.footer) ? { footer: asText(it.footer) } : {}),
                nativeFlowMessage: it.form ? buildFormNativeFlow(it.form) : {
                    buttons,
                    messageParamsJson: flow.messageParamsJson ?? '',
                    messageVersion: flow.messageVersion ?? 1
                },
                ...(it.contextInfo ? { contextInfo: it.contextInfo } : {})
            };
        }
    }
    else if (hasNonNullishProperty(message, 'song')) {
        const { audio, artwork, title, author, url, largeThumbnail = true, thumbnailWidth = 640, mediaType = 1, ...rest } = message.song;
        if (!audio) {
            throw new Boom('song needs audio', { statusCode: 400 });
        }
        const mimetype = rest.mimetype ?? 'audio/mpeg';
        if (rest.ptt === true && !/opus/i.test(mimetype)) {
            options.logger?.warn?.({ mimetype }, 'ptt asks for a voice note but this is not opus, and nothing here transcodes it');
        }
        m = await prepareWAMessageMedia({ audio, ...rest, mimetype }, options);
        const thumbnail = artwork ? await songThumbnail(artwork, thumbnailWidth, options.logger) : undefined;
        m.audioMessage.contextInfo = {
            ...m.audioMessage.contextInfo,
            externalAdReply: trimEmptyValues({
                title: title || 'RennZSync',
                body: author,
                thumbnail,
                mediaType,
                renderLargerThumbnail: !!largeThumbnail,
                showAdAttribution: false,
                sourceUrl: url,
                mediaUrl: url
            })
        };
    }
    else {
        m = await prepareWAMessageMedia(message, options);
    }
    const interactiveAnnotations = message.interactiveAnnotations ?? message.annotations;
    if (interactiveAnnotations?.length && (m.imageMessage || m.videoMessage)) {
        (m.imageMessage || m.videoMessage).interactiveAnnotations = interactiveAnnotations;
    }
    if (hasOptionalProperty(message, 'viewOnce') && !!message.viewOnce) {
        m = { viewOnceMessage: { message: m } };
    }
    if ((hasOptionalProperty(message, 'mentions') && message.mentions?.length) ||
        (hasOptionalProperty(message, 'mentionAll') && message.mentionAll)) {
        const messageType = Object.keys(m)[0];
        const key = m[messageType];
        if (key && 'contextInfo' in key) {
            key.contextInfo = key.contextInfo || {};
            if (message.mentions?.length) {
                key.contextInfo.mentionedJid = message.mentions;
            }
            if (message.mentionAll) {
                key.contextInfo.nonJidMentions = 1;
            }
        }
        else if (key) {
            key.contextInfo = {
                mentionedJid: message.mentions,
                nonJidMentions: message.mentionAll ? 1 : 0
            };
        }
    }
    if (hasOptionalProperty(message, 'edit')) {
        m = {
            protocolMessage: {
                key: message.edit,
                editedMessage: m,
                timestampMs: Date.now(),
                type: WAProto.Message.ProtocolMessage.Type.MESSAGE_EDIT
            }
        };
    }
    if (hasOptionalProperty(message, 'contextInfo') && !!message.contextInfo) {
        const messageType = Object.keys(m)[0];
        const key = m[messageType];
        if ('contextInfo' in key && !!key.contextInfo) {
            key.contextInfo = { ...key.contextInfo, ...message.contextInfo };
        }
        else if (key) {
            key.contextInfo = message.contextInfo;
        }
    }
    if (hasOptionalProperty(message, 'albumParentKey') && !!message.albumParentKey) {
        m.messageContextInfo = {
            ...m.messageContextInfo,
            messageAssociation: {
                associationType: WAProto.MessageAssociation.AssociationType.MEDIA_ALBUM,
                parentMessageKey: message.albumParentKey
            }
        };
    }
    // viewOnceV2 / viewOnceV2Extension: bungkus pesan (termasuk teks) ke
    // viewOnceMessageV2 / viewOnceMessageV2Extension. Untuk teks, flag viewOnce
    // di dalam extendedTextMessage ikut di-set (sama seperti plugin `vo`).
    const wantV2Ext = hasOptionalProperty(message, 'viewOnceV2Extension') && !!message.viewOnceV2Extension;
    const wantV2 = hasOptionalProperty(message, 'viewOnceV2') && !!message.viewOnceV2;
    if (wantV2Ext || wantV2) {
        const innerType = Object.keys(m)[0];
        const inner = m[innerType];
        if (inner && typeof inner === 'object') {
            if (innerType === 'extendedTextMessage') {
                inner.viewOnce = true;
            }
            if (innerType === 'extendedTextMessage' || 'contextInfo' in inner) {
                inner.contextInfo = inner.contextInfo || {};
                if (inner.contextInfo.forwardingScore === undefined) {
                    inner.contextInfo.forwardingScore = 1;
                }
                if (inner.contextInfo.isForwarded === undefined) {
                    inner.contextInfo.isForwarded = true;
                }
            }
        }
        const messageContextInfo = m.messageContextInfo;
        if (messageContextInfo) {
            delete m.messageContextInfo;
        }
        m = wantV2Ext
            ? { viewOnceMessageV2Extension: { message: m } }
            : { viewOnceMessageV2: { message: m } };
        if (messageContextInfo) {
            m.messageContextInfo = messageContextInfo;
        }
    }
    if (shouldIncludeReportingToken(m)) {
        m.messageContextInfo = m.messageContextInfo || {};
        if (!m.messageContextInfo.messageSecret) {
            m.messageContextInfo.messageSecret = randomBytes(32);
        }
    }
    return WAProto.Message.create(m);
};
export const generateWAMessageFromContent = (jid, message, options) => {
    // set timestamp to now
    // if not specified
    if (!options.timestamp) {
        options.timestamp = new Date();
    }
    const innerMessage = normalizeMessageContent(message);
    const key = getContentType(innerMessage);
    const timestamp = unixTimestampSeconds(options.timestamp);
    const { quoted, userJid } = options;
    if (quoted && !isJidNewsletter(jid)) {
        const participant = quoted.key.fromMe
            ? userJid // TODO: Add support for LIDs
            : quoted.participant || quoted.key.participant || quoted.key.remoteJid;
        let quotedMsg = normalizeMessageContent(quoted.message);
        const msgType = getContentType(quotedMsg);
        // strip any redundant properties
        quotedMsg = proto.Message.create({ [msgType]: quotedMsg[msgType] });
        const quotedContent = quotedMsg[msgType];
        if (typeof quotedContent === 'object' && quotedContent && 'contextInfo' in quotedContent) {
            delete quotedContent.contextInfo;
        }
        const contextInfo = ('contextInfo' in innerMessage[key] && innerMessage[key]?.contextInfo) || {};
        contextInfo.participant = jidNormalizedUser(participant);
        contextInfo.stanzaId = quoted.key.id;
        contextInfo.quotedMessage = quotedMsg;
        // if a participant is quoted, then it must be a group
        // hence, remoteJid of group must also be entered
        const isSameChat = [quoted.key.remoteJid, quoted.key.remoteJidAlt].some(chat => !!chat && jidNormalizedUser(chat) === jidNormalizedUser(jid));
        if (quoted.key.remoteJid && !isSameChat) {
            contextInfo.remoteJid = quoted.key.remoteJid;
        }
        if (contextInfo && innerMessage[key]) {
            /* @ts-ignore */
            innerMessage[key].contextInfo = contextInfo;
        }
    }
    if (
    // if we want to send a disappearing message
    !!options?.ephemeralExpiration &&
        // and it's not a protocol message -- delete, toggle disappear message
        key !== 'protocolMessage' &&
        // already not converted to disappearing message
        key !== 'ephemeralMessage' &&
        // newsletters don't support ephemeral messages
        !isJidNewsletter(jid)) {
        /* @ts-ignore */
        innerMessage[key].contextInfo = {
            ...(innerMessage[key].contextInfo || {}),
            expiration: options.ephemeralExpiration || WA_DEFAULT_EPHEMERAL
            //ephemeralSettingTimestamp: options.ephemeralOptions.eph_setting_ts?.toString()
        };
    }
    message = WAProto.Message.create(message);
    const messageJSON = {
        key: {
            remoteJid: jid,
            fromMe: true,
            id: options?.messageId || generateMessageIDV2()
        },
        message: message,
        messageTimestamp: timestamp,
        messageStubParameters: [],
        participant: isJidGroup(jid) || isJidStatusBroadcast(jid) ? userJid : undefined, // TODO: Add support for LIDs
        status: WAMessageStatus.PENDING
    };
    return WAProto.WebMessageInfo.fromObject(messageJSON);
};
export const generateWAMessage = async (jid, content, options) => {
    // ensure msg ID is with every log
    options.logger = options?.logger?.child({ msgId: options.messageId });
    // Pass jid in the options to generateWAMessageContent
    return generateWAMessageFromContent(jid, await generateWAMessageContent(content, { ...options, jid }), options);
};
/**
 * Hash used for image poll option identification, matching WhatsApp's
 * sha256(sha256(optionName) + base64(fileSha256)) scheme.
 */
export const hashImagePollOption = (optionName, fileSha256) => {
    const nameHash = sha256(Buffer.from(String(optionName), 'utf-8')).toString('hex');
    const mediaHashB64 = fileSha256 ? Buffer.from(fileSha256).toString('base64') : '';
    return sha256(Buffer.from(nameHash + mediaHashB64, 'utf-8')).toString('hex');
};
/**
 * Builds and relays an image poll (pollCreationMessageV3 with pollContentType IMAGE,
 * plus one pollCreationOptionImageMessage per option, associated via MEDIA_POLL).
 *
 * @param jid chat to send to
 * @param content.name poll question/title
 * @param content.options array of { name, image } — image is anything prepareWAMessageMedia accepts
 * @param content.selectableCount defaults to 1
 * @param relay a function like sock.relayMessage(jid, message, opts) used to actually send each message
 * @param options passed through to prepareWAMessageMedia / generateWAMessageFromContent (needs at least `upload`)
 */
export const generateWAMessageFromImagePoll = async (jid, content, relay, options) => {
    const selectableCount = content.selectableCount ?? 1;
    const prepared = [];
    const pollOptions = [];
    for (const opt of content.options) {
        const media = await prepareWAMessageMedia({ image: opt.image }, options);
        prepared.push(media);
        pollOptions.push({
            optionName: opt.name,
            optionHash: hashImagePollOption(opt.name, media.imageMessage?.fileSha256)
        });
    }
    const pollProtoContent = await generateWAMessageContent({
        imagePoll: {
            name: content.name,
            selectableCount,
            options: pollOptions,
            messageSecret: content.messageSecret
        }
    }, options);
    const poll = generateWAMessageFromContent(jid, pollProtoContent, options);
    // same <meta polltype="creation"/> node sendMessage adds for normal polls; without it the poll message itself is not rendered
    await relay(poll.message, {
        messageId: poll.key.id,
        additionalNodes: [{ tag: 'meta', attrs: { polltype: 'creation' } }]
    });
    for (const media of prepared) {
        const optionProtoContent = WAProto.Message.create({
            pollCreationOptionImageMessage: { message: media },
            messageContextInfo: {
                messageAssociation: {
                    associationType: WAProto.MessageAssociation.AssociationType.MEDIA_POLL,
                    parentMessageKey: poll.key
                }
            }
        });
        const optionMsg = generateWAMessageFromContent(jid, optionProtoContent, options);
        await relay(optionMsg.message, { messageId: optionMsg.key.id });
    }
    return poll;
};
/** Get the key to access the true type of content */
export const getContentType = (content) => {
    if (content) {
        const keys = Object.keys(content);
        const key = keys.find(k => content[k] != null && (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage' && k !== 'fastRatchetKeySenderKeyDistributionMessage');
        return key;
    }
};
/**
 * Normalizes ephemeral, view once messages to regular message content
 * Eg. image messages in ephemeral messages, in view once messages etc.
 * @param content
 * @returns
 */
export const FUTURE_PROOF_MESSAGE_KEYS = Object.freeze([
    'ephemeralMessage', 'viewOnceMessage', 'documentWithCaptionMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'editedMessage', 'associatedChildMessage', 'groupStatusMessage', 'groupStatusMessageV2', 'audioStickerMessage', 'spoilerMessage', 'groupStatusMentionMessage', 'lottieStickerMessage', 'limitSharingMessage', 'groupMentionedMessage', 'pollCreationOptionImageMessage', 'newsletterScheduledMessage', 'acp2SettingMessage', 'audioStickerPackMessage', 'forwardedInteractiveA2UiMessage', 'botForwardedMessage', 'botGroupParticipantMessage', 'botInvokeMessage', 'botPlatformRegistrationSuccessMessage', 'botTaskMessage', 'eventCoverImage', 'newsletterAdminProfileMessage', 'newsletterAdminProfileMessageV2', 'newsletterAdminProfileStatusMessage', 'pollCreationMessageV4', 'questionMessage', 'questionReplyMessage', 'statusAddYours', 'statusMentionMessage', 'statusQuestionAnswerMessage'
]);
export const normalizeMessageContent = (content) => {
    if (!content) return undefined;
    for (let i = 0; i < 5; i++) {
        const key = FUTURE_PROOF_MESSAGE_KEYS.find(k => content?.[k]?.message && typeof content[k].message === 'object');
        if (!key) break;
        content = content[key].message;
    }
    return content;
};
/**
 * Extract the true message content from a message
 * Eg. extracts the inner message from a disappearing message/view once message
 */
export const extractMessageContent = (content) => {
    const extractFromTemplateMessage = (msg) => {
        if (msg.imageMessage) {
            return { imageMessage: msg.imageMessage };
        }
        else if (msg.documentMessage) {
            return { documentMessage: msg.documentMessage };
        }
        else if (msg.videoMessage) {
            return { videoMessage: msg.videoMessage };
        }
        else if (msg.locationMessage) {
            return { locationMessage: msg.locationMessage };
        }
        else {
            return {
                conversation: 'contentText' in msg ? msg.contentText : 'hydratedContentText' in msg ? msg.hydratedContentText : ''
            };
        }
    };
    content = normalizeMessageContent(content);
    if (content?.buttonsMessage) {
        return extractFromTemplateMessage(content.buttonsMessage);
    }
    if (content?.templateMessage?.hydratedFourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedFourRowTemplate);
    }
    if (content?.templateMessage?.hydratedTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedTemplate);
    }
    if (content?.templateMessage?.fourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.fourRowTemplate);
    }
    return content;
};
/**
 * Returns the device predicted by message ID
 */
export const getDevice = (id) => /^3A.{18}$/.test(id)
    ? 'ios'
    : /^3E.{20}$/.test(id)
        ? 'web'
        : /^(.{21}|.{32})$/.test(id)
            ? 'android'
            : /^(3F|.{18}$)/.test(id)
                ? 'desktop'
                : 'unknown';
/** Upserts a receipt in the message */
export const updateMessageWithReceipt = (msg, receipt) => {
    msg.userReceipt = msg.userReceipt || [];
    const recp = msg.userReceipt.find(m => m.userJid === receipt.userJid);
    if (recp) {
        Object.assign(recp, receipt);
    }
    else {
        msg.userReceipt.push(receipt);
    }
};
/** Update the message with a new reaction */
export const updateMessageWithReaction = (msg, reaction) => {
    const authorID = getKeyAuthor(reaction.key);
    const reactions = (msg.reactions || []).filter(r => getKeyAuthor(r.key) !== authorID);
    reaction.text = reaction.text || '';
    reactions.push(reaction);
    msg.reactions = reactions;
};
/** Update the message with a new poll update */
export const updateMessageWithPollUpdate = (msg, update) => {
    const authorID = getKeyAuthor(update.pollUpdateMessageKey);
    const reactions = (msg.pollUpdates || []).filter(r => getKeyAuthor(r.pollUpdateMessageKey) !== authorID);
    if (update.vote?.selectedOptions?.length) {
        reactions.push(update);
    }
    msg.pollUpdates = reactions;
};
/** Update the message with a new event response */
export const updateMessageWithEventResponse = (msg, update) => {
    const authorID = getKeyAuthor(update.eventResponseMessageKey);
    const responses = (msg.eventResponses || []).filter(r => getKeyAuthor(r.eventResponseMessageKey) !== authorID);
    responses.push(update);
    msg.eventResponses = responses;
};
/**
 * Aggregates all poll updates in a poll.
 * @param msg the poll creation message
 * @param meId your jid
 * @returns A list of options & their voters
 */
export function getAggregateVotesInPollMessage({ message, pollUpdates }, meId) {
    const poll = message?.pollCreationMessage ||
        message?.pollCreationMessageV2 ||
        message?.pollCreationMessageV3 ||
        message?.pollCreationMessageV5 ||
        message?.pollCreationMessageV6;
    const opts = poll?.options || [];
    const hasImages = poll?.pollContentType === WAProto.Message.PollContentType.IMAGE || poll?.pollContentType === 'IMAGE';
    const voteHashMap = opts.reduce((acc, opt) => {
        const hash = hasImages && opt.optionHash
            ? (typeof opt.optionHash === 'string' ? Buffer.from(opt.optionHash, 'hex') : Buffer.from(opt.optionHash)).toString()
            : sha256(Buffer.from(opt.optionName || '')).toString();
        acc[hash] = {
            name: opt.optionName || '',
            voters: []
        };
        return acc;
    }, {});
    for (const update of pollUpdates || []) {
        const { vote } = update;
        if (!vote) {
            continue;
        }
        for (const option of vote.selectedOptions || []) {
            const hash = option.toString();
            let data = voteHashMap[hash];
            if (!data) {
                voteHashMap[hash] = {
                    name: 'Unknown',
                    voters: []
                };
                data = voteHashMap[hash];
            }
            voteHashMap[hash].voters.push(getKeyAuthor(update.pollUpdateMessageKey, meId));
        }
    }
    return Object.values(voteHashMap);
}
/**
 * Aggregates all event responses in an event message.
 * @param msg the event creation message
 * @param meId your jid
 * @returns A list of response types & their responders
 */
export function getAggregateResponsesInEventMessage({ eventResponses }, meId) {
    const responseTypes = ['GOING', 'NOT_GOING', 'MAYBE'];
    const responseMap = {};
    for (const type of responseTypes) {
        responseMap[type] = {
            response: type,
            responders: []
        };
    }
    for (const update of eventResponses || []) {
        const responseType = update.eventResponse || 'UNKNOWN';
        if (responseType !== 'UNKNOWN' && responseMap[responseType]) {
            responseMap[responseType].responders.push(getKeyAuthor(update.eventResponseMessageKey, meId));
        }
    }
    return Object.values(responseMap);
}
/** Given a list of message keys, aggregates them by chat & sender. Useful for sending read receipts in bulk */
export const aggregateMessageKeysNotFromMe = (keys) => {
    const keyMap = {};
    for (const { remoteJid, id, participant, fromMe } of keys) {
        if (!fromMe) {
            const uqKey = `${remoteJid}:${participant || ''}`;
            if (!keyMap[uqKey]) {
                keyMap[uqKey] = {
                    jid: remoteJid,
                    participant: participant,
                    messageIds: []
                };
            }
            keyMap[uqKey].messageIds.push(id);
        }
    }
    return Object.values(keyMap);
};
const REUPLOAD_REQUIRED_STATUS = [410, 404];
/**
 * Downloads the given message. Throws an error if it's not a media message
 */
export const downloadMediaMessage = async (message, type, options, ctx) => {
    const result = await downloadMsg().catch(async (error) => {
        if (ctx &&
            typeof error?.status === 'number' && // treat errors with status as HTTP failures requiring reupload
            REUPLOAD_REQUIRED_STATUS.includes(error.status)) {
            ctx.logger.info({ key: message.key }, 'sending reupload media request...');
            // request reupload
            message = await ctx.reuploadRequest(message);
            const result = await downloadMsg();
            return result;
        }
        throw error;
    });
    return result;
    async function downloadMsg() {
        const mContent = extractMessageContent(message.message);
        if (!mContent) {
            throw new Boom('No message present', { statusCode: 400, data: message });
        }
        const contentType = getContentType(mContent);
        let mediaType = contentType?.replace('Message', '');
        const media = mContent[contentType];
        if (!media || typeof media !== 'object' || (!('url' in media) && !('thumbnailDirectPath' in media))) {
            throw new Boom(`"${contentType}" message is not a media message`);
        }
        let download;
        if ('thumbnailDirectPath' in media && !('url' in media)) {
            download = {
                directPath: media.thumbnailDirectPath,
                mediaKey: media.mediaKey
            };
            mediaType = 'thumbnail-link';
        }
        else {
            download = media;
        }
        const stream = await downloadContentFromMessage(download, mediaType, options);
        if (type === 'buffer') {
            const bufferArray = [];
            for await (const chunk of stream) {
                bufferArray.push(chunk);
            }
            return Buffer.concat(bufferArray);
        }
        return stream;
    }
};
/** Checks whether the given message is a media message; if it is returns the inner content */
export const assertMediaContent = (content) => {
    content = extractMessageContent(content);
    const mediaContent = content?.documentMessage ||
        content?.imageMessage ||
        content?.videoMessage ||
        content?.audioMessage ||
        content?.stickerMessage ||
        content?.ptvMessage ||
        content?.instantImageMessage ||
        content?.instantVideoMessage;
    if (!mediaContent) {
        throw new Boom('given message is not a media message', { statusCode: 400, data: content });
    }
    return mediaContent;
};
//# sourceMappingURL=messages.js.map