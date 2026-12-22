export const ACCOUNT_FAILURE_REASON = Object.freeze({
    GENERIC_FAILURE: 400,
    NOT_AUTHORIZED: 401,
    TEMP_BANNED: 402,
    LOCKED: 403,
    CLIENT_TOO_OLD: 405,
    BANNED: 406,
    BAD_USER_AGENT: 409,
    INTERNAL_SERVER_ERROR: 500,
    EXPERIMENTAL: 501,
    SERVICE_UNAVAILABLE: 503
});

const KINDS = Object.freeze({
    400: 'generic', 401: 'not-authorized', 402: 'temporary-ban',
    403: 'locked', 405: 'client-too-old', 406: 'banned',
    409: 'bad-user-agent', 500: 'internal-error',
    501: 'experimental', 503: 'service-unavailable'
});
const NAMES = Object.freeze(Object.fromEntries(Object.entries(ACCOUNT_FAILURE_REASON).map(([n, r]) => [r, n])));
const LOGOUT = new Set([401, 403, 406]);
const RETRY = new Set([400, 402, 500, 501, 503]);
const ENFORCE = /^[A-Z][A-Z0-9_]{0,63}$/;
const CAPS = new Set(['NONE','FIRST_WARNING','SECOND_WARNING','CAPPED']);

const num = v => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
const text = v => (v === undefined || v === null ? null : String(v));
const nowMs = v => {
    const n = v instanceof Date ? v.getTime() : Number(v);
    return Number.isFinite(n) ? n : Date.now();
};
const stampMs = v => {
    if (v instanceof Date) return v.getTime();
    const n = num(v);
    if (n !== null) return n > 0 ? (n > 1e12 ? n : n * 1000) : null;
    if (typeof v === 'string' && v.trim()) {
        const p = Date.parse(v);
        return Number.isFinite(p) ? p : null;
    }
    return null;
};
const flag = v => v === true || v === 1 || v === '1' || v === 'true';

export const parseAccountFailure = (input, now = Date.now()) => {
    if (input && typeof input === 'object' && typeof input.kind === 'string' && typeof input.reason === 'number') return input;
    if (input?.data?.failure && typeof input.data.failure === 'object') return parseAccountFailure(input.data.failure, now);
    const attrs = input?.attrs && typeof input.attrs === 'object' ? input.attrs
        : input?.data?.attrs && typeof input.data.attrs === 'object' ? input.data.attrs
        : input?.data && typeof input.data === 'object' ? input.data
        : input && typeof input === 'object' ? input : {};
    const reason = num(attrs.reason) ?? ACCOUNT_FAILURE_REASON.GENERIC_FAILURE;
    const kind = KINDS[reason] ?? 'unknown';
    const cur = nowMs(now);
    const temporary = kind === 'temporary-ban';
    const expireSeconds = num(attrs.expire);
    const expiresAt = temporary && expireSeconds !== null ? new Date(cur + Math.max(0, expireSeconds) * 1000) : null;
    const remainingMs = expiresAt ? Math.max(0, expiresAt.getTime() - cur) : null;
    const header = text(attrs.logout_message_header);
    const subtext = text(attrs.logout_message_subtext);
    const locale = text(attrs.logout_message_locale);
    return {
        reason,
        name: NAMES[reason] ?? 'UNKNOWN',
        kind,
        permanent: reason === ACCOUNT_FAILURE_REASON.BANNED,
        temporary,
        expired: temporary && expiresAt ? remainingMs === 0 : false,
        shouldLogout: LOGOUT.has(reason),
        retryable: RETRY.has(reason),
        code: num(attrs.code),
        expireSeconds,
        expiresAt,
        remainingMs,
        message: text(attrs.message),
        url: text(attrs.url),
        location: text(attrs.location),
        logoutMessage: header !== null || subtext !== null || locale !== null ? { header, subtext, locale } : null,
        attrs: { ...attrs }
    };
};

export const parseReachoutTimelock = (response, { now = Date.now(), fallbackMs = 0 } = {}) => {
    if (response && typeof response === 'object' && typeof response.isActive === 'boolean' && 'enforcementType' in response && !('is_active' in response)) {
        const cur = nowMs(now);
        const ends = stampMs(response.timeEnforcementEnds);
        const remainingMs = response.isActive && ends ? Math.max(0, ends - cur) : null;
        return {
            isActive: response.isActive,
            timeEnforcementEnds: ends ? new Date(ends) : undefined,
            enforcementType: ENFORCE.test(response.enforcementType || '') ? response.enforcementType : 'DEFAULT',
            remainingMs,
            expired: response.isActive && ends ? remainingMs === 0 : false
        };
    }
    const data = response?.data && typeof response.data === 'object' ? response.data
        : response && typeof response === 'object' ? response : {};
    const isActive = flag(data.is_active ?? data.isActive);
    const cur = nowMs(now);
    let timeEnforcementEnds;
    if (isActive) {
        const ends = stampMs(data.time_enforcement_ends ?? data.timeEnforcementEnds);
        if (ends !== null && ends > 0) timeEnforcementEnds = new Date(ends);
        else if (fallbackMs > 0) timeEnforcementEnds = new Date(cur + fallbackMs);
    }
    const rawType = data.enforcement_type ?? data.enforcementType;
    const remainingMs = isActive && timeEnforcementEnds ? Math.max(0, timeEnforcementEnds.getTime() - cur) : null;
    return {
        isActive,
        timeEnforcementEnds,
        enforcementType: ENFORCE.test(rawType || '') ? rawType : 'DEFAULT',
        remainingMs,
        expired: isActive && timeEnforcementEnds ? remainingMs === 0 : false
    };
};

export const parseNewChatMessageCap = (response) => {
    if (response && typeof response === 'object' && typeof response.capped === 'boolean' && typeof response.warned === 'boolean' && !('capping_status' in response) && !('total_quota' in response)) return response;
    const data = response?.data && typeof response.data === 'object' ? response.data : response;
    const totalQuota = num(data?.total_quota);
    const usedQuota = num(data?.used_quota);
    const rawStatus = data?.capping_status ?? data?.status;
    const status = CAPS.has(rawStatus) ? rawStatus : 'NONE';
    const unlimited = totalQuota === null || totalQuota < 0;
    return {
        status,
        capped: status === 'CAPPED',
        warned: status === 'FIRST_WARNING' || status === 'SECOND_WARNING',
        unlimited,
        totalQuota: totalQuota ?? undefined,
        usedQuota: usedQuota ?? undefined,
        remaining: unlimited ? null : Math.max(totalQuota - (usedQuota ?? 0), 0),
        cycleStart: num(data?.cycle_start_timestamp) ?? undefined,
        cycleEnd: num(data?.cycle_end_timestamp) ?? undefined,
        serverTime: num(data?.server_sent_timestamp) ?? undefined,
        oteStatus: data?.ote_status,
        mvStatus: data?.mv_status,
        subscriptionStatus: data?.subscription_status,
        response: response ?? null
    };
};

export const buildAccountStatus = ({ failure = null, reachoutTimeLock = null, capping = null, errors = null, now = Date.now() } = {}) => {
    const cur = nowMs(now);
    const failureInfo = failure ? parseAccountFailure(failure, cur) : null;
    const reachout = reachoutTimeLock ? parseReachoutTimelock(reachoutTimeLock, { now: cur }) : null;
    const cap = capping ? parseNewChatMessageCap(capping) : null;
    const reachoutActive = Boolean(reachout?.isActive && (!reachout.timeEnforcementEnds || reachout.timeEnforcementEnds.getTime() > cur));
    const reachoutInfo = reachout ? {
        ...reachout,
        isActive: reachoutActive,
        remainingMs: reachoutActive ? reachout.remainingMs : null,
        expired: Boolean(reachout.isActive && !reachoutActive)
    } : null;
    const temporaryFailure = failureInfo?.kind === 'temporary-ban';
    const temporaryRemainingMs = failureInfo?.expiresAt ? Math.max(0, failureInfo.expiresAt.getTime() - cur) : failureInfo?.remainingMs ?? null;
    const temporaryBanActive = Boolean(temporaryFailure && (failureInfo.expiresAt === null || temporaryRemainingMs > 0));
    const temporaryBan = temporaryFailure ? {
        active: temporaryBanActive,
        expired: !temporaryBanActive,
        code: failureInfo.code,
        expireSeconds: failureInfo.expireSeconds,
        expiresAt: failureInfo.expiresAt,
        remainingMs: temporaryRemainingMs,
        message: failureInfo.message,
        url: failureInfo.url,
        reason: failureInfo.reason
    } : null;
    const permanentBan = failureInfo?.kind === 'banned';
    const locked = failureInfo?.kind === 'locked';
    const notAuthorized = failureInfo?.kind === 'not-authorized';
    const blocked = permanentBan || locked || notAuthorized || temporaryBanActive;
    const restrictive = failureInfo && !temporaryFailure ? failureInfo : null;
    const hasData = Boolean(failureInfo || reachout || cap);
    let status = 'unknown';
    if (permanentBan) status = 'banned';
    else if (locked) status = 'locked';
    else if (notAuthorized) status = 'not-authorized';
    else if (temporaryBanActive) status = 'temporarily-banned';
    else if (restrictive) status = failureInfo.kind;
    else if (reachoutActive) status = 'restricted';
    else if (cap?.capped) status = 'capped';
    else if (cap?.warned) status = 'warned';
    else if (hasData) status = 'healthy';
    const notes = [];
    if (permanentBan) notes.push('Akun diblokir permanen oleh WhatsApp');
    else if (locked) notes.push('Akun dikunci oleh WhatsApp');
    else if (notAuthorized) notes.push('Akun tidak terotorisasi, login ulang');
    else if (temporaryBanActive) notes.push(temporaryBan.expireSeconds !== null ? `Akun dibanned sementara (${temporaryBan.expireSeconds} detik)` : 'Akun dibanned sementara');
    else if (restrictive) notes.push(`Koneksi ditolak: ${restrictive.kind}`);
    if (reachoutActive) notes.push('Akun sedang dibatasi sementara untuk menjalankan fitur tertentu');
    if (cap?.capped) notes.push('Akunmu sedang di-cap untuk chat baru, rem dulu');
    else if (cap?.warned) notes.push('Akunmu sudah diperingatkan soal chat baru');
    const errList = errors && typeof errors === 'object' ? Object.entries(errors).filter(([, v]) => v) : [];
    for (const [name, message] of errList) notes.push(`Gagal cek ${name}: ${message}`);
    if (!hasData && !errList.length) notes.push('Status akun tidak dapat diverifikasi');
    else if (!hasData) notes.push('Status akun tidak dapat diverifikasi, dua-duanya gagal');
    else if (status === 'healthy' && errList.length) notes.push('Akunmu sehat dari cek yang berhasil, sisanya gagal');
    else if (!notes.length) notes.push('Akunmu sehat untuk chat baru');
    return {
        status,
        healthy: status === 'healthy',
        blocked,
        restricted: reachoutActive || blocked,
        warned: Boolean(cap?.warned),
        capped: Boolean(cap?.capped),
        permanentBan,
        locked,
        notAuthorized,
        temporaryBan,
        temporarySuspension: reachoutActive ? reachoutInfo : null,
        reachoutTimeLock: reachoutInfo,
        capping: cap,
        failure: failureInfo,
        verified: hasData,
        errors: errList.length ? Object.fromEntries(errList) : null,
        notes
    };
};

const OTE = new Set(['NOT_ELIGIBLE','ELIGIBLE','ACTIVE_IN_CURRENT_CYCLE','EXHAUSTED']);
const MV = new Set(['NOT_ELIGIBLE','NOT_ACTIVE','ACTIVE','ACTIVE_UPGRADE_AVAILABLE']);
const ENFORCE_TYPES = new Set(['DEFAULT','WEB_COMPANION_ONLY','BIZ_QUALITY']);
export const extractArgoStrings = (content, max = 100) => {
    const buf = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : Buffer.from(String(content ?? ''), 'latin1');
    const out = [];
    let cur = '';
    for (const byte of buf) {
        if (byte >= 0x20 && byte < 0x7f) cur += String.fromCharCode(byte);
        else { if (cur.length >= 3) out.push(cur); cur = ''; }
        if (out.length >= max) break;
    }
    if (cur.length >= 3 && out.length < max) out.push(cur);
    return out;
};
export const parseArgoAccountResponse = (content, dataPath) => {
    const buf = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : Buffer.from(String(content ?? ''), 'latin1');
    if (!buf.length) return null;
    const strings = extractArgoStrings(buf);
    const joined = strings.join(' ');
    const stamps = [...joined.matchAll(/1[0-9]{9}/g)].map(m => Number(m[0])).slice(0, 8);
    if (dataPath === 'xwa2_message_capping_info') {
        const enums = strings.filter(s => CAPS.has(s) || OTE.has(s) || MV.has(s));
        if (!enums.length && !stamps.length) return null;
        const status = enums.find(s => CAPS.has(s)) || 'NONE';
        const ote = enums.find(s => OTE.has(s));
        const mv = enums.filter(s => MV.has(s)).at(-1);
        return {
            capping_status: status,
            ote_status: ote,
            mv_status: mv,
            cycle_start_timestamp: stamps[0],
            cycle_end_timestamp: stamps[1],
            server_sent_timestamp: stamps[2],
            argo_strings: strings
        };
    }
    if (dataPath === 'xwa2_fetch_account_reachout_timelock') {
        const type = strings.find(s => ENFORCE_TYPES.has(s) || /^BIZ_COMMERCE_VIOLATION_[A-Z_]+$/.test(s));
        const ends = stamps.find(s => s * 1000 > Date.now() - 86400000);
        const isActive = Boolean((type && type !== 'DEFAULT') || ends);
        return {
            is_active: isActive,
            time_enforcement_ends: isActive && ends ? ends : undefined,
            enforcement_type: type || 'DEFAULT',
            argo_strings: strings
        };
    }
    if (typeof dataPath === 'string' && dataPath.startsWith('xwa2_newsletter_')) {
        const jid = joined.match(/\d+@newsletter/)?.[0];
        if (!jid) return null;
        const state = strings.find(s => ['ACTIVE', 'INACTIVE', 'DELETED', 'SUSPENDED'].includes(s)) || 'ACTIVE';
        return { id: jid, jid, state, status: state, argo_strings: strings };
    }
    return null;
};
