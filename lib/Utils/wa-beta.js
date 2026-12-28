import { makeLocationRequestContent, sendStatus } from './wa-features.js';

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

export const SCHEDULED_STATUS_MIN_MS = 20 * 60 * 1000;
export const SCHEDULED_STATUS_MAX_MS = 27 * 24 * 60 * 60 * 1000;
export const SCHEDULED_STATUS_MAX_JOBS = 50;
export const SCHEDULED_STATUS_LOCAL = 'scheduled status lokal: timer bot, bukan fitur server, bot harus online saat jadwal tiba';
export const validateStatusScheduleAt = (scheduleAt, now = Date.now()) => {
    const at = scheduleAt instanceof Date ? scheduleAt.getTime() : Number(scheduleAt);
    if (!Number.isFinite(at)) throw new TypeError('scheduleAt wajib timestamp/Date valid');
    const delay = at - now;
    if (delay < SCHEDULED_STATUS_MIN_MS) throw new RangeError('scheduled status minimal 20 menit dari sekarang');
    if (delay > SCHEDULED_STATUS_MAX_MS) throw new RangeError('scheduled status maksimal 27 hari dari sekarang');
    return { scheduleAt: at, delayMs: delay };
};
const statusTimers = new Map();
let statusSeq = 0;
export const scheduleStatus = (conn, status, { scheduleAt, options, onError } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    if (!status || typeof status !== 'object') throw new TypeError('status wajib object sendStatus');
    if (statusTimers.size >= SCHEDULED_STATUS_MAX_JOBS) throw new RangeError(`scheduled status maksimal ${SCHEDULED_STATUS_MAX_JOBS} job aktif`);
    const { scheduleAt: at, delayMs } = validateStatusScheduleAt(scheduleAt);
    const id = `status-${++statusSeq}-${at}`;
    const timer = setTimeout(() => {
        statusTimers.delete(id);
        Promise.resolve(sendStatus(conn, status, options)).catch(err => onError?.(err, id));
    }, delayMs);
    timer.unref?.();
    statusTimers.set(id, { timer, scheduleAt: at });
    return { id, scheduleAt: at, delayMs, mode: 'local' };
};
export const unscheduleStatus = id => {
    const entry = statusTimers.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    statusTimers.delete(id);
    return true;
};
export const listScheduledStatuses = () => [...statusTimers.entries()].map(([id, e]) => ({ id, scheduleAt: e.scheduleAt, mode: 'local' }));

export const normalizeUsernameKey = key => String(key ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
export const validateUsernameKey = key => {
    const k = normalizeUsernameKey(key);
    const valid = /^([0-9]{4}|[A-HJ-NP-TV-Z0-9]{6})$/.test(k);
    return { key: k, valid, numeric: valid && /^[0-9]+$/.test(k), reason: valid ? null : 'username key harus 4 digit lama atau 6 karakter alfanumerik tanpa huruf I, O, U' };
};

export const sendLocationRequest = async (conn, jid, { contextInfo, options } = {}) => {
    if (!conn?.sendMessage) throw new TypeError('conn.sendMessage wajib');
    if (!jid) throw new TypeError('jid wajib');
    return conn.sendMessage(jid, makeLocationRequestContent({ contextInfo }), options);
};
export const LOCATION_REQUEST_EXPERIMENTAL = 'requestLocationMessage: proto terkonfirmasi, render/server belum terverifikasi';

export const CHAT_THEME_2027_PRESETS = Object.freeze({
    'tahun-baru-2027': 'wallpaper_happy_new_year_2027_001',
    'new-year-2027': 'wallpaper_happy_new_year_2027_001',
    'happy-new-year-2027': 'wallpaper_happy_new_year_2027_001',
    'midnight-2027': 'wallpaper_midnight_2027_001',
    gryffindor: 'wallpaper_lion_HP_001',
    'lion-hp': 'wallpaper_lion_HP_001',
    hufflepuff: 'wallpaper_badger_HP_001',
    'badger-hp': 'wallpaper_badger_HP_001',
    ravenclaw: 'wallpaper_bird_HP_001',
    'bird-hp': 'wallpaper_bird_HP_001',
    slytherin: 'wallpaper_snake_HP_001',
    'snake-hp': 'wallpaper_snake_HP_001'
});
export const resolveChatTheme2027Preset = name => CHAT_THEME_2027_PRESETS[String(name || '').trim().toLowerCase().replace(/[\s_]+/g, '-')] || null;
