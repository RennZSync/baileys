import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    A2UI, sendA2UIWidget, A2UI_BASIC_CATALOG_ID, A2UI_BASIC_COMPONENTS,
    A2UI_BASIC_FUNCTIONS, A2UI_ICON_NAMES, a2uiBasic, a2uiFunctions,
    a2uiPath, a2uiTemplate, a2uiCall, a2uiCheck, a2uiAction, a2uiEventAction,
    a2uiFunctionAction, a2uiClientAction, parseA2UIAction,
    a2uiBasicText, a2uiBasicImage, a2uiBasicRow, a2uiBasicColumn, a2uiBasicCard,
    a2uiIcon, a2uiVideo, a2uiAudioPlayer, a2uiList, a2uiTabs, a2uiModal,
    a2uiDivider, a2uiButton, a2uiTextField, a2uiCheckBox, a2uiChoicePicker,
    a2uiSlider, a2uiDateTimeInput,
    a2uiCreateSurface, a2uiUpdateComponents, a2uiUpdateDataModel,
    a2uiRemoveDataModel, a2uiDeleteSurface, a2uiEnvelopes,
    validateA2UIBasic, validateA2UITheme,
    resolveA2UIPath, a2uiResolveValue, applyA2UIDataModel
} from '../lib/Utils/a2ui.js';

const mockSock = () => {
    const calls = [];
    return {
        calls,
        user: { id: '628123@s.whatsapp.net' },
        relayMessage: async (jid, message, options) => { calls.push({ jid, message, options }); }
    };
};
const roundtrip = (message) => proto.Message.decode(proto.Message.encode(proto.Message.create(message)).finish());

// Semua 18 komponen katalog basic dalam satu surface yang valid strict.
const allComponents = () => [
    a2uiBasicCard('root', 'col'),
    a2uiBasicColumn('col', ['title', 'img', 'row', 'list', 'tabs', 'modal', 'divider', 'form'], { justify: 'start', align: 'stretch' }),
    a2uiBasicText('title', a2uiPath('/user/name'), { variant: 'h1' }),
    a2uiBasicImage('img', 'https://example.com/a.jpg', { variant: 'header', fit: 'cover', description: 'Foto' }),
    a2uiBasicRow('row', ['icon', 'video', 'audio'], { justify: 'spaceBetween', align: 'center' }),
    a2uiIcon('icon', 'star'),
    a2uiVideo('video', 'https://example.com/v.mp4'),
    a2uiAudioPlayer('audio', 'https://example.com/a.mp3', { description: 'Lagu' }),
    a2uiList('list', a2uiTemplate('item', '/items'), { direction: 'horizontal', listStyle: 'none' }),
    a2uiBasicText('item', a2uiPath('name')),
    a2uiTabs('tabs', [{ title: 'Satu', child: 'tab1' }, { title: 'Dua', child: 'tab2' }]),
    a2uiBasicText('tab1', 'Isi satu'),
    a2uiBasicText('tab2', 'Isi dua'),
    a2uiModal('modal', 'trigger', 'content'),
    a2uiBasicText('trigger', 'Buka'),
    a2uiBasicText('content', 'Isi modal'),
    a2uiDivider('divider', { axis: 'vertical' }),
    a2uiBasicColumn('form', ['name', 'agree', 'choice', 'volume', 'when', 'submit']),
    a2uiTextField('name', 'Nama', {
        value: a2uiPath('/user/name'), variant: 'shortText',
        checks: [a2uiCheck(a2uiFunctions.required(a2uiPath('/user/name')), 'Nama wajib')]
    }),
    a2uiCheckBox('agree', 'Setuju', { value: a2uiPath('/agree') }),
    a2uiChoicePicker('choice', 'Pilih', [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }], {
        value: a2uiPath('/choice'), displayStyle: 'chips', filterable: true
    }),
    a2uiSlider('volume', 'Volume', { value: a2uiPath('/volume'), min: 0, max: 10 }),
    a2uiDateTimeInput('when', 'Kapan', { value: a2uiPath('/when'), enableDate: true, enableTime: true, min: '2026-01-01' }),
    a2uiBasicText('submitLabel', 'Kirim'),
    a2uiButton('submit', 'submitLabel', {
        variant: 'primary',
        event: { name: 'submit', context: { name: a2uiPath('/user/name'), fixed: 'x' } }
    })
];

test('katalog basic: 18 komponen, 14 fungsi, icon enum resmi', () => {
    assert.equal(A2UI_BASIC_COMPONENTS.length, 18);
    assert.deepEqual([...A2UI_BASIC_COMPONENTS].sort(), Object.keys(a2uiBasic).sort());
    assert.equal(A2UI_BASIC_FUNCTIONS.length, 14);
    assert.deepEqual([...A2UI_BASIC_FUNCTIONS].sort(), Object.keys(a2uiFunctions).sort());
    assert.ok(A2UI_ICON_NAMES.includes('accountCircle') && A2UI_ICON_NAMES.includes('warning'));
    const used = new Set(allComponents().map(c => c.component));
    assert.deepEqual([...used].sort(), [...A2UI_BASIC_COMPONENTS].sort());
    assert.equal(validateA2UIBasic(allComponents()).length, allComponents().length);
});

test('envelope: create/updateComponents/updateDataModel/delete + sendDataModel + theme', () => {
    const envelopes = a2uiEnvelopes(allComponents(), {
        surfaceId: 's1', sendDataModel: true,
        theme: { primaryColor: '#00BFFF', agentDisplayName: 'RennZ' },
        dataModel: { user: { name: 'RennZ' } },
        dataUpdates: [{ path: '/volume', value: 5 }, { path: '/tmp', delete: true }]
    });
    assert.equal(envelopes.length, 5);
    assert.deepEqual(envelopes[0], {
        version: 'v0.9',
        createSurface: {
            surfaceId: 's1', catalogId: A2UI_BASIC_CATALOG_ID,
            theme: { primaryColor: '#00BFFF', agentDisplayName: 'RennZ' },
            sendDataModel: true
        }
    });
    assert.equal(envelopes[1].updateComponents.surfaceId, 's1');
    assert.deepEqual(envelopes[2].updateDataModel, { surfaceId: 's1', value: { user: { name: 'RennZ' } } });
    assert.deepEqual(envelopes[3].updateDataModel, { surfaceId: 's1', path: '/volume', value: 5 });
    assert.deepEqual(envelopes[4].updateDataModel, { surfaceId: 's1', path: '/tmp' });
    assert.deepEqual(a2uiDeleteSurface('s1'), { version: 'v0.9', deleteSurface: { surfaceId: 's1' } });
    assert.deepEqual(a2uiRemoveDataModel('s1', '/user/name').updateDataModel, { surfaceId: 's1', path: '/user/name' });
    assert.equal(a2uiCreateSurface({ surfaceId: 's2' }).createSurface.sendDataModel, undefined);
    assert.equal(a2uiUpdateComponents('s1', allComponents()).version, 'v0.9');
    assert.throws(() => validateA2UITheme({ primaryColor: 'biru' }), /primaryColor/);
    assert.throws(() => a2uiCreateSurface({}), /surfaceId/);
});

test('binding, template, fungsi client, checks, action', () => {
    assert.deepEqual(a2uiPath('/user/name'), { path: '/user/name' });
    assert.throws(() => a2uiPath(''), /JSON Pointer/);
    assert.deepEqual(a2uiTemplate('item', '/items'), { componentId: 'item', path: '/items' });
    assert.deepEqual(a2uiFunctions.formatCurrency(a2uiPath('/price'), 'IDR'), {
        call: 'formatCurrency', args: { value: { path: '/price' }, currency: 'IDR' }, returnType: 'string'
    });
    assert.equal(a2uiFunctions.openUrl('https://renzsync.my.id').returnType, 'void');
    assert.equal(a2uiFunctions.and(true, a2uiPath('/ok')).args.values.length, 2);
    assert.throws(() => a2uiCall('hapusSemua'), /must be one of/);
    assert.throws(() => a2uiFunctions.length('x'), /min and\/or max/);
    assert.throws(() => a2uiFunctions.pluralize(1, { one: 'satu' }), /other/);
    assert.deepEqual(a2uiAction('submit'), { event: { name: 'submit' } });
    assert.deepEqual(a2uiAction({ name: 'submit', context: { id: '1' } }), { event: { name: 'submit', context: { id: '1' } } });
    assert.equal(a2uiAction(a2uiFunctions.openUrl('https://x.id')).functionCall.call, 'openUrl');
    assert.throws(() => a2uiAction({ event: { name: 'a' }, functionCall: a2uiFunctions.not(true) }), /exactly one/);
    assert.equal(a2uiEventAction('x').event.name, 'x');
    assert.equal(a2uiFunctionAction('openUrl', { url: 'https://x.id' }).functionCall.call, 'openUrl');
    const client = a2uiClientAction({
        name: 'submit', surfaceId: 's1', sourceComponentId: 'submit',
        context: { name: 'RennZ' }, timestamp: '2026-12-21T00:00:00.000Z'
    });
    assert.deepEqual(parseA2UIAction(client), {
        version: 'v0.9', name: 'submit', surfaceId: 's1',
        sourceComponentId: 'submit', timestamp: '2026-12-21T00:00:00.000Z',
        context: { name: 'RennZ' }
    });
    assert.throws(() => parseA2UIAction({ version: 'v0.9' }), /action\.name/);
});

test('data model lokal: resolve path, apply update/hapus, scope relatif', () => {
    const model = { user: { name: 'RennZ' }, items: [{ name: 'a' }, { name: 'b' }] };
    assert.equal(resolveA2UIPath(model, '/user/name'), 'RennZ');
    assert.equal(resolveA2UIPath(model, '/items/1/name'), 'b');
    assert.equal(resolveA2UIPath(model, 'name', model.items[0]), 'a');
    assert.equal(a2uiResolveValue(a2uiPath('/user/name'), model), 'RennZ');
    assert.equal(a2uiResolveValue('literal', model), 'literal');
    const updated = applyA2UIDataModel(model, a2uiUpdateDataModel('s1', { path: '/user/name', value: 'Baru' }));
    assert.equal(updated.user.name, 'Baru');
    assert.equal(model.user.name, 'RennZ');
    assert.deepEqual(applyA2UIDataModel(updated, { path: '/user' }), { items: model.items });
    assert.deepEqual(applyA2UIDataModel({}, { path: '/a/0/b', value: 1 }), { a: [{ b: 1 }] });
    assert.deepEqual(applyA2UIDataModel(model, { value: { x: 1 } }), { x: 1 });
});

test('validasi: id unik, root, referensi, enum, required, siklus, props asing', () => {
    assert.throws(() => validateA2UIBasic([a2uiBasicText('x', 'hi')]), /id "root"/);
    assert.throws(() => validateA2UIBasic([a2uiBasicText('root', 'a'), a2uiBasicText('root', 'b')]), /duplicate/);
    assert.throws(() => validateA2UIBasic([a2uiBasicCard('root', 'hilang')]), /child "hilang" does not exist/);
    assert.throws(() => validateA2UIBasic([
        a2uiTabs('root', [{ title: 'A', child: 'hilang' }])
    ]), /child "hilang" does not exist/);
    assert.throws(() => validateA2UIBasic([
        a2uiModal('root', 'hilang', 'isi'), a2uiBasicText('isi', 'x')
    ]), /child "hilang" does not exist/);
    assert.throws(() => a2uiIcon('i', 'roket'), /must be one of/);
    assert.equal(a2uiIcon('i', { svgPath: 'M0 0h24v24H0z' }).name.svgPath, 'M0 0h24v24H0z');
    assert.throws(() => a2uiDivider('d', { axis: 'miring' }), /must be one of/);
    assert.throws(() => a2uiButton('b', 'label', { variant: 'merah' }), /must be one of/);
    assert.throws(() => a2uiTextField('f', 'Nama', { variant: 'email' }), /must be one of/);
    assert.throws(() => a2uiChoicePicker('c', 'Pilih', [{ label: 'A', value: 'a' }], { value: ['z'] }), /not one of its options/);
    assert.throws(() => a2uiChoicePicker('c', 'Pilih', ['a', 'b'], { value: ['a', 'b'] }), /at most one/);
    assert.throws(() => a2uiSlider('s', 'Vol', { value: 99, max: 10 }), /between min and max/);
    assert.throws(() => a2uiDateTimeInput('d', 'Kapan', { value: 'besok' }), /ISO 8601/);
    assert.throws(() => validateA2UIBasic([{ id: 'root', component: 'Text', text: 'x', warna: 'merah' }]), /unknown property/);
    assert.throws(() => validateA2UIBasic([{ id: 'root', component: 'Chart', data: [] }]), /unknown basic-catalog/);
    assert.ok(validateA2UIBasic([{ id: 'root', component: 'Chart', data: [] }], { allowUnknownComponents: true }));
    assert.throws(() => validateA2UIBasic([
        a2uiBasicColumn('root', ['a']), a2uiBasicColumn('a', ['root'])
    ]), /cycle/);
    assert.throws(() => validateA2UIBasic([
        a2uiBasicColumn('root', ['btn']), a2uiBasicText('lbl', 'Kirim'), a2uiButton('btn', 'lbl')
    ]), /requires action/);
    assert.throws(() => a2uiBasicImage('img', 'javascript:alert(1)'), /not allowed/);
    assert.throws(() => a2uiVideo('v', ''), /requires a url/);
});

test('class A2UI: semua komponen, data model, envelope, root Card/template', () => {
    const ui = new A2UI({ surfaceId: 'form1', sendDataModel: true, theme: { primaryColor: '#00BFFF' } });
    ui.setDataModel({ user: { name: 'RennZ' }, agree: false });
    ui.updateData('/volume', 5);
    const title = ui.text(a2uiPath('/user/name'), { variant: 'h1' });
    const icon = ui.icon('check');
    const img = ui.image('https://example.com/a.jpg', { description: 'Foto' });
    const video = ui.video('https://example.com/v.mp4');
    const audio = ui.audioPlayer('https://example.com/a.mp3');
    const name = ui.textField('Nama', { value: a2uiPath('/user/name'), variant: 'text' });
    assert.equal(ui.get(name).variant, 'shortText');
    const agree = ui.checkBox('Setuju', { value: a2uiPath('/agree') });
    const choice = ui.choicePicker('Pilih', ['a', 'b']);
    assert.deepEqual(ui.get(choice).value, []);
    const slider = ui.slider('Volume', { value: a2uiPath('/volume'), max: 10 });
    const when = ui.dateTimeInput('Kapan', { enableTime: true });
    assert.equal(ui.get(when).enableDate, false);
    const divider = ui.divider('vertical');
    const tabA = ui.text('Tab A');
    const tabs = ui.tabs([{ title: 'A', child: tabA }]);
    const trigger = ui.text('Buka');
    const content = ui.text('Isi');
    const modal = ui.modal(trigger, content);
    const item = ui.text(a2uiPath('name'));
    const list = ui.list(a2uiTemplate(item, '/items'), { direction: 'horizontal' });
    const label = ui.text('Kirim');
    const button = ui.button(label, { event: 'submit' });
    const row = ui.row([icon, title], { justify: 'spaceBetween', align: 'center' });
    const col = ui.column([row, img, video, audio, name, agree, choice, slider, when, divider, tabs, modal, list, button]);
    const card = ui.card(col);
    ui.root([card], { component: 'Card' });

    const envelopes = ui.envelopes({ strict: true });
    assert.equal(envelopes.length, 4);
    assert.equal(envelopes[0].createSurface.sendDataModel, true);
    assert.equal(envelopes[0].createSurface.theme.primaryColor, '#00BFFF');
    assert.equal(envelopes[1].updateComponents.components[0].component, 'Card');
    assert.deepEqual(envelopes[2].updateDataModel.value, { user: { name: 'RennZ' }, agree: false });
    assert.deepEqual(envelopes[3].updateDataModel, { surfaceId: 'form1', path: '/volume', value: 5 });
    assert.equal(ui.deleteSurfaceEnvelope().deleteSurface.surfaceId, 'form1');
    assert.equal(ui.updateDataModelEnvelope('/x', 1).updateDataModel.path, '/x');
    const widget = ui.build();
    assert.equal(JSON.parse(widget.data).length, 4);
    assert.ok(widget.fallback.includes('Setuju'));
    assert.throws(() => ui.text('x', { id: title }), /already used/);
});

test('API lama rz18 tidak breaking: build, legacy, wrapped:false, listCard, root id root', () => {
    const ui = new A2UI();
    const img = ui.image('https://example.com/a.jpg');
    const title = ui.text('Halo', { variant: 'h1' });
    const desc = ui.text('Isi');
    ui.root([img, title, desc]);
    const data = JSON.parse(ui.build({ surfaceId: 's5' }).data);
    assert.equal(data.length, 2);
    assert.equal(data[0].createSurface.catalogId, A2UI_BASIC_CATALOG_ID);
    assert.equal(data[1].updateComponents.components[0].id, 'root');
    assert.equal(ui.build({ surfaceId: 's5' }).fallback, 'Halo\nIsi');
    assert.equal(ui.get(img).variant, 'header');
    assert.equal(ui.get(img).fit, 'cover');
    const legacy = JSON.parse(ui.build({ surfaceId: 's5', legacy: true }).data);
    assert.ok(Array.isArray(legacy.createSurface.components));
    assert.equal(JSON.parse(ui.build({ wrapped: false }).data).components[0].id, 'root');
    assert.throws(() => new A2UI().text('x', { variant: 'judul' }), /variant/);
    const bad = new A2UI();
    bad.root(['hilang']);
    assert.throws(() => bad.build(), /does not exist/);
    assert.throws(() => new A2UI().build(), /root/);
    assert.throws(() => new A2UI().column([]), /at least one/);
    assert.throws(() => new A2UI().button(), /childId/);

    const manual = new A2UI();
    manual.text('Judul', { id: 'root', variant: 'h2' });
    assert.equal(JSON.parse(manual.build({ surfaceId: 's6' }).data)[1].updateComponents.components[0].id, 'root');

    const list = new A2UI().listCard({ title: 'Produk', items: [{ title: 'A', price: 'Rp1' }], fallbackText: 'Produk' });
    assert.equal(JSON.parse(list.build().data).type, 'list_card');
});

test('sendA2UIWidget: instance + array komponen, data model ikut, proto roundtrip', async () => {
    const ui = new A2UI({ surfaceId: 's7', sendDataModel: true });
    ui.setDataModel({ user: { name: 'RennZ' } });
    const title = ui.text('Halo RennZ', { variant: 'h2' });
    ui.root([title]);
    const sock = mockSock();
    await sendA2UIWidget(sock, '628999@s.whatsapp.net', {
        a2ui: ui,
        buttons: [{ name: 'cta_url', params: { display_text: 'Buka', url: 'https://renzsync.my.id' } }]
    });
    const interactive = roundtrip(sock.calls[0].message).interactiveMessage;
    assert.equal(interactive.body.text, 'Halo RennZ');
    assert.equal(interactive.bloksWidget.type, 'im_a2ui');
    const data = JSON.parse(interactive.bloksWidget.data);
    assert.equal(data.length, 3);
    assert.equal(data[0].createSurface.sendDataModel, true);
    assert.deepEqual(data[2].updateDataModel.value, { user: { name: 'RennZ' } });
    assert.equal(sock.calls[0].options.additionalNodes[0].content[0].content[0].attrs.name, 'cta_url');

    const sock2 = mockSock();
    await sendA2UIWidget(sock2, '628999@s.whatsapp.net', { a2ui: allComponents(), surfaceId: 's8', bodyText: 'Form' });
    const interactive2 = roundtrip(sock2.calls[0].message).interactiveMessage;
    assert.equal(interactive2.body.text, 'Form');
    assert.equal(JSON.parse(interactive2.bloksWidget.data)[1].updateComponents.components.length, allComponents().length);
    await assert.rejects(() => sendA2UIWidget(sock2, '628999@s.whatsapp.net', { a2ui: {} }), /A2UI instance/);
});
