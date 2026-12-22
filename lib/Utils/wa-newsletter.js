import { proto } from '../../WAProto/index.js';
import { generateMessageIDV2 } from './generics.js';

const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];
const assertNewsletter = jid => {
    if (!String(jid || '').endsWith('@newsletter')) throw new TypeError('jid wajib @newsletter');
};
export const buildNewsletterNode = (jid, message, { id, mediatype } = {}) => {
    assertNewsletter(jid);
    return {
        tag: 'message',
        attrs: { to: jid, id: id || generateMessageIDV2(), type: mediatype ? 'media' : 'text' },
        content: [{
            tag: 'plaintext',
            attrs: mediatype ? { mediatype } : {},
            content: proto.Message.encode(message).finish()
        }]
    };
};
export const sendNewsletterMessage = async (conn, jid, content = {}, options = {}) => {
    assertNewsletter(jid);
    if (!conn?.query && !conn?.sendNode) throw new TypeError('conn.query wajib');
    const mediaType = MEDIA_TYPES.find(t => content[t] !== undefined);
    let message;
    if (mediaType) {
        const prepare = options.prepare || conn.prepareWAMessageMedia;
        if (!prepare) throw new TypeError('prepareWAMessageMedia tidak tersedia');
        message = await prepare(content, { upload: conn.waUploadToServer, jid: '@newsletter', logger: options.logger, mediaCache: options.mediaCache });
    } else if (typeof content.text === 'string') {
        message = { extendedTextMessage: { text: content.text } };
    } else if (content.message) {
        message = content.message;
    } else {
        message = content;
    }
    const id = options.messageId || generateMessageIDV2(conn.user?.id);
    const node = buildNewsletterNode(jid, message, { id, mediatype: mediaType });
    if (conn.query) await conn.query(node);
    else await conn.sendNode(node);
    return { key: { id, remoteJid: jid, fromMe: true }, message };
};
export const sendNewsletterText = (conn, jid, text, options = {}) => sendNewsletterMessage(conn, jid, { text: String(text ?? '') }, options);
export const sendNewsletterMedia = (conn, jid, media = {}, caption, options = {}) => {
    const content = typeof media === 'string' ? { image: { url: media } } : { ...media };
    if (caption !== undefined) content.caption = caption;
    return sendNewsletterMessage(conn, jid, content, options);
};
