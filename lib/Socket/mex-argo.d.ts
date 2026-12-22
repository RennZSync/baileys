export declare const MEX_WIRE_SCHEMAS: Readonly<Record<string, unknown>>;
export declare function isBinaryArgoPayload(content: unknown): boolean;
export declare function decodeMexArgoWithWire(bytes: Uint8Array, wire: unknown): { data: unknown; errors: unknown[]; hasEnvelope: boolean };
export declare function decodeMexArgo(bytes: Uint8Array, queryId: string): { data: unknown; errors: unknown[]; hasEnvelope: boolean };
