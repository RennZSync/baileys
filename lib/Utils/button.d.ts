export declare class Button {
    constructor(conn: any);
    setTitle(title: string): this;
    setSubtitle(subtitle: string): this;
    setBody(body: string): this;
    setFooter(footer: string): this;
    setMedia(media: any): this;
    addButton(name: string, params?: any): this;
    addReply(text: string, id: string): this;
    addCopy(text: string, code: string): this;
    addUrl(text: string, url: string, merchantUrl?: string): this;
    addCall(text: string, phoneNumber: string): this;
    build(): Promise<any>;
    send(jid: string, options?: any): Promise<any>;
}
