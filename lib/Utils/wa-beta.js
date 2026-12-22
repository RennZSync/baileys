import { makeLocationRequestContent } from './wa-features.js';

export const SCHEDULED_SEND_MIN_MS = 10 * 60 * 1000;
export const SCHEDULED_SEND_MAX_MS = 14 * 24 * 60 * 60 * 1000;
export const validateScheduleAt = (scheduleAt, now = Date.now()) => {
    const at = scheduleAt instanceof Date ? scheduleAt.getTime() : Number(scheduleAt);
    if (!Number.isFinite(at)) throw new TypeError('scheduleAt wajib timestamp/Date valid');
    const delay = at - now;
    if (delay < SCHEDULED_SEND_MIN_MS) throw new RangeError('scheduled send minimal 10 menit dari sekarang');
    if (delay > SCHEDULED_SEND_MAX_MS) throw new RangeError('scheduled send maksimal 14 hari dari sekarang');
    return { scheduleAt: at, delayMs: delay };
};
const scheduledTimers = new Map();
let scheduledSeq = 0;
export const scheduleMessage = (conn, jid, content, { scheduleAt, options } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    if (!jid) throw new TypeError('jid wajib');
    const { scheduleAt: at, delayMs } = validateScheduleAt(scheduleAt);
    const id = `sched-${++scheduledSeq}-${at}`;
    const timer = setTimeout(() => {
        scheduledTimers.delete(id);
        Promise.resolve(conn.sendMessage(jid, content, options)).catch(() => {});
    }, delayMs);
    timer.unref?.();
    scheduledTimers.set(id, { timer, jid, scheduleAt: at });
    return { id, jid, scheduleAt: at, delayMs };
};
export const unscheduleMessage = id => {
    const entry = scheduledTimers.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    scheduledTimers.delete(id);
    return true;
};
export const listScheduledMessages = () => [...scheduledTimers.entries()].map(([id, e]) => ({ id, jid: e.jid, scheduleAt: e.scheduleAt }));

export const USERNAME_KEY_LENGTH = 6;
export const normalizeUsernameKey = key => String(key ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
export const validateUsernameKey = key => {
    const k = normalizeUsernameKey(key);
    const valid = /^[A-Z0-9]{6}$/.test(k);
    return { key: k, valid, numeric: valid && /^[0-9]{6}$/.test(k), reason: valid ? null : 'username key harus 6 karakter alfanumerik' };
};

export const sendLocationRequest = async (conn, jid, { contextInfo, options } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    if (!jid) throw new TypeError('jid wajib');
    return conn.sendMessage(jid, makeLocationRequestContent({ contextInfo }), options);
};
export const LOCATION_REQUEST_EXPERIMENTAL = 'requestLocationMessage: proto terkonfirmasi, render/server belum terverifikasi';

export const CHAT_THEME_2027_PRESETS = Object.freeze({
    'tahun-baru-2027': 'NewYear-2027',
    'new-year-2027': 'NewYear-2027',
    'harry-potter': 'HarryPotter',
    gryffindor: 'HarryPotter-Gryffindor',
    slytherin: 'HarryPotter-Slytherin',
    ravenclaw: 'HarryPotter-Ravenclaw',
    hufflepuff: 'HarryPotter-Hufflepuff'
});
export const resolveChatTheme2027Preset = name => CHAT_THEME_2027_PRESETS[String(name || '').toLowerCase()] || null;
