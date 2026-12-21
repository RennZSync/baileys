/**
 * wa-agents.js — client WhatsApp Agents API pihak ketiga (rz16).
 *
 * PERINGATAN: API ini BELUM didokumentasikan resmi oleh Meta per
 * 21 Des 2026. Endpoint/bentuk payload berasal dari laporan integrator
 * (api.whatsapp.com/agent/v1). Bisa berubah atau dimatikan Meta kapan
 * saja. Ini jalur resmi Agents (Settings -> Agents di aplikasi, maks 5
 * agent/akun, chat TIDAK E2EE), BUKAN protokol multi-device baileys dan
 * tidak butuh pairing. API key didapat pengguna sendiri dari aplikasi;
 * tidak ada kredensial bawaan di sini.
 */

export const WA_AGENTS_API_BASE = 'https://api.whatsapp.com/agent/v1';
export const WA_AGENTS_API_UNOFFICIAL = 'WhatsApp Agents API belum didokumentasikan resmi Meta; endpoint bisa berubah/dimatikan';
export const WA_AGENTS_TEXT_MAX = 4096;
export const WA_AGENTS_MEDIA_TYPES = Object.freeze(['image', 'audio', 'video', 'document', 'sticker']);

export const createWaAgentsClient = ({ apiKey, baseUrl = WA_AGENTS_API_BASE, fetchImpl = globalThis.fetch } = {}) => {
    if (!apiKey) throw new TypeError('apiKey wajib diisi (dari Settings -> Agents di aplikasi WhatsApp)');
    if (typeof fetchImpl !== 'function') throw new TypeError('fetch tidak tersedia; berikan fetchImpl');
    const request = async (path, payload) => {
        const res = await fetchImpl(`${baseUrl}${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(payload)
        });
        const text = await res.text();
        let body; try { body = JSON.parse(text); } catch { body = text; }
        if (!res.ok) {
            const err = new Error(`WhatsApp Agents API ${res.status}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
            err.status = res.status; err.body = body; throw err;
        }
        return body;
    };
    const sendText = async ({ to, text } = {}) => {
        if (!to) throw new TypeError('to wajib diisi');
        if (typeof text !== 'string' || !text) throw new TypeError('text wajib diisi');
        if (text.length > WA_AGENTS_TEXT_MAX) throw new TypeError(`text maks ${WA_AGENTS_TEXT_MAX} karakter`);
        return request('/messages', { to, type: 'text', text: { body: text } });
    };
    const sendMedia = async ({ to, type, url, caption, filename } = {}) => {
        if (!to) throw new TypeError('to wajib diisi');
        if (!WA_AGENTS_MEDIA_TYPES.includes(type)) throw new TypeError(`type harus salah satu ${WA_AGENTS_MEDIA_TYPES.join('/')}`);
        if (!url) throw new TypeError('url wajib diisi');
        return request('/messages', { to, type, [type]: { link: url, ...(caption ? { caption } : {}), ...(filename ? { filename } : {}) } });
    };
    return { sendText, sendMedia, request, baseUrl, unofficial: WA_AGENTS_API_UNOFFICIAL };
};

export default { createWaAgentsClient, WA_AGENTS_API_BASE, WA_AGENTS_API_UNOFFICIAL, WA_AGENTS_TEXT_MAX, WA_AGENTS_MEDIA_TYPES };
