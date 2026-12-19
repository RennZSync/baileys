/**
 * wa-features.js — builder fitur WhatsApp non-GenAI (rz09).
 *
 * Builder murni untuk content sendMessage yang sudah didukung
 * lib/Utils/messages.js (poll, event, pin, reaction, lokasi, kontak,
 * katalog, album) + helper JID/LID/username/invite/privacy.
 * Builder-only: payload mengikuti pola Baileys yang ada, tetapi render/
 * penerimaan server untuk varian baru belum terverifikasi di WA asli
 * 2.27.1.71. Fungsi send* memakai sock.sendMessage bila tersedia.
 */

export const WA_APK_REFERENCE_VERSION = '2.27.1.71';

const req = (v, name) => { if (v === undefined || v === null || v === '') throw new TypeError(`${name} wajib diisi`); return v; };
const arr = (v, name, min = 1) => { if (!Array.isArray(v) || v.length < min) throw new TypeError(`${name} harus array minimal ${min}`); return v; };

export const makePollContent = ({ name, values, selectableCount = 0, endDate, hideVoter, canAddOption } = {}) => ({
    poll: { name: req(name, 'name'), values: arr(values, 'values', 2), selectableCount, endDate, hideVoter, canAddOption }
});

export const makeQuizPollContent = ({ name, values, correctAnswer, endDate } = {}) => ({
    poll: { name: req(name, 'name'), values: arr(values, 'values', 2), selectableCount: 1, pollType: 1, correctAnswer: req(correctAnswer, 'correctAnswer'), endDate }
});

export const makeEventContent = ({ name, description, startDate, endDate, location, extraGuestsAllowed, isCancelled } = {}) => ({
    event: { name: req(name, 'name'), description, startDate: startDate instanceof Date ? startDate : new Date(req(startDate, 'startDate')), endDate: endDate ? new Date(endDate) : undefined, location, extraGuestsAllowed, isCancelled }
});

export const makeLocationContent = ({ latitude, longitude, name, address } = {}) => ({
    location: { degreesLatitude: Number(req(latitude, 'latitude')), degreesLongitude: Number(req(longitude, 'longitude')), name, address }
});

export const makeLiveLocationContent = ({ latitude, longitude, caption, accuracy, speed } = {}) => ({
    location: { degreesLatitude: Number(req(latitude, 'latitude')), degreesLongitude: Number(req(longitude, 'longitude')), caption, accuracyInMeters: accuracy, speedInMps: speed, isLive: true }
});

export const makeContactContent = ({ name, phone, org, email } = {}) => {
    req(name, 'name'); req(phone, 'phone');
    const digits = String(phone).replace(/[^\d]/g, '');
    const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`, org ? `ORG:${org};` : null,
        `TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`, email ? `EMAIL:${email}` : null, 'END:VCARD'].filter(Boolean).join('\n');
    return { contacts: { displayName: name, contacts: [{ vcard }] } };
};

export const makeReactionContent = ({ key, text } = {}) => ({ react: { key: req(key, 'key'), text: text ?? '' } });
export const makeRemoveReactionContent = ({ key } = {}) => makeReactionContent({ key, text: '' });

export const makePinContent = ({ key, pin = true } = {}) => ({ pin: req(key, 'key'), type: pin ? 1 : 2 });
export const makeUnpinContent = ({ key } = {}) => makePinContent({ key, pin: false });

export const makeEditContent = ({ key, text } = {}) => ({ edit: req(key, 'key'), text: req(text, 'text') });
export const makeDeleteContent = ({ key } = {}) => ({ delete: req(key, 'key') });

export const makeAlbumContent = ({ items, caption } = {}) => ({
    album: arr(items, 'items', 2).map(it => typeof it === 'string' ? { image: { url: it } } : it),
    caption
});

export const makeCatalogProductContent = ({ productId, catalogJid, title, description, price, currency = 'IDR', url, imageUrl } = {}) => ({
    product: {
        productId: req(productId, 'productId'), catalogJid: req(catalogJid, 'catalogJid'),
        title, description, priceAmount1000: price != null ? Math.round(Number(price) * 1000) : undefined,
        currencyCode: currency, url, productImage: imageUrl ? { url: imageUrl } : undefined
    }
});

export const makeStatusTextContent = ({ text, backgroundColor, font } = {}) => ({
    text: req(text, 'text'), backgroundColor, font
});

// --- JID / LID / username ---
export const isLidJid = jid => typeof jid === 'string' && jid.endsWith('@lid');
export const isPnJid = jid => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net');
export const isGroupJid = jid => typeof jid === 'string' && jid.endsWith('@g.us');
export const isNewsletterJid = jid => typeof jid === 'string' && jid.endsWith('@newsletter');
export const isStatusJid = jid => jid === 'status@broadcast';
export const jidUser = jid => String(jid || '').split('@')[0].split(':')[0];
export const toPnJid = phone => `${String(phone).replace(/[^\d]/g, '')}@s.whatsapp.net`;
export const toLidJid = id => `${String(id).replace(/[^\d]/g, '')}@lid`;

export const validateWaUsername = username => {
    const u = String(username || '').trim().replace(/^@/, '');
    const ok = /^[a-z0-9._]{3,30}$/i.test(u) && !u.startsWith('.') && !u.endsWith('.') && !u.includes('..');
    return { username: u, valid: ok, reason: ok ? null : '3-30 karakter huruf/angka/titik/underscore, tidak diawali/diakhiri titik' };
};

// --- Invite link ---
export const parseInviteLink = link => {
    const s = String(link || '');
    const group = s.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
    if (group) return { type: 'group', code: group[1] };
    const channel = s.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/);
    if (channel) return { type: 'newsletter', code: channel[1] };
    const community = s.match(/chat\.whatsapp\.com\/community\/([A-Za-z0-9_-]+)/);
    if (community) return { type: 'community', code: community[1] };
    return { type: null, code: null };
};
export const makeGroupInviteLink = code => `https://chat.whatsapp.com/${req(code, 'code')}`;
export const makeChannelLink = code => `https://whatsapp.com/channel/${req(code, 'code')}`;

// --- Privacy builder (payload pengaturan, kirim via sock.updatePrivacySettings bila ada) ---
export const PRIVACY_VALUES = Object.freeze(['all', 'contacts', 'contact_blacklist', 'none']);
export const makePrivacySettings = ({ lastSeen, online, profilePicture, status, readReceipts, groupsAdd, callAdd } = {}) => {
    const out = {};
    const put = (k, v) => { if (v !== undefined) { if (!PRIVACY_VALUES.includes(v) && typeof v !== 'boolean') throw new TypeError(`${k} harus salah satu ${PRIVACY_VALUES.join('/')}`); out[k] = v; } };
    put('lastSeen', lastSeen); put('online', online); put('profilePicture', profilePicture);
    put('status', status); put('groupsAdd', groupsAdd); put('callAdd', callAdd);
    if (readReceipts !== undefined) out.readReceipts = readReceipts ? 'all' : 'none';
    return out;
};

// --- Pengirim generik ---
export const sendWaFeature = async (sock, jid, content, options = {}) => {
    if (!sock?.sendMessage) throw new TypeError('sock.sendMessage tidak tersedia');
    return sock.sendMessage(jid, content, options);
};
export const sendPoll = (sock, jid, poll, options) => sendWaFeature(sock, jid, makePollContent(poll), options);
export const sendEvent = (sock, jid, event, options) => sendWaFeature(sock, jid, makeEventContent(event), options);
export const sendReaction = (sock, jid, reaction, options) => sendWaFeature(sock, jid, makeReactionContent(reaction), options);
export const sendPin = (sock, jid, pin, options) => sendWaFeature(sock, jid, makePinContent(pin), options);
export const sendAlbum = (sock, jid, album, options) => sendWaFeature(sock, jid, makeAlbumContent(album), options);
export const sendStatusText = (sock, status, options = {}) =>
    sendWaFeature(sock, 'status@broadcast', makeStatusTextContent(status), options);

export default {
    WA_APK_REFERENCE_VERSION, makePollContent, makeQuizPollContent, makeEventContent,
    makeLocationContent, makeLiveLocationContent, makeContactContent, makeReactionContent,
    makePinContent, makeEditContent, makeDeleteContent, makeAlbumContent,
    makeCatalogProductContent, makeStatusTextContent, isLidJid, isPnJid, isGroupJid,
    isNewsletterJid, validateWaUsername, parseInviteLink, makePrivacySettings,
    sendWaFeature, sendPoll, sendEvent, sendReaction, sendPin, sendAlbum, sendStatusText
};
