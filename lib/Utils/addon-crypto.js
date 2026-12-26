import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { proto } from '../../WAProto/index.js';
import { jidNormalizedUser } from '../WABinary/index.js';
import { aesDecryptGCM, aesEncryptGCM, hmacSign, sha256 } from './crypto.js';

const toBinary = txt => Buffer.from(String(txt));
const addonKey = (encKey, msgId, creatorJid, senderJid, kind) => {
    const sign = Buffer.concat([
        toBinary(msgId),
        toBinary(creatorJid),
        toBinary(senderJid),
        toBinary(kind),
        new Uint8Array([1])
    ]);
    const key0 = hmacSign(encKey, new Uint8Array(32), 'sha256');
    return hmacSign(sign, key0, 'sha256');
};
const secretBytes = (secret, label) => {
    const bytes = typeof secret === 'string' ? Buffer.from(secret, 'base64') : secret ? Buffer.from(secret) : null;
    if (!bytes || bytes.length !== 32) {
        throw new Boom(`${label} messageSecret must be 32 bytes (Buffer/Uint8Array/base64)`, { statusCode: 400 });
    }
    return bytes;
};
const parentOf = (input, label) => {
    const parent = input?.poll || input?.event || input?.parent || input || {};
    const key = parent.key || input?.key || {};
    const id = parent.id || key.id;
    const authorJid = parent.authorJid || parent.creatorJid || input?.authorJid ||
        (key.fromMe ? input?.ownJid : key.participant || (String(key.remoteJid || '').endsWith('@g.us') ? undefined : key.remoteJid));
    const messageSecret = parent.messageSecret || parent.message?.messageContextInfo?.messageSecret ||
        input?.messageSecret || input?.message?.messageContextInfo?.messageSecret;
    if (!id || !authorJid) {
        throw new Boom(`${label} needs parent id and authorJid (author of the original message)`, { statusCode: 400 });
    }
    return {
        id: String(id),
        fromMe: parent.fromMe ?? key.fromMe ?? false,
        participant: parent.participant || key.participant,
        authorJid: jidNormalizedUser(authorJid),
        messageSecret: secretBytes(messageSecret, label)
    };
};
const encryptAddon = (payload, { msgId, creatorJid, senderJid, encKey, kind }) => {
    const encIv = randomBytes(12);
    const encPayload = aesEncryptGCM(payload, addonKey(encKey, msgId, creatorJid, senderJid, kind), encIv, toBinary(`${msgId}\u0000${senderJid}`));
    return { encPayload, encIv };
};
const decryptAddon = ({ encPayload, encIv }, { msgId, creatorJid, senderJid, encKey, kind }) =>
    aesDecryptGCM(encPayload, addonKey(encKey, msgId, creatorJid, senderJid, kind), encIv, toBinary(`${msgId}\u0000${senderJid}`));

export function decryptPollVote({ encPayload, encIv }, { pollCreatorJid, pollMsgId, pollEncKey, voterJid }) {
    return proto.Message.PollVoteMessage.decode(decryptAddon({ encPayload, encIv }, {
        msgId: pollMsgId, creatorJid: pollCreatorJid, senderJid: voterJid, encKey: pollEncKey, kind: 'Poll Vote'
    }));
}
export function decryptEventResponse({ encPayload, encIv }, { eventCreatorJid, eventMsgId, eventEncKey, responderJid }) {
    return proto.Message.EventResponseMessage.decode(decryptAddon({ encPayload, encIv }, {
        msgId: eventMsgId, creatorJid: eventCreatorJid, senderJid: responderJid, encKey: eventEncKey, kind: 'Event Response'
    }));
}
export function encryptPollVote(selectedOptionNames, { pollCreatorJid, pollMsgId, pollEncKey, voterJid }) {
    const names = (Array.isArray(selectedOptionNames) ? selectedOptionNames : [selectedOptionNames]).map(String).filter(Boolean);
    if (!names.length) {
        throw new Boom('pollVote needs at least one selectedOptionNames entry', { statusCode: 400 });
    }
    const payload = proto.Message.PollVoteMessage.encode({
        selectedOptions: names.map(name => sha256(Buffer.from(name)))
    }).finish();
    return encryptAddon(payload, {
        msgId: pollMsgId, creatorJid: pollCreatorJid, senderJid: voterJid, encKey: secretBytes(pollEncKey, 'pollVote'), kind: 'Poll Vote'
    });
}
const EVENT_RESPONSE = {
    going: proto.Message.EventResponseMessage.EventResponseType.GOING,
    not_going: proto.Message.EventResponseMessage.EventResponseType.NOT_GOING,
    maybe: proto.Message.EventResponseMessage.EventResponseType.MAYBE
};
export function encryptEventResponse(response, { eventCreatorJid, eventMsgId, eventEncKey, responderJid, extraGuestCount, timestampMs }) {
    const type = typeof response === 'number' ? response : EVENT_RESPONSE[String(response || '').toLowerCase()];
    if (type === undefined || ![1, 2, 3].includes(type)) {
        throw new Boom('eventResponse response must be going, not_going or maybe', { statusCode: 400 });
    }
    if (extraGuestCount !== undefined && (!Number.isInteger(extraGuestCount) || extraGuestCount < 0)) {
        throw new Boom('eventResponse extraGuestCount must be a non-negative integer', { statusCode: 400 });
    }
    const payload = proto.Message.EventResponseMessage.encode({
        response: type,
        timestampMs: timestampMs ?? Date.now(),
        ...(extraGuestCount !== undefined ? { extraGuestCount } : {})
    }).finish();
    return encryptAddon(payload, {
        msgId: eventMsgId, creatorJid: eventCreatorJid, senderJid: responderJid, encKey: secretBytes(eventEncKey, 'eventResponse'), kind: 'Event Response'
    });
}
export const makePollVoteContent = (input = {}, { remoteJid, voterJid } = {}) => {
    const parent = parentOf(input, 'pollVote');
    const voter = jidNormalizedUser(input.voterJid || voterJid || '');
    if (!voter) {
        throw new Boom('pollVote needs voterJid (own jid) outside sendMessage', { statusCode: 400 });
    }
    const vote = encryptPollVote(input.selectedOptionNames ?? input.selectedOptions ?? input.options, {
        pollCreatorJid: parent.authorJid, pollMsgId: parent.id, pollEncKey: parent.messageSecret, voterJid: voter
    });
    return {
        pollUpdateMessage: {
            pollCreationMessageKey: {
                remoteJid: input.remoteJid || remoteJid,
                fromMe: parent.fromMe,
                id: parent.id,
                ...(parent.participant ? { participant: parent.participant } : {})
            },
            vote,
            senderTimestampMs: input.senderTimestampMs ?? Date.now()
        }
    };
};
export const makeEventResponseContent = (input = {}, { remoteJid, responderJid } = {}) => {
    const parent = parentOf(input, 'eventResponse');
    const responder = jidNormalizedUser(input.responderJid || responderJid || '');
    if (!responder) {
        throw new Boom('eventResponse needs responderJid (own jid) outside sendMessage', { statusCode: 400 });
    }
    const enc = encryptEventResponse(input.response, {
        eventCreatorJid: parent.authorJid, eventMsgId: parent.id, eventEncKey: parent.messageSecret,
        responderJid: responder, extraGuestCount: input.extraGuestCount, timestampMs: input.timestampMs
    });
    return {
        encEventResponseMessage: {
            eventCreationMessageKey: {
                remoteJid: input.remoteJid || remoteJid,
                fromMe: parent.fromMe,
                id: parent.id,
                ...(parent.participant ? { participant: parent.participant } : {})
            },
            ...enc
        }
    };
};
