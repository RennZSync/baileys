import { Boom } from '@hapi/boom';
import { QueryIds, XWAPaths } from '../Types/index.js';
import { generateProfilePicture } from '../Utils/messages-media.js';
import { getBinaryNodeChild } from '../WABinary/index.js';
import { proto } from '../../WAProto/index.js';
import { isJidNewsletter } from '../WABinary/jid-utils.js';
import { toNewsletterServerId } from '../Utils/newsletter-status.js';
import { makeGroupsSocket } from './groups.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
const parseNewsletterCreateResponse = (response) => {
    const { id, thread_metadata: thread = {}, viewer_metadata: viewer = {} } = response || {};
    const text = v => (typeof v === 'string' ? v : v?.text);
    return {
        id: id,
        owner: undefined,
        name: text(thread.name),
        creation_time: thread.creation_time != null ? parseInt(thread.creation_time, 10) : undefined,
        description: text(thread.description),
        invite: thread.invite,
        subscribers: thread.subscribers_count != null ? parseInt(thread.subscribers_count, 10) : undefined,
        verification: thread.verification,
        picture: thread.picture ? {
            id: thread.picture.id,
            directPath: thread.picture.direct_path
        } : undefined,
        mute_state: viewer.mute
    };
};
const assertNewsletterJid = (jid) => {
    if (!isJidNewsletter(jid)) {
        throw new Boom('newsletter jid must end with @newsletter', { statusCode: 400, data: { jid } });
    }
    return jid;
};
const parseNewsletterMetadata = (result) => {
    if (typeof result !== 'object' || result === null) {
        return null;
    }
    if ('id' in result && typeof result.id === 'string') {
        return result;
    }
    if ('result' in result && typeof result.result === 'object' && result.result !== null && 'id' in result.result) {
        return result.result;
    }
    return null;
};
// Node iq newsletterMarkViewed (eksperimental, lihat di bawah).
export const buildNewsletterMarkViewedNode = (jid, serverIds, tag) => {
    assertNewsletterJid(jid);
    const ids = (Array.isArray(serverIds) ? serverIds : [serverIds])
        .map(id => toNewsletterServerId(id, 'serverId'));
    if (!ids.length) throw new Boom('serverIds wajib diisi', { statusCode: 400 });
    return {
        tag: 'iq',
        attrs: { id: tag, type: 'set', xmlns: 'newsletter', to: jid },
        content: ids.map(id => ({ tag: 'view', attrs: { message_id: id }, content: [] }))
    };
};

export const parseNewsletterFetchMessages = (result, jid) => {
    const out = [];
    const seen = new Set();
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 6 || out.length >= 100) return;
        if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
        const attrs = node.attrs || {};
        const serverId = attrs.server_id || attrs.message_id || (node.tag === 'message' ? attrs.id : undefined);
        if (node.tag === 'message' && serverId && !seen.has(String(serverId))) {
            seen.add(String(serverId));
            let message;
            const plain = Array.isArray(node.content) ? node.content.find(c => c?.tag === 'plaintext') : undefined;
            if (plain?.content) {
                try { message = proto.Message.decode(Buffer.from(plain.content)).toJSON(); } catch {}
            }
            out.push({
                serverId: String(serverId),
                key: { remoteJid: jid, id: String(serverId), fromMe: attrs.from_me === 'true' },
                message,
                messageTimestamp: attrs.t ? Number(attrs.t) : undefined,
                views: attrs.views ? Number(attrs.views) : undefined,
                attrs
            });
        }
        if (Array.isArray(node.content)) for (const c of node.content) walk(c, depth + 1);
    };
    walk(result, 0);
    return out;
};

export const makeNewsletterSocket = (config) => {
    const sock = makeGroupsSocket(config);
    const { query, generateMessageTag } = sock;
    const executeWMexQuery = (variables, queryId, dataPath) => {
        return genericExecuteWMexQuery(variables, queryId, dataPath, query, generateMessageTag);
    };
    const newsletterUpdate = async (jid, updates) => {
        assertNewsletterJid(jid);
        const variables = {
            newsletter_id: assertNewsletterJid(jid),
            updates: {
                settings: null,
                ...updates
            }
        };
        return executeWMexQuery(variables, QueryIds.UPDATE_METADATA, 'xwa2_newsletter_update');
    };
    return {
        ...sock,
        newsletterCreate: async (name, description) => {
            const variables = {
                input: {
                    name,
                    description: description ?? null
                }
            };
            const rawResponse = await executeWMexQuery(variables, QueryIds.CREATE, XWAPaths.xwa2_newsletter_create);
            return parseNewsletterCreateResponse(rawResponse);
        },
        newsletterUpdate,
        newsletterSubscribers: async (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.SUBSCRIBERS, XWAPaths.xwa2_newsletter_subscribers);
        },
        newsletterMetadata: async (type, key, options = {}) => {
            const inputType = String(type).toUpperCase();
            if (inputType !== 'JID' && inputType !== 'INVITE') {
                throw new Boom('newsletter metadata type must be jid or invite', { statusCode: 400, data: { type } });
            }
            const variables = {
                fetch_creation_time: options.fetchCreationTime ?? true,
                fetch_full_image: options.fetchFullImage ?? inputType !== 'INVITE',
                fetch_viewer_metadata: options.fetchViewerMetadata ?? true,
                fetch_pinned_messages: options.fetchPinnedMessages ?? false,
                fetch_status_metadata: options.fetchStatusMetadata ?? false,
                fetch_wamo_sub: options.fetchWamoSub ?? false,
                input: {
                    key,
                    type: inputType,
                    view_role: String(options.viewRole ?? 'GUEST').toUpperCase()
                }
            };
            const result = await executeWMexQuery(variables, QueryIds.METADATA, XWAPaths.xwa2_newsletter_metadata);
            return parseNewsletterMetadata(result);
        },
        newsletterFollow: (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.FOLLOW, XWAPaths.xwa2_newsletter_join_v2);
        },
        newsletterUnfollow: (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.UNFOLLOW, XWAPaths.xwa2_newsletter_leave_v2);
        },
        newsletterMute: (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.MUTE, XWAPaths.xwa2_newsletter_mute_v2);
        },
        newsletterUnmute: (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.UNMUTE, XWAPaths.xwa2_newsletter_unmute_v2);
        },
        newsletterUpdateName: async (jid, name) => {
            return await newsletterUpdate(jid, { name });
        },
        newsletterUpdateDescription: async (jid, description) => {
            return await newsletterUpdate(jid, { description });
        },
        newsletterUpdatePicture: async (jid, content, dimensions) => {
            const { img } = await generateProfilePicture(content, dimensions);
            return await newsletterUpdate(jid, { picture: img.toString('base64') });
        },
        newsletterRemovePicture: async (jid) => {
            return await newsletterUpdate(jid, { picture: '' });
        },
        newsletterReactMessage: async (jid, serverId, reaction) => {
            await query({
                tag: 'message',
                attrs: {
                    to: assertNewsletterJid(jid),
                    ...(reaction ? {} : { edit: '7' }),
                    type: 'reaction',
                    server_id: toNewsletterServerId(serverId, 'serverId'),
                    id: generateMessageTag()
                },
                content: [
                    {
                        tag: 'reaction',
                        attrs: reaction ? { code: reaction } : {}
                    }
                ]
            });
        },
        newsletterFetchMessages: async (jid, count = 20, since, after) => {
            assertNewsletterJid(jid);
            const messageUpdateAttrs = {
                count: String(Math.max(1, Math.min(100, Number(count) || 20)))
            };
            if (typeof since === 'number') {
                messageUpdateAttrs.since = since.toString();
            }
            if (after) {
                messageUpdateAttrs.after = after.toString();
            }
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'get',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [
                    {
                        tag: 'message_updates',
                        attrs: messageUpdateAttrs
                    }
                ]
            });
            return parseNewsletterFetchMessages(result, jid);
        },
        subscribeNewsletterUpdates: async (jid) => {
            assertNewsletterJid(jid);
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'set',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [{ tag: 'live_updates', attrs: {}, content: [] }]
            });
            const liveUpdatesNode = getBinaryNodeChild(result, 'live_updates');
            const duration = liveUpdatesNode?.attrs?.duration;
            return duration ? { duration: duration } : null;
        },
        newsletterAdminCount: async (jid) => {
            const response = await executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.ADMIN_COUNT, XWAPaths.xwa2_newsletter_admin_count);
            return response.admin_count;
        },
        newsletterChangeOwner: async (jid, newOwnerJid) => {
            await executeWMexQuery({ newsletter_id: assertNewsletterJid(jid), user_id: newOwnerJid }, QueryIds.CHANGE_OWNER, XWAPaths.xwa2_newsletter_change_owner);
        },
        newsletterDemote: async (jid, userJid) => {
            await executeWMexQuery({ newsletter_id: assertNewsletterJid(jid), user_id: userJid }, QueryIds.DEMOTE, XWAPaths.xwa2_newsletter_demote);
        },
        newsletterSubscribed: async () => {
            return executeWMexQuery({}, QueryIds.SUBSCRIBED, XWAPaths.xwa2_newsletter_subscribed);
        },
        newsletterAdminCapabilities: async (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.ADMIN_CAPABILITIES, XWAPaths.xwa2_newsletter_admin_capabilities);
        },
        newsletterAdminInfo: async (jid) => {
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.ADMIN_INFO, XWAPaths.xwa2_newsletter_admin_info);
        },
        // Tandai pesan channel sudah dilihat (view count).
        // Path MEX xwa2_newsletter_view ada di XWAPaths, tapi query_id
        // aslinya belum tercapture — tidak dikarang di sini. Jalur:
        // - { queryId } dari capture pengguna -> MEX xwa2_newsletter_view
        // - default: iq xmlns='newsletter' + <view message_id> mengikuti
        //   pola subscribeNewsletterUpdates/newsletterFetchMessages dan
        //   bentuk notifikasi 'view' yang diterima messages-recv.
        //   EKSPERIMENTAL: penerimaan server belum terverifikasi WA asli.
        // - { dryRun: true } -> kembalikan node tanpa mengirim.
        newsletterMarkViewed: async (jid, serverIds, options = {}) => {
            assertNewsletterJid(jid);
            const ids = (Array.isArray(serverIds) ? serverIds : [serverIds])
                .map(id => toNewsletterServerId(id, 'serverId'));
            if (!ids.length) throw new Boom('serverIds wajib diisi', { statusCode: 400 });
            if (options.queryId) {
                return executeWMexQuery(
                    { newsletter_id: jid, message_ids: ids },
                    options.queryId,
                    XWAPaths.xwa2_newsletter_view
                );
            }
            const node = buildNewsletterMarkViewedNode(jid, ids, generateMessageTag());
            if (options.dryRun) return node;
            return query(node);
        },
        newsletterDelete: async (jid) => {
            await executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.DELETE, XWAPaths.xwa2_newsletter_delete_v2);
        }
    };
};
//# sourceMappingURL=newsletter.js.map