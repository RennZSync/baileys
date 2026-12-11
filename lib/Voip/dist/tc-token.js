import { buildMergedTcTokenIndexWrite, isTcTokenExpired, resolveIssuanceJid, resolveTcTokenJid, shouldSendNewTcToken, storeTcTokensFromIqResult } from '../../Utils/tc-token-utils.js';
import { getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isJidMetaAI, isLidUser, isPnUser, jidNormalizedUser } from '../../WABinary/index.js';
import { unixTimestampSeconds } from '../../Utils/generics.js';
const inFlightIssuances = new WeakMap();
const BOT_PHONE_REGEX = /^1313555\d{4}$|^131655500\d{2}$/;

export function isRegularUser(jid) {
    if (!jid)
        return false;
    const user = jid.split('@')[0] ?? '';
    if (user === '0')
        return false;
    if (BOT_PHONE_REGEX.test(user))
        return false;
    if (isJidMetaAI(jid))
        return false;
    return !!(isPnUser(jid) || isLidUser(jid) || isHostedPnUser(jid) || isHostedLidUser(jid) || jid.endsWith('@c.us'));
}

export async function readTcToken(sock, jid, logger) {
    try {
        const { lidMapping } = sock.signalRepository;
        const storageJid = await resolveTcTokenJid(jidNormalizedUser(jid), lidMapping.getLIDForPN.bind(lidMapping));
        const { [storageJid]: entry } = await sock.authState.keys.get('tctoken', [storageJid]);
        if (entry?.token?.length && !isTcTokenExpired(entry.timestamp)) {
            return entry.token;
        }
    }
    catch (err) {
        logger?.debug({ err, jid }, 'failed to read tctoken');
    }
}

export async function issueTcTokenIfNeeded(sock, jid, logger) {
    try {
        const userJid = jidNormalizedUser(jid);
        if (!isRegularUser(userJid))
            return;
        const { keys } = sock.authState;
        const { lidMapping } = sock.signalRepository;
        const getLIDForPN = lidMapping.getLIDForPN.bind(lidMapping);
        const storageJid = await resolveTcTokenJid(userJid, getLIDForPN);
        let inFlight = inFlightIssuances.get(keys);
        if (!inFlight) {
            inFlight = new Set();
            inFlightIssuances.set(keys, inFlight);
        }
        if (inFlight.has(storageJid))
            return;
        inFlight.add(storageJid);
        try {
            const { [storageJid]: entry } = await keys.get('tctoken', [storageJid]);
            if (!shouldSendNewTcToken(entry?.senderTimestamp))
                return;
            const issueTimestamp = unixTimestampSeconds();
            const issueJid = await resolveIssuanceJid(userJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, lidMapping.getPNForLID.bind(lidMapping));
            const result = await sock.issuePrivacyTokens([issueJid], issueTimestamp);
            await storeTcTokensFromIqResult({ result, fallbackJid: storageJid, keys, getLIDForPN });
            const currentData = await keys.get('tctoken', [storageJid]);
            const currentEntry = currentData[storageJid];
            const indexWrite = await buildMergedTcTokenIndexWrite(keys, [storageJid]);
            await keys.set({
                tctoken: {
                    [storageJid]: {
                        token: Buffer.alloc(0),
                        ...currentEntry,
                        senderTimestamp: issueTimestamp
                    },
                    ...indexWrite
                }
            });
        }
        finally {
            inFlight.delete(storageJid);
        }
    }
    catch (err) {
        logger?.debug({ err, jid }, 'failed to issue tctoken');
    }
}
