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
export const WA_AGENTS_RECEIVE_EXPERIMENTAL = 'Agents receive: endpoint long-poll/polling belum terkonfirmasi bukti; handler generik + polling hanya ke path yang diberikan pengguna';

// Normalisasi event masuk Agents API secara generik/eksperimental.
// Bentuk payload receive resmi belum terkonfirmasi, jadi parser ini
// toleran: array, { messages: [...] }, { events: [...] }, atau satu
// objek pesan { id, from/to, type, text:{body}|text, timestamp }.
export const parseWaAgentsEvent = (payload) => {
    const list = Array.isArray(payload) ? payload
        : Array.isArray(payload?.messages) ? payload.messages
        : Array.isArray(payload?.events) ? payload.events
        : payload && typeof payload === 'object' ? [payload] : [];
    return list.filter(m => m && typeof m === 'object').map(m => ({
        id: m.id ?? m.message_id ?? m.messageId ?? null,
        from: m.from ?? m.sender ?? null,
        to: m.to ?? m.recipient ?? null,
        type: m.type ?? (m.text ? 'text' : 'unknown'),
        text: typeof m.text === 'string' ? m.text : m.text?.body ?? m.body ?? null,
        media: WA_AGENTS_MEDIA_TYPES.includes(m.type) ? (m[m.type] ?? null) : null,
        timestamp: m.timestamp ?? m.ts ?? null,
        raw: m
    }));
};

// Handler receive generik: dedupe per id (bounded), dispatch ke
// onMessage per event / onEvent sekali per payload. Cocok ditempel ke
// webhook/long-poll apa pun yang pengguna punya buktinya.
export const createWaAgentsReceiveHandler = ({ onMessage, onEvent, dedupeLimit = 1000 } = {}) => {
    if (typeof onMessage !== 'function' && typeof onEvent !== 'function') {
        throw new TypeError('onMessage atau onEvent wajib diisi');
    }
    const seen = new Set();
    return async (payload) => {
        const events = parseWaAgentsEvent(payload).filter(ev => {
            if (!ev.id) return true;
            if (seen.has(ev.id)) return false;
            seen.add(ev.id);
            if (seen.size > dedupeLimit) seen.delete(seen.values().next().value);
            return true;
        });
        if (onEvent) await onEvent(events, payload);
        if (onMessage) for (const ev of events) await onMessage(ev);
        return events;
    };
};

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
    // Polling receive EKSPERIMENTAL: path WAJIB diberikan pengguna dari
    // bukti/capture sendiri — library tidak mengarang endpoint receive.
    // GET {baseUrl}{path} berulang, event dinormalisasi + dedupe,
    // berhenti saat signal abort / maxPolls tercapai.
    const pollMessages = async ({ path, intervalMs = 5000, maxPolls = Infinity, signal, onMessage, onEvent, onError } = {}) => {
        if (!path || typeof path !== 'string') {
            throw new TypeError('path polling wajib diisi eksplisit (endpoint receive Agents belum terkonfirmasi; jangan tebak)');
        }
        const handler = createWaAgentsReceiveHandler({ onMessage, onEvent });
        let polls = 0;
        let received = 0;
        while (polls < maxPolls && !signal?.aborted) {
            polls++;
            try {
                const res = await fetchImpl(`${baseUrl}${path}`, {
                    method: 'GET',
                    headers: { authorization: `Bearer ${apiKey}` },
                    signal
                });
                const text = await res.text();
                let body; try { body = JSON.parse(text); } catch { body = text; }
                if (!res.ok) {
                    const err = new Error(`WhatsApp Agents API ${res.status}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
                    err.status = res.status; err.body = body; throw err;
                }
                received += (await handler(body)).length;
            } catch (err) {
                if (signal?.aborted || err?.name === 'AbortError') break;
                if (onError) await onError(err);
                else throw err;
            }
            if (polls < maxPolls && !signal?.aborted && intervalMs > 0) {
                await new Promise(resolve => setTimeout(resolve, intervalMs));
            }
        }
        return { polls, received, experimental: WA_AGENTS_RECEIVE_EXPERIMENTAL };
    };
    return {
        sendText, sendMedia, request, pollMessages,
        createReceiveHandler: createWaAgentsReceiveHandler,
        baseUrl, unofficial: WA_AGENTS_API_UNOFFICIAL,
        receiveExperimental: WA_AGENTS_RECEIVE_EXPERIMENTAL
    };
};

export default { createWaAgentsClient, parseWaAgentsEvent, createWaAgentsReceiveHandler, WA_AGENTS_API_BASE, WA_AGENTS_API_UNOFFICIAL, WA_AGENTS_TEXT_MAX, WA_AGENTS_MEDIA_TYPES, WA_AGENTS_RECEIVE_EXPERIMENTAL };
