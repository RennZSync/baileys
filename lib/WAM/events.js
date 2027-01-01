import { WEB_EVENTS, WEB_GLOBALS } from './constants.js';
import { encodeWAM } from './encode.js';

const eventByName = new Map(WEB_EVENTS.map(event => [event.name, event]));
const globalByName = new Map(WEB_GLOBALS.map(global => [global.name, global]));

export const WAM_MAX_QUEUED_EVENTS = 100;

export const listWAMEvents = () => [...eventByName.keys()];

export const listWAMGlobals = () => [...globalByName.keys()];

export const getWAMEvent = (name) => eventByName.get(name) || null;

const resolveValue = (label, type, value) => {
    if (value === null || value === undefined) {
        return null;
    }
    if (type && typeof type === 'object') {
        if (typeof value === 'string' && value in type) {
            return type[value];
        }
        if (typeof value === 'number' && Object.values(type).includes(value)) {
            return value;
        }
        throw new Error(`WAM ${label}: nilai enum tidak dikenal: ${value}`);
    }
    if (type === 'boolean' && typeof value !== 'boolean') {
        throw new Error(`WAM ${label}: harus boolean`);
    }
    if (type === 'integer' && !Number.isInteger(value)) {
        throw new Error(`WAM ${label}: harus integer`);
    }
    if (type === 'string' && typeof value !== 'string') {
        throw new Error(`WAM ${label}: harus string`);
    }
    if ((type === 'number' || type === 'timer') && typeof value !== 'number') {
        throw new Error(`WAM ${label}: harus number`);
    }
    return value;
};

export const createWAMEvent = (name, props = {}, globals = {}) => {
    const event = eventByName.get(name);
    if (!event) {
        throw new Error(`WAM event tidak dikenal: ${name}`);
    }
    const cleanProps = {};
    for (const [key, value] of Object.entries(props || {})) {
        const def = event.props?.[key];
        if (!def) {
            throw new Error(`WAM ${name}: prop tidak dikenal: ${key}`);
        }
        cleanProps[key] = resolveValue(`${name}.${key}`, def[1], value);
    }
    const cleanGlobals = {};
    for (const [key, value] of Object.entries(globals || {})) {
        const def = globalByName.get(key);
        if (!def) {
            throw new Error(`WAM global tidak dikenal: ${key}`);
        }
        cleanGlobals[key] = resolveValue(`global.${key}`, def.type, value);
    }
    return { [name]: { props: cleanProps, globals: cleanGlobals } };
};

export const queueWAMEvent = (binaryInfo, name, props = {}, globals = {}) => {
    if (!binaryInfo || !Array.isArray(binaryInfo.events)) {
        throw new Error('WAM queueWAMEvent butuh BinaryInfo');
    }
    if (binaryInfo.events.length >= WAM_MAX_QUEUED_EVENTS) {
        throw new Error(`WAM antrean penuh (${WAM_MAX_QUEUED_EVENTS} event), flush dulu`);
    }
    binaryInfo.events.push(createWAMEvent(name, props, globals));
    return binaryInfo.events.length;
};

export const encodeQueuedWAM = (binaryInfo) => {
    if (!binaryInfo?.events?.length) {
        return null;
    }
    const buffer = encodeWAM(binaryInfo);
    binaryInfo.events = [];
    binaryInfo.sequence = ((binaryInfo.sequence || 0) + 1) & 0xffff;
    return buffer;
};
