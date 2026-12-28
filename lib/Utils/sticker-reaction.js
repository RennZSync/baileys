import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';

export const STICKER_ANNOTATION = proto.MessageAssociation.AssociationType.STICKER_ANNOTATION;

export const isUploadedSticker = value => !!value && typeof value === 'object' &&
    !!value.mediaKey && !!(value.url || value.directPath);

export const buildStickerReaction = (sticker, key) => {
    if (!key?.remoteJid || !key.id) {
        throw new Boom('sticker reaction needs the key of the message to react to', { statusCode: 400 });
    }
    if (!isUploadedSticker(sticker)) {
        throw new Boom('sticker reaction needs an uploaded sticker (mediaKey + url/directPath); upload it first, e.g. via prepareWAMessageMedia', { statusCode: 400 });
    }
    return {
        stickerMessage: {
            ...sticker,
            isAnimated: !!sticker.isAnimated,
            stickerSentTs: Date.now()
        },
        messageContextInfo: {
            messageAssociation: {
                associationType: STICKER_ANNOTATION,
                parentMessageKey: {
                    remoteJid: key.remoteJid,
                    fromMe: !!key.fromMe,
                    id: key.id,
                    ...(key.participant ? { participant: key.participant } : {})
                }
            }
        }
    };
};

export const sendStickerReaction = async (conn, jid, sticker, key, options) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    if (!jid) throw new TypeError('jid wajib');
    return conn.sendMessage(jid, buildStickerReaction(sticker, key), options);
};
