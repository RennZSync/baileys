export const VIEW_ONCE_MAX_BYTES: number;
export declare function viewOnceInfo(raw: any): { type: string; body: any; hasMedia: boolean } | null;
export declare function readViewOnce(conn: any, quoted: any, options?: Record<string, any>): Promise<any>;
