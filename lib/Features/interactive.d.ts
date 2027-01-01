export declare function buildInteractiveMessage(options: any, prepareMedia: any, logger?: any): Promise<any>;
export declare function buildTypedNativeFlowButton(button: any): { name: string; buttonParamsJson: string };
export declare function catalogPhoneDigits(value: any): string;
export declare function makeCtaCatalogButton(options?: any): { name: string; buttonParamsJson: string };
export declare function makeCatalogMessageContent(options?: any): any;
export declare function getBizNodeForMessage(message: any, options?: any): any;
export declare function getInteractiveResponse(message: any): any;
export declare function getNativeFlowName(content: any): string | undefined;
export declare function getNativeFlowEnvelope(content: any, options?: any): any;
export declare function getNativeFlowNode(envelope: any): any;
export declare function isBusinessPlatform(platform: any): boolean;
export type CopyButtonFormat = 'auto' | 'offer' | 'wrapped' | 'interactive';
export type LimitedTimeOfferContent = {
    text: string;
    url?: string;
    copyCode?: string;
    expirationTime?: number | Date;
};
export type NativeFlowContent = {
    buttons: any[];
    messageParamsJson?: string;
    messageVersion?: number;
    limitedTimeOffer?: LimitedTimeOfferContent;
    copyButtonFormat?: CopyButtonFormat;
};
export type InteractiveContent = {
    header?: any;
    body?: string | { text?: string };
    footer?: string | { text?: string };
    nativeFlow?: NativeFlowContent;
    aiFlow?: NativeFlowContent;
    form?: any;
    carousel?: any;
    copyButtonFormat?: CopyButtonFormat;
    limitedTimeOffer?: LimitedTimeOfferContent;
    contextInfo?: any;
};
export declare function buildInteractiveContent(options: InteractiveContent, prepareMedia: any, logger?: any): Promise<any>;
export declare function patchInteractiveMessageForDevice(message: any, recipientJid: string): any;
