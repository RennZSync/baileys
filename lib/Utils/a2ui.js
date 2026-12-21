/**
 * a2ui.js — widget A2UI (Agent-to-UI) lewat interactiveMessage.bloksWidget.
 *
 * Builder deklaratif (Text, Image, Video, Button, Card, Column, Row, Divider,
 * CheckBox, TextField, ChoicePicker) + listCard, lalu dikirim sebagai
 * interactiveMessage dengan field bloksWidget (proto field 8 di proto kita,
 * di luar oneof; fork lain mengklaim field 17 — nomor asli WA belum
 * terkonfirmasi APK) dan node <biz> native_flow.
 *
 * rz18: data bloksWidget = array envelope A2UI v0.9 resmi
 * [{version,createSurface{surfaceId,catalogId}},{version,updateComponents
 * {surfaceId,components}}] dengan katalog basic a2ui.org. Format lama
 * (components nempel di createSurface) hanya lewat legacy:true.
 *
 * PERINGATAN (sama seperti rich-*.js): format ini internal WhatsApp dan tidak
 * dijamin dirender di semua client — relayMessage bisa sukses tanpa error
 * walau widget tidak tampil di sisi penerima.
 *
 * Pakai:
 *   const ui = new A2UI()
 *   const t = ui.text('Halo', { variant: 'h1' })
 *   ui.root([t])
 *   await sock.sendA2UI(jid, { a2ui: ui, bodyText: 'Widget' })
 *   // atau: sendA2UIWidget(sock, jid, { a2ui: ui })
 */
import { randomBytes, randomUUID } from 'crypto';

const DEFAULT_CATALOG_ID = 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json';
export const A2UI_BASIC_CATALOG_ID = DEFAULT_CATALOG_ID;
const TEXT_VARIANTS = ['h1', 'h2', 'h3', 'h4', 'h5', 'caption', 'body'];
const IMAGE_VARIANTS = ['icon', 'avatar', 'smallFeature', 'mediumFeature', 'largeFeature', 'header'];
const IMAGE_FITS = ['contain', 'cover', 'fill', 'none', 'scaleDown'];
const BUTTON_FLOW = { quick_reply: 'quick_reply', cta_url: 'cta_url', cta_call: 'cta_call', cta_copy: 'cta_copy', cta_catalog: 'cta_catalog', catalog_message: 'catalog_message', open_webview: 'message_with_link', galaxy_message: 'galaxy_message' };
const flowNameOf = (buttons = []) => {
    const flows = [...new Set(buttons.map(b => BUTTON_FLOW[b?.name]).filter(Boolean))];
    return flows.length === 1 && buttons.length ? flows[0] : 'mixed';
};

export class A2UI {
    constructor({ catalogId = DEFAULT_CATALOG_ID, version = 'v0.9' } = {}) {
        this._version = version;
        this._catalogId = catalogId;
        this._components = new Map();
        this._counter = 0;
        this._rootChildren = [];
    }
    #nextId(prefix) {
        return `${prefix}_${(this._counter++).toString(36)}`;
    }
    #reg(id, component, extra = {}) {
        id ??= this.#nextId(component.toLowerCase());
        if (this._components.has(id))
            throw new Error(`Component id "${id}" already used`);
        this._components.set(id, { id, component, ...extra });
        return id;
    }
    text(text, { id, variant = 'body' } = {}) {
        if (!TEXT_VARIANTS.includes(variant))
            throw new TypeError('text variant must be one of ' + TEXT_VARIANTS.join(', '));
        return this.#reg(id, 'Text', { text: String(text), variant });
    }
    image(url, { id, variant = 'header', fit = 'cover' } = {}) {
        if (typeof url !== 'string' || url.trim() === '')
            throw new TypeError('image requires a url');
        if (!IMAGE_VARIANTS.includes(variant))
            throw new TypeError('image variant must be one of ' + IMAGE_VARIANTS.join(', '));
        if (!IMAGE_FITS.includes(fit))
            throw new TypeError('image fit must be one of ' + IMAGE_FITS.join(', '));
        return this.#reg(id, 'Image', { url, variant, fit });
    }
    video(url, { id } = {}) {
        return this.#reg(id, 'Video', { url });
    }
    checkbox(label, { id, value = false } = {}) {
        return this.#reg(id, 'CheckBox', { label, value });
    }
    textField(label, { id, variant = 'text' } = {}) {
        return this.#reg(id, 'TextField', { label, variant });
    }
    button(childId, { id, variant = 'primary', action } = {}) {
        if (!childId)
            throw new TypeError('button(childId) requires the id of a child component (e.g. from .text())');
        return this.#reg(id, 'Button', { child: childId, variant, ...(action ? { action } : {}) });
    }
    card(childId, { id } = {}) {
        return this.#reg(id, 'Card', { child: childId });
    }
    column(children = [], { id, justify, align } = {}) {
        if (!children.length)
            throw new TypeError('column(children) requires at least one child id');
        return this.#reg(id, 'Column', { children, ...(justify ? { justify } : {}), ...(align ? { align } : {}) });
    }
    row(children = [], { id } = {}) {
        if (!children.length)
            throw new TypeError('row(children) requires at least one child id');
        return this.#reg(id, 'Row', { children });
    }
    divider({ id } = {}) {
        return this.#reg(id, 'Divider', {});
    }
    choicePicker(label, options, { id, variant = 'mutuallyExclusive', value, displayStyle = 'checkbox', filterable = false } = {}) {
        if (!Array.isArray(options) || !options.length) {
            throw new TypeError('choicePicker(label, options) requires a non-empty options array of {label, value}');
        }
        return this.#reg(id, 'ChoicePicker', {
            label,
            variant,
            ...(value !== undefined ? { value } : {}),
            options,
            displayStyle,
            filterable
        });
    }
    root(children) {
        if (!Array.isArray(children) || !children.length) {
            throw new TypeError('root(children) requires a non-empty array of top-level component ids');
        }
        this._rootChildren = children;
        return this;
    }
    listCard({ title, items, fallbackText, uuid = randomUUID() } = {}) {
        if (!title)
            throw new TypeError('listCard requires a title');
        if (!Array.isArray(items) || !items.length) {
            throw new TypeError('listCard requires a non-empty items array');
        }
        this._listCardPayload = {
            uuid,
            data: JSON.stringify({
                type: 'list_card',
                title,
                fallback_text: fallbackText ?? '',
                items: items.map(it => ({
                    asset_id: it.assetId ?? randomUUID().replace(/-/g, '').slice(0, 17),
                    asset_type: it.assetType ?? 'PRODUCT_ITEM',
                    title: it.title,
                    trailing_label: it.price ?? it.trailingLabel ?? '',
                    trailing_emphasis: it.emphasis ?? 'strong'
                }))
            }),
            type: 'im_a2ui',
            fallback: fallbackText ?? ''
        };
        return this;
    }
    fallbackText() {
        if (this._listCardPayload)
            return this._listCardPayload.fallback || '';
        return [...this._components.values()]
            .map(c => [c.text, c.title, c.label].find(v => typeof v === 'string' && v.trim() !== '') ?? '')
            .filter(Boolean)
            .join('\n');
    }
    build({ uuid = randomUUID(), surfaceId, type = 'im_a2ui', wrapped = true, legacy = false, sendDataModel } = {}) {
        if (this._listCardPayload)
            return this._listCardPayload;
        if (!this._rootChildren.length)
            throw new Error('Call root([...ids]) before build()');
        const root = { id: 'root', component: 'Column', children: this._rootChildren };
        const components = [root, ...this._components.values()];
        const ids = new Set(components.map(c => c.id));
        for (const c of components) {
            if (c.child !== undefined && !ids.has(c.child))
                throw new TypeError(`a2ui component "${c.id}" child "${c.child}" does not exist`);
            for (const childId of Array.isArray(c.children) ? c.children : []) {
                if (!ids.has(childId))
                    throw new TypeError(`a2ui component "${c.id}" child "${childId}" does not exist`);
            }
        }
        const sid = surfaceId ?? `starcore-widget=${uuid}`;
        const data = !wrapped
            ? { components }
            : legacy
                ? {
                    version: this._version,
                    createSurface: {
                        surfaceId: sid,
                        catalogId: this._catalogId,
                        components
                    }
                }
                : [
                    {
                        version: this._version,
                        createSurface: {
                            surfaceId: sid,
                            catalogId: this._catalogId,
                            ...(sendDataModel === undefined ? {} : { sendDataModel: !!sendDataModel })
                        }
                    },
                    {
                        version: this._version,
                        updateComponents: { surfaceId: sid, components }
                    }
                ];
        return {
            uuid,
            data: JSON.stringify(data),
            type,
            fallback: this.fallbackText() || 'A2UI'
        };
    }
}

/** Ambil jid user dari sock / objek user / string (sama seperti normalizeUserJid di rich-classic.js). */
const resolveUserJid = (client) => client?.user?.id || client?.authState?.creds?.me?.id;

/**
 * Kirim widget A2UI.
 * @param {object} client  socket (butuh relayMessage; opsional user.id)
 * @param {string} jid
 * @param {object} options { a2ui, bodyText, footer, buttons, contextInfo, expiration, quoted, type, wrapped, singleScreen }
 */
export async function sendA2UIWidget(client, jid, { a2ui, bodyText, header, footer, buttons = [], contextInfo = {}, expiration, quoted, type = 'im_a2ui', wrapped = true, legacy = false, singleScreen = false, flowName } = {}) {
    if (!client || typeof client.relayMessage !== 'function')
        throw new Error('Socket is required');
    if (!(a2ui instanceof A2UI))
        throw new TypeError('a2ui must be an A2UI instance');
    if (!Array.isArray(buttons))
        throw new TypeError('buttons must be an array');
    const { generateWAMessageFromContent } = await import('./messages.js');
    const widget = a2ui.build({ type, wrapped, legacy });
    // Body fallback SELALU ada (rz17 mengirim body/header/footer kosong).
    const text = (typeof bodyText === 'string' && bodyText.trim() !== '' ? bodyText : '') || widget.fallback || 'A2UI';
    const nativeFlowMessage = buttons.length
        ? {
            buttons: buttons.map(b => ({
                name: b.name ?? 'cta_url',
                buttonParamsJson: b.buttonParamsJson ?? (typeof b.params === 'string' ? b.params : JSON.stringify(b.params ?? {}))
            })),
            messageParamsJson: '{}',
            messageVersion: 1
        }
        : undefined;
    const ctx = expiration || Object.keys(contextInfo).length
        ? { contextInfo: { ...(expiration ? { expiration } : {}), ...contextInfo } }
        : {};
    const headerObject = header === undefined || header === null || header === ''
        ? undefined
        : typeof header === 'string' ? { title: header, hasMediaAttachment: false } : header;
    const footerObject = footer === undefined || footer === null || footer === ''
        ? undefined
        : typeof footer === 'string' ? { text: footer } : footer;
    const interactiveMessage = {
        ...(singleScreen ? {} : {
            ...(headerObject ? { header: headerObject } : {}),
            ...(footerObject ? { footer: footerObject } : {})
        }),
        body: { text },
        ...(nativeFlowMessage ? { nativeFlowMessage } : {}),
        bloksWidget: widget,
        ...ctx
    };
    const msg = generateWAMessageFromContent(jid, {
        messageContextInfo: { messageSecret: randomBytes(32) },
        interactiveMessage
    }, { quoted, userJid: resolveUserJid(client) });
    await client.relayMessage(msg.key.remoteJid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: { actual_actors: '2', host_storage: '2', privacy_mode_ts: String(Math.floor(Date.now() / 1e3)) },
                content: [
                    { tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: flowName ?? flowNameOf(nativeFlowMessage?.buttons ?? []) } }] },
                    { tag: 'quality_control', attrs: { decision_id: randomUUID().replace(/-/g, ''), source_type: 'third_party' }, content: [{ tag: 'decision_source', attrs: { value: 'df' } }] }
                ]
            }
        ]
    });
    return msg;
}

export default { A2UI, sendA2UIWidget };
