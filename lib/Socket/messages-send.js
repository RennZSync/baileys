import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { DEFAULT_CACHE_TTLS, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { aggregateMessageKeysNotFromMe, assertMediaContent, assertMeId, bindWaitForEvent, decryptMediaRetryData, DEF_MEDIA_HOST, encodeNewsletterMessage, encodeSignedDeviceIdentity, encodeWAMessage, encryptMediaRetryRequest, extractDeviceJids, generateMessageIDV2, generateParticipantHashV2, generateWAMessage, generateWAMessageContent, generateWAMessageFromContent, getStatusCodeForMediaRetry, getUrlFromDirectPath, getWAUploadToServer, MessageRetryManager, normalizeMessageContent, parseAndInjectE2ESessions, prepareWAMessageMedia, downloadMediaMessage, unixTimestampSeconds } from '../Utils/index.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { makeKeyedMutex, makeMutex } from '../Utils/make-mutex.js';
import { buildRichMenuMessage } from '../Utils/rich-menu.js';
import { sendA2UIWidget, sendA2UIWithAudio, sendA2UIFooterAudio } from '../Utils/a2ui.js';
import { shareHistoryMessage } from '../Utils/group-history.js';
import { clearSentMessageRecipients, recordSentMessageRecipients } from '../Utils/retry-authz.js';
import { sendGroupStatus } from '../Utils/wa-group-status.js';
import { getWaRegionFeatures, sendRegionPaymentInvite, sendStatusPixKey } from '../Utils/wa-region.js';
import { sendNewsletterMessage, sendNewsletterText, sendNewsletterMedia } from '../Utils/wa-newsletter.js';
import { sendStickerPack, requestMediaReupload, joinGroupViaLink, createBroadcastListStore, sendBroadcastList, uploadNewsletterMedia, downloadNewsletterMedia, downloadNewsletterMediaStream, createHistorySyncSink, onHistorySync, decodeMexArgo, parseMexResult, createAbPropsCatalogue, parseAbPropsNode, buildAbPropsIq } from '../Utils/wa-plus.js';
import { getMessageReportingToken, shouldIncludeReportingToken } from '../Utils/reporting-utils.js';
import { buildMergedTcTokenIndexWrite, isTcTokenExpired, resolveIssuanceJid, resolveTcTokenJid, shouldSendNewTcToken, storeTcTokensFromIqResult } from '../Utils/tc-token-utils.js';
import { areJidsSameUser, getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isJidBot, isJidGroup, isJidMetaAI, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, PSA_WID, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { buildScheduledMsgMetaNode, encodeScheduledMessage, SCHEDULED_MSG_WINDOW } from '../Features/scheduled.js';
import { getChatThemeExamples, isChatThemeExample, prepareChatThemeMessages } from '../Utils/chat-theme.js';
import { prepareAudioStickerMessage } from '../AudioSticker/index.js';
import { scheduleStatus, unscheduleStatus, listScheduledStatuses } from '../Utils/wa-beta.js';
import { sendStatus, sendChannelStatusReshare } from '../Utils/wa-features.js';
import { getBizNodeForMessage, makeCatalogMessageContent, patchInteractiveMessageForDevice } from '../Features/interactive.js';
import { makeNewsletterSocket } from './newsletter.js';
import { commitSenderKeyDelivery, pickSenderKeyRecipients, senderKeyResetSummary, trimSenderKeyMap } from '../Signal/sender-key-memory.js';
export const buildMemberLabelMessage = (jid, memberLabel, options = {}) => {
    if (!isJidGroup(jid)) {
        throw new Boom('a member label belongs to a group, so jid must be a group jid', { statusCode: 400, data: { jid } });
    }
    const label = memberLabel === undefined || memberLabel === null ? '' : String(memberLabel).slice(0, 30);
    const showAdminBadge = typeof options.showAdminBadge === 'boolean' ? options.showAdminBadge : undefined;
    const memberLabelPayload = {
        label,
        labelTimestamp: unixTimestampSeconds()
    };
    if (showAdminBadge !== undefined) {
        memberLabelPayload.showAdminBadge = showAdminBadge;
    }
    return {
        label,
        showAdminBadge,
        content: {
            protocolMessage: {
                type: proto.Message.ProtocolMessage.Type.GROUP_MEMBER_LABEL_CHANGE,
                memberLabel: memberLabelPayload
            }
        },
        node: {
            tag: 'meta',
            attrs: {
                tag_reason: label ? 'user_update' : 'user_delete',
                appdata: 'member_tag'
            },
            content: undefined
        }
    };
};
export const makeMessagesSocket = (config) => {
    const { logger, linkPreviewImageThumbnailWidth, generateHighQualityLinkPreview, options: httpRequestOptions, patchMessageBeforeSending, cachedGroupMetadata, enableRecentMessageCache, maxMsgRetryCount } = config;
    const sock = makeNewsletterSocket(config);
    const { ev, authState, messageMutex, signalRepository, upsertMessage, query, fetchPrivacySettings, sendNode, groupMetadata, groupToggleEphemeral, registerSocketEndHandler } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    /**
     * Set of tctoken storage JIDs with a fire-and-forget `issuePrivacyTokens` IQ in flight.
     * Prevents duplicate IQs from rapid back-to-back sends before `senderTimestamp` persists.
     * Entries are always removed in `.finally()`, so the set is bounded by concurrency.
     */
    const inFlightTcTokenIssuance = new Set();
    const userDevicesCache = config.userDevicesCache ||
        new NodeCache({
            stdTTL: DEFAULT_CACHE_TTLS.USER_DEVICES, // 5 minutes
            useClones: false
        });
    /** Serializes writes to userDevicesCache across USync refresh and device-notification handling. */
    const devicesMutex = makeMutex();
    // Initialize message retry manager if enabled
    const messageRetryManager = enableRecentMessageCache ? new MessageRetryManager(logger, maxMsgRetryCount) : null;
    // Prevent race conditions in Signal session encryption by user
    const encryptionMutex = makeKeyedMutex();
    let mediaConn;
    /** Per-socket media host; updated whenever media_conn is fetched. Defaults to the public WhatsApp host. */
    let mediaHost = DEF_MEDIA_HOST;
    const refreshMediaConn = async (forceGet = false) => {
        const media = await mediaConn;
        if (!media || forceGet || new Date().getTime() - media.fetchDate.getTime() > media.ttl * 1000) {
            mediaConn = (async () => {
                const result = await query({
                    tag: 'iq',
                    attrs: {
                        type: 'set',
                        xmlns: 'w:m',
                        to: S_WHATSAPP_NET
                    },
                    content: [{ tag: 'media_conn', attrs: {} }]
                });
                const mediaConnNode = getBinaryNodeChild(result, 'media_conn');
                // TODO: explore full length of data that whatsapp provides
                const node = {
                    hosts: getBinaryNodeChildren(mediaConnNode, 'host').map(({ attrs }) => ({
                        hostname: attrs.hostname,
                        maxContentLengthBytes: +attrs.maxContentLengthBytes
                    })),
                    auth: mediaConnNode.attrs.auth,
                    ttl: +mediaConnNode.attrs.ttl,
                    fetchDate: new Date()
                };
                logger.debug('fetched media conn');
                if (node.hosts[0]) {
                    mediaHost = node.hosts[0].hostname;
                }
                return node;
            })();
        }
        return mediaConn;
    };
    /**
     * generic send receipt function
     * used for receipts of phone call, read, delivery etc.
     * */
    const sendReceipt = async (jid, participant, messageIds, type) => {
        if (!messageIds || messageIds.length === 0) {
            throw new Boom('missing ids in receipt');
        }
        const node = {
            tag: 'receipt',
            attrs: {
                id: messageIds[0]
            }
        };
        const isReadReceipt = type === 'read' || type === 'read-self';
        if (isReadReceipt) {
            node.attrs.t = unixTimestampSeconds().toString();
        }
        if (type === 'sender' && (isPnUser(jid) || isLidUser(jid))) {
            node.attrs.recipient = jid;
            node.attrs.to = participant;
        }
        else {
            node.attrs.to = jid;
            if (participant) {
                node.attrs.participant = participant;
            }
        }
        if (type) {
            node.attrs.type = type;
        }
        const remainingMessageIds = messageIds.slice(1);
        if (remainingMessageIds.length) {
            node.content = [
                {
                    tag: 'list',
                    attrs: {},
                    content: remainingMessageIds.map(id => ({
                        tag: 'item',
                        attrs: { id }
                    }))
                }
            ];
        }
        logger.debug({ attrs: node.attrs, messageIds }, 'sending receipt for messages');
        await sendNode(node);
    };
    /** Correctly bulk send receipts to multiple chats, participants */
    const sendReceipts = async (keys, type) => {
        const recps = aggregateMessageKeysNotFromMe(keys);
        for (const { jid, participant, messageIds } of recps) {
            await sendReceipt(jid, participant, messageIds, type);
        }
    };
    /** Bulk read messages. Keys can be from different chats & participants */
    const readMessages = async (keys) => {
        const privacySettings = await fetchPrivacySettings();
        // based on privacy settings, we have to change the read type
        const readType = privacySettings.readreceipts === 'all' ? 'read' : 'read-self';
        await sendReceipts(keys, readType);
    };
    /** Fetch all the devices we've to send a message to */
    const getUSyncDevices = async (jids, useCache, ignoreZeroDevices) => {
        const deviceResults = [];
        if (!useCache) {
            logger.debug('not using cache for devices');
        }
        const toFetch = [];
        const jidsWithUser = jids
            .map(jid => {
            const decoded = jidDecode(jid);
            const user = decoded?.user;
            const device = decoded?.device;
            const isExplicitDevice = typeof device === 'number' && device >= 0;
            if (isExplicitDevice && user) {
                deviceResults.push({
                    user,
                    device,
                    jid
                });
                return null;
            }
            jid = jidNormalizedUser(jid);
            return { jid, user };
        })
            .filter(jid => jid !== null);
        let mgetDevices;
        if (useCache && userDevicesCache.mget) {
            const usersToFetch = jidsWithUser.map(j => j?.user).filter(Boolean);
            mgetDevices = await userDevicesCache.mget(usersToFetch);
        }
        for (const { jid, user } of jidsWithUser) {
            if (useCache) {
                const devices = mgetDevices?.[user] ||
                    (userDevicesCache.mget ? undefined : (await userDevicesCache.get(user)));
                if (devices) {
                    const devicesWithJid = devices.map(d => ({
                        ...d,
                        jid: jidEncode(d.user, d.server, d.device)
                    }));
                    deviceResults.push(...devicesWithJid);
                    logger.trace({ user }, 'using cache for devices');
                }
                else {
                    toFetch.push(jid);
                }
            }
            else {
                toFetch.push(jid);
            }
        }
        if (!toFetch.length) {
            return deviceResults;
        }
        const requestedLidUsers = new Set();
        for (const jid of toFetch) {
            if (isLidUser(jid) || isHostedLidUser(jid)) {
                const user = jidDecode(jid)?.user;
                if (user)
                    requestedLidUsers.add(user);
            }
        }
        const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
        for (const jid of toFetch) {
            query.withUser(new USyncUser().withId(jid)); // todo: investigate - the idea here is that <user> should have an inline lid field with the lid being the pn equivalent
        }
        const result = await sock.executeUSyncQuery(query);
        if (result) {
            // TODO: LID MAP this stuff (lid protocol will now return lid with devices)
            const lidResults = result.list.filter(a => !!a.lid);
            if (lidResults.length > 0) {
                logger.trace('Storing LID maps from device call');
                await signalRepository.lidMapping.storeLIDPNMappings(lidResults.map(a => ({ lid: a.lid, pn: a.id })));
                // Force-refresh sessions for newly mapped LIDs to align identity addressing
                try {
                    const lids = lidResults.map(a => a.lid);
                    if (lids.length) {
                        await assertSessions(lids, true);
                    }
                }
                catch (e) {
                    logger.warn({ e, count: lidResults.length }, 'failed to assert sessions for newly mapped LIDs');
                }
            }
            const extracted = extractDeviceJids(result?.list, authState.creds.me.id, authState.creds.me.lid, ignoreZeroDevices);
            const deviceMap = {};
            for (const item of extracted) {
                deviceMap[item.user] = deviceMap[item.user] || [];
                deviceMap[item.user]?.push(item);
            }
            // Process each user's devices as a group for bulk LID migration
            for (const [user, userDevices] of Object.entries(deviceMap)) {
                const isLidUser = requestedLidUsers.has(user);
                // Process all devices for this user
                for (const item of userDevices) {
                    const finalJid = isLidUser
                        ? jidEncode(user, item.server, item.device)
                        : jidEncode(item.user, item.server, item.device);
                    deviceResults.push({
                        ...item,
                        jid: finalJid
                    });
                    logger.debug({
                        user: item.user,
                        device: item.device,
                        finalJid,
                        usedLid: isLidUser
                    }, 'Processed device with LID priority');
                }
            }
            await devicesMutex.mutex(async () => {
                if (userDevicesCache.mset) {
                    // if the cache supports mset, we can set all devices in one go
                    await userDevicesCache.mset(Object.entries(deviceMap).map(([key, value]) => ({ key, value })));
                }
                else {
                    for (const key in deviceMap) {
                        if (deviceMap[key])
                            await userDevicesCache.set(key, deviceMap[key]);
                    }
                }
            });
            const userDeviceUpdates = {};
            for (const [userId, devices] of Object.entries(deviceMap)) {
                if (devices && devices.length > 0) {
                    userDeviceUpdates[userId] = devices.map(d => d.device?.toString() || '0');
                }
            }
            if (Object.keys(userDeviceUpdates).length > 0) {
                try {
                    await authState.keys.set({ 'device-list': userDeviceUpdates });
                    logger.debug({ userCount: Object.keys(userDeviceUpdates).length }, 'stored user device lists for bulk migration');
                }
                catch (error) {
                    logger.warn({ error }, 'failed to store user device lists');
                }
            }
        }
        return deviceResults;
    };
    const updateMemberLabel = async (jid, memberLabel, options = {}) => {
        const { showAdminBadge, additionalNodes, ...sendOptions } = options;
        const { label, showAdminBadge: appliedShowAdminBadge, content, node } = buildMemberLabelMessage(jid, memberLabel, { showAdminBadge });
        const messageId = await relayMessage(jid, content, {
            ...sendOptions,
            additionalNodes: [node, ...(additionalNodes ?? [])]
        });
        return { jid, label, showAdminBadge: appliedShowAdminBadge ?? null, messageId };
    };

    const removeMemberLabel = (jid, options = {}) => updateMemberLabel(jid, '', options);
    const assertSessions = async (jids, force) => {
        let didFetchNewSession = false;
        const uniqueJids = [...new Set(jids)];
        const jidsRequiringFetch = [];
        logger.debug({ jids }, 'assertSessions call with jids');
        for (const jid of uniqueJids) {
            if (!force) {
                const sessionValidation = await signalRepository.validateSession(jid);
                if (sessionValidation.exists) {
                    continue;
                }
            }
            jidsRequiringFetch.push(jid);
        }
        if (jidsRequiringFetch.length) {
            // LID if mapped, otherwise original
            const wireJids = [
                ...jidsRequiringFetch.filter(jid => !!isLidUser(jid) || !!isHostedLidUser(jid)),
                ...((await signalRepository.lidMapping.getLIDsForPNs(jidsRequiringFetch.filter(jid => !!isPnUser(jid) || !!isHostedPnUser(jid)))) || []).map(a => a.lid)
            ];
            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            const result = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'encrypt',
                    type: 'get',
                    to: S_WHATSAPP_NET
                },
                content: [
                    {
                        tag: 'key',
                        attrs: {},
                        content: wireJids.map(jid => {
                            const attrs = { jid };
                            if (force)
                                attrs.reason = 'identity';
                            return { tag: 'user', attrs };
                        })
                    }
                ]
            });
            await parseAndInjectE2ESessions(result, signalRepository);
            didFetchNewSession = true;
        }
        return didFetchNewSession;
    };
    const sendPeerDataOperationMessage = async (pdoMessage) => {
        //TODO: for later, abstract the logic to send a Peer Message instead of just PDO - useful for App State Key Resync with phone
        if (!authState.creds.me?.id) {
            throw new Boom('Not authenticated');
        }
        const protocolMessage = {
            protocolMessage: {
                peerDataOperationRequestMessage: pdoMessage,
                type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE
            }
        };
        const meJid = jidNormalizedUser(authState.creds.me.id);
        const msgId = await relayMessage(meJid, protocolMessage, {
            additionalAttributes: {
                category: 'peer',
                push_priority: 'high_force'
            },
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: { appdata: 'default' }
                }
            ]
        });
        return msgId;
    };
    const createParticipantNodes = async (recipientJids, message, extraAttrs, dsmMessage, patchInteractive = false) => {
        if (!recipientJids.length) {
            return { nodes: [], shouldIncludeDeviceIdentity: false };
        }
        const patched = await patchMessageBeforeSending(message, recipientJids);
        const perRecipient = Array.isArray(patched);
        const patchedMessages = perRecipient
            ? patched
            : recipientJids.map(jid => ({ recipientJid: jid, message: patched }));
        let shouldIncludeDeviceIdentity = false;
        const meId = authState.creds.me.id;
        const meLid = authState.creds.me?.lid;
        const meLidUser = meLid ? jidDecode(meLid)?.user : null;
        const encryptionPromises = patchedMessages.map(async ({ recipientJid: jid, message: patchedMessage }) => {
            try {
                if (!jid)
                    return null;
                let msgToEncrypt = patchedMessage;
                if (dsmMessage) {
                    const { user: targetUser } = jidDecode(jid);
                    const { user: ownPnUser } = jidDecode(meId);
                    const ownLidUser = meLidUser;
                    const isOwnUser = targetUser === ownPnUser || (ownLidUser && targetUser === ownLidUser);
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isOwnUser && !isExactSenderDevice) {
                        msgToEncrypt = dsmMessage;
                        logger.debug({ jid, targetUser }, 'Using DSM for own device');
                    }
                }
                if (patchInteractive && !perRecipient) {
                    msgToEncrypt = patchInteractiveMessageForDevice(msgToEncrypt, jid);
                }
                const bytes = encodeWAMessage(msgToEncrypt);
                const mutexKey = jid;
                const node = await encryptionMutex.mutex(mutexKey, async () => {
                    const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: bytes });
                    if (type === 'pkmsg') {
                        shouldIncludeDeviceIdentity = true;
                    }
                    return {
                        tag: 'to',
                        attrs: { jid },
                        content: [
                            {
                                tag: 'enc',
                                attrs: { v: '2', type, ...(extraAttrs || {}) },
                                content: ciphertext
                            }
                        ]
                    };
                });
                return node;
            }
            catch (err) {
                logger.error({ jid, err }, 'Failed to encrypt for recipient');
                return null;
            }
        });
        const nodes = (await Promise.all(encryptionPromises)).filter(node => node !== null);
        if (recipientJids.length > 0 && nodes.length === 0) {
            throw new Boom('All encryptions failed', { statusCode: 500 });
        }
        return { nodes, shouldIncludeDeviceIdentity };
    };
    const relayMessageCore = async (jid, message, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, statusJidList, recipientFilter, nativeFlowName }) => {
        const meId = assertMeId(authState.creds);
        const meLid = authState.creds.me?.lid;
        const isRetryResend = Boolean(participant?.jid);
        let shouldIncludeDeviceIdentity = isRetryResend;
        const statusJid = 'status@broadcast';
        const { user, server } = jidDecode(jid);
        const isGroup = server === 'g.us';
        const isStatus = jid === statusJid;
        const isLid = server === 'lid';
        const isNewsletter = server === 'newsletter';
        const isGroupOrStatus = isGroup || isStatus;
        const finalJid = jid;
        msgId = msgId || generateMessageIDV2(meId);
        useUserDevicesCache = useUserDevicesCache !== false;
        useCachedGroupMetadata = useCachedGroupMetadata !== false && !isStatus;
        const participants = [];
        const destinationJid = !isStatus ? finalJid : statusJid;
        const binaryNodeContent = [];
        const devices = [];
        let reportingMessage;
        const meMsg = {
            deviceSentMessage: {
                destinationJid,
                message
            },
            messageContextInfo: message.messageContextInfo
        };
        const extraAttrs = {};
        if (participant) {
            if (!isGroup && !isStatus) {
                additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
            }
            const { user, device } = jidDecode(participant.jid);
            devices.push({
                user,
                device,
                jid: participant.jid
            });
        }
        await authState.keys.transaction(async () => {
            const mediaType = getMediaType(message);
            if (mediaType) {
                extraAttrs['mediatype'] = mediaType;
            }
            if (isNewsletter) {
                const patched = patchMessageBeforeSending ? await patchMessageBeforeSending(message, []) : message;
                const bytes = encodeNewsletterMessage(patched);
                binaryNodeContent.push({
                    tag: 'plaintext',
                    attrs: mediaType ? { mediatype: mediaType } : {},
                    content: bytes
                });
                const stanza = {
                    tag: 'message',
                    attrs: {
                        to: jid,
                        id: msgId,
                        type: mediaType ? 'media' : getMessageType(message),
                        ...(additionalAttributes || {})
                    },
                    content: binaryNodeContent
                };
                logger.debug({ msgId }, `sending newsletter message to ${jid}`);
                await sendNode(stanza);
                return;
            }
            if (normalizeMessageContent(message)?.pinInChatMessage || normalizeMessageContent(message)?.reactionMessage) {
                extraAttrs['decrypt-fail'] = 'hide'; // todo: expand for reactions and other types
            }
            if (isGroupOrStatus && !isRetryResend) {
                const [groupData, senderKeyMap] = await Promise.all([
                    (async () => {
                        let groupData = useCachedGroupMetadata && cachedGroupMetadata ? await cachedGroupMetadata(jid) : undefined; // todo: should we rely on the cache specially if the cache is outdated and the metadata has new fields?
                        if (groupData && Array.isArray(groupData?.participants)) {
                            logger.trace({ jid, participants: groupData.participants.length }, 'using cached group metadata');
                        }
                        else if (!isStatus) {
                            groupData = await groupMetadata(jid); // TODO: start storing group participant list + addr mode in Signal & stop relying on this
                        }
                        return groupData;
                    })(),
                    (async () => {
                        if (!participant && !isStatus) {
                            // what if sender memory is less accurate than the cached metadata
                            // on participant change in group, we should do sender memory manipulation
                            const result = await authState.keys.get('sender-key-memory', [jid]); // TODO: check out what if the sender key memory doesn't include the LID stuff now?
                            return result[jid] || {};
                        }
                        return {};
                    })()
                ]);
                const participantsList = groupData ? groupData.participants.map(p => p.id) : [];
                recordSentMessageRecipients(destinationJid, msgId, [
                    ...(groupData?.participants || []).flatMap(p => [p.id, p.lid, p.phoneNumber]),
                    ...(isStatus ? (statusJidList || []) : [])
                ]);
                if (groupData?.ephemeralDuration && groupData.ephemeralDuration > 0) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        expiration: groupData.ephemeralDuration.toString()
                    };
                }
                if (isStatus && statusJidList) {
                    const resolvedAudience = await Promise.all(statusJidList.map(async target => {
                        const normalized = jidNormalizedUser(target);
                        if (normalized?.endsWith('@s.whatsapp.net')) {
                            const lid = await getLIDForPN(normalized).catch(() => null);
                            if (lid)
                                return jidNormalizedUser(lid);
                        }
                        return normalized;
                    }));
                    participantsList.push(...new Set(resolvedAudience.filter(Boolean)));
                }
                const additionalDevices = await getUSyncDevices(participantsList, !!useUserDevicesCache, false);
                for (const device of additionalDevices) {
                    if (device.jid !== meId && device.jid !== meLid) {
                        devices.push(device);
                    }
                }
                if (isGroup) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        addressing_mode: groupData?.addressingMode || 'lid'
                    };
                }
                const patched = await patchMessageBeforeSending(message);
                if (Array.isArray(patched)) {
                    throw new Boom('Per-jid patching is not supported in groups');
                }
                const bytes = encodeWAMessage(patched);
                reportingMessage = patched;
                const groupAddressingMode = additionalAttributes?.['addressing_mode'] || groupData?.addressingMode || 'lid';
                const groupSenderIdentity = groupAddressingMode === 'lid' && meLid ? meLid : meId;
                const { ciphertext, senderKeyDistributionMessage } = await signalRepository.encryptGroupMessage({
                    group: destinationJid,
                    data: bytes,
                    meId: groupSenderIdentity
                });
                const senderKeyRecipients = pickSenderKeyRecipients(devices, senderKeyMap, {
                    force: !!participant,
                    skip: device => isHostedLidUser(device.jid) || isHostedPnUser(device.jid) || device.device === 99
                });
                if (senderKeyRecipients.length) {
                    logger.debug({ senderKeyJids: senderKeyRecipients }, 'sending new sender key');
                    const senderKeyMsg = {
                        senderKeyDistributionMessage: {
                            axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage,
                            groupId: destinationJid
                        }
                    };
                    await assertSessions(senderKeyRecipients);
                    const skdmExtraAttrs = !isStatus && extraAttrs['decrypt-fail'] ? { 'decrypt-fail': extraAttrs['decrypt-fail'] } : {};
                    const result = await createParticipantNodes(senderKeyRecipients, senderKeyMsg, skdmExtraAttrs);
                    commitSenderKeyDelivery(senderKeyMap, senderKeyRecipients, result.nodes);
                    shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || result.shouldIncludeDeviceIdentity;
                    participants.push(...result.nodes);
                }
                trimSenderKeyMap(senderKeyMap);
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: { v: '2', type: 'skmsg', ...extraAttrs },
                    content: ciphertext
                });
                await authState.keys.set({ 'sender-key-memory': { [jid]: senderKeyMap } });
            }
            else {
                // ADDRESSING CONSISTENCY: Match own identity to conversation context
                // TODO: investigate if this is true
                let ownId = meId;
                if (isLid && meLid) {
                    ownId = meLid;
                    logger.debug({ to: jid, ownId }, 'Using LID identity for @lid conversation');
                }
                else {
                    logger.debug({ to: jid, ownId }, 'Using PN identity for @s.whatsapp.net conversation');
                }
                const { user: ownUser } = jidDecode(ownId);
                if (!participant) {
                    const patchedForReporting = await patchMessageBeforeSending(message, [jid]);
                    reportingMessage = Array.isArray(patchedForReporting)
                        ? patchedForReporting.find(item => item.recipientJid === jid) || patchedForReporting[0]
                        : patchInteractiveMessageForDevice(patchedForReporting, jid);
                }
                if (!isRetryResend) {
                    const targetUserServer = isLid ? 'lid' : 's.whatsapp.net';
                    devices.push({
                        user,
                        device: 0,
                        jid: jidEncode(user, targetUserServer, 0) // rajeh, todo: this entire logic is convoluted and weird.
                    });
                    if (user !== ownUser) {
                        const ownUserServer = isLid ? 'lid' : 's.whatsapp.net';
                        const ownUserForAddressing = isLid && meLid ? jidDecode(meLid).user : jidDecode(meId).user;
                        devices.push({
                            user: ownUserForAddressing,
                            device: 0,
                            jid: jidEncode(ownUserForAddressing, ownUserServer, 0)
                        });
                    }
                    if (additionalAttributes?.['category'] !== 'peer') {
                        // Clear placeholders and enumerate actual devices
                        devices.length = 0;
                        // Use conversation-appropriate sender identity
                        const senderIdentity = isLid && meLid
                            ? jidEncode(jidDecode(meLid)?.user, 'lid', undefined)
                            : jidEncode(jidDecode(meId)?.user, 's.whatsapp.net', undefined);
                        // Enumerate devices for sender and target with consistent addressing
                        const sessionDevices = await getUSyncDevices([senderIdentity, jid], true, false);
                        devices.push(...sessionDevices);
                        logger.debug({
                            deviceCount: devices.length,
                            devices: devices.map(d => `${d.user}:${d.device}@${jidDecode(d.jid)?.server}`)
                        }, 'Device enumeration complete with unified addressing');
                    }
                }
                const allRecipients = [];
                const meRecipients = [];
                const otherRecipients = [];
                const { user: mePnUser } = jidDecode(meId);
                const { user: meLidUser } = meLid ? jidDecode(meLid) : { user: null };
                for (const { user, jid } of devices) {
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isExactSenderDevice) {
                        logger.debug({ jid, meId, meLid }, 'Skipping exact sender device (whatsmeow pattern)');
                        continue;
                    }
                    // Check if this is our device (could match either PN or LID user)
                    const isMe = user === mePnUser || user === meLidUser;
                    if (recipientFilter && !recipientFilter({ jid, isMe })) {
                        continue;
                    }
                    if (isMe) {
                        meRecipients.push(jid);
                    }
                    else {
                        otherRecipients.push(jid);
                    }
                    allRecipients.push(jid);
                }
                await assertSessions(allRecipients);
                const firstButtonName = normalizeMessageContent(message)?.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name;
                const patchInteractive = additionalAttributes?.['category'] !== 'peer'
                    && (!nativeFlowName || nativeFlowName === 'mixed')
                    && firstButtonName !== 'form_message';
                const [{ nodes: meNodes, shouldIncludeDeviceIdentity: s1 }, { nodes: otherNodes, shouldIncludeDeviceIdentity: s2 }] = await Promise.all([
                    // For own devices: use DSM if available (1:1 chats only)
                    createParticipantNodes(meRecipients, meMsg || message, extraAttrs, undefined, patchInteractive),
                    createParticipantNodes(otherRecipients, message, extraAttrs, meMsg, patchInteractive)
                ]);
                participants.push(...meNodes);
                participants.push(...otherNodes);
                if (meRecipients.length > 0 || otherRecipients.length > 0) {
                    extraAttrs['phash'] = generateParticipantHashV2([...meRecipients, ...otherRecipients]);
                }
                shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || s1 || s2;
            }
            if (isRetryResend) {
                const isParticipantLid = isLidUser(participant.jid);
                const isMe = areJidsSameUser(participant.jid, isParticipantLid ? meLid : meId);
                let messageToSend = message;
                if (isGroupOrStatus) {
                    let groupSenderIdentity;
                    if (meLid && (await signalRepository.hasSenderKey({ group: destinationJid, meId: meLid }))) {
                        groupSenderIdentity = meLid;
                    }
                    else if (await signalRepository.hasSenderKey({ group: destinationJid, meId })) {
                        groupSenderIdentity = meId;
                    }
                    if (groupSenderIdentity) {
                        try {
                            const skdm = await signalRepository.getSenderKeyDistributionMessage({
                                group: destinationJid,
                                meId: groupSenderIdentity
                            });
                            messageToSend = {
                                ...message,
                                senderKeyDistributionMessage: {
                                    groupId: destinationJid,
                                    axolotlSenderKeyDistributionMessage: skdm
                                }
                            };
                        }
                        catch (err) {
                            logger.warn({ err, jid: destinationJid }, 'failed to build SKDM for retry, sending without it');
                        }
                    }
                }
                const retryMessage = isMe
                    ? {
                        deviceSentMessage: {
                            destinationJid,
                            message: messageToSend
                        },
                        messageContextInfo: messageToSend.messageContextInfo
                    }
                    : messageToSend;
                const encodedMessageToSend = encodeWAMessage(isGroupOrStatus
                    ? retryMessage
                    : patchInteractiveMessageForDevice(retryMessage, participant.jid));
                const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                    data: encodedMessageToSend,
                    jid: participant.jid
                });
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: {
                        v: '2',
                        type,
                        count: participant.count.toString()
                    },
                    content: encryptedContent
                });
            }
            if (participants.length) {
                if (additionalAttributes?.['category'] === 'peer') {
                    const peerNode = participants[0]?.content?.[0];
                    if (peerNode) {
                        binaryNodeContent.push(peerNode); // push only enc
                    }
                }
                else {
                    binaryNodeContent.push({
                        tag: 'participants',
                        attrs: {},
                        content: participants
                    });
                }
            }
            const stanza = {
                tag: 'message',
                attrs: {
                    id: msgId,
                    to: destinationJid,
                    type: getMessageType(message),
                    ...(additionalAttributes || {})
                },
                content: binaryNodeContent
            };
            // if the participant to send to is explicitly specified (generally retry recp)
            // ensure the message is only sent to that person
            // if a retry receipt is sent to everyone -- it'll fail decryption for everyone else who received the msg
            if (participant) {
                if (isJidGroup(destinationJid)) {
                    stanza.attrs.to = destinationJid;
                    stanza.attrs.participant = participant.jid;
                }
                else if (areJidsSameUser(participant.jid, meId)) {
                    stanza.attrs.to = participant.jid;
                    stanza.attrs.recipient = destinationJid;
                }
                else {
                    stanza.attrs.to = participant.jid;
                }
            }
            else {
                stanza.attrs.to = destinationJid;
            }
            if (shouldIncludeDeviceIdentity) {
                ;
                stanza.content.push({
                    tag: 'device-identity',
                    attrs: {},
                    content: encodeSignedDeviceIdentity(authState.creds.account, true)
                });
                logger.debug({ jid }, 'adding device identity');
            }
            if (!isNewsletter &&
                !isRetryResend &&
                reportingMessage?.messageContextInfo?.messageSecret &&
                shouldIncludeReportingToken(reportingMessage)) {
                try {
                    const encoded = encodeWAMessage(reportingMessage);
                    const reportingKey = {
                        id: msgId,
                        fromMe: true,
                        remoteJid: destinationJid,
                        participant: participant?.jid
                    };
                    const reportingNode = await getMessageReportingToken(encoded, reportingMessage, reportingKey);
                    if (reportingNode) {
                        ;
                        stanza.content.push(reportingNode);
                        logger.trace({ jid }, 'added reporting token to message');
                    }
                }
                catch (error) {
                    logger.warn({ jid, trace: error?.stack }, 'failed to attach reporting token');
                }
            }
            // WA Web never attaches tctoken to peer (AppStateSync) messages — server rejects with 479
            const isPeerMessage = additionalAttributes?.['category'] === 'peer';
            const is1on1Send = !isGroup && !isRetryResend && !isStatus && !isNewsletter && !isPeerMessage;
            // Resolve destination to LID for tctoken storage — matches Signal session key pattern
            const tcTokenJid = is1on1Send ? await resolveTcTokenJid(destinationJid, getLIDForPN) : destinationJid;
            const contactTcTokenData = is1on1Send ? await authState.keys.get('tctoken', [tcTokenJid]) : {};
            const existingTokenEntry = contactTcTokenData[tcTokenJid];
            let tcTokenBuffer = existingTokenEntry?.token;
            // Treat expired tokens the same as missing — clear from cache
            if (tcTokenBuffer?.length && isTcTokenExpired(existingTokenEntry?.timestamp)) {
                logger.debug({ jid: destinationJid, timestamp: existingTokenEntry?.timestamp }, 'tctoken expired, clearing');
                tcTokenBuffer = undefined;
                // Preserve senderTimestamp so the fire-and-forget issuance dedupe survives cleanup.
                const cleared = existingTokenEntry?.senderTimestamp !== undefined
                    ? { token: Buffer.alloc(0), senderTimestamp: existingTokenEntry.senderTimestamp }
                    : null;
                try {
                    await authState.keys.set({ tctoken: { [tcTokenJid]: cleared } });
                }
                catch (err) {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'failed to persist tctoken expiry cleanup');
                }
            }
            if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {
                ;
                stanza.content.push({
                    tag: 'tctoken',
                    attrs: {},
                    content: tcTokenBuffer
                });
            }
            if (additionalNodes && additionalNodes.length > 0) {
                ;
                stanza.content.push(...additionalNodes);
            }
            logger.debug({ msgId }, `sending message to ${participants.length} devices`);
            await sendNode(stanza);
            // Fire-and-forget: issue our token to the contact AFTER message send.
            // WA Web skips protocol messages and PSA/bot contacts (TcTokenChatAction: isRegularUser)
            const isProtocolMsg = !!normalizeMessageContent(message)?.protocolMessage;
            const isBotOrPSA = destinationJid === PSA_WID || isJidBot(destinationJid) || isJidMetaAI(destinationJid);
            if (is1on1Send &&
                !isProtocolMsg &&
                !isBotOrPSA &&
                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {
                inFlightTcTokenIssuance.add(tcTokenJid);
                const issueTimestamp = unixTimestampSeconds();
                const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, getPNForLID)
                    .then(issueJid => issuePrivacyTokens([issueJid], issueTimestamp))
                    .then(async (result) => {
                    await storeTcTokensFromIqResult({
                        result,
                        fallbackJid: tcTokenJid,
                        keys: authState.keys,
                        getLIDForPN
                    });
                    const currentData = await authState.keys.get('tctoken', [tcTokenJid]);
                    const currentEntry = currentData[tcTokenJid];
                    const indexWrite = await buildMergedTcTokenIndexWrite(authState.keys, [tcTokenJid]);
                    await authState.keys.set({
                        tctoken: {
                            [tcTokenJid]: {
                                token: Buffer.alloc(0),
                                ...currentEntry,
                                senderTimestamp: issueTimestamp
                            },
                            ...indexWrite
                        }
                    });
                })
                    .catch(err => {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'fire-and-forget tctoken issuance failed');
                })
                    .finally(() => {
                    inFlightTcTokenIssuance.delete(tcTokenJid);
                });
            }
            // Add message to retry cache if enabled
            if (messageRetryManager && !participant) {
                messageRetryManager.addRecentMessage(destinationJid, msgId, message);
            }
        }, meId);
        return msgId;
    };
    // ===================================================================
    // SHORTCUT LAYER — dibangun di atas relayMessage Baileys ORI
    // -------------------------------------------------------------------
    // relayMessageCore (di atas) = relayMessage ori, ditambah satu hook
    // `recipientFilter`. Semua fitur shortcut ada di wrapper ini:
    //   - flag  isSecret / protected / me  (fanout 1:1)
    //   - auto-inject node <biz> untuk pesan bertombol/list/native-flow
    //     (semua tipe: list, buttons, payment, cta_catalog, mpm,
    //      call_request, view_catalog, wa_pay_detail, send_location)
    // `sock.relayMessage` & semua pemanggil internal (sendMessage, retry,
    // richMenu, sendA2UI) lewat wrapper ini.
    // ===================================================================
    const relayMessage = async (jid, message, opts = {}) => {
        const { isSecret, protected: protectedSend, me: meOnly, nativeFlowName, nativeFlowMetadata, platform: platformOverride, isBusiness, ...rest } = opts;
        const { server } = jidDecode(jid) || {};
        const isGroup = server === 'g.us';
        const isStatus = jid === 'status@broadcast';
        const isNewsletter = server === 'newsletter';
        const relayOpts = { ...rest, ...(nativeFlowName !== undefined ? { nativeFlowName } : {}) };
        // --- flag fanout ---
        if (isSecret || protectedSend || meOnly) {
            if (!isGroup && !isStatus) {
                relayOpts.additionalAttributes = { ...rest.additionalAttributes, device_fanout: 'false' };
            }
            relayOpts.recipientFilter = ({ jid: deviceJid, isMe }) => {
                const hasDevice = deviceJid.includes(':');
                if (isSecret && !(!isMe && !hasDevice))
                    return false;
                if (protectedSend && !isMe && hasDevice)
                    return false;
                if (meOnly && !isMe)
                    return false;
                return true;
            };
        }
        if (isGroup && unwrapStanzaMessage(message)?.messageHistoryNotice) {
            const nodes = relayOpts.additionalNodes || [];
            if (!nodes.some(n => n?.tag === 'meta' && n?.attrs?.appdata === 'group_history')) {
                relayOpts.additionalNodes = [...nodes, { tag: 'meta', attrs: { appdata: 'group_history' } }];
            }
        }
        // --- auto <biz> untuk pesan bertombol/list/carousel ---
        const bizNode = getBizNodeForMessage(message);
        if (bizNode && !isNewsletter && !isStatus) {
            const nodes = rest.additionalNodes || [];
            const hasBizNode = nodes.some(n => n && typeof n === 'object' && n.tag === 'biz');
            if (!hasBizNode) {
                relayOpts.additionalNodes = [...nodes, bizNode];
            }
        }
        return relayMessageCore(jid, message, relayOpts);
    };
    // Bentuk stanza WA: type / mediatype.
    const STANZA_WRAPPER_FIELDS = ['audioStickerMessage', 
        'ephemeralMessage',
        'viewOnceMessage',
        'viewOnceMessageV2',
        'viewOnceMessageV2Extension',
        'documentWithCaptionMessage',
        'editedMessage',
        'associatedChildMessage',
        'groupStatusMessage',
        'groupStatusMessageV2',
        'groupMentionedMessage',
        'botInvokeMessage',
        'botForwardedMessage',
        'deviceSentMessage'
    ];
    const unwrapStanzaMessage = (message) => {
        let msg = message;
        // batas iterasi supaya tidak infinite loop
        for (let i = 0; i < 10 && msg; i++) {
            let inner;
            for (const field of STANZA_WRAPPER_FIELDS) {
                if (msg[field]?.message) {
                    inner = msg[field].message;
                    break;
                }
            }
            if (!inner)
                break;
            msg = inner;
        }
        return msg;
    };
    const getMessageType = (message) => {
        const normalizedMessage = unwrapStanzaMessage(message);
        if (!normalizedMessage)
            return 'text';
        if (normalizedMessage.reactionMessage || normalizedMessage.encReactionMessage) {
            return 'reaction';
        }
        if (normalizedMessage.pollCreationMessage ||
            normalizedMessage.pollCreationMessageV2 ||
            normalizedMessage.pollCreationMessageV3 ||
            normalizedMessage.pollCreationMessageV5 ||
            normalizedMessage.pollCreationMessageV6 ||
            normalizedMessage.pollUpdateMessage) {
            return 'poll';
        }
        if (normalizedMessage.eventMessage ||
            normalizedMessage.encEventResponseMessage ||
            (normalizedMessage.secretEncryptedMessage &&
                normalizedMessage.secretEncryptedMessage.secretEncType ===
                    proto.Message.SecretEncryptedMessage.SecretEncType.EVENT_EDIT)) {
            return 'event';
        }
        if (getMediaType(normalizedMessage) !== '') {
            return 'media';
        }
        return 'text';
    };
    const getMediaType = (rawMessage) => {
        const message = unwrapStanzaMessage(rawMessage) || {};
        if (message.imageMessage) {
            return 'image';
        }
        else if (message.videoMessage) {
            return message.videoMessage.gifPlayback ? 'gif' : 'video';
        }
        else if (message.ptvMessage) {
            return 'ptv';
        }
        else if (message.audioMessage) {
            return message.audioMessage.ptt ? 'ptt' : 'audio';
        }
        else if (message.contactMessage) {
            return 'vcard';
        }
        else if (message.documentMessage) {
            return 'document';
        }
        else if (message.contactsArrayMessage) {
            return 'contact_array';
        }
        else if (message.liveLocationMessage) {
            return 'livelocation';
        }
        else if (message.locationMessage) {
            return message.locationMessage.isLive ? 'livelocation' : 'location';
        }
        else if (message.stickerMessage) {
            return 'sticker';
        }
        else if (message.stickerPackMessage) {
            return 'sticker_pack';
        }
        else if (message.listMessage) {
            return 'list';
        }
        else if (message.listResponseMessage) {
            return 'list_response';
        }
        else if (message.buttonsResponseMessage) {
            return 'buttons_response';
        }
        else if (message.orderMessage) {
            return 'order';
        }
        else if (message.productMessage) {
            return 'product';
        }
        else if (message.interactiveResponseMessage) {
            return 'native_flow_response';
        }
        else if (message.groupInviteMessage) {
            return 'url';
        }
        else if (message.messageHistoryBundle) {
            return 'group_history';
        }
        else if (message.protocolMessage?.chatThemeSetting) {
            return 'chat_theme';
        }
        return '';
    };
    const issuePrivacyTokens = async (jids, timestamp) => {
        const t = (timestamp ?? unixTimestampSeconds()).toString();
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'privacy'
            },
            content: [
                {
                    tag: 'tokens',
                    attrs: {},
                    content: jids.map(jid => ({
                        tag: 'token',
                        attrs: {
                            jid: jidNormalizedUser(jid),
                            t,
                            type: 'trusted_contact'
                        }
                    }))
                }
            ]
        });
        return result;
    };
    const waUploadToServer = getWAUploadToServer(config, refreshMediaConn);
    const waitForMsgMediaUpdate = bindWaitForEvent(ev, 'messages.media-update');
    registerSocketEndHandler(() => {
        if (!config.userDevicesCache && userDevicesCache.close) {
            userDevicesCache.close();
        }
        mediaConn = undefined;
        clearSentMessageRecipients();
        if (messageRetryManager) {
            messageRetryManager.clear();
        }
    });
    const sendHD = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const isVideo = !!content.video;
        const media = isVideo ? content.video : content.image;
        if (!media) {
            throw new Boom('sendHD needs { image } or { video }', { statusCode: 400 });
        }
        const hdSource = (content.hd && content.hd !== true) ? content.hd : media;
        const parentContent = { ...content };
        delete parentContent.hd;
        const mediaKey = isVideo ? 'videoMessage' : 'imageMessage';
        const parentPaired = isVideo ? proto.ContextInfo.PairedMediaType.SD_VIDEO_PARENT : proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT;
        const childPaired = isVideo ? proto.ContextInfo.PairedMediaType.HD_VIDEO_CHILD : proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD;
        const association = isVideo ? proto.MessageAssociation.AssociationType.HD_VIDEO_DUAL_UPLOAD : proto.MessageAssociation.AssociationType.HD_IMAGE_DUAL_UPLOAD;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, parentContent, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const parentInner = normalizeMessageContent(parent.message);
        parentInner[mediaKey].contextInfo = { ...(parentInner[mediaKey].contextInfo || {}), pairedMediaType: parentPaired };
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, isVideo ? { video: hdSource } : { image: hdSource }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const childInner = normalizeMessageContent(child.message);
        childInner[mediaKey].contextInfo = { ...(childInner[mediaKey].contextInfo || {}), pairedMediaType: childPaired };
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { parentMessageKey: parent.key, associationType: association } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const sendImgVid = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const { image, video, caption } = content;
        if (!image || !video) {
            throw new Boom('sendImgVid needs { image, video }', { statusCode: 400 });
        }
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, { image, caption, contextInfo: { pairedMediaType: proto.ContextInfo.PairedMediaType.MOTION_PHOTO_PARENT, statusSourceType: 0 } }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, { video, contextInfo: { pairedMediaType: proto.ContextInfo.PairedMediaType.MOTION_PHOTO_CHILD, statusSourceType: 0 }, ...(content.motionPhotoPresentationOffsetMs !== undefined ? { motionPhotoPresentationOffsetMs: content.motionPhotoPresentationOffsetMs } : {}) }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const childInner = normalizeMessageContent(child.message);
        if (childInner?.videoMessage && content.motionPhotoPresentationOffsetMs !== undefined) {
            childInner.videoMessage.motionPhotoPresentationOffsetMs = content.motionPhotoPresentationOffsetMs;
        }
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { associationType: proto.MessageAssociation.AssociationType.MOTION_PHOTO, parentMessageKey: parent.key } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const broadcastLists = createBroadcastListStore();
    const abProps = createAbPropsCatalogue();
    const updateMediaMessage = async (message, options = {}) => {
        const content = assertMediaContent(message.message);
        const mediaKey = content.mediaKey;
        const meId = authState.creds.me.id;
        const key = { ...message.key, participant: message.key.participant || message.participant || undefined };
        const node = encryptMediaRetryRequest(key, mediaKey, meId);
        let error = undefined;
        await Promise.all([
            waitForMsgMediaUpdate(async (update) => {
                const result = update.find(c => c.key.id === message.key.id);
                if (result) {
                    if (result.error) {
                        error = result.error;
                    }
                    else {
                        try {
                            const media = decryptMediaRetryData(result.media, mediaKey, result.key.id);
                            if (media.result !== proto.MediaRetryNotification.ResultType.SUCCESS) {
                                const resultStr = proto.MediaRetryNotification.ResultType[media.result];
                                throw new Boom(`Media re-upload failed by device (${resultStr})`, {
                                    data: media,
                                    statusCode: getStatusCodeForMediaRetry(media.result) || 404
                                });
                            }
                            content.directPath = media.directPath;
                            content.url = getUrlFromDirectPath(content.directPath, mediaHost);
                            logger.debug({ directPath: media.directPath, key: result.key }, 'media update successful');
                        }
                        catch (err) {
                            error = err;
                        }
                    }
                    return true;
                }
            }, options.timeoutMs),
            sendNode(node)
        ]);
        if (error) {
            throw error;
        }
        ev.emit('messages.update', [{ key: message.key, update: { message: message.message } }]);
        return message;
    };
    const sendMessage = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const richBuilder = !Array.isArray(jid) && (content?.aiRich ?? content?.genAI);
        if (richBuilder && typeof richBuilder.send === 'function' && typeof richBuilder.build === 'function') {
            return richBuilder.send(jid, options);
        }
        const { scheduledTimestamp, scheduledTimestampMs, ...sendOptions } = options;
        let scheduledAtS;
        if (scheduledTimestamp !== undefined || scheduledTimestampMs !== undefined) {
            const raw = scheduledTimestampMs !== undefined ? Number(scheduledTimestampMs) / 1000 : Number(scheduledTimestamp);
            scheduledAtS = Math.floor(raw > 1e12 ? raw / 1000 : raw);
            const delayS = scheduledAtS - Math.floor(Date.now() / 1000);
            if (!Number.isFinite(scheduledAtS) || delayS <= 0) {
                throw new Boom('scheduledTimestamp must be a future unix timestamp in seconds', { statusCode: 400, data: { scheduledTimestamp } });
            }
            if (delayS > SCHEDULED_MSG_WINDOW.chat.maxSeconds) {
                throw new Boom('scheduledTimestamp is more than 14 days ahead', { statusCode: 400, data: { scheduledTimestamp } });
            }
            if (String(jid || '').endsWith('@newsletter') || jid === 'status@broadcast') {
                throw new Boom('scheduledTimestamp is not supported for newsletter or status', { statusCode: 400, data: { jid } });
            }
        }
        options = sendOptions;
        if (String(jid || '').endsWith('@newsletter') && content && typeof content === 'object' && (typeof content.text === 'string' || ['image', 'video', 'audio', 'document', 'sticker'].some(t => content[t] !== undefined))) {
            return sendNewsletterMessage({ query, sendNode, waUploadToServer, prepareWAMessageMedia, user: sock.user }, jid, content, options);
        }
        if (typeof content === 'object' &&
            'disappearingMessagesInChat' in content &&
            typeof content['disappearingMessagesInChat'] !== 'undefined' &&
            isJidGroup(jid)) {
            const { disappearingMessagesInChat } = content;
            const value = typeof disappearingMessagesInChat === 'boolean'
                ? disappearingMessagesInChat
                    ? WA_DEFAULT_EPHEMERAL
                    : 0
                : disappearingMessagesInChat;
            await groupToggleEphemeral(jid, value);
        }
        else {
            const fullMsg = await generateWAMessage(jid, content, {
                logger,
                userJid,
                getUrlInfo: text => getUrlInfo(text, {
                    thumbnailWidth: linkPreviewImageThumbnailWidth,
                    fetchOpts: {
                        timeout: 3000,
                        ...(httpRequestOptions || {})
                    },
                    logger,
                    uploadImage: generateHighQualityLinkPreview ? waUploadToServer : undefined
                }),
                //TODO: CACHE
                getProfilePicUrl: sock.profilePictureUrl,
                getCallLink: sock.createCallLink,
                upload: waUploadToServer,
                mediaCache: config.mediaCache,
                options: config.options,
                messageId: generateMessageIDV2(sock.user?.id),
                ...options
            });
            const isEventMsg = 'event' in content && !!content.event;
            const isDeleteMsg = 'delete' in content && !!content.delete;
            const isEditMsg = 'edit' in content && !!content.edit;
            const isPinMsg = 'pin' in content && !!content.pin;
            const isPollMessage = 'poll' in content && !!content.poll;
            const isPollVote = ('pollVote' in content && !!content.pollVote) || !!fullMsg.message?.pollUpdateMessage;
            const isEventResponse = ('eventResponse' in content && !!content.eventResponse) || !!fullMsg.message?.encEventResponseMessage;
            const additionalAttributes = {};
            const additionalNodes = [];
            // required for delete
            if (isDeleteMsg) {
                // if the chat is a group, and I am not the author, then delete the message as an admin
                if (isJidGroup(content.delete?.remoteJid) && !content.delete?.fromMe) {
                    additionalAttributes.edit = '8';
                }
                else {
                    additionalAttributes.edit = '7';
                }
            }
            else if (isEditMsg) {
                additionalAttributes.edit = '1';
            }
            else if (isPinMsg) {
                additionalAttributes.edit = '2';
            }
            else if (isPollMessage) {
                additionalNodes.push({
                    tag: 'meta',
                    attrs: {
                        polltype: (fullMsg.message?.pollCreationMessageV5 || content?.poll?.correctAnswer || content?.poll?.pollType === 1) ? 'quiz_creation' : 'creation'
                    }
                });
            }
            else if (isEventMsg) {
                additionalNodes.push({
                    tag: 'meta',
                    attrs: {
                        event_type: 'creation'
                    }
                });
            }
            else if (isPollVote) {
                additionalNodes.push({ tag: 'meta', attrs: { polltype: 'vote' } });
            }
            else if (isEventResponse) {
                additionalNodes.push({ tag: 'meta', attrs: { event_type: 'response' } });
            }
            const relayOpts = {
                messageId: fullMsg.key.id,
                useCachedGroupMetadata: options.useCachedGroupMetadata,
                additionalAttributes,
                statusJidList: options.statusJidList,
                additionalNodes,
                isSecret: options.isSecret,
                protected: options.protected,
                me: options.me
            };
            if (scheduledAtS && scheduledAtS - Math.floor(Date.now() / 1000) >= SCHEDULED_MSG_WINDOW.chat.minSeconds) {
                const encoded = encodeScheduledMessage(fullMsg.message);
                fullMsg.message = proto.Message.fromObject(encoded.message);
                relayOpts.additionalNodes = [...additionalNodes, buildScheduledMsgMetaNode({ scheduledTimestampS: scheduledAtS, revealKeyId: encoded.revealKeyId, revealKey: encoded.revealKey })];
                fullMsg.scheduled = { timestamp: scheduledAtS, mode: 'server', revealKeyId: encoded.revealKeyId };
                await relayMessage(jid, fullMsg.message, relayOpts);
            }
            else if (scheduledAtS) {
                fullMsg.scheduled = { timestamp: scheduledAtS, mode: 'local' };
                const timer = setTimeout(() => {
                    relayMessage(jid, fullMsg.message, relayOpts).catch(err => logger?.error?.({ err }, 'scheduled local send failed'));
                }, Math.max(0, scheduledAtS * 1000 - Date.now()));
                timer.unref?.();
            }
            else {
                await relayMessage(jid, fullMsg.message, relayOpts);
            }
            if (config.emitOwnEvents) {
                process.nextTick(async () => {
                    await messageMutex.mutex(() => upsertMessage(fullMsg, 'append'));
                });
            }
            return fullMsg;
        }
    };
    const sendStAudioMessage = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const genOpts = { logger, userJid, upload: waUploadToServer, mediaCache: config.mediaCache, options: config.options, ...options, jid };
        const message = await prepareAudioStickerMessage(content, genOpts);
        const fullMsg = generateWAMessageFromContent(jid, message, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        await relayMessage(jid, fullMsg.message, {
            messageId: fullMsg.key.id,
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        });
        if (config.emitOwnEvents) process.nextTick(() => { messageMutex.mutex(() => upsertMessage(fullMsg, 'append')); });
        return fullMsg;
    };
    const setThemeGroup = async (jid, content, options = {}) => {
        if (!isJidGroup(jid)) throw new Boom('setThemeGroup hanya untuk grup', { statusCode: 400, data: { jid } });
        if (isChatThemeExample(content)) return getChatThemeExamples();
        const userJid = authState.creds.me.id;
        const genOpts = { logger, userJid, upload: waUploadToServer, mediaCache: config.mediaCache, options: config.options, ...options, jid };
        const messages = await prepareChatThemeMessages(content, genOpts);
        let fullMsg;
        for (const message of messages) {
            fullMsg = generateWAMessageFromContent(jid, message, { ...genOpts, messageId: generateMessageIDV2(userJid) });
            await relayMessage(jid, fullMsg.message, {
                messageId: fullMsg.key.id,
                mediaType: 'chat_theme',
                messageType: 'media',
                useCachedGroupMetadata: options.useCachedGroupMetadata,
                statusJidList: options.statusJidList,
                additionalAttributes: options.additionalAttributes,
                additionalNodes: options.additionalNodes
            });
            if (config.emitOwnEvents) {
                const current = fullMsg;
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(current, 'append')); });
            }
        }
        return { ...fullMsg, id: fullMsg.key.id, chatThemeSetting: fullMsg.message.protocolMessage.chatThemeSetting };
    };
    const resetGroupSenderKey = async (jid) => {
        if (!isJidGroup(jid)) {
            throw new Boom('resetGroupSenderKey needs a group jid', { statusCode: 400 });
        }
        const stored = await authState.keys.get('sender-key-memory', [jid]);
        const summary = senderKeyResetSummary(stored, jid);
        const meIds = [authState.creds.me?.id, authState.creds.me?.lid].filter(Boolean);
        const rotation = signalRepository.rotateGroupSenderKey
            ? await signalRepository.rotateGroupSenderKey({ group: jid, meIds })
            : { rotated: 0 };
        await authState.keys.set({ 'sender-key-memory': { [jid]: null } });
        const result = { ...summary, rotated: rotation.rotated };
        logger.info(result, 'rotated group sender key, the next send creates and distributes a fresh key');
        return result;
    };
    const pendingSenderKeyRotations = new Set();
    ev.on('group-participants.update', ({ id, action }) => {
        if (!isJidGroup(id) || !['remove', 'modify'].includes(action) || pendingSenderKeyRotations.has(id)) {
            return;
        }
        pendingSenderKeyRotations.add(id);
        resetGroupSenderKey(id)
            .catch(err => logger.warn({ err, jid: id }, 'failed to rotate group sender key after participant change'))
            .finally(() => pendingSenderKeyRotations.delete(id));
    });
    return {
        ...sock,
        updateMediaMessage,
        sendMessage,
        sendStAudioMessage,
        userDevicesCache,
        devicesMutex,
        issuePrivacyTokens,
        assertSessions,
        relayMessage,
        setThemeGroup,
        setThemGroup: setThemeGroup,
        setTgemGroup: setThemeGroup,
        sendReceipt,
        sendReceipts,
        readMessages,
        refreshMediaConn,
        // Function (not getter) so the spread in chats.ts preserves the live closure binding.
        getMediaHost: () => mediaHost,
        waUploadToServer,
        fetchPrivacySettings,
        sendPeerDataOperationMessage,
        createParticipantNodes,
        getUSyncDevices,
        messageRetryManager,
        resetGroupSenderKey,
        updateMemberLabel,
        removeMemberLabel,
        sendHD,
        sendImgVid,
        // Rich menu (tombol/kartu geser/header gambar/footer URL) — port dari @vansnowi/baileys
        richMenu: async (jid, content = {}) => {
            const waMsg = generateWAMessageFromContent(jid, buildRichMenuMessage(content), {
                userJid: authState.creds.me.id
            });
            await relayMessage(jid, waMsg.message, { messageId: waMsg.key.id });
            return waMsg;
        },
        // Widget A2UI (interactiveMessage.bloksWidget) — sock.sendA2UI(jid, { a2ui, bodyText, footer, buttons, ... })
        sendA2UI: (jid, options = {}) => sendA2UIWidget({ relayMessage, user: authState.creds.me }, jid, options),
        // A2UI + audio: mode 'player' (AudioPlayer di surface) / 'pair' (audioMessage native + widget)
        // / 'footer' (satu pesan: Footer.audioMessage + bloksWidget, render WA asli belum terverifikasi)
        sendA2UIAudio: (jid, options = {}) => sendA2UIWithAudio({ relayMessage, sendMessage: (j, c, o) => sendMessage(j, c, o), upload: waUploadToServer, user: authState.creds.me }, jid, options),
        sendA2UIFooterAudio: (jid, options = {}) => sendA2UIFooterAudio({ relayMessage, upload: waUploadToServer, user: authState.creds.me }, jid, options),
        // History grup ke member baru: bundle dulu, notice sesudahnya.
        shareHistoryMessage: (groupJid, memberJid, messagesOrOptions, maybeOptions) => shareHistoryMessage({ sendMessage: (j, c, o) => sendMessage(j, c, o), upload: waUploadToServer, groupMetadata }, groupJid, memberJid, messagesOrOptions, maybeOptions),
        // Fitur region luar/dalam Indo: payment invite Pix/UPI/FBPAY + Pix key status.
        sendRegionPaymentInvite: (jid, input = {}, options = {}) => sendRegionPaymentInvite({ ...sock, sendMessage }, jid, input, options),
        sendStatusPixKey: (input = {}, options = {}) => sendStatusPixKey({ ...sock, sendMessage }, input, options),
        sendPollVote: (jid, pollVote = {}, options = {}) => sendMessage(jid, { pollVote }, options),
        sendEventResponse: (jid, eventResponse = {}, options = {}) => sendMessage(jid, { eventResponse }, options),
        sendCatalogMessage: (jid, catalog = {}, options = {}) => sendMessage(jid, makeCatalogMessageContent(catalog), options),
        sendStatus: (status = {}, opts = {}) => sendStatus({ sendMessage, ownJid: authState.creds.me?.id, ownLid: authState.creds.me?.lid, getLIDForPN }, status, opts),
        sendChannelStatusReshare: (input = {}, opts = {}) => sendChannelStatusReshare({ sendMessage, ownJid: authState.creds.me?.id, ownLid: authState.creds.me?.lid, getLIDForPN }, input, opts),
        scheduleStatus: (status = {}, opts = {}) => scheduleStatus({ sendMessage }, status, opts),
        unscheduleStatus,
        listScheduledStatuses,
        getWaRegionFeatures: region => getWaRegionFeatures(region),
        sendGroupStatus: (jid, input = {}, options = {}) => sendGroupStatus({ relayMessage, waUploadToServer, generateWAMessageContent }, jid, input, options),
        sendStickerPack: (jid, input = {}, options = {}) => sendStickerPack({ sendMessage, relayMessage, waUploadToServer, prepareWAMessageMedia, downloadMediaMessage }, jid, input, options),
        requestMediaReupload: (message, options = {}) => requestMediaReupload({ updateMediaMessage }, message, options),
        joinGroupViaLink: (link, options = {}) => joinGroupViaLink(sock, link, options),
        broadcastLists,
        sendBroadcastList: (recipients, content, options = {}) => sendBroadcastList({ sendMessage }, typeof recipients === 'string' ? broadcastLists.get(recipients) : recipients, content, options),
        sendNewsletterMessage: (jid, content = {}, options = {}) => sendNewsletterMessage({ query, sendNode, waUploadToServer, prepareWAMessageMedia, user: sock.user }, jid, content, options),
        sendNewsletterText: (jid, text, options = {}) => sendNewsletterText({ query, sendNode, waUploadToServer, prepareWAMessageMedia, user: sock.user }, jid, text, options),
        sendNewsletterMedia: (jid, media = {}, caption, options = {}) => sendNewsletterMedia({ query, sendNode, waUploadToServer, prepareWAMessageMedia, user: sock.user }, jid, media, caption, options),
        uploadNewsletterMedia: (jid, content, options = {}) => uploadNewsletterMedia({ waUploadToServer, prepareWAMessageMedia }, jid, content, options),
        downloadNewsletterMedia: (media, options = {}) => downloadNewsletterMedia(media, options),
        downloadNewsletterMediaStream: (media, options = {}) => downloadNewsletterMediaStream(media, options),
        createHistorySyncSink: (handler, options = {}) => createHistorySyncSink(handler, options),
        onHistorySync: (handler, options = {}) => onHistorySync({ ev }, handler, options),
        decodeMexArgo: (content, options = {}) => decodeMexArgo(content, options),
        parseMexResult: (node, dataPath) => parseMexResult(node, dataPath),
        abProps,
        getAbProp: (name, fallback) => abProps.get(name, fallback),
        setAbProps: entries => abProps.set(entries),
        parseAbPropsNode: node => parseAbPropsNode(node),
        fetchAbProps: async () => { const node = await query(buildAbPropsIq(sock.generateMessageTag())); abProps.set(node); return abProps.toObject(); },
    };
};
//# sourceMappingURL=messages-send.js.map