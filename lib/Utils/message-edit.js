import { createHash } from 'crypto';
import { proto } from '../../WAProto/index.js';
import { aesDecryptGCM, hmacSign } from './crypto.js';
import { normalizeMessageContent } from './messages.js';

const SECRET_EDIT_KINDS = {
    1: 'Event Edit',
    2: 'Message Edit',
    3: 'Message Schedule',
    4: 'Poll Edit',
    5: 'Poll Add Option'
};
const stable = value => {
    if (value === null || value === undefined) return null;
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { $b: Buffer.from(value).toString('base64') };
    if (typeof value === 'bigint') return { $n: String(value) };
    if (Array.isArray(value)) return value.map(stable);
    if (typeof value === 'object') {
        const out = {};
        for (const key of Object.keys(value).sort()) {
            if (value[key] !== undefined && value[key] !== null) out[key] = stable(value[key]);
        }
        return out;
    }
    return value;
};
export const editRevisionHash = content => createHash('sha256').update(JSON.stringify(stable(content))).digest('hex');
export const createEditDedup = (max = 1000) => {
    const seen = new Map();
    return {
        check(key, content) {
            const id = `${key?.remoteJid || ''}|${key?.participant || ''}|${key?.id || ''}|${editRevisionHash(content)}`;
            if (seen.has(id)) return false;
            seen.set(id, Date.now());
            while (seen.size > max) seen.delete(seen.keys().next().value);
            return true;
        },
        get size() { return seen.size; }
    };
};
export const unwrapEditedContent = content => {
    let current = normalizeMessageContent(content) || content;
    for (let i = 0; i < 5 && current; i++) {
        if (current.protocolMessage?.editedMessage) {
            current = current.protocolMessage.editedMessage;
        } else if (current.editedMessage?.message) {
            current = current.editedMessage.message;
        } else if (current.editedMessage) {
            current = current.editedMessage;
        } else break;
        current = normalizeMessageContent(current) || current;
    }
    return current;
};
const addonKey = (encKey, msgId, creatorJid, senderJid, kind) => {
    const sign = Buffer.concat([
        Buffer.from(String(msgId)),
        Buffer.from(String(creatorJid)),
        Buffer.from(String(senderJid)),
        Buffer.from(kind),
        new Uint8Array([1])
    ]);
    const key0 = hmacSign(encKey, new Uint8Array(32), 'sha256');
    return hmacSign(sign, key0, 'sha256');
};
export const decryptSecretEncryptedMessage = (secretMsg, { messageSecret, targetMsgId, creatorJid, senderJid }) => {
    const kind = SECRET_EDIT_KINDS[secretMsg?.secretEncType];
    if (!kind || !secretMsg?.encPayload || !secretMsg?.encIv) return null;
    const encKey = typeof messageSecret === 'string' ? Buffer.from(messageSecret, 'base64') : Buffer.from(messageSecret || []);
    if (encKey.length !== 32) return null;
    const plain = aesDecryptGCM(
        Buffer.from(secretMsg.encPayload),
        addonKey(encKey, targetMsgId, creatorJid, senderJid, kind),
        Buffer.from(secretMsg.encIv),
        Buffer.from(`${targetMsgId}\u0000${senderJid}`)
    );
    return unwrapEditedContent(proto.Message.decode(plain));
};
