export type WaArgoWire = {
    readonly type: 'STRING';
} | {
    readonly type: 'BOOLEAN';
} | {
    readonly type: 'VARINT';
} | {
    readonly type: 'FLOAT64';
} | {
    readonly type: 'BYTES';
} | {
    readonly type: 'FIXED';
    readonly length: number;
} | {
    readonly type: 'DESC';
} | {
    readonly type: 'ERROR';
} | {
    readonly type: 'PATH';
} | {
    readonly type: 'EXTENSIONS';
} | {
    readonly type: 'NULLABLE';
    readonly of: WaArgoWire;
} | {
    readonly type: 'ARRAY';
    readonly of: WaArgoWire;
} | {
    readonly type: 'RECORD';
    readonly fields: readonly WaArgoWireField[];
} | {
    readonly type: 'BLOCK';
    readonly of: WaArgoWire;
    readonly key: string;
    readonly dedupe: boolean;
};
export interface WaArgoWireField {
    readonly name: string;
    readonly of: WaArgoWire;
    readonly omittable: boolean;
}

export declare function isLabeledArgoWire(wire: WaArgoWire): boolean;

export declare function registerMexArgoWireType(opName: string, wire: WaArgoWire): void;

export declare function resolveMexArgoWireType(opName: string): WaArgoWire | null;

export declare function listMexArgoWireTypeNames(): string[];
