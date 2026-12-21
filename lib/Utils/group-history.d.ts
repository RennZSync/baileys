export declare const GROUP_HISTORY_SHARE_EXPERIMENTAL: string;
export declare const GROUP_HISTORY_BUNDLE_MIMETYPE: string;
export declare function normalizeHistoryReceiver(member: string | string[]): string[];
export declare function makeMessageHistoryMetadata(options?: {
    receivers?: string | string[]; memberJid?: string | string[];
    nonReceivers?: string | string[]; messages?: any[]; includesChatTheme?: boolean;
}): Record<string, any>;
export declare function makeMessageHistoryNoticeContent(options?: Record<string, any>): { messageHistoryNotice: Record<string, any> };
export declare function makeMessageHistoryBundleContent(options: Record<string, any>): { messageHistoryBundle: Record<string, any> };
export declare function toHistoryWebMessageInfo(message: any): Record<string, any>;
export declare function encodeGroupHistory(options: {
    messages: any[]; commentMessages?: any[]; pinnedMessages?: any[]; themeMessage?: any;
}): Buffer;
export declare function shareHistoryMessage(
    client: any, groupJid: string, memberJid: string | string[],
    messagesOrOptions?: any[] | Record<string, any>, maybeOptions?: Record<string, any>
): Promise<{ mode: string; receivers: string[]; message: any; experimental: string }>;
declare const _default: any;
export default _default;
