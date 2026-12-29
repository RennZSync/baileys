import { isLabeledArgoWire } from './argo-wire.js';
const TEXT_DECODER = new TextDecoder();
const FLAG_INLINE_EVERYTHING = 0x01;
const FLAG_SELF_DESCRIBING = 0x02;
const FLAG_OUT_OF_BAND_FIELD_ERRORS = 0x04;
const FLAG_SELF_DESCRIBING_ERRORS = 0x08;
const FLAG_NULL_TERMINATED_STRINGS = 0x10;
const FLAG_NO_DEDUPLICATION = 0x20;
const FLAG_HAS_USER_FLAGS = 0x40;
const FLAG_HEADER_CONTINUATION = 0x80;
const LABEL_NULL = -1;
const LABEL_ABSENT = -2;
const LABEL_ERROR = -3;
const LABEL_NON_NULL = 0;
const BACKREF_BASE = -4;
const DESC_NULL = -1;
const DESC_FALSE = 0;
const DESC_TRUE = 1;
const DESC_OBJECT = 2;
const DESC_LIST = 3;
const DESC_STRING = 4;
const DESC_BYTES = 5;
const DESC_INT = 6;
const DESC_FLOAT = 7;
const BLOCK_STRING = 'String';
const BLOCK_BYTES = 'Bytes';
const BLOCK_INT = 'Int';
const BLOCK_FLOAT = 'Float';
const DEFAULT_MAX_DECODE_DEPTH = 64;
const MAX_COLLECTION_LENGTH = 100000;
const MAX_VARINT_BYTES = 8;
const MAX_USER_FLAG_BYTES = 16;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function assertSafeKey(key) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        throw new Error(`mex argo: forbidden object key: ${key}`);
    }
}
function assertCollectionLength(length) {
    if (!Number.isInteger(length) || length < 0 || length > MAX_COLLECTION_LENGTH) {
        throw new Error(`mex argo: collection too large: ${length}`);
    }
}
function withDepth(ctx, fn) {
    ctx.depth += 1;
    if (ctx.depth > ctx.maxDepth) {
        ctx.depth -= 1;
        throw new Error(`mex argo: maximum decode depth exceeded (${ctx.maxDepth})`);
    }
    try {
        return fn();
    }
    finally {
        ctx.depth -= 1;
    }
}
class ArgoReader {
    bytes;
    end;
    pos = 0;
    view = null;
    constructor(bytes) {
        this.bytes = bytes;
        this.end = bytes.length;
    }
    byte() {
        if (this.pos >= this.end)
            throw new Error('mex argo: reader out of bounds');
        return this.bytes[this.pos++];
    }
    take(length) {
        if (!Number.isSafeInteger(length) || length < 0 || length > this.end - this.pos) {
            throw new Error('mex argo: reader out of bounds');
        }
        const view = this.bytes.subarray(this.pos, this.pos + length);
        this.pos += length;
        return view;
    }
    uvarint() {
        let value = 0;
        let scale = 1;
        for (let read = 0;; read++) {
            if (this.pos >= this.end)
                throw new Error('mex argo: reader out of bounds');
            const byte = this.bytes[this.pos++];
            const next = value + (byte & 0x7f) * scale;
            if (!Number.isSafeInteger(next))
                throw new Error('mex argo: varint overflow');
            value = next;
            if (!(byte & 0x80))
                return value;
            if (read + 1 >= MAX_VARINT_BYTES)
                throw new Error('mex argo: varint too long');
            scale *= 128;
        }
    }
    
    label() {
        const zigzag = this.uvarint();
        return zigzag % 2 === 0 ? zigzag / 2 : -((zigzag + 1) / 2);
    }
    
    peekLabel() {
        const start = this.pos;
        const value = this.label();
        this.pos = start;
        return value;
    }
    float64() {
        if (this.pos + 8 > this.end)
            throw new Error('mex argo: reader out of bounds');
        this.view ??= new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
        const value = this.view.getFloat64(this.pos, true);
        this.pos += 8;
        return value;
    }
}
function readHeader(reader) {
    const flags = reader.byte();
    if (flags & FLAG_HEADER_CONTINUATION) {
        throw new Error('mex argo: header continuation is not supported');
    }
    if (flags & FLAG_HAS_USER_FLAGS) {
        let count = 0;
        while ((reader.byte() & 1) === 1) {
            if (++count >= MAX_USER_FLAG_BYTES)
                throw new Error('mex argo: user flags too long');
        }
    }
    return {
        inlineEverything: (flags & FLAG_INLINE_EVERYTHING) !== 0,
        selfDescribing: (flags & FLAG_SELF_DESCRIBING) !== 0,
        outOfBandFieldErrors: (flags & FLAG_OUT_OF_BAND_FIELD_ERRORS) !== 0,
        selfDescribingErrors: (flags & FLAG_SELF_DESCRIBING_ERRORS) !== 0,
        nullTerminatedStrings: (flags & FLAG_NULL_TERMINATED_STRINGS) !== 0,
        noDeduplication: (flags & FLAG_NO_DEDUPLICATION) !== 0
    };
}
function createContext(bytes) {
    const reader = new ArgoReader(bytes);
    const header = readHeader(reader);
    let core;
    let slices = [];
    if (header.inlineEverything) {
        core = reader;
    }
    else {
        const segments = [];
        while (reader.pos < reader.end)
            segments.push(reader.take(reader.label()));
        if (segments.length === 0)
            throw new Error('mex argo: missing core segment');
        core = new ArgoReader(segments[segments.length - 1]);
        slices = segments.slice(0, -1);
    }
    return { header, core, slices, blocks: new Map(), errors: [], nextSlice: 0, pathRoot: null, depth: 0, maxDepth: DEFAULT_MAX_DECODE_DEPTH };
}

function useBlock(ctx, key, dedupe, inCore) {
    const existing = ctx.blocks.get(key);
    if (existing)
        return existing;
    let reader;
    if (inCore || ctx.header.inlineEverything) {
        reader = ctx.core;
    }
    else {
        if (ctx.nextSlice >= ctx.slices.length) {
            throw new Error(`mex argo: block '${key}' has no payload slice left`);
        }
        reader = new ArgoReader(ctx.slices[ctx.nextSlice++]);
    }
    const block = {
        reader,
        dedupe: dedupe && !ctx.header.noDeduplication,
        seen: []
    };
    ctx.blocks.set(key, block);
    return block;
}
function readBlockBytes(ctx, block) {
    const label = ctx.core.label();
    if (block.dedupe && label < BACKREF_BASE + 1) {
        const previous = block.seen[-label + BACKREF_BASE];
        if (previous === undefined)
            throw new Error(`mex argo: unknown backreference ${label}`);
        if (typeof previous === 'string')
            throw new Error('mex argo: backreference type mismatch');
        return previous;
    }
    const value = block.reader.take(label);
    if (block.dedupe)
        block.seen.push(value);
    return value;
}
function readBlockString(ctx, block) {
    const label = ctx.core.label();
    if (block.dedupe && label < BACKREF_BASE + 1) {
        const previous = block.seen[-label + BACKREF_BASE];
        if (previous === undefined)
            throw new Error(`mex argo: unknown backreference ${label}`);
        if (typeof previous !== 'string')
            throw new Error('mex argo: backreference type mismatch');
        return previous;
    }
    const value = TEXT_DECODER.decode(block.reader.take(label));
    if (ctx.header.nullTerminatedStrings && block.reader.byte() !== 0) {
        throw new Error('mex argo: missing string terminator');
    }
    if (block.dedupe)
        block.seen.push(value);
    return value;
}

function readDesc(ctx) {
    return withDepth(ctx, () => readDescInner(ctx));
}
function readDescInner(ctx) {
    const marker = ctx.core.label();
    switch (marker) {
        case DESC_NULL:
            return null;
        case DESC_FALSE:
            return false;
        case DESC_TRUE:
            return true;
        case DESC_STRING:
            return readBlockString(ctx, useBlock(ctx, BLOCK_STRING, true, false));
        case DESC_BYTES:
            return readBlockBytes(ctx, useBlock(ctx, BLOCK_BYTES, true, false));
        case DESC_INT:
            return useBlock(ctx, BLOCK_INT, false, false).reader.label();
        case DESC_FLOAT:
            return useBlock(ctx, BLOCK_FLOAT, false, false).reader.float64();
        case DESC_LIST: {
            const length = ctx.core.label();
            assertCollectionLength(length);
            const items = [];
            for (let i = 0; i < length; i++)
                items.push(readDesc(ctx));
            return items;
        }
        case DESC_OBJECT: {
            const length = ctx.core.label();
            assertCollectionLength(length);
            const block = useBlock(ctx, BLOCK_STRING, true, false);
            const object = {};
            for (let i = 0; i < length; i++) {
                const key = readBlockString(ctx, block);
                assertSafeKey(key);
                object[key] = readDesc(ctx);
            }
            return object;
        }
        default:
            throw new Error(`mex argo: unknown self-describing marker ${marker}`);
    }
}
function readDescObject(ctx) {
    const marker = ctx.core.peekLabel();
    if (marker !== DESC_OBJECT) {
        throw new Error(`mex argo: expected a self-describing object, got marker ${marker}`);
    }
    return readDesc(ctx);
}
const PRESENT = 0;
const ABSENT = 1;
const FIELD_ERROR = 2;

function readOmittable(ctx, labeled) {
    if (labeled) {
        if (ctx.core.peekLabel() !== LABEL_ABSENT)
            return PRESENT;
        ctx.core.label();
        return ABSENT;
    }
    const label = ctx.core.label();
    if (label === LABEL_ABSENT)
        return ABSENT;
    if (label === LABEL_NON_NULL)
        return PRESENT;
    throw new Error(`mex argo: unexpected omittable marker ${label}`);
}

function readNullable(ctx, labeled) {
    if (labeled) {
        const peeked = ctx.core.peekLabel();
        if (peeked !== LABEL_NULL && peeked !== LABEL_ERROR)
            return PRESENT;
        ctx.core.label();
        return peeked === LABEL_NULL ? ABSENT : FIELD_ERROR;
    }
    const label = ctx.core.label();
    if (label === LABEL_NULL)
        return ABSENT;
    if (label === LABEL_ERROR)
        return FIELD_ERROR;
    if (label === LABEL_NON_NULL)
        return PRESENT;
    throw new Error(`mex argo: unexpected nullable marker ${label}`);
}
function readValue(ctx, wire, block) {
    return withDepth(ctx, () => readValueInner(ctx, wire, block));
}
function readValueInner(ctx, wire, block) {
    switch (wire.type) {
        case 'BLOCK': {
            const inCore = wire.of.type === 'BOOLEAN';
            return readValue(ctx, wire.of, useBlock(ctx, wire.key, wire.dedupe, inCore));
        }
        case 'STRING':
            return readBlockString(ctx, block ?? useBlock(ctx, BLOCK_STRING, true, false));
        case 'BYTES':
            return readBlockBytes(ctx, block ?? useBlock(ctx, BLOCK_BYTES, true, false));
        case 'BOOLEAN': {
            const label = ctx.core.label();
            if (label !== 0 && label !== 1)
                throw new Error(`mex argo: invalid boolean label ${label}`);
            return label === 1;
        }
        case 'VARINT':
            return (block?.reader ?? ctx.core).label();
        case 'FLOAT64':
            return (block?.reader ?? ctx.core).float64();
        case 'FIXED':
            return (block?.reader ?? ctx.core).take(wire.length);
        case 'DESC':
            return readDesc(ctx);
        case 'EXTENSIONS':
            return readDescObject(ctx);
        case 'ERROR':
            return readError(ctx);
        case 'PATH':
            return readPath(ctx);
        case 'NULLABLE': {
            const marker = readNullable(ctx, isLabeledArgoWire(wire.of));
            if (marker === ABSENT)
                return null;
            if (marker === FIELD_ERROR) {
                if (!ctx.header.outOfBandFieldErrors) {
                    const count = ctx.core.label();
                    for (let i = 0; i < count; i++)
                        ctx.errors.push(readError(ctx));
                }
                return null;
            }
            return readValue(ctx, wire.of, block);
        }
        case 'ARRAY': {
            const length = ctx.core.label();
            assertCollectionLength(length);
            const items = new Array(length);
            for (let i = 0; i < length; i++)
                items[i] = readValue(ctx, wire.of, block);
            return items;
        }
        case 'RECORD': {
            const record = {};
            for (const field of wire.fields) {
                assertSafeKey(field.name);
                if (field.omittable && readOmittable(ctx, isLabeledArgoWire(field.of)) === ABSENT) {
                    continue;
                }
                record[field.name] = readValue(ctx, field.of, block);
            }
            return record;
        }
    }
}
function readPath(ctx) {
    const length = ctx.core.label();
    assertCollectionLength(length);
    const indexes = new Array(length);
    const block = useBlock(ctx, BLOCK_INT, false, false);
    for (let i = 0; i < length; i++)
        indexes[i] = block.reader.label();
    return resolvePath(indexes, ctx.pathRoot);
}

function resolvePath(indexes, root) {
    const path = [];
    let wire = root;
    for (const index of indexes) {
        while (wire !== null && (wire.type === 'NULLABLE' || wire.type === 'BLOCK'))
            wire = wire.of;
        if (wire?.type === 'ARRAY') {
            path.push(index);
            wire = wire.of;
            continue;
        }
        const field = wire?.type === 'RECORD' ? wire.fields[index] : undefined;
        if (!field) {
            path.push(index);
            wire = null;
            continue;
        }
        path.push(field.name);
        wire = field.of;
    }
    return path;
}
function readError(ctx) {
    if (ctx.header.selfDescribing || ctx.header.selfDescribingErrors) {
        return toArgoError(readDescObject(ctx));
    }
    const message = readBlockString(ctx, useBlock(ctx, BLOCK_STRING, true, false));
    let locations = null;
    if (readOmittable(ctx, true) === PRESENT) {
        const count = ctx.core.label();
        assertCollectionLength(count);
        const block = useBlock(ctx, BLOCK_INT, false, false);
        locations = new Array(count);
        for (let i = 0; i < count; i++) {
            locations[i] = { line: block.reader.label(), column: block.reader.label() };
        }
    }
    const path = readOmittable(ctx, true) === PRESENT ? readPath(ctx) : null;
    const extensions = readOmittable(ctx, false) === PRESENT ? readDescObject(ctx) : null;
    return { message, locations, path, extensions };
}
function toArgoError(value) {
    const locations = Array.isArray(value.locations)
        ? value.locations.map((entry) => ({
            line: Number(entry.line),
            column: Number(entry.column)
        }))
        : null;
    return {
        message: typeof value.message === 'string' ? value.message : '',
        locations,
        path: Array.isArray(value.path) ? value.path : null,
        extensions: typeof value.extensions === 'object' && value.extensions !== null
            ? value.extensions
            : null
    };
}
function dataFieldWire(wire) {
    if (wire.type !== 'RECORD')
        return null;
    return wire.fields.find((field) => field.name === 'data')?.of ?? null;
}
function assertFullyConsumed(ctx) {
    if (ctx.core.pos !== ctx.core.end) {
        throw new Error(`mex argo: ${ctx.core.end - ctx.core.pos} trailing byte(s) in the core`);
    }
    for (const [key, block] of ctx.blocks) {
        if (block.reader === ctx.core)
            continue;
        if (block.reader.pos !== block.reader.end) {
            const left = block.reader.end - block.reader.pos;
            throw new Error(`mex argo: ${left} trailing byte(s) in block '${key}'`);
        }
    }
    if (ctx.nextSlice !== ctx.slices.length) {
        throw new Error(`mex argo: ${ctx.slices.length - ctx.nextSlice} unread block(s)`);
    }
}

export function decodeMexArgoResponse(bytes, wire, options = {}) {
    const ctx = createContext(bytes);
    if (Number.isInteger(options.maxDepth) && options.maxDepth > 0)
        ctx.maxDepth = options.maxDepth;
    ctx.pathRoot = dataFieldWire(wire);
    const decoded = ctx.header.selfDescribing ? readDesc(ctx) : readValue(ctx, wire, null);
    assertFullyConsumed(ctx);
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
        return { data: decoded, errors: ctx.errors };
    }
    const root = decoded;
    const errors = Array.isArray(root.errors)
        ? [...ctx.errors, ...root.errors]
        : ctx.errors;
    return { data: 'data' in root ? root.data : root, errors };
}
