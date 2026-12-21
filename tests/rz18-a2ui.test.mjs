import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    A2UI_BASIC_CATALOG, A2UI_LEGACY_CATALOG,
    a2uiText, a2uiImage, a2uiColumn, a2uiRow, a2uiCard,
    a2uiSurface, a2uiWidget, sendA2UI, sendA2UIBloks, buildA2UISection,
    validateA2UIComponents, a2uiFlowName, readRichMessage, decodeBloksWidget
} from '../lib/MessageBuilder/extras.js';
import { A2UI, sendA2UIWidget } from '../lib/Utils/a2ui.js';

const components = () => [
    a2uiCard('root', 'col'),
    a2uiColumn('col', ['img', 'title', 'row']),
    a2uiImage('img', 'https://example.com/a.jpg', { variant: 'header' }),
    a2uiText('title', 'Halo RennZ', { variant: 'h2' }),
    a2uiRow('row', ['desc']),
    a2uiText('desc', 'Isi kartu')
];

const mockSock = () => {
    const calls = [];
    return {
        calls,
        user: { id: '628123@s.whatsapp.net' },
        relayMessage: async (jid, message, options) => { calls.push({ jid, message, options }); }
    };
};

const roundtrip = (message) => proto.Message.decode(proto.Message.encode(proto.Message.create(message)).finish());

test('a2uiSurface v0.9: envelope createSurface + updateComponents terpisah, katalog resmi', () => {
    const payload = a2uiSurface(components(), { surfaceId: 's1' });
    assert.ok(Array.isArray(payload));
    assert.equal(payload.length, 2);
    assert.deepEqual(payload[0], {
        version: 'v0.9',
        createSurface: { surfaceId: 's1', catalogId: 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json' }
    });
    assert.equal(A2UI_BASIC_CATALOG, 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json');
    assert.equal(payload[0].createSurface.root, undefined);
    assert.equal(payload[0].createSurface.components, undefined);
    assert.equal(payload[1].version, 'v0.9');
    assert.equal(payload[1].updateComponents.surfaceId, 's1');
    assert.equal(payload[1].updateComponents.components[0].id, 'root');
    const withModel = a2uiSurface(components(), { surfaceId: 's1', sendDataModel: true });
    assert.equal(withModel[0].createSurface.sendDataModel, true);
});

test('a2uiSurface legacy:true = format lama rz17', () => {
    const payload = a2uiSurface(components(), { surfaceId: 's1', legacy: true });
    assert.equal(payload.version, 'v0.9');
    assert.equal(payload.createSurface.root, 'root');
    assert.equal(payload.createSurface.catalogId, A2UI_LEGACY_CATALOG);
    assert.ok(Array.isArray(payload.createSurface.components));
    assert.equal(payload.updateComponents, undefined);
});

test('validasi komponen: root, referensi child/children, duplikat, variant', () => {
    assert.throws(() => a2uiSurface([a2uiText('x', 'hi')]), /id "root"/);
    assert.throws(() => a2uiSurface([a2uiCard('root', 'hilang')]), /child "hilang" does not exist/);
    assert.throws(() => a2uiSurface([a2uiColumn('root', ['a', 'hilang']), a2uiText('a', 'hi')]), /child "hilang" does not exist/);
    assert.throws(() => validateA2UIComponents([a2uiText('root', 'a'), a2uiText('root', 'b')]), /duplicate/);
    assert.throws(() => a2uiText('t', 'hi', { variant: 'judul' }), /variant must be one of/);
    assert.throws(() => a2uiImage('i', 'https://x/y.jpg', { variant: 'banner' }), /variant must be one of/);
    assert.throws(() => a2uiImage('i', 'https://x/y.jpg', { fit: 'stretch' }), /fit must be one of/);
    assert.throws(() => a2uiSurface([{ id: 'root', component: 'Text', text: 'x', variant: 'big' }]), /variant must be one of/);
    assert.throws(() => a2uiSurface(components(), { root: 'utama' }), /must include one with id "utama"|root component id must be/);
    assert.throws(() => a2uiSurface(components(), { title: 'Judul' }), /no type\/title/);
});

test('sendA2UI: body fallback selalu ada, flowName dari buttons, encode/decode proto', async () => {
    const sock = mockSock();
    const msg = await sendA2UI(sock, '628999@s.whatsapp.net', components(), {
        buttons: [
            { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Oke', id: 'oke' }) }
        ],
        footer: 'RennZSync'
    });
    const sent = sock.calls[0];
    const back = roundtrip(sent.message);
    const interactive = back.interactiveMessage;
    assert.equal(interactive.body.text, 'Halo RennZ\nIsi kartu');
    assert.equal(interactive.footer.text, 'RennZSync');
    assert.equal(interactive.bloksWidget.type, 'im_a2ui');
    assert.equal(interactive.bloksWidget.fallback, 'Halo RennZ\nIsi kartu');
    assert.equal(interactive.nativeFlowMessage.buttons[0].name, 'quick_reply');
    const data = JSON.parse(interactive.bloksWidget.data);
    assert.ok(Array.isArray(data));
    assert.equal(data[0].createSurface.catalogId, A2UI_BASIC_CATALOG);
    assert.equal(data[1].updateComponents.components.length, 6);
    const biz = sent.options.additionalNodes[0];
    assert.equal(biz.content[0].content[0].attrs.name, 'quick_reply');
    assert.equal(msg.key.remoteJid, '628999@s.whatsapp.net');

    assert.equal(a2uiFlowName([{ name: 'cta_url' }]), 'cta_url');
    assert.equal(a2uiFlowName([{ name: 'quick_reply' }, { name: 'cta_url' }]), 'mixed');
    assert.equal(a2uiFlowName([]), 'mixed');
});

test('sendA2UI tanpa buttons/teks: body tetap terisi, nativeFlowMessage tidak kosong', async () => {
    const sock = mockSock();
    await sendA2UI(sock, '628999@s.whatsapp.net', [a2uiCard('root', 'img'), a2uiImage('img', 'https://example.com/a.jpg')]);
    const interactive = roundtrip(sock.calls[0].message).interactiveMessage;
    assert.equal(interactive.body.text, 'A2UI');
    assert.ok(!interactive.nativeFlowMessage);
    assert.ok(interactive.bloksWidget.data);
});

test('a2uiWidget legacy + fallback dari komponen', () => {
    const widget = a2uiWidget(components(), { legacy: true });
    const data = JSON.parse(widget.data);
    assert.equal(data.createSurface.catalogId, A2UI_LEGACY_CATALOG);
    assert.equal(widget.fallback, 'Halo RennZ\nIsi kartu');
});

test('sendA2UIBloks EKSPERIMENTAL: section teks fallback + FOABloksPrimitive', async () => {
    const sock = mockSock();
    await sendA2UIBloks(sock, '628999@s.whatsapp.net', components());
    assert.ok(sock.calls.length >= 1);
    const read = sock.calls.map(c => readRichMessage({ message: c })).find(r => r?.kind === 'a2ui');
    assert.ok(read.text.includes('Halo RennZ'), 'teks fallback harus tampil: ' + read.text);
    const section = buildA2UISection(components(), { surfaceId: 's2' });
    const primitive = section.view_model?.primitive ?? section.view_model?.primitives?.[0];
    assert.equal(primitive.__typename, 'FOABloksPrimitive');
    assert.equal(primitive.type, 'im_a2ui');
    const data = JSON.parse(primitive.data);
    assert.ok(Array.isArray(data));
    assert.equal(data[1].updateComponents.surfaceId, 's2');
});

test('readRichMessage/decodeBloksWidget membaca envelope array dan legacy', async () => {
    const sock = mockSock();
    await sendA2UI(sock, '628999@s.whatsapp.net', components(), { surfaceId: 's3' });
    const decoded = decodeBloksWidget({ message: sock.calls[0].message });
    assert.ok(Array.isArray(decoded.params));
    const read = readRichMessage({ message: sock.calls[0].message });
    assert.equal(read.kind, 'a2ui');
    assert.equal(read.a2ui.surfaceId, 's3');
    assert.equal(read.a2ui.root, 'root');
    assert.equal(read.a2ui.catalogId, A2UI_BASIC_CATALOG);
    assert.equal(read.a2ui.version, 'v0.9');
    assert.equal(read.a2ui.components.length, 6);
    assert.ok(read.text.includes('Halo RennZ'));

    const legacySock = mockSock();
    await sendA2UI(legacySock, '628999@s.whatsapp.net', components(), { surfaceId: 's4', legacy: true });
    const legacyRead = readRichMessage({ message: legacySock.calls[0].message });
    assert.equal(legacyRead.a2ui.surfaceId, 's4');
    assert.equal(legacyRead.a2ui.components.length, 6);
});

test('Utils A2UI + sendA2UIWidget: envelope v0.9, body terisi, header/footer kosong tidak dikirim', async () => {
    const ui = new A2UI();
    const img = ui.image('https://example.com/a.jpg');
    const title = ui.text('Halo', { variant: 'h1' });
    const desc = ui.text('Isi');
    ui.root([img, title, desc]);
    const widget = ui.build({ surfaceId: 's5' });
    const data = JSON.parse(widget.data);
    assert.ok(Array.isArray(data));
    assert.equal(data[0].createSurface.catalogId, A2UI_BASIC_CATALOG);
    assert.equal(data[1].updateComponents.components[0].id, 'root');
    assert.equal(widget.fallback, 'Halo\nIsi');
    assert.throws(() => new A2UI().text('x', { variant: 'judul' }), /variant/);
    const bad = new A2UI();
    bad.root(['hilang']);
    assert.throws(() => bad.build(), /does not exist/);

    const sock = mockSock();
    await sendA2UIWidget(sock, '628999@s.whatsapp.net', {
        a2ui: ui,
        buttons: [{ name: 'cta_url', params: { display_text: 'Buka', url: 'https://renzsync.my.id' } }]
    });
    const interactive = roundtrip(sock.calls[0].message).interactiveMessage;
    assert.equal(interactive.body.text, 'Halo\nIsi');
    assert.ok(!interactive.header);
    assert.ok(!interactive.footer);
    assert.equal(interactive.nativeFlowMessage.buttons[0].name, 'cta_url');
    const biz = sock.calls[0].options.additionalNodes[0];
    assert.equal(biz.content[0].content[0].attrs.name, 'cta_url');
});
