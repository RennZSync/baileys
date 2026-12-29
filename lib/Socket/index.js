import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { makeCommunitiesSocket } from './communities.js';
import { createAnchorGuard } from '../Utils/anchor-guard.js';
import { prepareModernMessageContent } from '../Utils/modern-messages.js';
import { prepareExtraMessageContent } from '../Utils/extra-messages.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { executeWMexQuery } from './mex.js';
import { getBinaryNodeChild, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { makeNewsletterStatusFetcher, makeNewsletterStatusUpdatesFetcher, makeNewsletterStatusReactionSender, makeNewsletterStatusRevokeSender, makeNewsletterStatusSender } from '../Utils/newsletter-status.js';
import { bindVoiceRecognition } from '../Utils/voice-recognition.js';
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
    const newsletterFetchMessages = sock.newsletterFetchMessages.bind(sock);
    sock.newsletterFetchMessages = async (jid, count, since, after, options) => {
        const opts = (count && typeof count === 'object' ? count : options) || {};
        let result;
        try {
            result = await newsletterFetchMessages(jid, count, since, after, options);
        } catch (e) {
            if (opts.raw) return { raw: null, messages: [], mode: opts.mode || 'messages', timedOut: false, error: e?.message || String(e) };
            return [];
        }
        if (opts.raw) {
            if (result && typeof result === 'object' && !Array.isArray(result)) return { raw: result.raw ?? null, messages: Array.isArray(result.messages) ? result.messages : [], mode: result.mode || opts.mode || 'messages', timedOut: !!result.timedOut, ...(result.error ? { error: result.error } : {}) };
            return { raw: result ?? null, messages: Array.isArray(result) ? result : [], mode: opts.mode || 'messages', timedOut: !result };
        }
        return Array.isArray(result) ? result : [];
    };
    sock.newsletterFetchMessages.neverUndefined = true;
    sock.newsletterFetchMessageUpdates = async (jid, count, since, after, options) => {
        if (count && typeof count === 'object') return sock.newsletterFetchMessages(jid, { ...count, mode: 'updates' });
        return sock.newsletterFetchMessages(jid, count, since, after, { ...(options || {}), mode: 'updates' });
    };
    sock.newsletterFetchMessageUpdates.neverUndefined = true;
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
        const code = match[1];
        try {
            const metadata = await sock.newsletterMetadata('invite', code);
            if (metadata?.id) {
                return { id: metadata.id, name: metadata.name };
            }
        }
        catch {
            // lanjut ke cara cadangan di bawah
        }
        // cadangan: kalau balasan server bukan JSON, ambil jid langsung dari teks mentahnya
        const node = await sock.query({
            tag: 'iq',
            attrs: { id: sock.generateMessageTag(), type: 'get', to: S_WHATSAPP_NET, xmlns: 'w:mex' },
            content: [{
                tag: 'query',
                attrs: { query_id: QueryIds.METADATA },
                content: Buffer.from(JSON.stringify({
                    variables: {
                        fetch_creation_time: false,
                        fetch_full_image: false,
                        fetch_viewer_metadata: false,
                        input: { key: code, type: 'INVITE', view_role: 'GUEST' }
                    }
                }), 'utf-8')
            }]
        });
        const content = getBinaryNodeChild(node, 'result')?.content;
        const raw = Buffer.isBuffer(content) ? content.toString('utf-8') : String(content ?? '');
        const found = raw.match(/(120363\d{10,})(?:@newsletter)?/);
        return found ? { id: `${found[1]}@newsletter`, name: undefined } : null;
    };
    // cek apakah akun ini boleh memposting status di saluran (butuh admin/owner)
    sock.newsletterCanPostStatus = async (jid) => {
        const response = await executeWMexQuery({ newsletter_id: jid }, QueryIds.ADMIN_CAPABILITIES, XWAPaths.xwa2_newsletter_admin_capabilities, sock.query, sock.generateMessageTag);
        const list = response?.capabilities ?? [];
        return { canPost: list.includes('CHANNEL_STATUS_PRODUCER'), canPostMusic: list.includes('CHANNEL_STATUS_MUSIC'), capabilities: list };
    };
    // daftar saluran yang kamu ikuti
    sock.newsletterSubscribed = (options = {}) => executeWMexQuery({
        fetch_status_metadata: options.fetchStatusMetadata === true,
        fetch_wamo_sub: options.fetchWamoSub === true
    }, QueryIds.SUBSCRIBED, XWAPaths.xwa2_newsletter_subscribed, sock.query, sock.generateMessageTag);
    sock.sendNewsletterStatus = makeNewsletterStatusSender(sock, newConfig);
    sock.sendNewsletterStatusReaction = makeNewsletterStatusReactionSender(sock);
    sock.revokeNewsletterStatus = makeNewsletterStatusRevokeSender(sock);
    sock.getNewsletterStatuses = makeNewsletterStatusFetcher(sock);
    sock.getNewsletterStatusUpdates = makeNewsletterStatusUpdatesFetcher(sock);
    if (AnchorGuard) {
        sock.anchorGuard = createAnchorGuard(sock, AnchorGuardConfig || {});
    }
    sock.unbindVoiceRecognition = bindVoiceRecognition(sock, newConfig);
    return sock;
};
export default makeWASocket;
//# sourceMappingURL=index.js.map