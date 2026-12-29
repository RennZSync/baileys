import { proto } from '../../WAProto/index.js';
export declare const editRevisionHash: (content: unknown) => string;
export declare const createEditDedup: (max?: number) => {
    check(key: { remoteJid?: string; participant?: string; id?: string }, content: unknown): boolean;
    readonly size: number;
};
export declare const unwrapEditedContent: (content: proto.IMessage | null | undefined) => proto.IMessage | null | undefined;
export declare const decryptSecretEncryptedMessage: (secretMsg: proto.Message.ISecretEncryptedMessage, opts: {
    messageSecret: Uint8Array | string;
    targetMsgId: string;
    creatorJid: string;
    senderJid: string;
}) => proto.IMessage | null;
