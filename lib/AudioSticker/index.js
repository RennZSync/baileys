/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { prepareWAMessageMedia } from '../Utils/messages.js';
import { mediaInput } from './input.js';
import { STICKER_MIMETYPES } from './sniff.js';
import { STICKER_SIZE } from './constants.js';
import { imageToWebp } from './transcode/image.js';
import { videoToWebp } from './transcode/video.js';
import { prepareAudio } from './transcode/audio.js';

export const prepareAudioStickerMessage = async (content, options = {}) => {
    const kinds = ['sticker', 'image', 'video'].filter(kind => content?.[kind] != null);
    if (kinds.length !== 1) {
        throw new Boom('sendStAudioMessage needs exactly one of { sticker, image, video }', { statusCode: 400 });
    }
    const audio = content.audio ?? content.audioUrl;
    if (audio == null) {
        throw new Boom('sendStAudioMessage needs { audio } or { audioUrl }', { statusCode: 400 });
    }
    const stickerOptions = { ...content.stickerOptions };
    const audioOptions = { ...content.audioOptions };
    stickerOptions.mimetype ||= 'image/webp';
    if (!STICKER_MIMETYPES.has(stickerOptions.mimetype.toLowerCase())) {
        throw new Boom('audio sticker media must be image/webp or application/was', { statusCode: 400 });
    }
    const kind = kinds[0];
    let visual;
    let isAnimated = true;
    if (kind === 'video') {
        visual = await videoToWebp(content[kind], options);
        stickerOptions.mimetype = 'image/webp';
        stickerOptions.width = STICKER_SIZE;
        stickerOptions.height = STICKER_SIZE;
    }
    else if (kind === 'image') {
        const converted = await imageToWebp(content[kind], options);
        visual = converted.buffer;
        isAnimated = converted.isAnimated;
        stickerOptions.mimetype = 'image/webp';
        if (converted.isVideo) {
            stickerOptions.width = STICKER_SIZE;
            stickerOptions.height = STICKER_SIZE;
        }
    }
    else {
        visual = mediaInput(content[kind]);
    }
    const preparedAudio = await prepareAudio(audio, audioOptions, options);
    const [sticker, sound] = await Promise.all([
        prepareWAMessageMedia({
            sticker: visual,
            isAnimated,
            ...stickerOptions
        }, options),
        prepareWAMessageMedia({
            audio: preparedAudio.media,
            ...preparedAudio.audioOptions,
            ptt: false
        }, options)
    ]);
    sticker.stickerMessage.stickerSentTs ??= Date.now();
    // rz16 audit sound sticker: StickerMessage.audioMessage terkonfirmasi
    // proto; pastikan flag animasi + mimetype terisi supaya klien
    // mengenali stiker bersuara (rollout sound stickers Des 2026).
    sticker.stickerMessage.isAnimated ??= isAnimated;
    sticker.stickerMessage.mimetype ||= stickerOptions.mimetype;
    if (!sound.audioMessage) {
        throw new Boom('audio sticker: audioMessage hasil prepare kosong', { statusCode: 400 });
    }
    sticker.stickerMessage.audioMessage = sound.audioMessage;
    // emojis (field 25) + premium (int32 field 24) terkonfirmasi proto.
    const emojis = content.emojis ?? stickerOptions.emojis;
    if (emojis !== undefined) {
        sticker.stickerMessage.emojis = Array.isArray(emojis) ? emojis.join('') : String(emojis);
    }
    const premium = content.premium ?? stickerOptions.premium;
    if (premium !== undefined) {
        if (!Number.isInteger(premium)) {
            throw new Boom('audio sticker premium harus integer (proto int32)', { statusCode: 400 });
        }
        sticker.stickerMessage.premium = premium;
    }
    return { audioStickerMessage: { message: sticker } };
};
