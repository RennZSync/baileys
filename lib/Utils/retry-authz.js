import { isJidGroup, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary/index.js';
import { isSameAccount } from './group-history.js';

export const SENT_MESSAGE_RECIPIENTS_MAX = 1024;
const sentMessageRecipients = new Map();
const cacheKey = (jid, msgId) => `${jid}\0${msgId}`;

export const recordSentMessageRecipients = (jid, msgId, recipients) => {
    if (!jid || !msgId || !recipients?.length) return;
    const set = new Set(recipients.filter(Boolean).map(r => jidNormalizedUser(r)));
    if (!set.size) return;
    const key = cacheKey(jid, msgId);
    sentMessageRecipients.delete(key);
    sentMessageRecipients.set(key, set);
    while (sentMessageRecipients.size > SENT_MESSAGE_RECIPIENTS_MAX) {
        sentMessageRecipients.delete(sentMessageRecipients.keys().next().value);
    }
};
export const getSentMessageRecipients = (jid, msgId) => sentMessageRecipients.get(cacheKey(jid, msgId));
export const clearSentMessageRecipients = () => sentMessageRecipients.clear();
export const isOwnRetryAccount = (requester, me) => isSameAccount(requester, me?.id) || isSameAccount(requester, me?.lid);

export const isAllowedRetryRequester = async ({ remoteJid, msgId, msg, participant, me, cachedGroupMetadata, groupMetadata, lidMapping, logger }) => {
    if (isOwnRetryAccount(participant, me)) return true;
    if (msg?.messageHistoryBundle) return true;
    if (isJidStatusBroadcast(remoteJid)) {
        const reactionKey = msg?.reactionMessage?.key || msg?.encReactionMessage?.targetMessageKey;
        if (reactionKey) {
            if (reactionKey.fromMe) return false;
            if (reactionKey.participant) return isSameAccount(participant, reactionKey.participant);
        }
    }
    const candidates = [participant];
    try {
        const alt = String(participant).endsWith('@lid')
            ? await lidMapping?.getPNForLID?.(participant)
            : await lidMapping?.getLIDForPN?.(jidNormalizedUser(participant), { useUSync: false });
        if (alt) candidates.push(alt);
    }
    catch (err) {
        logger?.warn({ err, participant }, 'failed to resolve retry requester alternate');
    }
    const recorded = getSentMessageRecipients(remoteJid, msgId);
    if (recorded) {
        if (candidates.some(c => recorded.has(jidNormalizedUser(c)))) return true;
        if (!isJidGroup(remoteJid)) return false;
    }
    else if (!isJidGroup(remoteJid)) {
        return true;
    }
    let metadata;
    try {
        metadata = cachedGroupMetadata ? await cachedGroupMetadata(remoteJid) : undefined;
        if (!metadata?.participants?.length && groupMetadata) metadata = await groupMetadata(remoteJid);
    }
    catch (err) {
        logger?.warn({ err, remoteJid }, 'failed to fetch group metadata for retry authorization');
        return false;
    }
    const participants = metadata?.participants || [];
    return candidates.some(c => participants.some(p => [p.id, p.lid, p.phoneNumber].some(v => v && isSameAccount(c, v))));
};
