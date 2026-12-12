import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { makeCommunitiesSocket } from './communities.js';
import { createAnchorGuard } from '../Utils/anchor-guard.js';
import { prepareModernMessageContent } from '../Utils/modern-messages.js';
import { prepareExtraMessageContent } from '../Utils/extra-messages.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { executeWMexQuery } from './mex.js';
import { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidNormalizedUser } from '../WABinary/index.js';
import { makeNewsletterStatusFetcher, makeNewsletterStatusUpdatesFetcher, makeNewsletterStatusReactionSender, makeNewsletterStatusRevokeSender, makeNewsletterStatusSender } from '../Utils/newsletter-status.js';
// export the last socket layer
const makeWASocket = (config) => {
    const { AnchorGuard, AnchorGuardConfig, ...rest } = config || {};
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...rest
    };
    const sock = makeCommunitiesSocket(newConfig);
    const sendMessage = sock.sendMessage.bind(sock);
    sock.sendMessage = (jid, content, options = {}) => sendMessage(jid, prepareModernMessageContent(prepareExtraMessageContent(content)), options);
    // cari pasangan LID <-> nomor telepon dari cache mapping
    sock.findUserId = async (pnLid) => {
        const id = jidNormalizedUser(pnLid);
        const mapping = sock.signalRepository?.lidMapping;
        if (isPnUser(id) || isHostedPnUser(id)) {
            const lid = (await mapping?.getLIDsForPNs([id]))?.[0]?.lid;
            return { lid: lid ? jidNormalizedUser(lid) : undefined, phoneNumber: id };
        }
        if (isLidUser(id) || isHostedLidUser(id)) {
            const pn = (await mapping?.getPNsForLIDs([id]))?.[0]?.pn;
            return { lid: id, phoneNumber: pn ? jidNormalizedUser(pn) : undefined };
        }
        throw new TypeError('findUserId needs a phone number or LID jid');
    };
    // ambil jid & nama saluran dari link https://whatsapp.com/channel/<kode>
    sock.newsletterId = async (url) => {
        const match = String(url || '').match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/);
        if (!match) {
            throw new TypeError('newsletterId needs a link like https://whatsapp.com/channel/<code>');
        }
        const metadata = await sock.newsletterMetadata('invite', match[1]);
        return metadata ? { id: metadata.id, name: metadata.name } : null;
    };
    // daftar saluran yang kamu ikuti
    sock.newsletterSubscribed = () => executeWMexQuery({}, QueryIds.SUBSCRIBED, XWAPaths.xwa2_newsletter_subscribed, sock.query, sock.generateMessageTag);
    sock.sendNewsletterStatus = makeNewsletterStatusSender(sock, newConfig);
    sock.sendNewsletterStatusReaction = makeNewsletterStatusReactionSender(sock);
    sock.revokeNewsletterStatus = makeNewsletterStatusRevokeSender(sock);
    sock.getNewsletterStatuses = makeNewsletterStatusFetcher(sock);
    sock.getNewsletterStatusUpdates = makeNewsletterStatusUpdatesFetcher(sock);
    if (AnchorGuard) {
        sock.anchorGuard = createAnchorGuard(sock, AnchorGuardConfig || {});
    }
    return sock;
};
export default makeWASocket;
//# sourceMappingURL=index.js.map