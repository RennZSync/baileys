export declare const STICKER_ANNOTATION: number;
export declare function isUploadedSticker(value: unknown): boolean;
export declare function buildStickerReaction(sticker: Record<string, unknown>, key: { remoteJid: string; id: string; fromMe?: boolean; participant?: string }): Record<string, unknown>;
export declare function sendStickerReaction(conn: { sendMessage: (jid: string, content: unknown, options?: unknown) => Promise<unknown> }, jid: string, sticker: Record<string, unknown>, key: { remoteJid: string; id: string; fromMe?: boolean; participant?: string }, options?: unknown): Promise<unknown>;
