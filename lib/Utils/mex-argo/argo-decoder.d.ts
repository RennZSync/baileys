import { type WaArgoWire } from './argo-wire.js';
export interface WaMexArgoErrorLocation {
    readonly line: number;
    readonly column: number;
}
export interface WaMexArgoError {
    readonly message: string;
    readonly locations: readonly WaMexArgoErrorLocation[] | null;
    
    readonly path: readonly (string | number)[] | null;
    readonly extensions: Record<string, unknown> | null;
}
export interface WaMexArgoResponse {
    readonly data: unknown;
    readonly errors: readonly WaMexArgoError[];
}

export interface WaMexArgoDecodeOptions {
    readonly maxDepth?: number;
}
export declare function decodeMexArgoResponse(bytes: Uint8Array, wire: WaArgoWire, options?: WaMexArgoDecodeOptions): WaMexArgoResponse;
