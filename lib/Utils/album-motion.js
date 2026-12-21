/**
 * album-motion.js — album media + motion/live photo (rz20).
 *
 * Pola dari exec + plugin cfotolive pengguna (RennZSync):
 * album = parent albumMessage{caption,expectedImageCount,
 * expectedVideoCount} lalu tiap item direlay dengan
 * messageAssociation MEDIA_ALBUM (1) ke parent; motion/live photo =
 * image parent pairedMediaType MOTION_PHOTO_PARENT (5), video child
 * pairedMediaType MOTION_PHOTO_CHILD (6) + association
 * MOTION_PHOTO (12) ke image. Enum terkonfirmasi WAProto rz19.
 * Render di WA asli mengikuti tes pengguna; helper ini memastikan
 * urutan relay, association, dan parent key benar.
 */
import { proto } from '../../WAProto/index.js';
import { generateMessageIDV2 } from './generics.js';
import { generateWAMessage, normalizeMessageContent } from './messages.js';

export const AssociationType = proto.MessageAssociation.AssociationType;
export const PairedMediaType = proto.ContextInfo.PairedMediaType;

const delay = ms => ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve();

export const normalizeAlbumItems = items => {
    if (!Array.isArray(items) || items.length < 2) {
        throw new TypeError('album items harus array minimal 2');
    }
    return items.map((item, i) => {
        const it = typeof item === 'string' ? { image: { url: item } } : item;
        const kinds = ['image', 'video'].filter(k => it?.[k] !== undefined && it?.[k] !== null);
        if (kinds.length !== 1) {
            throw new TypeError(`album items[${i}] harus tepat satu dari image/video`);
        }
        return it;
    });
};

export const makeAlbumMessageContent = ({ items, caption, contextInfo } = {}) => {
    const list = normalizeAlbumItems(items);
    return {
        album: {
            caption,
            expectedImageCount: list.filter(it => it.image).length,
            expectedVideoCount: list.filter(it => it.video).length,
            ...(contextInfo ? { contextInfo } : {})
        }
    };
};

const genOpts = (sock, options) => ({
    logger: options.logger,
    userJid: options.userJid || sock.user?.id,
    upload: options.upload || sock.waUploadToServer,
    mediaCache: options.mediaCache,
    ...options
});

const relay = async (sock, jid, msg, options) => {
    if (!sock?.relayMessage) throw new TypeError('sock.relayMessage tidak tersedia');
    await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        useCachedGroupMetadata: options.useCachedGroupMetadata,
        statusJidList: options.statusJidList,
        additionalAttributes: options.additionalAttributes,
        additionalNodes: options.additionalNodes
    });
    return msg;
};

const generate = async (sock, jid, content, options) => {
    const opts = genOpts(sock, options);
    return generateWAMessage(jid, content, {
        ...opts,
        messageId: options.messageId || generateMessageIDV2(opts.userJid)
    });
};

export const sendAlbum = async (sock, jid, { items, caption, delayMs = 0, contextInfo } = {}, options = {}) => {
    const list = normalizeAlbumItems(items);
    const parent = await generate(sock, jid, makeAlbumMessageContent({ items: list, caption, contextInfo }), options);
    await relay(sock, jid, parent, options);
    const sent = [];
    for (const item of list) {
        await delay(delayMs);
        const child = await generate(sock, jid, { ...item, albumParentKey: parent.key }, { ...options, messageId: undefined });
        await relay(sock, jid, child, options);
        sent.push(child);
    }
    parent.albumItems = sent;
    return parent;
};

export const makeMotionPhotoContents = ({ image, video, caption, seconds, motionPhotoPresentationOffsetMs, contextInfo } = {}) => {
    if (!image) throw new TypeError('motion photo image wajib diisi');
    if (!video) throw new TypeError('motion photo video wajib diisi');
    return {
        image: {
            image,
            caption,
            contextInfo: {
                ...(contextInfo || {}),
                pairedMediaType: PairedMediaType.MOTION_PHOTO_PARENT,
                statusSourceType: 0
            }
        },
        video: {
            video,
            ...(seconds !== undefined ? { seconds } : {}),
            ...(motionPhotoPresentationOffsetMs !== undefined ? { motionPhotoPresentationOffsetMs } : {}),
            contextInfo: {
                pairedMediaType: PairedMediaType.MOTION_PHOTO_CHILD,
                statusSourceType: 0
            }
        }
    };
};

export const sendMotionPhoto = async (sock, jid, content = {}, options = {}) => {
    const { delayMs = 0, quoted, ...rest } = content;
    const pair = makeMotionPhotoContents(rest);
    const parent = await generate(sock, jid, pair.image, { ...options, quoted });
    const parentInner = normalizeMessageContent(parent.message);
    if (parentInner?.imageMessage) {
        parentInner.imageMessage.contextInfo = {
            ...(parentInner.imageMessage.contextInfo || {}),
            pairedMediaType: PairedMediaType.MOTION_PHOTO_PARENT,
            statusSourceType: 0
        };
    }
    await relay(sock, jid, parent, options);
    await delay(delayMs);
    const child = await generate(sock, jid, pair.video, { ...options, messageId: undefined });
    const childInner = normalizeMessageContent(child.message);
    if (childInner?.videoMessage) {
        childInner.videoMessage.contextInfo = {
            ...(childInner.videoMessage.contextInfo || {}),
            pairedMediaType: PairedMediaType.MOTION_PHOTO_CHILD,
            statusSourceType: 0
        };
        if (rest.seconds !== undefined) childInner.videoMessage.seconds = rest.seconds;
        if (rest.motionPhotoPresentationOffsetMs !== undefined) childInner.videoMessage.motionPhotoPresentationOffsetMs = rest.motionPhotoPresentationOffsetMs;
    }
    child.message.messageContextInfo = {
        ...(child.message.messageContextInfo || {}),
        messageAssociation: {
            associationType: AssociationType.MOTION_PHOTO,
            parentMessageKey: parent.key
        }
    };
    await relay(sock, jid, child, options);
    parent.motionVideo = child;
    return parent;
};

export const sendLivePhoto = sendMotionPhoto;

export default {
    AssociationType,
    PairedMediaType,
    normalizeAlbumItems,
    makeAlbumMessageContent,
    sendAlbum,
    makeMotionPhotoContents,
    sendMotionPhoto,
    sendLivePhoto
};
