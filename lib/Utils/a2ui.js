/**
 * a2ui.js — widget A2UI (Agent-to-UI) lewat interactiveMessage.bloksWidget.
 *
 * rz19: builder lengkap katalog basic A2UI v0.9 resmi (a2ui.org,
 * https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json):
 * 18 komponen (Text, Image, Icon, Video, AudioPlayer, Row, Column, List,
 * Card, Tabs, Modal, Divider, Button, TextField, CheckBox, ChoicePicker,
 * Slider, DateTimeInput), 14 fungsi client (required, regex, length,
 * numeric, email, formatString, formatNumber, formatCurrency, formatDate,
 * pluralize, openUrl, and, or, not), binding data model { path },
 * template ChildList { componentId, path }, action event/functionCall,
 * checks, dan envelope createSurface / updateComponents /
 * updateDataModel / deleteSurface (+ sendDataModel, theme).
 *
 * API lama dipertahankan: class A2UI (text/image/video/checkbox/
 * textField/button/card/column/row/divider/choicePicker/root/listCard/
 * build/fallbackText), sendA2UIWidget, A2UI_BASIC_CATALOG_ID.
 * Helper murni a2uiText/a2uiImage/a2uiRow/a2uiColumn/a2uiCard/sendA2UI/
 * sendA2UIBloks/A2UI_BASIC_CATALOG/A2UI_VERSION/BLOKS_A2UI_TYPE tetap di
 * lib/MessageBuilder/extras.js — sengaja TIDAK diduplikat di sini supaya
 * `export *` ganda di lib/index.js tidak ambigu. Padanan lima komponen itu
 * di file ini: a2uiBasicText/a2uiBasicImage/a2uiBasicRow/a2uiBasicColumn/
 * a2uiBasicCard, atau namespace a2uiBasic.{Text,Image,Row,Column,Card,...}.
 *
 * Koreksi spek dari rz18 (output berubah, input lama tetap diterima):
 * TextField variant 'text' (default lama, bukan enum v0.9) kini dipetakan
 * ke 'shortText' ('password'->'obscured', 'textarea'->'longText'), dan
 * ChoicePicker tanpa value kini mengisi value: [] (wajib di spek).
 *
 * PERINGATAN (sama seperti rich-*.js): format ini internal WhatsApp dan
 * tidak dijamin dirender di semua client — relayMessage bisa sukses tanpa
 * error walau widget tidak tampil di sisi penerima. Render WA asli untuk
 * komponen di luar Text/Image/Row/Column/Card belum terverifikasi.
 *
 * Pakai:
 *   const ui = new A2UI({ sendDataModel: true })
 *   ui.setDataModel({ user: { name: 'RennZ' } })
 *   const t = ui.text({ path: '/user/name' }, { variant: 'h1' })
 *   const label = ui.text('Kirim')
 *   const btn = ui.button(label, { event: { name: 'submit', context: { name: { path: '/user/name' } } } })
 *   ui.root([t, btn])
 *   await sock.sendA2UI(jid, { a2ui: ui, bodyText: 'Widget' })
 *   // atau: sendA2UIWidget(sock, jid, { a2ui: ui })
 */
import { randomBytes, randomUUID } from 'crypto';

const DEFAULT_CATALOG_ID = 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json';
export const A2UI_BASIC_CATALOG_ID = DEFAULT_CATALOG_ID;
const DEFAULT_VERSION = 'v0.9';
const ROOT_ID = 'root';

export const A2UI_BASIC_COMPONENTS = Object.freeze([
    'Text', 'Image', 'Icon', 'Video', 'AudioPlayer',
    'Row', 'Column', 'List', 'Card', 'Tabs', 'Modal', 'Divider',
    'Button', 'TextField', 'CheckBox', 'ChoicePicker', 'Slider', 'DateTimeInput'
]);

export const A2UI_BASIC_FUNCTIONS = Object.freeze([
    'required', 'regex', 'length', 'numeric', 'email',
    'formatString', 'formatNumber', 'formatCurrency', 'formatDate',
    'pluralize', 'openUrl', 'and', 'or', 'not'
]);

const FUNCTION_RETURN_TYPES = Object.freeze({
    required: 'boolean', regex: 'boolean', length: 'boolean', numeric: 'boolean',
    email: 'boolean', formatString: 'string', formatNumber: 'string',
    formatCurrency: 'string', formatDate: 'string', pluralize: 'string',
    openUrl: 'void', and: 'boolean', or: 'boolean', not: 'boolean'
});

export const A2UI_ICON_NAMES = Object.freeze([
    'accountCircle', 'add', 'arrowBack', 'arrowForward', 'attachFile',
    'calendarToday', 'call', 'camera', 'check', 'close', 'delete',
    'download', 'edit', 'event', 'error', 'fastForward', 'favorite',
    'favoriteOff', 'folder', 'help', 'home', 'info', 'locationOn', 'lock',
    'lockOpen', 'mail', 'menu', 'moreVert', 'moreHoriz', 'notificationsOff',
    'notifications', 'pause', 'payment', 'person', 'phone', 'photo', 'play',
    'print', 'refresh', 'rewind', 'search', 'send', 'settings', 'share',
    'shoppingCart', 'skipNext', 'skipPrevious', 'star', 'starHalf', 'starOff',
    'stop', 'upload', 'visibility', 'visibilityOff', 'volumeDown',
    'volumeMute', 'volumeOff', 'volumeUp', 'warning'
]);

export const A2UI_ENUMS = Object.freeze({
    textVariant: Object.freeze(['h1', 'h2', 'h3', 'h4', 'h5', 'caption', 'body']),
    imageVariant: Object.freeze(['icon', 'avatar', 'smallFeature', 'mediumFeature', 'largeFeature', 'header']),
    imageFit: Object.freeze(['contain', 'cover', 'fill', 'none', 'scaleDown']),
    justify: Object.freeze(['start', 'center', 'end', 'spaceBetween', 'spaceAround', 'spaceEvenly', 'stretch']),
    align: Object.freeze(['start', 'center', 'end', 'stretch']),
    listDirection: Object.freeze(['vertical', 'horizontal']),
    listStyle: Object.freeze(['ordered', 'unordered', 'none']),
    dividerAxis: Object.freeze(['horizontal', 'vertical']),
    buttonVariant: Object.freeze(['default', 'primary', 'borderless']),
    textFieldVariant: Object.freeze(['shortText', 'longText', 'number', 'obscured']),
    choicePickerVariant: Object.freeze(['mutuallyExclusive', 'multipleSelection']),
    choicePickerDisplayStyle: Object.freeze(['checkbox', 'chips'])
});

// Props per komponen katalog basic (di luar id/component/weight/accessibility;
// checks hanya untuk komponen Checkable).
export const A2UI_COMPONENT_PROPS = Object.freeze({
    Text: Object.freeze(['text', 'variant']),
    Image: Object.freeze(['url', 'description', 'fit', 'variant']),
    Icon: Object.freeze(['name']),
    Video: Object.freeze(['url']),
    AudioPlayer: Object.freeze(['url', 'description']),
    Row: Object.freeze(['children', 'justify', 'align']),
    Column: Object.freeze(['children', 'justify', 'align']),
    List: Object.freeze(['children', 'direction', 'align', 'listStyle']),
    Card: Object.freeze(['child']),
    Tabs: Object.freeze(['tabs']),
    Modal: Object.freeze(['trigger', 'content']),
    Divider: Object.freeze(['axis']),
    Button: Object.freeze(['child', 'variant', 'action', 'checks']),
    TextField: Object.freeze(['label', 'value', 'variant', 'validationRegexp', 'checks']),
    CheckBox: Object.freeze(['label', 'value', 'checks']),
    ChoicePicker: Object.freeze(['label', 'variant', 'options', 'value', 'displayStyle', 'filterable', 'checks']),
    Slider: Object.freeze(['label', 'min', 'max', 'value', 'checks']),
    DateTimeInput: Object.freeze(['value', 'enableDate', 'enableTime', 'min', 'max', 'label', 'checks'])
});
const CHECKABLE = new Set(['Button', 'TextField', 'CheckBox', 'ChoicePicker', 'Slider', 'DateTimeInput']);
const TEXT_FIELD_ALIASES = Object.freeze({
    text: 'shortText', short: 'shortText', password: 'obscured',
    textarea: 'longText', multiline: 'longText'
});

const BUTTON_FLOW = { quick_reply: 'quick_reply', cta_url: 'cta_url', cta_call: 'cta_call', cta_copy: 'cta_copy', cta_catalog: 'cta_catalog', catalog_message: 'catalog_message', open_webview: 'message_with_link', galaxy_message: 'galaxy_message' };
const flowNameOf = (buttons = []) => {
    const flows = [...new Set(buttons.map(b => BUTTON_FLOW[b?.name]).filter(Boolean))];
    return flows.length === 1 && buttons.length ? flows[0] : 'mixed';
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isPathBinding = (v) => isPlainObject(v) && typeof v.path === 'string' && Object.keys(v).length === 1;
const isFunctionCall = (v) => isPlainObject(v) && typeof v.call === 'string' && isPlainObject(v.args ?? {});
const omitUndefined = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

function assertEnum(value, allowed, label) {
    if (!allowed.includes(value)) {
        throw new TypeError(`${label} must be one of ${allowed.join(', ')}`);
    }
    return value;
}
function assertId(id, label = 'component') {
    if (typeof id !== 'string' || id.trim() === '') {
        throw new TypeError(`every a2ui ${label} needs a non-empty id`);
    }
    return id;
}
function assertPath(path, label = 'path') {
    if (typeof path !== 'string' || path === '' || /\s/.test(path)) {
        throw new TypeError(`a2ui ${label} must be a JSON Pointer string like "/user/name" (relative "name" allowed in templates)`);
    }
    return path;
}
function assertSurfaceId(surfaceId) {
    if (typeof surfaceId !== 'string' || surfaceId.trim() === '') {
        throw new TypeError('a2ui surfaceId must be a non-empty string');
    }
    return surfaceId;
}

// --- Binding, fungsi client, action ----------------------------------------

/** Binding data model: a2uiPath('/user/name') -> { path: '/user/name' }. */
export function a2uiPath(path) {
    return { path: assertPath(path) };
}
export const a2uiBind = a2uiPath;

/** Template ChildList: stamp komponen componentId per item array di path. */
export function a2uiTemplate(componentId, path) {
    return { componentId: assertId(componentId, 'template component'), path: assertPath(path, 'template path') };
}

/** FunctionCall katalog basic: { call, args, returnType }. */
export function a2uiCall(name, args = {}, { returnType, allowCustom = false } = {}) {
    if (typeof name !== 'string' || name.trim() === '') {
        throw new TypeError('a2uiCall requires a function name');
    }
    if (!allowCustom && !A2UI_BASIC_FUNCTIONS.includes(name)) {
        throw new TypeError(`a2ui function must be one of ${A2UI_BASIC_FUNCTIONS.join(', ')} (pass allowCustom for catalog functions)`);
    }
    if (!isPlainObject(args)) {
        throw new TypeError('a2uiCall args must be a plain object');
    }
    return omitUndefined({ call: name, args, returnType: returnType ?? FUNCTION_RETURN_TYPES[name] });
}

const fn = (name) => (args) => a2uiCall(name, args);
/** Helper 14 fungsi client katalog basic. Nilai arg boleh literal/{path}/{call}. */
export const a2uiFunctions = Object.freeze({
    required: (value) => fn('required')({ value }),
    regex: (value, pattern) => {
        if (typeof pattern !== 'string' || pattern === '') throw new TypeError('a2ui regex requires a pattern string');
        try { new RegExp(pattern); } catch { throw new TypeError(`a2ui regex pattern is not a valid regular expression: ${pattern}`); }
        return fn('regex')({ value, pattern });
    },
    length: (value, { min, max } = {}) => {
        if (min === undefined && max === undefined) throw new TypeError('a2ui length requires min and/or max');
        return fn('length')(omitUndefined({ value, min, max }));
    },
    numeric: (value, { min, max } = {}) => {
        if (min === undefined && max === undefined) throw new TypeError('a2ui numeric requires min and/or max');
        return fn('numeric')(omitUndefined({ value, min, max }));
    },
    email: (value) => fn('email')({ value }),
    formatString: (value) => fn('formatString')({ value }),
    formatNumber: (value, { decimals, grouping } = {}) => fn('formatNumber')(omitUndefined({ value, decimals, grouping })),
    formatCurrency: (value, currency, { decimals, grouping } = {}) => {
        if (currency === undefined) throw new TypeError('a2ui formatCurrency requires a currency code');
        return fn('formatCurrency')(omitUndefined({ value, currency, decimals, grouping }));
    },
    formatDate: (value, format) => {
        if (typeof format !== 'string' || format === '') throw new TypeError('a2ui formatDate requires a format string');
        return fn('formatDate')({ value, format });
    },
    pluralize: (value, forms = {}) => {
        if (!isPlainObject(forms) || forms.other === undefined) throw new TypeError('a2ui pluralize requires forms with an "other" fallback');
        return fn('pluralize')({ value, ...forms });
    },
    openUrl: (url) => {
        if (typeof url !== 'string' || url.trim() === '') throw new TypeError('a2ui openUrl requires a url');
        return fn('openUrl')({ url });
    },
    and: (...values) => {
        const list = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
        if (list.length < 2) throw new TypeError('a2ui and requires at least two values');
        return fn('and')({ values: list });
    },
    or: (...values) => {
        const list = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
        if (list.length < 2) throw new TypeError('a2ui or requires at least two values');
        return fn('or')({ values: list });
    },
    not: (value) => fn('not')({ value })
});

/** Satu aturan checks: { condition: FunctionCall, message }. */
export function a2uiCheck(condition, message) {
    if (!isFunctionCall(condition)) {
        throw new TypeError('a2uiCheck condition must be a function call, e.g. a2uiFunctions.required({ path: "/email" })');
    }
    if (typeof message !== 'string' || message.trim() === '') {
        throw new TypeError('a2uiCheck requires a message');
    }
    return { condition, message };
}

/** Action event ke server: { event: { name, context? } }. */
export function a2uiEventAction(name, context) {
    if (typeof name !== 'string' || name.trim() === '') {
        throw new TypeError('a2ui event action requires a name');
    }
    if (context !== undefined && !isPlainObject(context)) {
        throw new TypeError('a2ui event context must be a plain object of literal/{path}/{call} values');
    }
    return { event: omitUndefined({ name, context }) };
}

/** Action fungsi lokal: { functionCall: { call, args, returnType } }. */
export function a2uiFunctionAction(callOrName, args) {
    const call = typeof callOrName === 'string' ? a2uiCall(callOrName, args ?? {}) : callOrName;
    if (!isFunctionCall(call)) {
        throw new TypeError('a2ui function action requires a function call, e.g. a2uiFunctions.openUrl("https://...")');
    }
    return { functionCall: call };
}

/**
 * Normalisasi action dari bentuk apa pun:
 * 'submit' | { name, context } -> event; { call, args } -> functionCall;
 * { event } / { functionCall } diteruskan setelah divalidasi.
 */
export function a2uiAction(input) {
    if (typeof input === 'string') return a2uiEventAction(input);
    if (!isPlainObject(input)) throw new TypeError('a2ui action must be a string, { event }, or { functionCall }');
    const kinds = ['event', 'functionCall'].filter(k => input[k] !== undefined);
    if (kinds.length > 1) throw new TypeError('a2ui action must have exactly one of event/functionCall');
    if (input.event !== undefined) return a2uiEventAction(input.event?.name, input.event?.context);
    if (input.functionCall !== undefined) return a2uiFunctionAction(input.functionCall);
    if (typeof input.name === 'string') return a2uiEventAction(input.name, input.context);
    if (typeof input.call === 'string') return a2uiFunctionAction(input);
    throw new TypeError('a2ui action must be a string, { event }, or { functionCall }');
}

/** Pesan action client->server: { version, action: { name, surfaceId, sourceComponentId, timestamp, context } }. */
export function a2uiClientAction({ name, surfaceId, sourceComponentId, context = {}, timestamp = new Date().toISOString(), version = DEFAULT_VERSION } = {}) {
    if (typeof name !== 'string' || name.trim() === '') throw new TypeError('a2uiClientAction requires a name');
    assertSurfaceId(surfaceId);
    if (!isPlainObject(context)) throw new TypeError('a2uiClientAction context must be a plain object');
    return {
        version,
        action: omitUndefined({
            name,
            surfaceId,
            sourceComponentId: sourceComponentId === undefined ? undefined : assertId(sourceComponentId, 'source component'),
            timestamp: timestamp instanceof Date ? timestamp.toISOString() : String(timestamp),
            context
        })
    };
}

/** Baca/normalisasi pesan action masuk (envelope atau objek action-nya). */
export function parseA2UIAction(payload) {
    const action = isPlainObject(payload?.action) ? payload.action : payload;
    if (!isPlainObject(action) || typeof action.name !== 'string' || action.name.trim() === '') {
        throw new TypeError('not an a2ui action message: action.name is required');
    }
    return {
        version: payload?.version ?? DEFAULT_VERSION,
        name: action.name,
        surfaceId: action.surfaceId,
        sourceComponentId: action.sourceComponentId,
        timestamp: action.timestamp,
        context: isPlainObject(action.context) ? action.context : {}
    };
}

// --- Validasi ---------------------------------------------------------------

function assertDynamic(value, kind, label) {
    if (isPathBinding(value)) { assertPath(value.path, `${label} path`); return; }
    if (isFunctionCall(value)) {
        if (!A2UI_BASIC_FUNCTIONS.includes(value.call)) {
            throw new TypeError(`a2ui ${label} function call must be one of ${A2UI_BASIC_FUNCTIONS.join(', ')}`);
        }
        return;
    }
    const ok = kind === 'string' ? typeof value === 'string'
        : kind === 'number' ? typeof value === 'number' && Number.isFinite(value)
        : kind === 'boolean' ? typeof value === 'boolean'
        : kind === 'stringList' ? Array.isArray(value) && value.every(v => typeof v === 'string')
        : false;
    if (!ok) {
        throw new TypeError(`a2ui ${label} must be a ${kind} literal, a { path } binding, or a { call, args } function call`);
    }
}

function assertMediaUrl(url, label) {
    if (isPathBinding(url) || isFunctionCall(url)) { assertDynamic(url, 'string', label); return; }
    if (typeof url !== 'string' || url.trim() === '') throw new TypeError(`a2ui ${label} requires a url`);
    if (/[\s\\\u0000-\u001f]/.test(url) || url.startsWith('//')) {
        throw new TypeError(`a2ui ${label} url is not allowed: ${url}`);
    }
    const scheme = url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
    if (!scheme) return; // path relatif
    if (scheme === 'http' || scheme === 'https') {
        if (!/^https?:\/\/[^/@\s]+/i.test(url)) throw new TypeError(`a2ui ${label} url must be scheme://host: ${url}`);
        return;
    }
    if (scheme === 'data' && /^data:(image\/(?!svg\+xml)|audio\/|video\/)/i.test(url)) return;
    throw new TypeError(`a2ui ${label} url scheme "${scheme}:" is not allowed (http, https, data:image|audio|video, or relative)`);
}

function assertChildList(children, label) {
    if (Array.isArray(children)) {
        for (const child of children) assertId(child, `${label} child`);
        return children;
    }
    if (isPlainObject(children) && typeof children.componentId === 'string') {
        assertId(children.componentId, `${label} template component`);
        assertPath(children.path, `${label} template path`);
        return [children.componentId];
    }
    throw new TypeError(`a2ui ${label} children must be an array of component ids or a template { componentId, path }`);
}

function assertChecks(checks, label) {
    if (!Array.isArray(checks)) throw new TypeError(`a2ui ${label} checks must be an array of { condition, message }`);
    for (const check of checks) a2uiCheck(check?.condition, check?.message);
}

const ISO_DATE_TIME = /^(\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?|\d{2}:\d{2}(:\d{2})?)$/;
function assertDateTimeValue(value, label) {
    assertDynamic(value, 'string', label);
    if (typeof value === 'string' && value !== '' && !ISO_DATE_TIME.test(value)) {
        throw new TypeError(`a2ui ${label} must be an ISO 8601 date, time, or date-time string`);
    }
}

// Validasi satu komponen (tanpa referensi antar-komponen).
function validateComponent(component, { strict = true, allowUnknownComponents = false } = {}) {
    if (!isPlainObject(component)) throw new TypeError('every a2ui component must be a plain object');
    assertId(component.id);
    if (typeof component.component !== 'string' || component.component.trim() === '') {
        throw new TypeError(`a2ui component "${component.id}" needs a component name`);
    }
    const name = component.component;
    const label = `${name} "${component.id}"`;
    if (component.weight !== undefined && (typeof component.weight !== 'number' || !Number.isFinite(component.weight) || component.weight < 0)) {
        throw new TypeError(`a2ui ${label} weight must be a non-negative number`);
    }
    if (component.accessibility !== undefined && !isPlainObject(component.accessibility)) {
        throw new TypeError(`a2ui ${label} accessibility must be a plain object`);
    }
    if (!A2UI_BASIC_COMPONENTS.includes(name)) {
        if (allowUnknownComponents || !strict) return component;
        throw new TypeError(`a2ui component "${component.id}" has unknown basic-catalog component "${name}" (pass allowUnknownComponents for custom catalogs)`);
    }
    if (strict) {
        const allowed = new Set(['id', 'component', 'weight', 'accessibility', ...A2UI_COMPONENT_PROPS[name]]);
        for (const key of Object.keys(component)) {
            if (!allowed.has(key)) throw new TypeError(`a2ui ${label} has unknown property "${key}" for the basic catalog`);
        }
    }
    if (component.checks !== undefined) {
        if (!CHECKABLE.has(name)) throw new TypeError(`a2ui ${label} does not support checks in the basic catalog`);
        assertChecks(component.checks, label);
    }
    const required = (...keys) => {
        for (const key of keys) {
            if (component[key] === undefined) throw new TypeError(`a2ui ${label} requires ${key}`);
        }
    };
    switch (name) {
        case 'Text':
            required('text'); assertDynamic(component.text, 'string', `${label} text`);
            if (component.variant !== undefined) assertEnum(component.variant, A2UI_ENUMS.textVariant, `a2ui ${label} variant`);
            break;
        case 'Image':
            required('url'); assertMediaUrl(component.url, label);
            if (component.description !== undefined) assertDynamic(component.description, 'string', `${label} description`);
            if (component.variant !== undefined) assertEnum(component.variant, A2UI_ENUMS.imageVariant, `a2ui ${label} variant`);
            if (component.fit !== undefined) assertEnum(component.fit, A2UI_ENUMS.imageFit, `a2ui ${label} fit`);
            break;
        case 'Icon': {
            required('name');
            const iconName = component.name;
            if (typeof iconName === 'string') assertEnum(iconName, A2UI_ICON_NAMES, `a2ui ${label} name`);
            else if (isPathBinding(iconName)) assertPath(iconName.path, `${label} name path`);
            else if (!(isPlainObject(iconName) && typeof iconName.svgPath === 'string' && iconName.svgPath.trim() !== '' && Object.keys(iconName).length === 1)) {
                throw new TypeError(`a2ui ${label} name must be a basic-catalog icon name, { svgPath }, or { path }`);
            }
            break;
        }
        case 'Video':
            required('url'); assertMediaUrl(component.url, label);
            break;
        case 'AudioPlayer':
            required('url'); assertMediaUrl(component.url, label);
            if (component.description !== undefined) assertDynamic(component.description, 'string', `${label} description`);
            break;
        case 'Row':
        case 'Column':
            required('children'); assertChildList(component.children, label);
            if (component.justify !== undefined) assertEnum(component.justify, A2UI_ENUMS.justify, `a2ui ${label} justify`);
            if (component.align !== undefined) assertEnum(component.align, A2UI_ENUMS.align, `a2ui ${label} align`);
            break;
        case 'List':
            required('children'); assertChildList(component.children, label);
            if (component.direction !== undefined) assertEnum(component.direction, A2UI_ENUMS.listDirection, `a2ui ${label} direction`);
            if (component.align !== undefined) assertEnum(component.align, A2UI_ENUMS.align, `a2ui ${label} align`);
            if (component.listStyle !== undefined) assertEnum(component.listStyle, A2UI_ENUMS.listStyle, `a2ui ${label} listStyle`);
            break;
        case 'Card':
            required('child'); assertId(component.child, `${label} child`);
            break;
        case 'Tabs': {
            required('tabs');
            if (!Array.isArray(component.tabs) || component.tabs.length === 0) {
                throw new TypeError(`a2ui ${label} tabs must be a non-empty array of { title, child }`);
            }
            for (const tab of component.tabs) {
                if (!isPlainObject(tab)) throw new TypeError(`a2ui ${label} each tab must be { title, child }`);
                if (strict) {
                    for (const key of Object.keys(tab)) {
                        if (!['title', 'child'].includes(key)) throw new TypeError(`a2ui ${label} tab has unknown property "${key}"`);
                    }
                }
                assertDynamic(tab.title, 'string', `${label} tab title`);
                assertId(tab.child, `${label} tab child`);
            }
            break;
        }
        case 'Modal':
            required('trigger', 'content');
            assertId(component.trigger, `${label} trigger`);
            assertId(component.content, `${label} content`);
            break;
        case 'Divider':
            if (component.axis !== undefined) assertEnum(component.axis, A2UI_ENUMS.dividerAxis, `a2ui ${label} axis`);
            break;
        case 'Button':
            required('child'); assertId(component.child, `${label} child`);
            if (component.variant !== undefined) assertEnum(component.variant, A2UI_ENUMS.buttonVariant, `a2ui ${label} variant`);
            if (component.action === undefined) {
                if (strict) throw new TypeError(`a2ui ${label} requires action ({ event } or { functionCall })`);
            } else {
                a2uiAction(component.action);
                if (!isPlainObject(component.action) || (component.action.event === undefined && component.action.functionCall === undefined)) {
                    throw new TypeError(`a2ui ${label} action must be { event } or { functionCall }`);
                }
            }
            break;
        case 'TextField':
            required('label'); assertDynamic(component.label, 'string', `${label} label`);
            if (component.value !== undefined) assertDynamic(component.value, 'string', `${label} value`);
            if (component.variant !== undefined) assertEnum(component.variant, A2UI_ENUMS.textFieldVariant, `a2ui ${label} variant`);
            if (component.validationRegexp !== undefined) {
                if (typeof component.validationRegexp !== 'string') throw new TypeError(`a2ui ${label} validationRegexp must be a string`);
                try { new RegExp(component.validationRegexp); } catch { throw new TypeError(`a2ui ${label} validationRegexp is not a valid regular expression`); }
            }
            break;
        case 'CheckBox':
            required('label', 'value');
            assertDynamic(component.label, 'string', `${label} label`);
            assertDynamic(component.value, 'boolean', `${label} value`);
            break;
        case 'ChoicePicker': {
            required('options', 'value');
            if (component.label !== undefined) assertDynamic(component.label, 'string', `${label} label`);
            if (component.variant !== undefined) assertEnum(component.variant, A2UI_ENUMS.choicePickerVariant, `a2ui ${label} variant`);
            if (component.displayStyle !== undefined) assertEnum(component.displayStyle, A2UI_ENUMS.choicePickerDisplayStyle, `a2ui ${label} displayStyle`);
            if (component.filterable !== undefined && typeof component.filterable !== 'boolean') {
                throw new TypeError(`a2ui ${label} filterable must be a boolean`);
            }
            if (!Array.isArray(component.options) || component.options.length === 0) {
                throw new TypeError(`a2ui ${label} options must be a non-empty array of { label, value }`);
            }
            const optionValues = new Set();
            for (const option of component.options) {
                if (!isPlainObject(option)) throw new TypeError(`a2ui ${label} each option must be { label, value }`);
                assertDynamic(option.label, 'string', `${label} option label`);
                if (typeof option.value !== 'string') throw new TypeError(`a2ui ${label} option value must be a string`);
                if (optionValues.has(option.value)) throw new TypeError(`a2ui ${label} duplicate option value "${option.value}"`);
                optionValues.add(option.value);
            }
            assertDynamic(component.value, 'stringList', `${label} value`);
            if (Array.isArray(component.value)) {
                for (const selected of component.value) {
                    if (!optionValues.has(selected)) throw new TypeError(`a2ui ${label} selected value "${selected}" is not one of its options`);
                }
                if ((component.variant ?? 'mutuallyExclusive') === 'mutuallyExclusive' && component.value.length > 1) {
                    throw new TypeError(`a2ui ${label} variant mutuallyExclusive allows at most one selected value`);
                }
            }
            break;
        }
        case 'Slider': {
            required('value', 'max');
            if (component.label !== undefined) assertDynamic(component.label, 'string', `${label} label`);
            assertDynamic(component.value, 'number', `${label} value`);
            for (const key of ['min', 'max']) {
                if (component[key] !== undefined && (typeof component[key] !== 'number' || !Number.isFinite(component[key]))) {
                    throw new TypeError(`a2ui ${label} ${key} must be a number`);
                }
            }
            const min = component.min ?? 0;
            if (min > component.max) throw new TypeError(`a2ui ${label} min must not exceed max`);
            if (typeof component.value === 'number' && (component.value < min || component.value > component.max)) {
                throw new TypeError(`a2ui ${label} value must be between min and max`);
            }
            break;
        }
        case 'DateTimeInput': {
            required('value'); assertDateTimeValue(component.value, `${label} value`);
            for (const key of ['enableDate', 'enableTime']) {
                if (component[key] !== undefined && typeof component[key] !== 'boolean') {
                    throw new TypeError(`a2ui ${label} ${key} must be a boolean`);
                }
            }
            if (strict && component.enableDate !== true && component.enableTime !== true) {
                throw new TypeError(`a2ui ${label} requires enableDate and/or enableTime to be true`);
            }
            if (component.min !== undefined) assertDateTimeValue(component.min, `${label} min`);
            if (component.max !== undefined) assertDateTimeValue(component.max, `${label} max`);
            if (typeof component.min === 'string' && typeof component.max === 'string' && component.min > component.max) {
                throw new TypeError(`a2ui ${label} min must not exceed max`);
            }
            if (component.label !== undefined) assertDynamic(component.label, 'string', `${label} label`);
            break;
        }
    }
    return component;
}

const referencesOf = (component) => {
    const refs = [];
    if (typeof component.child === 'string') refs.push(component.child);
    if (component.children !== undefined) {
        try { refs.push(...assertChildList(component.children, component.component)); } catch { /* divalidasi di validateComponent */ }
    }
    if (Array.isArray(component.tabs)) {
        for (const tab of component.tabs) if (typeof tab?.child === 'string') refs.push(tab.child);
    }
    if (typeof component.trigger === 'string') refs.push(component.trigger);
    if (typeof component.content === 'string') refs.push(component.content);
    return refs;
};

/**
 * Validasi daftar komponen katalog basic v0.9: id unik, tepat satu root
 * ber-id "root", semua referensi (child/children/template/tabs/trigger/
 * content) ada, enum/required/tipe dynamic sesuai spek, tanpa siklus
 * referensi langsung. Opsi: { root, strict=true, allowUnknownComponents }.
 * strict:false melonggarkan props tak dikenal, komponen kustom, action
 * Button yang hilang, dan enableDate/enableTime (jalur legacy rz18).
 */
export function validateA2UIBasic(components, { root = ROOT_ID, strict = true, allowUnknownComponents = false } = {}) {
    if (!Array.isArray(components) || components.length === 0) {
        throw new TypeError('a2ui requires at least one component');
    }
    const byId = new Map();
    for (const component of components) {
        validateComponent(component, { strict, allowUnknownComponents });
        if (byId.has(component.id)) throw new TypeError(`duplicate a2ui component id "${component.id}"`);
        byId.set(component.id, component);
    }
    if (root !== null && root !== undefined && !byId.has(root)) {
        throw new TypeError(`a2ui components must include one with id "${root}" to serve as the root`);
    }
    for (const component of components) {
        for (const ref of referencesOf(component)) {
            if (!byId.has(ref)) {
                throw new TypeError(`a2ui component "${component.id}" child "${ref}" does not exist`);
            }
        }
    }
    // Siklus referensi langsung (template dikecualikan: rekursi pohon sah).
    const state = new Map();
    const visit = (id, trail) => {
        if (state.get(id) === 'done') return;
        if (state.get(id) === 'open') {
            throw new TypeError(`a2ui component reference cycle: ${[...trail, id].join(' -> ')}`);
        }
        state.set(id, 'open');
        const component = byId.get(id);
        const direct = referencesOf(component).filter(ref =>
            !(isPlainObject(component.children) && component.children.componentId === ref));
        for (const ref of direct) visit(ref, [...trail, id]);
        state.set(id, 'done');
    };
    for (const id of byId.keys()) visit(id, []);
    return components;
}
export const a2uiValidateComponents = validateA2UIBasic;

/** Validasi theme createSurface katalog basic (primaryColor/iconUrl/agentDisplayName). */
export function validateA2UITheme(theme) {
    if (!isPlainObject(theme)) throw new TypeError('a2ui theme must be a plain object');
    if (theme.primaryColor !== undefined && !/^#[0-9a-fA-F]{6}$/.test(theme.primaryColor)) {
        throw new TypeError('a2ui theme primaryColor must be a hex color like "#00BFFF"');
    }
    if (theme.iconUrl !== undefined) assertMediaUrl(theme.iconUrl, 'theme iconUrl');
    if (theme.agentDisplayName !== undefined && typeof theme.agentDisplayName !== 'string') {
        throw new TypeError('a2ui theme agentDisplayName must be a string');
    }
    return theme;
}

// --- Builder komponen murni (id dulu, seperti extras.js) --------------------

const commonOpts = ({ weight, accessibility } = {}) => omitUndefined({ weight, accessibility });
const dynamicString = (value) => (isPathBinding(value) || isFunctionCall(value) ? value : String(value));
const node = (component, id, props) => validateComponent(omitUndefined({ id: assertId(id), component, ...props }), { strict: false });

export function a2uiBasicText(id, text, { variant = 'body', ...common } = {}) {
    assertEnum(variant, A2UI_ENUMS.textVariant, 'a2uiBasicText variant');
    return node('Text', id, { text: dynamicString(text), variant, ...commonOpts(common) });
}
export function a2uiBasicImage(id, url, { variant = 'header', fit = 'cover', description, ...common } = {}) {
    assertEnum(variant, A2UI_ENUMS.imageVariant, 'a2uiBasicImage variant');
    assertEnum(fit, A2UI_ENUMS.imageFit, 'a2uiBasicImage fit');
    return node('Image', id, {
        url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''),
        description: description === undefined ? undefined : dynamicString(description),
        variant, fit, ...commonOpts(common)
    });
}
export function a2uiIcon(id, name, { ...common } = {}) {
    return node('Icon', id, { name, ...commonOpts(common) });
}
export function a2uiVideo(id, url, { ...common } = {}) {
    return node('Video', id, { url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''), ...commonOpts(common) });
}
export function a2uiAudioPlayer(id, url, { description, ...common } = {}) {
    return node('AudioPlayer', id, {
        url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''),
        description: description === undefined ? undefined : dynamicString(description),
        ...commonOpts(common)
    });
}
const container = (component) => (id, children = [], { justify, align, ...common } = {}) => {
    if (justify !== undefined) assertEnum(justify, A2UI_ENUMS.justify, `a2ui ${component} justify`);
    if (align !== undefined) assertEnum(align, A2UI_ENUMS.align, `a2ui ${component} align`);
    return node(component, id, { children, justify, align, ...commonOpts(common) });
};
export const a2uiBasicRow = container('Row');
export const a2uiBasicColumn = container('Column');
export function a2uiList(id, children = [], { direction = 'vertical', align, listStyle, ...common } = {}) {
    assertEnum(direction, A2UI_ENUMS.listDirection, 'a2uiList direction');
    if (align !== undefined) assertEnum(align, A2UI_ENUMS.align, 'a2uiList align');
    if (listStyle !== undefined) assertEnum(listStyle, A2UI_ENUMS.listStyle, 'a2uiList listStyle');
    return node('List', id, { children, direction, align, listStyle, ...commonOpts(common) });
}
export function a2uiBasicCard(id, child, { ...common } = {}) {
    if (typeof child !== 'string' || child.trim() === '') {
        throw new TypeError('a2uiBasicCard takes the id of one child component, not an array');
    }
    return node('Card', id, { child, ...commonOpts(common) });
}
export function a2uiTabs(id, tabs, { ...common } = {}) {
    const normalized = Array.isArray(tabs)
        ? tabs.map(tab => isPlainObject(tab) ? { title: dynamicString(tab.title), child: tab.child } : tab)
        : tabs;
    return node('Tabs', id, { tabs: normalized, ...commonOpts(common) });
}
export function a2uiModal(id, trigger, content, { ...common } = {}) {
    const opts = isPlainObject(trigger) ? trigger : { trigger, content, ...common };
    return node('Modal', id, { trigger: opts.trigger, content: opts.content, ...commonOpts(opts) });
}
export function a2uiDivider(id, { axis = 'horizontal', ...common } = {}) {
    assertEnum(axis, A2UI_ENUMS.dividerAxis, 'a2uiDivider axis');
    return node('Divider', id, { axis, ...commonOpts(common) });
}
export function a2uiButton(id, child, { variant = 'primary', action, event, functionCall, checks, ...common } = {}) {
    if (typeof child !== 'string' || child.trim() === '') {
        throw new TypeError('a2uiButton takes the id of a child component (e.g. a Text label)');
    }
    assertEnum(variant, A2UI_ENUMS.buttonVariant, 'a2uiButton variant');
    const resolved = action !== undefined ? a2uiAction(action)
        : event !== undefined ? a2uiEventAction(typeof event === 'string' ? event : event?.name, typeof event === 'string' ? undefined : event?.context)
        : functionCall !== undefined ? a2uiFunctionAction(functionCall)
        : undefined;
    return node('Button', id, { child, variant, action: resolved, checks, ...commonOpts(common) });
}
export function a2uiTextField(id, label, { value, variant = 'shortText', validationRegexp, checks, ...common } = {}) {
    const resolvedVariant = TEXT_FIELD_ALIASES[variant] ?? variant;
    assertEnum(resolvedVariant, A2UI_ENUMS.textFieldVariant, 'a2uiTextField variant');
    return node('TextField', id, {
        label: dynamicString(label),
        value: value === undefined || isPathBinding(value) || isFunctionCall(value) ? value : String(value),
        variant: resolvedVariant, validationRegexp, checks, ...commonOpts(common)
    });
}
export function a2uiCheckBox(id, label, { value = false, checks, ...common } = {}) {
    return node('CheckBox', id, { label: dynamicString(label), value, checks, ...commonOpts(common) });
}
export function a2uiChoicePicker(id, label, options, { value = [], variant = 'mutuallyExclusive', displayStyle = 'checkbox', filterable = false, checks, ...common } = {}) {
    // Bentuk form_message: a2uiChoicePicker(id, { label, variant, options: [{ id, title }], allowCustomAnswer })
    if (isPlainObject(label) && Array.isArray(label.options)) {
        assertEnum(label.variant ?? 'mutuallyExclusive', A2UI_ENUMS.choicePickerVariant, 'a2uiChoicePicker variant');
        return {
            id,
            component: 'ChoicePicker',
            variant: label.variant ?? 'mutuallyExclusive',
            label: label.label,
            options: label.options.map(option => ({ id: option?.id ?? option?.value, title: option?.title ?? option?.label })),
            allow_custom_answer: label.allowCustomAnswer ?? label.allow_custom_answer ?? false,
            default_id: label.default_id ?? label.default,
            button: label.button
        };
    }
    // Bentuk pendek: a2uiChoicePicker(id, options, opts)
    if (Array.isArray(label)) {
        const opts = isPlainObject(options) ? options : {};
        return a2uiChoicePicker(id, opts.label, label, opts);
    }
    assertEnum(variant, A2UI_ENUMS.choicePickerVariant, 'a2uiChoicePicker variant');
    assertEnum(displayStyle, A2UI_ENUMS.choicePickerDisplayStyle, 'a2uiChoicePicker displayStyle');
    const normalizedOptions = Array.isArray(options)
        ? options.map(option => isPlainObject(option)
            ? { label: dynamicString(option.label), value: String(option.value) }
            : { label: String(option), value: String(option) })
        : options;
    return node('ChoicePicker', id, {
        label: label === undefined ? undefined : dynamicString(label),
        variant, options: normalizedOptions, value, displayStyle, filterable, checks, ...commonOpts(common)
    });
}
export function a2uiSlider(id, label, { value = 0, max = 100, min = 0, checks, ...common } = {}) {
    const opts = isPlainObject(label) ? label : { label, value, max, min, checks, ...common };
    return node('Slider', id, {
        label: opts.label === undefined ? undefined : dynamicString(opts.label),
        min: opts.min ?? 0, max: opts.max ?? 100, value: opts.value ?? 0,
        checks: opts.checks, ...commonOpts(opts)
    });
}
export function a2uiDateTimeInput(id, label, { value = '', enableDate, enableTime, min, max, checks, ...common } = {}) {
    const opts = isPlainObject(label) ? label : { label, value, enableDate, enableTime, min, max, checks, ...common };
    const resolvedEnableDate = opts.enableDate ?? (opts.enableTime === undefined ? true : false);
    const resolvedEnableTime = opts.enableTime ?? false;
    return node('DateTimeInput', id, {
        label: opts.label === undefined ? undefined : dynamicString(opts.label),
        value: opts.value ?? '', enableDate: resolvedEnableDate, enableTime: resolvedEnableTime,
        min: opts.min, max: opts.max, checks: opts.checks, ...commonOpts(opts)
    });
}

/** Namespace semua 18 builder komponen katalog basic. */
export const a2uiBasic = Object.freeze({
    Text: a2uiBasicText, Image: a2uiBasicImage, Icon: a2uiIcon, Video: a2uiVideo,
    AudioPlayer: a2uiAudioPlayer, Row: a2uiBasicRow, Column: a2uiBasicColumn,
    List: a2uiList, Card: a2uiBasicCard, Tabs: a2uiTabs, Modal: a2uiModal,
    Divider: a2uiDivider, Button: a2uiButton, TextField: a2uiTextField,
    CheckBox: a2uiCheckBox, ChoicePicker: a2uiChoicePicker, Slider: a2uiSlider,
    DateTimeInput: a2uiDateTimeInput
});

// --- Envelope surface --------------------------------------------------------

export function a2uiCreateSurface({ surfaceId, catalogId = DEFAULT_CATALOG_ID, theme, sendDataModel, version = DEFAULT_VERSION } = {}) {
    assertSurfaceId(surfaceId);
    if (typeof catalogId !== 'string' || catalogId.trim() === '') throw new TypeError('a2ui catalogId must be a non-empty string');
    if (theme !== undefined) validateA2UITheme(theme);
    return {
        version,
        createSurface: omitUndefined({
            surfaceId, catalogId, theme,
            sendDataModel: sendDataModel === undefined ? undefined : !!sendDataModel
        })
    };
}

export function a2uiUpdateComponents(surfaceId, components, { version = DEFAULT_VERSION, validate = true, strict = true, allowUnknownComponents = false } = {}) {
    assertSurfaceId(surfaceId);
    if (validate) validateA2UIBasic(components, { strict, allowUnknownComponents });
    else if (!Array.isArray(components)) throw new TypeError('a2ui updateComponents components must be an array');
    return { version, updateComponents: { surfaceId, components } };
}

/**
 * updateDataModel: a2uiUpdateDataModel(surfaceId, value) mengganti seluruh
 * model; a2uiUpdateDataModel(surfaceId, { path, value }) per path;
 * tanpa value (atau delete:true) menghapus key di path.
 */
export function a2uiUpdateDataModel(surfaceId, valueOrOptions, maybeOptions = {}) {
    assertSurfaceId(surfaceId);
    const isOptions = isPlainObject(valueOrOptions) && ('path' in valueOrOptions || 'value' in valueOrOptions || 'delete' in valueOrOptions || 'version' in valueOrOptions);
    const opts = isOptions ? valueOrOptions : { ...maybeOptions, value: valueOrOptions };
    const { path, version = DEFAULT_VERSION } = opts;
    if (path !== undefined && path !== '/') assertPath(path, 'updateDataModel path');
    const payload = { surfaceId };
    if (path !== undefined) payload.path = path;
    if (!opts.delete && has(opts, 'value') && opts.value !== undefined) payload.value = opts.value;
    else if (!opts.delete && !isOptions) payload.value = valueOrOptions;
    return { version, updateDataModel: payload };
}
export function a2uiRemoveDataModel(surfaceId, path, { version = DEFAULT_VERSION } = {}) {
    return a2uiUpdateDataModel(surfaceId, { path: assertPath(path, 'updateDataModel path'), delete: true, version });
}

export function a2uiDeleteSurface(surfaceId, { version = DEFAULT_VERSION } = {}) {
    assertSurfaceId(surfaceId);
    return { version, deleteSurface: { surfaceId } };
}

/**
 * Urutan envelope lengkap satu surface:
 * [createSurface, updateComponents, updateDataModel?, ...dataUpdates].
 * dataModel = nilai utuh; dataUpdates = [{ path, value } | { path, delete:true }].
 */
export function a2uiEnvelopes(components, {
    surfaceId = `card-${randomUUID()}`, catalogId, theme, sendDataModel,
    dataModel, dataUpdates = [], version = DEFAULT_VERSION,
    validate = true, strict = true, allowUnknownComponents = false
} = {}) {
    const envelopes = [
        a2uiCreateSurface({ surfaceId, catalogId, theme, sendDataModel, version }),
        a2uiUpdateComponents(surfaceId, components, { version, validate, strict, allowUnknownComponents })
    ];
    if (dataModel !== undefined) envelopes.push(a2uiUpdateDataModel(surfaceId, { value: dataModel, version }));
    for (const update of dataUpdates) envelopes.push(a2uiUpdateDataModel(surfaceId, { ...update, version }));
    return envelopes;
}

// --- Data model lokal (JSON Pointer) -----------------------------------------

const pointerSegments = (path) => {
    if (path === '/' || path === '') return [];
    const raw = path.startsWith('/') ? path.slice(1) : path;
    return raw.split('/').map(segment => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
};

/** Baca nilai di path JSON Pointer (absolut "/a/b" atau relatif "a/b" dari scope). */
export function resolveA2UIPath(model, path, scope) {
    assertPath(path);
    let current = path.startsWith('/') ? model : (scope ?? model);
    for (const segment of pointerSegments(path)) {
        if (current === null || typeof current !== 'object') return undefined;
        current = Array.isArray(current) ? current[segment === '-' ? current.length - 1 : Number(segment)] : current[segment];
    }
    return current;
}

/** Resolusi nilai dynamic { path } terhadap model; literal diteruskan, { call } tidak dieksekusi. */
export function a2uiResolveValue(value, model, scope) {
    return isPathBinding(value) ? resolveA2UIPath(model, value.path, scope) : value;
}

/**
 * Terapkan satu updateDataModel (envelope atau { path, value }) ke model,
 * kembalikan model baru (input tidak diubah). Tanpa value = hapus key.
 */
export function applyA2UIDataModel(model, update) {
    const payload = isPlainObject(update?.updateDataModel) ? update.updateDataModel : update;
    if (!isPlainObject(payload)) throw new TypeError('applyA2UIDataModel requires an updateDataModel envelope or { path, value }');
    const segments = pointerSegments(payload.path ?? '/');
    const hasValue = has(payload, 'value');
    if (segments.length === 0) return hasValue ? structuredClone(payload.value) : {};
    const root = structuredClone(isPlainObject(model) || Array.isArray(model) ? model : {});
    let current = root;
    for (let i = 0; i < segments.length - 1; i++) {
        const segment = segments[i];
        const nextIsIndex = /^\d+$/.test(segments[i + 1]);
        if (Array.isArray(current)) {
            const index = segment === '-' ? current.length : Number(segment);
            if (!Number.isInteger(index)) throw new TypeError(`a2ui data model path segment "${segment}" is not an array index`);
            current[index] ??= nextIsIndex ? [] : {};
            current = current[index];
        } else {
            current[segment] ??= nextIsIndex ? [] : {};
            current = current[segment];
        }
    }
    const last = segments[segments.length - 1];
    if (Array.isArray(current)) {
        const index = last === '-' ? current.length : Number(last);
        if (!Number.isInteger(index)) throw new TypeError(`a2ui data model path segment "${last}" is not an array index`);
        if (hasValue) current[index] = structuredClone(payload.value);
        else current.splice(index, 1);
    } else if (hasValue) {
        current[last] = structuredClone(payload.value);
    } else {
        delete current[last];
    }
    return root;
}

// --- Class builder -------------------------------------------------------------

export class A2UI {
    constructor({ catalogId = DEFAULT_CATALOG_ID, version = DEFAULT_VERSION, surfaceId, theme, sendDataModel, dataModel } = {}) {
        this._version = version;
        this._catalogId = catalogId;
        this._surfaceId = surfaceId;
        this._theme = theme === undefined ? undefined : validateA2UITheme(theme);
        this._sendDataModel = sendDataModel;
        this._dataModel = dataModel;
        this._dataUpdates = [];
        this._components = new Map();
        this._counter = 0;
        this._rootChildren = [];
        this._rootOptions = {};
    }
    #nextId(prefix) {
        let id;
        do { id = `${prefix}_${(this._counter++).toString(36)}`; } while (this._components.has(id) || id === ROOT_ID);
        return id;
    }
    #reg(id, component, extra = {}) {
        id ??= this.#nextId(component.toLowerCase());
        assertId(id);
        if (this._components.has(id)) throw new Error(`Component id "${id}" already used`);
        const nodeObject = validateComponent(omitUndefined({ id, component, ...extra }), { strict: false, allowUnknownComponents: true });
        this._components.set(id, nodeObject);
        return id;
    }
    /** Tambah komponen mentah (termasuk katalog kustom); kembalikan id-nya. */
    add(component) {
        if (!isPlainObject(component)) throw new TypeError('a2ui add(component) requires a plain object');
        const { id, component: name, ...props } = component;
        if (typeof name !== 'string' || name.trim() === '') throw new TypeError('a2ui add(component) requires a component name');
        return this.#reg(id, name, props);
    }
    component(name, props = {}, { id } = {}) {
        return this.#reg(id, name, props);
    }
    has(id) { return this._components.has(id); }
    get(id) { return this._components.get(id); }
    remove(id) { return this._components.delete(id); }
    components() { return [...this._components.values()]; }

    text(text, { id, variant = 'body', ...common } = {}) {
        assertEnum(variant, A2UI_ENUMS.textVariant, 'text variant');
        return this.#reg(id, 'Text', { text: dynamicString(text), variant, ...commonOpts(common) });
    }
    image(url, { id, variant = 'header', fit = 'cover', description, ...common } = {}) {
        assertEnum(variant, A2UI_ENUMS.imageVariant, 'image variant');
        assertEnum(fit, A2UI_ENUMS.imageFit, 'image fit');
        return this.#reg(id, 'Image', {
            url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''),
            description: description === undefined ? undefined : dynamicString(description),
            variant, fit, ...commonOpts(common)
        });
    }
    icon(name, { id, ...common } = {}) {
        return this.#reg(id, 'Icon', { name, ...commonOpts(common) });
    }
    video(url, { id, ...common } = {}) {
        return this.#reg(id, 'Video', { url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''), ...commonOpts(common) });
    }
    audioPlayer(url, { id, description, ...common } = {}) {
        return this.#reg(id, 'AudioPlayer', {
            url: isPathBinding(url) || isFunctionCall(url) ? url : String(url ?? ''),
            description: description === undefined ? undefined : dynamicString(description),
            ...commonOpts(common)
        });
    }
    checkbox(label, { id, value = false, checks, ...common } = {}) {
        return this.#reg(id, 'CheckBox', { label: dynamicString(label), value, checks, ...commonOpts(common) });
    }
    checkBox(label, options = {}) { return this.checkbox(label, options); }
    textField(label, { id, variant = 'shortText', value, validationRegexp, checks, ...common } = {}) {
        const resolvedVariant = TEXT_FIELD_ALIASES[variant] ?? variant;
        assertEnum(resolvedVariant, A2UI_ENUMS.textFieldVariant, 'textField variant');
        return this.#reg(id, 'TextField', {
            label: dynamicString(label),
            value: value === undefined || isPathBinding(value) || isFunctionCall(value) ? value : String(value),
            variant: resolvedVariant, validationRegexp, checks, ...commonOpts(common)
        });
    }
    button(childId, { id, variant = 'primary', action, event, functionCall, checks, ...common } = {}) {
        if (!childId) throw new TypeError('button(childId) requires the id of a child component (e.g. from .text())');
        assertEnum(variant, A2UI_ENUMS.buttonVariant, 'button variant');
        const resolved = action !== undefined ? a2uiAction(action)
            : event !== undefined ? a2uiEventAction(typeof event === 'string' ? event : event?.name, typeof event === 'string' ? undefined : event?.context)
            : functionCall !== undefined ? a2uiFunctionAction(functionCall)
            : undefined;
        return this.#reg(id, 'Button', { child: childId, variant, action: resolved, checks, ...commonOpts(common) });
    }
    card(childId, { id, ...common } = {}) {
        if (typeof childId !== 'string' || childId.trim() === '') {
            throw new TypeError('card(childId) requires the id of one child component');
        }
        return this.#reg(id, 'Card', { child: childId, ...commonOpts(common) });
    }
    column(children = [], { id, justify, align, ...common } = {}) {
        if (Array.isArray(children) && children.length === 0) {
            throw new TypeError('column(children) requires at least one child id');
        }
        if (justify !== undefined) assertEnum(justify, A2UI_ENUMS.justify, 'column justify');
        if (align !== undefined) assertEnum(align, A2UI_ENUMS.align, 'column align');
        return this.#reg(id, 'Column', { children, justify, align, ...commonOpts(common) });
    }
    row(children = [], { id, justify, align, ...common } = {}) {
        if (Array.isArray(children) && children.length === 0) {
            throw new TypeError('row(children) requires at least one child id');
        }
        if (justify !== undefined) assertEnum(justify, A2UI_ENUMS.justify, 'row justify');
        if (align !== undefined) assertEnum(align, A2UI_ENUMS.align, 'row align');
        return this.#reg(id, 'Row', { children, justify, align, ...commonOpts(common) });
    }
    list(children = [], { id, direction = 'vertical', align, listStyle, ...common } = {}) {
        if (Array.isArray(children) && children.length === 0) {
            throw new TypeError('list(children) requires at least one child id or a template { componentId, path }');
        }
        assertEnum(direction, A2UI_ENUMS.listDirection, 'list direction');
        if (align !== undefined) assertEnum(align, A2UI_ENUMS.align, 'list align');
        if (listStyle !== undefined) assertEnum(listStyle, A2UI_ENUMS.listStyle, 'list listStyle');
        return this.#reg(id, 'List', { children, direction, align, listStyle, ...commonOpts(common) });
    }
    tabs(tabs, { id, ...common } = {}) {
        const normalized = Array.isArray(tabs)
            ? tabs.map(tab => isPlainObject(tab) ? { title: dynamicString(tab.title), child: tab.child } : tab)
            : tabs;
        return this.#reg(id, 'Tabs', { tabs: normalized, ...commonOpts(common) });
    }
    modal(trigger, content, { id, ...common } = {}) {
        const opts = isPlainObject(trigger) && content === undefined ? trigger : { trigger, content, id, ...common };
        return this.#reg(opts.id, 'Modal', { trigger: opts.trigger, content: opts.content, ...commonOpts(opts) });
    }
    divider(options = {}) {
        const { id, axis = 'horizontal', ...common } = typeof options === 'string' ? { axis: options } : options;
        assertEnum(axis, A2UI_ENUMS.dividerAxis, 'divider axis');
        return this.#reg(id, 'Divider', { axis, ...commonOpts(common) });
    }
    choicePicker(label, options, { id, variant = 'mutuallyExclusive', value = [], displayStyle = 'checkbox', filterable = false, checks, ...common } = {}) {
        if (!Array.isArray(options) || options.length === 0) {
            throw new TypeError('choicePicker(label, options) requires a non-empty options array of {label, value}');
        }
        assertEnum(variant, A2UI_ENUMS.choicePickerVariant, 'choicePicker variant');
        assertEnum(displayStyle, A2UI_ENUMS.choicePickerDisplayStyle, 'choicePicker displayStyle');
        return this.#reg(id, 'ChoicePicker', {
            label: label === undefined ? undefined : dynamicString(label),
            variant, value,
            options: options.map(option => isPlainObject(option)
                ? { label: dynamicString(option.label), value: String(option.value) }
                : { label: String(option), value: String(option) }),
            displayStyle, filterable, checks, ...commonOpts(common)
        });
    }
    slider(label, { id, value = 0, max = 100, min = 0, checks, ...common } = {}) {
        const opts = isPlainObject(label) ? label : { label, id, value, max, min, checks, ...common };
        return this.#reg(opts.id, 'Slider', {
            label: opts.label === undefined ? undefined : dynamicString(opts.label),
            min: opts.min ?? 0, max: opts.max ?? 100, value: opts.value ?? 0,
            checks: opts.checks, ...commonOpts(opts)
        });
    }
    dateTimeInput(label, { id, value = '', enableDate, enableTime, min, max, checks, ...common } = {}) {
        const opts = isPlainObject(label) ? label : { label, id, value, enableDate, enableTime, min, max, checks, ...common };
        return this.#reg(opts.id, 'DateTimeInput', {
            label: opts.label === undefined ? undefined : dynamicString(opts.label),
            value: opts.value ?? '',
            enableDate: opts.enableDate ?? (opts.enableTime === undefined ? true : false),
            enableTime: opts.enableTime ?? false,
            min: opts.min, max: opts.max, checks: opts.checks, ...commonOpts(opts)
        });
    }

    /**
     * Tetapkan isi root. Bentuk lama: root([id, ...]) membuat Column "root".
     * Opsi: { component: 'Column'|'Row'|'List'|'Card', justify, align, direction }.
     * Tanpa root() pun build() jalan bila ada komponen ber-id "root".
     */
    root(children, { component = 'Column', justify, align, direction } = {}) {
        if (typeof children === 'string') {
            if (children !== ROOT_ID) {
                throw new TypeError(`root component id must be "${ROOT_ID}"; create that component with { id: "${ROOT_ID}" } or pass root([...ids])`);
            }
            this._rootChildren = [];
            this._rootOptions = {};
            return this;
        }
        if (!Array.isArray(children) || children.length === 0) {
            if (!(isPlainObject(children) && typeof children.componentId === 'string')) {
                throw new TypeError('root(children) requires a non-empty array of top-level component ids');
            }
        }
        if (this._components.has(ROOT_ID)) {
            throw new Error(`Component id "${ROOT_ID}" already used; root([...ids]) would duplicate it`);
        }
        assertEnum(component, ['Column', 'Row', 'List', 'Card'], 'root component');
        this._rootChildren = children;
        this._rootOptions = omitUndefined({ component, justify, align, direction });
        return this;
    }

    /** Set data model utuh, atau satu path: setDataModel('/user/name', 'RennZ'). */
    setDataModel(valueOrPath, value) {
        if (typeof valueOrPath === 'string' && arguments.length > 1) {
            this._dataUpdates.push({ path: assertPath(valueOrPath, 'data model path'), value });
        } else {
            this._dataModel = valueOrPath;
        }
        return this;
    }
    /** Antrekan updateDataModel per path (tanpa value = hapus key). */
    updateData(path, value) {
        this._dataUpdates.push(arguments.length > 1
            ? { path: assertPath(path, 'data model path'), value }
            : { path: assertPath(path, 'data model path'), delete: true });
        return this;
    }
    setTheme(theme) { this._theme = validateA2UITheme(theme); return this; }
    setSendDataModel(sendDataModel = true) { this._sendDataModel = !!sendDataModel; return this; }

    listCard({ title, items, fallbackText, uuid = randomUUID() } = {}) {
        if (!title) throw new TypeError('listCard requires a title');
        if (!Array.isArray(items) || items.length === 0) {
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
        if (this._listCardPayload) return this._listCardPayload.fallback || '';
        return [...this._components.values()]
            .flatMap(c => [
                [c.text, c.title, c.label].find(v => typeof v === 'string' && v.trim() !== '') ?? '',
                ...(Array.isArray(c.tabs) ? c.tabs.map(tab => typeof tab.title === 'string' ? tab.title : '') : [])
            ])
            .filter(Boolean)
            .join('\n');
    }

    #componentList() {
        const hasRootChildren = (Array.isArray(this._rootChildren) && this._rootChildren.length > 0)
            || isPlainObject(this._rootChildren);
        if (hasRootChildren) {
            if (this._components.has(ROOT_ID)) throw new Error(`Component id "${ROOT_ID}" already used`);
            const { component = 'Column', ...layout } = this._rootOptions;
            if (component === 'Card' && Array.isArray(this._rootChildren) && this._rootChildren.length !== 1) {
                throw new TypeError('root([...ids], { component: "Card" }) requires exactly one child id');
            }
            const root = component === 'Card'
                ? { id: ROOT_ID, component, child: Array.isArray(this._rootChildren) ? this._rootChildren[0] : this._rootChildren }
                : omitUndefined({ id: ROOT_ID, component, children: this._rootChildren, ...layout });
            return [root, ...this._components.values()];
        }
        if (!this._components.has(ROOT_ID)) throw new Error('Call root([...ids]) before build()');
        return [...this._components.values()];
    }

    /** Urutan envelope v0.9 untuk surface ini (tanpa dibungkus bloksWidget). */
    envelopes({ surfaceId, catalogId, theme, sendDataModel, dataModel, strict = false } = {}) {
        const components = this.#componentList();
        return a2uiEnvelopes(components, {
            surfaceId: surfaceId ?? this._surfaceId ?? `starcore-widget=${randomUUID()}`,
            catalogId: catalogId ?? this._catalogId,
            theme: theme ?? this._theme,
            sendDataModel: sendDataModel ?? this._sendDataModel,
            dataModel: dataModel ?? this._dataModel,
            dataUpdates: this._dataUpdates,
            version: this._version,
            strict,
            allowUnknownComponents: this._catalogId !== DEFAULT_CATALOG_ID
        });
    }
    createSurfaceEnvelope(options = {}) {
        return this.envelopes(options)[0];
    }
    updateComponentsEnvelope(options = {}) {
        return this.envelopes(options)[1];
    }
    updateDataModelEnvelope(path, value, { surfaceId } = {}) {
        const sid = surfaceId ?? this._surfaceId;
        if (!sid) throw new TypeError('updateDataModelEnvelope requires a surfaceId (constructor or option)');
        return arguments.length > 1 && path !== undefined
            ? a2uiUpdateDataModel(sid, { path, value, version: this._version })
            : a2uiUpdateDataModel(sid, { value: this._dataModel, version: this._version });
    }
    deleteSurfaceEnvelope({ surfaceId } = {}) {
        const sid = surfaceId ?? this._surfaceId;
        if (!sid) throw new TypeError('deleteSurfaceEnvelope requires a surfaceId (constructor or option)');
        return a2uiDeleteSurface(sid, { version: this._version });
    }

    build({ uuid = randomUUID(), surfaceId, type = 'im_a2ui', wrapped = true, legacy = false, sendDataModel, theme, dataModel, strict = false } = {}) {
        if (this._listCardPayload) return this._listCardPayload;
        const components = this.#componentList();
        validateA2UIBasic(components, { strict, allowUnknownComponents: this._catalogId !== DEFAULT_CATALOG_ID });
        const sid = surfaceId ?? this._surfaceId ?? `starcore-widget=${uuid}`;
        let data;
        if (!wrapped) {
            data = { components };
        } else if (legacy) {
            data = {
                version: this._version,
                createSurface: { surfaceId: sid, catalogId: this._catalogId, components }
            };
        } else {
            data = this.envelopes({ surfaceId: sid, theme, sendDataModel, dataModel, strict });
        }
        return { uuid, data: JSON.stringify(data), type, fallback: this.fallbackText() || 'A2UI' };
    }
}

/** Ambil jid user dari sock / objek user / string (sama seperti normalizeUserJid di rich-classic.js). */
const resolveUserJid = (client) => client?.user?.id || client?.authState?.creds?.me?.id;

/**
 * Kirim widget A2UI.
 * @param {object} client  socket (butuh relayMessage; opsional user.id)
 * @param {string} jid
 * @param {object} options { a2ui (instance A2UI atau array komponen), bodyText,
 *   header, footer, buttons, contextInfo, expiration, quoted, type, wrapped,
 *   legacy, singleScreen, flowName, surfaceId, theme, sendDataModel, dataModel }
 */
export async function sendA2UIWidget(client, jid, { a2ui, bodyText, header, footer, buttons = [], contextInfo = {}, expiration, quoted, type = 'im_a2ui', wrapped = true, legacy = false, singleScreen = false, flowName, surfaceId, theme, sendDataModel, dataModel } = {}) {
    if (!client || typeof client.relayMessage !== 'function') throw new Error('Socket is required');
    if (!Array.isArray(buttons)) throw new TypeError('buttons must be an array');
    let widget;
    if (a2ui instanceof A2UI) {
        widget = a2ui.build({ type, wrapped, legacy, surfaceId, theme, sendDataModel, dataModel });
    } else if (Array.isArray(a2ui)) {
        validateA2UIBasic(a2ui, { strict: false });
        const uuid = randomUUID();
        const payload = !wrapped
            ? { components: a2ui }
            : legacy
                ? { version: DEFAULT_VERSION, createSurface: { surfaceId: surfaceId ?? `starcore-widget=${uuid}`, catalogId: DEFAULT_CATALOG_ID, components: a2ui } }
                : a2uiEnvelopes(a2ui, { surfaceId: surfaceId ?? `starcore-widget=${uuid}`, theme, sendDataModel, dataModel, strict: false });
        const fallback = a2ui
            .map(c => [c.text, c.title, c.label].find(v => typeof v === 'string' && v.trim() !== '') ?? '')
            .filter(Boolean)
            .join('\n');
        widget = { uuid, data: JSON.stringify(payload), type, fallback: fallback || 'A2UI' };
    } else {
        throw new TypeError('a2ui must be an A2UI instance or an array of components');
    }
    const { generateWAMessageFromContent } = await import('./messages.js');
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


/**
 * A2UI + audio (timbunan rz20, hasil ulik proto):
 * - Koreksi audit akar: SATU pesan BISA audio + Bloks/A2UI sekaligus via
 *   InteractiveMessage.Footer.audioMessage (field 2, oneof media) +
 *   InteractiveMessage.bloksWidget (field 8) — mode 'footer'.
 *   Header.media oneof memang tanpa audioMessage, tapi Footer punya.
 *   Render WA asli mode footer BELUM terverifikasi.
 * - Cara katalog A2UI v0.9: komponen AudioPlayer { url, description }
 *   di dalam surface (mode 'player', default). Tes pengguna 2026-12-21:
 *   AudioPlayer tidak dirender WA biasa/Business.
 * - Cara native WA: audioMessage asli (ptt/waveform/seconds) dikirim
 *   sebagai pesan terpisah lalu widget A2UI menyusul (mode 'pair'), atau
 *   sebaliknya dengan order: 'widget-first'.
 */
export const A2UI_FOOTER_AUDIO_UNVERIFIED = 'mode footer (Footer.audioMessage + bloksWidget): field proto terkonfirmasi, render WA asli belum terverifikasi';

export function makeA2UIAudio({ url, title = 'Audio', description, bodyText } = {}) {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
        throw new TypeError('makeA2UIAudio requires an http(s) audio url');
    }
    const ui = new A2UI();
    const heading = ui.text(title, { variant: 'h3' });
    const player = ui.audioPlayer(url, { description: description ?? title });
    const caption = description && description !== title ? ui.text(description) : null;
    ui.root(caption ? [heading, player, caption] : [heading, player]);
    return { a2ui: ui, bodyText: bodyText ?? title, url, title, description };
}

/**
 * Builder murni satu interactiveMessage: bloksWidget + Footer.audioMessage.
 * audioMessage harus objek proto AudioMessage hasil upload
 * (prepareWAMessageMedia) atau minimal { url, mimetype, ptt, seconds }
 * best-effort. a2ui: instance A2UI / array komponen; bila kosong dibuat
 * surface teks judul+deskripsi (tanpa AudioPlayer — audionya di footer).
 */
export function makeA2UIFooterAudio({ a2ui, audioMessage, url, title = 'Audio', description, bodyText, footerText, mimetype = 'audio/mpeg', ptt = false, seconds, buttons = [], contextInfo, type = 'im_a2ui' } = {}) {
    const audio = audioMessage ?? (url ? { url, mimetype, ptt: !!ptt, ...(seconds ? { seconds } : {}) } : null);
    if (!audio || typeof audio !== 'object') {
        throw new TypeError('makeA2UIFooterAudio requires audioMessage (proto AudioMessage) or url');
    }
    let widget;
    if (a2ui instanceof A2UI) {
        widget = a2ui.build({ type });
    } else if (Array.isArray(a2ui)) {
        validateA2UIBasic(a2ui, { strict: false });
        const uuid = randomUUID();
        widget = {
            uuid,
            data: JSON.stringify(a2uiEnvelopes(a2ui, { surfaceId: `starcore-widget=${uuid}`, strict: false })),
            type,
            fallback: a2ui.map(c => [c.text, c.title, c.label].find(v => typeof v === 'string' && v.trim() !== '') ?? '').filter(Boolean).join('\n') || title
        };
    } else if (a2ui === undefined || a2ui === null) {
        const ui = new A2UI();
        const heading = ui.text(title, { variant: 'h3' });
        const caption = description && description !== title ? ui.text(description) : null;
        ui.root(caption ? [heading, caption] : [heading]);
        widget = ui.build({ type });
    } else {
        throw new TypeError('a2ui must be an A2UI instance or an array of components');
    }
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
    return {
        interactiveMessage: {
            body: { text: (typeof bodyText === 'string' && bodyText.trim() !== '' ? bodyText : '') || widget.fallback || title },
            footer: {
                ...(footerText ? { text: footerText } : {}),
                hasMediaAttachment: true,
                audioMessage: audio
            },
            ...(nativeFlowMessage ? { nativeFlowMessage } : {}),
            bloksWidget: widget,
            ...(contextInfo && Object.keys(contextInfo).length ? { contextInfo } : {})
        }
    };
}

/**
 * Kirim mode footer: satu pesan interactiveMessage (bloksWidget +
 * Footer.audioMessage). Bila audioMessage tidak diberikan dan client
 * punya upload/waUploadToServer, audio diupload dulu via
 * prepareWAMessageMedia supaya footer membawa mediaKey/directPath asli;
 * tanpa upload, footer membawa { url, mimetype } best-effort.
 * Render WA asli belum terverifikasi (A2UI_FOOTER_AUDIO_UNVERIFIED).
 */
export async function sendA2UIFooterAudio(client, jid, { url, audioMessage, title = 'Audio', description, bodyText, footerText, a2ui, mimetype = 'audio/mpeg', ptt = false, seconds, quoted, buttons = [], flowName } = {}) {
    if (!client || typeof client.relayMessage !== 'function') throw new Error('Socket is required');
    let audio = audioMessage;
    if (!audio && url && typeof (client.upload ?? client.waUploadToServer) === 'function') {
        const { prepareWAMessageMedia } = await import('./messages.js');
        const prepared = await prepareWAMessageMedia(
            { audio: { url }, mimetype, ptt: !!ptt, ...(seconds ? { seconds } : {}) },
            { upload: client.upload ?? client.waUploadToServer }
        );
        audio = prepared.audioMessage;
    }
    const content = makeA2UIFooterAudio({ a2ui, audioMessage: audio, url, title, description, bodyText, footerText, mimetype, ptt, seconds, buttons });
    const { generateWAMessageFromContent } = await import('./messages.js');
    const msg = generateWAMessageFromContent(jid, {
        messageContextInfo: { messageSecret: randomBytes(32) },
        ...content
    }, { quoted, userJid: resolveUserJid(client) });
    await client.relayMessage(msg.key.remoteJid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: { actual_actors: '2', host_storage: '2', privacy_mode_ts: String(Math.floor(Date.now() / 1e3)) },
                content: [
                    { tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: flowName ?? flowNameOf(buttons) } }] },
                    { tag: 'quality_control', attrs: { decision_id: randomUUID().replace(/-/g, ''), source_type: 'third_party' }, content: [{ tag: 'decision_source', attrs: { value: 'df' } }] }
                ]
            }
        ]
    });
    return msg;
}

export async function sendA2UIWithAudio(client, jid, { url, title = 'Audio', description, bodyText, mode = 'player', order = 'audio-first', ptt = false, mimetype = 'audio/mpeg', seconds, quoted, footer, footerText, audioMessage, a2ui, buttons } = {}) {
    if (!client || typeof client.relayMessage !== 'function') throw new Error('Socket is required');
    if (mode === 'footer') {
        const widget = await sendA2UIFooterAudio(client, jid, {
            url, audioMessage, title, description, bodyText,
            footerText: footerText ?? (typeof footer === 'string' ? footer : undefined),
            a2ui, mimetype, ptt, seconds, quoted, buttons
        });
        return { mode, widget, audio: widget.message.interactiveMessage.footer.audioMessage };
    }
    const built = makeA2UIAudio({ url, title, description, bodyText });
    if (mode === 'player') {
        const widget = await sendA2UIWidget(client, jid, { a2ui: built.a2ui, bodyText: built.bodyText, quoted, footer, buttons });
        return { mode, widget, audio: null };
    }
    if (mode !== 'pair') throw new TypeError("mode must be 'player', 'pair' or 'footer'");
    if (typeof client.sendMessage !== 'function') throw new Error('mode pair requires client.sendMessage for the native audioMessage');
    const sendAudio = () => client.sendMessage(jid, {
        audio: { url },
        mimetype,
        ptt: !!ptt,
        ...(seconds ? { seconds } : {})
    }, quoted ? { quoted } : {});
    const sendWidget = () => sendA2UIWidget(client, jid, { a2ui: built.a2ui, bodyText: built.bodyText, quoted, footer, buttons });
    let audio, widget;
    if (order === 'widget-first') { widget = await sendWidget(); audio = await sendAudio(); }
    else { audio = await sendAudio(); widget = await sendWidget(); }
    return { mode, widget, audio };
}
export const sendA2UIAudio = sendA2UIWithAudio;

export default { A2UI, sendA2UIWidget, makeA2UIAudio, makeA2UIFooterAudio, sendA2UIFooterAudio, sendA2UIWithAudio, sendA2UIAudio, A2UI_FOOTER_AUDIO_UNVERIFIED, a2uiBasic, a2uiFunctions, a2uiEnvelopes, validateA2UIBasic };
