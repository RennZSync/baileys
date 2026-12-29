/* Audio sticker adapted from elaina-baileys by RexxHayanasi (MIT), https://github.com/rexxzyid/elaina-baileys, @rexxhayanasidev/elaina-baileys. */
import { randomBytes } from 'crypto';
import { Boom } from '@hapi/boom';
import { normalizeMessageContent, prepareWAMessageMedia } from '../Utils/messages.js';
import { downloadContentFromMessage, getStream, toBuffer } from '../Utils/messages-media.js';
import { isWebp, mediaToWebpSticker, parseWebpInfo } from '../Utils/wa-sticker.js';
import { convertToOpusAudio } from '../Utils/media-processor.js';

export const AUDIO_STICKER_MAX_INPUT_BYTES = 32 * 1024 * 1024;
export const AUDIO_STICKER_MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const STICKER_MIMETYPES = new Set(['image/webp', 'application/was']);
const withMediaDomainInfo = message => {
    if (!message?.mediaKey) return message;
    message.contextInfo = {
        ...(message.contextInfo || {}),
        mediaDomainInfo: { mediaKeyDomain: 1, e2EeMediaKey: message.mediaKey }
    };
    return message;
};
const isBinary = value => Buffer.isBuffer(value) || value instanceof Uint8Array;
const isStream = value => !!value && typeof value === 'object' && typeof value.pipe === 'function';
const isMessageLike = value => !!value && typeof value === 'object' && !isBinary(value) && !isStream(value) && !(value instanceof URL);
const messageContent = value => {
    if (!isMessageLike(value)) return undefined;
    const message = value.message ?? value;
    if (!message || typeof message !== 'object' || isBinary(message) || isStream(message)) return undefined;
    return normalizeMessageContent(message);
};
const mediaField = (value, field) => {
    const content = messageContent(value);
    return content && typeof content === 'object' ? content[field] : undefined;
};
const inputBuffer = async (value, options, maxBytes) => {
    if (Buffer.isBuffer(value)) {
        if (value.length > maxBytes) throw new Boom(`audio sticker input exceeds the ${maxBytes} byte limit`, { statusCode: 413 });
        return value;
    }
    const item = value instanceof Uint8Array ? Buffer.from(value)
        : value instanceof URL ? { url: value.toString() }
        : typeof value === 'string' ? { url: value }
        : isStream(value) ? { stream: value }
        : value;
    const { stream } = await getStream(item, options.options);
    return toBuffer(stream, { maxBytes });
};
const downloadMessageMedia = async (message, type, options) => {
    if (!message?.mediaKey || !(message.directPath || message.url)) throw new Boom(`quoted ${type} has no mediaKey/url; pass the media itself instead`, { statusCode: 400 });
    const stream = await downloadContentFromMessage(message, type, { options: options.options ?? {} });
    return toBuffer(stream, { maxBytes: type === 'audio' ? AUDIO_STICKER_MAX_AUDIO_BYTES : AUDIO_STICKER_MAX_INPUT_BYTES });
};
const reuseSticker = stickerMessage => {
    if (!stickerMessage?.mediaKey || !(stickerMessage.directPath || stickerMessage.url)) throw new Boom('quoted sticker has no mediaKey/url; pass the sticker media itself instead', { statusCode: 400 });
    return { ...stickerMessage, stickerSentTs: stickerMessage.stickerSentTs ?? Date.now() };
};
const reusableAudio = audioMessage => audioMessage?.mediaKey && (audioMessage.directPath || audioMessage.url)
    ? { ...audioMessage, ptt: false, viewOnce: false }
    : undefined;
const directMedia = (value, mimetype) => isMessageLike(value) && value.mediaKey && (value.url || value.directPath)
    && (!mimetype || String(value.mimetype ?? '').toLowerCase().startsWith(mimetype)) ? value : undefined;
const directSticker = value => isMessageLike(value) && value.mediaKey && (value.url || value.directPath)
    && STICKER_MIMETYPES.has(String(value.mimetype ?? 'image/webp').toLowerCase()) ? value : undefined;
const quotedAudioOf = value => directMedia(value, 'audio/') ?? mediaField(value, 'audioMessage') ?? mediaField(value, 'stickerMessage')?.audioMessage;
const isOggOpus = buffer => buffer.length > 4 && buffer.toString('ascii', 0, 4) === 'OggS';

export const buildAudioStickerMessage = (stickerMessage, audioMessage, options = {}) => {
    if (!stickerMessage || !audioMessage) throw new Boom('buildAudioStickerMessage needs stickerMessage and audioMessage', { statusCode: 400 });
    const sticker = { ...stickerMessage, emojis: stickerMessage.emojis ?? '🔊', audioMessage: withMediaDomainInfo({ ...audioMessage }) };
    withMediaDomainInfo(sticker);
    return {
        messageContextInfo: { messageSecret: options.messageSecret || randomBytes(32) },
        audioStickerMessage: { message: { stickerMessage: sticker } }
    };
};

export const prepareAudioStickerMessage = async (input, options = {}) => {
    const content = { ...input };
    const quoted = content.quoted ?? content.reply;
    if (quoted != null) {
        const inner = messageContent(quoted) ?? {};
        if (content.sticker == null && content.image == null && content.video == null) {
            if (inner.stickerMessage) content.sticker = quoted;
            else if (inner.imageMessage) content.image = quoted;
            else if (inner.videoMessage) content.video = quoted;
        }
        if (content.audio == null && content.audioUrl == null && (inner.audioMessage || inner.stickerMessage?.audioMessage)) content.audio = quoted;
    }
    const kinds = ['sticker', 'image', 'video'].filter(kind => content?.[kind] != null);
    if (kinds.length !== 1) throw new Boom('sendStAudioMessage needs exactly one of { sticker, image, video }', { statusCode: 400 });
    const stickerOptions = { ...content.stickerOptions };
    const audioOptions = { ...content.audioOptions };
    stickerOptions.mimetype ||= 'image/webp';
    if (!STICKER_MIMETYPES.has(stickerOptions.mimetype.toLowerCase())) throw new Boom('audio sticker media must be image/webp or application/was', { statusCode: 400 });
    const kind = kinds[0];
    const source = content[kind];
    let stickerMessage;
    let isAnimated = true;
    let derivedAudio = content.audio ?? content.audioUrl;
    if (kind === 'sticker') {
        const existing = mediaField(source, 'stickerMessage') ?? directSticker(source);
        if (existing) {
            stickerMessage = reuseSticker(existing);
            isAnimated = stickerMessage.isAnimated ?? isAnimated;
        } else {
            const buffer = await inputBuffer(source, options, AUDIO_STICKER_MAX_INPUT_BYTES);
            const webp = isWebp(buffer) ? buffer : await mediaToWebpSticker(buffer, stickerOptions);
            if (isWebp(webp)) {
                try { isAnimated = parseWebpInfo(webp).isAnimated; } catch {}
            }
            stickerMessage = (await prepareWAMessageMedia({ sticker: webp, isAnimated, ...stickerOptions }, options)).stickerMessage;
        }
    } else {
        const existing = mediaField(source, kind === 'video' ? 'videoMessage' : 'imageMessage');
        const buffer = existing
            ? await downloadMessageMedia(existing, kind, options)
            : await inputBuffer(source, options, AUDIO_STICKER_MAX_INPUT_BYTES);
        const webp = await mediaToWebpSticker(buffer, stickerOptions);
        try { isAnimated = parseWebpInfo(webp).isAnimated; } catch {}
        stickerOptions.mimetype = 'image/webp';
        stickerOptions.width ??= 512;
        stickerOptions.height ??= 512;
        stickerMessage = (await prepareWAMessageMedia({ sticker: webp, isAnimated, ...stickerOptions }, options)).stickerMessage;
        if (kind === 'video' && derivedAudio == null) derivedAudio = buffer;
    }
    stickerMessage.stickerSentTs ??= Date.now();
    stickerMessage.isAnimated ??= isAnimated;
    stickerMessage.mimetype ||= stickerOptions.mimetype;
    const emojis = content.emojis ?? stickerOptions.emojis;
    if (emojis !== undefined) stickerMessage.emojis = Array.isArray(emojis) ? emojis.join('') : String(emojis);
    const premium = content.premium ?? stickerOptions.premium;
    if (premium !== undefined) {
        if (!Number.isInteger(premium)) throw new Boom('audio sticker premium harus integer (proto int32)', { statusCode: 400 });
        stickerMessage.premium = premium;
    }
    let audioMessage;
    if (derivedAudio == null) {
        audioMessage = reusableAudio(stickerMessage.audioMessage);
        if (!audioMessage) throw new Boom('sendStAudioMessage needs { audio }, { audioUrl }, a quoted audio, or a video to take the sound from', { statusCode: 400 });
    } else {
        audioMessage = reusableAudio(quotedAudioOf(derivedAudio));
        if (!audioMessage) {
            const videoMessage = mediaField(derivedAudio, 'videoMessage');
            const raw = videoMessage
                ? await downloadMessageMedia(videoMessage, 'video', options)
                : await inputBuffer(derivedAudio, options, AUDIO_STICKER_MAX_INPUT_BYTES);
            if (raw.length > AUDIO_STICKER_MAX_AUDIO_BYTES && isOggOpus(raw)) throw new Boom(`audio sticker audio exceeds the ${AUDIO_STICKER_MAX_AUDIO_BYTES} byte limit`, { statusCode: 413 });
            const media = isOggOpus(raw) ? raw : await convertToOpusAudio(raw, audioOptions);
            audioMessage = (await prepareWAMessageMedia({ audio: media, mimetype: 'audio/ogg; codecs=opus', ...audioOptions, ptt: false }, options)).audioMessage;
        }
    }
    if (!audioMessage) throw new Boom('audio sticker: audioMessage hasil prepare kosong', { statusCode: 400 });
    return buildAudioStickerMessage(stickerMessage, audioMessage, { messageSecret: content.messageSecret });
};
