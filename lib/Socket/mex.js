import { Boom } from '@hapi/boom';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';
import { parseArgoAccountResponse } from '../Utils/wa-account.js';
import { decodeMexArgo, isBinaryArgoPayload, registerMexArgoSchema, unregisterMexArgoSchema, getMexArgoSchema } from './mex-argo.js';
export { registerMexArgoSchema, unregisterMexArgoSchema, getMexArgoSchema };
const wMexQuery = (variables, queryId, query, generateMessageTag) => {
    return query({
        tag: 'iq',
        attrs: {
            id: generateMessageTag(),
            type: 'get',
            to: S_WHATSAPP_NET,
            xmlns: 'w:mex'
        },
        content: [
            {
                tag: 'query',
                attrs: { query_id: queryId },
                content: Buffer.from(JSON.stringify({ variables }), 'utf-8')
            }
        ]
    });
};
const extractJson = (content) => {
    const raw = Buffer.isBuffer(content) ? content.toString('utf-8') : String(content ?? '');
    const starts = [raw.indexOf('{'), raw.indexOf('[')].filter(i => i >= 0);
    if (!starts.length) return null;
    const start = Math.min(...starts);
    const text = raw.slice(start);
    try { return JSON.parse(text); } catch { }
    let depth = 0, inStr = false, esc = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{' || c === '[') depth++;
        else if (c === '}' || c === ']') {
            depth--;
            if (depth === 0) {
                try { return JSON.parse(text.slice(0, i + 1)); } catch { return null; }
            }
        }
    }
    return null;
};
export const parseMexArgoErrorText = (content) => {
    const raw = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : Buffer.from(String(content ?? ''), 'latin1');
    const text = raw.toString('latin1');
    if (!text.includes('error_code') && !text.includes('Not Authorized')) return null;
    const runs = text.match(/[\x20-\x7e]{3,}/g) ?? [];
    const message = runs.find(r => /not authorized/i.test(r))?.trim()
        || runs.find(r => r.length > 8 && !/^(error_code|is_retryable|severity|CRITICAL|extensions|message|path)$/.test(r.trim()))?.trim();
    if (!message) return null;
    const clean = message.replace(/^[^A-Za-z]+/, '').replace(/^.(?=Not Authorized)/, '').slice(0, 200);
    const notAuthorized = /not authorized/i.test(clean);
    return { message: clean, statusCode: notAuthorized ? 403 : 400, extensions: { error_code: notAuthorized ? 403 : 400, severity: text.includes('CRITICAL') ? 'CRITICAL' : undefined } };
};
export const parseMexNotificationPayload = (content, opName, format) => {
    if (Array.isArray(content) || content === null || content === undefined) throw new Boom('mex notification payload is empty', { statusCode: 400 });
    const buf = typeof content === 'string' ? Buffer.from(content, 'binary') : Buffer.from(content);
    if (format === 'argo' || isBinaryArgoPayload(buf)) {
        try {
            const decoded = decodeMexArgo(buf, opName, opName);
            return { data: decoded.hasEnvelope ? decoded.data : decoded.data, errors: decoded.errors };
        } catch {}
        const json = extractJson(buf);
        if (json) return json;
        const argoErr = parseMexArgoErrorText(buf);
        if (argoErr) return { data: null, errors: [argoErr] };
        throw new Boom(`unsupported Argo mex notification schema for ${opName || 'unknown'}`, { statusCode: 502 });
    }
    return JSON.parse(buf.toString());
};
export const executeWMexQuery = async (variables, queryId, dataPath, query, generateMessageTag) => {
    const result = await wMexQuery(variables, queryId, query, generateMessageTag);
    const child = getBinaryNodeChild(result, 'result');
    if (child?.content) {
        const isArgo = child.attrs?.format === 'argo' || isBinaryArgoPayload(child.content);
        let data = isArgo ? null : extractJson(child.content);
        if (!data && isArgo && child.content instanceof Uint8Array) {
            try {
                const decoded = decodeMexArgo(child.content, queryId, dataPath);
                if (decoded.hasEnvelope || decoded.errors.length || decoded.data !== null) data = decoded;
            } catch {}
            if (!data) data = extractJson(child.content);
        }
        if (!data) {
            const opName = { xwa2_fetch_account_reachout_timelock: 'FetchReachoutTimelock', xwa2_message_capping_info: 'FetchNewChatMessageCappingInfo' }[dataPath];
            let argoError = null;
            if (opName) {
                try {
                    const { decodeMexArgoResponse, resolveMexArgoWireType } = await import('../Utils/mex-argo/index.js');
                    const wire = resolveMexArgoWireType(opName);
                    if (wire) data = decodeMexArgoResponse(Buffer.isBuffer(child.content) ? child.content : Buffer.from(String(child.content), 'binary'), wire);
                } catch (e) { argoError = e; }
            }
            if (!data) {
                const fallback = parseArgoAccountResponse(child.content, dataPath);
                if (fallback) data = { data: { [dataPath]: fallback } };
            }
            if (!data && argoError) data = null;
        }
        if (!data) {
            const argoErr = parseMexArgoErrorText(child.content);
            if (argoErr) data = { data: null, errors: [argoErr] };
        }
        if (!data) {
            const raw = Buffer.isBuffer(child.content) ? child.content : Buffer.from(String(child.content));
            const preview = raw.toString('latin1').slice(0, 100).replace(/[^\x20-\x7e]/g, '.');
            throw new Boom(`Server returned a non-JSON response for ${dataPath || queryId} format=${child.attrs?.format || '-'} (preview: ${preview})`, { statusCode: 502, data: { queryId, dataPath, format: child.attrs?.format, preview, length: raw.length } });
        }
        let response = dataPath ? data?.data?.[dataPath] : data?.data;
        if (typeof response === 'undefined' && data?.data && typeof data.data === 'object') {
            const keys = Object.keys(data.data);
            if (keys.length === 1) response = data.data[keys[0]];
        }
        if (typeof response === 'undefined' && data && typeof data === 'object' && ('is_active' in data || 'capping_status' in data || 'total_quota' in data)) response = data;
        if (typeof response !== 'undefined' && response !== null) return response;
        if (data.errors && data.errors.length > 0) {
            const errorMessages = data.errors.map((err) => err.message || 'Unknown error').join(', ');
            const firstError = data.errors[0];
            const errorCode = firstError.extensions?.error_code || 400;
            throw new Boom(`GraphQL server error: ${errorMessages} (${dataPath || queryId})`, { statusCode: errorCode, data: { ...firstError, queryId, dataPath, sent: variables } });
        }
        if (typeof response !== 'undefined') return response;
    }
    const action = (dataPath || '').startsWith('xwa2_')
        ? dataPath.substring(5).replace(/_/g, ' ')
        : dataPath?.replace(/_/g, ' ');
    throw new Boom(`Failed to ${action}, unexpected response structure.`, { statusCode: 502, data: { queryId, dataPath, result } });
};
//# sourceMappingURL=mex.js.map
