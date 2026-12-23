import { createDecipheriv, createHmac, timingSafeEqual } from 'crypto';
import { hkdf } from './crypto.js';
import { getBinaryNodeChild } from '../WABinary/generic-utils.js';

const req = (v, msg) => { const s = String(v ?? '').trim(); if (!s) throw new Error(msg); return s; };

export const WA_WEB_CLIENT_REVISION_FALLBACK = 1060380832;

export const attachStatusAckHandler = (ws, sendAck, logger) => {
    const onStatus = node => {
        if (!node?.attrs?.id) { logger?.debug?.({ node }, 'status stanza without id, skipping ack'); return; }
        Promise.resolve().then(() => sendAck(node)).catch(error => logger?.error?.({ error, node }, 'failed to ack status stanza'));
    };
    ws.on('CB:status', onStatus);
    return () => ws.off('CB:status', onStatus);
};

export const patchTextDecoderForNoIcu = (scope = globalThis, versions = process.versions) => {
    if (versions?.icu || typeof scope.TextDecoder !== 'function' || scope.TextDecoder.__rzNoIcuSafe) return false;
    const Native = scope.TextDecoder;
    const Safe = function TextDecoder(label, options) {
        const o = options && typeof options === 'object' && options.fatal ? { ...options, fatal: undefined } : options;
        return new Native(label, o);
    };
    Safe.prototype = Native.prototype;
    Object.setPrototypeOf(Safe, Native);
    Object.defineProperty(Safe, '__rzNoIcuSafe', { value: true });
    scope.TextDecoder = Safe;
    return true;
};

const RSVP = { going: 'GOING', going_with_guest: 'GOING', goingWithGuest: 'GOING', maybe: 'MAYBE', not_going: 'NOT_GOING', notGoing: 'NOT_GOING' };
export const buildSharableEventRsvpInput = (rsvp = 'going', extraGuestCount) => ({ rsvp_status: RSVP[rsvp] || req(rsvp, 'rsvp wajib'), ...(extraGuestCount !== undefined ? { extra_guest_count: Number(extraGuestCount) } : {}) });
export const buildSharableEventIdInput = eventId => ({ event_id: req(eventId, 'sharable event requires an event id') });
export const buildSharableEventGetInput = (eventId, options = {}) => ({ event_id: req(eventId, 'event id wajib'), ...(options.includeInvitees !== undefined ? { include_invitees: !!options.includeInvitees } : {}) });
export const buildSharableEventListInput = ({ categories, pageSize, startTsSec, endTsSec } = {}) => ({ categories: categories || ['UPCOMING'], page_size: pageSize || 20, ...(startTsSec ? { start_ts_sec: Math.floor(startTsSec) } : {}), ...(endTsSec ? { end_ts_sec: Math.floor(endTsSec) } : {}) });
const eventFields = (input = {}) => {
    const out = {};
    if (input.name || input.title) out.name = String(input.name || input.title);
    if (input.description !== undefined) out.description = String(input.description).trim() || null;
    for (const [k, v] of [['start_ts_sec', input.startTsSec ?? input.start_ts_sec], ['end_ts_sec', input.endTsSec ?? input.end_ts_sec], ['reminder_ts_sec', input.reminderTsSec ?? input.reminder_ts_sec]]) if (v !== undefined) out[k] = Math.floor(Number(v));
    if (input.location) { const l = input.location; out.location = { name: l.name ?? null, address: l.address ?? null, web_url: l.webUrl ?? l.web_url ?? null, coordinates: (l.latitude ?? l.lat) === undefined ? null : { latitude: Number(l.latitude ?? l.lat), longitude: Number(l.longitude ?? l.lng) } }; }
    if (input.allowPlusOne !== undefined || input.maxAdditionalGuests !== undefined) out.max_additional_guests = (input.allowPlusOne ?? input.maxAdditionalGuests) ? 1 : 0;
    if (input.hideInviteeList !== undefined) out.hide_invitee_list = !!input.hideInviteeList;
    const media = input.callLinkMediaType ?? input.callLink?.mediaType;
    if (media !== undefined) out.call_link_media_type = /audio|voice/i.test(String(media)) ? 'AUDIO' : 'VIDEO';
    const waiting = input.callLinkWaitingRoomEnabled ?? input.callLink?.requireApproval;
    if (waiting !== undefined) out.call_link_waiting_room_enabled = !!waiting;
    if (input.cover?.handle || input.coverImageHandle) { out.cover_image_handle = input.cover?.handle || input.coverImageHandle; out.is_preset_image = true; }
    if (input.cover?.base64Jpeg || input.coverImageBlob) out.cover_image_blob = input.cover?.base64Jpeg || input.coverImageBlob;
    return out;
};
export const buildSharableEventCreateInput = (input = {}) => ({ ...eventFields(input), name: req(input.name || input.title, 'sharable event name wajib') });
export const buildSharableEventUpdateInput = (input = {}) => ({ event_id: req(input.eventId || input.event_id, 'event id wajib'), ...eventFields(input) });
export const buildSharableEventInviteLinkInput = (eventId, pushname = '') => ({ event_id: req(eventId, 'event id wajib'), pushname });
export const buildSharableEventInvitationsInput = (eventId, userIds = []) => ({ event_id: req(eventId, 'event id wajib'), user_ids: userIds.map(String) });
export const buildSharableEventPlaceSearchInput = (query, center = {}) => ({ query: req(query, 'query wajib'), ...(center.latitude !== undefined ? { center: { latitude: Number(center.latitude), longitude: Number(center.longitude) } } : {}) });
export const buildSharableEventReconcileInput = eventIds => ({ event_ids: (eventIds || []).map(id => req(id, 'event id wajib')) });

export const CHAT_THEME_COLOR_PRESETS = Object.freeze({ pink: '#ff69b4', biru: '#1e90ff', ungu: '#9b59b6', hitam: '#121212', hijau: '#2ecc71', merah: '#e74c3c', kuning: '#f1c40f', oren: '#e67e22', putih: '#f5f6fa' });
const FAMILIES = { default: 'Default', 'whatsapp-green': 'WhatsApp-Green', 'pearl-indigo': 'Pearl-Indigo', 'tyrian-purple': 'Tyrian-Purple', 'sunset-orange': 'Sunset-Orange', 'merino-teal': 'Merino-Teal', 'royal-blue': 'Royal-Blue', 'dark-cerulean': 'Dark-Cerulean', 'charcoal-green': 'Charcoal-Green', 'persian-plum': 'Persian-Plum', 'dune-mono': 'Dune-Mono', 'default-blue': 'Default-Blue', 'default-mono': 'Default-Mono', 'sky-blue': 'Sky-Blue', brown: 'Brown', cream: 'Cream', emerald: 'Emerald', lemon: 'Lemon', lime: 'Lime', pink: 'Pink', red: 'Red', 'sunrise-orange': 'Sunrise-Orange', 'warm-yellow': 'Warm-Yellow' };
const schemes = { ...FAMILIES };
for (const [alias, id] of Object.entries(FAMILIES)) {
    if (alias !== 'default') schemes[`${alias}-tonal`] = `${id}@Tonal`;
    if (['default-blue', 'default-mono', 'sky-blue', 'pearl-indigo'].includes(alias)) schemes[`${alias}-minimal`] = `${id}@Minimal`;
}
export const CHAT_THEME_PRESETS = Object.freeze(schemes);
export const CHAT_BUBBLE_PRESETS = CHAT_THEME_PRESETS;
export const CHAT_ANIMATED_WALLPAPER_PRESETS = Object.freeze({ gradient: 'gradient', iridescent: 'iridescent', aurora: 'aurora', 'lava-lamp': 'lavaLamp' });
export const resolveChatThemePreset = name => CHAT_THEME_PRESETS[String(name || '').toLowerCase()] || CHAT_THEME_COLOR_PRESETS[String(name || '').toLowerCase()] || null;

export const buildMembershipApprovalRequestsVariables = (groupId, options = {}) => ({ id: req(groupId, 'membership approval request needs a group id'), query_context: options.queryContext ?? 'INTERACTIVE', include_username: options.includeUsername ?? true, include_membership_form: options.includeMembershipForm ?? false });
export const buildMembershipFormVariables = (groupId, options = {}) => ({ id: req(groupId, 'group id wajib'), include_questions: options.includeQuestions ?? true });
export const buildGroupEmailInvitesCreateInput = (groupId, emails) => {
    const entries = (Array.isArray(emails) ? emails : [emails]).map(e => String(e ?? '').trim()).filter(Boolean);
    if (!entries.length) throw new Error('group email invites require at least one email');
    return { group_jid: req(groupId, 'group id wajib'), emails: entries };
};
export const buildGroupEmailInvitesQueryInput = groupId => ({ group_jid: req(groupId, 'group id wajib') });
export const buildGroupEmailInviteRemindInput = (groupId, inviteId) => ({ group_jid: req(groupId, 'group id wajib'), invite_id: req(inviteId, 'invite id wajib') });

export const CANONICAL_NONCE_INFO = 'Canonical Ent Companion Nonce Encrypt';
export const CANONICAL_METADATA_TAG = 'encryption-metadata';
export const CANONICAL_ALGORITHM = 'aes-256-gcm';
const toBytes = v => Buffer.isBuffer(v) ? v : v instanceof Uint8Array ? Buffer.from(v) : typeof v === 'string' ? Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64') : null;
export const parseEncryptionMetadata = pairSuccessNode => {
    const node = getBinaryNodeChild(pairSuccessNode, CANONICAL_METADATA_TAG);
    if (!node) return null;
    const out = { version: node.attrs?.version || '1', algorithm: node.attrs?.algorithm || CANONICAL_ALGORITHM };
    for (const tag of ['encrypted_key', 'nonce', 'encrypted_data', 'auth_tag']) { const c = getBinaryNodeChild(node, tag); out[tag] = c ? toBytes(c.content) : null; }
    return out;
};
export const decryptCanonicalNonce = ({ advSecretKey, noisePublicKey, nonce, encryptedData, authTag }) => {
    if (!advSecretKey || !noisePublicKey?.length || !nonce?.length || !encryptedData?.length || !authTag?.length) throw new Error('incomplete canonical registration metadata');
    const key = Buffer.from(hkdf(Buffer.from(advSecretKey, 'base64'), 32, { salt: Buffer.from(noisePublicKey), info: CANONICAL_NONCE_INFO }));
    const d = createDecipheriv(CANONICAL_ALGORITHM, key, nonce);
    d.setAuthTag(authTag);
    return Buffer.concat([d.update(encryptedData), d.final()]);
};
export const parseCanonicalNoncePayload = plaintext => {
    try {
        const p = JSON.parse(Buffer.from(plaintext).toString('utf8'));
        if (!p?.nonce || p.fbid === undefined || p.fbid === null) return null;
        return { nonce: String(p.nonce), fbid: String(p.fbid), timestamp: typeof p.timestamp === 'number' ? p.timestamp : null, accessToken: p.access_token || null };
    } catch { return null; }
};
export const readCanonicalRegistration = ({ pairSuccessNode, advSecretKey, noiseKey }) => {
    const metadata = parseEncryptionMetadata(pairSuccessNode);
    if (!metadata) return null;
    const plaintext = decryptCanonicalNonce({ advSecretKey, noisePublicKey: noiseKey?.public || noiseKey, nonce: metadata.nonce, encryptedData: metadata.encrypted_data, authTag: metadata.auth_tag });
    return { metadata, payload: parseCanonicalNoncePayload(plaintext) };
};

export class BoundedTTLCache {
    constructor({ max = 1000, ttlMs = 60000 } = {}) { this.max = max; this.ttlMs = ttlMs; this.map = new Map(); }
    get(key) { const e = this.map.get(key); if (!e) return undefined; if (Date.now() > e.exp) { this.map.delete(key); return undefined; } this.map.delete(key); this.map.set(key, e); return e.value; }
    set(key, value, ttlMs = this.ttlMs) { this.map.delete(key); this.map.set(key, { value, exp: Date.now() + ttlMs }); while (this.map.size > this.max) this.map.delete(this.map.keys().next().value); return value; }
    delete(key) { return this.map.delete(key); }
    clear() { this.map.clear(); }
    get size() { return this.map.size; }
}
export const makeBoundedTTLCache = options => new BoundedTTLCache(options);

export const verifyMediaMac = ({ data, macKey, expectedMac, algorithm = 'sha256' }) => {
    if (!data || !macKey || !expectedMac) return false;
    const actual = createHmac(algorithm, macKey).update(data).digest();
    const expected = Buffer.isBuffer(expectedMac) ? expectedMac : Buffer.from(expectedMac, 'base64');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export const buildSpamListNode = ({ jids = [], action = 'add' } = {}) => ({ tag: 'spam_list', attrs: { action }, content: jids.map(jid => ({ tag: 'user', attrs: { jid: String(jid) } })) });
export const buildSpamReportNode = ({ jid, messageId, reason } = {}) => ({ tag: 'spam_report', attrs: { jid: req(jid, 'jid wajib'), ...(messageId ? { message_id: String(messageId) } : {}), ...(reason ? { reason: String(reason) } : {}) } });
export const readSpamReportResult = node => ({ ok: !node?.attrs?.error, error: node?.attrs?.error || null, jid: node?.attrs?.jid || null });

export const VERIFICATION_LEVELS = Object.freeze({ LIVE: 'Live', OFFLINE: 'Offline', DERIVED: 'Derived', EXPERIMENTAL: 'Experimental' });
