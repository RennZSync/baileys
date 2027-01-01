import { Boom } from '@hapi/boom';
import { QueryIds, XWAPaths } from '../Types/index.js';
import { generateProfilePicture } from '../Utils/messages-media.js';
import { generateMessageIDV2 } from '../Utils/generics.js';
import { getBinaryNodeChild } from '../WABinary/index.js';
import { proto } from '../../WAProto/index.js';
import { isJidNewsletter } from '../WABinary/jid-utils.js';
import { makeNewsletterForwardContent, toNewsletterServerId } from '../Utils/newsletter-status.js';
import { makeGroupsSocket } from './groups.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
export const normalizeNewsletterSubscriberCount = (value) => {
    const count = typeof value === 'string' ? Number(value.replace(/[^0-9]/g, '')) : Number(value);
    return Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
};
const parseNewsletterCreateResponse = (response) => {
    if (!response?.id) {
        throw new Boom('Failed to create newsletter, the response has no id', { statusCode: 400, data: response });
    }
    const { id, thread_metadata: thread = {}, viewer_metadata: viewer = {} } = response;
    const text = v => (typeof v === 'string' ? v : v?.text);
    return {
        id: id,
        owner: undefined,
        name: text(thread.name),
        creation_time: thread.creation_time != null ? parseInt(thread.creation_time, 10) : undefined,
        description: text(thread.description),
        invite: thread.invite,
        subscribers: normalizeNewsletterSubscriberCount(thread.subscribers_count ?? thread.subscribers),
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
        const thread = result.thread_metadata || {};
        return {
            ...result,
            subscribers: normalizeNewsletterSubscriberCount(result.subscribers ?? result.subscribers_count ?? thread.subscribers_count ?? thread.subscribers)
        };
    }
    if ('result' in result && typeof result.result === 'object' && result.result !== null && 'id' in result.result) {
        return parseNewsletterMetadata(result.result);
    }
    return null;
};
export const buildNewsletterMarkViewedNode = (jid, serverIds, tag) => {
    assertNewsletterJid(jid);
    const ids = (Array.isArray(serverIds) ? serverIds : [serverIds])
        .map(id => toNewsletterServerId(id, 'serverId'));
    if (!ids.length) throw new Boom('serverIds wajib diisi', { statusCode: 400 });
    return {
        tag: 'receipt',
        attrs: { id: tag, type: 'view', to: jid },
        content: [{
            tag: 'list',
            attrs: {},
            content: ids.map(id => ({ tag: 'item', attrs: { server_id: id }, content: [] }))
        }]
    };
};

export const parseNewsletterFetchMessages = (result, jid) => {
    const out = [];
    const seen = new Set();
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 6 || out.length >= 100) return;
        if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
        const attrs = node.attrs || {};
        const serverId = attrs.server_id || attrs.message_id;
        if (node.tag === 'message' && serverId && !seen.has(String(serverId))) {
            seen.add(String(serverId));
            let message;
            const children = Array.isArray(node.content) ? node.content : [];
            const plain = children.find(c => c?.tag === 'plaintext');
            if (plain?.content) {
                try { message = proto.Message.decode(Buffer.from(plain.content)).toJSON(); } catch {}
            }
            const viewsNode = children.find(c => c?.tag === 'views_count');
            const reactionsNode = children.find(c => c?.tag === 'reactions');
            out.push({
                serverId: String(serverId),
                key: { remoteJid: jid, id: attrs.id || String(serverId), fromMe: attrs.from_me === 'true', server_id: String(serverId) },
                message,
                type: attrs.type,
                messageTimestamp: attrs.t ? Number(attrs.t) : undefined,
                views: viewsNode?.attrs?.count ? Number(viewsNode.attrs.count) : (attrs.views ? Number(attrs.views) : undefined),
                reactions: Array.isArray(reactionsNode?.content)
                    ? reactionsNode.content.map(r => ({ code: r.attrs?.code, count: Number(r.attrs?.count) || 0 }))
                    : undefined,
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
    const newsletterFetchMessages = async (jid, count = 20, since, after, options = {}) => {
        assertNewsletterJid(jid);
        options = options && typeof options === 'object' ? options : {};
        if (count && typeof count === 'object') {
            options = count;
            count = options.count ?? 20;
            since = options.since;
            after = options.after;
        }
        const mode = options.mode || (since || after ? 'updates' : 'messages');
        const n = String(Math.max(1, Math.min(100, Number(count) || 20)));
        let node;
        if (mode === 'updates') {
            const attrs = { count: n };
            if (typeof since === 'number') attrs.since = since.toString();
            if (after) attrs.after = after.toString();
            node = {
                tag: 'iq',
                attrs: { id: generateMessageTag(), type: 'get', xmlns: 'newsletter', to: jid },
                content: [{ tag: 'message_updates', attrs }]
            };
        } else {
            const attrs = { type: 'jid', jid, count: n };
            const before = options.before || after;
            if (before) attrs.before = before.toString();
            node = {
                tag: 'iq',
                attrs: { id: generateMessageTag(), type: 'get', xmlns: 'newsletter', to: 's.whatsapp.net' },
                content: [{ tag: 'messages', attrs }]
            };
        }
        let result = null;
        let error;
        try {
            result = await query(node, options.timeoutMs) ?? null;
        } catch (e) {
            error = e?.message || String(e);
        }
        const messages = parseNewsletterFetchMessages(result, jid) || [];
        if (options.raw) return { raw: result ?? null, messages, mode, timedOut: !result && !error, ...(error ? { error } : {}) };
        return messages;
    };
    const newsletterFetchMessageUpdates = async (jid, count = 20, since, after, options = {}) => {
        return newsletterFetchMessages(jid, count, since, after, { ...options, mode: 'updates' });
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
                fetch_full_image: options.fetchFullImage ?? true,
                fetch_viewer_metadata: options.fetchViewerMetadata ?? true,
                ...(options.fetchPinnedMessages !== undefined ? { fetch_pinned_messages: options.fetchPinnedMessages } : {}),
                ...(options.fetchStatusMetadata !== undefined ? { fetch_status_metadata: options.fetchStatusMetadata } : {}),
                ...(options.fetchWamoSub !== undefined ? { fetch_wamo_sub: options.fetchWamoSub } : {}),
                input: {
                    key,
                    type: inputType,
                    ...(options.viewRole ? { view_role: String(options.viewRole).toUpperCase() } : {})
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
            const result = await query({
                tag: 'message',
                attrs: {
                    to: assertNewsletterJid(jid),
                    ...(reaction ? {} : { edit: '7' }),
                    type: 'reaction',
                    server_id: toNewsletterServerId(serverId, 'serverId'),
                    id: generateMessageIDV2(sock.authState?.creds?.me?.id)
                },
                content: [
                    {
                        tag: 'reaction',
                        attrs: reaction ? { code: reaction } : {}
                    }
                ]
            });
            if (result?.attrs?.error) {
                throw new Boom('Server rejected the newsletter reaction', {
                    statusCode: Number(result.attrs.error) || 502,
                    data: result
                });
            }
        },
        newsletterFetchMessages,
        newsletterFetchMessageUpdates,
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
        // { queryId } -> MEX, { dryRun: true } -> node saja.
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
        newsletterPinMessages: async (jid, serverIds) => {
            const ids = (Array.isArray(serverIds) ? serverIds : [serverIds]).map(id => toNewsletterServerId(id, 'serverId'));
            if (!ids.length) throw new Boom('serverIds wajib diisi', { statusCode: 400 });
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid), input: { message_ids: ids } }, QueryIds.PIN_MESSAGES, XWAPaths.xwa2_newsletter_pin_messages);
        },
        newsletterUnpinMessages: async (jid, serverIds) => {
            const ids = (Array.isArray(serverIds) ? serverIds : [serverIds]).map(id => toNewsletterServerId(id, 'serverId'));
            if (!ids.length) throw new Boom('serverIds wajib diisi', { statusCode: 400 });
            return executeWMexQuery({ newsletter_id: assertNewsletterJid(jid), input: { message_ids: ids } }, QueryIds.UNPIN_MESSAGES, XWAPaths.xwa2_newsletter_unpin_messages);
        },
        newsletterFollowers: async (jid, options = {}) => {
            const count = Math.max(1, Math.min(500, Number(options.count) || 100));
            const response = await executeWMexQuery({ input: { newsletter_id: assertNewsletterJid(jid), count } }, QueryIds.FOLLOWERS, XWAPaths.xwa2_newsletter_followers);
            if (options.raw) return response;
            return (response?.followers?.edges ?? []).map(edge => ({
                id: edge?.node?.id,
                phoneNumber: edge?.node?.pn,
                displayName: edge?.node?.display_name,
                username: edge?.node?.username_info?.username,
                role: edge?.role,
                followTime: edge?.follow_time
            }));
        },
        forwardNewsletterMessage: async function (jid, newsletterJid, serverMessageId, options = {}) {
            assertNewsletterJid(newsletterJid);
            const relayMessage = this?.relayMessage;
            if (typeof relayMessage !== 'function') {
                throw new Boom('forwardNewsletterMessage must be called on the full socket, conn.forwardNewsletterMessage(...)', { statusCode: 400 });
            }
            const serverId = toNewsletterServerId(serverMessageId, 'serverMessageId');
            let message = options.message;
            if (!message && !options.text) {
                const fetchCount = Math.max(1, Math.min(100, Number(options.fetchCount) || 50));
                const msgs = await newsletterFetchMessages(newsletterJid, fetchCount);
                const found = (msgs || []).find(m => String(m.serverId) === serverId);
                if (!found) {
                    throw new Boom(`Newsletter message ${serverId} not found in the last ${fetchCount} fetched messages; raise options.fetchCount or pass options.text/message`, { statusCode: 404, data: { newsletterJid, serverMessageId: serverId } });
                }
                if (!found.message || !Object.keys(found.message).length) {
                    throw new Boom(`Newsletter message ${serverId} fetched without content, edited messages can do this; pass options.text/message explicitly`, { statusCode: 422, data: { newsletterJid, serverMessageId: serverId } });
                }
                message = found.message;
            }
            let newsletterName = options.newsletterName;
            if (!newsletterName && typeof this?.newsletterMetadata === 'function') {
                try {
                    const meta = await this.newsletterMetadata('jid', newsletterJid);
                    const name = meta?.thread_metadata?.name ?? meta?.name;
                    newsletterName = typeof name === 'string' ? name : name?.text;
                } catch {}
            }
            const content = makeNewsletterForwardContent({
                message,
                text: options.text,
                newsletterJid,
                serverMessageId: serverId,
                newsletterName,
                forwardingScore: options.forwardingScore
            });
            return relayMessage(jid, content, options.relayOptions || {});
        },
        newsletterDelete: async (jid) => {
            await executeWMexQuery({ newsletter_id: assertNewsletterJid(jid) }, QueryIds.DELETE, XWAPaths.xwa2_newsletter_delete_v2);
        }
    };
};
//# sourceMappingURL=newsletter.js.map