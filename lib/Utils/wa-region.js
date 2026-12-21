// Fitur WhatsApp region-locked (luar/dalam Indonesia) — timbunan rz20.
// Bukti: field proto WAProto.proto (terkonfirmasi) + registry region.
// Helper pembayaran TIDAK membuat transaksi uang asli; hanya bentuk pesan.
const req = (v, n) => { if (v === undefined || v === null || v === '') throw new Error(n + ' wajib'); return v; };
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export const WA_REGION_EXPERIMENTAL = 'region: field proto terkonfirmasi, ketersediaan fitur tergantung negara nomor + render WA asli belum terverifikasi di nomor Indonesia';

export const WA_PAYMENT_SERVICES = Object.freeze({
    fbpay: { serviceType: 1, region: 'US', currency: 'USD', label: 'Meta Pay / FBPAY (Amerika Serikat)' },
    novi: { serviceType: 2, region: 'US', currency: 'USD', label: 'Novi (legacy, Amerika Serikat)' },
    upi: { serviceType: 3, region: 'IN', currency: 'INR', label: 'UPI (India)' },
    pix: { serviceType: 4, region: 'BR', currency: 'BRL', label: 'Pix (Brasil)' }
});

export const WA_REGION_FEATURES = Object.freeze([
    { id: 'upi-qr', region: 'IN', name: 'UPI QR image payment', proto: 'upiQrImageMessage=143', status: 'proto-terkonfirmasi', helper: 'makeUpiQrImageContent' },
    { id: 'upi-details', region: 'IN', name: 'UPI payment details', proto: 'paymentDetailsMessage=141 ServiceType.UPI=1', status: 'proto-terkonfirmasi', helper: 'makePaymentDetailsContent' },
    { id: 'payment-reminder-upi', region: 'IN', name: 'Payment reminder (payee VPA UPI)', proto: 'paymentReminderMessage=124', status: 'proto-terkonfirmasi', helper: 'buildPaymentReminder' },
    { id: 'split-payment', region: 'IN/BR', name: 'Split payment', proto: 'splitPaymentMessage=125 splitPaymentUpdateMessage=128', status: 'proto-terkonfirmasi', helper: 'buildSplitPayment' },
    { id: 'pix-invite', region: 'BR', name: 'Pix payment invite', proto: 'paymentInviteMessage=44 ServiceType.PIX=4', status: 'proto-terkonfirmasi', helper: 'makeRegionPaymentInviteContent' },
    { id: 'pix-status-key', region: 'BR', name: 'Pix key di status (CPF/CNPJ/phone/email/EVP)', proto: 'StatusPixKey + InteractiveAnnotation.pixKey=9', status: 'proto-terkonfirmasi', helper: 'makeStatusPixKeyAnnotation' },
    { id: 'fbpay-invite', region: 'US', name: 'Meta Pay payment invite', proto: 'paymentInviteMessage=44 ServiceType.FBPAY=1', status: 'proto-terkonfirmasi', helper: 'makeRegionPaymentInviteContent' },
    { id: 'request-send-payment', region: 'IN/BR/US/SG', name: 'Request/send payment', proto: 'requestPaymentMessage=22 sendPaymentMessage=16', status: 'proto-terkonfirmasi', helper: 'makeRequestPaymentContent' },
    { id: 'meta-ai', region: 'multi', name: 'Meta AI / AiRich / A2UI', proto: 'richResponseMessage botForwardedMessage', status: 'region-bertahap', helper: 'rich-apk/a2ui' },
    { id: 'usernames', region: 'multi', name: 'Username (pengganti nomor)', proto: 'InlineContact.username', status: 'beta-bertahap', helper: 'validateWaUsername' },
    { id: 'channels', region: 'multi', name: 'Channels/newsletter + scheduled', proto: 'newsletterScheduledMessage', status: 'bertahap', helper: 'makeNewsletterScheduledContent' },
    { id: 'status-music', region: 'multi', name: 'Musik di status', proto: 'musicMessage StatusAttribution.Music', status: 'proto-terkonfirmasi', helper: 'makeEmbeddedMusic' },
    { id: 'business-ads', region: 'multi', name: 'Iklan status/channels (Business)', proto: 'StatusPSA campaignId', status: 'server-side', helper: null },
    { id: 'subscriptions-plus', region: 'multi', name: 'Langganan/Plus berbayar', proto: 'SyncActionValue.SubscriptionAction', status: 'beta-bertahap', helper: null }
]);

export const getWaRegionFeatures = region => region
    ? WA_REGION_FEATURES.filter(f => f.region.split('/').includes(String(region).toUpperCase()) || f.region === 'multi')
    : [...WA_REGION_FEATURES];

export const WA_REGION_CURRENCIES = Object.freeze({ IN: 'INR', BR: 'BRL', US: 'USD', SG: 'SGD', ID: 'IDR', MY: 'MYR', MX: 'MXN', GB: 'GBP', EU: 'EUR' });
export const currencyForRegion = region => WA_REGION_CURRENCIES[String(region || '').toUpperCase()] || null;

export const validateUpiVpa = vpa => {
    const s = String(vpa || '').trim().toLowerCase();
    return { valid: /^[a-z0-9._-]{2,}@[a-z]{2,}$/.test(s), vpa: s || null, region: 'IN', service: 'upi' };
};

export const PIX_KEY_TYPES = Object.freeze({ unknown: 0, cpf: 1, cnpj: 2, phone: 3, email: 4, evp: 5 });
export const detectPixKeyType = key => {
    const s = String(key || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'email';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return 'evp';
    const digits = s.replace(/\D/g, '');
    if (digits.length === 11 && !s.startsWith('+')) return 'cpf';
    if (digits.length === 14) return 'cnpj';
    if (s.startsWith('+') && digits.length >= 12) return 'phone';
    return 'unknown';
};

export const makeStatusPixKey = ({ key, keyType, displayName } = {}) => drop({
    key: String(req(key, 'key')),
    keyType: typeof keyType === 'number' ? keyType : PIX_KEY_TYPES[String(keyType || detectPixKeyType(key)).toLowerCase()] ?? 0,
    displayName
});

export const makeStatusPixKeyAnnotation = input => ({ pixKey: makeStatusPixKey(input) });

export const makeRegionPaymentInviteContent = ({ service = 'pix', expiryTimestamp, incentiveEligible, referralId, inviteType } = {}) => {
    const svc = typeof service === 'number'
        ? Object.values(WA_PAYMENT_SERVICES).find(s => s.serviceType === service)
        : WA_PAYMENT_SERVICES[String(service).toLowerCase()];
    if (!svc) throw new Error('service pembayaran tidak dikenal: ' + service + ' (fbpay/novi/upi/pix)');
    return { paymentInviteMessage: drop({
        serviceType: svc.serviceType,
        expiryTimestamp: expiryTimestamp ?? Math.floor(Date.now() / 1000) + 7 * 86400,
        incentiveEligible, referralId,
        inviteType: inviteType === 'mapper' ? 1 : inviteType
    }) };
};

export const parseRegionPaymentMessage = (message = {}) => {
    const m = message.message || message;
    if (m.upiQrImageMessage) return { region: 'IN', service: 'upi', type: 'upiQrImageMessage', isPaymentRequest: !!m.upiQrImageMessage.isPaymentRequest };
    if (m.paymentInviteMessage) {
        const svc = Object.entries(WA_PAYMENT_SERVICES).find(([, s]) => s.serviceType === m.paymentInviteMessage.serviceType);
        return { region: svc?.[1].region || null, service: svc?.[0] || null, type: 'paymentInviteMessage', expiryTimestamp: m.paymentInviteMessage.expiryTimestamp };
    }
    if (m.paymentDetailsMessage) return { region: m.paymentDetailsMessage.serviceType === 1 ? 'IN' : null, service: m.paymentDetailsMessage.serviceType === 1 ? 'upi' : null, type: 'paymentDetailsMessage', transactionId: m.paymentDetailsMessage.transactionId };
    if (m.paymentReminderMessage) return { region: 'IN', service: 'upi', type: 'paymentReminderMessage', payeeVpa: m.paymentReminderMessage.payeeVpa };
    if (m.splitPaymentMessage) return { region: 'IN/BR', service: 'split', type: 'splitPaymentMessage', splitId: m.splitPaymentMessage.splitId };
    if (m.requestPaymentMessage) return { region: null, service: 'request', type: 'requestPaymentMessage', currency: m.requestPaymentMessage.currencyCodeIso4217 };
    return null;
};

// --- Pengirim nyata (socket) — timbunan rz20 ---
// conn.sendRegionPaymentInvite(jid, { service:'pix'|'upi'|'fbpay'|'novi' })
// conn.sendStatusPixKey({ key, displayName, text|image, caption, audience })
// conn.getWaRegionFeatures('BR'|'IN'|...)
const needSend = sock => { if (!sock?.sendMessage) throw new TypeError('sock.sendMessage tidak tersedia'); };
export const sendRegionPaymentInvite = async (sock, jid, input = {}, options = {}) => {
    needSend(sock); req(jid, 'jid');
    return sock.sendMessage(jid, makeRegionPaymentInviteContent(input), options);
};
export const makeStatusPixKeyContent = ({ key, keyType, displayName, text, image, video, caption } = {}) => {
    const interactiveAnnotations = [makeStatusPixKeyAnnotation({ key, keyType, displayName })];
    if (image) return { image: typeof image === 'string' ? { url: image } : image, caption: caption ?? text, interactiveAnnotations };
    if (video) return { video: typeof video === 'string' ? { url: video } : video, caption: caption ?? text, interactiveAnnotations };
    throw new TypeError('sendStatusPixKey: Pix key nempel di image/video status, isi image atau video');
};
export const sendStatusPixKey = async (sock, input = {}, options = {}) => {
    needSend(sock);
    const { audience, statusJidList, ...rest } = input;
    const list = statusJidList ?? audience;
    return sock.sendMessage('status@broadcast', makeStatusPixKeyContent(rest),
        { ...options, ...(list?.length ? { statusJidList: list } : {}) });
};
