export declare const MEX_WIRE_SCHEMAS: Readonly<Record<string, unknown>>;
export declare function isBinaryArgoPayload(content: unknown): boolean;
export declare function decodeMexArgoWithWire(bytes: Uint8Array, wire: unknown): { data: unknown; errors: unknown[]; hasEnvelope: boolean };
export declare function decodeMexArgo(bytes: Uint8Array, queryId?: string, dataPath?: string): { data: unknown; errors: unknown[]; hasEnvelope: boolean };
export declare function registerMexArgoSchema(key: string, wire: unknown, options?: { wrapExecutionResult?: boolean }): void;
export declare function unregisterMexArgoSchema(key: string): boolean;
export declare function getMexArgoSchema(...keys: Array<string | undefined>): unknown;
