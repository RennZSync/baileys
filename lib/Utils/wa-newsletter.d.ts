export declare const buildNewsletterNode: (jid: string, message: any, options?: { id?: string; mediatype?: string }) => any;
export declare const sendNewsletterMessage: (conn: any, jid: string, content?: any, options?: any) => Promise<{ key: { id: string; remoteJid: string; fromMe: boolean }; message: any }>;
export declare const sendNewsletterText: (conn: any, jid: string, text: string, options?: any) => Promise<any>;
export declare const sendNewsletterMedia: (conn: any, jid: string, media?: any, caption?: string, options?: any) => Promise<any>;
