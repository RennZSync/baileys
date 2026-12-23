const req = (v, m) => { if (v === undefined || v === null || v === '') throw new TypeError(m); return v };
export const WA_EMAIL_XMLNS = 'urn:xmpp:whatsapp:account';
export const WA_EMAIL_CONTEXTS = Object.freeze({ ONBOARDING: 'onboarding', SETTINGS: 'settings' });
export const WA_EMAIL_LIMITS = Object.freeze({ EMAIL_MAX_LENGTH: 320, CODE_LENGTH: 6, LOCALE_MIN_LENGTH: 2, LOCALE_MAX_LENGTH: 3 });
export const WA_EMAIL_ERROR_CODES = Object.freeze({ FORBIDDEN: 403, LOCKOUT: 534, CODE_EXPIRED: 535, CODE_INCORRECT: 536, TOO_MANY_RETRIES: 537 });
const iq = (type, content) => ({ tag: 'iq', attrs: { to: 's.whatsapp.net', type, xmlns: WA_EMAIL_XMLNS }, content });
const ctxNode = context => context === undefined ? [] : [{ tag: 'context', attrs: {}, content: req(context, 'context wajib') }];
export const buildGetEmailIq = () => iq('get', [{ tag: 'email', attrs: {} }]);
export const buildSetEmailIq = (email, context) => {
    req(email, 'email wajib');
    if (String(email).length > WA_EMAIL_LIMITS.EMAIL_MAX_LENGTH) throw new TypeError('email kepanjangan');
    return iq('set', [{ tag: 'email', attrs: {}, content: [...ctxNode(context), { tag: 'email_address', attrs: {}, content: String(email) }] }]);
};
const locale = (field, value) => {
    req(value, field + ' wajib');
    if (String(value).length < 2 || String(value).length > 3) throw new TypeError(field + ' harus 2-3 karakter');
    return String(value);
};
export const buildRequestEmailVerificationCodeIq = ({ languageCode, localeCode } = {}) => iq('set', [{ tag: 'verify_email', attrs: {}, content: [
    { tag: 'lg', attrs: {}, content: locale('languageCode', languageCode) },
    { tag: 'lc', attrs: {}, content: locale('localeCode', localeCode) }
] }]);
export const buildVerifyEmailCodeIq = code => {
    if (String(req(code, 'code wajib')).length !== WA_EMAIL_LIMITS.CODE_LENGTH) throw new TypeError('code harus 6 karakter');
    return iq('set', [{ tag: 'verify_email', attrs: {}, content: [{ tag: 'code', attrs: {}, content: String(code) }] }]);
};
export const buildConfirmEmailIq = context => iq('set', [{ tag: 'confirm_email', attrs: {}, ...(context !== undefined ? { content: ctxNode(context) } : {}) }]);
const child = (node, tag) => (Array.isArray(node?.content) ? node.content : []).find(n => n?.tag === tag);
const text = node => typeof node?.content === 'string' ? node.content : null;
export const parseEmailStatus = result => {
    const emailNode = child(result, 'email');
    if (!emailNode) return { email: null, verified: false, confirmed: false };
    return { email: text(child(emailNode, 'email_address')), verified: emailNode.attrs?.verified === 'true', confirmed: text(child(emailNode, 'confirmed')) === 'true' };
};
export const parseEmailVerifyCodeResult = result => {
    const emailNode = child(result, 'email');
    if (!emailNode) return { verified: false, autoVerifyFailed: false, email: null };
    return { verified: emailNode.attrs?.do_verify === 'true', autoVerifyFailed: text(child(emailNode, 'auto_verify')) === 'fail', email: text(child(emailNode, 'email_address')) };
};
export const classifyUnavailablePlaceholder = (node = {}) => {
    const type = node.attrs?.type || node.type;
    if (type === 'sender_drop') return { kind: 'sender_drop', resend: false };
    if (type === 'view_once') return { kind: 'view_once', resend: false };
    const kids = Array.isArray(node.content) ? node.content : [];
    if (kids.some(n => n?.tag === 'bot')) return { kind: 'bot', resend: false };
    if (node.attrs?.hosted === 'true') return { kind: 'hosted', resend: false };
    return { kind: type || 'other', resend: true };
};
export const WA_GAP_FEATURES = Object.freeze([
    ['coex-cloud-api', 'Coexistence WA Business mobile ke Cloud API (hosted :99)', 'belum'],
    ['mobile-primary-companion', 'Mobile-primary link/host/revoke companion sendiri', 'belum'],
    ['pqxdh', 'PQXDH ML-KEM-1024 sesi Signal 1:1', 'belum'],
    ['noise-pq', 'Noise PQ ML-KEM-512 opt-in', 'belum'],
    ['abprops-catalogue', 'Katalog AB props WA Web 2151+14', 'sebagian'],
    ['email-account', 'Email akun get/set/verify/confirm (mobile-only)', 'helper-iq'],
    ['broadcast-list', 'Broadcast list Business set/remove/send', 'sebagian'],
    ['bot-coordinator', 'Bot list/profile/sendPrompt/chunk decrypt terpadu', 'sebagian'],
    ['newsletter-plaintext-media', 'Newsletter upload/download media plaintext reusable', 'ada'],
    ['scheduled-send-api', 'send scheduleAt timer lokal + fondasi scheduled server conditionalReveal/meta (belum ter-wire send, belum tes WA asli)', 'sebagian'],
    ['history-sink', 'History sync streaming sink per item', 'ada'],
    ['placeholder-resend', 'Placeholder unavailable resend + sender_drop', 'sebagian'],
    ['media-reupload', 'requestMediaReupload media 404/410', 'ada'],
    ['mex-argo', 'Decoder MEX argo wire type', 'sebagian'],
    ['join-group-link-pending', 'joinGroupViaLink status joined/pending', 'ada'],
    ['sticker-pack-send', 'Kirim sticker pack builder lengkap', 'ada'],
    ['trusted-contact-token', 'Trusted contact token coordinator', 'belum'],
    ['store-packages', 'Store Redis/Mongo/MySQL/Postgres paket terpisah', 'sebagian'],
    ['native-crypto', 'Akselerator crypto Rust/WASM X25519+XEdDSA', 'belum'],
    ['media-utils', 'Media processor thumbnail/waveform/voice-note', 'sebagian'],
    ['voip-packages', 'VoIP MLow/SRTP/STUN/WebRTC paket terpisah', 'sebagian'],
    ['wam-plugin', 'Plugin WAM telemetry anti-fingerprint', 'sebagian'],
    ['fake-server', 'Fake WA server in-process buat e2e', 'belum'],
    ['mcp-server', 'MCP server multi-session dev-only', 'belum'],
    ['multi-session-write-behind', 'Multi-session scale + write-behind store', 'belum'],
    ['incoming-node-filter', 'Incoming node handler/filter ignoreKey', 'ada'],
    ['proxy-mobile', 'Proxy HTTP transport mobile', 'belum'],
    ['offline-resume-loop', 'Offline resume pull loop sampai drain', 'sebagian'],
    ['sound-sticker-send', 'Kirim sound sticker audio tap-to-play', 'ada'],
    ['sticker-manager-bulk', 'Sticker manager bulk favorit sync stickerAction', 'sebagian'],
    ['gif-to-sticker', 'GIF ke animated webp sticker via ffmpeg', 'ada'],
    ['call-screening', 'Call screening ring/screening/silence voice', 'belum'],
    ['calendar-call-plugin', 'Calendar plug-in panggilan Google/Outlook', 'belum'],
    ['channel-insights', 'Channel update insights per postingan', 'belum'],
    ['ai-theme-background', 'Meta AI chat theme + video-call background prompt', 'belum'],
    ['travel-esim', 'Travel eSIM dalam WA', 'belum'],
    ['third-party-groups', 'Third-party group chats Eropa', 'belum'],
    ['voice-chat', 'Voice chat grup lightweight start + join invite joinable (wave jangan accept)', 'sebagian'],
    ['original-quality-plus', 'Kirim media original quality WA Plus', 'belum'],
    ['loop-short-videos', 'Loop video pendek otomatis Android beta 2.27.1.5 (pengaturan klien, default aktif)', 'belum'],
    ['email-reminders', 'Email reminders pesan/panggilan tak terkirim opt-in default mati (perlu email tertaut)', 'belum'],
    ['zaps-instant', 'Zaps foto/video instan 24 jam Android beta (makeZapContent ada, render klien belum)', 'sebagian'],
    ['emoji-keyboard-redesign', 'Keyboard emoji/GIF/sticker redesain Android beta 2.27.1.3 (UI klien)', 'belum'],
    ['chat-bar-redesign-ios', 'Chat bar redesain iOS beta (UI klien)', 'belum'],
    ['collaboration-themes', 'Tema kolaborasi Harry Potter + Tahun Baru 2027 (preset nama ada, aset server belum)', 'sebagian'],
    ['scheduled-messages-shortcut', 'Shortcut scheduled messages chat bar redesain Android beta 2.27.1.6 (UI klien, selalu kelihatan)', 'belum'],
    ['scheduled-messages-server', 'Scheduled messages server 10 menit-14 hari, edit teks/waktu sebelum kirim, grup member saat jadwal', 'sebagian'],
    ['chat-bar-redesign-android', 'Chat bar redesain Android beta 2.26.49.5 (UI klien)', 'belum'],
    ['zaps-camera-filters', 'Filter kamera Zaps 12 filter + blokir screenshot (UI klien)', 'belum']
].map(([id, name, status]) => Object.freeze({ id, name, status })));
export const getWaGapFeatures = status => status ? WA_GAP_FEATURES.filter(f => f.status === status) : [...WA_GAP_FEATURES];
