const req = (v, name) => {
    if (v === undefined || v === null || v === '') throw new TypeError(`Button: ${name} wajib diisi`);
    return v;
};

export class Button {
    constructor(conn) {
        this.conn = conn;
        this.title = undefined;
        this.subtitle = undefined;
        this.body = undefined;
        this.footer = undefined;
        this.media = undefined;
        this.buttons = [];
    }
    setTitle(title) {
        this.title = String(req(title, 'title'));
        return this;
    }
    setSubtitle(subtitle) {
        this.subtitle = String(req(subtitle, 'subtitle'));
        return this;
    }
    setBody(body) {
        this.body = String(req(body, 'body'));
        return this;
    }
    setFooter(footer) {
        this.footer = String(req(footer, 'footer'));
        return this;
    }
    setMedia(media) {
        this.media = req(media, 'media');
        return this;
    }
    addButton(name, params = {}) {
        if (this.buttons.length >= 10) throw new TypeError('Button: maks 10 tombol');
        this.buttons.push({ name: String(req(name, 'name')), buttonParamsJson: JSON.stringify(params) });
        return this;
    }
    addReply(text, id) {
        return this.addButton('quick_reply', { display_text: String(req(text, 'text')), id: String(req(id, 'id')) });
    }
    addCopy(text, code) {
        return this.addButton('cta_copy', { display_text: String(req(text, 'text')), copy_code: String(req(code, 'code')) });
    }
    addUrl(text, url, merchantUrl) {
        return this.addButton('cta_url', {
            display_text: String(req(text, 'text')),
            url: String(req(url, 'url')),
            ...(merchantUrl ? { merchant_url: String(merchantUrl) } : {})
        });
    }
    addCall(text, phoneNumber) {
        return this.addButton('cta_call', { display_text: String(req(text, 'text')), phone_number: String(req(phoneNumber, 'phoneNumber')) });
    }
    async build() {
        if (!this.buttons.length) throw new TypeError('Button: tambah tombol dulu');
        const header = { hasMediaAttachment: false };
        if (this.title !== undefined) header.title = this.title;
        if (this.subtitle !== undefined) header.subtitle = this.subtitle;
        if (this.media) {
            const m = this.media;
            if (m.locationMessage || m.location) {
                header.locationMessage = m.locationMessage || m.location;
            } else if (m.imageMessage) {
                header.imageMessage = m.imageMessage;
            } else if (m.videoMessage) {
                header.videoMessage = m.videoMessage;
            } else if (m.documentMessage) {
                header.documentMessage = m.documentMessage;
            } else if (m.image || m.video || m.document) {
                if (!this.conn?.waUploadToServer) throw new TypeError('Button: conn.waUploadToServer tidak tersedia');
                const kind = m.image ? 'image' : m.video ? 'video' : 'document';
                const { prepareWAMessageMedia } = await import('./messages.js');
                const prepared = await prepareWAMessageMedia(
                    kind === 'document'
                        ? { document: m.document, mimetype: req(m.mimetype, 'mimetype'), fileName: m.fileName }
                        : { [kind]: m[kind] },
                    { upload: this.conn.waUploadToServer }
                );
                header[`${kind}Message`] = prepared[`${kind}Message`];
            } else {
                throw new TypeError('Button: media harus locationMessage/image/video/document');
            }
            header.hasMediaAttachment = true;
        }
        return {
            interactiveMessage: {
                header,
                ...(this.body !== undefined ? { body: { text: this.body } } : {}),
                ...(this.footer !== undefined ? { footer: { text: this.footer } } : {}),
                nativeFlowMessage: { buttons: this.buttons, messageParamsJson: '', messageVersion: 1 }
            }
        };
    }
    async send(jid, options = {}) {
        if (!this.conn?.sendMessage) throw new TypeError('Button: conn.sendMessage tidak tersedia');
        return this.conn.sendMessage(req(jid, 'jid'), await this.build(), options);
    }
}
