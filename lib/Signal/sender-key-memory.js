/* Adapted from elaina-baileys by RexxHayanasi (MIT): https://github.com/rexxzyid/elaina-baileys */
export const SENDER_KEY_MEMORY_MAX = 2048;
export const pickSenderKeyRecipients = (devices, senderKeyMap, { force = false, skip } = {}) => {
    const recipients = [];
    const seen = new Set();
    for (const device of devices || []) {
        const jid = device?.jid;
        if (!jid || seen.has(jid) || (!force && senderKeyMap?.[jid]) || skip?.(device))
            continue;
        seen.add(jid);
        recipients.push(jid);
    }
    return recipients;
};
export const deliveredSenderKeyJids = nodes => {
    const delivered = new Set();
    for (const node of nodes || []) {
        if (node?.attrs?.jid)
            delivered.add(node.attrs.jid);
    }
    return delivered;
};
export const commitSenderKeyDelivery = (senderKeyMap, recipients, nodes) => {
    const delivered = deliveredSenderKeyJids(nodes);
    const marked = [];
    const skipped = [];
    for (const jid of recipients || []) {
        if (delivered.has(jid)) {
            senderKeyMap[jid] = true;
            marked.push(jid);
        }
        else {
            delete senderKeyMap[jid];
            skipped.push(jid);
        }
    }
    return { marked, skipped };
};
export const trimSenderKeyMap = (senderKeyMap, max = SENDER_KEY_MEMORY_MAX) => {
    if (!senderKeyMap || !(max > 0))
        return 0;
    const keys = Object.keys(senderKeyMap);
    const excess = keys.length - max;
    if (excess <= 0)
        return 0;
    for (let i = 0; i < excess; i++)
        delete senderKeyMap[keys[i]];
    return excess;
};
export const senderKeyResetSummary = (stored, jid) => {
    const devices = Object.keys(stored?.[jid] || {});
    return { jid, cleared: devices.length, devices };
};
