export declare function decryptPollVote(vote: any, ctx: any): any;
export declare function decryptEventResponse(response: any, ctx: any): any;
export declare function encryptPollVote(selectedOptionNames: string | string[], ctx: any): { encPayload: Buffer; encIv: Buffer };
export declare function encryptEventResponse(response: 'going' | 'not_going' | 'maybe' | number, ctx: any): { encPayload: Buffer; encIv: Buffer };
export declare function makePollVoteContent(input: any, ctx?: any): any;
export declare function makeEventResponseContent(input: any, ctx?: any): any;
